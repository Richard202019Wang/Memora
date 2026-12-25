# Phase 33 · Continuous delivery

The [workflow](../.github/workflows/verify.yml) produces a portable container image and a native JAR for the Mac. The personal installation keeps its local Ollama, media tools and GPU support. GitHub never connects to port 8080. No cluster, deployment agent or personal access token on the runner is required.

| Event | Result after successful checks |
| --- | --- |
| Pull request | Build the web client and JAR, test mobile bundles, run a disposable Docker and rollback drill. No registry or release writes. |
| Push to `main` | Publish `ghcr.io/richard202019wang/memora:sha-<full commit>` for Linux ARM64 and AMD64. Inspect the remote index and report the pull digest. |
| Push a matching `vX.Y.Z` or `vX.Y.Z-rc.N` tag | Publish a versioned image, then a [GitHub Release](https://github.com/Richard202019Wang/Memora/releases) with generated notes and the image digest. RC tags produce prereleases. |
| Local operator runs `./start.sh --deploy` with a specific release | Verify the download, rehearse encrypted recovery and attempt a local upgrade. |

## Publish a build

Change the Maven version in a reviewed PR. After merge and a green main build, push a new matching Git tag on a reviewed main commit. An untagged merge leaves the release list untouched. Keep repository write access and tag creation restricted to trusted maintainers. The publication job checks main ancestry and the JAR manifest. Only the image job has package write access. Only the tag release job has contents write access. The runner uses its [GitHub token for GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry). Package visibility is managed separately in GitHub.

[The packager](../scripts/release.py) collects `memora-server.jar`, `Memora.html`, the allowlisted public site ZIP and `SHA256SUMS`. Delivery jobs download the tested files and recheck them. The [image build](../scripts/publish-image.sh) sends just the JAR as build context. The [release job](../scripts/publish-release.sh) checks the remote tag again, uploads to a draft and then publishes it. Review a failed draft and its files before retrying. Do not move a released tag. Re-run the full workflow if the one-day artifact has expired.

The [server image](../docker/server.Dockerfile) needs a PostgreSQL service with pgvector, a JDBC URL and a password supplied at runtime. Bind its HTTP port to loopback. The image excludes credentials, user data, OCR packages, model weights and external services. Use the digest from the run summary to select a build. The public Pages deployment remains separate.

## Upgrade a private Mac

This is a maintenance window. Use a trusted checkout with the matching launcher, Java 21, Python 3.10+, GitHub CLI, Docker Compose and OpenSSL 3. Stay on the same checkout and local Compose project. Stop the foreground server, other writers, workers and database clients first. Leave PostgreSQL running. Allow space for the encrypted snapshot, its temporary dump and verification database, another full database copy and both JARs. Keep the [recovery key](backup.md) protected separately.

The first managed upgrade needs the exact tag currently installed. The example assumes the published RC2 JAR is installed and the installation uses the RC3 launcher. A development build may have a different database schema even if it carries an RC2 version string. RC2 predates the traffic gate and can only be the fallback. Never reuse an existing tag to publish a different binary.

```sh
./start.sh --deploy v1.0.0-rc.3 --from v1.0.0-rc.2
```

For subsequent upgrades supply only the new tag. The command itself is the local approval. Keep the terminal open. A normal `./start.sh` resumes the selected release after enrollment. Source-based startup remains the default for installations that have never enrolled. Use separate data and a separate checkout for development.

1. [The launcher](../scripts/delivery.py) checks the local Docker endpoint, free port, idle database, previous JAR checksum, migration filenames and version order. Checksums detect corruption. They rely on a trusted release publisher.
2. The launcher downloads the new JAR from this repository, checks it against its manifest and SHA-256 digest, encrypts a snapshot of the active database and runs a restore in a separate network-disabled container. It creates a fresh PostgreSQL database from the idle source using [CREATE DATABASE ... TEMPLATE](https://www.postgresql.org/docs/17/sql-createdatabase.html).
3. Flyway runs on the copy. The [traffic gate](../memora-server/src/main/java/com/memora/ops/DeliveryGate.java) checks database identity and returns HTTP 503 during startup. A per-launch probe can inspect the session, HTML and JavaScript. The launcher checks migration history and child process health before atomically replacing `.memora-delivery/current`. This file pairs the active database name with the verified JAR in the same named directory.
4. On an ordinary failure before cutover, the launcher stops only its candidate, restarts the previous JAR on the original database and checks readiness again. A failed preflight or unavailable fallback needs operator attention. After a power loss or interruption, inspect the pointer and restart with `./start.sh`. After cutover, automatic rollback ends to protect new writes. Investigate later incidents with `python3 scripts/health.py` and a fresh [backup](backup.md) before considering a restore.

Keep `.memora-delivery/` private and intact. Backups and health checks follow the pointer. A second checkout or a standalone worker using the old JDBC URL can see a stale database. Older databases, failed candidates, downloaded JARs and backups are retained for operator review. They consume disk and may contain deleted notes. Never remove the active database or its matching JAR.

## Reproduce the checks

After the [standard builds](../CONTRIBUTING.md), use Docker Desktop or a local Linux Docker engine, Java 21, Python 3.10+, OpenSSL 3 and jq.

```sh
work=$(mktemp -d)
python3 scripts/release.py pack "$work/bundle"
sh scripts/test-publish.sh "$work/bundle"
python3 scripts/test-delivery.py "$work/bundle"
```

The publication test replaces GitHub and Docker commands with recording stubs and rejects tampered assets. The delivery drill uses a real local image, synthetic PostgreSQL data in a random Compose project, temporary keys and random loopback ports. It checks an upgrade, injects a health failure after a test migration, checks data preservation and injects a failed restore check. Its release downloads are fixtures. The drill never publishes a package or uses your notebook.
