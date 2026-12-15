"""Disposable CI drill. Requires Docker, Java 21, Python 3.10+ and OpenSSL 3."""
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
from unittest.mock import patch
from zipfile import ZipFile

import delivery
from release import checksum, JAR, jar_tag, require, verify

ROOT = delivery.ROOT
BUNDLE = Path(sys.argv[1]).resolve()
TAG = jar_tag(BUNDLE / JAR)
PROJECT = "memora-drill-" + secrets.token_hex(6)
IMAGE = PROJECT + ":test"


def run(*args):
    subprocess.run(args, cwd=delivery.ROOT, check=True)


def fixture(tag, folder):
    # Change only synthetic versions. The bad candidate also applies a new migration.
    folder.mkdir()
    with ZipFile(BUNDLE / JAR) as original, ZipFile(folder / JAR, "w") as copy:
        for entry in original.infolist():
            data = original.read(entry)
            if entry.filename == "META-INF/MANIFEST.MF":
                data = data.replace(b"Implementation-Version: " + TAG[1:].encode(),
                                    b"Implementation-Version: " + tag[1:].encode())
            copy.writestr(entry, data)
        if tag == "v999.0.0":
            copy.writestr("BOOT-INF/classes/db/migration/V999__delivery_drill.sql",
                          "CREATE TABLE delivery_marker (id INT);")
    (folder / "SHA256SUMS").write_text(checksum(folder / JAR) + "  " + JAR + "\n")


def smoke_image(root):
    context = root / "image"
    context.mkdir()
    shutil.copy(BUNDLE / JAR, context / JAR)
    run("docker", "build", "--network=none", "-f", ROOT / "docker/server.Dockerfile", "-t", IMAGE, context)
    container = delivery.output(
        "docker", "run", "-d", "--network", PROJECT + "_default", "--read-only",
        "--tmpfs", "/tmp", "--cap-drop=ALL", "--security-opt=no-new-privileges",
        "-p", "127.0.0.1::8080", "-e", "MEMORA_DB_PASSWORD", "-e",
        "MEMORA_DB_URL=jdbc:postgresql://postgres:5432/memora", IMAGE)
    try:
        port = int(delivery.output("docker", "port", container, "8080/tcp").split(":")[-1])
        delivery.ready(port, None)
        print("Server image, Flyway, session and web bundle passed.", flush=True)
    finally:
        run("docker", "rm", "-f", container)


def exercise(root):
    state = root / ".memora-delivery"
    state.mkdir()
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    delivery.sql("memora", "INSERT INTO accounts(username) VALUES ('synthetic');"
                 "INSERT INTO memories(owner_name,title,content) VALUES ('synthetic','Test','Before delivery');")
    app = delivery.Delivery(state, port)
    with patch.object(delivery, "fetch", fixture):
        process, ok = app.promote(TAG, "v0.0.1")
        try:
            require(ok, "Healthy upgrade failed")
            delivery.ready(port, process, timeout=5)
            active = delivery.selected(state)
            require(active != "memora", "Missing promotion")
            delivery.sql(active, "UPDATE memories SET content='After delivery'")
        finally:
            delivery.stop(process)

        probe = delivery.ready

        def unhealthy(port, process, token, db):
            probe(port, process, token, db)
            if token:
                require(delivery.request(port, "/")[0] == 503, "Candidate was public before commit")
                require(delivery.sql(db, "SELECT to_regclass('delivery_marker')") == "delivery_marker",
                        "Expected the synthetic migration")
                raise RuntimeError("Injected post-migration health failure")

        app = delivery.Delivery(state, port)
        with patch.object(delivery, "ready", side_effect=unhealthy) as checked:
            process, ok = app.promote("v999.0.0")
        try:
            require(not ok and checked.call_count == 2, "Expected both candidate and fallback checks")
            failed_db = checked.call_args_list[0].args[3]
            require(delivery.sql(failed_db, "SELECT to_regclass('delivery_marker')") == "delivery_marker",
                    "Migration did not run")
            require(delivery.sql(failed_db, "SELECT content FROM memories") == "After delivery", "Stale clone")
            require(delivery.selected(state) == active, "Failed candidate became active")
            require(delivery.sql(active, "SELECT to_regclass('delivery_marker')") == "", "Unsafe rollback")
            require(delivery.sql(active, "SELECT content FROM memories") == "After delivery", "Lost new data")
            require(delivery.sql("memora", "SELECT content FROM memories") == "Before delivery", "Source changed")
            delivery.ready(port, process, timeout=5)
        finally:
            delivery.stop(process)
        with patch.object(app, "snapshot", side_effect=RuntimeError("Restore rehearsal failed")):
            before = delivery.sql("postgres", "SELECT count(*) FROM pg_database")
            process, ok = app.promote("v999.0.0")
            try:
                require(not ok and delivery.selected(state) == active, "Backup failure was ignored")
                require(before == delivery.sql("postgres", "SELECT count(*) FROM pg_database"), "Unexpected clone")
            finally:
                delivery.stop(process)
    require(len(list((root.parent / "backup/backups").glob("*/snapshot.cms"))) == 2, "Missing backups")
    print("PASS. Upgrade, gated traffic, two encrypted restores and rollback after migration.")


def main():
    verify(BUNDLE, TAG)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp) / "checkout"
        delivery.ROOT = root
        (root / "scripts").mkdir(parents=True)
        (root / "memora-server").mkdir()
        for name in ("private-backup.py", "backup.sh", "verify-backup.sh"):
            shutil.copy(ROOT / "scripts" / name, root / "scripts")
        # No host directory mounts, inherited application settings or shared volumes.
        for key in list(os.environ):
            if key.startswith(("MEMORA_", "COMPOSE_", "SPRING_", "SERVER_")):
                del os.environ[key]
        os.environ.update(COMPOSE_PROJECT_NAME=PROJECT, MEMORA_DB_PASSWORD=secrets.token_hex(32),
                          MEMORA_BACKUP_HOME=str(Path(tmp) / "backup"))
        (root / "compose.yaml").write_text("""services:
  postgres:
    image: pgvector/pgvector:1.0.0-pg17-trixie
    environment:
      POSTGRES_USER: memora
      POSTGRES_DB: memora
      POSTGRES_PASSWORD: ${MEMORA_DB_PASSWORD}
    ports: ["127.0.0.1::5432"]
    tmpfs: [/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U memora"]
      interval: 2s
      timeout: 3s
      retries: 30
""")
        try:
            run("docker", "compose", "up", "-d", "--wait")
            smoke_image(root)
            exercise(root)
        finally:
            run("docker", "compose", "down", "-v")
            subprocess.run(["docker", "image", "rm", IMAGE], cwd=root)


if __name__ == "__main__":
    main()
