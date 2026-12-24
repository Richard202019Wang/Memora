# Media archives and local extraction

The signed-in web editor supports multiple attachments on one note. Select **New note**, attach the files or add a link, then save. The Mac stores each uploaded original before a worker extracts searchable text. A saved note can appear before all its attachments are searchable. The mobile browser uses this same workflow. The public sample notebook has no access to it.

## What the notebook keeps

| Input | Stored content | Limits and source positions |
| --- | --- | --- |
| Text or Markdown | Editable title and text decoded on the device | UTF-8, 50,000 bytes and 10,000 characters for a single text import |
| Image | Original upload, OCR and available photo descriptions | Up to 20 PNG, JPEG or WebP images, 10 MiB and 24 megapixels each. Each attachment has its own ID. |
| PDF | Original file and selectable text by page | 30 MiB per file. Extraction accepts up to 100 pages and 100,000 UTF-16 code units. Page numbering starts at one and preserves blank page positions. |
| Voice | Original recording and locally transcribed segments | 30 MiB per file. Decoded audio may run up to 10 minutes. Each segment has a start time in milliseconds. |
| Link with article capture | URL, title, readable text snapshot and an extractive preview | Public HTTP or HTTPS. Each retained text block has a one-based position in the snapshot. |
| Link alone | URL and the note text | Clear **Fetch public article text from this Mac after saving** to skip the network request. |

A note accepts up to 24 attachments in total and 150 MiB of attached content. The account quota counts distinct originals within one account. Identical uploads can share stored bytes while keeping independent attachment IDs and text positions. See [storage and quota settings](cache.md).

The server handles WebP through a bundled Java ImageIO reader. [Imported galleries](attachments.md) keep original image bytes, support PNG previews and rely on the source title and body for search. The connector skips per-image OCR and captioning.

The signed-in attachment route supports byte ranges for playback and downloads. When a source includes a location, check the corresponding attachment, page, time or paragraph. PDF viewer behavior and media playback depend on browser support. A time marker identifies a transcript segment and may precede the exact spoken word.

## Set up a Mac

Run from the checkout root with Apple command line developer tools. Use Python 3 and pip for the optional decoder download. The full speech setup needs a C++ compiler and CMake. On Apple Silicon the script can install a project-local native CMake if needed.

```sh
./scripts/media-setup.sh
```

