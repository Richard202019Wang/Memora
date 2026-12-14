# Phase 6 · Local cache and attachment storage

## Sharing original files

A notebook can contain several notes about the same photo. Each note keeps its own ID, title, OCR, caption, citation history and edits. PostgreSQL keeps one original for matching SHA-256 digests within the same account. Identical uploads by two accounts remain independent. The last reference releases the original when you delete or replace the image. A resized or re-encoded photo has different bytes and usually counts as a new original.

Profile reports the number of distinct originals and their total bytes. Set `MEMORA_IMAGE_QUOTA_BYTES` in the server environment to limit this amount per account. The default is 5 GiB per account. Set zero explicitly to disable the cap. V20 shares this allowance across original images, recordings, PDFs and captured article text. See [attachment storage](attachments.md). For example, `536870912` allows 512 MiB per notebook. A rejected upload returns HTTP 507 and preserves the previous note. Owners over a newly lowered cap can still make changes that do not increase their original file usage. Text, indexes, other accounts, database overhead and backups consume additional disk space.

Stop older servers and workers and [back up the database](backup.md) before deploying V17. PostgreSQL copies original images into `image_originals`, links them by owner and digest, verifies byte equality, then removes the old inline column in one transaction. Allow extra space for the copy and PostgreSQL write-ahead log. The old application needs the old schema. Roll back using the matching pre-upgrade backup and binaries in an isolated database. Changes since that backup need separate recovery.

## Optional local Redis

The local reader remembers up to 128 recent question vectors in process. An optional Redis instance can also supply a vector after a reader restarts or its in-process entry is evicted. Redis entries expire after five minutes. The container uses a 32 MiB Redis memory budget with least-recently-used eviction and persistence disabled. The process and container need additional memory beyond this budget.

Each cache key uses a keyed digest over the account, embedding model and full question. A second keyed digest binds the cached vector to that key. Raw questions, note content, citations, correction text and generated answers stay out of Redis. Treat vectors as private information. Redis listens through a loopback-only port and uses password authentication. Keep Docker administration and the local password private. The default local Redis connection does not use TLS.

Question vectors depend on the question and model. Every search rereads current owner-scoped evidence. Edits invalidate changed note chunks in the same PostgreSQL transaction, and deletion cascades to the chunks. Neither level of question caching can replay a previous answer or its sources. A cache outage falls back to the existing local embedding path with a 30-second cooldown between failed cache attempts. First-time questions still require inference.

### Configure the optional service

Generate an independent random cache password once and keep it in the ignored `.env` with owner-only permissions. Run the following from the repository after the primary database is configured.

```sh
test -f .env && chmod 600 .env
grep -q '^MEMORA_CACHE_PASSWORD=' .env || printf 'MEMORA_CACHE_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> .env
export MEMORA_CACHE_PASSWORD="$(sed -n 's/^MEMORA_CACHE_PASSWORD=//p' .env)"
docker compose -f compose.yaml -f compose.cache.yaml up -d --wait cache
docker compose -f compose.yaml -f compose.cache.yaml exec -T cache redis-cli ping
```

Start the application from that same shell to share the environment variable. Without a cache password in the server environment, the reader skips Redis. To stop only the cache, run `docker compose -f compose.yaml -f compose.cache.yaml stop cache`. Run `mvn verify` from `memora-server` to test duplicate uploads, concurrent writes, quota accounting, legacy image migration, scoped vector reuse, cache corruption and failure recovery with synthetic data.
