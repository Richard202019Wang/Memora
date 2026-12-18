# Phase 38 · Additional sources

The first release connects a local Rednote session, a chosen bookmarks export and a public GitHub profile. The following assessment covers documentation and adapter design only. It did not access private accounts or download video.

| Source | Feasible input | Decision |
| --- | --- | --- |
| YouTube | A user-selected ordinary playlist with the necessary permission. The [playlist items API](https://developers.google.com/youtube/v3/docs/playlistItems/list) supports paged metadata and excludes Watch Later from ordinary listing. | Use the bookmark importer for individual saved links today. A future adapter needs a configured Google project, authorized playlist access, and a clear distinction between private and unavailable lists. Memora's Google sign-in does not grant playlist access. |
| Bilibili | A user-exported set of HTTPS bookmarks already works. The [open platform](https://open.bilibili.com/doc/4) documents account permissions. The [public user information scope](https://open.bilibili.com/doc/4/feb66f99-7d87-c206-00e7-d84164cd701c) alone does not establish access to personal favorites. | Do not offer an automatic connection without verifying a supported favorites capability and the account's consent. |

## Admission checks for another adapter

- Confirm the source offers the account owner access, distinguish a valid empty feed from revoked access, and stop when sign-in or verification is required.
- Prove stable account identity, stable item IDs, pagination beyond the first page, no duplicates after replay, and correct links without session parameters.
- Use synthetic fixtures for deleted or private items and partial lists. Retain local notes when an item disappears upstream.
- Import permitted metadata and links only. Do not treat a link as proof of the contents of a video.
