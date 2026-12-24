# Phase 9 · Local acceptance checks

These tests create synthetic accounts, notes and corrections. Use a dedicated PostgreSQL test database with the app's Mailpit profile. They intentionally leave only synthetic records in the disposable environment so a failed run can be inspected. Do not use the normal web service or your personal database.

## Setup

1. Start PostgreSQL and Mailpit, then point a separate Memora instance at a newly created empty database on the PostgreSQL server. Set `MEMORA_DB_URL`, `MEMORA_DB_PASSWORD`, `SPRING_PROFILES_ACTIVE=mailpit`, and `SERVER_PORT=18150` in that instance's environment. Run it from an isolated directory without local mail or sign-in settings.
2. Confirm that Mailpit listens on `127.0.0.1:18025` and the application uses the local Ollama, embedding model, reader and OCR setup. The tests require preview mail mode and reject port 8080.
3. Install Node 22 or later and Google Chrome. From the repository root, use a temporary directory for the browser library and results.

```sh
export QA_OUTPUT="$(mktemp -d)"
npm install --prefix "$QA_OUTPUT" playwright-core@1.65.2 axe-core@4.10.3
export NODE_PATH="$QA_OUTPUT/node_modules"
export MEMORA_TEST_URL=http://127.0.0.1:18150
QA_AXE=1 node scripts/e2e/acceptance.cjs
node scripts/e2e/board.cjs
TRIAL_OUTPUT="$QA_OUTPUT/trial.json" node scripts/e2e/correction-trial.cjs
TRIAL_OUTPUT="$QA_OUTPUT/challenge.json" node scripts/e2e/correction-trial.cjs --challenge
```

Run the commands sequentially. All use real local model calls. Do not run concurrent assistant tests against this server. The four commands together request eight verification codes. The normal per-IP mail throttle applies.

## What to inspect

- `board.cjs` uses one additional temporary account to check the two board views, favorite persistence and removal, voice filtering, literal markup, task snippets and tile positions at phone and desktop widths.
- `acceptance.cjs` launches a new Chrome process with separate desktop and mobile browser contexts. The script exercises both UI languages, registration, profile editing, answer language preferences, password updates and recovery, UTF-8 imports, notes, PNG upload and OCR, source previews, streaming answers, correction management, account isolation and search beyond page one. It checks horizontal overflow on the tested pages and writes screenshots alongside `summary.json`. Review those screenshots for typography, contrast and visual balance. Mobile runs emulate a viewport and touch input in Chrome. The optional `QA_AXE=1` scans the captured states for automated WCAG 2.0 and 2.1 A/AA findings using axe-core and writes `accessibility.json`. This does not replace manual keyboard or screen reader checks.
- `correction-trial.cjs` creates two separate accounts with identical synthetic notes and saves four corrections to one of them. Each receives the same 20 questions. The script checks correction identity, source IDs, and isolation. The eight non-equivalent prompts change roles, time, requested information, identity or scope. Any correction applied to these prompts fails the run. Equivalent phrasing is a measured capability and may vary with the model.
- The optional `--challenge` split uses two additional notebooks, six corrections and 30 distinct questions. Each correction has a same-language variant and a language-switch variant. Languages describe the questions. User-written corrections retain their original wording.
- Exact-source matches count an answer as complete only when every expected ID appears and no extra IDs appear. They do not grade the wording of a generated answer. Latency covers one HTTP request per question per account after background indexing. P95 uses the nearest rank. Inspect the JSON for any regressions on questions without applicable corrections. If these examples inform any changes, treat the set as regression coverage and validate again on fresh examples.

After reviewing the results, stop the dedicated test instance and retire its disposable database. Keep generated output outside the repository.

## Phases 16–17 · Organization and reminders

Use the disposable setup above with the server in the America/Toronto time zone. Run `QA_AXE=1 node scripts/e2e/organizer.cjs` to check custom types, kNN, related-note navigation, reminder switches, scheduling, in-app alerts and layouts from 320 to 1440 px. Run `node scripts/e2e/organization-evaluation.cjs` separately for a [local model evaluation](../../docs/organization.md). It creates three temporary users and prints disagreements with the expected types and times. Model choices may vary.

## Phases 24–30 · Gallery, archives and evidence

Use the same disposable server and test environment above. Build the JAR and the matching web assets first. Configure [the media helpers](../../docs/media.md) for that server. The browser workflows below use no personal notes. Run them in sequence. Allow queued analysis to finish before timing model requests.

```sh
node scripts/e2e/review.cjs
node scripts/e2e/reader.cjs
QA_AXE=1 QA_SHOTS="$QA_OUTPUT" node scripts/e2e/gallery.cjs
node scripts/e2e/revisions.cjs
node scripts/e2e/media.cjs
node scripts/e2e/archive-citations.cjs
node scripts/e2e/attachment-pressure.cjs
node scripts/attachment-report.mjs
```

- The reader check uses the signed-in UI with controlled API fixtures and tour photos. It checks desktop and phone layouts, the original viewer, page navigation and correct positioning. Set `QA_OUTPUT` to capture the four README images.
- The review test uses synthetic streamed responses against the local React bundle to exercise votes, changed sources, question language, cancellation and draft preservation.
- The gallery test creates PNG files in the browser and checks reordering, covers, displayed originals, ownership and storage release. The revisions test checks stale edits and deletes in separate tabs.
- The media test uses macOS speech synthesis and Chrome PDF export. It verifies a bilingual document, original downloads and playback at a transcript position. The citation test uses the local model to answer a new account's question and verify a highlighted quote and link to the correct page.
- The pressure test submits 24 notes across two new accounts with six workers. It checks 72 originals and denied reads, a concurrent edit and storage release. It measures save latency only.
- The report command verifies the [recorded selections](../../docs/evaluation/archives.md) offline. It does not issue new queries.

