# Phase 5 · Local media previews

Start a blank **New note** on the desktop or mobile web app. Choose **Text**, **Link**, **PDF**, or **Voice**. Review the resulting draft and select **Save note** to add it to your collection. An active draft must be saved or discarded before importing another item.

| Input | What reaches the notebook | Limits |
| --- | --- | --- |
| Text | A title and editable text decoded on your device | UTF-8 text or Markdown, 50,000 bytes and 10,000 characters |
| Link | The hostname and normalized URL | One HTTP or HTTPS URL without embedded credentials. The reader can open a standalone URL in a new tab. Memora does not fetch the page. |
| PDF | Selectable text extracted on the Mac | Unencrypted document that permits copying, 10 MiB, 30 pages and 10,000 characters. Scanned pages and complex layouts may lose content. Use a screenshot and image OCR for a scanned page. |
| Voice | A transcript from the local multilingual model | Up to 90 seconds and 10 MiB. Use a recording that your browser can decode or grant microphone access and record in the app. |

The browser previews audio before you choose **Transcribe**. On a phone, microphone access requires a trusted secure origin and device permission. Switching away from the page stops an active recording. Browser support for audio formats varies. Check proper nouns, numbers and the detected language before saving.

The PDF or converted audio travels to the Memora host for a preview. The app keeps the resulting note text and title in PostgreSQL after saving. It does not archive the source document, audio or page contents. Citations open the saved note. Keep the original separately if it matters. Existing image attachments retain the original photo as before.

## One-time setup on the Mac

From the repository root, run `./scripts/media-setup.sh`. Use `./scripts/media-setup.sh --pdf-only` if you only need PDF extraction. The Mac needs command line developer tools with Swift and a C++ compiler. A full build also needs CMake. On Apple Silicon the installer can fetch a local native CMake with Python and pip when the installed executable is missing or Intel-only.

The setup script compiles a small PDFKit helper and the [whisper.cpp command line tool](https://github.com/ggml-org/whisper.cpp/tree/v1.9.6) and downloads the [multilingual Whisper Base weights](https://huggingface.co/ggerganov/whisper.cpp/blob/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin). It verifies both source and model SHA-256 digests. The model is about 148 MB. Build files and compiler caches take additional disk space. The three runtime files are `media-pdf`, `whisper-cli` and `ggml-base.bin` in the ignored `.memora-media` directory. No model download occurs when opening notes or transcribing a clip.

The default tool directory is `../.memora-media` when starting the server from `memora-server`. For another working directory, pass `--memora.media.directory=/absolute/path/to/.memora-media`. Tools are checked on demand. Text, links, photos and the rest of the app continue to work without the optional tools.

## Request path and checks

The signed-in editor reads available tools from `GET /api/v1/media`. A PDF preview uses `POST /api/v1/media/pdf`. Voice uses `POST /api/v1/media/voice`. Both endpoints require a signed-in account, a CSRF token and a multipart field named `file`. The browser decodes voice input into mono, 16 kHz, 16-bit PCM WAV. The server validates the format and duration, processes one import at a time and passes the data directly to a local executable on stdin. Other simultaneous imports receive HTTP 429. Conversion stops after 15 seconds for PDF and 55 seconds for voice. A cancelled browser wait can leave a conversion running until it completes or times out.

The isolated Java tests run with `mvn -Dtest=MediaControllerTests test` from `memora-server`. For end-to-end checks follow the [disposable preview setup](../scripts/e2e/README.md) on port 18150 with the media directory supplied. Run `node scripts/e2e/media.cjs` from the root with the same Playwright environment. The test uses one extra local preview account. It synthesizes a short English WAV with the macOS system voice and prints an English and Chinese PDF in headless Chrome. It validates the saved URL, PDF text and transcript at a 320 px mobile viewport. The test does not need microphone access, personal files or a cloud service.
