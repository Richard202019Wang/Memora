# Phase 29 · Which sources should the assistant show?

December 13, 2026 · M1 Pro, 16 GB · Local models and disposable accounts

**Decision.** Keep the first answer visible. Offer a separate **Check for more** action, with no requirement to know the correct answer. For short attachments, let the reader compare individual pages and time segments together. A source can be checked against the original even when several sources come from one note.

[Setup and browser checks](../../scripts/e2e/README.md) · [Reader design](../retrieval.md) · [Storage and limits](../attachments.md) · [Score calculator](../../scripts/attachment-report.mjs)

## 1. Does rereading everything help?

Four isolated accounts held six synthetic text notes each. Ten questions were in English and ten in Simplified Chinese. Twelve questions required multiple notes, four required one and four had no supporting note. Every question ran once per condition. A full scan followed the matching first answer in the original run. Combining both sets is a calculation on those two runs.

| Choice | Exact sets | Required sources found | Extra sources | Exact multi-source | Unsupported questions with citations | Median | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original first answer | 14/20 | 22/28 | 0 | 6/12 | 0/4 | 3.97 s | 8.95 s |
| Replace with full scan | 10/20 | 23/28 | 8 | 5/12 | 2/4 | 5.85 s | 8.99 s |
| Always combine both | 12/20 | 27/28 | 8 | 7/12 | 2/4 | 10.35 s | 15.56 s |
| First answer with review available | 14/20 | 22/28 | 0 | 6/12 | 0/4 | 2.73 s | 6.18 s |

A full scan gained five relevant sources, lost four and introduced eight irrelevant ones. Combining the answers recovered five of six omissions at the cost of false positives. For a person who cannot verify the facts from memory, showing unrelated citations as established facts makes the answer harder to trust.

The web app keeps both results and reports changes in cited sources. A user can inspect an original or give a one-click rating. Only an explicit correction supplies a replacement. Opening a citation, repeating a question and asking for review never count as agreement. Ratings do not train the model. A correction currently includes or excludes an entire note, even when the answer cites individual pages.

The system also tries a bounded check after an empty answer. It requires a small notebook, at most four omitted short entries and agreement across two readings in opposite order. The four previously empty questions still had no citations when retested. All four were genuinely unsupported. That check cannot demonstrate recovery of missed answers. The later 20-question replay yielded **identical citation sets** to the original first answers. Six partial answers still missed one relevant note each.

[Recorded text selections](feedback-results.json) use local note ordinals. The reference run used commit `946d664`. The empty-result check used `71eb223`. The full replay used `334b1e4`, before the isolated photo caption repair. The reader ran on local Qwen3 4B Instruct, Qwen3 Embedding 0.6B, pgvector and BGE. BGE timed out on question 19 of the original run. Questions 19 and 20 used retrieval order. Warmup and other work on the host differed. A lower replay median does not establish a consistent speed improvement.

## 2. Can one note supply multiple pieces of evidence?

One separate account had a three-page bilingual PDF and an 8.8-second synthesized recording with three transcript segments in one note. One reader used one passage per file and evaluated files separately. The other assigned temporary labels to nearby passages and mapped selected labels back to original attachment IDs and segment positions. Both used the same indexed evidence and first ten prompts. Six further prompts were held back and tested only on the revised reader, using the same note.

| Reader and test | Exact sets | Required positions found | Extras | Exact pairs | Median | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [One passage per file](media-results-v1.json) | 7/10 | 6/11 | 0 | 0/3 | 1.83 s | 3.80 s |
| [Joint reading](media-results-v2.json) | 10/10 | 11/11 | 0 | 3/3 | 2.62 s | 7.32 s |
| [Six held-back questions](media-holdout.json) | 6/6 | 9/9 | 0 | 4/4 | 3.88 s | 6.13 s |

The extra 0.79 seconds at the median bought complete pairs on these three examples. The three paired questions were also run in full-scan mode. Exact sets went from 0/3 to 3/3, with median time falling from 9.60 to 1.28 seconds. Three observations are too few for a speed guarantee.

