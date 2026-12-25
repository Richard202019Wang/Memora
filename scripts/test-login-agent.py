"""Exercise macOS login behavior with disposable files and process stubs on any CI host."""
import importlib.util
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("agent", Path(__file__).with_name("login-agent.py"))
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)


class LoginTests(unittest.TestCase):
    def setUp(self):
        area = tempfile.TemporaryDirectory()
        self.addCleanup(area.cleanup)
        self.root = Path(area.name) / "My installation"
        (self.root / "memora-server").mkdir(parents=True)
        (self.root / ".env").write_text("MEMORA_DB_PASSWORD=test-only\nIGNORED=$(exit 7)\n")
        self.bundle = Path(area.name) / "App Support"
        self.bundle.mkdir()
        self.jar = self.bundle / agent.JAR
        self.jar.write_text("synthetic")
        for item in agent.FILES:
            shutil.copyfile(agent.ROOT / item, self.bundle / Path(item).name)
        self.stub("nc", 'exit "${PORT_FREE:-1}"')
        self.stub("docker", '''
echo "$*" >> "$CALLS"
case "$1" in
    info) test -e "$CALLS.open" ;;
    compose) [ "$2" != start ] || exit "${POSTGRES_FAIL:-0}" ;;
esac''')
        self.stub("open", 'echo "$*" > "$CALLS.open"')
        self.stub("java", 'test "$MEMORA_DB_PASSWORD" = test-only && echo "$*" >> "$CALLS"')
        self.stub("curl", 'exit 0')
        self.stub("python3", 'cat >/dev/null')
        self.calls = Path(area.name) / "calls"
        for name in ("compose.yaml","compose.cache.yaml","compose.monitor.yaml","compose.trace.yaml",
                     "scripts/preload-ollama.py","scripts/rerank.py","docker/ollama/llama-runner.sh"):
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("fixture")

    def stub(self, name, body):
        path = self.bundle / name
        path.write_text("#!/bin/sh\n" + body + "\n")
        path.chmod(0o700)

    def launch(self, **extra):
        return subprocess.run(["/bin/sh", self.bundle / "start-at-login.sh", self.root], text=True,
                              env=dict(PATH=f"{self.bundle}:/bin:/usr/bin", CALLS=str(self.calls), **extra),
                              capture_output=True, timeout=10)

    def test_definition_can_run_without_shell_interpolation(self):
        config = plistlib.loads(plistlib.dumps(agent.definition(self.root, self.bundle, ["/usr/bin"])))
        self.assertEqual(config["ProgramArguments"], ["/bin/sh", str(self.bundle / "start-at-login.sh"), str(self.root)])
        self.assertEqual(config["EnvironmentVariables"], {"PATH":"/usr/bin"})
        self.assertTrue(config["RunAtLoad"])
        self.assertNotIn("KeepAlive", config)
        self.assertNotIn("test-only", str(config))

    def test_existing_listener_is_untouched(self):
        self.assertEqual(self.launch(PORT_FREE="0").returncode, 0)
        self.assertFalse(self.calls.exists())

    def test_cold_start_uses_installed_jar_and_existing_services(self):
        result = self.launch()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.calls.with_suffix(".open").read_text().strip(), "-g -a Docker")
        calls = self.calls.read_text()
        self.assertIn("compose start postgres", calls)
        self.assertIn("pg_isready", calls)
        self.assertIn(f"-jar {self.jar} --server.address=127.0.0.1 --server.port=8080", calls)
        self.assertNotRegex(calls, "build|pull|phone|up -d|test-only")

    def test_missing_database_does_not_create_a_new_one(self):
        self.assertNotEqual(self.launch(POSTGRES_FAIL="1").returncode, 0)
        self.assertNotIn("-jar", self.calls.read_text())

    def test_managed_database_is_never_overridden(self):
        (self.root / ".memora-delivery").mkdir()
        (self.root / ".memora-delivery/current").write_text("production")
        self.assertNotEqual(self.launch().returncode, 0)
        self.assertFalse(self.calls.exists())

    def test_login_uses_a_private_snapshot_without_checkout_access(self):
        (self.root / ".memora.properties").write_text("fixture")
        (self.root / "personal.txt").write_text("not an installation file")
        runtime = self.bundle / "runtime"
        agent.stage_runtime(self.root, runtime)
        self.assertEqual(runtime.stat().st_mode & 0o777, 0o700)
        self.assertEqual((runtime / ".memora.properties").stat().st_mode & 0o777, 0o600)
        self.assertFalse((runtime / "personal.txt").exists())
        self.root.rename(self.root.with_name("offline"))
        self.root = runtime
        self.assertEqual(self.launch().returncode, 0)

    def test_failed_registration_removes_plist(self):
        plist = self.bundle.parent / "login.plist"
        with patch.multiple(agent, PLIST=plist, BUNDLE=self.bundle, ROOT=self.root), \
             patch.object(agent, "FILES", ()), patch.object(agent, "agent_state", return_value=None), \
             patch.object(agent, "jar_tag", return_value="v1.0.0"), \
             patch.object(agent.shutil, "which", return_value="/usr/bin/tool"), \
             patch.object(agent.subprocess, "run", side_effect=subprocess.CalledProcessError(1, "bootstrap")):
            with self.assertRaises(subprocess.CalledProcessError):
                agent.enable(self.jar)
            self.assertFalse(plist.exists())
            self.assertFalse((self.bundle / "runtime").exists())


if __name__ == "__main__":
    unittest.main()
