# New York city module — OpenStreetMap derivatives

The files in this directory are local derivatives of **© OpenStreetMap contributors**, licensed under the **Open Data Commons Open Database License (ODbL) 1.0**:

- `chelsea.json`, `soho.json`, `tribeca.json`: district geometry, OSM node IDs, routable road attributes, building footprints, areas and named cultural POIs.
- `overview.geojson`: a deduplicated MapLibre overview of the same source data.
- `index.json`: district metadata, counts, source timestamps and the exact Overpass queries used for the extracts.

License: [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Attribution is also visible in the game UI. The geographic derivatives must remain associated with this notice and the ODbL terms when redistributed.

## Source and extract boundaries

Source service: **Overpass API**, `https://overpass-api.de/api/interpreter`, used only while building the local assets. The game does not call Overpass, public OSM tile servers, Google Maps, Mapbox, Cesium ion or any commercial routing/geocoding service during gameplay.

Extract date: **23 December 2026**. Exact OSM timestamps and generation timestamps are stored in each district's `source` object.

| District | Bounding box `(south, west, north, east)` |
| --- | --- |
| Chelsea | `40.7395,-74.0075,40.7565,-73.9900` |
| SoHo | `40.7185,-74.0095,40.7295,-73.9965` |
| Tribeca | `40.7075,-74.0165,40.7185,-73.9965` |

The queries retain roads classified as motorway/trunk/primary/secondary/tertiary/residential/unclassified/living_street/pedestrian/service and their links, building ways, water/riverbank ways, parks/pitches/grass/forest/recreation areas, and named museum/gallery/attraction/artwork/arts-centre/theatre/art-shop POIs. Unnamed POIs and non-road `highway` tags such as elevators are excluded from the road graph.

## Transformations and simulated content

- Coordinates are rounded and projected from longitude/latitude into local metre-based X/Z coordinates using the projection metadata in each file. Original longitude/latitude values are retained for MapLibre and destination snapping.
- Road edges retain OSM way/node references, names, highway class, one-way direction, access, lanes, maximum speed, service, bridge, tunnel and layer tags when available.
- Building height uses `height` or `building:levels` when present. Missing heights are deterministic estimates based on building type and OSM ID; they are **not represented as surveyed heights**. The Fase 1 renderer clamps displayed heights to 320 metres for performance and camera framing. Facade colors, roof details, windows, cornices, water towers, street furniture and other rendering details are original procedural interpretations.
- The overview is deduplicated by OSM feature ID across overlapping district boundaries.
- Property markers, addresses, prices, availability, game destinations and all management/economic state are simulated game data, not OpenStreetMap facts. Real cultural POI names and positions come from OSM. Professional NPC/auction locations are deterministic game placements anchored to OSM building centroids, not real addresses. External venue and NPC interiors are original procedural interpretations, not OSM floor plans or faithful reproductions; owned-gallery plans and management entities come from the local save database.

No third-party 3D models, image textures, paid assets or runtime map services were introduced for this module. The rendering code and procedural geometry are separate from the ODbL geographic data. Library notices are collected in `THIRD_PARTY_NOTICES.md` at the repository root.

## Rebuild

From the repository root, with network access and Python 3:

```bash
python3 scripts/build_city_districts.py
```

The script writes raw responses to `/tmp/art-gallery-tycoon-city-raw` and derived assets to `public/data/city`. To rebuild without network from previously saved raw responses:

```bash
python3 scripts/build_city_districts.py --source-dir /tmp/art-gallery-tycoon-city-raw
```

Use `--only chelsea`, `--only soho` or `--only tribeca` for a single district. The script uses only the Python standard library. Public Overpass capacity errors are retried with backoff; no public service is used as a runtime gameplay dependency.
