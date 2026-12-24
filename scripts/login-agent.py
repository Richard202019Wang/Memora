"""Manage the opt-in per-user Memora login item on macOS."""
import argparse
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile

from release import JAR, jar_tag

ROOT = Path(__file__).resolve().parents[1]
LABEL = "com.memora.local"
DOMAIN = f"gui/{os.getuid()}"
SERVICE = f"{DOMAIN}/{LABEL}"
BUNDLE = Path.home() / "Library/Application Support/Memora/login"
PLIST = Path.home() / "Library/LaunchAgents" / (LABEL + ".plist")
FILES = ("scripts/start-at-login.sh", "scripts/local-settings.sh", "start-ai.sh", "scripts/check-tracing.py")


def definition(root, bundle, paths):
    log = str(bundle / "startup.log")
    return {
        "Label": LABEL,
        "ProgramArguments": ["/bin/sh", str(bundle / "start-at-login.sh"), str(root)],
        "RunAtLoad": True,
        "LimitLoadToSessionType": "Aqua",
        "EnvironmentVariables": {"PATH": ":".join(dict.fromkeys(paths))},
        "StandardOutPath": log, "StandardErrorPath": log,
        "Umask": 0o077,
    }


def agent_state():
    reply = subprocess.run(["launchctl", "print", SERVICE], text=True, capture_output=True)
    if reply.returncode:
        return None
    return next((s.strip() for s in reply.stdout.splitlines() if s.strip().startswith("state = ")), "loaded")


def check_owner():
    if PLIST.is_symlink() or BUNDLE.is_symlink():
        raise SystemExit("Check the login item paths before continuing.")
    if PLIST.exists():
        config = plistlib.loads(PLIST.read_bytes())
        if config.get("Label") != LABEL or config.get("ProgramArguments") != definition(BUNDLE / "runtime", BUNDLE, [])["ProgramArguments"]:
            raise SystemExit("This login item belongs to another installation. Leave it in place.")


def stage_runtime(root, runtime):
    # A background login item should never need access to Documents or a live checkout.
    runtime.mkdir(mode=0o700)
    (runtime / "memora-server").mkdir()
    for name in (".env", ".memora.properties", "compose.yaml", "compose.cache.yaml", "compose.monitor.yaml",
                 "compose.trace.yaml", "scripts/preload-ollama.py", "scripts/rerank.py", "docker/ollama/llama-runner.sh"):
        source = root / name
        if name == ".memora.properties" and not source.exists():
            continue
        if source.is_symlink() or not source.is_file():
            raise SystemExit(f"Check the installation file {name}.")
        target = runtime / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        target.chmod(0o700 if name.endswith(".sh") else 0o600)
    # Keep the model store and the database in place. Clone installed tools on APFS.
    directories = ["memora-server/src/main/resources/recall", "docker/monitor", ".tessdata",
                   ".memora-reranker", ".memora-ollama", ".memora-media"]
    for name in directories:
        source = root / name
        if not source.is_dir():
            continue
        if source.is_symlink():
            raise SystemExit(f"Expected a local directory for {name}.")
        target = runtime / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if name in (".memora-ollama", ".memora-media"):
            target.mkdir()
            files = [f for f in source.iterdir() if not f.name.endswith((".log", ".tar.gz"))
                     and f.name not in ("swift-cache", ".DS_Store")]
            if files:
                subprocess.run(["/bin/cp", "-cRP", *files, target], check=True)
        else:
            subprocess.run(["/bin/cp", "-cRP", source, target], check=True)


def enable(jar):
    if PLIST.exists() or agent_state():
        raise SystemExit("Already configured. Disable the existing login item before replacing it.")
    if not (ROOT / ".env").is_file() or (ROOT / ".memora-delivery/current").exists():
        raise SystemExit("Set up a local source installation with ./start.sh first. Managed releases use their own launcher.")
    paths = []
    for tool in ("java", "docker", "python3"):
        binary = shutil.which(tool)
        if not binary or not os.path.isabs(binary):
            raise SystemExit(f"Missing {tool}. Check your PATH.")
        paths.append(str(Path(binary).parent))
    paths.extend(["/usr/bin", "/bin", "/usr/sbin", "/sbin", "/opt/homebrew/bin", "/usr/local/bin"])
    config = definition(BUNDLE / "runtime", BUNDLE, paths)
    tag = jar_tag(jar)
    BUNDLE.mkdir(mode=0o700, parents=True, exist_ok=True)
    BUNDLE.chmod(0o700)
    PLIST.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Pin an already tested build. A later clean build must not remove a running server.
    runtime = BUNDLE / "runtime"
    if runtime.exists():
        raise SystemExit("Existing login runtime found. Check the installation before replacing it.")
    with tempfile.TemporaryDirectory(dir=BUNDLE) as temp:
        stage_runtime(ROOT, Path(temp) / "runtime")
        for source in [jar, *(ROOT / name for name in FILES)]:
            target = Path(temp) / (JAR if source == jar else source.name)
            shutil.copyfile(source, target)
            target.chmod(0o600)
            target.replace(BUNDLE / target.name)
        with PLIST.open("xb") as out:
            plistlib.dump(config, out)
        (Path(temp) / "runtime").replace(runtime)
    try:
        subprocess.run(["plutil", "-lint", str(PLIST)], check=True)
        subprocess.run(["launchctl", "bootstrap", DOMAIN, str(PLIST)], check=True)
    except (OSError, subprocess.CalledProcessError):
        PLIST.unlink(missing_ok=True)
        shutil.rmtree(runtime)
        raise
    print(f"Memora {tag} registered at login. Check startup with the status command.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("enable", "disable", "status", "start"))
    parser.add_argument("--jar", type=Path, default=ROOT / "memora-server/target" / JAR)
    args = parser.parse_args()
    if sys.platform != "darwin" or os.getuid() == 0:
        raise SystemExit("Run this as your regular macOS user.")
    os.umask(0o077)
    check_owner()
    if args.action == "enable":
        enable(args.jar.resolve(strict=True))
    elif args.action == "status":
        print("Login item:", "installed" if PLIST.exists() else "not installed")
        print("LaunchAgent:", agent_state() or "not loaded")
        print("Startup log:", BUNDLE / "startup.log")
    elif args.action == "start":
        if not PLIST.exists():
            raise SystemExit("Enable the login item first.")
        if agent_state():
            subprocess.run(["launchctl", "kickstart", SERVICE], check=True)
        else:
            subprocess.run(["launchctl", "bootstrap", DOMAIN, str(PLIST)], check=True)
    elif PLIST.exists():
        if agent_state():
            subprocess.run(["launchctl", "bootout", SERVICE], check=True)
        PLIST.unlink()
        if (BUNDLE / "runtime").is_dir():
            shutil.rmtree(BUNDLE / "runtime")
        for name in [JAR, *(Path(file).name for file in FILES)]:
            (BUNDLE / name).unlink(missing_ok=True)
        print("Login item disabled. Your notebook, settings and Docker containers are unchanged.")


if __name__ == "__main__":
    main()
