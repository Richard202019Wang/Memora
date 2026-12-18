# Phases 24–29 · Attachments and source locations

A note can hold up to **24 attachments**, including at most **20 images**. The per-note limit is 150 MiB, counting retained files as well as new uploads. PNG, JPEG and WebP files are limited to 10 MiB and 24 megapixels each. PDF and audio originals can each occupy up to 30 MiB. See [media processing](media.md) for extraction limits and local tools.

Connector imports preserve the supplied image order and use the first image as the cover. The server validates each image in turn and preserves the original bytes. An invalid image or a gallery over the limit rejects the entire note. The title and body are searchable. Imported galleries skip OCR and generated captions to keep a backfill from queuing thousands of image analysis jobs. Ordinary editor uploads keep their usual analysis workflow.

## Save or edit a note

Use the authenticated [API](api.md) with a CSRF token. Send multipart form data to `POST /api/v1/memories` or `PUT /api/v1/memories/{id}`. Supply `title`, `content`, `language` (`en` or `zh`), repeated `files` parts and an `attachments` text field. Its JSON array describes the desired order. For example, an edit could keep image 37, add a PDF and a recording, and capture a public article.

```json
[
  {"id": 37, "cover": true},
  {"file": 0, "kind": "pdf"},
  {"file": 1, "kind": "audio"},
  {"kind": "web", "url": "https://example.com/"}
]
```

- A new upload uses the zero-based file index and kind `image`, `pdf` or `audio`. Each file must appear exactly once. A web entry uses a URL. Successful capture stores an extracted text snapshot, with no executable page content.
- **Omitting an existing attachment removes it.** Keep every desired ID from the same note. A single image can be marked as cover. Otherwise the first image becomes the cover. A blank note title enables generated titles.
- For a multipart update, send the note's `editRevision` as the form field `revision`. Send `titleUnchanged=true` to preserve a title updated by the background worker. A competing user edit returns HTTP 409. Reload and reconcile the current note before submitting again. The separate response field `revision` tracks evidence freshness and can change during processing.
- A successful save returns the note with its ordered `attachments` list. Analysis can remain pending. Failure preserves the uploaded original or URL. The worker processes one attachment at a time and retries transient failures up to three attempts. Permanent failures may need a manual retry after fixing the cause.
- For text-only updates, legacy single-image updates and note deletion, supply the current `editRevision` in the `?revision=` query parameter. A stale token returns HTTP 409. Older clients can omit it but lose protection against stale writes.
- Existing text-only PUT requests retain all attachments. Legacy single-image requests replace the cover and preserve other files.

## Open the source

Use the base path `/api/v1/memories/{id}/attachments/{attachmentId}`. Access is limited to the signed-in owner and the matching parent note.

| Request | Result |
| --- | --- |
| GET base path | Original bytes or UTF-8 article snapshot. Supports one HTTP byte range. Add `?download=true` to request a download. |
| GET `/thumbnail` | PNG image preview with the longest side at most 480 pixels. |
| GET `/segments` | Ordered objects containing `ordinal`, `position` and `text`. The ordinal starts at zero. PDF pages and web paragraphs start at one. Audio positions are milliseconds from the start. |
| POST `/retry` | Requeue a failed item. Requires a CSRF token. |

`GET /api/v1/profile/storage` returns deduplicated `usedBytes`, `attachmentCount`, `imageCount` and `quotaBytes`. The default quota is **5 GiB per account**. Set `MEMORA_IMAGE_QUOTA_BYTES` to change it. An explicit zero disables the quota. This setting covers original files and article snapshots across all kinds. Extracted text, indexes, the database itself and backups also occupy disk. A limit violation returns HTTP 507. Lowering a quota preserves existing originals and still permits edits that do not increase usage.

## Upgrade, backup and verification

1. Stop older writers and workers. Keep an [encrypted backup and a verified trial restore](backup.md) of the V19 database, with the recovery key and original configuration stored privately. Leave space for migration and reindexing.
2. V20 creates ordered attachment records while retaining the owner-scoped SHA-256 byte store. Multiple references to the same original in one account share its bytes. Only removing the last reference releases them. Older PDF and voice imports contain extracted text alone and require the original file to be uploaded again.
3. PostgreSQL V21 invalidates search chunks when the evidence revision changes. V22 links each indexed attachment passage to its segment. Start the new service, wait for indexing, then check a migrated photo, a new file, search, a citation and a second account. Never run older workers against an upgraded database. To roll back, restore the matching backup into a separate database and verify it with the earlier binaries.
4. From `memora-server/`, run `mvn -Dtest='com.memora.memory.*Tests' test` for synthetic migration, ownership, byte ranges, quota, concurrent writes, retries and edit conflicts. On a disposable PostgreSQL instance, verify that deleting a cited attachment removes its derived passages even if another file remains the cover.
