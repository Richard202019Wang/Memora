# Using Memora

[Install and start Memora](../README.md#quick-start) first. Commands in this guide run from the repository root.

## Phase 30 · Read an answer alongside its sources

Ask a question and choose a numbered source. On a wide screen the first source opens alongside the answer. On mobile, tap a row to open a sheet and drag its handle down to close it. Use the photo thumbnails, swipe or open the larger image. Select a numbered PDF page to read its extracted text and open the original to check layout. A current quote is highlighted when the words match exactly.

The editor lets you drag attachments or select a position by number. You can set a cover independently. After asking a question, use the options button next to the input to change the response language or enable full scanning. Clear answers removes the conversation from the tab. Saved feedback remains available in My feedback.

## Phase 4 · The board

Search across the account's notes, including older entries, OCR and photo captions. Search is a case-insensitive literal substring match. Use **Ask Memora** for semantic questions. Choose **All notes**, **Favorites**, **Photos**, **Text** or **Voice**, switch between the board and a compact list and load older entries in pages of 20. Press Command+K or Ctrl+K to search from the board. English and Simplified Chinese interface and layout choices stay on the device. The interface uses the same Spring Boot origin, with no external fonts or analytics. DM Sans and Caveat are bundled under their respective Open Font Licenses in the static assets directory.

Select the heart on a card to save a favorite across devices on the same account. A favorite changes neither the text nor the content revision, so a citation or correction remains valid. The board previews task lines such as `- [ ] Camera` and `- [x] Film`. Edit the note to change them. It renders user text literally.

The Voice filter includes notes with an audio attachment and voice transcripts labeled in V19. A note can appear in both Voice and Photos. Older transcript-only notes remain searchable as text. Attach a recording again to save the original.

## Phase 5 · Mobile web and text import

The responsive client includes bottom navigation on small screens, a web app manifest, home-screen icons and collection and question shortcuts on supported browsers. Double-click **Connect Phone.command** for the [private HTTPS phone setup](phone.md). The phone can save an offline text draft for later import. Private pages stay out of browser caches. Native store distribution is outside the local web release.

Add PDF files, recordings, photos and web pages to one note using the signed-in web editor. The desktop and mobile web clients share these controls. See [local media setup](media.md) and [attachment storage](attachments.md). The native preview retains its earlier single-photo workflow.

- Choose **Link** to capture a public article. Saving contacts that site from the Mac. Clear the capture option to keep the URL alone. A failed capture retains the link. The preview and recurring terms come from the readable text. The original site's styling, video and scripts are excluded.
- Choose **PDF** to attach the original. After processing, open the note for extracted text by page. Select a page link to open the original in the browser. Some PDF viewers ignore the requested page.
- Choose **Voice** to record or attach a file. Play it from a timestamp or download the original. Transcription runs after saving.
- For processing failures, open the affected file and select **Retry** after checking the local tools. You can still access the saved file. The editor preserves a failed draft while it remains open. A conflicting user edit requires reopening the current note.

In a blank note, select **Import text or Markdown** to preview one UTF-8 `.txt` or `.md` file, up to 10,000 characters. The file is decoded on the device. Only the text and title are saved after confirmation. The editor keeps existing drafts intact and displays Markdown as plain text.

## Phase 8 · Monitoring and deployment

[Trace a request](monitoring.md) by ID or inspect aggregate stage times in optional local Prometheus. The [temporary Kubernetes exercise](cluster.md) runs a separate database and scales import workers with synthetic data. Daily use keeps one worker inside Spring Boot.

## Phase 7 · Batch imports

Select **Import** beside **New note** to preview up to 50 UTF-8 text or Markdown files. Follow the [batch import guide](batches.md) to track progress, stop unfinished imports or run dedicated workers. A client retry with the same request ID returns the original receipt. Progress counts committed notes. Search indexing can continue after an import finishes.

## Photos and screenshots

Choose **New note** and **Add photos or screenshots** or drop or paste one or more PNG, JPEG or WebP files. Each note accepts up to 20 images, each at most 10 MiB and 24 megapixels. Use the arrows or drag to reorder. Choose **Set cover** to change the board preview. Removing a file from the draft only takes effect when you save. Tap the thumbnails to switch attachments.

The Mac extracts image text locally and uses Qwen3-VL 2B for automatic descriptions. Leave the title blank for automatic naming. Generated titles can combine the first two distinct file titles and a count of remaining titles. Existing captions have English and Simplified Chinese variants. An edited title takes precedence. A low-resolution overview saves computation and can miss fine details. Processing status remains visible after the original has been saved.

Memora runs Tesseract locally with the English and Simplified Chinese language packs. The startup script downloads and verifies both packs on first use. OCR runs on the original image. The server filters uncertain lines and scattered isolated glyphs before storing or indexing text. Existing machine transcripts are refreshed in the background. The collection uses your attached image as the cover. Text-only notes show the title, opening lines, and date in a compact card. Open a card to read the full note, inspect its image or check the recognized text. Images without readable text can still be saved. **Ask Memora** searches the extracted words alongside your own writing. Select **Open note** under a cited answer to see the picture and **Open original image** for full resolution.

Choose a [mail delivery mode](#email-verification) before registering. Existing accounts can still sign in with their original credentials.

1. Open [Memora](http://127.0.0.1:8080/) and choose **Create a new account**. Enter a username and email, request a code, and enter the code and your passphrase. Sign-in uses the original username casing.
2. Save a note, edit it, and refresh the page. The most recent 20 notes appear first.
3. Sign out and register a second account to check that its list starts empty.
4. Press Ctrl+C to stop the app. Run `docker compose stop` to stop PostgreSQL. Run `./start.sh` again and sign back in with the first account to see the saved note.

Keep `.env` with this installation. The Docker volume `memora_memora-data` contains the database. Removing the volume deletes the accounts and notes. Phase 1 stored anonymous notes in memory only. Each new account starts empty.

## Phase 6 · Storage and recovery

The profile shows distinct originals and total bytes for the current account. [Storage and cache](cache.md) covers exact-byte sharing and the optional five-minute Redis vector cache. Text, database overhead, model weights and backups are outside this measure. Set `MEMORA_IMAGE_QUOTA_BYTES` to a positive byte count before startup to apply a per-account image limit. The default is zero (unlimited). The startup script accepts both the quota and Redis password from the private .env file. Existing uploads remain readable when limits change. A replacement that does not increase usage can still be saved. An over-limit upload returns HTTP 507 and leaves the draft intact.

See [local backups and restore checks](backup.md) for owner-only manual snapshots and an isolated restore drill. Backups include every account. Use the encrypted snapshot commands for private backups. The older manual dump is plaintext.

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

Choose a default answer language in **My profile**. The default follows your account across sign-ins and devices. The language selector on **Ask Memora** temporarily overrides this preference without changing the saved default. Original notes, quotations and your corrections stay in the language you wrote them in.

Open [My profile](http://127.0.0.1:8080/#profile) from the header after signing in. Edit your display name and bio without changing the unique username that owns your notes. Your profile shows your email address, total saved notes, Google connection, and Memora password status. Profiles are private.

- **Google-first accounts** can set a Memora password with a six-digit code sent to the verified mailbox on file. This adds password sign-in to the same notebook.
- **Existing passwords** can be changed with the current password or a dedicated email code. Use 15–128 characters. Editing a password keeps the current device signed in, rotates its session ID, and revokes other sessions on this instance. Signed-out recovery revokes all sessions.
- Memora never needs your Google password. Google credentials are managed by Google.

## Phase 3 · Ask my notes

Sign in, save a note, then open **Ask Memora** in the header. For example, save “Miku Toronto serves sushi on the waterfront,” then ask “我收藏了哪些日本餐厅？” Choose an answer language or let it follow the question. **Open note** fetches the current original, including notes outside the recent list. The chat view retains the last ten questions in the current page. Each question runs an independent search.

| Step | Implementation |
| --- | --- |
| 3.1 · Local models | Ollama runs Qwen3 4B Instruct for answers and Qwen3 Embedding 0.6B for multilingual retrieval. Run `python3 scripts/benchmark-ai.py` to measure chat throughput and embedding latency. |
| 3.2 · Spring AI | Spring Boot calls the local Ollama chat and embedding models through Spring AI 2.0.3. |
| 3.3 · Indexing | PostgreSQL stores 1024-dimensional vectors with each text excerpt. A committed save or edit wakes the background indexer immediately. One worker processes up to three notes per turn. It puts a full successful batch back at the end of the owner queue, moves an active search to the front and backs off for 15 seconds on failure. The periodic database scan recovers pending work after a restart. The indexer embeds up to two excerpts per call, yielding to waiting questions between calls. It publishes all excerpts and their verbatim evidence lines together in one transaction. Background indexing uses the embedding model. Previously indexed excerpts missing evidence lines are backfilled locally. When a semantic query needs more vectors, it queues a batch and immediately reports indexing progress. The web client retries after a short pause and ends its automatic indexing wait after 60 seconds. **Stop** ends the browser wait and preserves the question. Background indexing and model work already in progress may continue. Long notes use overlapping 900-code-point excerpts. |
| 3.4 · Hybrid retrieval | Fast search scores the owner's indexed excerpts using question embeddings, English full-text search and Chinese character overlap. It selects qualifying passages from the note body and individual attachments. Short, related attachment segments can be checked together within the same context budget. If no passage clears the ordinary cutoffs, it reads the nearest notes within 0.04 cosine similarity of the top result. Text candidates from this fallback need an independent positive evidence check before entering the regular reader. Up to five results with strong combined semantic and lexical scores also act as anchors to discover lower-scoring notes. The added passages must still satisfy semantic distance checks. When a single strong anchor uses a different script from other notes, the query also considers that group’s closest matches. Similarity cutoffs for candidate admission allow a 0.01 margin for numerical variation across CPU kernels. All qualifying note IDs go to the reader. The general reader batches up to four, with smaller batches for longer passages. Short statements use the checks below. The **Check every note** option scans all indexed passages for this account, including later chunks of the same note, in database pages of 16. The screen shows progress. Full scans cover the indexed collection present at the start when it stays unchanged. The model can still misjudge relevance in either mode. |
| 3.5 · Answers and sources | The reader checks each selected note against the question. Short lookups can return the full source sentence to preserve units and conditions. For generated numeric answers, the cited text must contain the numbers. The server checks ownership and the current source before returning a quote and link. Distinct attachment positions in one note can supply separate citations. Optional clarification and photo processing messages follow source selection. |
| 3.6 · Verification | Run unit tests with `mvn verify`. The real-model integration check uses a separate disposable PostgreSQL database and the Mailpit profile. It checks English/Chinese answers, ownership, source freshness and missing evidence. Run `python3 scripts/check-paraphrases.py` against the same disposable setup to check conversational rewrites, closely related distractors and time to the first passage. Run `python3 scripts/check-recall-coverage.py` on the disposable instance to exercise both modes with twelve matching restaurants, five distractors and a second account. |

### Checking an answer without knowing the right one

If a fast search finds no evidence, the group reader can check omitted notes automatically. It only attempts this when the notebook fits ten indexed passages, one per note, and at most four omitted short text entries fit the existing reading budget. Two readings in opposite order must agree. Longer collections keep their normal fast path.

Choose **Check for more** on a fast answer to read all indexed passages using the original question and answer language. The web view compares the two sets of note IDs and attachment positions and keeps both answers in the current tab. An extra citation may be irrelevant. Earlier sources may also be missing from a full scan. Open a citation to check it. Stopping a review leaves the earlier answer and any new draft intact. No correction is saved by a review.

On the web, **Helpful** and **Incorrect** record a vote with one click. A vote does not supply a replacement answer. Use **Correct answer** only when you know what should change. Repeating a question or opening a source never silently marks it correct. Citations identify individual passages, but excluding a source in a correction applies to the entire note and all of its attachments.

### Correcting a source

After an answer, open its source and check the original text or photo. **Correct answer** lets you remove a wrong citation, add an omitted note, write your answer and leave an explanation. The corrected answer is labeled separately. When you supply a written answer, linked findings are shown as source quotations to avoid replaying model claims that relied on missing or rejected notes. Use **My feedback** to inspect, update or delete it. Clearing the visible conversation leaves saved feedback intact.

A direct vote records a rating. Only an explicit correction can supply an answer or change citations. The server checks the account, source versions and correction revision. For a new phrasing it compares embeddings against this account's corrections. A clear candidate still needs the local reader to confirm that both questions ask for the same information. A changed role, scope or time can change the answer. **Not a match** records an exception for the current phrasing. The underlying model weights stay fixed.

Unreviewed notes still go through the ordinary reader. Edited or deleted references make the old correction stale. A free-standing correction without linked sources stays valid until the owner changes it. Feedback can contain personal details and remains in PostgreSQL until deleted. User-written answers keep their original language. Matching can miss a paraphrase or apply an incorrect correction.

See [retrieval and evaluation](retrieval.md) for indexing details, model configuration and benchmarks.


## Saved items from other apps

In your profile, open **Connected accounts**. Pair the local helper and choose which source to import. On the board, filter by source, open a saved note and use its original link. Select **Add to my map** in a note to save a place you have confirmed. For scheduling, limitations, storage and disconnection, see [Connected accounts](connectors.md).

## Browse your library and ask nearby

The board opens on **My notes**. Choose **Collections** for connected saves or **All** to combine them. Ask Memora searches your whole notebook. On **My map**, review detected names and confirm the intended location. **Search this area** limits the nearby list and the map question form to pins within the chosen radius. For coverage, street detail and privacy, see [My map](private-map.md).
