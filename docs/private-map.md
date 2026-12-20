# My notes, collections and nearby questions

## Phase 40 · Library sections

The signed-in web app opens on **My notes**. **Collections** shows items from connected services, including disconnected sources. Pick a provider there, or choose **All** for one timeline. File and text imports without a connector source stay with personal notes. Filters are applied by the server before cursor pagination.

![Collections in the web client with sample data](images/collection-shelf.png)

The scope belongs to the board. **Ask Memora** always searches both personal notes and collections for the signed-in user. Only the separate question form on the map limits retrieval to notes with a confirmed pin within a selected radius.

## Phase 41 · Local suggestions

The existing background organizer asks local Ollama for place names while it classifies an indexed note. The model returns strings. Memora accepts only literal spans of the note text and copies the surrounding evidence itself. The input is bounded to the title and an initial excerpt of indexed text (up to four chunks, 1,800 code points in total). It accepts up to eight suggestions per revision. A name near the end of a long document, a location visible only in an image or an implicit destination may be missed.

When the service is idle, the same worker processes indexed notes from earlier versions. It skips stale results after edits and preserves existing purposes, reminders and saved pins. The original connector import does not require a geocoding request or a new vision model. If Ollama is unavailable or background indexing is disabled, manual mapping still works.

1. Open a note or choose a suggested name in **My map → Review places**. The map shows the latest 20 suggestions for review. Individual notes also show their own candidates.
2. Check the quoted context. Select a proposed match or edit **Address or place** and choose **Find locally**. The model never generates map coordinates.
3. Choose **Save place** to confirm the position or **Save address** to keep the text for later. Repeat for other places in the same note. Dismissal applies to that note revision. Removing a place keeps the note. Deleting a note removes its places and unreviewed suggestions.

![Review before saving a pin, with synthetic data](images/place-suggestion.png)

## Phase 42 · Private map

Open **My map** on the board. Zoom, pan and tap a group to expand overlapping pins. Select a place to open the original note. The locally bundled MapLibre renderer loads on demand. A browser without WebGL can use a basic overview and the place list.

![Nearby collections and personal pins with fictional labels](images/private-map.png)

- Choose a radius, pan and select **Search this area**. **Near me** invokes the browser location permission only after a click. Location services depend on the device and browser. Search coordinates are sent in a POST body to your own Memora server.
- The nearby list shows confirmed points by straight-line distance. The circle is a visualization. The server makes the inclusion decision.
- The question form below the map uses those note IDs to limit the existing lexical and semantic retrieval before ranking. Whole-notebook feedback, cached answers and broad fallback scans cannot add unrelated notes to this search. Answers link to their supporting notes. A multi-place note can mention other destinations in its text. The radius applies to the note's pins, not every sentence.
- Normal AI search, classification and related notes continue to work across sources. AI can still miss relevant text. The nearby list remains available independently of model availability.

## Phase 43 · Save an address

Open any note and choose **Add to my map**. Enter a street address or business name. An optional short name makes the address easier to spot in a long list.

- **Save address** works even without a street map. Search the text in **My map** under **Not on the map yet**. Open the note and select the saved address to add a position. Until then it has no marker and cannot affect distance searches or nearby answers.
- **Find locally** checks your previously mapped names and addresses for an exact, case-insensitive match. It also checks the bundled cities and any regional reference data installed on the server. The top six candidates are offered for review. City centers are approximate. Street numbers and shops need coverage in the regional data or a previously confirmed match. For example, a regional entry for `22 Garden Avenue` can match `22 Garden Ave`.
- **Pick on map** opens a movable marker. Find a city in **Move map to**, zoom in, tap or drag to position the marker and choose **Use this spot**. Moving the map preserves the address text. Confirm the place to save it. WebGL is required for this picker. Switching on online street tiles adds visual detail only. Searching online is a separate action.
- **Use my location** is available on supported secure browsers after a click. Manual decimal coordinates are under **Advanced options**. Editing the address clears the old position in the form. Select a new match, choose **Keep saved position**, or save the revised address without a point. Editing just the short name keeps the position.

## Phase 44 · Online place search

No regional download is needed for an online search. In a note, open **Add to my map** or a suggested place. Enter a business name plus the city, or a street address. Choose **Search online**, compare the addresses and select the right branch. Use **Save place** to confirm. A street or city result can be approximate. Verify the point before saving. For an uncertain location you can still save just the address.

In **My map → Find by address**, choose a result to center the current radius on it and see nearby saves. This does not create a pin. The separate list filter searches your saved places. **Pick on map** also supports online lookup. For street imagery, explicitly enable **Online streets**.

![Two destinations at the same address, replayed from a public Photon query](images/place-online.png)

