# Inside Memora

[Product tour](../web/showcase/README.md) · [Implementation map](../README.md#engineering) · [Reader evaluation](evaluation/README.md) · [API](api.md)

The private notebook runs on a single host. A Spring Boot application owns the account, note, assistant and import modules. PostgreSQL is the durable store. Search and photo processing can run locally without sending the notebook to an external model. The portfolio demo has its own data and build.

## Runtime boundaries

```mermaid
flowchart LR
  subgraph Notebook["Private notebook"]
    Browser["React web"] -->|session| App["Spring Boot on 8080"]
    Phone["Mobile web or Expo"] -->|paired HTTPS| Bridge["Go gateway"]
    Bridge --> App
    App --> Store[("PostgreSQL and pgvector")]
    App -->|optional| Cache[("Redis")]
    App -->|optional| Rank["BGE reranker"]
    Workers["Background workers"] --> Store
    Workers --> OCR["Tesseract OCR"]
    Workers --> Media["PDFKit and Whisper"]
    Workers -->|article requested| Article["Article text capture"]
  end
  App --> Models["Local Ollama"]
  Workers --> Models
  subgraph Diagnostics["Optional local diagnostics"]
    Prom["Prometheus"] -->|scrape| App
    Grafana --> Prom
    Grafana --> Tempo
  end
  App -. OpenTelemetry .-> Tempo
  subgraph Preview["Independent product tour"]
    Pages["GitHub Pages"] -->|static samples| Guest["Guest browser"]
    Guest -->|local build only| PreviewAPI["Local preview on 4173"]
  end
  PreviewAPI -->|sample text| Models
```

Both readers can use the same local Ollama runtime. Only the private application reads the notebook database. The [static build](../web/showcase/build.mjs) runs independently, even from a file. Its guided examples are labeled. Free-form model selection requires the optional [loopback preview server](../web/showcase/server.ts). The preview never proxies a sign-in or notebook API.

The [web client](../web/src/main.tsx) ships inside the Spring Boot JAR. A single deployment keeps the session and API on one origin. The [security configuration](../memora-server/src/main/java/com/memora/account/SecurityConfig.java) and [memory service](../memora-server/src/main/java/com/memora/memory/MemoryService.java) enforce access on the server. The [phone gateway](phone.md) is for a trusted local network. The [Expo client](../mobile/README.md) is a preview. Public remote access, signed app distribution and full offline synchronization remain open.

## The data behind a citation

This diagram selects the relationships used by capture, search, corrections and imports. The [common migrations](../memora-server/src/main/resources/db/migration) and [PostgreSQL migrations](../memora-server/src/main/resources/db/postgresql) define the full schema.

```mermaid
erDiagram
    accounts ||--o{ memories : owns
    accounts ||--o{ image_originals : stores
    image_originals |o--o{ memory_attachments : supplies
    memories ||--o{ memory_attachments : contains
    memory_attachments ||--o{ attachment_segments : yields
    attachment_segments |o--o{ note_chunks : grounds
    memories ||--o{ note_chunks : indexes
    accounts ||--o{ answer_feedback : records
    answer_feedback ||--o{ feedback_sources : references
    memories |o--o{ feedback_sources : identifies
    answer_feedback ||--o| feedback_vectors : embeds
    accounts ||--o{ text_imports : requests
    text_imports ||--o{ text_import_items : stages
```

- **Originals.** [ImageStore](../memora-server/src/main/java/com/memora/memory/ImageStore.java) deduplicates by owner and SHA-256 digest. Two notes can refer to one original while keeping separate IDs and revisions. Different owners have separate originals. [Photo analysis](../memora-server/src/main/java/com/memora/memory/PhotoAnalysisWorker.java) runs in the background. Search by inferred content may lag behind a successful save.
- **Index.** PostgreSQL keys each chunk by note ID and ordinal. Each stores the model, excerpt and 1,024-dimensional embedding. A change to indexed text invalidates the affected chunks in the update transaction. [NoteIndex](../memora-server/src/main/java/com/memora/assistant/NoteIndex.java) prepares the next version.
- **Corrections.** Deleting a note nulls its reference in the feedback record. A missing or changed source makes a linked correction stale. [FeedbackMatcher](../memora-server/src/main/java/com/memora/assistant/FeedbackMatcher.java) checks whether a new wording asks for the same information. Corrections belong to the account and leave model weights unchanged.
- **Imports.** [BatchImports](../memora-server/src/main/java/com/memora/batch/BatchImports.java) stores a receipt keyed by owner and request UUID. [BatchWorker](../memora-server/src/main/java/com/memora/batch/BatchWorker.java) claims available work with `FOR UPDATE SKIP LOCKED`. A note write and removal of its staged copy commit together. A second worker can process a different batch. See [retry and recovery](batches.md).

[V20–V22](attachments.md) give each attachment an ID and each searchable passage an ordinal. The server checks the note owner and evidence revision before returning a position. A [React source reader](../web/src/assistant/SourceReader.tsx) shows the matching attachment and flags a changed revision. Editing uses a separate version so an OCR job cannot invalidate a draft by itself.

## Trace one question through RAG

For a question about two appointments, the answer can be incomplete even when search returns both notes. This sequence follows the ordinary short-note path with no matching correction. Retrieval-augmented generation (RAG) separates finding candidate passages from deciding which passages support the answer.

```mermaid
sequenceDiagram
    participant UI as React
    participant API as NotebookAssistant
    participant Index as NoteIndex
    participant DB as PostgreSQL
    participant AI as Local models
    UI->>API: Ask a question
    API->>Index: Find passages for this owner
    opt Question vector missing from cache
        Index->>AI: Embed the question
        AI-->>Index: Return vector
    end
    Index->>DB: Search by text and vector similarity
    DB-->>Index: Return candidate passages with IDs
    Index-->>API: Return owner-scoped candidates
    opt Reranker available
        API->>AI: Reorder candidates with BGE
    end
    API->>AI: Read by request and by direct support
    AI-->>API: Return two sets of temporary labels
    alt Valid sets disagree
        API->>AI: Read again in reverse order
        API->>API: Count votes by stable note ID
    else Invalid output
        API->>API: Fall back to evidence checks
    end
    API->>DB: Recheck ownership and freshness
    API-->>UI: Final evidence and citations or insufficient evidence
    UI->>API: Open the original note by ID
```

1. **Cache only reusable input.** [RedisVectorCache](../memora-server/src/main/java/com/memora/assistant/RedisVectorCache.java) optionally keeps a question vector for five minutes. The account, model and full question contribute to the key. A cache hit still searches current notes. See [cache behavior](cache.md).
2. **Preserve alternatives.** [LocalReranker](../memora-server/src/main/java/com/memora/assistant/LocalReranker.java) changes order. The [group reader](../memora-server/src/main/java/com/memora/assistant/ShortNoteReader.java) handles up to ten single-statement text notes within a 2,400-byte input budget. Larger groups, images and longer passages follow other paths. The budget limits one reading strategy. There is no ten-citation limit.
3. **Publish checked evidence.** [NotebookAssistant](../memora-server/src/main/java/com/memora/assistant/NotebookAssistant.java) keeps sources with two votes when the group needs a tie-break. A reader can repeat the same mistake. The [stream handler](../web/src/assistant/stream.ts) distinguishes progress from the final result. Users can open sources or [correct a selection](../web/src/assistant/CorrectionEditor.tsx).

Fast retrieval can miss an entry. **Check every note** scans indexed material more thoroughly at higher cost. The [reader replay](evaluation/README.md) isolates selection errors once the candidates are already available.

## Operations and failure analysis

![Recorded synthetic trace in Grafana showing the breakdown of a Memora question](images/trace.png)

One [recorded request](tracing.md#worked-example) took **3.30 seconds**. Ranking accounted for 1.60 s and reading for 1.31 s. Retrieval took 366 ms, including 157 ms of embedding. Adding a child span to its parent would count the same time twice. This example identifies which step to inspect first on that request.

| Engineering question | Implementation | Evidence |
| --- | --- | --- |
| Which stage is slow on one request? | [LocalTracing](../memora-server/src/main/java/com/memora/ops/LocalTracing.java) and [Tempo stack](../compose.trace.yaml) | [Request timeline](tracing.md) |
| Does the slowdown persist? | [RequestMetrics](../memora-server/src/main/java/com/memora/ops/RequestMetrics.java) and [Grafana dashboard](../docker/monitor/grafana/boards/overview.json) | [Prometheus](monitoring.md) and [Grafana](grafana.md) |
| Can two workers import without duplicating notes? | [PostgreSQL queue](../memora-server/src/main/java/com/memora/batch/BatchWorker.java) | [Disposable Kubernetes lab](cluster.md) |
| Can saved notes be recovered? | [Encrypted backup and restore procedure](backup.md) | Verify a separate restore before replacing a database. |

The Kubernetes experiment exercised import workers only. Two pods committed 390 and 250 synthetic notes. The audit verified all 640 IDs, contents and owners across 32 completed batches, with no staged items left. The one-pod and two-pod sampling windows recorded 6.28 and 18.84 notes/s. Startup and load differed between windows, so the result supports a correctness claim only. The default deployment remains a local Spring Boot application.

Tracing is opt-in. Keep metrics, administrative tools, model ports and traces private. The screenshot above is a recorded example. The notebook has no dashboard controls.
