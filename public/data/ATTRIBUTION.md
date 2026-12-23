# OpenStreetMap base geography

`nyc-osm-base.geojson` contains a simplified derivative of OpenStreetMap data for the New York City fallback basemap.

- Data: © OpenStreetMap contributors.
- License: [Open Data Commons Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Source service: Overpass API via `overpass.openstreetmap.fr`.
- Extract date: 19 December 2026.
- Bounding box: `40.65,-74.05,40.85,-73.85` (south, west, north, east).
- Included ways: `motorway`, `trunk`, `primary`, `secondary`, `natural=water`, and `waterway=riverbank`.
- Transform: Douglas–Peucker simplification (0.00005 degrees for roads, 0.0001 for water), coordinates rounded to five decimal places, non-rendering tags removed.

Property markers, addresses, prices, and availability are simulated game data and are not OpenStreetMap data. The real-estate map now uses this local vector derivative without live raster tiles.

The Chelsea/SoHo/Tribeca 3D city module has a separate, more detailed local derivative and attribution notice in `city/ATTRIBUTION.md`.

Run `python3 scripts/build_osm_fallback.py` from the repository root to fetch and rebuild the fallback derivative. Run `python3 scripts/build_city_districts.py` to rebuild the city districts. Both scripts use only the Python standard library and are build-time tools, not gameplay services.
