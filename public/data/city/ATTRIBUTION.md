
The files in this directory are local derivatives of **© OpenStreetMap contributors**, licensed under the **Open Data Commons Open Database License (ODbL) 1.0**:

- `chelsea.json`, `greenwich.json`, `soho.json`, `tribeca.json`: district geometry, OSM node IDs, routable road attributes, building footprints, areas and named cultural POIs.
- `overview.geojson`: a deduplicated MapLibre overview of the same source data.
- `routing.json`: the offline four-district directed road-graph derivative, retaining OSM way/node IDs, geographic coordinates, road attributes and district membership.
- `index.json`: district metadata, counts, source timestamps and the exact build-time extract descriptions.

License: [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Attribution is also visible in the game UI. The geographic derivatives must remain associated with this notice and the ODbL terms when redistributed.

## Source and extract boundaries

Chelsea, SoHo and Tribeca were extracted at build time through **Overpass API**, `https://overpass-api.de/api/interpreter`. Greenwich Village was extracted through the standard **OpenStreetMap API 0.6 map endpoint**, `https://api.openstreetmap.org/api/0.6/map`, using 12 small, bounded map requests. The Greenwich requests cover a margin around the district, are cached locally and are merged by real OSM element ID. They are not runtime tile requests and are not an unlimited public-service dependency.

The game does not call Overpass, the OSM API, public OSM tile servers, Google Maps, Mapbox, Cesium ion or any commercial routing/geocoding service during gameplay. Exact OSM timestamps, generation timestamps and extract descriptions are stored in each district's `source` object.

| District | Bounding box `(south, west, north, east)` |
| --- | --- |
| Chelsea | `40.7395,-74.0075,40.7565,-73.9900` |
| Greenwich Village | `40.7295,-74.0110,40.7395,-73.9900` |
| SoHo | `40.7185,-74.0095,40.7295,-73.9965` |
| Tribeca | `40.7075,-74.0165,40.7185,-73.9965` |

The Greenwich tile margin is `40.7280,-74.0110,40.7410,-73.9900`, divided into tiles of at most `0.004` degrees latitude by `0.008` degrees longitude. The derived `greenwich.json` is checked into the repository; the raw XML cache is intentionally not required by the game.

The extracts retain roads classified as motorway/trunk/primary/secondary/tertiary/residential/unclassified/living_street/pedestrian/service and their links, building ways, water/riverbank ways, parks/pitches/grass/forest/recreation areas, and named museum/gallery/attraction/artwork/arts-centre/theatre/art-shop POIs. Unnamed POIs and non-road `highway` tags such as elevators are excluded from the road graph. The same cultural-POI filter is applied to the API tiles and the earlier Overpass derivatives.

## Offline four-district routing derivative

`routing.json` is derived exclusively from the checked-in `chelsea.json`, `greenwich.json`, `soho.json` and `tribeca.json` files by `scripts/build_city_routing.py`. The builder performs no network request. It merges roads and nodes by their real OSM identifiers, uses the existing SoHo local projection, and assigns shared nodes using the three geographic boundaries:

- Chelsea–Greenwich Village at latitude `40.7395`;
- Greenwich Village–SoHo at latitude `40.7295`;
- SoHo–Tribeca at latitude `40.7185`.

The current derivative contains **17,703 routing nodes**, **3,160 roads**, **872 shared nodes** and **149 unique shared roads**. Pairwise shared-road counts are **56 Chelsea–Greenwich**, **70 Greenwich–SoHo** and **23 SoHo–Tribeca**. These are real shared OSM ways, not synthesized connectors.

Verified A* center-to-center journeys include Chelsea–SoHo in both directions through Greenwich Village and the preserved SoHo–Tribeca route in both directions. The SoHo–Tribeca forward route remains approximately `1,088.36 m` and `181.69 s`, matching the previous derivative. Route progress, district membership used by the game, fares and vehicle state are separate simulated game data.

The operational road corridor is **Chelsea → Greenwich Village → SoHo → Tribeca**, including reverse travel. Taxi, chauffeur and validated personal driving can use it. Automatic personal-vehicle transfer remains same-district only. Meatpacking District, Lower Manhattan, Brooklyn and other neighborhoods are not connected in this increment; no straight-line route, synthetic link district or fabricated road is generated. NPC traffic remains a local per-district simulation rather than a single citywide simulation.

## Transformations and simulated content

- Coordinates are rounded and projected from longitude/latitude into local metre-based X/Z coordinates using the projection metadata in each file. Original longitude/latitude values are retained for MapLibre and destination snapping.
- Road edges retain OSM way/node references, names, highway class, one-way direction, access, lanes, maximum speed, service, bridge, tunnel and layer tags when available.
- Building height uses `height` or `building:levels` when present. Missing heights are deterministic estimates based on building type and OSM ID; they are **not represented as surveyed heights**. The renderer clamps displayed heights to 320 metres for performance and camera framing. Facade colors, roof details, windows, cornices, water towers, street furniture and other rendering details are original procedural interpretations.
- The overview is deduplicated by OSM feature ID across overlapping district boundaries.
- Property markers, addresses, prices, availability, game destinations and all management/economic state are simulated game data, not OpenStreetMap facts. Real cultural POI names and positions come from OSM. Professional NPC/auction locations are deterministic game placements anchored to OSM building centroids, not real addresses. Existing professional directory assignments retain their legacy Chelsea/SoHo/Tribeca mapping so adding Greenwich does not remap saved NPC destinations; Greenwich includes its real OSM POIs and local procedural restoration/meeting services. External venue and NPC interiors are original procedural interpretations, not OSM floor plans or faithful reproductions; owned-gallery plans and management entities come from the local save database.

No third-party 3D models, image textures, paid assets or runtime map services were introduced for this module. The rendering code and procedural geometry are separate from the ODbL geographic data. Library notices are collected in `THIRD_PARTY_NOTICES.md` at the repository root.

## Rebuild

From the repository root, with network access and Python 3:

```bash
python3 scripts/build_city_districts.py
```

The script writes raw responses to `/tmp/art-gallery-tycoon-city-raw` and derived assets to `public/data/city`. Chelsea, SoHo and Tribeca use the existing Overpass build path; Greenwich uses the limited, cached OSM API tile path. To rebuild Greenwich alone with a separate cache:

```bash
python3 scripts/build_city_districts.py --only greenwich --cache-dir /tmp/agt-phase7-osm
```

To rebuild without network from previously saved raw JSON responses:

```bash
python3 scripts/build_city_districts.py --source-dir /tmp/art-gallery-tycoon-city-raw
```

Use `--only chelsea`, `--only greenwich`, `--only soho` or `--only tribeca` for a single district. Remove the relevant cache before intentionally refreshing an extract. The script uses only the Python standard library. Public service capacity errors are retried with backoff; no public service is used as a runtime gameplay dependency.

Rebuild the unified routing derivative offline, without Overpass, the OSM API or any other network service:

```bash
python3 scripts/build_city_routing.py
```

This second script also uses only the Python standard library and reads only the four checked-in district JSON files.
