#!/usr/bin/env python3
"""Check a Google app password and save SMTP settings locally."""
import getpass
import os
from pathlib import Path
import re
import smtplib
import ssl
import tempfile

settings = Path(__file__).resolve().parent / '.memora.properties'
address = input('Gmail address: ').strip()
if not re.fullmatch(r'[A-Za-z0-9._%+-]+@gmail\.com', address, re.I):
    raise SystemExit('Enter a Gmail address.')
secret = getpass.getpass('Google app password (hidden): ').replace(' ', '')
if not re.fullmatch(r'[A-Za-z]{16}', secret):
    raise SystemExit('Enter the 16 letters from Google App Passwords.')
try:
    with smtplib.SMTP('smtp.gmail.com', 587, timeout=12) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        smtp.login(address, secret)
except OSError:
    raise SystemExit('Gmail connection or authentication failed. Check your network and app password.')

lines = settings.read_text().splitlines() if settings.exists() else []
with tempfile.NamedTemporaryFile(mode='w', dir=settings.parent, prefix=settings.name+'.', delete=False) as out:
    for line in lines:
        if not line.startswith(('spring.mail.', 'memora.mail.')):
            print(line, file=out)
    print('spring.mail.host=smtp.gmail.com', file=out)
    print('spring.mail.port=587', file=out)
    print('spring.mail.username='+address, file=out)
    print('spring.mail.password='+secret, file=out)
    print('memora.mail.from='+address, file=out)
os.replace(out.name, settings)
print('Gmail verified. Restart Memora with ./start.sh to enable delivery.')
