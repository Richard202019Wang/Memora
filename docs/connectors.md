# Connected accounts

The private web app can save Rednote posts, browser bookmarks and public GitHub stars as ordinary, editable notes. Open an imported note or its citation to see the original link. The static guest demo cannot access your accounts.

![The three sources in the private web app, with synthetic data](images/connected-accounts.png)

## Phase 45 · YouTube

[Connect a playlist](youtube.md) directly through Google OAuth. The server schedules these reads and maintains a separate, temporary list. The helper setup and permanent note import rules below apply only to the three sources shown above.

## Phase 34 · Pair the helper

Use the matching source checkout and a locally running Memora server on the Mac at `127.0.0.1:8080`. Install Node.js 22 or newer. The helper runs separately from the server and is not included in the server JAR or the Docker deployment. It binds no port. Use a separate Terminal for each active source.

1. In the signed-in web app, open your profile and **Connected accounts**. You can also use the source filter on the board. Select **Connect**.
2. Open **Connect Sources.command** from the project folder on the Mac, then choose **1**. Alternatively run `cd connectors && npm ci --ignore-scripts && npm start` in a new Terminal from the project root.
3. Enter the one-time code at the hidden prompt. It expires after ten minutes. Confirm the destination username before importing. Keep this code private. Never paste a provider password, cookie or verification code into the helper.
4. Follow the source-specific steps below. The first import starts after confirmation. If setup is interrupted after the code is exchanged, disconnect and pair again.
5. Leave the helper running. Choose **Sync now** for a full pass. Scheduled sync is off initially. Rednote and GitHub support 30 minutes, one hour, six hours or one day. The Mac must be awake and online. A due job can run when it wakes. No system login service is installed.

After restarting Terminal, reopen the launcher and select the existing source, or run `npm start -- --resume rednote` in `connectors/`. Substitute `bookmarks` or `github` for other sources. If this OS user has multiple destination accounts, enter the Memora username when prompted. The helper contacts Memora every ten seconds while idle. This heartbeat does not contact a provider.

### What sync preserves

- Every accepted note is saved atomically with its attachments, provenance and receipt. The key includes the Memora account, provider, external account fingerprint and original item ID. Replays preserve manual edits. Repeated images share bytes within one notebook.
- The integration imports new items. It never mirrors remote edits or removals. Deleting an imported note leaves a receipt so a replay cannot recreate it. Disconnecting revokes the helper and pending pairing code and retains notes, pins and receipts.
- **Notes saved** and **Images** describe the current local collection across that provider. **Last full scan** describes the last inventory. A partial inventory stays partial during incremental sync. A missing item is not evidence of deletion.
- The server grants one active run per connection. A replacement worker can reclaim an interrupted run after five minutes without a heartbeat. Choosing **Sync now** after a pause starts a fresh pass. Items already acknowledged by the server are skipped. Failed items have no receipt.
- The browser uses authenticated session and CSRF protection to manage connections. The local helper has separate loopback-only, revocable import credentials. It can read its receipt keys and submit new items. It cannot read the notebook, overwrite notes or sign in as the user.

## Phase 35 · Rednote

Use a locally installed Google Chrome. Press Return at the source prompt for an interactive login. Sign in to your own account in the dedicated browser profile and complete any platform verification there. The helper reads the visible **Saved → Notes** feed and the corresponding rendered detail pages. A profile change stops the run. A login or verification prompt can pause scheduled sync. Choose **Sync now** to open Chrome when you are ready. Respect any rate limit and wait before retrying.

To reuse a local pilot archive, type `snapshot` at the first source prompt and enter the absolute directory containing `account.json`, `catalog.json` and `notes/`. The helper validates IDs, file sizes, checksums, order and complete galleries locally. Once the archive is processed, choose **Sync now** to sign in with the same account. A mismatched account will pause. Disconnect and pair again with the intended account if necessary.

A normal incremental run scans until a recent window overlaps 20 known records. Full scans ignore this shortcut and are due at least daily when scheduled. A changed counter or broken ordering can interrupt a run. Stalled lists, missing details and failed posts are never treated as successful full coverage. The site can change its layout, require manual verification, or omit items. The helper does not promise access to all historical saves.

A note keeps its title, visible description, author, public permalink and up to 20 ordered images as served on the web. Video entries contain descriptive metadata and a link only. Signed navigation URLs, comments, audio and video files are excluded. Private or expired permalinks can stop opening even when the local copy remains available.

