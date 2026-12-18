"""Build an optional, shared offline street layer and place index from a small OSM XML export."""
import argparse
import json
import math
import os
from pathlib import Path
import tempfile
from xml.etree import ElementTree as ET


def clean(value):
    return " ".join(value.split())[:120]


def parse(path):
    if path.stat().st_size > 64 * 1024 * 1024:
        raise ValueError("Choose a smaller area (up to 64 MiB of uncompressed OSM XML).")
    data = path.read_bytes().decode("utf-8-sig")
    if "<!DOCTYPE" in data.upper() or "<!ENTITY" in data.upper():
        raise ValueError("Only ordinary OSM XML exports are accepted.")
    root = ET.fromstring(data)
    if root.tag != "osm":
        raise ValueError("Expected an OpenStreetMap XML export.")
    nodes, rows, features = {}, [], []

    def index(tags, x, y):
        def field(key):
            return clean(tags.get("addr:" + key, ""))

        street = field("street") or field("place")
        short = clean(field("housenumber") + " " + street)
        parts = (short, field("city"), field("state"), field("postcode"), field("country"))
        area = field("full") or " ".join(part for part in parts if part)[:240]
        names = [clean(tags.get(k, "")) for k in ("name", "name:en", "name:zh", "alt_name")]
        if street:
            names.extend([short, clean(short + " " + field("city")),
                          clean(field("city") + street + field("housenumber"))])
        if area and (street or field("full")):
            names.append(clean(area))
        names = list(dict.fromkeys(n for n in names if n))
        if names:
            rows.append("\t".join(["-1", area, str(y), str(x), *names]))
        return names[0] if names else ""

    def tags_of(el):
        return {tag.get("k"): tag.get("v", "") for tag in el.findall("tag")}

    def feature(kind, shape, coords, name):
        features.append({"type": "Feature", "properties": {"kind": kind, "name": name},
                         "geometry": {"type": shape, "coordinates": coords}})

    for node in root.findall("node"):
        x, y = float(node.get("lon")), float(node.get("lat"))
        if not (math.isfinite(x) and math.isfinite(y) and abs(x) <= 180 and abs(y) <= 90):
            raise ValueError("Invalid coordinates")
        nodes[node.get("id")] = [x, y]
        tags = tags_of(node)
        if tags:
            name = index(tags, x, y)
            if name and "name" in tags:
                feature("point", "Point", [x, y], name)
    for way in root.findall("way"):
        tags = tags_of(way)
        coords = [nodes.get(n.get("ref")) for n in way.findall("nd")]
        if len(coords) < 2 or None in coords:
            continue
        if "highway" in tags:
            feature("road", "LineString", coords, clean(tags.get("name", "")))
        elif len(coords) >= 4 and coords[0] == coords[-1]:
            if "building" in tags:
                feature("building", "Polygon", [coords], clean(tags.get("name", "")))
            elif tags.get("natural") == "water":
                feature("water", "Polygon", [coords], "")
            elif "leisure" in tags:
                feature("park", "Polygon", [coords], "")
            # A polygon centroid is only a review candidate, never an automatically saved pin.
            x, y = [round(sum(axis)/len(axis), 7) for axis in zip(*coords[:-1])]
            name = index(tags, x, y)
            if name and "name" in tags:
                feature("point", "Point", [x, y], name)
    if not features and not rows:
        raise ValueError("No map features found")
    return features, rows


def build(paths, folder):
    features, rows = [], []
    for path in paths:
        objects, entries = parse(path)
        features.extend(objects)
        rows.extend(entries)
    files = {"region.geojson": json.dumps({"type": "FeatureCollection", "features": features},
                                           ensure_ascii=False, separators=(",", ":")).encode(),
             "places.tsv": ("\n".join(dict.fromkeys(rows)) + "\n").encode()}
    if (len(files["region.geojson"]) > 25 * 1024 * 1024 or len(files["places.tsv"]) > 12 * 1024 * 1024
            or len(rows) > 100000):
        raise ValueError("Map exceeds the local budget. Export a smaller region.")
    folder.mkdir(exist_ok=True, parents=True, mode=0o700)
    for name, data in files.items():
        with tempfile.NamedTemporaryFile(dir=folder, delete=False) as f:
            f.write(data)
        os.replace(f.name, folder / name)
    print(f"Prepared {len(features)} map features and {len(rows)} search entries. Restart Memora to load the index.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--folder", type=Path, default=Path.home() / ".memora-maps")
    args = parser.parse_args()
    build(args.files, args.folder)
