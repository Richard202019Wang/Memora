# Memora

Memora is a self-hosted personal knowledge app. The goal is to save a note, screenshot, link, or document once and find it later in your own words. For example, you could save two restaurant screenshots in Chinese, ask in English which places you bookmarked, and open the original screenshots from the answer.

**Phase 3 · Local AI and retrieval.** The [local web app](http://127.0.0.1:8080/) lets you ask questions about your private notes in English or Simplified Chinese. Each citation opens the original note, including its photo or screenshot when attached. Google and email sign-in, profiles, and note editing are available.

[Quick start](#quick-start) · [API](#current-api) · [Roadmap](#development-roadmap) · [Design decisions](#design-decisions)

## Development roadmap

Each phase has a result you can verify. The current preview uses plain HTML, CSS, and JavaScript served by Spring Boot.

| Phase | Scope | Completion criteria |
| --- | --- | --- |
| 1 · Notes API ✓ | Java 21, Spring Boot, Maven | Create, list, read, edit, and delete notes. Test validation and missing IDs. |
| 2 · Persistence and accounts ✓ | PostgreSQL, Flyway, Docker Compose, Spring Security | Notes survive restarts. Each user can access only their own records. |
| 3 · Local AI and retrieval ✓ | Spring AI, Ollama, pgvector | Combine keyword and semantic search. Answer in English or Chinese, cite the original notes, and say when evidence is missing. |
| 4 · Web app | React, TypeScript, internationalization | Capture, browse, and search notes. Switch between English and Simplified Chinese without changing saved content. |
| 5 · Mobile and media | React Native, Expo, local file storage | Access the same account from a phone, switch languages, and import screenshots, links, PDFs, and voice notes. |
| 6 · Cache and storage limits | Redis, file deduplication, quotas, backups | Verify that edits invalidate old answers, enforce storage limits, and restore a backup. |
| 7 · Background processing | Kafka, transactional outbox, independent workers | Import a batch with progress updates. Restart a worker and verify that retries do not duplicate results. |
| 8 · Deployment and monitoring | Kubernetes, KEDA, Prometheus, Grafana, OpenTelemetry, GitHub Actions | Automate builds, trace a request, and test worker scaling under load in an optional local cluster. |
| 9 · Release validation | End-to-end tests, load tests, recovery checks | Verify bilingual workflows, account isolation, retrieval quality, and resource usage on the target machine. |

A later extension could extract places from saved items and show them on a private map.

## Quick start

Use JDK 21, Maven 3.9.x, Docker Compose v2, Python 3, curl, OpenSSL, shasum, and Tesseract OCR (on macOS, run `brew install tesseract`). Start Docker Desktop, then run this command from the repository root on macOS or Linux.

```sh
./start.sh
```

On macOS you can also double-click `Start Memora.command` in Finder. Keep its Terminal window open while using the app. Model setup runs in the background so the web server can start during AI warm-up.

The script generates a random database password in the ignored `.env` file on first use. It starts PostgreSQL 17 with pgvector on loopback port 55432 and prepares Ollama on loopback port 11434. The first run downloads the models (about 4.5 GB in total) and any missing container images. Later runs reuse them. Maven builds and tests the application before starting Spring Boot. Flyway applies pending [schema migrations](memora-server/src/main/resources/db/migration).

### Photos and screenshots

In **My collection**, choose **New note** (the center action on mobile), choose **Attach a photo or screenshot** or paste a screenshot into the editor. Leave both title and body empty to use local Qwen3-VL 2B to generate English and Simplified Chinese titles and descriptions together. Switching interface language displays the saved version immediately. Older AI captions receive a local translation in the background. Editing a title makes the new wording visible in both languages. The project-managed native and Docker runners use a 64–160 visual-token overview for these captions. Fine details may be missed at this resolution. The generated description is searchable and appears alongside the original. The upload returns once the original is saved. A durable background queue runs OCR and, for untitled photos, visual analysis. The collection shows progress and refreshes when the title is ready. After three failed attempts, open the saved photo and choose **Retry analysis**. A supplied title skips automatic captioning. The vision model adds approximately 1.9 GB to the first download. Each note supports one PNG or JPEG up to 10 MiB and 24 megapixels. Editing lets you replace the picture. A text edit keeps the attachment. Deleting the note also deletes its original and search index.

Memora runs Tesseract locally with the English and Simplified Chinese language packs. The startup script downloads and verifies both packs on first use. OCR runs on the original image. The server filters uncertain lines and scattered isolated glyphs before storing or indexing text. Existing machine transcripts are refreshed in the background. The collection uses your attached image as the cover. Text-only notes show the title, opening lines, and date in a compact card. Open a card to read the full note, inspect its image or check the recognized text. Images without readable text can still be saved. **Ask my notes** searches the extracted words alongside your own writing. Select **Open note** under a cited answer to see the picture and **Open original image** for full resolution.

Choose a [mail delivery mode](#email-verification) before registering. Existing accounts can still sign in with their original credentials.

1. Open [Memora](http://127.0.0.1:8080/) and choose **Create a new account**. Enter a username and email, request a code, and enter the code and your passphrase. Sign-in uses the original username casing.
2. Save a note, edit it, and refresh the page. The most recent 20 notes appear first.
3. Sign out and register a second account to check that its list starts empty.
4. Press Ctrl+C to stop the app. Run `docker compose stop` to stop PostgreSQL. Run `./start.sh` again and sign back in with the first account to see the saved note.

Keep `.env` with this installation. The Docker volume `memora_memora-data` contains the database. Removing the volume deletes the accounts and notes. Phase 1 stored anonymous notes in memory only. Each new account starts empty.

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

Open [My profile](http://127.0.0.1:8080/#profile) from the header after signing in. Edit your display name and bio without changing the unique username that owns your notes. Your profile shows your email address, total saved notes, Google connection, and Memora password status. Profiles are private.

- **Google-first accounts** can set a Memora password with a six-digit code sent to the verified mailbox on file. This adds password sign-in to the same notebook.
- **Existing passwords** can be changed with the current password or a dedicated email code. Use 15–128 characters. Editing a password keeps the current device signed in, rotates its session ID, and revokes other sessions on this instance. Signed-out recovery revokes all sessions.
- Memora never needs your Google password. Google credentials are managed by Google.

## Phase 3 · Ask my notes

Sign in, save a note, then open **Ask my notes** in the header. For example, save “Miku Toronto serves sushi on the waterfront,” then ask “我收藏了哪些日本餐厅？” Choose an answer language or let it follow the question. **Open note** fetches the current original, including notes outside the recent list. The chat view retains the last ten questions in the current page. Each question runs an independent search.

| Step | Implementation |
| --- | --- |
| 3.1 · Local models | Ollama runs Qwen2.5 3B for answers and Qwen3 Embedding 0.6B for multilingual retrieval. Run `python3 scripts/benchmark-ai.py` to measure chat throughput and embedding latency. |
| 3.2 · Spring AI | Spring Boot calls the local Ollama chat and embedding models through Spring AI 2.0.3. |
| 3.3 · Indexing | PostgreSQL stores 1024-dimensional vectors with each text excerpt. A committed save or edit wakes the background indexer immediately. The periodic scan catches queued work after a busy worker or a restart. The indexer embeds up to two excerpts per call, yielding to waiting questions between calls. It publishes all excerpts and their verbatim evidence lines together in one transaction. Background indexing uses the embedding model. Previously indexed excerpts missing evidence lines are backfilled locally. When a semantic query needs more vectors, it queues a batch and immediately reports indexing progress. The web client retries after a short pause. Long notes use overlapping 900-code-point excerpts. |
| 3.4 · Hybrid retrieval | Fast search scores the owner's indexed excerpts using question embeddings, English full-text search and Chinese character overlap. It reads the best qualifying passage per note. Up to five strong results also act as anchors to discover lower-scoring notes. When a single strong anchor uses a different script from other notes, the query also considers that group’s closest matches. Similarity cutoffs for candidate admission allow a 0.01 margin for numerical variation across CPU kernels. All qualifying note IDs go to the reader in batches of up to four, with a smaller batch for longer passages. The **Check every note** option scans all indexed passages for this account, including later chunks of the same note, in database pages of 16. The screen shows progress. Full scans cover the indexed collection present at the start when it stays unchanged. The model can still misjudge relevance in either mode. |
| 3.5 · Answers and sources | For quick factual lookups in one or two single-sentence notes in the answer language, the local model selects matching entries in one constrained response. Each selected entry supplies its full source sentence, including location details or units. Plausible omissions receive an independent evidence check. For a single-sentence fact check, the reader can select the evidence line with one digit. A positive selection in the answer language returns the entire sentence, including units and conditions. Mixed-language factual pairs go directly to the joint reader. Explicit name lookups can still extract a proper name from each source. Larger result sets, full scans, images and unresolved batches use the regular readers. When a short batch yields one fact, the reader can compare an omitted candidate with the supported example. It requires both a verbatim excerpt and an independent selection of its source line. If that question already produced a valid independent line decision for the same passage in this batch, the reader reuses it and validates the new quote against the original. A proposed link to a written note also needs to fit the user's request. The server checks the owner's current original before returning a quote and source link. Each note appears once in the final results. |
| 3.6 · Verification | Run unit tests with `mvn verify`. The real-model integration check uses a separate disposable PostgreSQL database and the Mailpit profile. It checks English/Chinese answers, ownership, source freshness and missing evidence. Run `python3 scripts/check-paraphrases.py` against the same disposable setup to check conversational rewrites, closely related distractors and time to the first passage. Run `python3 scripts/check-recall-coverage.py` on the disposable instance to exercise both modes with twelve matching restaurants, five distractors and a second account. |

On Apple Silicon, Memora can run the same model files directly on the Mac. Install the unpacked standalone macOS Ollama 0.40.21 bundle once for this checkout, then use the normal startup command.

```sh
./scripts/setup-native-ollama.sh /absolute/path/to/unpacked-ollama-darwin
./start.sh
```

If Memora's Compose Ollama service already owns port 11434, run `docker compose --profile ai stop ollama` once before switching. `./start-ai.sh` reuses an existing local Ollama server. When the port is free, it starts the installed native runtime on loopback, or the Compose CPU service on systems without that runtime. Both reuse the models in `~/.ollama/models`. The managed native runner detects Metal and uses memory-mapped weights with Apple CPU kernels when Metal is unavailable.

During native startup, the embedding and chat models load in the background while Spring Boot starts. Warm-up evaluates the same fixed reader instructions that the app uses for new questions. After startup, the app separately primes short text evidence on the local runtime. The application queues at most 16 short passages. It waits for one second of inactivity before starting optional evidence preloads. While notes are waiting to be prepared, idle time also refreshes the shared reader instructions at most once every two minutes. A question cancels active preloading. Background passage indexing waits between embedding batches while an answer is being read. They stay loaded for up to two hours after use by default (about 3.4 GB combined on the test Mac). The Compose default is 20 minutes. Set `MEMORA_MODEL_KEEP_ALIVE` before starting a managed runtime to change its idle duration. An independently started Ollama server uses its own settings. Photo captioning requests five minutes of residency for the vision model.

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
