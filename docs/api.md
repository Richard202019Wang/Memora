# Memora API

The base URL for the desktop service is `http://127.0.0.1:8080`. See the [phone gateway](phone.md) for pairing over private HTTPS. For per-request timings, see the [OpenTelemetry guide](tracing.md).

The browser sends a session cookie. Get a CSRF token from `GET /api/v1/session` and include it in the `X-CSRF-TOKEN` header for all writes. Fetch a fresh token after login or logout.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/api/v1/connectors` | List source capabilities, owner-scoped saved counts, the last full inventory and worker state. |
| POST | `/api/v1/connectors/{provider}/pair` | Issue a single-use code valid for 10 minutes. A new code supersedes a pending code. |
| PUT | `/api/v1/connectors/{provider}` | Set `intervalMinutes` to 0 (manual), 30, 60, 360 or 1440. File exports only accept 0. |
| POST | `/api/v1/connectors/{provider}/sync` | Request a full scan by the paired local worker. Returns 409 for an active run. |
| DELETE | `/api/v1/connectors/{provider}` | Revoke access. Keep imports and replay receipts. |
| GET | `/api/v1/places` | Owner-scoped mapped places with stable IDs and addresses. Optionally filter by `memoryId`. Set `includeUnlocated=true` to include address-only entries with null coordinates. |
| GET | `/api/v1/places/suggestions` | Up to 20 current-revision suggestions. Include `memoryId` for local coordinate matches and context. |
| DELETE | `/api/v1/places/suggestions/{id}` | Dismiss an unconfirmed suggestion. |
| POST | `/api/v1/places/lookup` | Look up an address or name in `label` (up to 240 characters), with optional `context`. Up to six local matches, including the owner’s previously mapped exact matches marked `saved`. No external geocoding. |
| GET | `/api/v1/places/online` | Return the configured provider name (`Photon`, `Geoapify` or `off`) to a signed-in client without contacting a provider. |
| POST | `/api/v1/places/online` | Explicit online lookup with `label` (1–240 characters) and the displayed `provider`. Requires authentication and CSRF. Returns up to six matches, including `approximate` for broad areas. A changed provider gives 409, throttling gives 429 with `Retry-After`, provider failure gives 502, and disabled search gives 503. [Privacy and limits](private-map.md#phase-44--online-place-search). |
| GET | `/api/v1/places/region` | Authenticated public-reference GeoJSON layer or 204 when unavailable. |
| POST | `/api/v1/places/nearby` | Send `latitude`, `longitude` and `radiusKm` (positive, at most 500). Results include straight-line `meters`. |
| POST | `/api/v1/places/ask` | Send an `area` as above and `input` with `question` and `language`. The server scopes retrieval to the owner's matching notes. |
| POST | `/api/v1/memories/{id}/place` | Send `address` (up to 240 characters), or both `latitude` and `longitude`, or all three. Supply `label` (1–120 characters) for points without an address. Otherwise it defaults to the first 120 characters of the address. A stale optional `suggestionId` returns 409. |
| PUT, DELETE | `/api/v1/memories/{id}/place/{pinId}` | Update or remove a place by ID. Omitting `address` preserves it on update. Send both coordinates with a mapped place. Sending an address without coordinates clears the position. |
| GET, PUT, DELETE | `/api/v1/memories/{id}/place` | Older clients can read, set or remove the first mapped pin. An absent pin returns 204 on GET. |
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
| POST | `/api/v1/assistant/stream` | Same input as the assistant. Read newline-delimited JSON through the final `result` or `error` event. HTTP 200 alone does not confirm an answer. |
| GET | `/api/v1/assistant/readiness/{id}` | Return `preparing`, `ready` or `failed` for the current owner's note. Open failed attachments to retry extraction. |
| GET | `/api/v1/media` | Available PDF and voice tools. |
| POST | `/api/v1/media/pdf`, `/api/v1/media/voice` | Preview extracted text from a multipart `file` before saving a note. |
| POST | `/api/v1/imports` | Submit 1–50 notes with a request UUID. See [batch receipts](batches.md). |
| GET | `/api/v1/imports/latest`, `/api/v1/imports/{id}` | Read the latest or specified import receipt. |
| POST | `/api/v1/imports/{id}/retry` | Resume a paused import. |
| DELETE | `/api/v1/imports/{id}` | Stop pending work. Already imported notes remain. |
| POST | `/api/v1/memories` | Create a note with a title and content. Returns 201 and a Location header. |
| GET | `/api/v1/memories` | List the signed-in user's 20 newest notes. |
| GET | `/api/v1/profile/storage` | Distinct original counts for photos and all files, total bytes and per-account limit. |
| GET, PUT | `/api/v1/profile/preferences` | Read or save the current account's `answerLanguage` (auto, en or zh). |
| GET, POST | `/api/v1/assistant/feedback` | List your feedback or submit a rating or correction with source IDs. |
| GET, PUT, DELETE | `/api/v1/assistant/feedback/{id}` | Read, update or remove one entry. Supply the current revision in the PUT body or as a DELETE query parameter. Conflicting edits return 409. |
| GET | `/api/v1/assistant/feedback/notes` | Search your notebook for supporting sources by `q`, up to 50 at a time. |
| PUT | `/api/v1/memories/{id}/favorite` | Set the signed-in owner’s preference using `{"favorite":true}` or `{"favorite":false}`. Returns 204 on success. |
| GET | `/api/v1/memories/browse` | Search by `q` and `type` (all, favorites, photos, text, voice). Use `purpose` for a type filter and `source` for a provider ID, `local` for personal notes or `imported` for all connected saves. Omit `source` for the combined timeline. Imported notes include `source` with provider, author, kind and URL. Pass the last ID as `before` for the next page of 20. Returns `notes` and `more`. |
| GET | `/api/v1/purposes` | Custom values in use by this account. |
| PUT | `/api/v1/memories/{id}/purpose` | Send `value`, `version` (the note's `purposeRevision`) and `revision` (the note's content revision). Choose `plan`, `order`, `reference`, `idea`, `other`, `custom:Name` or `auto` to resume automatic choice. Conflicts return 409. |
| GET | `/api/v1/memories/{id}/related` | Up to four other notes in the same account. |
| GET | `/api/v1/reminders` | Up to 100 active items. Use `includeOff=true` to include paused items, or `memoryId` for both states on a single note. |
| POST | `/api/v1/memories/{id}/reminders` | Send `dueAt` as an ISO instant in the future. Manual reminders start enabled. |
| PUT | `/api/v1/reminders/{id}` | Send the reminder's `revision`, `enabled` and optionally a new `dueAt`. Stale writes return 409. |
| DELETE | `/api/v1/reminders/{id}?revision=…` | Remove one manual reminder. Switch an automatic reminder off to retain the choice. |
| GET | `/api/v1/memories/{id}` | Read one note. |
| POST | `/api/v1/memories/{id}/retry-analysis` | Retry background analysis of a saved photo after its automatic attempts have failed. |
| PUT | `/api/v1/memories/{id}` | Update the title, content and optional attachments. Use the edit revision as described below. |
| GET | `/api/v1/memories/{id}/image` | Read the owner’s original image bytes. |
| DELETE | `/api/v1/memories/{id}` | Delete one note. Use `?revision={editRevision}` for conflict detection. Returns 204. |

See [attachment routes, upload limits and response fields](attachments.md) for multipart saves, original file ranges, thumbnails, text segments and retry. A cited attachment has a source with an optional `origin` containing `attachmentId`, `kind`, `ordinal`, `position` and `name`. UI labels use one-based attachment numbers for images, one-based pages and paragraphs, or milliseconds from the start of a recording. Several citations may share a note ID. Corrections reference the parent note and its `revision`. Use `editRevision` for attachment edits.

Text notes require a title. Multipart image uploads accept an omitted title and body. Titles accept up to 120 characters. The note body accepts up to 10,000 characters and may be empty for image notes. Use the multipart field `image` and optional `title`, `content`, and `language` (`en` or `zh`) to upload. Ordinary JSON edits preserve the image. The server derives ownership from the authenticated session. Missing notes and notes owned by another user both return 404.

Run `mvn test` from `memora-server` for the [API tests](../memora-server/src/test/java/com/memora/memory/MemoryApiTests.java). They run the Flyway migration on an isolated in-memory H2 database in PostgreSQL compatibility mode.


## Local helper

The [helper](connectors.md) uses POST requests below `/api/v1/connector-agent/` without a browser session. This interface accepts a local loopback peer and a dedicated bearer credential. Remote forwarding headers and browser origins are rejected. Never put codes or helper credentials in URLs.

A pairing code is exchanged once at `exchange`. The resulting capability can call `poll` for a run, `heartbeat` to renew the lease, `known` to bind a stable account and obtain its receipt keys, `item` for one multipart note and `finish` for a coverage report. The worker only transmits validated public links, metadata and ordered image uploads. Login cookies stay in the helper's dedicated profile.
