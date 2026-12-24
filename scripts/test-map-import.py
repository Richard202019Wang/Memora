"""Build small offline reference packs from synthetic OSM, never from a user profile."""
from pathlib import Path
import json
import runpy
import tempfile
import unittest

build = runpy.run_path(str(Path(__file__).with_name("import-osm.py")))["build"]


class OfflineRegion(unittest.TestCase):
    def test_search_and_display_stay_on_the_same_coordinates(self):
        with tempfile.TemporaryDirectory() as root:
            area = Path(root)
            osm = area / "fixture.osm"
            osm.write_text("""<osm version="0.6">
              <node id="1" lat="32.0" lon="145.1">
                <tag k="name" v="Sample House"/><tag k="name:zh" v="示例小屋"/>
                <tag k="addr:housenumber" v="22"/><tag k="addr:street" v="Garden Avenue"/>
              </node>
              <node id="2" lat="32.001" lon="145.1">
                <tag k="addr:full" v="例市花园路12号"/>
              </node>
              <node id="3" lat="32.001" lon="145.101"/>
              <way id="4"><nd ref="1"/><nd ref="2"/><tag k="highway" v="residential"/></way>
              <way id="5"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="1"/><tag k="building" v="yes"/></way>
            </osm>""")
            build([osm], area)
            search = (area / "places.tsv").read_text()
            self.assertIn("示例小屋", search)
            self.assertIn("22 Garden Avenue", search)
            self.assertIn("例市花园路12号", search)
            features = json.loads((area / "region.geojson").read_text())["features"]
            self.assertEqual([f["properties"]["kind"] for f in features], ["point", "road", "building"])
            self.assertEqual(features[0]["geometry"]["coordinates"], [145.1, 32.0])
            for bad in ('<!DOCTYPE osm><osm/>', '<osm><node id="4" lat="91" lon="0"/></osm>'):
                osm.write_text(bad)
                with self.assertRaises(ValueError):
                    build([osm], area)
            self.assertEqual((area / "places.tsv").read_text(), search)


if __name__ == "__main__":
    unittest.main()
