# Memora 1.0.0-rc.2

[Public tour](https://richard202019wang.github.io/Memora/) · [Guest demo](https://richard202019wang.github.io/Memora/#demo) · [Changelog](../CHANGELOG.md) · [Architecture](architecture.md) · [Evaluation](evaluation/archives.md)

## Choose a build

| Artifact | Use |
| --- | --- |
| Memora.html | Open directly in a browser. Includes the guest notebook, photographs and benchmark examples. |
| Memora-1.0.0-rc.2-site.zip | Extract the public website for a static web server. |
| Source code | For a private installation use the [quick start](../README.md#quick-start). The launcher prepares local dependencies and builds the client. |
| memora-server.jar | Spring Boot service with the compiled React app. Requires a configured PostgreSQL database, environment and local tools. Model weights and credentials are external. |
| SHA256SUMS | Check the downloaded build files with `shasum -a 256 -c SHA256SUMS` in a directory containing all three artifacts. GitHub generates separate source archives. |

## Upgrade a private notebook

Stop all old writers and create an [encrypted backup](backup.md#encrypted-snapshots). Keep a separate protected copy of the recovery key. Verify that a trial restore succeeds and the counts match the intended database. Never upload the key, database dump or private configuration to a repository.

The first start applies [V20–V22](attachments.md). Wait for indexing, then check sign-in, a saved note, a photo and its citation. Prior PDF and audio imports that retained only text require reattaching the files. A rollback requires restoring the pre-upgrade snapshot in a separate database and switching the old server to it.

## Checks on December 14, 2026

| Area | Result |
| --- | --- |
| Application | 173 JVM tests, 22 web tests and a packaged Spring Boot build passed. |
| Signed-in browser | 19 acceptance groups, 30 automated accessibility scans and six additional gallery scans passed. |
| Sources and edits | Live local inference identified page two of a three-page synthetic PDF. The highlighted quote and downloaded bytes matched. Audio playback, edits, conflicts, feedback and gallery ordering also passed. |
| Public site | Standalone file and local static build passed in both languages at 320, 390, 834 and 1440 px. The static run included 48 automated accessibility scans. |
| Online smoke tests | Fresh browser sessions at 390 and 1440 px loaded the GitHub Pages tour, 13 samples, two source cards for one sushi question and a full image. No private API was requested. |

[Run the browser checks](../scripts/e2e/README.md). The four private reader screenshots use controlled example responses. Model scores describe separate [recorded tests](evaluation/README.md). The guest notebook runs guided examples and browser text search. It does not connect to Ollama. Private phone access still requires a reachable Mac on a trusted network. Chrome emulation leaves physical iPhone and assistive-technology testing open.