## Phase 36 · Browser bookmarks

Export a UTF-8 Netscape bookmarks HTML file in Chrome or Safari. Inspect it before importing. Supply its absolute file path to the helper. Replace the same file with a fresh export and choose **Sync now** for another pass. This source is manual only.

The inert parser reads up to 10 MiB and 20,000 links, deduplicates normalized HTTPS URLs and skips unsupported addresses, local hosts and common credential parameters. Links can still contain sensitive information. The importer saves the title and URL, without loading pages or running their scripts. Browsers and exports share one bookmark namespace per Memora account.

## Phase 37 · GitHub Stars

Enter a public GitHub username. The helper uses the [public stars endpoint](https://docs.github.com/en/rest/activity/starring#list-repositories-starred-by-a-user) without a token. It saves each repository's name, owner, description, language, topics and link. A private profile can appear empty. A changed account ID requires a new pairing. Scanning stops at 40 pages of 100 results or on a service error. Private repositories and repository contents are outside this connector.

## Phase 38 · Other platforms

[YouTube and Bilibili feasibility](platform-feasibility.md) covers the limits of available account permissions. There are no placeholder connection buttons.

## Phase 39 · Related notes and private places

The board can filter by source independently of note type. Title and body are searchable immediately. The existing local worker embeds and organizes imported notes in the background. Related notes use the same account-scoped index across sources. Search by author and original link on the board. An imported article cannot schedule a personal reminder automatically. You can add a reminder yourself. The importer keeps originals and generates previews on demand without running OCR or the vision model on each photo. Text that appears only in a photo is not indexed by this path.

Open a note and choose **Add to my map**. Name the place and enter decimal latitude and longitude, for example `43.65, -79.38`. You can request the device's location explicitly on a supported browser. Verify the coordinates and save. Each note can now have multiple pins. Editing or removing the pin leaves the note intact. Deleting the note removes its pin. See [My map](private-map.md) for local AI suggestions, offline address data, optional street tiles and radius-based questions.

![Private map with fictional example locations](images/private-map.png)

The bundled land outlines use Natural Earth data derived from [World Atlas](https://github.com/topojson/world-atlas). The attribution and license are embedded in the SVG. See [mobile map](images/private-map-mobile.png) and [mobile sync](images/connected-accounts-mobile.png) for synthetic examples.

## Privacy and recovery

Pairing and helper credentials are stored as digests in the database. The Mac stores the helper secret and its Chrome profile under `~/.memora-connectors/` with owner-only permissions. This is local storage, not application-level encryption. Use separate OS logins on a shared computer. Disconnecting stops future imports but does not erase the Chrome profile or sign you out of the platform. Quit the helper before removing a local profile. Protect the source exports and the notebook database.

Flyway V25 adds source metadata, receipts and connection state. V26 adds owner-scoped pins. Take a verified backup before upgrading. A database restore includes the historical pairing and credential digests but excludes Chrome profiles. Stop helpers before restoring an old backup. Disconnect and pair again after restoring to avoid reactivating historical grants. Follow [backup and recovery](backup.md) for the full procedure.

## Developer checks

Run `npm ci --ignore-scripts && npm test` inside `connectors/`. Set `MEMORA_TEST_CHROME=1` for an optional mocked browser run with Chrome. After installing web dependencies, run `node web/test/connectors.browser.cjs` at the repository root for the bilingual UI with synthetic accounts.

Run `mvn verify` in `memora-server/`. The optional `sh scripts/test-connectors-postgres.sh` at the root uses an existing pgvector image in an isolated disposable container. It checks real migrations and cross-source similarity with fixed synthetic vectors. It does not measure model quality. The optional `SnapshotReplayTests` require an explicit `MEMORA_REDNOTE_FIXTURE` path. They replay the selected archive twice through HTTP into an isolated in-memory database. Keep private exports and screenshots outside this repository.

For a new source, register a server `SourceProvider` with a strict permalink policy, then add a local factory to `connectors/providers/index.mjs`. Its session supplies a stable hashed account key, a list of ordered IDs with coverage, a per-item reader and a close operation. Keep all provider login state inside the adapter. Add bilingual setup copy, synthetic fixtures and checks for changed accounts, incomplete pagination and duplicate delivery.
