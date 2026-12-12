"""Verify local Tempo and optionally one Memora trace through Grafana. No notebook access."""
import argparse
import base64
import json
import re
import sys
import time
import urllib.error
import urllib.request

GRAFANA = "http://127.0.0.1:13000"
TEMPO = "http://127.0.0.1:13200"
CLIENT = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def fetch(url):
    with CLIENT.open(url, timeout=4) as response:
        return response.read()


def ready():
    # The distroless Tempo image has no command-line HTTP client.
    for _ in range(20):
        try:
            if fetch(TEMPO + "/ready").strip() == b"ready":
                return
        except OSError:
            pass
        time.sleep(0.5)
    raise RuntimeError("Tempo did not become ready on port 13200.")


def verify_trace(trace_id, assistant):
    url = GRAFANA + "/api/datasources/proxy/uid/memora-tempo/api/traces/" + trace_id
    # Batched exports can deliver children and their parent in different requests.
    for _ in range(20):
        try:
            batches = json.loads(fetch(url))["batches"]
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                raise
            batches = []
        spans = []
        for batch in batches:
            attrs = batch["resource"]["attributes"]
            require(attrs == [{"key": "service.name", "value": {"stringValue": "memora"}}],
                    "Expected only the Memora service name as resource metadata.")
            for scope in batch["scopeSpans"]:
                spans.extend(scope["spans"])
        roots = [span for span in spans if not span.get("parentSpanId")]
        ids = {span["spanId"] for span in spans}
        if roots and all(span.get("parentSpanId", roots[0]["spanId"]) in ids for span in spans):
            if not assistant or any(s["name"].startswith("memora.assistant.") for s in spans):
                break
        time.sleep(0.5)
    else:
        raise RuntimeError("Trace missing or incomplete. Check the ID, tracing setting and retention.")

    require(len(roots) == 1 and roots[0]["name"].startswith("memora.api."), "Expected one API root.")
    if assistant:
        require(roots[0]["name"] == "memora.api.ask", "Expected an assistant trace.")
    for span in spans:
        require(base64.b64decode(span["traceId"]).hex() == trace_id, "Mismatched trace ID.")
        require(re.fullmatch(r"memora\.[a-z_.]+", span["name"]), "Unexpected span name.")
        allowed = {"http.response.status_code", "memora.stream.error_code", "memora.calls.truncated"}
        require(all(a["key"] in allowed for a in span.get("attributes", [])), "Unexpected attribute.")
        require(not span.get("events") and not span.get("status", {}).get("message"),
                "Unexpected event or error message.")
    for span in sorted(spans, key=lambda item: int(item["startTimeUnixNano"])):
        ms = (int(span["endTimeUnixNano"]) - int(span["startTimeUnixNano"])) / 1e6
        print(f'{span["name"]:<34} {ms:9.2f} ms')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trace_id", nargs="?", help="32 hex digits from X-Memora-Trace")
    parser.add_argument("--assistant", action="store_true", help="Require an Ask root and an assistant stage")
    parser.add_argument("--wait-tempo", action="store_true", help="Launcher readiness probe before Grafana starts")
    args = parser.parse_args()
    if args.trace_id is not None and not re.fullmatch(r"(?!0{32})[a-f0-9]{32}", args.trace_id):
        parser.error("Expected a nonzero 32-character lowercase trace ID.")
    if (args.assistant and not args.trace_id) or (args.wait_tempo and args.trace_id):
        parser.error("Use --assistant with one trace ID or --wait-tempo alone.")
    ready()
    if args.wait_tempo:
        return
    require(json.loads(fetch(GRAFANA + "/api/datasources/uid/memora-tempo/health"))["status"] == "OK",
            "Grafana cannot reach Tempo.")
    board = json.loads(fetch(GRAFANA + "/api/dashboards/uid/memora-trace"))
    meta = board["meta"]
    require(meta["provisioned"] and not meta["canEdit"] and not meta["canSave"],
            "Expected a read-only, provisioned dashboard.")
    require(any(panel["type"] == "traces" and panel["datasource"]["uid"] == "memora-tempo"
                for panel in board["dashboard"]["panels"]), "Trace viewer missing.")
    print("Tempo ready. Read-only Grafana trace viewer connected.")
    link = GRAFANA + meta["url"]
    if args.trace_id:
        verify_trace(args.trace_id, args.assistant)
        link += "?var-traceId=" + args.trace_id
    print(link)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, KeyError, ValueError) as error:
        sys.exit(f"Trace check failed. {error}")
