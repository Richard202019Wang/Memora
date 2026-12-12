"""Start or stop the private macOS phone bridge. Local files remain outside Git."""
import argparse
import os
from pathlib import Path
import ipaddress
import signal
import ssl
import subprocess
import time
import urllib.request

repo = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('action', choices=['start','stop','renew','resume','status'])
parser.add_argument('--preview', action='store_true', help='Use only with a disposable Mailpit instance on port 18150')
args = parser.parse_args()
os.umask(0o077)
home = repo / '.memora-phone' / ('preview' if args.preview else 'live')
if args.action == 'resume' and not (home / 'enabled').exists():
    raise SystemExit(0)
home.mkdir(mode=0o700, parents=True, exist_ok=True)
os.chdir(home)
port = 18443 if args.preview else 8443

def run(*cmd):
    return subprocess.check_output(cmd, text=True, timeout=10).strip()

def current():
    if not Path('bridge.pid').exists():
        return None
    pid = int(Path('bridge.pid').read_text())
    lines = subprocess.run(['/usr/sbin/lsof', '-a', '-p', str(pid), '-d', 'txt', '-Fn'],
                           capture_output=True, text=True).stdout.splitlines()
    return pid if 'n' + str(home / 'bridge') in lines else None

def check():
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_verify_locations(cadata=Path('Memora.cer').read_bytes())
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context))
    with opener.open('https://' + Path('address').read_text() + '/', timeout=4) as response:
        if b'/pair' not in response.read():
            raise RuntimeError('The pairing page did not load.')
    print('Phone gateway ready at https://' + Path('address').read_text() + '/')
    print('Local setup page:', home / 'connect.html')

pid = current()
if args.action in ('stop','renew'):
    if pid:
        os.kill(pid, signal.SIGTERM)
        for _ in range(60):
            if not current():
                break
            time.sleep(.1)
        else:
            raise SystemExit('Could not stop this Memora bridge.')
    Path('enabled').unlink(missing_ok=True)
    if args.action == 'stop':
        print('Phone access stopped. Other Memora services were left running.')
        raise SystemExit(0)
    for f in ('device.pem','device.key','Memora.cer'):
        Path(f).unlink(missing_ok=True)
elif pid:
    check()
    raise SystemExit(0)
elif args.action == 'status':
    raise SystemExit('Phone access is not running.')

iface = os.environ.get('MEMORA_WIFI_INTERFACE','en0')
if not iface.startswith('en') or not iface[2:].isdigit():
    raise SystemExit('Select a local Ethernet or Wi-Fi interface.')
ip = ipaddress.IPv4Address(run('/usr/sbin/ipconfig','getifaddr',iface))
if not ip.is_private or ip.is_loopback or ip.is_link_local:
    raise SystemExit('Connect the Mac to your private Wi-Fi first.')
if args.action == 'resume' and (not Path('address').exists() or Path('address').read_text() != f'{ip}:{port}'):
    raise SystemExit('Wi-Fi address changed. Review your network, then renew the Memora certificate.')
hostname = run('/usr/sbin/scutil','--get','LocalHostName') + '.local'
env = dict(os.environ, GOCACHE=str(home.parent / 'go-cache'))
subprocess.run(['go','build','-trimpath','-o',str(home / 'bridge'),'.'], cwd=repo/'phone',env=env,check=True)
subprocess.run(['swift','-module-cache-path',str(home.parent/'swift-cache'),str(repo/'scripts/phone/qr.swift'),
                f'https://{ip}:{port}/'],check=True)
cmd = [str(home / 'bridge'),'-address',str(ip),'-hostname',hostname]
with open('bridge.log','w') as out:
    p = subprocess.Popen(cmd + (['-preview'] if args.preview else []), start_new_session=True,
                         stdin=subprocess.DEVNULL, stdout=out, stderr=out)
for _ in range(60):
    time.sleep(.1)
    if p.poll() is not None:
        raise SystemExit('Bridge exited. Check ' + str(home/'bridge.log'))
    if current() == p.pid:
        check()
        Path('enabled').touch()
        break
else:
    p.terminate()
    raise SystemExit('Phone bridge did not start.')
