"""Rebuild the offline assets from public Natural Earth GeoJSON files (v5.1.2)."""
import argparse
import json
from pathlib import Path

base = Path(__file__).resolve().parents[1] / "memora-server/src/main/resources"
assets = base / "static/assets"


def load(folder, name):
    return json.loads((folder / (name + ".geojson")).read_text(encoding="utf-8"))["features"]


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def cities(source):
    rows = []
    labels = []
    for feature in sorted(source, key=lambda f: f["properties"]["SCALERANK"]):
        p = feature["properties"]
        x, y = feature["geometry"]["coordinates"][:2]
        rank = p["SCALERANK"]
        names = list(dict.fromkeys(p[k] for k in ("NAME_EN", "NAME", "NAME_ZH", "NAME_ZHT") if p.get(k)))
        area = ", ".join(dict.fromkeys(i for i in (p["ADM1NAME"], p["ADM0NAME"]) if i))
        values = [rank, area, f"{y:.5f}", f"{x:.5f}", *names]
        rows.append("\t".join(str(v).replace("\t", " ").replace("\n", " ").strip() for v in values))
        if rank < 7:
            labels.append(encode([round(x, 4), round(y, 4), names[0], p.get("NAME_ZH") or ""]))
    (base / "places").mkdir(exist_ok=True)
    (base / "places/cities.tsv").write_text("\n".join(rows) + "\n", encoding="utf-8")
    (assets / "cities.json").write_text("[\n" + ",\n".join(labels) + "\n]\n", encoding="utf-8")


def compact(values):
    if isinstance(values[0], list):
        return [compact(value) for value in values if value]
    return [round(value, 4) for value in values[:2]]


def basemap(folder):
    shapes = []
    for layer, filename in (("land", "ne_110m_land"), ("lake", "ne_50m_lakes"),
                            ("river", "ne_50m_rivers_lake_centerlines"),
                            ("boundary", "ne_50m_admin_0_boundary_lines_land")):
        for feature in load(folder, filename):
            g = feature["geometry"]
            if not g or not g.get("coordinates"):
                continue
            shapes.append(encode({"type": "Feature", "properties": {"kind": layer},
                                  "geometry": {"type": g["type"], "coordinates": compact(g["coordinates"])}}))
    data = '{"type":"FeatureCollection","features":[\n' + ",\n".join(shapes) + '\n]}\n'
    (assets / "land.json").write_text(data, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    cities(load(args.folder, "ne_10m_populated_places"))
    basemap(args.folder)
