# Memora 1.0.0-rc.3

[Release files](https://github.com/Richard202019Wang/Memora/releases/tag/v1.0.0-rc.3) · [Changes since RC2](../CHANGELOG.md) · [Try the guest notebook](https://richard202019wang.github.io/Memora/#demo)

## Choose a build

- Open `Memora.html` locally for the standalone guest tour. The examples are fictional.
- Extract `Memora-1.0.0-rc.3-site.zip` to host the static site, including the English and Simplified Chinese policies.
- For a private notebook, follow the [source setup](../README.md#quick-start) or the [delivery guide](delivery.md). The JAR includes the React client. PostgreSQL, local model weights, credentials and native media tools are external dependencies.
- Download all three files and `SHA256SUMS` together and run `shasum -a 256 -c SHA256SUMS`. The release also identifies the Linux ARM64 and AMD64 server image by digest.

## Upgrade a private notebook

1. Check the actual database version. Published RC2 uses V22. Some later source builds already use V31. Stop old writers and verify a [private encrypted snapshot](backup.md#encrypted-snapshots) before upgrading. Keep recovery keys and YouTube grant keys private and separate from the database.
2. Choose one launch method. A source checkout can run the [macOS login item](mac-login.md). Disable that item before switching to managed delivery. A tag or a checkout update alone does not replace the installed JAR.
3. The first RC3 start applies outstanding migrations through V31. Review existing notes and attachments, a search with citations, and your connected accounts. Local analysis of older notes may take time. A restart reload and a scheduled YouTube check have separate labels.
4. Managed delivery tests a database copy before cutover. If a manual migration needs to be reversed, restore the verified snapshot into a separate database and run the matching old build there. Do not point RC2 at an upgraded database.

## Release checks on December 25, 2026

Tests used a disposable database, a local mail sink and synthetic content. The upgrade check started the published RC2 JAR, registered a user, saved a bilingual note, stopped RC2 and opened the same database with RC3. V22 advanced to V31 and the account, note ID and text survived.

| Coverage | Observed result |
| --- | --- |
| Java service | 214 tests passed in the standard run. The six opt-in cases passed separately, covering PostgreSQL, a synthetic saved-post replay and the local place model. The four PostgreSQL cases also passed with PostGIS available. |
| Clients and connectors | 33 web tests, 25 connector tests including Chrome, four Expo tests and the Go gateway suite passed. Both iOS and Android JavaScript bundles exported. |
| Signed-in browser | All 19 acceptance groups passed. The 30 acceptance and six gallery accessibility scans reported no violations under their configured rules. Separate tests covered reminders, editing conflicts, keyboard focus, failed saves, stale sources and mobile layouts. |
| Originals and citations | The local model selected the correct page of a synthetic PDF. The quote and original bytes matched. Local audio transcription and playback passed. Six workers verified 72 originals, denied 72 cross-account reads and committed one of six competing edits. |
| Stability | Two synthetic accounts completed 200 paced collection requests in about two minutes. Median latency was 13.0 ms and P95 was 26.1 ms. This excludes model inference and does not measure peak throughput. |
| Site and packaging | Both languages passed at four tour widths and five policy widths. The static tour and policies passed 68 automated accessibility scans. The standalone HTML and the extracted ZIP file list were checked separately. |
| Operations | A synthetic request reached Tempo. Seven login tests and four offline GitOps checks passed. An isolated Docker run verified two encrypted restores and rollback after an injected migration health failure. |

## Asking during an edit

In the first [mixed workload](soak.md), all 750 collection checks passed, but two of 20 non-streaming questions returned `indexing` immediately. A one-second wait reduced this to one of 20. The same limit interrupted the third of six consecutive edit-and-ask checks.

RC3 now checks for up to four pending notes. An indexed notebook proceeds immediately. Up to three notes fit one worker batch, so the question can wait for completion for up to five seconds before reserving the model. The assistant checks the database again before retrieving sources. Larger backlogs return `indexing` immediately and the web client can retry.

In two [paired correction trials](../scripts/e2e/README.md), the assistant returned exactly the expected source IDs for 46 of 50 questions without saved corrections and 48 of 50 with them. None of 20 questions with a different intent reused a correction. Both accounts still missed a source on two questions about translation direction. This comparison measures citations only.

## Scope and limits

Chrome touch emulation and Expo exports do not establish physical iPhone acceptance or signed distribution. Connector tests use controlled responses and synthetic archives. They do not certify a live Google grant, a real 24-hour refresh or an uninterrupted third-party login. The login job starts after macOS sign-in. These tests do not include a physical reboot. Helm and Argo CD remain disabled. Scheduled backups and public access to a private notebook are outside this release.

[Browser test procedures](../scripts/e2e/README.md) · [Delivery drill](delivery.md#reproduce-the-checks) · [Sync troubleshooting](sync-activity.md)
