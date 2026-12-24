# Phase 21 · Product website

[Public tour](https://richard202019wang.github.io/Memora/) · [Open the guest notebook](https://richard202019wang.github.io/Memora/#demo)

Only the generated static files from `web/target/site` are published on the `gh-pages` branch. Rebuild and publish that branch after changing the tour. No application data, server binary or runtime configuration belongs there.

From `web/` run `npm ci --ignore-scripts` and `npm run site` with Node 24. Open `target/Memora.html` for a single-file copy, or serve just `target/site` on an independent origin. All assets are relative, including the font licenses and [photo credits](credits.txt). No remote script, font, analytics provider or private API is needed. Source links open GitHub.

The public build offers a quick start. The local preview at 127.0.0.1 can open the existing private notebook on port 8080. There is no automatic connection between the two sites. Keep the notebook, development tools and diagnostics private.

Test on a wide display and with a narrow viewport. Use the language switch, open both Tokyo citations and the photograph, close them with Escape, switch walkthrough steps and follow the engineering links. Verify the site works without Spring Boot.

## Phase 22 · Guest notebook

Open **Try the demo** or use the fragment `#demo`. The board starts with 13 fictional notes, including photographs, a checklist, voice transcripts and PDF excerpts. Try both languages, open the original from each source, filter, add a note, edit it and ask again. Only use fictional details. This demo has no uploads, account, private data or background indexing. The browser discards edits and answers on reset, reload or exit.

| Mode | How to launch from web/ | What a question does |
| --- | --- | --- |
| Standalone | Open the built HTML or run `npm run preview` | Three clearly marked illustrative answers work on the unchanged sample set. Other questions search the current text in the browser. Editing or removing a note disables the illustrative answers until reset. |
| Local reader | Run `npm run preview -- --ai` with Qwen3 4B Instruct installed in local Ollama | Open http://127.0.0.1:4173/#demo. All questions, including suggestions, go to the local reader. The browser sends the question, IDs and current demo text to this preview only. |

The preview binds to loopback and forwards just the question and numbered text to the local Ollama chat endpoint. The reader selects sources once and the page quotes them directly. An earlier generative version confused a note heading with a restaurant name. This version avoids inventing new wording. A wrong selection or omission is still possible. Image search uses the sample text. The private Spring Boot application has a separate indexing, ranking and feedback pipeline.

The live preview allows 10 completed requests per anonymous browser cookie per UTC day, 60 total across cookies, and one active request. Limits are process-local. A server restart clears counters. Resetting notes does not reset the quota. A collection above the 3,300-byte prompt budget, a busy model, an expired budget or an offline runtime triggers a visible fallback. Static assets alone never enable live AI. Keep the preview on loopback. A public live service would need independent deployment controls, durable abuse limits and a privacy review.

## Phase 23 · Engineering and evaluation

Use `#engineering` to explore the frontend, Java backend, local AI and infrastructure. Each panel links to the implementation and a worked example or guide. The [architecture diagrams](../../docs/architecture.md) cover the running application, storage and retrieval. Open `#benchmarks` to switch between the full replay and each language. The four case studies always refer to the full set. [Recompute the results](../../docs/evaluation/README.md#how-to-audit-the-result) from the recorded source numbers.

The standalone `target/Memora.html` includes the static demo, evaluation data, assets and credits. It works from a file without a running server. Only external links such as GitHub require connectivity. The folder build also supports the local reader. Neither artifact bundles private notes, credentials or model weights.

## Phase 46 · Public policies

The homepage links to [Privacy Policy](https://richard202019wang.github.io/Memora/privacy.html) and [Terms of Service](https://richard202019wang.github.io/Memora/terms.html). The build renders English and Simplified Chinese HTML from `policies.mjs`. Each document works without scripts. The portable tour links to the published copies. Keep both languages and the revision date in sync with actual data practices. Include only public contact links.

Run `node scripts/e2e/policies.cjs` from the repository root after building. Add `QA_AXE=1` to include accessibility checks. The preview allowlist and publication directory must contain both languages. Check the live URLs and footer after the Pages build completes. Publishing the tour does not change OAuth settings or launch the private server.

## Verification

From the repository root, run `npm test --prefix web`. With Chrome and the [browser test tools](../../scripts/e2e/README.md) installed, run `node scripts/e2e/showcase.cjs` for file access and `QA_AXE=1 node scripts/e2e/showcase.cjs` for accessibility over a temporary local server. Neither needs the private app.

Use `node --experimental-strip-types scripts/e2e/guest-reader.mjs` to recompute the [recorded demo results](../../scripts/e2e/guest-reader.json). Append `--live` to run the questions against local Ollama. This test calls the reader directly without the browser quota. The 12 development questions cover six per language. Nine selected exactly the expected notes, with 12 of 13 required sources, two extras and a 1.413 s median reader call. The two extra sources concerned similar places. The model missed the photo described as a snowy mountain. These exploratory checks are separate from the private app’s 162-question replay.
