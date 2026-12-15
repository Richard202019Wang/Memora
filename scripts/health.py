"""Check local dependencies without sending a prompt, reading notes or logging credentials."""
import argparse
import http.client
import json
import os
from pathlib import Path
import subprocess
import time

ROOT = Path(__file__).resolve().parent.parent


def get(port, path):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=4)
    try:
        conn.request("GET", path)
        response = conn.getresponse()
        if response.status == 200:
            return json.loads(response.read(1048576))
    except (OSError, ValueError, http.client.HTTPException):
        pass
    finally:
        conn.close()
    return {}


def database():
    try:
        pointer = ROOT / ".memora-delivery/current"
        name = pointer.read_text().strip() if pointer.is_file() else "memora"
        if not name.replace("_", "").isalnum():
            return False
        result = subprocess.run(["docker", "compose", "exec", "-T", "postgres", "pg_isready",
                                 "-U", "memora", "-d", name], cwd=ROOT, timeout=8,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return result.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--prometheus", action="store_true", help="Print a Prometheus text snapshot")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("Invalid port")
    start = time.monotonic()
    session = bool(get(args.port, "/api/v1/session").get("csrfToken"))
    elapsed = time.monotonic() - start
    installed = {m["name"] for m in get(11434, "/api/tags").get("models", [])}
    loaded = {m["name"]: m for m in get(11434, "/api/ps").get("models", [])}
    reader = os.getenv("SPRING_AI_OLLAMA_CHAT_MODEL", "qwen3:4b-instruct")
    roles = {"reader": reader, "embedding": "qwen3-embedding:0.6b", "vision": "qwen3-vl:2b"}
    checks = {"web": session, "database": database(), "ollama": bool(installed)}
    for role, model in roles.items():
        checks[role] = model in installed
    if args.prometheus:
        print("# TYPE memora_dependency_up gauge")
        for name, ok in checks.items():
            print(f'memora_dependency_up{{component="{name}"}} {int(ok)}')
        print("# TYPE memora_session_probe_seconds gauge")
        print(f"memora_session_probe_seconds {elapsed:.5f}")
        for field in ("size", "size_vram"):
            print(f"# TYPE memora_model_{field}_bytes gauge")
            for role, model in roles.items():
                print(f'memora_model_{field}_bytes{{role="{role}"}} {loaded.get(model, {}).get(field, 0)}')
    else:
        for name, ok in checks.items():
            print(f"{name:12} {'ready' if ok else 'check required'}")
        print(f"Session probe took {elapsed * 1000:.0f} ms")
        for role, model in roles.items():
            if model in loaded:
                info = loaded[model]
                print(f'{role:12} {info["size"]/2**30:.2f} GiB resident, {info["size_vram"]/2**30:.2f} GiB on GPU')
    return 0 if all(checks.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
