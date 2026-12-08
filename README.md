# Memora

Memora is a self-hosted personal knowledge app. The goal is to save a note, screenshot, link, or document once and find it later in your own words. For example, you could save two restaurant screenshots in Chinese, ask in English which places you bookmarked, and open the original screenshots from the answer.

**Phase 1 · In progress** — The [local web preview](http://127.0.0.1:8080/) lets you save text notes, view the latest 20, and switch between English and Simplified Chinese. It keeps them in memory and clears them on restart. Accounts, persistent storage, AI features, and native mobile apps are still planned. Use sample data and keep the server on localhost.

[Quick start](#quick-start) · [API](#current-api) · [Roadmap](#development-roadmap) · [Design decisions](#design-decisions)

## Development roadmap

Each phase has a result you can verify. The Phase 1 preview uses plain HTML, CSS, and JavaScript served by Spring Boot.

| Phase | Scope | Completion criteria |
| --- | --- | --- |
| 1 · Notes API | Java 21, Spring Boot, Maven | Create, list, read, edit, and delete notes. Test validation and missing IDs. **Next up: edit and delete.** |
| 2 · Persistence and accounts | PostgreSQL, Flyway, Docker Compose, Spring Security | Notes survive restarts. Each user can access only their own records. |
| 3 · Local AI and retrieval | Spring AI, Ollama, pgvector | Combine keyword and semantic search. Answer in English or Chinese, cite the original notes, and say when evidence is missing. |
| 4 · Web app | React, TypeScript, internationalization | Capture, browse, and search notes. Switch between English and Simplified Chinese without changing saved content. |
| 5 · Mobile and media | React Native, Expo, local file storage | Access the same account from a phone, switch languages, and import screenshots, links, PDFs, and voice notes. |
| 6 · Cache and storage limits | Redis, file deduplication, quotas, backups | Verify that edits invalidate old answers, enforce storage limits, and restore a backup. |
| 7 · Background processing | Kafka, transactional outbox, independent workers | Import a batch with progress updates. Restart a worker and verify that retries do not duplicate results. |
| 8 · Deployment and monitoring | Kubernetes, KEDA, Prometheus, Grafana, OpenTelemetry, GitHub Actions | Automate builds, trace a request, and test worker scaling under load in an optional local cluster. |
| 9 · Release validation | End-to-end tests, load tests, recovery checks | Verify bilingual workflows, account isolation, retrieval quality, and resource usage on the target machine. |

A later extension could extract places from saved items and show them on a private map.

## Quick start

Install **JDK 21** and **Maven 3.9.x**. The first build downloads dependencies. Phase 1 requires no database, containers, or API keys.

From the repository root, run:

```sh
java -version
mvn -v
cd memora-server
mvn clean verify
java -jar target/memora-server-0.1.0-SNAPSHOT.jar
```

When the server logs `Started MemoraApplication`, open [Memora](http://127.0.0.1:8080/). Enter a title and body, then choose **Save note**. The language button is in the top right.

The [notes API](http://127.0.0.1:8080/api/v1/memories) returns JSON. To create a note from a second terminal, run the following command.

```sh
curl -i http://127.0.0.1:8080/api/v1/memories \
  -H 'Content-Type: application/json' \
  -d '{"title":"Weekend plans","content":"Try the sushi at Miku."}'
```

The response includes a `Location` header with the new note's URL path. Refresh the list to see the saved note. Press Ctrl+C in the server terminal to stop the process and clear its notes.

## Current API

| Method | Path | Behavior |
| --- | --- | --- |
| POST | `/api/v1/memories` | Returns `201` and the created note, or `400` for invalid input. |
| GET | `/api/v1/memories` | Returns `200` and up to 20 notes, newest first. Older notes remain available by ID. |
| GET | `/api/v1/memories/{id}` | Returns `200` and one note, or `404` for an unknown ID. |

Both fields are required. The title accepts up to 120 characters and the content up to 10,000. Neither can be blank.

[MemoryController](memora-server/src/main/java/com/memora/memory/MemoryController.java) handles HTTP requests and validates the [input](memora-server/src/main/java/com/memora/memory/CreateMemoryRequest.java). [MemoryService](memora-server/src/main/java/com/memora/memory/MemoryService.java) assigns IDs and stores notes in memory. Run `mvn test` from `memora-server` to run the [API tests](memora-server/src/test/java/com/memora/memory/MemoryApiTests.java).

## Design decisions

- **Local deployment.** Target a small group using one host with 16 GB of unified memory and no required paid services. Start with one Spring Boot application. Keep the full cluster optional for development and load testing.
- **Bilingual product.** Keep interface language independent of note language. Preserve the original text and support cross-language retrieval. Use English for development and documentation.
- **Answer freshness.** Scope cached answers by user, knowledge version, and query. Advance the version when searchable content changes. If a user saves a second restaurant, the previous one-restaurant answer must no longer match, even before its cache entry expires.
- **Bounded resource use.** Page through results, load thumbnails on demand, and cap client caches. Retrieve only relevant excerpts for the model. Apply file quotas and keep backups separate from primary storage.
- **Private by default.** Enforce ownership before retrieval, caching, and source access. Keep private notes, screenshots, credentials, and local model files out of Git.