For a partial installation use `./scripts/media-setup.sh --pdf-only` to rebuild the PDFKit helper or `./scripts/media-setup.sh --decoder-only` to set up FFmpeg. The decoder alone cannot transcribe speech. A full installation builds [whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/v1.9.6) and verifies its source archive and the [multilingual Whisper Base weights](https://huggingface.co/ggerganov/whisper.cpp/blob/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin) against pinned digests. The weights use about 148 MB of disk space.

Tools stay in the ignored `.memora-media` directory. The setup links a local FFmpeg when one is already on the system path. Otherwise, on macOS it installs just the decoder package under that directory using the [pinned wheel hashes](../scripts/media-requirements.txt). The speech worker uses a fixed input format and a local, seekable cache for decoding. The original stays unchanged. A temporary 16 kHz mono PCM stream goes to Whisper. No model download occurs during transcription.

When launching the JAR from another directory, pass `--memora.media.directory=/absolute/path/to/.memora-media`. The default path is relative to `memora-server/`. Ordinary text notes and link-only saves work without any media tools.

## Upgrade and recovery

Before upgrading, [back up and rehearse a restore](backup.md) and stop older servers and workers. Migration V20 links existing images to attachment records and preserves the note IDs. PostgreSQL V21 invalidates earlier image indexes and V22 links indexed passages to attachment segments. Allow the local worker and indexer to finish before testing search. Text from old PDF or voice previews stays in place. To archive a file that an earlier version discarded, attach its original again. Existing URL notes do not automatically trigger a fetch.

The launcher runs `./scripts/media-setup.sh --upgrade-existing`. This refreshes an existing PDF helper when its source digest changes and checks for a decoder when a Whisper tool and model are already installed. A first upgrade may download a decoder. If an existing installation cannot upgrade automatically, run the relevant setup command above and retry analysis. Custom media directories require updating their own tools.

## Extraction behavior

- **Images.** OCR and bilingual captioning run on the Mac. Caption generation uses a consistent field order. If only one language is complete, the local reader translates it once. Both languages still have to pass the script and title-length checks. OCR text can be searched even if the caption needs a retry.
- **PDF.** The helper reads the embedded text layer. Encrypted documents, disallowed copying and pages without readable text can prevent extraction. Complex layouts can scramble reading order. To search a scan, add an image of the relevant page for OCR. Keep the original PDF for comparison.
- **Voice.** Upload a WAV, WebM, M4A/MP4, MP3 or Ogg recording, or record with microphone permission in a trusted browser context. Leaving the page stops recording. Container signatures are checked before save. Codec support, duration and usable audio are checked during decoding. The worker rejects silence and excessive duration. Verify names, dates, numbers and transcribed language against the recording.
- **Web.** Article capture starts after an explicit link import with the capture option enabled. The target site receives a request from the Mac and sees the requested path, query and network address. Use only ordinary public article URLs. Avoid private or token-bearing links. The worker uses the host's `/usr/bin/curl` without browser cookies, proxy configuration, user credentials or automatic redirects. Only standard HTTP and HTTPS ports and public DNS hostnames are accepted. URL length is bounded to 2,048 ASCII characters after encoding. The worker checks every resolved address and pins a validated address on each hop, including up to three redirects. It rejects HTTPS downgrades. The [reader](../memora-server/src/main/java/com/memora/media/ArticleReader.java) accepts bounded HTML, XHTML or plain text, up to 2 MiB, 5,000 retained blocks and 100,000 characters. It strips common navigation and scripts and keeps the lead text as a preview. It never executes page scripts or loads linked resources. Captured blocks can include headings and lists. A login page, paywall, dynamic site or layout change can result in missing or irrelevant content. The snapshot is static. Open the original URL to check for updates.

Each server process limits PDF and speech work to one extraction at a time, with a separate slot for article capture. PDF extraction and audio decoding each have a 30-second process deadline. Whisper has up to 240 seconds. Each web hop has a three-second DNS wait, four-second connect timeout and nine-second transfer budget. Cancellation or deleting an attachment may leave a local subprocess running until completion or timeout. The worker checks the active attachment lease before writing results.

Temporary worker failures retry with backoff, up to three attempts. Invalid input and quota failures can stop earlier. An extraction failure leaves the saved original or URL available. Check the tool setup, file format or URL, then retry the failed attachment. If the file exceeds a limit, attach a smaller copy instead. The source file itself and backups can contain metadata even if it never appears in the transcript.

## Preview compatibility

The earlier Phase 5 text preview API is still available for clients that need an editable excerpt. `GET /api/v1/media` reports the PDF and speech tools. The signed-in `POST /api/v1/media/pdf` and `POST /api/v1/media/voice` endpoints require a CSRF token and a multipart field named `file`. They return text and ordered segments without persisting the upload. Preview limits remain 10 MiB and 30 pages for PDF, 90 seconds of canonical 16 kHz mono 16-bit PCM WAV for voice, and 10,000 characters for the joined result. The attachment workflow above is required to retain the original file.

## Verification

From `memora-server/` run the deterministic tests without microphone access, public downloads or a real notebook.

```sh
mvn -Dtest=MediaControllerTests,MediaExtractorTests,ArticleReaderTests test
```

These tests cover account and CSRF checks, missing tools, byte signatures, blank pages, segment offsets, URL and redirect validation, pinned resolution, HTML cleanup, resource limits and busy-worker recovery. Use an [isolated test application](../scripts/e2e/README.md) for browser checks.

A separate local extractor check on December 13, 2026 used synthetic documents and speech on an M1 Pro Mac. These are individual observations at the extractor boundary, excluding note persistence, indexing and browser delivery.

| Check | Observation |
| --- | --- |
| Three-page bilingual PDF with an empty middle page | Text was associated with pages 1 and 3. |
| The same short synthetic speech in WAV, M4A, WebM, MP3 and Ogg | All five produced two segments. The second started between 5.56 and 5.60 seconds. Each extraction took about 2.3–3.6 seconds. |
| 101-page PDF and 601-second M4A | Each exceeded its corresponding extraction limit and returned a 413 status. |
| 16 simultaneous 100-page PDF requests | One entered the extractor and 15 received a busy 429. Five sequential retries after the burst matched all 500 expected page texts and positions. |
| Public article checks | The [Example Domain](https://example.com/) and [IANA example domains page](https://www.iana.org/help/example-domains) both produced readable snapshots. Contents and timing can change. |
