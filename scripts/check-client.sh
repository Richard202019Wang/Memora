#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
for file in start*.sh scripts/*.sh; do
    sh -n "$file"
done
client=memora-server/src/main/resources/static
for file in "$client"/*.js "$client"/assets/*.js scripts/e2e/*.cjs; do
    [ -f "$file" ] || continue
    node --check "$file"
done
python3 - "$client" <<'PY'
import json
from html.parser import HTMLParser
from pathlib import Path
import sys
from xml.etree import ElementTree

static = Path(sys.argv[1])
class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if "id" in attrs:
            key = attrs["id"]
            assert key not in self.ids, f"Duplicate ID {key}"
            self.ids.add(key)
        for attribute in ("href", "src"):
            url = attrs.get(attribute, "")
            if url.startswith("/"):
                assert (static / url[1:]).is_file(), f"Missing static asset {url}"

Page().feed((static / "index.html").read_text())
for file in (static / "assets").glob("*.svg"):
    ElementTree.parse(file)
for icon in json.loads((static / "assets/app.webmanifest").read_text())["icons"]:
    data = (static / icon["src"][1:]).read_bytes()
    assert data.startswith(b"\x89PNG") and [int.from_bytes(data[i:i+4], "big") for i in (16, 20)] == [
        int(n) for n in icon["sizes"].split("x")], icon
print("Client asset and syntax checks passed.")
PY
