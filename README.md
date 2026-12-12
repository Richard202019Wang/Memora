# Memora

Memora is a self-hosted personal knowledge app. The goal is to save a note, screenshot, link, or document once and find it later in your own words. For example, you could save two restaurant screenshots in Chinese, ask in English which places you bookmarked, and open the original screenshots from the answer.

**Local release · Bilingual web app and [native preview](mobile/README.md).** The [local web app](http://127.0.0.1:8080/) lets you ask questions about your private notes in English or Simplified Chinese. Each citation opens the original note, including its photo or screenshot when attached. Google and email sign-in, profiles, and note editing are available.

[Quick start](#quick-start) · [API](#current-api) · [Roadmap](#development-roadmap) · [Design decisions](#design-decisions)

## Development roadmap

Each phase has a result you can verify. Spring Boot serves a same-origin [React and TypeScript web client](web/README.md). The [mobile release checklist](docs/mobile-release.md) records what was tested and which steps require a real phone.

| Phase | Scope | Completion criteria |
| --- | --- | --- |
| 1 · Notes API ✓ | Java 21, Spring Boot, Maven | Create, list, read, edit, and delete notes. Test validation and missing IDs. |
| 2 · Persistence and accounts ✓ | PostgreSQL, Flyway, Docker Compose, Spring Security | Notes survive restarts. Each user can access only their own records. |
| 3 · Local AI and retrieval ✓ | Spring AI, Ollama, pgvector | Combine keyword and semantic search. Answer in English or Chinese, cite the original notes, and say when evidence is missing. |
| 4 · Web app ✓ | Responsive bilingual web interface | Capture, browse, and search notes. Switch between English and Simplified Chinese without changing saved content. |
| 5 · Mobile and media | Private HTTPS, paired mobile web app, local file and voice import. Physical device validation pending. | Access the same account from a phone, switch languages, and import screenshots, links, PDFs, and voice notes. |
| 6 · Cache and storage limits | Bounded Redis question vectors, image deduplication, quotas and encrypted recovery. | Verify that edits invalidate old answers, enforce storage limits, and restore a backup. |
| 7 · Background processing | Worker pool, durable imports, retry receipts and background indexing. | Import a batch with progress updates. Restart a worker and verify that retries do not duplicate results. |
| 8 · Deployment and monitoring | GitHub Actions, request timing, private Prometheus and a local Kubernetes scaling test. | Automate builds, trace a request, and test worker scaling under load in an optional local cluster. |
| 9 · Release validation | Bilingual acceptance, mixed load, worker restarts, TLS pairing and recovery. Physical phone check pending. | Verify bilingual workflows, account isolation, retrieval quality, and resource usage on the target machine. |

### Phase 11 · React web client

The [typed client](web/README.md) keeps the yellow board, editor, photo and media imports, account screens, streaming answers and feedback on one Spring Boot origin. Maven builds the client before packaging the JAR. The first build needs access to the npm registry. The installed application has no separate Node service. The proposed Phase 10 domain and external access remain deferred.

### Phase 12 · React Native and Expo

The [native preview](mobile/README.md) connects to the same notebook through the private HTTPS gateway. It supports search, favorites, photo capture, editing and answers with citations. To try it on an iPhone, follow the [pairing instructions](docs/phone.md), then open `mobile/Open on iPhone.command` on the Mac. Physical device validation and distribution are pending. The web client remains available for correction editing and advanced imports.

### Phase 14 · Local Grafana

[Open the dashboard](http://127.0.0.1:13000/d/memora-overview/memora) on the Mac to see API latency, response codes, Java heap and how much time the assistant spends on retrieval, ranking and reading. See the [setup and interpretation guide](docs/grafana.md). The dashboard uses the existing Prometheus collector. It is optional and has a 384 MiB container memory limit. Offline synchronization in Phase 13 remains deferred.

## Quick start

Use JDK 21, Maven 3.9.x, Node.js 24 with npm, Docker Compose v2, Python 3, curl, OpenSSL, shasum, and Tesseract OCR (on macOS, run `brew install tesseract`). Start Docker Desktop, then run this command from the repository root on macOS or Linux.

```sh
./start.sh
```

On macOS you can also double-click `Start Memora.command` in Finder. Keep its Terminal window open while using the app. Model setup runs in the background so the web server can start during AI warm-up.

The script generates a random database password in the ignored `.env` file on first use. It starts PostgreSQL 17 with pgvector on loopback port 55432 and prepares Ollama on loopback port 11434. The first run downloads the models (about 4.5 GB in total) and any missing container images. Later runs reuse them. Maven builds and tests the application before starting Spring Boot. Flyway applies pending [schema migrations](memora-server/src/main/resources/db/migration).

### Phase 4 · The board

Search across the account's notes, including older entries, OCR and photo captions. Search is a case-insensitive literal substring match. Use **Ask Memora** for semantic questions. Choose **All notes**, **Favorites**, **Photos**, **Text** or **Voice**, switch between the board and a compact list and load older entries in pages of 20. Press Command+K or Ctrl+K to search from the board. English and Simplified Chinese interface and layout choices stay on the device. The interface uses the same Spring Boot origin, with no external fonts or analytics. DM Sans and Caveat are bundled under their respective Open Font Licenses in the static assets directory.

Select the heart on a card to save a favorite across devices on the same account. A favorite changes neither the text nor the content revision, so a citation or correction remains valid. The board previews task lines such as `- [ ] Camera` and `- [x] Film`. Edit the note to change them. It renders user text literally.

Flyway V19 adds two flags to each note. Existing rows start with both flags off. New voice transcripts carry a Voice label and only the text persists. Earlier transcripts remain text notes because their origin was not recorded. A transcript with an attached photo appears under both Voice and Photos.

### Phase 5 · Mobile web and text import

The responsive client includes bottom navigation on small screens, a web app manifest, home-screen icons and collection and question shortcuts on supported browsers. Double-click **Connect Phone.command** for the [private HTTPS phone setup](docs/phone.md). The phone can save an offline text draft for later import. Private pages stay out of browser caches. Native store distribution is outside the local web release.

In the editor, add a web address or import text from a selectable PDF or voice recording. See [local media setup](docs/media.md) for the optional macOS tools. Review the text before saving. Original audio and PDF files are not retained.

In a blank note, select **Import text or Markdown** to preview one UTF-8 `.txt` or `.md` file, up to 10,000 characters. The file is decoded on the device. Only the text and title are saved after confirmation. The editor keeps existing drafts intact and displays Markdown as plain text.

### Phase 8 · Monitoring and deployment

[Trace a request](docs/monitoring.md) by ID or inspect aggregate stage times in optional local Prometheus. The [temporary Kubernetes exercise](docs/cluster.md) runs a separate database and scales import workers with synthetic data. Daily use keeps one worker inside Spring Boot.

### Phase 7 · Batch imports

Select **Import** beside **New note** to preview up to 50 UTF-8 text or Markdown files. Follow the [batch import guide](docs/batches.md) to track progress, stop unfinished imports or run dedicated workers. A client retry with the same request ID returns the original receipt. Progress counts committed notes. Search indexing can continue after an import finishes.

### Photos and screenshots

In **My collection**, choose **New note** (the center action on mobile), choose **Attach a photo or screenshot** or paste a screenshot into the editor. Leave both title and body empty to use local Qwen3-VL 2B to generate English and Simplified Chinese titles and descriptions together. Switching interface language displays the saved version immediately. Older AI captions receive a local translation in the background. Editing a title makes the new wording visible in both languages. The project-managed native and Docker runners use a 64–160 visual-token overview for these captions. Fine details may be missed at this resolution. The generated description is searchable and appears alongside the original. The upload returns once the original is saved. A durable background queue runs OCR and, for untitled photos, visual analysis. The collection shows progress and refreshes when the title is ready. After three failed attempts, open the saved photo and choose **Retry analysis**. A supplied title skips automatic captioning. The vision model adds approximately 1.9 GB to the first download. Each note supports one PNG or JPEG up to 10 MiB and 24 megapixels. Editing lets you replace the picture. A text edit keeps the attachment. Deleting the note also deletes its original and search index.

Memora runs Tesseract locally with the English and Simplified Chinese language packs. The startup script downloads and verifies both packs on first use. OCR runs on the original image. The server filters uncertain lines and scattered isolated glyphs before storing or indexing text. Existing machine transcripts are refreshed in the background. The collection uses your attached image as the cover. Text-only notes show the title, opening lines, and date in a compact card. Open a card to read the full note, inspect its image or check the recognized text. Images without readable text can still be saved. **Ask Memora** searches the extracted words alongside your own writing. Select **Open note** under a cited answer to see the picture and **Open original image** for full resolution.

Choose a [mail delivery mode](#email-verification) before registering. Existing accounts can still sign in with their original credentials.

1. Open [Memora](http://127.0.0.1:8080/) and choose **Create a new account**. Enter a username and email, request a code, and enter the code and your passphrase. Sign-in uses the original username casing.
2. Save a note, edit it, and refresh the page. The most recent 20 notes appear first.
3. Sign out and register a second account to check that its list starts empty.
4. Press Ctrl+C to stop the app. Run `docker compose stop` to stop PostgreSQL. Run `./start.sh` again and sign back in with the first account to see the saved note.

Keep `.env` with this installation. The Docker volume `memora_memora-data` contains the database. Removing the volume deletes the accounts and notes. Phase 1 stored anonymous notes in memory only. Each new account starts empty.

### Phase 6 · Storage and recovery

The profile shows distinct originals and total bytes for the current account. [Storage and cache](docs/cache.md) covers exact-byte sharing and the optional five-minute Redis vector cache. Text, database overhead, model weights and backups are outside this measure. Set `MEMORA_IMAGE_QUOTA_BYTES` to a positive byte count before startup to apply a per-account image limit. The default is zero (unlimited). The startup script accepts both the quota and Redis password from the private .env file. Existing uploads remain readable when limits change. A replacement that does not increase usage can still be saved. An over-limit upload returns HTTP 507 and leaves the draft intact.

See [local backups and restore checks](docs/backup.md) for owner-only manual snapshots and an isolated restore drill. Backups include every account. Use the encrypted snapshot commands for private backups. The older manual dump is plaintext.

## Email verification

For local testing, start with `./start.sh --mailpit`, use an address such as `demo@example.test`, and open the [test inbox](http://127.0.0.1:18025/). This mode accepts only addresses ending in `@example.test`. All users on the host can access this test inbox. Use sample data only.

For Gmail, enable [two-step verification](https://myaccount.google.com/signinoptions/two-step-verification) and create an [app password](https://myaccount.google.com/apppasswords) if your account supports it. Stop the server and run `./setup-gmail.command` with Python 3. The script verifies the credentials over STARTTLS and stores them in a private, Git-ignored `.memora.properties` file in the repository root. Start with `./start.sh`. Alternatively, configure another authenticated STARTTLS relay in that file.

```properties
spring.mail.host=smtp.example.org
spring.mail.port=587
spring.mail.username=sender@example.org
spring.mail.password=REPLACE_LOCALLY
memora.mail.from=sender@example.org
```

New password accounts require a six-digit email code and a passphrase of 15–128 characters. The server permits one code per minute per purpose and five per hour across all purposes per mailbox, with an additional IP limit. Each code expires after ten minutes, five wrong guesses, successful validation, or replacement. Codes and rate limits live in the single application process and reset on restart. PostgreSQL enforces unique normalized email addresses and reserves usernames case-insensitively. Older password accounts retain access to their own notes.

## Google sign-in for local development

Google is the only third-party sign-in option. Email registration remains available. Gmail SMTP credentials only enable email delivery.

1. Create or select a project in [Google Cloud](https://console.cloud.google.com/). In Google Auth Platform, configure Branding, choose External for a personal account, and add your Gmail address under Audience → Test users while testing.
2. In [Clients](https://console.cloud.google.com/auth/clients), create a Web application. Add `http://127.0.0.1:8080/login/oauth2/code/google` under Authorized redirect URIs.
3. Run `./setup-google.command` and enter the client ID and secret locally. The script stores them in the private `.memora.properties` file. Keep downloaded credentials outside the repository.
4. Restart Memora with `./start.sh`. Open [Memora](http://127.0.0.1:8080/) using the same host and choose Continue with Google. The app requests `openid` and `email` and checks the verified email claim in the Google ID token.

### One notebook per mailbox

- New Google users choose a unique username once. Use 3–40 ASCII letters, digits, dots, underscores, or hyphens. Both sign-in methods share a case-insensitive username reservation.
- If the verified Google email matches a password account, explicitly link it using a code sent to the original mailbox. The code is bound to the Google subject. Notes stay private until verification succeeds. Another Google identity cannot replace an existing link.
- Returning Google users sign in by the same verified Google subject. A second email registration cannot create another notebook. Gmail dots, plus tags, case, and the googlemail.com domain map to the same mailbox. Other domains use lowercase matching. Migration V3 stops if historical aliases collide so owners can review the records without silently merging notes.
- Choose **Forgot password?** to set or replace a Memora password, including for a Google-first account. Use the verified email and a fresh reset code. The public response is the same for unknown addresses. Resetting signs out existing sessions on this instance. Sign in again with the username or email and new password, or use a linked Google account. Your Google password is unchanged.
- Registration, Google linking, and recovery use separate single-use codes. Legacy accounts without a verified email cannot use email recovery. Email delivery and Google OAuth are configured separately.

## Personal profile and security

Choose a default answer language in **My profile**. The default follows your account across sign-ins and devices. The language selector on **Ask Memora** temporarily overrides this preference without changing the saved default. Original notes, quotations and your corrections stay in the language you wrote them in.

Open [My profile](http://127.0.0.1:8080/#profile) from the header after signing in. Edit your display name and bio without changing the unique username that owns your notes. Your profile shows your email address, total saved notes, Google connection, and Memora password status. Profiles are private.

- **Google-first accounts** can set a Memora password with a six-digit code sent to the verified mailbox on file. This adds password sign-in to the same notebook.
- **Existing passwords** can be changed with the current password or a dedicated email code. Use 15–128 characters. Editing a password keeps the current device signed in, rotates its session ID, and revokes other sessions on this instance. Signed-out recovery revokes all sessions.
- Memora never needs your Google password. Google credentials are managed by Google.

## Phase 3 · Ask my notes

Sign in, save a note, then open **Ask Memora** in the header. For example, save “Miku Toronto serves sushi on the waterfront,” then ask “我收藏了哪些日本餐厅？” Choose an answer language or let it follow the question. **Open note** fetches the current original, including notes outside the recent list. The chat view retains the last ten questions in the current page. Each question runs an independent search.

| Step | Implementation |
| --- | --- |
| 3.1 · Local models | Ollama runs Qwen3 4B Instruct for answers and Qwen3 Embedding 0.6B for multilingual retrieval. Run `python3 scripts/benchmark-ai.py` to measure chat throughput and embedding latency. |
| 3.2 · Spring AI | Spring Boot calls the local Ollama chat and embedding models through Spring AI 2.0.3. |
| 3.3 · Indexing | PostgreSQL stores 1024-dimensional vectors with each text excerpt. A committed save or edit wakes the background indexer immediately. One worker processes up to three notes per turn. It puts a full successful batch back at the end of the owner queue, moves an active search to the front and backs off for 15 seconds on failure. The periodic database scan recovers pending work after a restart. The indexer embeds up to two excerpts per call, yielding to waiting questions between calls. It publishes all excerpts and their verbatim evidence lines together in one transaction. Background indexing uses the embedding model. Previously indexed excerpts missing evidence lines are backfilled locally. When a semantic query needs more vectors, it queues a batch and immediately reports indexing progress. The web client retries after a short pause and ends its automatic indexing wait after 60 seconds. **Stop** ends the browser wait and preserves the question. Background indexing and model work already in progress may continue. Long notes use overlapping 900-code-point excerpts. |
| 3.4 · Hybrid retrieval | Fast search scores the owner's indexed excerpts using question embeddings, English full-text search and Chinese character overlap. It reads the best qualifying passage per note. If no passage clears the ordinary cutoffs, it reads the nearest notes within 0.04 cosine similarity of the top result. Text candidates from this fallback need an independent positive evidence check before entering the regular reader. Up to five results with strong combined semantic and lexical scores also act as anchors to discover lower-scoring notes. The added passages must still satisfy semantic distance checks. When a single strong anchor uses a different script from other notes, the query also considers that group’s closest matches. Similarity cutoffs for candidate admission allow a 0.01 margin for numerical variation across CPU kernels. All qualifying note IDs go to the reader. The general reader batches up to four, with smaller batches for longer passages. Short statements use the checks below. The **Check every note** option scans all indexed passages for this account, including later chunks of the same note, in database pages of 16. The screen shows progress. Full scans cover the indexed collection present at the start when it stays unchanged. The model can still misjudge relevance in either mode. |
| 3.5 · Answers and sources | The reader checks each selected note against the question. Short lookups can return the full source sentence to preserve units and conditions. For generated numeric answers, the cited text must contain the numbers. The server checks ownership and the current source before returning a quote and link. The result includes each note once. Optional clarification and photo processing messages follow source selection. |
| 3.6 · Verification | Run unit tests with `mvn verify`. The real-model integration check uses a separate disposable PostgreSQL database and the Mailpit profile. It checks English/Chinese answers, ownership, source freshness and missing evidence. Run `python3 scripts/check-paraphrases.py` against the same disposable setup to check conversational rewrites, closely related distractors and time to the first passage. Run `python3 scripts/check-recall-coverage.py` on the disposable instance to exercise both modes with twelve matching restaurants, five distractors and a second account. |

### Correcting a source

After an answer, open its source and check the original text or photo. **Correct answer** lets you remove a wrong citation, add an omitted note, write your answer and leave an explanation. The corrected answer is labeled separately. When you supply a written answer, linked findings are shown as source quotations to avoid replaying model claims that relied on missing or rejected notes. Use **My feedback** to inspect, update or delete it. Clearing the visible conversation leaves saved feedback intact.

A direct vote records a rating. Only an explicit correction can supply an answer or change citations. The server checks the account, source versions and correction revision. For a new phrasing it compares embeddings against this account's corrections. A clear candidate still needs the local reader to confirm that both questions ask for the same information. A changed role, scope or time can change the answer. **Not a match** records an exception for the current phrasing. The underlying model weights stay fixed.

Unreviewed notes still go through the ordinary reader. Edited or deleted references make the old correction stale. A free-standing correction without linked sources stays valid until the owner changes it. Feedback can contain personal details and remains in PostgreSQL until deleted. User-written answers keep their original language. Matching can miss a paraphrase or apply an incorrect correction.

### Default group reader

Run `./start.sh` to use Qwen3 4B Instruct for answers and caption translation. The startup script downloads missing models. To use the earlier Qwen2.5 3B reader for one launch, run `MEMORA_GROUP_READER=false ./start.sh` with no explicit chat model override. Both configurations use the same embedding model and stored notes. Changing the reader does not require reindexing.

See [How Phase 3 recall works](docs/phase-3-recall.md) for a worked example, the optimization history and the 162-question reader comparison.

The group reader reviews one to ten short, single-statement text notes together when the question, titles, excerpts and labels fit a 2,400-byte budget. Each reading includes the title and text. One pass considers each part of the request and the other checks direct evidence. Both return temporary letters. Matching sets end the selection, including an empty set when both readings find no evidence.

If the readings disagree, the same model reads the whole group once more in reverse order with new labels. The server maps each response to note IDs and keeps each note supported by at least two readings. A single entry can answer just one part of a question. Malformed responses send all candidates through the fallback checks. The server verifies ownership and freshness before returning the original text or a supported translation.

The budget changes how the assistant checks the evidence. It never cuts a list to fit. Oversized groups, photos, longer notes and **Check every note** retain their existing reading paths. Both readings can still make the same mistake. A note may mention a topic without giving the requested detail. Check the citations for important facts.

The application uses one chat model at a time. A separate experiment kept both readers and the vector model resident and chose the reader by candidate count. On the test Mac that required about 6.13 GiB of model allocations. A four-note question could still need three different sources. The dual-reader experiment stayed outside the application.

### Optional local reranker

Run `./scripts/setup-reranker.sh` from the repository root, then start Memora with `./start.sh`. Setup uses Python 3 (tested with 3.13), a private virtual environment and a checksum-verified download of the quantized BGE reranker and tokenizer (about 296 MB plus dependencies). After installation, scoring runs on the CPU via ONNX Runtime. Notes and questions stay on the machine. The worker reads from a private pipe and opens no network port.

On a fresh question, the cross-encoder scores the question against each retrieved title and excerpt. It returns a sorted list with every candidate. The 512-token limit applies only to scoring. Scores influence reading order and the choice of comparison partners. No score or rank can approve or reject a source. Reranking cannot recover a note missing from the initial retrieval.

For short, single-statement text notes, the fallback reader runs the same checks for every topic and language.

1. Read every candidate in pairs with titles. For 3 to 10 short entries that fit a 2,400-byte budget including the question, read the bodies together as well. Match each extracted value against the original text. A correctly copied value still needs to answer the question.
2. If the model joins several quotes or changes their wording, keep literal matches and look for words, numbers or Chinese character sequences specific to each source. Exclude terms from the question. For two or more possible sources, ask for a separate draft with local entry letters. To accept the group, its cited sources must match the initial evidence, each must support a distinct part of the draft and no conflicting local vote may remain unresolved.
3. For disputed lists with at least three literal sources and partial agreement, ask who acted, what they did and whom or what the action affected. The proposed targets must map back to specific notes with literal values. When this reading would exclude an earlier selection, check that it still chooses the same source IDs in reverse order. Ambiguous cases continue through regrouping or individual comparisons.
4. When pairs find nothing but the group identifies several sources, read the notes in reverse order to check for position bias. If the two valid lists disagree, put the question first and extract a value for each requested item. This can confirm an entire list with two or more sources only when every source already has literal evidence in that reading. A reworded fragment can help confirm a source but cannot introduce a new one. Unresolved cases continue to individual comparisons.
5. If a single group match conflicts with the pair selections, ask for an isolated quote. A failed check can reopen other candidates. A replacement must have its own evidence in a separate draft and win a direct comparison against the rejected source.
6. For smaller, larger or unresolved sets, compare remaining candidates to a shared reference and reuse isolated votes within the request. When no source qualifies, an earlier positive vote needs a verbatim quote. Return insufficient evidence if none qualify.

The size limits choose how to read the candidates. They do not cap the number of results. Drafts that cite entries use temporary local letters. Only the original note text or a supported translation reaches the user. The server rechecks ownership and freshness and deduplicates by note ID before publishing.

These prompts use the same local model and can repeat an error. A quotation can describe the wrong event, and fast search can miss relevant notes. Image and longer passages keep their regular readers. **Check every note** bypasses reranking and uses the full-scan reader.

If the worker is absent, fails or times out, the short-note checks still run in the original retrieval order. Set `memora.reranker.enabled=false` to disable the worker or `memora.search.verify-short=false` to disable the short-note checks. Relative defaults assume the server starts in `memora-server/`. Other launch directories can set `memora.reranker.directory` and `memora.reranker.script` to absolute paths.

### Evaluating recall

Use a disposable instance with the Mailpit profile. Set `MEMORA_TEST_URL` to that instance and run `python3 scripts/evaluate-reading.py` to replay 24 bilingual confirmation questions. Add `--stress` for the separate 48-question set. The evaluator creates new accounts and synthetic notes, waits for indexing, and checks the final streamed answers and their sources. Keep these fixtures out of application code.

#### Phase 3 multi-source reading trial

Run `python3 scripts/evaluate-reading.py --semantic` on the disposable server for the 36 additional questions. These were set aside before testing the revised reader. The other three sets were already known. The new questions use synthetic notebooks with similar entries, complementary facts and missing details in English and Simplified Chinese.

Both runs used the same local Qwen3 4B Instruct model. The trial showed titles and bodies together on every pass. One reading looked for the parts of the request, another checked the supporting facts. If the selections differed, the model read all entries in reverse order and the server kept each source selected twice by ID. The experiment used no topic lists or question templates. The revised reader is now the default.

| Set | 4B version | Complete | Multi-source | Source recall | Source precision | Unsupported questions answered | Median | P95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| New holdout | Previous | 31/36 | 14/18 | 41/47 | 41/43 | 1/9 | 1.45s | 5.90s |
| New holdout | Trial | 32/36 | 16/18 | 45/47 | 45/47 | 1/9 | 1.42s | 2.15s |
| Historical review | Previous | 48/54 | 13/18 | 48/54 | 48/49 | 0/18 | 1.00s | 1.99s |
| Historical review | Trial | 48/54 | 13/18 | 51/54 | 51/54 | 1/18 | 1.31s | 2.23s |
| Prior confirmation | Previous | 20/24 | 8/12 | 28/32 | 28/29 | 0/6 | 1.30s | 3.21s |
| Prior confirmation | Trial | 22/24 | 10/12 | 30/32 | 30/30 | 0/6 | 1.35s | 2.63s |
| Prior stress test | Previous | 41/48 | 19/24 | 59/67 | 59/62 | 1/12 | 1.33s | 2.11s |
| Prior stress test | Trial | 47/48 | 23/24 | 66/67 | 66/67 | 0/12 | 1.46s | 2.25s |

Each question ran once per reader with warm models and an uncached question vector. Times include the last streamed result. The three older sets reuse previous measurements. System load and memory pressure can vary. Small samples and exact fact checks limit what these results say about other notebooks, images, long notes and unsupported claims.

A separate retrieval replay covered all 32 required citations on the 24 prior confirmation questions. Six belonged to single-source questions. Of the remaining 26, the previous reader returned 22. It missed four citations across three questions and added an unrelated note to a fourth. This left 8 of 12 multi-source answers complete. The trial returned 24 of the 26 with no extra citations on this set. Both readings can still agree on the wrong entry.

#### Historical single-reader comparison

The last 24 questions were held back until the four strategies were fixed. The 48 stress questions had already exposed omissions when the subject appeared only in a title. The 54 review questions were also known. Comparisons below use the original 3B path and the previous optional 4B path. Both the model and the reading method change.

| Set | Reader | Complete | Multi-source | Source recall | Source precision | False answers on unsupported questions | Median | P95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Confirmation | 3B | 17/24 | 5/12 | 22/32 | 22/26 | 0/6 | 1.45s | 4.63s |
| Confirmation | 4B | 20/24 | 8/12 | 28/32 | 28/29 | 0/6 | 1.30s | 3.21s |
| Stress test | 3B | 27/48 | 4/24 | 40/67 | 40/47 | 1/12 | 2.03s | 6.28s |
| Stress test | 4B | 41/48 | 19/24 | 59/67 | 59/62 | 1/12 | 1.33s | 2.11s |
| Review | 3B | 51/54 | 17/18 | 53/54 | 53/55 | 1/18 | 1.63s | 3.38s |
| Review | 4B | 48/54 | 13/18 | 48/54 | 48/49 | 0/18 | 1.00s | 1.99s |

Each question was asked once per strategy with warm local models and an uncached question vector. Times include the full streamed answer. The original 3B review measurements came from a previous session. Ollama reported about 3.17 GiB for 3B with embeddings and 4.12 GiB for 4B with embeddings. These samples exclude other applications and may miss temporary peaks.

On the confirmation set, 4B fixed four previously incomplete answers and missed one the original reader got right. The retrieval replay found all 32 required sources. The updated reader cited 28 of them and added one unrelated source. Both readers abstained on all six unsupported questions. That check cannot detect every hallucination. The slowest 4B request took 7.22 seconds after a disagreement triggered the full evidence checks. Its answer included both required sources.

#### Earlier group reader

Run `python3 scripts/evaluate-group.py` against a disposable Mailpit instance to replay the 36 bilingual group-reader questions. The following historical results used the earlier group reader with body-only prompts on 3 to 10 candidates. The test used identical synthetic notes for both readers, warm local models and uncached question vectors. It timed the full streaming response. The new questions stayed separate from model selection.

| Metric on the 36 new questions | Original 3B | Earlier 4B |
| --- | ---: | ---: |
| Complete answers | 29/36 | 33/36 |
| Complete multi-source answers | 13/18 | 17/18 |
| Required sources returned | 47/51 | 50/51 |
| Relevant citations | 47/51 | 50/53 |
| Unsupported questions answered in error | 2/9 | 2/9 |
| Median / P95 | 2.27 s / 5.55 s | 1.27 s / 2.08 s |
| Short-note model calls | 234 | 88 |

That earlier group reader stayed experimental. On 193 earlier questions, complete answers fell from 184 to 177 and required sources returned fell from 205/209 to 198/209. P95 fell from 4.05 s to 1.98 s. These baseline measurements came from the previous session. Of the new questions, 28 had six or more candidates. The 4B configuration did better for that subgroup in both sets, but gave up accuracy on smaller groups in the earlier tests. The comparison changes both model and reading strategy. It does not isolate the effect of model size.

To measure first-use recall, point `MEMORA_TEST_URL` at the disposable Mailpit instance and run `python3 scripts/evaluate-recall.py`. Use `--holdout` for a separate set of questions and notes. The evaluator creates fresh accounts, waits for indexing, and asks each question once. It checks the final streaming response against expected note IDs and accepted fact fragments per note. It counts missing sources, extra sources, and complete answers, including questions with no supporting note. This is a small synthetic benchmark. Matching the expected fragments cannot establish the correctness of every word in a reply.

For the full 49-question regression suite, use `python3 scripts/evaluate-ranking.py` against the same disposable environment. Add `--transfer` to run the separate 12-question set instead. Run `python3 scripts/evaluate-evidence.py` for a further 24 questions covering multiple sources, easily confused statements and missing information. Run `python3 scripts/evaluate-scope.py` for 30 more conversational questions, with ten each for multiple sources, similar single-source cases and missing evidence. Use `python3 scripts/evaluate-scope.py --acceptance` for the separate 24-question acceptance set. Use `python3 scripts/evaluate-meaning.py` for 30 English and Chinese questions, including 15 requiring two or three sources. Add `--validation` to run the independent 24-question set instead. All suites use the same evaluator. Test fixtures stay outside the application.

In a paired local run on the M1 Pro with Qwen2.5 3B, the first 30-question set initially scored 23/30 on both readers. After that set joined the regression suite, the revised reader reached 26/30 with 12/15 complete multi-source answers. On the separate 24-question validation set, both readers scored 22/24, including 11/12 multi-source questions and one false answer on six unsupported questions. A separate retrieval replay found all 33 required sources. Both readers returned 32 of them and included one unrelated note. Median time to a complete response changed from 1.77 s to 1.75 s and P95 rose from 4.48 s to 5.60 s. The slowest two requests each spent about 1.1 s in an extra draft check before falling back to individual comparisons. These warm-model results use fresh question vectors and short synthetic notes. They do not establish an accuracy gain on unseen questions.

### Local runtime and measurements

On Apple Silicon, Memora can run the same model files directly on the Mac. Install the unpacked standalone macOS Ollama 0.40.21 bundle once for this checkout, then use the normal startup command.

```sh
./scripts/setup-native-ollama.sh /absolute/path/to/unpacked-ollama-darwin
./start.sh
```

If Memora's Compose Ollama service already owns port 11434, run `docker compose --profile ai stop ollama` once before switching. `./start-ai.sh` reuses an existing local Ollama server. When the port is free, it starts the installed native runtime on loopback, or the Compose CPU service on systems without that runtime. Both reuse the models in `~/.ollama/models`. The managed native runner detects Metal and uses memory-mapped weights with Apple CPU kernels when Metal is unavailable.

The startup script warms the chat model with fixed prompts and then loads the embedding model in the background, including when reusing an existing Ollama process. After startup, the app separately primes short text evidence on the local runtime. The application queues at most 16 short passages. It waits for one second of inactivity before starting optional evidence preloads. While notes are waiting to be prepared, idle time also refreshes the shared reader instructions at most once every two minutes. A question cancels active preloading. Background passage indexing waits between embedding batches while an answer is being read. The managed native runtime keeps the chat and embedding models loaded for up to two hours after use by default (about 4.12 GiB combined on the test Mac). The Compose default is 20 minutes. Set `MEMORA_MODEL_KEEP_ALIVE` before starting a managed runtime to change its idle duration. An independently started Ollama server uses its own settings. Photo captioning requests five minutes of residency for the vision model.

The managed runtime keeps up to two models loaded, with one inference slot per model. When the vision model is needed it can displace a text model. The chat runner limits its reusable prompt cache to 128 MiB, and the embedding and vision runners disable that cache. This limit applies to reusable prompts. Model weights, the active 4,096-token context and working buffers also use memory. At the application level the question-vector cache and verified-answer cache each retain at most 128 entries across users. Ranked answers with up to eight candidates are eligible for the answer cache. Larger answers and full scans bypass that cache. On Apple Silicon running CPU inference, the embedding runner packs its Q8 weights at load time for the ARM matrix kernels and uses four threads. The measured packed weight buffer was 446 MiB. Existing 1024-dimensional vectors remain usable. The chat runner also packs its weights and evaluates up to 16 prompt tokens per microbatch. The database stores the expanding collection of originals, OCR text and vectors on disk.

An earlier M1 Pro test on the 16 GB Mac took 5.44 s for the first conversational shop lookup after startup. Model input processing took 4.18 s and output generation took 1.14 s. That version sent a maximum of seven candidates per question.

On the same Mac, three fresh test accounts each made a first request through the web streaming endpoint after background indexing. They shared the live local Ollama service and used a disposable database. The models were already loaded. The original Chinese shop question took 4.14 s, including 2.17 s for the question embedding, 0.03 s for SQL ranking, and 1.00 s of model input evaluation across two notes. An English paraphrase with different venue names took 1.03 s, and a plural Chinese paraphrase took 3.09 s. Each complete response included both names and their original source IDs. These timings start when the question is submitted. Index preparation after the saves took 2.88–5.23 s in the background. Full scans and individual evidence checks can take longer.

In an earlier single-runtime test on the same Mac, 32 previously unasked questions about edited, multi-sentence notes all returned the right fact and note ID. Complete answers had a median of 4.25 s and ranged from 1.77 to 9.48 s. The combined sampled resident size of the application and Ollama processes peaked at 2.59 GiB during those questions and 2.56 GiB during a photo save, local caption and lookup. macOS, the Docker VM and other applications also use memory. The OS recorded swap activity during the photo test. Three simultaneous requests produced one answer and two busy responses.

On the M1 Pro CPU, 24 distinct short questions sent directly to local Ollama after preload took a median of 113 ms for the original embedding request and 48 ms with packed weights. The 90th percentile fell from 224 ms to 77 ms. Half of each run issued a concurrent short chat request to simulate evidence preparation. These times cover question embeddings only. The earlier 2.17 s sample recorded the entire application call and has no separate model or queue timings. In a later run under heavier system load the same 24 questions took a median of 208 ms and a 90th percentile of 309 ms. During a fresh-account test, one complete answer took 31.54 s, including 94 ms for the question vector and 31.25 s across two chat reads. Local latency depends on available CPU and memory.

In a paired six-question run on the same M1 Pro, each question was the first request from its test account after indexing. The median summed reader time changed from 2.20 s to 1.80 s, and median time to the complete response from 2.30 s to 1.91 s. Both versions returned the expected source IDs. The passport lookup returned the desk, side and drawer number. The passport reply took 5.09 s on the final run. One birthday lookup also took longer, and a separate venue paraphrase took 12.70 s during a busy run.

The recorded 5.09 s document lookup spent 394 ms embedding the question and 7 ms ranking notes. Reading two candidates took 3.06 s, followed by 0.57 s and 1.03 s of omission checks. The earlier 12.70 s venue lookup spent 12.41 s in one reader call, including 6.29 s of prompt evaluation and 6.05 s generating 18 tokens. The model load took 4 ms. Both traces were CPU runs.

On the same test Mac, starting native Ollama from Terminal made Metal available to both the chat and embedding models. Check `/api/ps` on the local Ollama server for their `size_vram` values. Twelve fresh-account questions on mixed topics had a median complete response of 2.08 s on the previous CPU service and 0.60 s on the updated Metal service. The slowest responses were 10.26 s and 3.09 s respectively. The updated run passed all twelve source and fact checks. Indexing completed before the timers started. The comparison includes both the runtime change and the reader changes.

Use `python3 scripts/benchmark-ai.py --query-vectors` to repeat the embedding workload. Use `python3 scripts/benchmark-recall.py --first-questions` on the disposable instance to measure seven fresh accounts, including ambiguous venue names, document storage, a spare key and two birthdays. The script checks source IDs, expected facts and verbatim quotes. Use `--mixed-topics` for new-account questions about garment care, pottery supplies, a warranty, ticket pickup, venue names, aquarium capacity, plant care and a missing purchase price. To measure complete answers through the same streaming endpoint as the web client, run `python3 scripts/benchmark-recall.py` on the disposable instance described below. It creates a fresh account, waits for indexing, and asks five different questions once, including an ambiguous request and a missing fact. To measure model loading as well, point the test app at a dedicated local Ollama server and pass its port with `--cold-port`. Use `--preload-port` to clear model state and perform startup preload before the first question. Enable `--logging.level.com.memora.assistant=DEBUG` on the test app to see uncached query queue time, model request time, vector encoding, SQL ranking and reader timings. The timing logs omit note contents.

To repeat the integration check, run a separate app instance on port 18080 with `SPRING_PROFILES_ACTIVE=mailpit` and `MEMORA_DB_URL` pointing to an empty test database. Start the local Mailpit container and run `python3 scripts/check-assistant.py`. The script creates synthetic accounts and notes and checks that the server reports preview delivery before registering.

## Phase 8 · Build checks and diagnostics

Run `./web/build.sh` followed by `./scripts/check-client.sh` with Node, sh and Python 3 to validate client and script syntax, icon dimensions and references. The GitHub Actions workflow runs the checks and a Java 21 Maven verification on pull requests and pushes to main. Its tests use synthetic data and H2. Live PostgreSQL, Ollama and browser checks run separately on the test Mac.

Run `python3 scripts/health.py` to check the local session endpoint, Compose PostgreSQL readiness, installed Ollama models and model residency. `--prometheus` prints one text snapshot to standard output. These probes do not run inference, read notes or start a public listener. A ready session and installed models cannot establish answer quality. The checks assume the default single-host installation.

## Phase 9 · Release validation

The [acceptance guide](scripts/e2e/README.md) covers disposable accounts, local Mailpit, Chrome, optional axe checks, correction reuse and burst indexing. The mobile release passed 140 Java tests. The [mixed use check](docs/soak.md) runs collection operations during assistant requests. In a paired 50-question exercise, exact source sets improved from 46 to 48, with 17 of 20 equivalent phrasings matched. Median API latency rose from 808 ms to 1,010 ms. These figures measure source selection on a small synthetic set. They cannot guarantee answer quality on another notebook.

## Current API

The browser sends a session cookie. Get a CSRF token from `GET /api/v1/session` and include it in the `X-CSRF-TOKEN` header for all writes. Fetch a fresh token after login or logout.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/api/v1/session` | Returns the username, `needsUsername`, `needsLink`, `linkBlocked`, enabled providers, and a CSRF token. |
| GET | `/api/v1/profile` | Return the current account’s private profile, login method flags, and note count. |
| PUT | `/api/v1/profile` | Save `displayName` (1–60 characters) and optional `bio` (up to 240 characters). |
| POST | `/api/v1/profile/password-codes` | Send a password update code to the current verified email. |
| PUT | `/api/v1/profile/password` | Submit `password` and exactly one of `currentPassword` or `code`. |
| POST | `/api/v1/google-profile` | Choose a `username` once after Google sign-in. Returns 409 if taken. |
| POST | `/api/v1/registration-codes` | Send JSON with `email`. Verification emails are always in English, regardless of the interface language. Returns 202, 429 for throttling, or 503 for delivery failure. |
| POST | `/api/v1/accounts` | Register with `username`, `email`, `password`, and `code`. Returns 409 for duplicates and 422 for invalid codes. |
| POST | `/api/v1/google-link-codes` | Request a link code for the current verified Google identity. |
| POST | `/api/v1/google-link` | Confirm the link with `code`. |
| POST | `/api/v1/reset-codes` | Request a password reset with `email`. Returns 202 for both known and unknown addresses. |
| POST | `/api/v1/password-reset` | Submit `email`, `code`, and a new `password`. Returns 204 on success. |
| POST | `/api/v1/login` | Submit form-encoded `username` (username or email) and `password` to start a session. |
| POST | `/api/v1/logout` | Invalidate the current session. |
| POST | `/api/v1/assistant` | Ask with `question` (1–500 characters) and `language` (`en` or `zh`). Set the optional `scanAll` flag to check every indexed passage. Returns `indexing`, `answered`, `insufficient`, `needSubject`, `multipleNames`, or `photoPending` when all photos are awaiting analysis and none yet matches the lookup. Retry after an indexing batch. |
| POST | `/api/v1/memories` | Create a note with a title and content. Returns 201 and a Location header. |
| GET | `/api/v1/memories` | List the signed-in user's 20 newest notes. |
| GET | `/api/v1/profile/storage` | Original photo count, used bytes and the current per-account limit in bytes. |
| GET, PUT | `/api/v1/profile/preferences` | Read or save the current account's `answerLanguage` (auto, en or zh). |
| GET, POST | `/api/v1/assistant/feedback` | List your feedback or submit a rating or correction with source IDs. |
| GET, PUT, DELETE | `/api/v1/assistant/feedback/{id}` | Read, update or remove one entry. Supply the current revision in the PUT body or as a DELETE query parameter. Conflicting edits return 409. |
| GET | `/api/v1/assistant/feedback/notes` | Search your notebook for supporting sources by `q`, up to 50 at a time. |
| PUT | `/api/v1/memories/{id}/favorite` | Set the signed-in owner’s preference using `{"favorite":true}` or `{"favorite":false}`. Returns 204 on success. |
| GET | `/api/v1/memories/browse` | Search by `q` and `type` (all, favorites, photos, text, voice). Pass the last ID as `before` for the next page of 20. Returns `notes` and `more`. |
| GET | `/api/v1/memories/{id}` | Read one note. |
| POST | `/api/v1/memories/{id}/retry-analysis` | Retry background analysis of a saved photo after its automatic attempts have failed. |
| PUT | `/api/v1/memories/{id}` | Update the title and content. Multipart requests with an image replace the attachment. |
| GET | `/api/v1/memories/{id}/image` | Read the owner’s original image bytes. |
| DELETE | `/api/v1/memories/{id}` | Delete one note. Returns 204. |

Text notes require a title. Multipart image uploads accept an omitted title and body. Titles accept up to 120 characters. The note body accepts up to 10,000 characters and may be empty for image notes. Use the multipart field `image` and optional `title`, `content`, and `language` (`en` or `zh`) to upload. Ordinary JSON edits preserve the image. The server derives ownership from the authenticated session. Missing notes and notes owned by another user both return 404.

Run `mvn test` from `memora-server` for the [API tests](memora-server/src/test/java/com/memora/memory/MemoryApiTests.java). They run the Flyway migration on an isolated in-memory H2 database in PostgreSQL compatibility mode.

## Design decisions

- **Local deployment.** Target a small group using one host with 16 GB of unified memory and no required paid services. Start with one Spring Boot application. Keep the full cluster optional for development and load testing.
- **Bilingual product.** Keep interface language independent of note language. Preserve the original text and support cross-language retrieval. Use English for development and documentation.
- **Answer freshness.** Scope cached answers by user, knowledge version, and query. Advance the version when searchable content changes. If a user saves a second restaurant, the previous one-restaurant answer must no longer match, even before its cache entry expires.
- **Bounded resource use.** Page through results, load thumbnails on demand, and cap client caches. Retrieve only relevant excerpts for the model. Apply file quotas and keep backups separate from primary storage.
- **Private by default.** Enforce ownership before retrieval, caching, and source access. Keep private notes, screenshots, credentials, and local model files out of Git.
