# Which reader should run on a 16 GB Mac?

For the later archive and feedback experiments, see [Which sources should the assistant show?](archives.md).

[Architecture](../architecture.md) · [One complete request](../phase-3-recall.md) · [Recorded selections](reader-results.json) · [Scoring code](../../web/showcase/metrics.ts)

**Decision.** Keep Qwen3 4B Instruct for the default short-note reader. Qwen3 8B recovered three additional required citations at the cost of eleven more unrelated citations and about twice the median reading time. A separate entailment check discarded 44 required citations. A missing source can change the answer to a question with two parts.

## What was measured

A replay on an Apple M1 Pro with 16 GB of unified memory gave each reader the same ranked candidates for each question. All required sources were among the candidates. Each set contained one to eight short synthetic notes. The comparison tests evidence selection after retrieval. It cannot establish end-to-end answer accuracy, retrieval recall across a full notebook or a general hallucination rate.

| Reader | Exact sets | Required citations | Extras | Exact multi-source | Unsupported selections | Median | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3 4B Instruct | 149/162 | 192/200 (96.0%) | 6 | 62/72 | 2/45 | 1.075 s | 1.824 s |
| Qwen3 8B | 145/162 | 195/200 (97.5%) | 17 | 64/72 | 4/45 | 2.161 s | 3.802 s |
| 4B + multilingual NLI | 118/162 | 148/200 (74.0%) | 3 | 45/72 | 2/45 | 1.655 s | 3.204 s |

The 162 questions comprise 81 English and 81 Simplified Chinese examples. Forty-five require a single source, 72 require several and 45 have insufficient evidence. The set combines 54 historical reviews, 48 stress tests, 24 confirmation questions and 36 questions held out during the earlier reader revision. Prior work had already exercised most examples. These figures describe this sample, with no guarantee on unseen data.

| Observed allocation | Exact English | Exact Chinese | Resource scope |
| --- | ---: | ---: | --- |
| 4B | 77/81 | 72/81 | 4.12 GiB allocated by Ollama including the embedding model |
| 8B | 73/81 | 72/81 | 5.88 GiB on the same basis |
| 4B + NLI | 55/81 | 63/81 | 4.12 GiB plus a separate CPU worker of approximately 937 MiB |

The resource observations exclude the browser, database, Java application, operating system and other host activity. They cannot predict peak Mac memory use. The recorded table below the product tour recalculates results by language. Memory comes from the original run and is separate from the per-question records.

## How to audit the result

Run these commands from the repository root with Node 24. They use local files only and require no model download or running server.

```sh
node --experimental-strip-types scripts/reader-report.mjs
node --experimental-strip-types --test web/test/reader-report.test.ts
```

The [records](reader-results.json) contain a one-based case number, language, number of ranked candidates, required source positions and each reader's selected positions and elapsed milliseconds. Positions start at one and are local to that case. A position has no meaning across questions. The export omits prompts, note text, account identifiers and application IDs. The commands reproduce the scores from the selections. They do not rerun model inference. To run a fresh application test with separate fixtures, see [evaluating recall](../retrieval.md#evaluating-recall).

- **Exact sets** count questions with every required citation and no extras. Returning an empty set on an unsupported question is correct.
- **Required citations** count matches across all questions divided by all 200 required citations. **Extras** count selected citations outside each reference set. A question can have both a match and an extra.
- **Exact multi-source** uses the exact-set rule on the 72 questions requiring at least two sources.
- **Unsupported selections** count questions with an empty reference set where the model still selected something. Lower is better. This misses unsupported wording in generated answers.
- **Time** includes the reader passes. The natural language inference (NLI) variant adds claim generation and verification to 4B time. The median averages the two middle observations for an even sample. P95 uses nearest rank. The UI rounds to milliseconds. Capture, OCR, indexing, retrieval, reranking, network delivery and screen rendering are outside this measurement.

The original frozen input had SHA-256 `8f6a3230c359bb179047dcde511685cc27d98670d51c31fe43bd83f081397498`. The public result file is a projection of the run and has its own digest. [Regression checks](../../web/test/reader-report.test.ts) validate its schema, source bounds, uniqueness and aggregate results.

## Read the failures

| Case | Expected | 4B | 8B | 4B + NLI | What happened |
| --- | --- | --- | --- | --- | --- |
| 44 · Train and bus | 1, 2 | 2 | 1, 2 | None | The question asked about both the outbound train and the return bus. 4B omitted the return trip even though both notes reached the reader. |
| 60 · Missing time | None | 1 | None | 1 | A related appointment failed to establish the requested time. 4B still selected it. |
| 79 · Extra source | 1, 4 | 1, 2, 4 | 1, 3, 4 | 1 | Both readers reached full source recall on this question and still failed the exact-set check. |
| 1 · Changed plans | 1, 3 | 1, 3 | 1, 3 | 1, 3 | All three selected the two pieces of the revised plan. |

The NLI experiment asked 4B to phrase one claim per selected passage and used a multilingual verifier to check support. Of the 44 required citations lost, 41 received a neutral verdict and three had no usable claim. A verifier that can only remove candidates cannot restore missing evidence.

The [guest demo](../../web/showcase/README.md#phase-22--guest-notebook) uses a shorter, single-call reader on 13 editable examples. Its [12 development checks](../../scripts/e2e/guest-reader.json) are a separate measurement. Nine selections matched exactly, 12 of 13 required sources were found, and two extras were selected. The demo's static guided answers play no role in either measurement.
