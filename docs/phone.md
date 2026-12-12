# Phase 5 · Pair a phone on private Wi-Fi

The phone uses Memora as a mobile web app. All accounts and notes stay on the existing server. The device needs the Mac awake and reachable on the same trusted Wi-Fi. No router changes, public tunnel, paid hosting or Apple developer account are required.

## First connection

1. On the Mac, start Memora and double-click **Connect Phone.command**. This requires Python 3.10+, Go 1.24+, and Apple's Swift command-line tools. It builds a local HTTPS bridge and opens a private setup page. The default interface is en0. Select a different Wi-Fi interface with `MEMORA_WIFI_INTERFACE=en1` if needed.
2. Send only **Memora.cer** from the setup page to the phone over AirDrop or USB. Verify the displayed SHA-256 fingerprint before trusting it. Leave the pairing page and private key on this Mac. Never install a certificate delivered by an unknown site.
3. On an iPhone, [install the downloaded profile](https://support.apple.com/en-us/102400). Then follow [Apple's manual trust steps](https://support.apple.com/en-ca/102390) in Settings → General → About → Certificate Trust Settings. On Android, use the trusted credentials settings to [install a CA certificate](https://support.google.com/pixelphone/answer/2844832?hl=en). Do not continue through a browser certificate warning.
4. Scan the address QR on the Mac or type the address in Safari or Chrome. Enter the 12-digit code from the Mac. Each paired browser still needs a Memora email or username and password. Google sign-in uses the desktop loopback callback. For a Google-first account use the Mac profile to set a Memora password before signing in on the phone.
5. Add the site to your home screen. A standalone web app may need to pair and sign in separately. A previously loaded app can use a temporary draft pad if the Mac becomes unreachable. Download the plain text before closing the page. Reconnect and import the draft into a blank note. The app never caches the private collection offline.

## Access and removal

The bridge accepts HTTPS on the selected private IPv4 address and TCP 8443. Only clients on the directly connected subnet within the same /24 are allowed. It restricts hosts, origins and routes, requires a pairing cookie, preserves Spring CSRF protection and sends Secure, HttpOnly session cookies. The upstream stays on 127.0.0.1. All mobile clients share the upstream loopback rate limit. The per-start pairing secret allows several browsers to pair. It expires on restart. The browser pairing cookie expires after 30 days or a restart, whichever comes first.

The signing key exists only during certificate generation. Its public certificate is a trust anchor on the phone. The Mac keeps one server key under the owner-only ignored `.memora-phone/live` directory. Do not share that directory. The certificate lasts 180 days. Double-click **Stop Phone.command** to stop the bridge and disable automatic resume. Remove the profile or CA from the phone when no longer needed. Stopping and starting invalidates all paired browsers. This does not revoke existing Memora sessions on the Mac.

**Start Memora.command** resumes a previously enabled bridge on the same IP. Stop it before leaving your trusted network. After a network change or expiry, remove the old CA, verify your private network and run `python3 scripts/phone/bridge.py renew` from the repository root, then open **Connect Phone.command** and repeat pairing. If Wi-Fi isolates clients, use a private network with peer connectivity. Do not forward the port on your router.

## Local acceptance

From `phone`, run `go test ./...`. For the mobile browser test start the [isolated test app](../scripts/e2e/README.md), run `python3 scripts/phone/bridge.py start --preview` and then `node scripts/e2e/phone.cjs` with the test dependencies. This dedicated bridge uses a different CA on 18443 and only connects to 18150. Node checks the complete TLS chain and host address. A disposable Chrome context pins the test public key without modifying system trust. Stop it with `python3 scripts/phone/bridge.py stop --preview`.
