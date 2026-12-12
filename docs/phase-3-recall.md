# Phase 3 · How Memora finds an answer

Memora uses retrieval-augmented generation (RAG). A search finds passages from your saved notes. A local language model reads the candidates and selects supporting evidence. The application links that evidence back to the original notes.

## Follow one question

In an isolated test, a user asked in Chinese where and when to rehearse on Monday and Wednesday after a schedule change. The following times come from one warm run with a fresh question and synthetic notes.

| Stage | What happened | Time |
| --- | --- | ---: |
| Embed | Qwen3 Embedding 0.6B turned the question into a vector of 1,024 numbers. The notes already had vectors from background indexing. | 41 ms |
| Retrieve | PostgreSQL combined similarity with text matches and returned four candidates for that account. | 44 ms |
| Rerank | The local BGE cross-encoder scored each question and passage together. All four candidates remained available. | 103 ms |
| Read by request | Qwen3 4B Instruct saw the titles and text together and checked which notes answered each part. | 1,242 ms |
| Check evidence | The same model read the group from the perspective of direct support. Both passes selected the same two notes. | 670 ms |
| Full request | The client received both answers and both source links, including request and response overhead. | 2,159 ms |

The Monday note said to meet in the piano room at 7 pm. The Wednesday note said to go to the dance studio at 5:30 pm. Returning Monday alone would count as an incomplete answer even if every word were correct.

When the two selections disagree, a third reading reverses the order. Temporary labels change, so Java counts votes by stable note ID. A source needs two votes. The model can repeat a mistake. If both readings find no evidence, Memora can abstain.

The group path fits up to ten short, single-statement text notes within a 2,400-byte input budget. Larger sets use other reading paths, with no truncation to ten. A fast search can still miss a candidate. **Check every note** scans the indexed collection when coverage matters.

## Why the design changed

1. **Measure each stage.** In an earlier 31.54-second CPU request, embedding took 94 ms and two model reads took 31.25 seconds. Work moved to background indexing, warm local models and GPU inference. Caching an identical question cannot speed up a new phrasing.
2. **Separate retrieval from selection.** In a 24-question replay, retrieval found all 32 required sources. The early 4B reader cited 28. Adding more candidates alone could not fix those four omissions.
3. **Read titles and bodies together.** A title can identify the subject of a short body. Grouping sources lets one reading cover several parts of a request. On the same 12 multi-source questions, complete answers progressed from 5 with the original 3B path to 8 with early 4B and 10 with revised 4B. The first change affected both model and strategy.
4. **Compare alternatives on fixed evidence.** The replay below used the same ranked passages for each reader. The original 4B and 8B runs differed in how often they included unrelated sources. The extra inference check rejected many good citations when it could not establish support.

## The 162-question decision

[Inspect case-level selections and reproduce the score table](evaluation/README.md) with Node 24.

The comparison used 81 English and 81 Chinese synthetic questions. Each reader saw the same candidates. Timings cover selection from those candidates. They exclude indexing, retrieval, reranking and delivery to the browser.

| Reader | Complete | Required sources cited | Multi-source complete | Answered without support | Median | Ollama allocation including embeddings |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3 4B Instruct | 149/162 | 192/200 | 62/72 | 2/45 | 1.075 s | 4.12 GiB |
| Qwen3 8B | 145/162 | 195/200 | 64/72 | 4/45 | 2.161 s | 5.88 GiB |
| 4B plus multilingual NLI | 118/162 | 148/200 | 45/72 | 2/45 | 1.655 s | 4.12 GiB plus a separate 937 MiB worker |

The 8B reader found three more required sources and included eleven more unrelated ones. The natural language inference (NLI) check removed three incorrect citations and 44 required citations. Of those 44, 41 received a neutral verdict and three lacked a usable claim. The default 4B reader kept the best overall completeness and shortest median on this machine.

The unsupported column counts answers on questions with no evidence. It misses other kinds of hallucination. The memory figures exclude the rest of the app and the operating system. These short-note results cannot predict every new notebook, photo or long document.

## Read the Java implementation

1. [NoteIndex](../memora-server/src/main/java/com/memora/assistant/NoteIndex.java) prepares searchable passages and retrieves candidates.
2. [LocalReranker](../memora-server/src/main/java/com/memora/assistant/LocalReranker.java) orders the candidates.
3. [ShortNoteReader](../memora-server/src/main/java/com/memora/assistant/ShortNoteReader.java) defines the three reading prompts in `selectGroup`.
4. [NotebookAssistant](../memora-server/src/main/java/com/memora/assistant/NotebookAssistant.java) handles selection in `selectTogether` and the fallback in `verifySources`.
