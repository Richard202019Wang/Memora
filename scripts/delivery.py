"""Local, operator-approved delivery. Only the child we started can be stopped."""
import argparse
import fcntl
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import subprocess
import sys
import tempfile
import time
from zipfile import ZipFile

from release import JAR, jar_tag, require, verify, version


ROOT = Path(__file__).resolve().parents[1]
REPO = "Richard202019Wang/Memora"


def output(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True, timeout=30).strip()


def compose(*args):
    return output("docker", "compose", *args)


def sql(db, query):
    return compose("exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1",
                   "-U", "memora", "-d", db, "-c", query)


def selected(state):
    pointer = state / "current"
    name = pointer.read_text().strip() if pointer.exists() else "memora"
    require(re.fullmatch(r"memora(?:_cd_[a-f0-9]{16})?", name), "Invalid delivery pointer")
    return name


def fetch(tag, folder):
    version(tag)
    folder.mkdir()
    subprocess.run(["gh", "release", "download", tag, "--repo", REPO, "--dir", folder,
                    "--pattern", JAR, "--pattern", "SHA256SUMS"], check=True, timeout=300)
    verify(folder, tag, server_only=True)


def check_schema(db, jar):
    # A fallback must never apply new migrations to the original database.
    with ZipFile(jar) as package:
        scripts = {Path(p).name for p in package.namelist()
                   if re.fullmatch(r"BOOT-INF/classes/db/(migration|postgresql)/V.+[.]sql", p)}
    installed = sql(db, "SELECT script FROM flyway_schema_history WHERE success AND version IS NOT NULL")
    require(scripts and scripts == set(installed.splitlines()), "Release and database migrations disagree")


def request(port, path, token=""):
    client = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
    try:
        client.request("GET", path, headers={"X-Memora-Probe": token} if token else {})
        response = client.getresponse()
        return response.status, response.getheader("X-Memora-Candidate"), response.read()
    finally:
        client.close()


def ready(port, process, token="", database="", timeout=100):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        require(process is None or process.poll() is None, "Server exited before readiness")
        try:
            code, identity, body = request(port, "/api/v1/session", token)
            if code == 200 and json.loads(body).get("csrfToken"):
                if token:
                    require(identity == database, "Wrong candidate")
                    require(request(port, "/api/v1/session")[0] == 503, "Traffic gate not closed")
                html = request(port, "/index.html", token)
                js = request(port, "/assets/memora.js", token)
                require(html[0] == js[0] == 200 and b"/assets/memora.js" in html[2] and len(js[2]) > 1000,
                        "Web bundle failed readiness")
                return
        except (OSError, http.client.HTTPException):
            pass
        time.sleep(1)
    raise TimeoutError("Readiness timed out")


def stop(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=20)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=10)