## Recorded Phase 9 run

On December 12, 2026, the V16 preview ran on an M1 Pro with 16 GB of unified memory. The local stack used Qwen3 4B Instruct, Qwen3 Embedding 0.6B and BGE. The web test passed all 19 groups in Chrome 158. It included touch emulation at 390px, a 320px layout check, a 1440px desktop view and generated PNG fixtures. Across 30 captured states, axe-core 4.10.3 reported no automated violations for the configured tags. The packaged build also checked exact per-account image usage and competing correction creates, edits and deletes. Native phone behavior and assistive technology still need manual testing.

### Paired source checks

The two synthetic sets used four accounts and 100 HTTP requests. Two notebooks had saved corrections and two had matching notes without feedback. Each account was indexed before answering. Each prompt ran once in each condition, alternating order. The first trial preceded the final build. Both sets were repeated after the indexing changes, so the final measurements below are regression checks.

| Prompt relationship | Questions | Baseline exact sources | With corrections | Corrections applied |
| --- | ---: | ---: | ---: | ---: |
| Identical | 10 | 9 | 10 | 10 |
| Same meaning | 20 | 19 | 20 | 17 |
| Different meaning | 20 | 18 | 18 | 0 |
| Total | 50 | 46 | 48 | 27 |

All six cross-language variants reused the correct record. Three same-language variants found the right sources through ordinary retrieval without a correction match. Two questions concerning the direction of translation still omitted a source in both conditions. The improvement came from two versions of one multi-source request about declined invitations. A larger sample is necessary to estimate error rates across topics.

| Time to a complete JSON reply | Baseline | With corrections |
| --- | ---: | ---: |
| Median | 808 ms | 1,010 ms |
| P95 | 2,888 ms | 3,622 ms |
| Slowest | 3,561 ms | 4,546 ms |

### Indexing

Run `node scripts/e2e/benchmark-index.cjs` separately to measure a concurrent burst of 18 notes in another disposable account. This uses one more email. Timings include acknowledgement and readiness checks on every note, with a 100 ms polling interval. One before-and-after comparison measured 23.525 s and 1.492 s respectively. This small local measurement does not cover long documents or photo processing.

### Additional holdout with quoted evidence

Use the same disposable services and two more preview emails. Run `TRIAL_OUTPUT="$QA_OUTPUT/holdout.json" node scripts/e2e/holdout.cjs`. The 34 synthetic questions included no verbatim repeats. On the first run, exact source sets improved from 29/34 to 32/34 and expected source coverage from 31/35 to 34/35. Corrections matched 15 of 16 paraphrases and none of the 18 changed intents. A direction reversal and a missing due date remained unresolved.

Two correct source sets still came with contradictory model text. With a written correction, the reader now shows direct evidence including any additional sources. The regression run preserved all 34 citation sets and showed quotes on all 15 reuses. These counts measure source selection and reuse. They do not establish factual answer accuracy.

### Slow responses and concurrent edits

Run `node scripts/e2e/resilience.cjs` with the Playwright dependency above. It serves static assets inside the browser and simulates a stuck index, a missing source and a failed save. The test uses a virtual clock to check the 60-second indexing deadline. It also tests stopping a search, retrying, preserving drafts and visible keyboard focus in English at 1160 px and Simplified Chinese at 320 px. It requires no accounts, running server or network.

For a real local service check, run `node scripts/e2e/stability.cjs` with the disposable preview above. It creates two more accounts and writes ten notes to each. The 200 measured requests cover paired creates, edits, collection pages, direct reads and literal search. A successful run checks for stale text and accidental access to another account's notes. It deliberately spaces pairs by at least 1.18 seconds. The recorded per-request times exclude setup and this delay. This is a small, low-rate stability check. It does not measure the AI reader or maximum server capacity.

### Mobile release validation

Use the same isolated database and preview constraints. Run the groups separately to avoid affecting AI latency. The preview requires the local tools in the [media guide](../../docs/media.md) and the dedicated [phone bridge](../../docs/phone.md) for the respective checks. Do not disable the normal rate limits.

- `node scripts/e2e/phone.cjs` checks TLS, pairing and login, a bilingual note, offline drafting and reconnection. Set `QA_OUTPUT` for screenshots of the test account.
- `node scripts/e2e/media.cjs` uses a generated PDF and synthetic speech on macOS.
- `node scripts/e2e/storage.cjs` tests distinct references, final cleanup and owner isolation.
- `node scripts/e2e/batches.cjs` checks phone import. See [worker recovery](../../docs/batches.md) before using its separate worker mode.
- `node scripts/e2e/trace.cjs` prints the request ID for a test prompt. Look for the same ID in the preview log. For the [tracing integration](../../docs/tracing.md), enable tracing on the isolated preview, run `id=$(node scripts/e2e/trace.cjs --require-tracing)` and then `python3 scripts/check-tracing.py "$id" --assistant`. The desktop acceptance test checks that the response has a correlation ID and that neither the ID nor diagnostic links appear in the notebook.
- `SOAK_SECONDS=300 node scripts/e2e/soak.cjs` runs the [mixed-use schedule](../../docs/soak.md). Give it exclusive use of the preview.
