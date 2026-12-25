# Release notes

## 1.0.0-rc.3 · December 25, 2026

[Upgrade and verification](docs/rc3.md) · [Public tour](https://richard202019wang.github.io/Memora/) · [Release files](https://github.com/Richard202019Wang/Memora/releases/tag/v1.0.0-rc.3)

Questions submitted just after a save can now wait for a small update to finish indexing. The assistant checks the database again and returns `indexing` if work remains. This wait leaves the shared reader available to other accounts. Larger backlogs show progress immediately.

Phase 48 adds [optional macOS login startup](docs/mac-login.md) for local source installations. The per-user job runs a pinned build on loopback and reuses existing containers. Reinstall the login item after changing builds or credentials.

Phase 47 adds [sync activity](docs/sync-activity.md) with per-connection history, scheduled check times and retries for temporary failures. Flyway V31 retains up to ten operational summaries per connection. Authentication and verification prompts require user action.

Phase 46 adds English and Simplified Chinese privacy and terms pages. The downloadable site includes both language versions and their stylesheet. Release tests follow the language links inside the ZIP.

Phase 45 adds a [read-only YouTube playlist](docs/youtube.md) with separate consent, scheduled refresh and bilingual search. Flyway V30 stores encrypted grants and preferences. Grant keys live outside PostgreSQL. Existing Google sign-in scopes stay unchanged.

Phase 44 adds explicit online place searches in the note editor, picker and private map. The server supports occasional keyless Photon queries and an optional server-side Geoapify key. Local search remains independent, and online suggestions require a click. See [limits and privacy](docs/private-map.md).

Phase 43 adds address-first place entry, local reuse of the signed-in user's mapped addresses, map picking and a separate list of addresses awaiting a location. Flyway V29 preserves existing points and allows an address to be stored without a point.

Phases 40–42 separate the personal board from connected saves and add [local place extraction and nearby questions](docs/private-map.md). Flyway V27–28 preserve existing pins and support multiple locations per note. The map starts with offline reference data. Street requests require explicitly switching to the online layer. PostGIS remains optional.

Phases 34–39 add [connected accounts](docs/connectors.md) to the private web client. The optional Mac helper supports visible Rednote posts, browser bookmark exports and public GitHub Stars. Imported notes retain the source and survive replays or disconnection. The private map stores user-confirmed pins. Gallery limits are now 20 PNG, JPEG or WebP images and 24 total attachments per note, with the existing byte and pixel limits. Flyway V25 and V26 add connection records and pins. Back up before upgrading.

Phases 16 and 17 add [note types, related notes and in-app reminders](docs/organization.md) to the private web client. Flyway V23–V24 add organization metadata and reminder storage. Make and verify an encrypted backup before upgrading. The local worker checks existing indexed notes in the background. Automatic detection can miss dates or select irrelevant ones.

Phase 33 adds [continuous delivery](docs/delivery.md). A matching release tag publishes verified files and a multi-platform server image. Private upgrades remain a local decision.

Phase 32 adds [Helm and Argo CD templates](docs/gitops.md) for a disposable web and import lab. Both charts are off by default. No local runtime, release workflow or private data changes are required.

## 1.0.0-rc.2 · December 14, 2026

[Open the product tour](https://richard202019wang.github.io/Memora/) · [Try the sample notebook](https://richard202019wang.github.io/Memora/#demo) · [Upgrade guide](docs/attachments.md#upgrade-backup-and-verification)

Phase 30 brings the source reader to the signed-in web app. A wide screen keeps the selected note alongside the answer. On mobile, tap a citation to open a sheet. Swipe between photographs, inspect an original, select a PDF page or start playback from a transcript position. The editor supports touch reordering and numbered position controls.

Phase 31 publishes the bilingual product tour and interactive guest notebook on GitHub Pages. The guest build uses fictional data and runs without a private server. The [release checks](docs/rc2.md) describe the coverage and remaining limitations.

- The assistant now offers a separate second reading, one-click web ratings, and a bounded check when short notes were missed. A written correction is optional.
- Phases 24–29 add [ordered private attachments](docs/attachments.md), local PDF and audio extraction, optional public article capture, and citations that can open a particular attachment segment. The full editing and playback experience is available on desktop and mobile web.
- Upgrade with an encrypted backup and verified restore before V20–V22. The default per-owner original storage budget is 5 GiB. Explicit zero disables it. The first migration preserves old photos and reindexes them. Reattach original PDFs and recordings if you saved only text in a prior version.

- Phase 21 adds the bilingual [Memora tour](web/showcase/README.md), source links and locally bundled illustrations and photos.
- Phase 22 adds a temporary guest notebook with 13 fictional examples, clickable original sources and an optional local Ollama reader. Guest changes stay separate from the private notebook.
- Phase 23 adds an interactive engineering guide, [architecture diagrams](docs/architecture.md), [reader results](docs/evaluation/README.md) with reproducible scoring, and a single-file HTML export. The product tour itself works without a database.

## 1.0.0-rc.1 · December 12, 2026

This candidate brings the notebook, phone gateway, background workers and observability work into one checkout. The reference environment is an M1 Pro Mac with 16 GB of unified memory.

### Highlights

- Save notes, screenshots, links and searchable photo captions. Use the English or Simplified Chinese interface on the web.
- Ask questions locally, open the source behind an answer and correct it. Feedback uses per-account revisions and source freshness checks.
- Import batches, inspect storage usage, share identical images within an account and rehearse encrypted recovery.
- Pair a phone over private HTTPS. The native Expo preview supports photo capture, favorites, editing, search and cited answers.
- Developers can inspect response timelines in Grafana using the request ID from the server log or browser developer tools. The notebook has no diagnostic controls. The OpenTelemetry integration is opt-in and exports to local Tempo. See the [worked example](docs/tracing.md#worked-example).

### Upgrade

1. [Back up and verify](docs/backup.md) before moving an older database to the current Flyway migrations through V19. Keep the previous checkout and matching backup for recovery.
2. Use JDK 21, Node 24, Maven and Docker Compose. The [launcher](start.sh) performs a clean build to remove stale web assets. The server artifact now has the stable path `memora-server/target/memora-server.jar`. Update any custom worker commands.
3. Restart the service. Sign in again and check a saved note, an original image and a citation. Existing Phase 14 installations already on V19 require no additional schema migration.
4. Enable [tracing](docs/tracing.md) only on a trusted host. Keep the local metrics and trace ports off public networks. On rollback, restore the matching backup in a separate database before starting older code.

### Validation

The local candidate passed 149 Java tests, nine web tests, four mobile tests, Go gateway tests and 19 browser/API groups. Automated accessibility checks found no violations across 30 tested states. Separate checks covered the phone gateway, media, batch import, storage, recovery, slow requests, both mobile JavaScript exports and real trace lookup in Grafana. Simulated notebooks were used for functional checks. See [reproduction steps](scripts/e2e/README.md).

### Known limitations

- Native hardware testing, device signing, public hosting and full offline synchronization are pending. Keep the Mac awake for phone use. The Expo preview requires a separate development process.
- Use the web client for Google linking, profile edits, submitting corrections and advanced imports. PDF and voice imports retain extracted text only.
- Retrieval can omit or misinterpret evidence. Diagnostic timelines can be incomplete when the collector is unavailable or a queue fills. Trace storage is temporary.
