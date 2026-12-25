# Memora

[![Verify Memora](https://github.com/Richard202019Wang/Memora/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/Richard202019Wang/Memora/actions/workflows/verify.yml)

**Find the original behind an answer.** Memora is a bilingual, self-hosted AI notebook built by [Richard Wang](https://github.com/Richard202019Wang). Ask where a photograph was taken or what a meeting decided. Open the matching photo, PDF page, recording timestamp or saved paragraph to check the answer.

**[Try the live demo](https://richard202019wang.github.io/Memora/#demo)** · [Product tour](https://richard202019wang.github.io/Memora/) · [Engineering](#engineering) · [Evaluation](docs/evaluation/README.md) · [Run locally](#quick-start) · [Releases](https://github.com/Richard202019Wang/Memora/releases) · [RC3 checks](docs/rc3.md)

![The signed-in web reader with an example Mount Fuji question, two citations and the selected photograph](docs/images/reader-desktop.png)

*The private React client, shown with fictional data from the [browser fixture](scripts/e2e/reader.cjs). [Photo credits](web/showcase/credits.txt).*

## Try the demo

Open the [guest notebook](https://richard202019wang.github.io/Memora/#demo) without signing in. Choose the Tokyo sushi question, open both sources, then edit a sample note and search for the changed words. Switch between English and Simplified Chinese.

The static demo contains 13 fictional notes. Guided questions use labeled example answers. Other queries search the text in your browser. Changes disappear on reload. The private server, live Ollama inference, uploads and accounts stay on your own machine.

<details>
<summary>Build the tour or open a portable copy</summary>

From this checkout, build the [independent product tour](web/showcase/README.md) with Node 24 and npm. The tour needs no account, database or GPU.

```sh
cd web
npm ci --ignore-scripts
npm run site
open target/Memora.html
```

On other platforms, open `web/target/Memora.html` in a browser. The file contains its own photos, fonts, scripts and sample notebook. Click **Try the demo**, choose the Tokyo question and open both sources. Edit a fictional note or switch languages. **Reset** restores the 13 samples. Edits stay in the tab and disappear on exit or refresh.

![An illustrative question with two clickable sources in the guest notebook](docs/images/guest.png)

The single file offers labeled examples and text search. To ask free-form questions with a local model, start Ollama with `qwen3:4b-instruct` installed, run `npm run preview -- --ai` in `web/` after building, then open [the local demo](http://127.0.0.1:4173/#demo) on that computer. The preview quotes selected sample notes. See [how the two modes differ](web/showcase/README.md#phase-22--guest-notebook) and [photo credits](web/showcase/credits.txt).

</details>

## Engineering

| What was tested | Result | What the result measures |
| --- | --- | --- |
| [Local AI evidence selection](docs/evaluation/README.md) | 149/162 exact sets | 4B reader on fixed synthetic candidates. The 1.075 s median covers selection only. |
| [Attachment concurrency](docs/evaluation/archives.md) | 72/72 files matched, 72/72 foreign reads denied | Six workers, two accounts and 24 notes. One of six competing edits committed. |
| [Kubernetes worker lab](docs/cluster.md) | 640/640 notes verified | Two worker pods processed 32 synthetic batches in a disposable environment. |

Explore [the architecture](docs/architecture.md), [interactive request flows](https://richard202019wang.github.io/Memora/#engineering) and [benchmark cases](https://richard202019wang.github.io/Memora/#benchmarks).

| Area | Question to explore | Implementation |
| --- | --- | --- |
| Frontend | How does a streamed answer become a citation you can open and edit? | [Source reader](web/src/assistant/SourceReader.tsx) · [Stream](web/src/assistant/stream.ts) · [Corrections](web/src/assistant/CorrectionEditor.tsx) |
| Java backend | Can two notes share one original and still have independent histories? | [Spring Boot](memora-server/src/main/java/com/memora/memory/MemoryService.java) · [Image store](memora-server/src/main/java/com/memora/memory/ImageStore.java) · [PostgreSQL keys](memora-server/src/main/resources/db/postgresql/V17__shared_image_originals.sql) |
| AI and retrieval | If search finds both sources, why can an answer still omit one? | [Retrieval](memora-server/src/main/java/com/memora/assistant/NoteIndex.java) · [Group reader](memora-server/src/main/java/com/memora/assistant/ShortNoteReader.java) · [Failure cases](docs/evaluation/README.md#read-the-failures) |
| Infrastructure | Where did 3.30 seconds go, and how do two workers share an import queue? | [Trace in Grafana](docs/tracing.md#worked-example) · [Worker](memora-server/src/main/java/com/memora/batch/BatchWorker.java) · [Kubernetes lab](docs/cluster.md) |

A full scan recovered missed notes but also introduced eight unrelated citations on a separate 20-question test. Memora keeps the first answer visible and shows a separate review on request. [Compare the tradeoffs](docs/evaluation/archives.md).

## On a phone

The [mobile web app](docs/phone.md) uses the same React client. Tap a source to open a sheet, swipe through photos, or select a page to inspect the highlighted passage. The private gateway requires the Mac and phone to share a trusted network. The separate [Expo client](mobile/README.md) is a preview.

<p>
  <img src="docs/images/reader-question.png" width="31%" alt="Question and two sources on the mobile web app">
  <img src="docs/images/reader-mobile.png" width="31%" alt="The selected photo and thumbnails in a sheet">
  <img src="docs/images/reader-pdf.png" width="31%" alt="Page two selected in an example document">
</p>

*Chrome touch emulation with sample data. Physical iPhone acceptance is still pending.*

## The private notebook

**Upgrading from RC2?** Verify an [encrypted backup](docs/backup.md) first. Migrations V23–V31 add [organization and reminders](docs/organization.md), [connected accounts](docs/connectors.md), [private places](docs/private-map.md), [YouTube](docs/youtube.md) and [sync history](docs/sync-activity.md). See the [upgrade notes](docs/rc3.md#upgrade-a-private-notebook) before starting a new server.

**Updating from v1.0.0-rc.1?** Stop older writers and verify a private backup before the first launch. The current server applies [attachment migrations V20–V22](docs/attachments.md). New imports can keep their originals. Older extracted text survives, but discarded originals cannot be recreated automatically.

In the signed-in web app, [add multiple photos, PDF files, audio or public articles](docs/media.md) to a note. Follow an answer to an image, page, timestamp or paragraph. **Check for more** keeps the previous answer for comparison without asking you to write a correction. The guest tour remains separate.

[User guide](docs/using-memora.md) · [Mobile](mobile/README.md) · [API](docs/api.md) · [Changes](CHANGELOG.md)

![Memora board with sample notes, favorites, voice transcripts and checklists](docs/images/board.png)

## Quick start

The reference setup is an Apple Silicon Mac with 16 GB of memory. Install JDK 21, Maven 3.9.x, Node.js 24 with npm, Docker Compose v2, Python 3, Tesseract OCR, curl, OpenSSL and shasum. Start Docker Desktop. Use a fresh checkout for this demo.

```sh
git clone https://github.com/Richard202019Wang/Memora.git
cd Memora
./start.sh --mailpit
```

1. Open [Memora](http://127.0.0.1:8080/) and register with `demo@example.test`. Read the verification code in the [local test inbox](http://127.0.0.1:18025/). Anyone on the host can read this inbox. Use synthetic data.
2. Save a note titled **Ceramics class** with the text “The Saturday pottery workshop starts at 11 am in Studio 4.”
3. When the local models finish loading, open **Ask Memora** and ask “When is my pottery workshop?” Select the source card to inspect the original.
4. Stop the server with Control-C. For everyday use, set up [email delivery](docs/using-memora.md#email-verification) and run `./start.sh` or double-click **Start Memora.command**. Existing installations with real SMTP settings should skip the Mailpit demo.

The first run needs internet access for dependencies, images, OCR packs and several GB of model weights. The launcher creates a private `.env`, starts PostgreSQL, prepares Ollama, builds the web client into the Spring Boot JAR and applies Flyway migrations. Keep the Mac awake while using it from your phone.

**Upgrading an existing installation?** Make and verify an [encrypted backup](docs/backup.md) first. Preserve the database volume, `.env`, `.memora.properties` and recovery key. Keep secrets and backups out of Git.

## What runs where

| Component | Responsibility |
| --- | --- |
| [React and TypeScript](web/README.md) | Web board, editor, imports, streaming answers, citations, corrections and profile settings. Spring Boot serves the built assets. |
| [React Native and Expo](mobile/README.md) | Native preview for capture, search, favorites and cited answers over a [private HTTPS gateway](docs/phone.md). |
| [Spring Boot and PostgreSQL](docs/api.md) | Account isolation, note revisions, originals, feedback and pgvector search. [Redis](docs/cache.md) optionally caches question vectors. |
| [Ollama and local retrieval](docs/retrieval.md) | Qwen3 4B Instruct reads evidence, Qwen3 Embedding 0.6B embeds text and Qwen3-VL 2B describes photos. Optional BGE reranking orders candidates. |
| [Background workers](docs/batches.md) | Index notes, prepare photos and resume interrupted imports. The [Kubernetes lab](docs/cluster.md) tests scaling with disposable data. |

A regular search can miss a relevant note. **Check every note** scans indexed passages more thoroughly and can take longer. Review citations before relying on an answer. [How recall works](docs/phase-3-recall.md) explains what a correction changes and the limits of the local reader.

## Investigate a slow answer

Use [Prometheus](docs/monitoring.md) and the [Grafana overview](docs/grafana.md) for trends. Enable the [local OpenTelemetry and Tempo integration](docs/tracing.md) to inspect individual requests. Developers can copy the response ID from the browser’s Network panel to the separate Grafana dashboard on the host. Diagnostic controls stay out of the notebook. A retry while indexing gets its own ID. Nested bars overlap, so adding their durations can double-count work.

Tracing is off by default. It records fixed operation names, elapsed times and status information. Keep Grafana and Tempo on loopback. Other users of the host can read local diagnostics. Phone access never requires publishing those ports.

## Development roadmap

| Phase | Status in this checkout |
| --- | --- |
| 1–4 · Notebook, accounts, AI and web | Available. Includes email verification, [Google sign-in](docs/using-memora.md#google-sign-in-for-local-development), bilingual photo captions and source corrections. |
| 5–7 · Mobile web, media, storage and imports | Available. [Private pairing](docs/phone.md), [media setup](docs/media.md), storage limits, recovery checks and restartable imports. |
| 8–9 · Operations and release checks | Local metrics, CI, an isolated worker scaling lab and [browser and load tests](docs/mobile-release.md). Physical phone validation remains open. |
| 10 · Public domain | Deferred. The default installation stays private. |
| 11 · React web | Available on the Spring Boot origin. |
| 12 · Native client | Preview. Hardware testing and signed distribution are pending. Use the web for feedback editing, PDF, voice and batch imports. |
| 13 · Offline synchronization | Deferred. The mobile web scratchpad can export a temporary draft. |
| 14 · Grafana | Optional local dashboard for API, model stages and Java heap. |
| 15 · Scheduled backups | Proposed. Encrypted snapshots and restore drills are available manually and during managed upgrades. |
| 16 · [Note types and connections](docs/organization.md) | Local purpose suggestions, editable categories, filters and related notes in the private web app. |
| 17 · [Reminders](docs/organization.md#phase-17--reminders) | In-app reminders for detected events, individual switches, manual times and an agenda. |
| 18 · Wider cluster deployment | Proposed. The worker lab runs with synthetic data. |
| 19 · OpenTelemetry and Tempo | Optional per-request timing with a local trace viewer. |
| 20 · Release | Release candidate. See [validation and limitations](CHANGELOG.md). |
| 21 · Product site | Independent bilingual website with a product tour and links to the source. |
| 22 · Guest demo | Temporary edits and cited examples. An optional loopback-only reader selects evidence from sample notes. |
| 23 · Engineering portfolio | [System and data diagrams](docs/architecture.md), interactive reader comparison, recorded failures and a self-contained demo export. |
| 24 · Unified storage | Per-account deduplication, ordered attachments, quota, revision checks and byte-range downloads. |
| 25 · Photo gallery | Select, paste and reorder up to 20 PNG, JPEG or WebP photos, choose a cover and open each original. |
| 26 · PDF | Original downloads and text by page with links into supported viewers. |
| 27 · Voice | Uploaded recordings and timestamped local transcripts with playback. |
| 28 · Article capture | Optional capture of public readable text, preview, recurring terms and paragraph links. |
| 29 · Evidence | Preserve attachment positions across retrieval and display separate review results. [Source selection, timing and stress tests](docs/evaluation/archives.md) |
| 30 · Source reader | Desktop side panel, mobile sheets, photo swipes, attachment ordering and PDF page selection. |
| 31 · Portfolio | [Public product tour](https://richard202019wang.github.io/Memora/), interactive demo, implementation links and measured results. |
| 32 · [Helm and Argo CD lab](docs/gitops.md) | Disabled. Both charts render zero resources by default. Offline checks cover manual deployment configuration. No live rollout has been tested. |

The public site serves a static tour and guest demo only. A custom domain and remote access to a private notebook remain separate deployment decisions.

## Phase 33 · [Continuous delivery](docs/delivery.md)

The [workflow](.github/workflows/verify.yml) builds and tests the server image on pull requests. Green pushes to `main` publish ARM64 and AMD64 images to GHCR. A matching version tag on main also publishes a GitHub Release. The [local launcher](start.sh) requires explicit approval to upgrade a private installation. It verifies an encrypted backup, tests the new release on a database copy and automatically restarts the previous version if the rollout fails before cutover. GitHub has no access to the Mac or its database.

## Phases 34–39 · [Connected accounts and private places](docs/connectors.md)

The signed-in web app imports visible Rednote posts and web images, Chrome or Safari bookmark exports, and public GitHub Stars. Choose **Connected accounts** in the profile. The optional [local helper](connectors/) runs on the Mac. It starts with manual sync and a single-use pairing code. The [setup guide](docs/connectors.md) explains how to resume, what gets saved and why coverage may be partial.

| Phase | Scope |
| --- | --- |
| 34 · Connectors | Account-bound pairing, revocable leases, incremental sync and receipts that preserve edits and deletions. |
| 35 · Rednote | A dedicated Chrome profile or a local archive. Video posts retain their descriptions and links only. Interactive verification can interrupt a sync. |
| 36 · Bookmarks | Import supported HTTPS bookmarks from a selected HTML file. |
| 37 · GitHub Stars | Read public repository metadata by username. |
| 38 · [Video platform assessment](docs/platform-feasibility.md) | Initial feasibility review. YouTube follows in Phase 45. Bilibili remains manual. |
| 39 · Private places | Filter by source, open the original from a citation, explore related notes, and pin confirmed coordinates to a locally rendered map. |

## Phases 40–44 · [Personal notes, collections and nearby search](docs/private-map.md)

The library opens on **My notes**. Switch to **Collections** to browse a single provider or **All** for a combined timeline. Ask Memora searches the entire account independently of these filters.

| Phase | Scope |
| --- | --- |
| 40 · Library | Separate personal notes from connected saves before pagination. |
| 41 · Places | Local Ollama proposes literal place names, with quoted context and offline lookup. Review suggestions before saving one or more pins per note. |
| 42 · Map | MapLibre, marker clusters, optional OSM street detail, distance filtering and cited questions scoped to nearby notes. Optional PostGIS narrows the distance search with a spatial index. |
| 43 · Addresses | Save a street address without coordinates. Choose a local match or mark a spot later. Only confirmed positions appear in nearby results. |
| 44 · Online search | Look up a business or street address on demand. Select a result to pin a note or explore nearby saves without downloading regional data. [Provider choices and limits](docs/private-map.md#phase-44--online-place-search). |

[Desktop map](docs/images/private-map.png) · [Phone layout](docs/images/private-map-mobile.png) · [Local setup and privacy](docs/private-map.md)

## Phase 45 · [YouTube playlists](docs/youtube.md)

Connect one of your own playlists from **Connected accounts → YouTube**. Browse it in a separate searchable view, then open a video on YouTube. A read-only Google grant lets the local server refresh the list every 30 minutes by default. Video metadata stays outside the notebook and AI search. [Google setup and limits](docs/youtube.md#configure-google-once).

## Phase 46 · Public policies

The product tour links to the [Privacy Policy](https://richard202019wang.github.io/Memora/privacy.html) and [Terms of Service](https://richard202019wang.github.io/Memora/terms.html). Both are static, bilingual documents covering the fictional demo, self-hosted notebooks and optional connected services. See [site verification](web/showcase/README.md#verification).

## Phase 47 · Sync activity

Open **Connected accounts** or **YouTube** to check the next scheduled attempt and the last ten runs. Manual, scheduled, retry and restart events are labeled separately. Network failures back off automatically. Sign-in and verification prompts wait for you. [Scheduling and recovery](docs/sync-activity.md).

## Phase 48 · macOS login

[Start Memora at login](docs/mac-login.md) with an optional per-user LaunchAgent. It reuses the local database and installed models, runs a tested JAR on `127.0.0.1:8080` and keeps YouTube checks independent of an open browser or Terminal. Reinstall the login item after changing credentials or upgrading.

## Verification

See [Contributing](CONTRIBUTING.md) for local checks and the [acceptance guide](scripts/e2e/README.md) for isolated integration tests. GitHub Actions uses standard Ubuntu runners with synthetic data. The Mac hosts the running application independently.

```sh
python3 scripts/health.py
# Optional services, when enabled
python3 scripts/check-grafana.py
python3 scripts/check-tracing.py
```