Location data [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via Photon.

### Provider choices and privacy

- **Find locally** and the Enter key use the local index. Typing, importing, classifying and opening suggestions make no provider requests. The client reads the current provider name from Memora. Only the **Search online** button sends the visible search text to that service via the server. Clear any sensitive details first. The provider sees the server's network address. Memora does not attach the note context, account details, or device location. There is no automatic retry or switch to another provider.
- Without a key, Memora uses [Photon by komoot](https://github.com/komoot/photon#demo-server) for very occasional personal searches. The demo service has no availability guarantee. Memora limits new external calls to one every five seconds and twelve per rolling 24 hours per running server. These are Memora's own safeguards. Avoid the demo for public or multi-instance deployments.
- For regular use, create a [Geoapify project](https://myprojects.geoapify.com/) on the [free plan](https://www.geoapify.com/pricing/) and set `MEMORA_GEOAPIFY_KEY` on the server. The [geocoding endpoint](https://apidocs.geoapify.com/docs/geocoding/) accepts business names and addresses. Memora limits this path to one remote call per second and 3,000 calls per rolling day per process. Provider quotas apply across all clients sharing a key. Keep the key private. Never add it to the front end, source control, or a screenshot.
- To turn off external place lookup, set `MEMORA_ONLINE_PLACES=false`. The street tile switch remains independent. Set options via the server environment or the ignored root `.env` for `start.sh` and restart Memora. In-memory counters reset on restart. Cached results are scoped to the signed-in account and reused for 30 minutes. Expired entries are discarded on the next lookup. Only saved selections become part of a note.
- Search data includes [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The optional Geoapify path is powered by [Geoapify](https://www.geoapify.com/) and can also include OpenAddresses and GeoNames. Coverage varies by area. For a chain, add the street or district to distinguish nearby branches.

### Offline and online detail

Local mode uses a bundled [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) overview, with land, rivers, lakes, boundaries and city labels. The gazetteer has 7,342 populated-place entries with available English and Chinese names. This is not a global business directory. The original SVG overview is retained for browsers without WebGL.

**Online streets** explicitly enables interactive [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) for this visit. The tile server sees the requested map region, browser network address and usual web headers. Notes, search terms, pin names and AI prompts are not included in tile URLs. Turning it off stops new tile requests. The app does not scrape tiles or prefetch an offline tile cache. The public service is best effort. Attribution is displayed while the layer is in use.

### Optional regional detail on the Mac

Use **only public reference data** you are entitled to use. Select a small area in [OpenStreetMap Export](https://www.openstreetmap.org/export) and save a standard uncompressed OSM XML file. From the repository root run

```sh
python3 scripts/import-osm.py /absolute/path/to/area.osm
```

Pass multiple files together to include several small areas. Each build replaces the reference pack in `~/.memora-maps/`. Restart the server to load its index. Change the server location with `memora.maps.directory`. These reference files are shared across signed-in accounts on that installation, outside the notebook database and its backups. Never use a private track or notebook export as map data.

The converter accepts XML up to 64 MiB per file, 25 MiB of final GeoJSON, 12 MiB of search entries and 100,000 rows. It reads nodes, named places, address tags, streets and simple closed building, leisure and water ways. It does not ingest PBF files or resolve complex multipolygons. It never contacts a geocoder or tile service. Polygon centers are approximate. The browser renders regional roads from zoom 10, buildings from 11 and local labels from 12. Coverage depends on the selected export. The application displays [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) for these layers.

### Database compatibility

Flyway V27 copies existing pins into the multi-pin table, retires the old table and queues place review. V28 adds a PostgreSQL work index and a GiST expression index if PostGIS is installed. V29 adds an address field. Coordinates may be absent together when an address is present. Back up before upgrading. Roll back the database and application together using the [recovery guide](backup.md).

The default pgvector installation computes spherical distance locally in Java. The optional [PostGIS](https://postgis.net/docs/ST_DWithin.html) path uses indexed geography proximity first and the same final distance cutoff. For example, a 5 km search can skip distant markers in PostgreSQL before Java computes the final distances. This only affects radius filtering. Address lookup and model inference are independent. Small collections can keep the default image.

For a new PostGIS installation or a separately tested upgrade, use the same Compose overlay throughout the installation. Set `COMPOSE_FILE=compose.yaml:compose.maps.yaml` in the local Docker Compose environment on macOS or Linux, including when starting Memora and verifying backups. Build the combined image before starting the database.

```sh
docker compose -f compose.yaml -f compose.maps.yaml build postgres
```

New databases created by this image enable PostGIS at initialization. On an existing **backed-up** installation already using the combined image, run the following one-time step against the intended database, then restart Memora for detection.

```sh
docker compose -f compose.yaml -f compose.maps.yaml exec -T postgres psql -U memora -d memora -v ON_ERROR_STOP=1 < docker/maps/init.sql
```

Continue using the combined image for that database, including recovery. A pgvector-only server cannot restore a database containing PostGIS objects.

### Reproducible checks and data

- `python3 scripts/test-map-import.py` checks a synthetic offline export. No network access is needed.
- `sh scripts/test-connectors-postgres.sh` uses a disposable database. After building the combined image, repeat with `MEMORA_TEST_POSTGIS=1`. Both paths check distance across the antimeridian, access scope, synthetic vector ranking and stale extraction.
- In `memora-server/`, `mvn verify` uses synthetic data. `MEMORA_TEST_PLACE_MODEL=1 mvn -Dtest=NoteOrganizerTests test` exercises the loopback model on seven synthetic samples. This is a smoke test, not an accuracy benchmark.
- With dependencies installed in `web/` and `connectors/`, run `node web/test/connectors.browser.cjs`. This uses a mock origin, fictional notes and simulated tile requests. Set `MEMORA_PREVIEWS` to a local output directory for screenshots.
- To regenerate the public-domain data, run `python3 scripts/prepare-map-data.py /path/to/natural-earth-vector/geojson` with [Natural Earth v5.1.2](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson). MapLibre, Supercluster and KDBush notices are copied with the web build.