class Delivery:
    def __init__(self, state, port):
        self.state, self.port = state, port
        self.pointer = state / "current"
        self.old = selected(state)
        endpoint = os.getenv("DOCKER_HOST") or output("docker", "context", "inspect", "--format",
                                                      "{{.Endpoints.docker.Host}}")
        require(endpoint.startswith("unix://"), "Use a local Docker socket")
        address = compose("port", "postgres", "5432")
        require(re.fullmatch(r"127\.0\.0\.1:[0-9]+", address), "Expected a loopback database")
        self.jdbc = "jdbc:postgresql://" + address + "/"

    def check_idle(self):
        with socket.socket() as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(("127.0.0.1", self.port))
        count = sql("postgres", f"SELECT count(*) FROM pg_stat_activity WHERE datname='{self.old}' AND backend_type='client backend'")
        require(count == "0", "Stop all notebook connections and workers before delivery")

    def snapshot(self):
        script = ROOT / "scripts/private-backup.py"
        env = dict(os.environ, MEMORA_BACKUP_DATABASE=self.old)
        archive = subprocess.check_output([sys.executable, script, "create"], cwd=ROOT, env=env, text=True).strip()
        subprocess.run([sys.executable, script, "verify", archive], cwd=ROOT, env=env, check=True)
        print("Verified encrypted snapshot:", archive, flush=True)

    def launch(self, db, token=""):
        folder = self.state / db
        tag = jar_tag(folder / JAR, candidate=bool(token))
        verify(folder, tag, server_only=True)
        command = ["java", "-jar", folder / JAR, "--server.address=127.0.0.1",
                   f"--server.port={self.port}", "--spring.datasource.url=" + self.jdbc + db]
        env = os.environ.copy()
        if token:
            command += ["--memora.delivery.pointer=" + str(self.pointer), "--memora.delivery.database=" + db]
            env["MEMORA_DELIVERY_TOKEN"] = token
        print(f"Starting {tag} with {db}", flush=True)
        process = subprocess.Popen(command, env=env, cwd=ROOT / "memora-server", start_new_session=True)
        try:
            ready(self.port, process, token, db)
            check_schema(db, folder / JAR)
            require(sql(db, "SELECT count(*) FROM flyway_schema_history WHERE NOT success") == "0",
                    "Database migration check failed")
            require(process.poll() is None, "Server stopped during readiness")
            return process
        except BaseException:
            stop(process)
            raise

    def promote(self, tag, baseline=None):
        self.check_idle()
        source = self.state / self.old
        if not self.pointer.exists() and not source.exists():
            require(baseline, "First deployment requires --from and the last working release tag")
            with tempfile.TemporaryDirectory(dir=self.state) as tmp:
                fetch(baseline, Path(tmp) / "previous")
                (Path(tmp) / "previous").rename(source)
        previous = jar_tag(source / JAR, candidate=False)
        verify(source, previous, server_only=True)
        require(not baseline or baseline == previous, "Previous tag does not match local state")
        require(version(tag) > version(previous), "Choose a newer release")
        check_schema(self.old, source / JAR)
        if not self.pointer.exists():
            marker = self.state / "baseline.next"
            marker.write_text(self.old + "\n")
            marker.replace(self.pointer)
        db = "memora_cd_" + secrets.token_hex(8)
        process = None
        try:
            fetch(tag, self.state / db)
            require(jar_tag(self.state / db / JAR) == tag, "Candidate lacks the traffic gate")
            self.snapshot()
            self.check_idle()
            # PostgreSQL refuses to copy a template that still has clients.
            sql("postgres", f"CREATE DATABASE {db} TEMPLATE {self.old}")
            process = self.launch(db, secrets.token_hex(32))
            marker = self.state / (db + ".next")
            marker.write_text(db + "\n")
            marker.replace(self.pointer)
        except BaseException as error:
            if process is not None:
                stop(process)
            if not isinstance(error, Exception) or selected(self.state) != self.old:
                raise
            print(f"Delivery failed ({type(error).__name__}). Restarting the previous release on its original database.",
                  file=sys.stderr)
            self.check_idle()
            return self.launch(self.old), False
        print("Delivery committed. Previous database retained:", self.old, flush=True)
        return process, True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["resume", "deploy"])
    parser.add_argument("tag", nargs="?")
    parser.add_argument("--from", dest="baseline")
    args = parser.parse_args()
    if (args.action == "deploy") != bool(args.tag):
        parser.error("Use deploy with an explicit version tag or resume without one")
    os.umask(0o077)
    state = ROOT / ".memora-delivery"
    state.mkdir(mode=0o700, exist_ok=True)
    with (state / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        app = Delivery(state, 8080)
        if args.action == "deploy":
            process, success = app.promote(args.tag, args.baseline)
        else:
            process, success = app.launch(app.old), True
        try:
            print("Memora is ready." if success else "Rollback verified. Previous release is ready.", flush=True)
            status = process.wait()
            return status if success else 1
        finally:
            stop(process)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    signal.signal(signal.SIGHUP, lambda *_: sys.exit(129))
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