The joint path requires at most ten eligible short passages within a 2,400-byte reading budget. Longer or ineligible inputs continue through the other readers. Fast retrieval can still miss a passage. A scan reads indexed passages and can still make selection mistakes. Neither mode can recover words that were never extracted.

PDF positions in these records are page numbers. Audio positions are one-based segment numbers at 0, 3,120 and 6,480 milliseconds. The test verified the selected attachment, position and quoted text against the extracted segments. A separate browser test followed a live answer into page two of another PDF, checked the highlight and downloaded the exact original.

## 3. What broke under load?

| Experiment | Observation and response |
| --- | --- |
| PostgreSQL upgrade from V19 | Preserved two accounts, two text notes and four shared image references. Checked four thumbnails and sixteen byte ranges. Forty cross-resource operations were denied. This was a simulated upgrade. |
| Six workers, 24 notes with three images each | Two accounts each stored three distinct originals. All 72 downloads matched and the other owner received 72 denials. Removing the last reference released the bytes. A run with larger synthetic images took 1.33 s median and 1.87 s P95 per save. Two runs of the smaller browser fixture measured 129/232 ms and 75/125 ms (median/P95). These timings exclude OCR and captioning. |
| Concurrent changes | Six writers submitted one edit revision. One committed and five received 409. A stale browser edit kept the draft and a stale delete kept the newer note. User edit versions are separate from background processing revisions. |
| Concurrent quota check | Two different files of about 675 KiB each competed for 1 MiB. One saved, the other returned 507. Reuse, rollback, replacement and final release passed. The standard quota is 5 GiB per owner. |
| PDF and audio | A 101-page PDF and a 601-second recording exceeded the configured limits. Sixteen simultaneous direct PDF extractions produced one success and fifteen busy responses. Five subsequent runs recovered all 500 page positions. This measures overload protection, not 16 simultaneous successful jobs. WAV, WebM, M4A, Ogg and MP3 samples produced timestamped local transcripts. |
| Public article | Captured nine text blocks from an IANA example page. The save returned in 28 ms and the polling client observed extraction after 1.98 s. Reopening the saved text, a byte range, body search and owner isolation passed. Website response times and extraction quality vary. |
| Image processing | A batch of synthetic textures was still processing after the initial wait. The archive preserved the originals. A later browser test hit a separate failure where the model copied English text into a Chinese field. Five fresh JVMs accepted the same synthetic ticket three times. With ordered schema fields, updated instructions and a local translation fallback, five of five fresh JVMs produced both languages. This tests format stability on one input. Recognition quality and worst-case completion time remain variable. |

A failed extraction leaves the original or URL available. The UI reports incomplete processing and offers retry. Locally recognized image text can remain accessible when captioning fails. A local OCR result or model description may still be wrong.

The final clean build passed 173 Java tests and 22 web tests. The Expo preview passed four tests and type checking. Chrome passed 19 general acceptance groups and separate gallery, revision, feedback, citation, playback and pressure workflows. Automated axe checks found no violations under the tested tags in 30 acceptance states and six gallery states. The full review interaction test used controlled streamed replies. The PDF citation check used a real local reader. The new web editing experience is separate from Expo.

## 4. How to read or reproduce these numbers

Run `node scripts/attachment-report.mjs` from the repository root to recompute source counts and timings from the four JSON files. CI runs this calculation offline. The export omits prompts, content, credentials and application IDs. The command replays scoring only. The [browser and pressure tests](../../scripts/e2e/README.md) generate fresh synthetic data for live checks.

An exact set contains every required source and no extras. An empty set is correct on an unsupported question. Source recall counts required positions found across all questions. The unsupported column measures inappropriate citations on four negative examples. These measures do not score answer wording or all types of hallucination. Timings run from the local HTTP request through the final streamed result after indexing. P95 uses nearest rank. The simulated union adds the two elapsed times per question.

The new editing and playback workflow targets signed-in desktop and mobile browsers. Chrome touch emulation cannot establish physical iPhone behavior. Login-only and JavaScript-only websites can require a link-only save. Scanned PDFs may need separate images for OCR. Originals discarded by older imports must be attached again. Stop older writers and verify an [encrypted backup and trial restore](../backup.md) before applying V20–V22 to a private library.
