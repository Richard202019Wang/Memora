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
- Set `MEMORA_BACKUP_DATABASE` to select a different local database for testing. The default is `memora` until [managed delivery](delivery.md) selects a database in `.memora-delivery/current`.
- Files receive owner-only permissions on file systems that support them. The archive has **no built-in encryption**. Use encrypted storage and keep a separate encrypted copy away from the primary disk.
- Managed delivery takes an encrypted snapshot before each upgrade. Other snapshots are manual. Plan retention and free space yourself. A note removed from the live app can still exist in older snapshots or database copies.

## Verify recovery

Run `./scripts/verify-backup.sh "/absolute/path/to/snapshot.dump"` at any time. The script checks the SHA-256 digest before restoring. A checksum detects accidental corruption. Only use trusted backups, since a PostgreSQL archive can contain executable database objects.

The drill uses the PostgreSQL image named in `compose.yaml`. Docker must have the image locally. On a fresh machine, preload it with `MEMORA_DB_PASSWORD=unused docker compose pull postgres`. The check works without starting the application or the primary database.

The script creates a fresh PostgreSQL cluster inside a disposable container with networking disabled and no host directories mounted. It streams the archive into one transaction, checks the application tables and prints aggregate account, note, migration and feedback counts. Compare those counts with what you expect for the snapshot date. The container and its temporary database are removed on exit. A verification run never replaces live data.

A successful drill verifies database restoration. It cannot prove that a future application version can open every note or that the saved data is the version you intended. For a real recovery, keep the original volume intact, restore into a separate deployment and verify sign-in, notes, images and feedback before switching the app to it. Live replacement requires a separate, deliberate operation.

## Encrypted snapshots

Use Python 3.10+ and OpenSSL 3. The following commands create a private recovery key on first use, encrypt a new database dump with OpenSSL CMS and rehearse recovery without changing the live database.

```sh
archive=$(python3 scripts/private-backup.py create)
python3 scripts/private-backup.py verify "$archive"
```

Keep the complete timestamped folder under `~/.memora/backups`. Protect a separate copy of `~/.memora/recovery` offline. Losing that key makes recovery impossible. The key itself is an owner-only file on the Mac without a passphrase. A party with the key and the snapshot can read the backup. Use a protected disk. Old snapshots from the manual command remain unencrypted. Only verify trusted snapshots. Encryption alone does not identify who created an archive.

The script uses a temporary private folder under `~/.memora` for the raw dump and removes it on normal exit. Allow enough space for the temporary plaintext and encrypted copy. Use `python3 scripts/private-backup.py extract "$archive"` to verify and retain a private plaintext copy in a new directory for manual restoration. The command prints its location and never replaces a running database. Set `MEMORA_BACKUP_HOME` to a dedicated location outside the checkout for disposable tests.
