# Local retrieval and evaluation

See [Ask my notes](using-memora.md#phase-3--ask-my-notes) for the search pipeline and corrections. Run the commands below from the repository root. The measurements include historical candidates and earlier releases.

## Default group reader

Run `./start.sh` to use Qwen3 4B Instruct for answers and caption translation. The startup script downloads missing models. To use the earlier Qwen2.5 3B reader for one launch, run `MEMORA_GROUP_READER=false ./start.sh` with no explicit chat model override. Both configurations use the same embedding model and stored notes. Changing the reader does not require reindexing.

See [How Phase 3 recall works](phase-3-recall.md) for a worked example, the optimization history and the 162-question reader comparison.

The group reader reviews one to ten short, single-statement text notes together when the question, titles, excerpts and labels fit a 2,400-byte budget. Each reading includes the title and text. One pass considers each part of the request and the other checks direct evidence. Both return temporary letters. Matching sets end the selection, including an empty set when both readings find no evidence.

If the readings disagree, the same model reads the whole group once more in reverse order with new labels. The server maps each response to note IDs and keeps each note supported by at least two readings. A single entry can answer just one part of a question. Malformed responses send all candidates through the fallback checks. The server verifies ownership and freshness before returning the original text or a supported translation.

The budget changes how the assistant checks the evidence. It never cuts a list to fit. Oversized groups, photos and longer notes use the other reading paths. Small groups of eligible PDF, audio and article passages can also be read together in fast and full-scan modes. Distinct positions keep separate citations, even inside one note. See [archive tests and limits](evaluation/archives.md). Both readings can still make the same mistake. A note may mention a topic without giving the requested detail. Check the citations for important facts.

The application uses one chat model at a time. A separate experiment kept both readers and the vector model resident and chose the reader by candidate count. On the test Mac that required about 6.13 GiB of model allocations. A four-note question could still need three different sources. The dual-reader experiment stayed outside the application.

## Optional local reranker

Run `./scripts/setup-reranker.sh` from the repository root, then start Memora with `./start.sh`. Setup uses Python 3 (tested with 3.13), a private virtual environment and a checksum-verified download of the quantized BGE reranker and tokenizer (about 296 MB plus dependencies). After installation, scoring runs on the CPU via ONNX Runtime. Notes and questions stay on the machine. The worker reads from a private pipe and opens no network port.

On a fresh question, the cross-encoder scores the question against each retrieved title and excerpt. It returns a sorted list with every candidate. The 512-token limit applies only to scoring. Scores influence reading order and the choice of comparison partners. No score or rank can approve or reject a source. Reranking cannot recover a note missing from the initial retrieval.

For short, single-statement text notes, the fallback reader runs the same checks for every topic and language.

1. Read every candidate in pairs with titles. For 3 to 10 short entries that fit a 2,400-byte budget including the question, read the bodies together as well. Match each extracted value against the original text. A correctly copied value still needs to answer the question.
2. If the model joins several quotes or changes their wording, keep literal matches and look for words, numbers or Chinese character sequences specific to each source. Exclude terms from the question. For two or more possible sources, ask for a separate draft with local entry letters. To accept the group, its cited sources must match the initial evidence, each must support a distinct part of the draft and no conflicting local vote may remain unresolved.
3. For disputed lists with at least three literal sources and partial agreement, ask who acted, what they did and whom or what the action affected. The proposed targets must map back to specific notes with literal values. When this reading would exclude an earlier selection, check that it still chooses the same source IDs in reverse order. Ambiguous cases continue through regrouping or individual comparisons.
4. When pairs find nothing but the group identifies several sources, read the notes in reverse order to check for position bias. If the two valid lists disagree, put the question first and extract a value for each requested item. This can confirm an entire list with two or more sources only when every source already has literal evidence in that reading. A reworded fragment can help confirm a source but cannot introduce a new one. Unresolved cases continue to individual comparisons.
5. If a single group match conflicts with the pair selections, ask for an isolated quote. A failed check can reopen other candidates. A replacement must have its own evidence in a separate draft and win a direct comparison against the rejected source.
6. For smaller, larger or unresolved sets, compare remaining candidates to a shared reference and reuse isolated votes within the request. When no source qualifies, an earlier positive vote needs a verbatim quote. Return insufficient evidence if none qualify.

The size limits choose how to read the candidates. They do not cap the number of results. Drafts that cite entries use temporary local letters. Only the original note text or a supported translation reaches the user. The server rechecks ownership and freshness and deduplicates by note ID before publishing.

These prompts use the same local model and can repeat an error. A quotation can describe the wrong event, and fast search can miss relevant notes. Image and longer passages keep their regular readers. **Check every note** bypasses reranking and uses the full-scan reader.

If the worker is absent, fails or times out, the short-note checks still run in the original retrieval order. Set `memora.reranker.enabled=false` to disable the worker or `memora.search.verify-short=false` to disable the short-note checks. Relative defaults assume the server starts in `memora-server/`. Other launch directories can set `memora.reranker.directory` and `memora.reranker.script` to absolute paths.

## Evaluating recall

Use a disposable instance with the Mailpit profile. Set `MEMORA_TEST_URL` to that instance and run `python3 scripts/evaluate-reading.py` to replay 24 bilingual confirmation questions. Add `--stress` for the separate 48-question set. The evaluator creates new accounts and synthetic notes, waits for indexing, and checks the final streamed answers and their sources. Keep these fixtures out of application code.

### Phase 3 multi-source reading trial

Run `python3 scripts/evaluate-reading.py --semantic` on the disposable server for the 36 additional questions. These were set aside before testing the revised reader. The other three sets were already known. The new questions use synthetic notebooks with similar entries, complementary facts and missing details in English and Simplified Chinese.

Both runs used the same local Qwen3 4B Instruct model. The trial showed titles and bodies together on every pass. One reading looked for the parts of the request, another checked the supporting facts. If the selections differed, the model read all entries in reverse order and the server kept each source selected twice by ID. The experiment used no topic lists or question templates. The revised reader is now the default.

| Set | 4B version | Complete | Multi-source | Source recall | Source precision | Unsupported questions answered | Median | P95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| New holdout | Previous | 31/36 | 14/18 | 41/47 | 41/43 | 1/9 | 1.45s | 5.90s |
| New holdout | Trial | 32/36 | 16/18 | 45/47 | 45/47 | 1/9 | 1.42s | 2.15s |
| Historical review | Previous | 48/54 | 13/18 | 48/54 | 48/49 | 0/18 | 1.00s | 1.99s |
| Historical review | Trial | 48/54 | 13/18 | 51/54 | 51/54 | 1/18 | 1.31s | 2.23s |
| Prior confirmation | Previous | 20/24 | 8/12 | 28/32 | 28/29 | 0/6 | 1.30s | 3.21s |
| Prior confirmation | Trial | 22/24 | 10/12 | 30/32 | 30/30 | 0/6 | 1.35s | 2.63s |
| Prior stress test | Previous | 41/48 | 19/24 | 59/67 | 59/62 | 1/12 | 1.33s | 2.11s |
| Prior stress test | Trial | 47/48 | 23/24 | 66/67 | 66/67 | 0/12 | 1.46s | 2.25s |

Each question ran once per reader with warm models and an uncached question vector. Times include the last streamed result. The three older sets reuse previous measurements. System load and memory pressure can vary. Small samples and exact fact checks limit what these results say about other notebooks, images, long notes and unsupported claims.

A separate retrieval replay covered all 32 required citations on the 24 prior confirmation questions. Six belonged to single-source questions. Of the remaining 26, the previous reader returned 22. It missed four citations across three questions and added an unrelated note to a fourth. This left 8 of 12 multi-source answers complete. The trial returned 24 of the 26 with no extra citations on this set. Both readings can still agree on the wrong entry.

### Historical single-reader comparison

The last 24 questions were held back until the four strategies were fixed. The 48 stress questions had already exposed omissions when the subject appeared only in a title. The 54 review questions were also known. Comparisons below use the original 3B path and the previous optional 4B path. Both the model and the reading method change.

| Set | Reader | Complete | Multi-source | Source recall | Source precision | False answers on unsupported questions | Median | P95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Confirmation | 3B | 17/24 | 5/12 | 22/32 | 22/26 | 0/6 | 1.45s | 4.63s |
| Confirmation | 4B | 20/24 | 8/12 | 28/32 | 28/29 | 0/6 | 1.30s | 3.21s |
| Stress test | 3B | 27/48 | 4/24 | 40/67 | 40/47 | 1/12 | 2.03s | 6.28s |
| Stress test | 4B | 41/48 | 19/24 | 59/67 | 59/62 | 1/12 | 1.33s | 2.11s |
| Review | 3B | 51/54 | 17/18 | 53/54 | 53/55 | 1/18 | 1.63s | 3.38s |
| Review | 4B | 48/54 | 13/18 | 48/54 | 48/49 | 0/18 | 1.00s | 1.99s |

Each question was asked once per strategy with warm local models and an uncached question vector. Times include the full streamed answer. The original 3B review measurements came from a previous session. Ollama reported about 3.17 GiB for 3B with embeddings and 4.12 GiB for 4B with embeddings. These samples exclude other applications and may miss temporary peaks.

On the confirmation set, 4B fixed four previously incomplete answers and missed one the original reader got right. The retrieval replay found all 32 required sources. The updated reader cited 28 of them and added one unrelated source. Both readers abstained on all six unsupported questions. That check cannot detect every hallucination. The slowest 4B request took 7.22 seconds after a disagreement triggered the full evidence checks. Its answer included both required sources.

### Earlier group reader

Run `python3 scripts/evaluate-group.py` against a disposable Mailpit instance to replay the 36 bilingual group-reader questions. The following historical results used the earlier group reader with body-only prompts on 3 to 10 candidates. The test used identical synthetic notes for both readers, warm local models and uncached question vectors. It timed the full streaming response. The new questions stayed separate from model selection.

| Metric on the 36 new questions | Original 3B | Earlier 4B |
| --- | ---: | ---: |
| Complete answers | 29/36 | 33/36 |
| Complete multi-source answers | 13/18 | 17/18 |
| Required sources returned | 47/51 | 50/51 |
| Relevant citations | 47/51 | 50/53 |
| Unsupported questions answered in error | 2/9 | 2/9 |
| Median / P95 | 2.27 s / 5.55 s | 1.27 s / 2.08 s |
| Short-note model calls | 234 | 88 |

That earlier group reader stayed experimental. On 193 earlier questions, complete answers fell from 184 to 177 and required sources returned fell from 205/209 to 198/209. P95 fell from 4.05 s to 1.98 s. These baseline measurements came from the previous session. Of the new questions, 28 had six or more candidates. The 4B configuration did better for that subgroup in both sets, but gave up accuracy on smaller groups in the earlier tests. The comparison changes both model and reading strategy. It does not isolate the effect of model size.

To measure first-use recall, point `MEMORA_TEST_URL` at the disposable Mailpit instance and run `python3 scripts/evaluate-recall.py`. Use `--holdout` for a separate set of questions and notes. The evaluator creates fresh accounts, waits for indexing, and asks each question once. It checks the final streaming response against expected note IDs and accepted fact fragments per note. It counts missing sources, extra sources, and complete answers, including questions with no supporting note. This is a small synthetic benchmark. Matching the expected fragments cannot establish the correctness of every word in a reply.

For the full 49-question regression suite, use `python3 scripts/evaluate-ranking.py` against the same disposable environment. Add `--transfer` to run the separate 12-question set instead. Run `python3 scripts/evaluate-evidence.py` for a further 24 questions covering multiple sources, easily confused statements and missing information. Run `python3 scripts/evaluate-scope.py` for 30 more conversational questions, with ten each for multiple sources, similar single-source cases and missing evidence. Use `python3 scripts/evaluate-scope.py --acceptance` for the separate 24-question acceptance set. Use `python3 scripts/evaluate-meaning.py` for 30 English and Chinese questions, including 15 requiring two or three sources. Add `--validation` to run the independent 24-question set instead. All suites use the same evaluator. Test fixtures stay outside the application.

In a paired local run on the M1 Pro with Qwen2.5 3B, the first 30-question set initially scored 23/30 on both readers. After that set joined the regression suite, the revised reader reached 26/30 with 12/15 complete multi-source answers. On the separate 24-question validation set, both readers scored 22/24, including 11/12 multi-source questions and one false answer on six unsupported questions. A separate retrieval replay found all 33 required sources. Both readers returned 32 of them and included one unrelated note. Median time to a complete response changed from 1.77 s to 1.75 s and P95 rose from 4.48 s to 5.60 s. The slowest two requests each spent about 1.1 s in an extra draft check before falling back to individual comparisons. These warm-model results use fresh question vectors and short synthetic notes. They do not establish an accuracy gain on unseen questions.

## Local runtime and measurements

On Apple Silicon, Memora can run the same model files directly on the Mac. Install the unpacked standalone macOS Ollama 0.40.21 bundle once for this checkout, then use the normal startup command.

```sh
./scripts/setup-native-ollama.sh /absolute/path/to/unpacked-ollama-darwin
./start.sh
```

If Memora's Compose Ollama service already owns port 11434, run `docker compose --profile ai stop ollama` once before switching. `./start-ai.sh` reuses an existing local Ollama server. When the port is free, it starts the installed native runtime on loopback, or the Compose CPU service on systems without that runtime. Both reuse the models in `~/.ollama/models`. The managed native runner detects Metal and uses memory-mapped weights with Apple CPU kernels when Metal is unavailable.

The startup script warms the chat model with fixed prompts and then loads the embedding model in the background, including when reusing an existing Ollama process. After startup, the app separately primes short text evidence on the local runtime. The application queues at most 16 short passages. It waits for one second of inactivity before starting optional evidence preloads. While notes are waiting to be prepared, idle time also refreshes the shared reader instructions at most once every two minutes. A question cancels active preloading. Background passage indexing waits between embedding batches while an answer is being read. The managed native runtime keeps the chat and embedding models loaded for up to two hours after use by default (about 4.12 GiB combined on the test Mac). The Compose default is 20 minutes. Set `MEMORA_MODEL_KEEP_ALIVE` before starting a managed runtime to change its idle duration. An independently started Ollama server uses its own settings. Photo captioning requests five minutes of residency for the vision model.

The managed runtime keeps up to two models loaded, with one inference slot per model. When the vision model is needed it can displace a text model. The chat runner limits its reusable prompt cache to 128 MiB, and the embedding and vision runners disable that cache. This limit applies to reusable prompts. Model weights, the active 4,096-token context and working buffers also use memory. At the application level the question-vector cache and verified-answer cache each retain at most 128 entries across users. Ranked answers with up to eight candidates are eligible for the answer cache. Larger answers and full scans bypass that cache. On Apple Silicon running CPU inference, the embedding runner packs its Q8 weights at load time for the ARM matrix kernels and uses four threads. The measured packed weight buffer was 446 MiB. Existing 1024-dimensional vectors remain usable. The chat runner also packs its weights and evaluates up to 16 prompt tokens per microbatch. The database stores the expanding collection of originals, OCR text and vectors on disk.

An earlier M1 Pro test on the 16 GB Mac took 5.44 s for the first conversational shop lookup after startup. Model input processing took 4.18 s and output generation took 1.14 s. That version sent a maximum of seven candidates per question.

On the same Mac, three fresh test accounts each made a first request through the web streaming endpoint after background indexing. They shared the live local Ollama service and used a disposable database. The models were already loaded. The original Chinese shop question took 4.14 s, including 2.17 s for the question embedding, 0.03 s for SQL ranking, and 1.00 s of model input evaluation across two notes. An English paraphrase with different venue names took 1.03 s, and a plural Chinese paraphrase took 3.09 s. Each complete response included both names and their original source IDs. These timings start when the question is submitted. Index preparation after the saves took 2.88–5.23 s in the background. Full scans and individual evidence checks can take longer.

In an earlier single-runtime test on the same Mac, 32 previously unasked questions about edited, multi-sentence notes all returned the right fact and note ID. Complete answers had a median of 4.25 s and ranged from 1.77 to 9.48 s. The combined sampled resident size of the application and Ollama processes peaked at 2.59 GiB during those questions and 2.56 GiB during a photo save, local caption and lookup. macOS, the Docker VM and other applications also use memory. The OS recorded swap activity during the photo test. Three simultaneous requests produced one answer and two busy responses.

On the M1 Pro CPU, 24 distinct short questions sent directly to local Ollama after preload took a median of 113 ms for the original embedding request and 48 ms with packed weights. The 90th percentile fell from 224 ms to 77 ms. Half of each run issued a concurrent short chat request to simulate evidence preparation. These times cover question embeddings only. The earlier 2.17 s sample recorded the entire application call and has no separate model or queue timings. In a later run under heavier system load the same 24 questions took a median of 208 ms and a 90th percentile of 309 ms. During a fresh-account test, one complete answer took 31.54 s, including 94 ms for the question vector and 31.25 s across two chat reads. Local latency depends on available CPU and memory.

In a paired six-question run on the same M1 Pro, each question was the first request from its test account after indexing. The median summed reader time changed from 2.20 s to 1.80 s, and median time to the complete response from 2.30 s to 1.91 s. Both versions returned the expected source IDs. The passport lookup returned the desk, side and drawer number. The passport reply took 5.09 s on the final run. One birthday lookup also took longer, and a separate venue paraphrase took 12.70 s during a busy run.

The recorded 5.09 s document lookup spent 394 ms embedding the question and 7 ms ranking notes. Reading two candidates took 3.06 s, followed by 0.57 s and 1.03 s of omission checks. The earlier 12.70 s venue lookup spent 12.41 s in one reader call, including 6.29 s of prompt evaluation and 6.05 s generating 18 tokens. The model load took 4 ms. Both traces were CPU runs.

On the same test Mac, starting native Ollama from Terminal made Metal available to both the chat and embedding models. Check `/api/ps` on the local Ollama server for their `size_vram` values. Twelve fresh-account questions on mixed topics had a median complete response of 2.08 s on the previous CPU service and 0.60 s on the updated Metal service. The slowest responses were 10.26 s and 3.09 s respectively. The updated run passed all twelve source and fact checks. Indexing completed before the timers started. The comparison includes both the runtime change and the reader changes.

Use `python3 scripts/benchmark-ai.py --query-vectors` to repeat the embedding workload. Use `python3 scripts/benchmark-recall.py --first-questions` on the disposable instance to measure seven fresh accounts, including ambiguous venue names, document storage, a spare key and two birthdays. The script checks source IDs, expected facts and verbatim quotes. Use `--mixed-topics` for new-account questions about garment care, pottery supplies, a warranty, ticket pickup, venue names, aquarium capacity, plant care and a missing purchase price. To measure complete answers through the same streaming endpoint as the web client, run `python3 scripts/benchmark-recall.py` on the disposable instance described below. It creates a fresh account, waits for indexing, and asks five different questions once, including an ambiguous request and a missing fact. To measure model loading as well, point the test app at a dedicated local Ollama server and pass its port with `--cold-port`. Use `--preload-port` to clear model state and perform startup preload before the first question. Enable `--logging.level.com.memora.assistant=DEBUG` on the test app to see uncached query queue time, model request time, vector encoding, SQL ranking and reader timings. The timing logs omit note contents.

To repeat the integration check, run a separate app instance on port 18080 with `SPRING_PROFILES_ACTIVE=mailpit` and `MEMORA_DB_URL` pointing to an empty test database. Start the local Mailpit container and run `python3 scripts/check-assistant.py`. The script creates synthetic accounts and notes and checks that the server reports preview delivery before registering.
