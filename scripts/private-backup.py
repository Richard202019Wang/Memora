"""Create or rehearse recovery of a local encrypted PostgreSQL snapshot with OpenSSL 3."""
import argparse
from datetime import datetime, timezone
import os
from pathlib import Path
import subprocess
import tempfile

os.umask(0o077)
scripts = Path(__file__).resolve().parent
home = Path(os.environ.get("MEMORA_BACKUP_HOME", Path.home() / ".memora")).resolve()
if home.is_relative_to(scripts.parent):
    raise SystemExit("Choose a private backup location outside the checkout.")
keys = home / "recovery"
key, cert = keys / "recipient.key", keys / "recipient.crt"
archives = home / "backups"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("action", choices=["create", "verify", "extract"])
parser.add_argument("archive", type=Path, nargs="?")
args = parser.parse_args()
if (args.action == "create") != (args.archive is None):
    parser.error("Supply an archive only for verify or extract.")

def openssl(*args):
    subprocess.run(["openssl", *args], check=True)

def ensure_keys():
    if not keys.exists():
        if args.action != "create":
            raise SystemExit("Restore the original recovery keys first.")
        keys.mkdir(mode=0o700, parents=True)
        openssl("req", "-quiet", "-new", "-x509", "-newkey", "rsa:3072", "-noenc",
                "-keyout", key, "-out", cert, "-days", "3650", "-subj", "/CN=Memora Backup")
    if not key.is_file() or not cert.is_file() or key.stat().st_mode & 0o077:
        raise SystemExit("Check the original private recovery key and certificate. Private key access must be owner-only.")

ensure_keys()
archives.mkdir(mode=0o700, parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(dir=home) as folder:
    temporary = Path(folder)
    if args.action == "create":
        env = dict(os.environ, MEMORA_BACKUP_DIR=folder)
        raw = Path(subprocess.check_output([scripts / "backup.sh"], text=True, env=env).strip())
        stamp = datetime.now(timezone.utc).strftime("encrypted-%Y%m%dT%H%M%SZ-")
        directory = Path(tempfile.mkdtemp(dir=archives, prefix=stamp))
        sealed = directory / "snapshot.cms"
        openssl("cms", "-encrypt", "-binary", "-stream", "-aes-256-gcm", "-outform", "DER",
                "-in", raw, "-out", temporary / "backup", "-recip", cert, "-keyopt", "rsa_padding_mode:oaep")
        (temporary / "backup").replace(sealed)
        Path(str(raw) + ".sha256").replace(directory / "snapshot.dump.sha256")
        print(sealed)
    else:
        sealed = args.archive.resolve(strict=True)
        raw = temporary / "snapshot.dump"
        openssl("cms", "-decrypt", "-binary", "-inform", "DER", "-in", sealed,
                "-inkey", key, "-recip", cert, "-out", raw)
        digest = raw.with_suffix(".dump.sha256")
        digest.write_bytes(sealed.with_name(digest.name).read_bytes())
        subprocess.run([scripts / "verify-backup.sh", raw], check=True)
        if args.action == "extract":
            recovery = Path(tempfile.mkdtemp(dir=archives, prefix="private-restore-"))
            digest.replace(recovery / digest.name)
            print(raw.replace(recovery / raw.name))
