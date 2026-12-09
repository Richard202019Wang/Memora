#!/usr/bin/env python3
"""Save Google web OAuth credentials on the local machine."""
import getpass
import os
from pathlib import Path
import re
import tempfile

settings = Path(__file__).resolve().parent / '.memora.properties'
print('Google OAuth client type: Web application')
print('Authorized redirect URI: http://127.0.0.1:8080/login/oauth2/code/google')
client = input('Client ID: ').strip()
if not re.fullmatch(r'[A-Za-z0-9_-]+\.apps\.googleusercontent\.com', client):
    raise SystemExit('Enter a Google web client ID.')
secret = getpass.getpass('Client secret (hidden): ').strip()
if not re.fullmatch(r'[A-Za-z0-9_-]{16,}', secret):
    raise SystemExit('Enter the OAuth client secret from Google Auth Platform.')
lines = settings.read_text().splitlines() if settings.exists() else []
if any(re.match(r'^\s*memora\.logto\.google\s*[:=]\s*\S', line) for line in lines):
    raise SystemExit('Google sign-in is already configured through Logto.')
with tempfile.NamedTemporaryFile(mode='w', dir=settings.parent, prefix=settings.name+'.', delete=False) as out:
    for line in lines:
        if not line.startswith(('memora.google.client-id=', 'memora.google.client-secret=')):
            print(line, file=out)
    print('memora.google.client-id='+client, file=out)
    print('memora.google.client-secret='+secret, file=out)
os.replace(out.name, settings)
print('Saved locally. Restart Memora to test Continue with Google.')
