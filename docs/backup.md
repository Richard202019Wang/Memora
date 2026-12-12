# Phase 6 · Local backups and restore checks

The backup covers every account in the selected PostgreSQL database. This includes password hashes, notebook contents, images, extracted text, vectors and answer feedback. Keep snapshots private. Model weights, the Memora checkout, SMTP credentials and Google client settings live outside PostgreSQL and require separate recovery planning.

## Take a snapshot

Start Docker Desktop and Memora's Compose PostgreSQL service. From the repository root, run the following commands in one terminal.

```sh
archive=$(./scripts/backup.sh) && printf '%s\n' "$archive"
./scripts/verify-backup.sh "$archive"
```

The first command runs PostgreSQL 17's `pg_dump` in the Compose container using the running service's credentials. The database stays online. Each successful run creates a private, timestamped directory under `$HOME/.memora/backups`. Keep both `snapshot.dump` and `snapshot.dump.sha256` together.

- Set `MEMORA_BACKUP_DIR` to an absolute path outside the checkout to choose another destination.
- Set `MEMORA_BACKUP_DATABASE` to select a different local database for testing. The default is `memora`.
- Files receive owner-only permissions on file systems that support them. The archive has **no built-in encryption**. Use encrypted storage and keep a separate encrypted copy away from the primary disk.
- Snapshots are manual. Plan retention and free space yourself. A note removed from the live app can still exist in older snapshots.

## Verify recovery

Run `./scripts/verify-backup.sh "/absolute/path/to/snapshot.dump"` at any time. The script checks the SHA-256 digest before restoring. A checksum detects accidental corruption. Only use trusted backups, since a PostgreSQL archive can contain executable database objects.

The drill uses the PostgreSQL image named in `compose.yaml`. Docker must have the image locally. On a fresh machine, preload it with `MEMORA_DB_PASSWORD=unused docker compose pull postgres`. The check works without starting the application or the primary database.

The script creates a fresh PostgreSQL cluster inside a disposable container with networking disabled and no host directories mounted. It streams the archive into one transaction, checks the application tables and prints aggregate account, note, migration and feedback counts. Compare those counts with what you expect for the snapshot date. The container and its temporary database are removed on exit. A verification run never replaces live data.

A successful drill verifies database restoration. It cannot prove that a future application version can open every note or that the saved data is the version you intended. For a real recovery, keep the original volume intact, restore into a separate deployment and verify sign-in, notes, images and feedback before switching the app to it. Live replacement requires a separate, deliberate operation.
