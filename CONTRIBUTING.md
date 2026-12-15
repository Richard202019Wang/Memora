# Contributing to Memora

Use English for code, documentation and commit messages. Keep user-facing changes available in English and Simplified Chinese. Link the affected roadmap phase and explain what another developer can verify.

## Run the checks

Use the [quick start prerequisites](README.md#quick-start) and Go 1.24 or later. Run from the repository root. The CI checks use synthetic data and do not require a mail account, real notebook, GPU, signing keys or cloud services.

```sh
./web/build.sh
npm test --prefix web
npm run site --prefix web
node --experimental-strip-types scripts/reader-report.mjs
node --experimental-strip-types scripts/e2e/guest-reader.mjs
./scripts/check-client.sh
./scripts/check-stack.sh
(cd phone && go test ./...)
(cd memora-server && mvn -B -ntp clean verify)
(cd mobile && npm ci --ignore-scripts && npm run typecheck && npm test && EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 npm run bundle)
```

Maven builds the web client and packages `memora-server/target/memora-server.jar`. Use the same version of the launcher, scripts and database migrations. The mobile bundle check exports JavaScript for iOS and Android. It does not install the app on a phone.

## Test a change

For changes under `deploy/`, run `python3 scripts/check-gitops.py` with Helm and PyYAML. The [Phase 32 check](docs/gitops.md) renders manifests locally. Keep both charts disabled in Git.

Use the [isolated browser setup](scripts/e2e/README.md) for PostgreSQL, Ollama, Chrome and Mailpit checks. A regression report should describe the case, expected result and observed behavior. For retrieval changes, compare source IDs as well as answer quality on fresh paraphrases. For diagnostics, test disabled tracing and a missing collector as well as the [local trace viewer](docs/tracing.md).

For [product site changes](web/showcase/README.md), check both the standalone HTML and a fresh loopback preview in English and Simplified Chinese. Use fictional data for screenshots. Keep reader evaluation fixtures out of the application prompts, retrieval logic and guest selection code.

## Before opening a pull request

Start from the current main branch. Keep the change focused, run the relevant checks and describe any device or environment you could not test. Explain migration, backup or rollback needs if persistence changes. Screenshots should use disposable data.

Never attach a real notebook, private pairing page, email code, credential, full log, model file or database dump to a public issue or pull request. Replace sensitive values with a minimal synthetic example.
