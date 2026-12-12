# Phase 7 · Text imports

## Import from a phone or computer

In **Collection**, choose **Import**, select up to 50 UTF-8 text or Markdown files, review their names and select **Start import**. Each file becomes one note. The filename without its extension supplies the title. Each file must contain nonblank text, with a title of at most 120 characters and content of at most 10,000 characters. The browser also bounds each file to 50,000 bytes. Markdown stays plain text.

Memora checks the entire selection before accepting the request. Once the server accepts it, you can close the dialog or leave the page. The progress count shows committed notes. Semantic search becomes available after background indexing. An active import reappears on your next sign-in, including on a second device. Each account can have one pending or paused import at a time. **Stop import** discards only the remaining files after confirmation. Notes already saved stay in the collection.

## Request and recovery

The browser creates a fresh UUID for each deliberate selection. If a response is lost, **Retry** uses the same ID. An identical request returns its existing receipt. Reusing the ID with a changed payload returns HTTP 409. A new selection gets a new ID and can intentionally import the same text again. Reopening the page discards unsent browser drafts. Check the collection before making a new selection if an earlier response was interrupted.

| Request | Result |
| --- | --- |
| `POST /api/v1/imports` | HTTP 202 with an account-scoped receipt |
| `GET /api/v1/imports/latest` | Most recent receipt or HTTP 204 |
| `GET /api/v1/imports/{requestId}` | Current receipt, HTTP 404 for an unknown or foreign request |
| `POST /api/v1/imports/{requestId}/retry` | Resume a paused import |
| `DELETE /api/v1/imports/{requestId}` | Stop an unfinished import and erase its unsaved payload |

Use an authenticated session and the usual CSRF header for writes. Example request body for a new import

```json
{
  "requestId": "10b73588-5c67-45a8-8e37-fb39b2e821fe",
  "notes": [
    {"title": "Workshop", "content": "Return the borrowed tripod."},
    {"title": "Packing list", "content": "Bring the spare camera battery."}
  ]
}
```

PostgreSQL persists a receipt and the pending text. Each worker claims one ready batch using `FOR UPDATE SKIP LOCKED`. One short transaction inserts the next note, removes that pending copy and advances the receipt. A crash before commit rolls back all three writes. A crash after commit leaves the next ordinal ready. Workers can handle different batches concurrently while preserving file order in each batch.

On a failed save, the worker waits about five seconds, then ten seconds on the next failure. The third failure pauses the batch until the owner resumes or stops it. The receipt keeps the request ID, owner, payload digest, state, progress and retry metadata for idempotency. It does not contain original text. Pending and paused text remains in PostgreSQL until it is saved or discarded. PostgreSQL backups can contain pending files.

## Additional consumers

The standard web service runs a dedicated import worker. For a separate worker pool set `MEMORA_IMPORTS_ENABLED=false` on the web service. Keep its search indexer enabled. The worker only needs a packaged JAR, a Java 21 runtime and access to a database already migrated through V18. Supply `MEMORA_DB_URL`, `MEMORA_DB_PASSWORD` and optionally `MEMORA_DB_USER` through the deployment environment. Use the same database as the web service. No credentials are required in command arguments.

```sh
java -Dloader.main=com.memora.batch.BatchWorker \
  -cp memora-server/target/memora-server-0.2.1-SNAPSHOT.jar \
  org.springframework.boot.loader.launch.PropertiesLauncher
```

With no arguments a worker processes up to five notes per 500 ms pass. It uses one database connection and does not start a web server, OCR or AI. The normal web node discovers externally committed notes during its periodic index scan. Append `--once` to process at most one ready item or `--drain` to finish the currently available work. A worker can exit with a queue still waiting on other consumers or retry delays. Check the receipt to confirm completion.

## Verification

Run `mvn -Dtest=BatchImportsTests test` in `memora-server` for isolated transaction, concurrent consumer, ownership, validation, stop, retry and restart checks.

Follow the [disposable preview guide](../scripts/e2e/README.md). The following checks require a Mailpit test instance on port 18150. Use synthetic data only.

1. With the built-in worker enabled, run `node scripts/e2e/batches.cjs` to check file validation, mobile preview, saving and reload in a 320 px Chinese browser layout. This creates one temporary account.
2. For process recovery, first run `mvn verify` in `memora-server`. Restart the **disposable** preview with `MEMORA_IMPORTS_ENABLED=false`. Stop other import consumers for this test database. Give the test process the same database settings and Playwright environment. The URL must match `jdbc:postgresql://127.0.0.1:55432/memora_<name>_eval`. Verify the queue is empty. Run `node scripts/e2e/batches.cjs --workers`. This creates two temporary accounts with twelve notes each. It runs one consumer once, replays both requests, starts two competing processes and verifies a final restart has no work and both accounts have exactly their own twelve notes.
