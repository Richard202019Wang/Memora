# Memora

Memora is a self-hosted personal knowledge app. The goal is to save a note, screenshot, link, or document once and find it later in your own words. For example, you could save two restaurant screenshots in Chinese, ask in English which places you bookmarked, and open the original screenshots from the answer.

**Phase 2 complete.** The [local web app](http://127.0.0.1:8080/) supports account registration, sign-in, private text notes, and English and Simplified Chinese interfaces. PostgreSQL stores accounts and notes across restarts. Local AI and retrieval are next.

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

1. Open [Memora](http://127.0.0.1:8080/) and choose **Create a new account**. Usernames are case sensitive.
2. Save a note, edit it, and refresh the page. The most recent 20 notes appear first.
3. Sign out and register a second account to check that its list starts empty.
4. Press Ctrl+C to stop the app. Run `docker compose stop` to stop PostgreSQL. Run `./start.sh` again and sign back in with the first account to see the saved note.

Keep `.env` with this installation. The Docker volume `memora_memora-data` contains the database. Removing the volume deletes the accounts and notes. Phase 1 stored anonymous notes in memory only. Each new account starts empty.

## Current API

The browser sends a session cookie. Get a CSRF token from `GET /api/v1/session` and include it in the `X-CSRF-TOKEN` header for all writes. Fetch a fresh token after login or logout.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/api/v1/session` | Returns the username when signed in and a CSRF token. |
| POST | `/api/v1/accounts` | Register with JSON fields `username` and `password`. Duplicate names return 409. |
| POST | `/api/v1/login` | Submit form-encoded credentials to start a session. |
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
