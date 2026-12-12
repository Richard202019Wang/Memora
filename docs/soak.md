# Phase 9 · Mixed collection and assistant checks

Use the [disposable preview setup](../scripts/e2e/README.md) and its Playwright dependency. Start the preview on `http://127.0.0.1:18150` with an isolated test database, the local models and Mailpit on `127.0.0.1:18025`. The script checks the origin and the preview mail mode. It cannot verify which database the server uses. Run it without other benchmarks or service restarts.

From the repository root with `NODE_PATH` set as in the preview guide, run

```sh
SOAK_OUTPUT="$(mktemp -d)/summary.json" SOAK_SECONDS=180 node scripts/e2e/soak.cjs
```

The script prints JSON to standard output. `SOAK_OUTPUT` optionally saves the same report to a new file and refuses to overwrite an existing file. `SOAK_SECONDS` accepts whole seconds from 180 through 300 and defaults to 180. Registration and initial indexing happen before the timed interval. An in-flight response may finish after it.

Each run creates three synthetic accounts at `example.test`, uses three verification emails and leaves eight notes per account in the disposable database. A shared gate spaces HTTP starts at least 160 ms apart. Each account has one collection loop. A separate loop makes one assistant request at a time. The gate releases before the response returns, so collection work can continue during inference.

The default schedule covers 450 collection checks, including 45 edits, and 12 assistant questions. The five-minute schedule covers 750 checks and 20 questions. Each notebook has matching titles and distinct contents. Each cycle checks the expected collection, changes the inventory marker, verifies the new text, rejects the previous text and checks another account's title-independent marker and note ID. The assistant uses the seven stable notes. Each user receives the same question variants with their own expected source IDs. The results describe mixed use after initial indexing. They do not measure semantic freshness for edits to the inventory marker.

## Interpreting results

- `passed` (exit 0) means the planned checks completed and each assistant reply cited exactly the expected IDs.
- `failed` (exit 1) indicates setup, collection integrity, account isolation, request rate or incomplete coverage. A failed check may be identified by account index, cycle and action. An invalid environment setting or output path also exits 1.
- `review` (exit 2) indicates completed collection checks with assistant mismatches or unavailable replies. `mismatches` counts extra, missing or duplicate sources and abstentions. `unavailable` includes indexing replies and request errors. Inspect the rows before comparing runs. A source set does not establish that the answer wording was correct.

Reported P50, P95 and maximum times cover one request through complete JSON parsing, excluding waits for the shared gate. The assistant distribution includes all attempts. `concurrentReadsAndWrites` counts collection operations whose measured intervals overlapped that question. `peakStartsPerSecond` covers rolling one-second windows, including setup. These checks describe a small local workload. They do not establish production capacity.
