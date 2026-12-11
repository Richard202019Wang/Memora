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

The script generates a random database password in the ignored `.env` file on first use. It starts PostgreSQL 17 with pgvector on loopback port 55432 and prepares Ollama on loopback port 11434. The first run downloads the models (about 4.5 GB in total) and any missing container images. Later runs reuse them. Maven builds and tests the application before starting Spring Boot. Flyway applies pending [schema migrations](memora-server/src/main/resources/db/migration).

### Photos and screenshots

In **My collection**, choose **New note** (the center action on mobile), choose **Attach a photo or screenshot** or paste a screenshot into the editor. Leave both title and body empty to use local Qwen3-VL 2B to generate English and Simplified Chinese titles and descriptions together. Switching interface language displays the saved version immediately. Older AI captions receive a local translation in the background. Editing a title makes the new wording visible in both languages. The bundled Docker runner uses a 64–160 visual-token overview for these captions. Fine details may be missed at this resolution. The generated description is searchable and appears alongside the original. The upload returns once the original is saved. A durable background queue runs OCR and, for untitled photos, visual analysis. The collection shows progress and refreshes when the title is ready. After three failed attempts, open the saved photo and choose **Retry analysis**. A supplied title skips automatic captioning. The vision model adds approximately 1.9 GB to the first download. Each note supports one PNG or JPEG up to 10 MiB and 24 megapixels. Editing lets you replace the picture. A text edit keeps the attachment. Deleting the note also deletes its original and search index.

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
| 3.3 · Indexing | PostgreSQL stores 1024-dimensional vectors with each text excerpt. A committed save or edit wakes the background indexer immediately. The periodic scan catches queued work after a busy worker or a restart. A second local task stores verbatim evidence lines and passes the note to the local reader with a one-token completion budget. This prepares the model and its reusable prompt prefix without blocking Save. When a semantic query needs more vectors, it queues a batch and immediately reports indexing progress. The web client retries after a short pause. Long notes use overlapping 900-code-point excerpts. |
| 3.4 · Hybrid retrieval | Short keywords, phrases and explicit lookups first search current note text and photo metadata. A bundled offline CC-CEDICT glossary expands common English and Chinese terms (see search/NOTICE.txt in the server resources). Conversational name lookups extract the type of item from the question. A local vocabulary derived from CC-CEDICT classifiers and bilingual terms finds related entries. Explicit names are copied directly from notes. Less explicit wording can require local model inference. Multiple matches are presented with their sources. An in-memory cache of up to 128 name lookups reuses model-extracted names only for the same owner, lookup focus and current candidates. Free-form questions use the whole question for multilingual semantic ranking, even in small collections. The web client can open a clearly leading passage while the local model checks the answer. Closely ranked passages are considered together without showing a speculative preview. Opening the page does not start a model. Chat and embedding requests ask Ollama to retain the model for 20 minutes of inactivity (adjust with MEMORA_MODEL_KEEP_ALIVE). Ollama may evict it earlier under resource pressure. Explicit photo lookups first match the subject against saved titles, descriptions, bodies and OCR for the signed-in account. Up to 20 recent matching photos can open directly without model inference. Unmatched or more complex questions use hybrid retrieval. The authenticated owner's notes are ranked by cosine similarity, English full-text matches, Chinese character pairs and exact phrases. Up to five notes supply context. Edits invalidate indexed text in the same transaction. Deleting a note cascades to its vectors. |
| 3.5 · Answers and sources | Each answer item includes the note ID, current title and a verified verbatim quote. A missing or invalid citation is discarded. After a save, the collection shows when preparation finishes. For one strong match the local model interprets the actual question and gives a short answer. If the answer is present verbatim in a prepared line, Memora returns it with that line as evidence. Other questions use the full reader. Edits, OCR updates and deletions invalidate prepared evidence lines together with the embeddings. For the full single-note reader, the model selects a numbered source line. The server copies the original line into the citation and rejects out-of-range references. Empty results show an insufficient-evidence message. |
| 3.6 · Verification | Run unit tests with `mvn verify`. The real-model integration check uses a separate disposable PostgreSQL database and the Mailpit profile. It checks English/Chinese answers, ownership, source freshness and missing evidence. Run `python3 scripts/check-paraphrases.py` against the same disposable setup to check conversational rewrites, closely related distractors and time to the first passage. |

`./start-ai.sh` reuses a running Ollama server or starts the Compose CPU service. For native Apple Silicon acceleration, start Ollama on your Mac before launching Memora. The Docker fallback shares the model files under `~/.ollama/models`. To stop the fallback, run `docker compose --profile ai stop ollama`. All inference runs locally. A single active question bounds memory use on the 16 GB target.

On the M1 Pro with 16 GB RAM, a short Chinese response took 67.72 s on the first CPU run and 8.70 s on the second (3.1 generated tokens/s warm). Embedding two short notes took 20.58 s on the first run and 1.24 s warm. These measurements used Docker Desktop, a 4096-token context, and the prompts in the benchmark script. Retrieval and longer answers add time. The model files used about 2.4 GiB on disk. In the final end-to-end run, the two-restaurant question took 5.8 s in Chinese and 5.9 s in English with the models warm. The four-thread chat request returned both citations. The app also declined a missing phone number and respected note edits, deletions, and a second account’s private data.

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
| POST | `/api/v1/assistant` | Ask with `question` (1–500 characters) and `language` (`en` or `zh`). Returns `indexing`, `answered`, `insufficient`, or `photoPending` when all photos are awaiting analysis and none yet matches the lookup. Retry after an indexing batch. |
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
