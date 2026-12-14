# Mobile release checklist · Phases 5–9

This checklist records the earlier release. For current private web imports, see [media archives](media.md) and [archive verification](evaluation/archives.md).

See the [Phase 12 native preview](../mobile/README.md) for the separate React Native client.

This release serves the same account on a Mac and a paired phone. The Mac hosts the database, search, image processing and voice transcription. The phone runs the responsive web app and can add it to the home screen. A native store app, remote hosting and offline synchronization are outside this release.

## Before upgrading

1. Start Docker Desktop. Check the [local prerequisites](../README.md#quick-start), disk space, the local model inventory and the current application with `python3 scripts/health.py`.
2. Take an [encrypted backup and test recovery](backup.md) in isolation. Protect the recovery key separately. Pause writes and take a final snapshot before upgrading. Do not commit the snapshot, keys, private configuration or the phone setup page.
3. Configure [media tools](media.md), the [optional Redis cache and image limit](cache.md) and [Prometheus](monitoring.md) on the Mac. Keep their ports private. Use **Start Memora.command**. Flyway V17 moves photo bytes to shared originals per account and V18 adds the import queue. Compare account, note, photo and correction counts and verify the original image digests after migration.
4. Check desktop health and the collector target. Follow the [phone setup](phone.md) on a trusted private network. The phone needs a Memora password. A Google-first user can set one in the Mac profile. Stop the bridge when leaving that network.

For rollback, stop new writes and preserve the current database first. Restore the matching pre-upgrade snapshot to a separate database, verify it and point the previous build at that database. A rollback to this snapshot omits later changes. Never start the previous binary on a migrated database or overwrite a newer copy during a recovery drill.

## Local checks on December 12, 2026

The test machine was an Apple M1 Pro with 16 GB of unified memory. Functional, load and model tests used synthetic accounts. The database recovery drill used a separate network-isolated restore. No personal notebook was submitted as a test question.

| Check | Result |
| --- | --- |
| Java and [browser acceptance](../scripts/e2e/README.md) | 140 Java tests and 19 browser and API groups passed. The configured automated accessibility scan reported zero violations across 30 states. |
| [Paired HTTPS](phone.md) | The client validated the test CA and host. A 390 px Chrome session pinned the test key, rejected a wrong code, signed in, saved and reopened a bilingual note, verified secure cookies and signed out. Offline draft download and reconnect passed. |
| [Imports](media.md) | A 320 px browser saved a URL, selectable English and Chinese PDF text and an editable transcript of synthetic audio. A PDF or recording contributes text only. Original photo attachments remain available. |
| [Durable batches](batches.md) | The first process committed one note before restart. Two workers committed 12 and 11 more. Both synthetic accounts had the expected notes and the queue drained. |
| [Kubernetes lab](cluster.md) | Scaling from one pod to two consumed 640 of 640 text items across 32 synthetic owners without duplicates. Both pods contributed. The temporary lab uses a separate database and excludes AI indexing. |
| [Five minutes of mixed use](soak.md) | Three accounts completed 750 collection checks. All 20 assistant requests cited the exact expected source IDs. No assistant request failed. |

| HTTP request | Median | P95 | Maximum |
| --- | ---: | ---: | ---: |
| Collection | 9.0 ms | 20.2 ms | 83.5 ms |
| Assistant | 938.7 ms | 1,623.3 ms | 2,402.1 ms |

The mixed run used local loopback after indexing with warm models. Seven prompts were reused across notebooks with similar titles and distinct facts. Only one assistant request ran at a time. These measurements exclude Wi-Fi and cold starts. Exact source IDs do not measure factual answer quality. The sample is too small to establish capacity or long-term stability.

## Device checks still required

- Use the phone to verify the certificate fingerprint, grant trust and pair. Check that a second, unpaired browser cannot read the collection.
- Sign in, add the site to the home screen, switch languages and save a test photo. Reopen it on the Mac. Confirm that the phone can open a citation to the same original.
- Grant microphone permission if needed. Record a short sentence, check the transcript and try the device's screen reader and larger text settings.
- The mobile browser automation used a desktop machine. Physical Wi-Fi reachability, device prompts, real Google consent and Gmail delivery require separate checks.
