# Memora

[![Verify Memora](https://github.com/Richard202019Wang/Memora/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/Richard202019Wang/Memora/actions/workflows/verify.yml)

Memora is a self-hosted notebook for English and Simplified Chinese. Save a photo, a thought or a document excerpt. Ask a question in either language and open the original note behind each answer. The models run on your computer.

[Quick start](#quick-start) · [User guide](docs/using-memora.md) · [Mobile](mobile/README.md) · [API](docs/api.md) · [Roadmap](#development-roadmap) · [Changes](CHANGELOG.md)

![Memora board with sample notes, favorites, voice transcripts and checklists](docs/images/board.png)

## Try the product tour

Build the independent bilingual [product site](web/showcase/README.md) with `cd web && npm ci --ignore-scripts && npm run site`. Open `web/target/site/index.html` in a browser. The tour uses fictional examples and local assets. The notebook runs separately. Select **Try the demo** for an editable guest notebook. [Run the local demo reader](web/showcase/README.md#phase-22--guest-notebook) for free-form AI questions.

## Quick start

The reference setup is an Apple Silicon Mac with 16 GB of memory. Install JDK 21, Maven 3.9.x, Node.js 24 with npm, Docker Compose v2, Python 3, Tesseract OCR, curl, OpenSSL and shasum. Start Docker Desktop. Use a fresh checkout for this demo.

```sh
git clone https://github.com/Richard202019Wang/Memora.git
cd Memora
./start.sh --mailpit
```

1. Open [Memora](http://127.0.0.1:8080/) and register with `demo@example.test`. Read the verification code in the [local test inbox](http://127.0.0.1:18025/). Anyone on the host can read this inbox. Use synthetic data.
2. Save a note titled **Ceramics class** with the text “The Saturday pottery workshop starts at 11 am in Studio 4.”
3. When the local models finish loading, open **Ask Memora** and ask “When is my pottery workshop?” Check the citation with **Open note**.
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

| Phase | Status in this release |
| --- | --- |
| 1–4 · Notebook, accounts, AI and web | Available. Includes email verification, [Google sign-in](docs/using-memora.md#google-sign-in-for-local-development), bilingual photo captions and source corrections. |
| 5–7 · Mobile web, media, storage and imports | Available. [Private pairing](docs/phone.md), [media setup](docs/media.md), storage limits, recovery checks and restartable imports. |
| 8–9 · Operations and release checks | Local metrics, CI, an isolated worker scaling lab and [browser and load tests](docs/mobile-release.md). Physical phone validation remains open. |
| 10 · Public domain | Deferred. The default installation stays private. |
| 11 · React web | Available on the Spring Boot origin. |
| 12 · Native client | Preview. Hardware testing and signed distribution are pending. Use the web for feedback editing, PDF, voice and batch imports. |
| 13 · Offline synchronization | Deferred. The mobile web scratchpad can export a temporary draft. |
| 14 · Grafana | Optional local dashboard for API, model stages and Java heap. |
| 15–18 · Further proposals | Backup scheduling, note relationships, proactive reminders and wider cluster deployment remain proposals. |
| 19 · OpenTelemetry and Tempo | Optional per-request timing with a local trace viewer. |
| 20 · Release | Release candidate. See [validation and limitations](CHANGELOG.md). |
| 21 · Product site | Independent bilingual website with a product tour and links to the source. |
| 22 · Guest demo | Temporary edits and cited examples. An optional loopback-only reader selects evidence from sample notes. |

## Verification

See [Contributing](CONTRIBUTING.md) for local checks and the [acceptance guide](scripts/e2e/README.md) for isolated integration tests. GitHub Actions runs on pull requests and pushes to `main`. It uses standard Ubuntu runners with synthetic data. The Mac hosts the running application independently.

```sh
python3 scripts/health.py
# Optional services, when enabled
python3 scripts/check-grafana.py
python3 scripts/check-tracing.py
```
