# Phase 11 · React web client

Run the usual `./start.sh` at the repository root. Node.js 24 with npm is needed at build time. Maven runs `web/build.sh` during generate-resources, checks strict TypeScript and bundles the client into the JAR at `/assets/memora.js`. Existing CSS, fonts, icons, manifest and offline page remain in Spring static resources. No CDN, external scripts, separate development server or CORS changes are required. Build from a clean target when switching from an older release.

[Open the public demo](https://richard202019wang.github.io/Memora/#demo) for a guest-only experience with 13 sample notes. Its [build](showcase/README.md) has no private API connection.

## How it works

- [main.tsx](src/main.tsx) selects the hash route. The board and assistant stay mounted while the signed-in user navigates. Logout resets the page and informs the other tabs.
- [client.ts](src/client.ts) handles the current session and CSRF-protected writes. The app persists only view and language choices and a tab notification marker in local storage. Credentials, full notes, images and transcripts are excluded.
- [Board](src/Board.tsx) reads server-filtered pages of 20 notes, aborts superseded searches and tracks processing photos. [Editor](src/Editor.tsx) preserves a draft if a write fails. [Media](src/Media.tsx) releases audio devices and object URLs when the preview closes.
- [Assistant](src/assistant/index.tsx) consumes newline-delimited events. Only the finished result enters local history. Request IDs stay in the response headers for [developer diagnostics](../docs/tracing.md). The web client does not store them or link to monitoring tools. [Correction payloads](src/assistant/model.ts) keep the IDs and revisions of the supporting notes.
- [SourceReader](src/assistant/SourceReader.tsx) opens the current original alongside the answer or in a mobile sheet. [Archive](src/Archive.tsx) selects a specific photo, page, paragraph or timestamp and provides the original download.
- [Account](src/Account.tsx) shows deduplicated attachment usage and manages local passwords. [Preferences](src/Preferences.tsx) keeps the default answer language separate from both the interface language and a one-time choice in Ask.

## Check a change

From the repository root run the following commands. The script installs the locked dependencies on first use and after lock changes. For a fresh dependency install, run `npm ci --prefix web --ignore-scripts`.

```sh
./web/build.sh
npm test --prefix web
./scripts/check-client.sh
(cd memora-server && mvn -B -ntp clean verify)
```

Use the [browser acceptance guide](../scripts/e2e/README.md) on an isolated database to exercise real HTTP flows. Run the resilience checks after Maven has copied the static resources. Restart the JAR after rebuilding it to serve changes.
