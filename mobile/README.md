# Memora for iPhone and Android

The React Native client uses Expo SDK 58 and TypeScript. It renders native controls and shares the existing Spring Boot API and HTTPS phone bridge with the web app. No paid API, Apple Developer Program membership or cloud build is required for the iPhone Expo Go preview.

## Open on your iPhone

1. Run **Start Memora.command** and **Connect Phone.command** on the Mac. Follow the [phone setup](../docs/phone.md) to verify the local certificate and trust it on your iPhone. Keep both devices on the same trusted private Wi-Fi. Keep the private setup page on the Mac.
2. Install [Expo Go for SDK 58](https://expo.dev/go) on the iPhone. Sign in with your Expo account. This account is separate from your Memora account.
3. Open **mobile/Open on iPhone.command** on the Mac. The launcher checks the phone bridge, installs dependencies if needed, and runs Expo CLI's account check. If prompted, sign in to [the same Expo account](https://docs.expo.dev/get-started/start-developing/). Never paste passwords into chat.
4. Scan the QR code **in Terminal** with the iPhone camera to open the native project in Expo Go. The QR on the Mac setup page opens the web version. Allow Local Network access for Expo Go.
5. In the native client, type the Mac setup page's HTTPS address or just its private IPv4 number. Tap **Connect**, enter the 12-digit pairing code if asked, then use your Memora username or email and password. Google-first accounts can set a Memora password from the web profile. The code changes when the bridge restarts.
6. Keep the Metro terminal open while using the preview. Stop it with Control-C afterward. Metro shares development code over the LAN on port 8081. Use a trusted network, private accounts for development, and only trusted projects inside Expo Go. Sign out from the avatar before switching projects or lending your phone.

The launcher needs Node 24.3+ in the 24.x series, npm and the existing Mac phone prerequisites. To run it manually from this folder, use the following commands after starting the bridge.

```sh
npm ci --ignore-scripts
npx expo login
npm start
```

If the phone cannot open Metro, verify both Wi-Fi addresses, local network permissions and SDK compatibility. If pairing fails, check the current address, certificate fingerprint, trust and code on the Mac. Do not bypass TLS warnings. The app accepts private IPv4 addresses on ports 8443 and 18443 only. No public tunnel is required.

## Native features

- Pair, register with an email code, reset a password and sign in or out.
- Switch between English and Simplified Chinese. Tap the avatar for profile, original photo usage and synced answer-language preferences.
- Browse and search in pages of 20. Pull to refresh. Filter by favorite, photo, text or existing voice transcript. Tap a heart to sync it across devices.
- Create, edit and delete notes. Use the camera or photo library. Leave the title blank for automatic analysis. The app converts unsupported formats such as HEIC and resizes large images locally when needed. The server keeps the uploaded file, which can differ from the file in Photos.
- Ask questions, cancel, clear recent answers, scan all notes, review existing corrections and open original citations. The app waits for complete answers and retries while indexing.

Use the web client for Google linking, editing a profile, submitting corrections, PDF and audio imports, or batch imports. The native app needs an active connection. Only the interface language and last successful host are written to AsyncStorage. The OS manages session and pairing cookies. Image pickers may create temporary files on device. Pending edits are in memory and can be lost on session expiry or app termination.

## Local builds

Expo Go runs the iPhone preview. Standalone iOS installation requires Xcode and device signing. To build locally with Xcode and a configured development team, use `npm run ios -- --device`. The iPhone must still trust the Mac's public certificate.

Android apps use a dedicated build for the bridge's private certificate. A standard Expo Go installation on Android may not trust user-installed roots. Install the Android SDK, JDK and local Expo Android prerequisites. From this folder on the Mac, run

```sh
export MEMORA_ANDROID_BRIDGE="$PWD/../.memora-phone/live"
npx expo prebuild --platform android --no-install
npm run android -- --variant release --device
```

The [config plugin](plugins/withMemoraBridge.cjs) checks the leaf address, issuer signature and validity before copying only the public CA into ignored native resources. Android's [network security configuration](https://developer.android.com/privacy-and-security/security-config) scopes trust to the bridge IP and disallows cleartext for it. Rebuild after address or certificate changes. Allow local network access when prompted. Keep generated builds private. Never copy device keys or the pairing page into the project.

## Verification

Run from this folder after dependency installation.

```sh
npm run typecheck
npm test
npm run bundle
```

The Jest native component test uses a mocked transport. The bundle step exports JavaScript for both mobile platforms. Neither step installs or signs a binary.

For integration, follow the [isolated preview instructions](../scripts/e2e/README.md) including the Playwright NODE_PATH and the separate phone bridge on port 18443. Run `npm run test:preview`. This registers one synthetic Mailpit account and checks the TypeScript client against real HTTPS by simulating the native cookie jar in Node. It checks session rotation, profile, CRUD, search, favorites, one citation, byte-for-byte photo retrieval and sign-out. Set MEMORA_SKIP_AI=1 to skip only the assistant check.

On hardware, confirm the pairing prompt, login, camera access, photo retrieval from a citation, foreground reconnect and logout. Also verify that a note created in the app appears on the same web account after refresh.
