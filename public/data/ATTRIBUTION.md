# OpenStreetMap base geography

`nyc-osm-base.geojson` contains a simplified derivative of OpenStreetMap data for the New York City fallback basemap.

- Data: © OpenStreetMap contributors.
- License: [Open Data Commons Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Source service: Overpass API via `overpass.openstreetmap.fr`.
- Extract date: 19 December 2026.
- Bounding box: `40.65,-74.05,40.85,-73.85` (south, west, north, east).
- Included ways: `motorway`, `trunk`, `primary`, `secondary`, `natural=water`, and `waterway=riverbank`.
- Transform: Douglas–Peucker simplification (0.00005 degrees for roads, 0.0001 for water), coordinates rounded to five decimal places, non-rendering tags removed.

The live raster tiles also use © OpenStreetMap contributors. Property markers, addresses, prices, and availability are simulated game data and are not OpenStreetMap data.

Run `python3 scripts/build_osm_fallback.py` from the repository root to fetch and rebuild the derivative. The script uses only the Python standard library.
