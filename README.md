# Memora

Memora is a self-hosted personal knowledge app. The goal is to save a note, screenshot, link, or document once and find it later in your own words. For example, you could save two restaurant screenshots in Chinese, ask in English which places you bookmarked, and open the original screenshots from the answer.

**Phase 2 · Accounts and verified registration.** The [local web app](http://127.0.0.1:8080/) supports account registration, sign-in, private profiles, password management, private text notes, and English and Simplified Chinese interfaces. PostgreSQL stores accounts and notes across restarts. Local AI and retrieval are next.

[Quick start](#quick-start) · [API](#current-api) · [Roadmap](#development-roadmap) · [Design decisions](#design-decisions)

## Development roadmap

Each phase has a result you can verify. The current preview uses plain HTML, CSS, and JavaScript served by Spring Boot.

| Phase | Scope | Completion criteria |
| --- | --- | --- |
| 1 · Notes API ✓ | Java 21, Spring Boot, Maven | Create, list, read, edit, and delete notes. Test validation and missing IDs. |
| 2 · Persistence and accounts ✓ | PostgreSQL, Flyway, Docker Compose, Spring Security | Notes survive restarts. Each user can access only their own records. |
| 3 · Local AI and retrieval | Spring AI, Ollama, pgvector | Combine keyword and semantic search. Answer in English or Chinese, cite the original notes, and say when evidence is missing. |
| 4 · Web app | React, TypeScript, internationalization | Capture, browse, and search notes. Switch between English and Simplified Chinese without changing saved content. |
| 5 · Mobile and media | React Native, Expo, local file storage | Access the same account from a phone, switch languages, and import screenshots, links, PDFs, and voice notes. |
| 6 · Cache and storage limits | Redis, file deduplication, quotas, backups | Verify that edits invalidate old answers, enforce storage limits, and restore a backup. |
| 7 · Background processing | Kafka, transactional outbox, independent workers | Import a batch with progress updates. Restart a worker and verify that retries do not duplicate results. |
| 8 · Deployment and monitoring | Kubernetes, KEDA, Prometheus, Grafana, OpenTelemetry, GitHub Actions | Automate builds, trace a request, and test worker scaling under load in an optional local cluster. |
| 9 · Release validation | End-to-end tests, load tests, recovery checks | Verify bilingual workflows, account isolation, retrieval quality, and resource usage on the target machine. |

A later extension could extract places from saved items and show them on a private map.

## Quick start

Use JDK 21, Maven 3.9.x, Docker Compose v2, and OpenSSL. Start Docker Desktop, then run this command from the repository root on macOS or Linux.

```sh
./start.sh
```

The script generates a random database password in the ignored `.env` file on first use. It starts PostgreSQL 17 on loopback port 55432, builds and tests the application, then starts Spring Boot. Flyway applies pending [schema migrations](memora-server/src/main/resources/db/migration).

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
| POST | `/api/v1/memories` | Create a note with a title and content. Returns 201 and a Location header. |
| GET | `/api/v1/memories` | List the signed-in user's 20 newest notes. |
| GET | `/api/v1/memories/{id}` | Read one note. |
| PUT | `/api/v1/memories/{id}` | Replace the title and content. |
| DELETE | `/api/v1/memories/{id}` | Delete one note. Returns 204. |

Titles and content must contain text and have limits of 120 and 10,000 characters respectively. The server derives ownership from the authenticated session. Missing notes and notes owned by another user both return 404.

Run `mvn test` from `memora-server` for the [API tests](memora-server/src/test/java/com/memora/memory/MemoryApiTests.java). They run the Flyway migration on an isolated in-memory H2 database in PostgreSQL compatibility mode.

## Design decisions

- **Local deployment.** Target a small group using one host with 16 GB of unified memory and no required paid services. Start with one Spring Boot application. Keep the full cluster optional for development and load testing.
- **Bilingual product.** Keep interface language independent of note language. Preserve the original text and support cross-language retrieval. Use English for development and documentation.
- **Answer freshness.** Scope cached answers by user, knowledge version, and query. Advance the version when searchable content changes. If a user saves a second restaurant, the previous one-restaurant answer must no longer match, even before its cache entry expires.
- **Bounded resource use.** Page through results, load thumbnails on demand, and cap client caches. Retrieve only relevant excerpts for the model. Apply file quotas and keep backups separate from primary storage.
- **Private by default.** Enforce ownership before retrieval, caching, and source access. Keep private notes, screenshots, credentials, and local model files out of Git.
