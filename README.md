# Art Gallery Tycoon — New York

**Foundation release v0.1 + New York 3D Fasi 1–7 — playable vertical slices, not the complete commercial game.**

A persistent, full-stack art-gallery management simulator with a real relational database, deterministic weekly simulation, a real New York map, a paginated 10,240-artwork catalog, market transactions, auctions, staff and installations, conservation incidents, opening schedules, ticketed events, and Three.js gallery/city viewers. The interface is Italian, desktop-first, responsive, and uses an anthracite/ivory/champagne art-direction system.

## Implemented and playable

- Multiple independent saves: create, open, delete, automatic persistence, and full JSON backup download.
- Sandbox configuration: gallery/owner identity, monogram, accent, philosophy, specialization, capital, reputation, start date, and saved seed.
- Deterministic initial world per save:
  - 30 simulated properties in 15 real NYC neighborhoods;
  - 1,000 explicitly fictional artists;
  - 10,000 fictional artworks with unique full and base titles, 42 themes, 16 movements, and original deterministic SVG images across 11 procedural subject families;
  - 355 low-cost **Serigrafie e litografie** in 4 numbered editions (130, 75, 50 and 100 copies): non-unique works sharing the same matrix and image, each labeled "Esemplare n° X di Y" in catalog, market and detail view, with accessible prices;
  - 240 real Met Open Access records with local images and source/license metadata: 60 photographs, 60 sculptures, 50 paintings, 30 prints, 20 drawings, and 20 design objects;
  - 1,000 collectors and 40 competitor galleries;
  - 24 timed auctions, automatically restocked after every weekly settlement so the active calendar never runs empty.
- MapLibre real-estate map using a local vector OSM derivative containing 13,490 real road/water features, with no live tile dependency. Geography is real; addresses, prices, and availability are simulated and labeled as such. Stable hit targets and move-end anti-collision offsets keep overlapping properties selectable without hover movement.
- **New York 3D Fase 1–7** in the Map page: an offline MapLibre overview plus explorable Three.js districts for Chelsea, Greenwich Village, SoHo and Tribeca. Real OSM road/node topology and building footprints drive batched procedural geometry, with varied facades, windows, setbacks, cornices, water towers, storefronts, sidewalks, crossings, trees, lamps and parks. Four camera modes (top, isometric, free and cinematic), WASD/arrow movement, zoom, destination search/filtering, clickable markers and road-access inspection are operational. District datasets load independently.
- **New York 3D Fase 2 — automobile personale:** a persistent garage with seven fictional vehicle models, atomic purchases recorded in the ledger, active-vehicle selection and residual values included in net worth. Original procedural 3D body styles, progressive acceleration, braking, reverse, speed-sensitive steering, handbrake, wheel animation, building/road/bounds collisions, curbside parking, chase/cockpit cameras, horn, keyboard/touch controls and safe road recovery are operational. District, position, heading, active vehicle and parking state persist in SQLite without writing every frame.
- **New York 3D Fase 3 — navigazione e trasporti:** directed A* routes use real OSM road geometry and routable access nodes, with distance, duration, turn instructions and the same route highlighted in MapLibre and Three.js. Yellow taxis, private chauffeurs and automatic transfers in the active personal car follow road waypoints with chase/cockpit/cinematic/top cameras, waiting approach, skip and cancellation. Prices are computed and charged atomically on the server, transport time advances the city clock, and trips, progress, destinations and appointment arrivals persist in SQLite and JSON backup. Agenda destinations can be assigned from local district data and opened directly in the city.
- **New York 3D Fase 4 — città viva:** directed NPC traffic follows the local OSM graph with right-hand lanes, turns, car following, pedestrian yielding and two-axis traffic lights. Instanced vehicles and articulated pedestrians use distance zones and quality caps; density responds to time, weekday, district, weather and events. Deterministic local weather, day/night lighting, wet roads, precipitation, dynamic vehicle obstacles and a persistent absolute city timeline are integrated with driving, transport and saves. No live map, traffic or weather service is contacted.
- **New York 3D Fase 5 — destinazioni e interni:** professional directories link real save entities to city destinations. Owned galleries open their persistent plan; user events reuse the existing 3D simulation; artist studios support persistent weekly visits and portfolio purchases; collectors use real relationship memories and conversations; auctions use real bids/reservations; restoration uses the existing conservation ledger. Map previews never unlock those actions: a completed transport or personal-vehicle proximity is required. Supported destinations can also create real Agenda appointments with validated experience metadata. External OSM/NPC interiors and decorative artworks are explicitly procedural and have no economic effect.
- **New York 3D Fase 7 — Greenwich Village e corridoio Chelsea–SoHo:** a real offline directed graph joins Chelsea, Greenwich Village, SoHo and Tribeca by OSM way/node ID. District-aware A* navigation, taxi and chauffeur trips, validated personal-driving boundary crossings, local projections, persistent progress/current district and arrival/reload recovery are operational in both directions. Automatic personal-vehicle transfer remains same-district only; Meatpacking, Lower Manhattan, Brooklyn and other neighborhoods are not connected.
- Property purchase or rent with atomic cash checks, deposits, first month, recurring costs every four weeks, and net-worth updates. The Dashboard headquarters selector and the 3D viewer share the same selected property across multiple owned or rented galleries.
- A dedicated persistent plan for every acquired property: `gallery_floors` and `gallery_rooms` store every floor, room, dimension, function, and exhibition capacity. `artwork_placements` persists each artwork’s floor/room/slot and supports validated moves between floors and rooms. From the gallery page every artwork can be placed in a chosen room, moved, or removed back to inventory (the automatic assignment respects the manual choice); orphaned placements are repaired automatically. The same plan drives the 2D SVG plan and the Three.js scene, with all-floor exploded and single-floor views.
- Installations have persistent floor/room positions and real footprints. Cafés, VIP lounges, event spaces, security and conservation systems appear in 2D/3D, reduce effective exhibition capacity, and cannot overlap artworks or other structures. Structures marked "Da collocare" (including legacy ones) are repaired automatically when space is available and can always be placed or moved from the gallery page with floor/room selectors. Selling, lending, restoring or stealing an artwork releases its slot automatically.
- Catalog and artist search, filters, sorting, pagination, artwork details, technical/provenance data, and valuation history. Photography and sculpture categories use real museum photographs/objects, not procedural drawings. Every artwork always has an image: if a museum asset is missing, the API serves a procedural SVG fallback instead of an error.
- Operations module with 24 persistent candidates across 12 roles, hiring/dismissal, salaries, 13 installable areas/systems, activation controls, recurring maintenance, service revenue, and measurable sales/security/conservation effects. Every purchase lets the player choose both the property and a real floor from its persistent plan.
- Original generative game soundtrack built with Web Audio, with persistent enable/volume controls and no external music service. The purchasable **Filodiffusione** installation unlocks per-gallery diffusion with Classical, New age, Pop, Techno, Jazz and Ambient genres; disabling the installation also stops the gallery audio.
- Deterministic production careers for fictional living artists: emerging artists create new works every 4 weeks and other living fictional artists every 8 weeks, with staggered schedules, productivity-based output, valuations, procedural images, market listings and studio portfolios. Real people and deceased artists are never assigned invented new works.
- Events & schedules module with per-property opening days/hours, ordinary ticket pricing, opening-dependent utilities and staffing multipliers, weekly visitors, and ticket revenue. Future events support five formats, food and quality choices, white/red varietals, wine/cocktail/champagne/soft-drink qualities, live server quotes, paid planning, attendance, revenue, reputation, popularity and same-week sales bonuses.
- Deterministic damage and theft, condition/value changes, paid restoration with completion weeks, stolen-art inventory exclusion, and paid recovery attempts influenced by security. Reports include services, incidents, and completed restorations.
- Market desk purchases, player listings/unlistings, autonomous collector purchases, competitor market activity, bids, counterbids, auction settlement, and unpaid-lot fallback.
- Weekly simulation for 1, 4, or 12 weeks plus automatic advance: valuations, category indices, artist reputation, payroll, opening-dependent property costs, installation costs, visitors, ordinary tickets, scheduled events, service revenue, conservation incidents, restorations, sales, news, and detailed reports.
- Financial dashboard separating cash, theoretical artwork value, real estate, debt, transactions, and recurring obligations.
- Three.js viewer derived from the persistent property plan, actual owned artworks and installation footprints, with orbit/zoom, top view, cutaway walls, room labels, furniture, stairs, frames, lights, and persistent quality settings. A first-person walkthrough supports WASD/arrows, running, floor changes and collisions. Staff, curators and event visitors use articulated human rigs with varied faces, hair, clothing and walking/idle animation; detailed rigs are used for staff and optimized rigs for crowds. Museum photographs and sculptures use their real local JPEG textures, including texture-on-pedestal presentation for sculptures and explicit loading-error reporting. Up to 48 artworks are placed according to effective room capacity.
- Local hero image, 240 museum JPEGs, and local DM Sans/Italiana fonts; no runtime font or artwork-image CDN is required.

## New York 3D — Fasi 1–7

Open **Mappa di New York → Città 3D · Fase 7**. The general map uses `public/data/city/overview.geojson`; selecting a district fetches its own JSON file. The four connected districts also load the connected destination catalog and the local `routing.json` graph. The current district derivatives contain:

| District | Buildings | Roads | Named cultural POIs |
| --- | ---: | ---: | ---: |
| Chelsea | 2,747 | 702 | 161 |
| Greenwich Village | 3,939 | 642 | 35 |
| SoHo | 1,769 | 459 | 57 |
| Tribeca | 1,512 | 1,506 | 71 |

The 3D view supports drag/orbit, wheel/pinch zoom, WASD/arrows, Shift for faster movement, `C` to cycle cameras, `R` to reset, and on-screen camera/zoom controls. `RoadNetworkManager` preserves directed OSM edges and `RoutePlanner` implements A* for driving/walking with access restrictions; Fase 3 adds routable access selection, route highlighting and turn-by-turn instructions. Renderer draw calls, triangles and geometry counts are visible in the viewport.

**Still not operational:** faithful interiors and full professional experiences at every destination, Meatpacking District/Lower Manhattan/Brooklyn, routing to those other neighborhoods, citywide NPC continuity and final commercial-quality art direction. Fase 7 connects Chelsea → Greenwich Village → SoHo → Tribeca in both directions; it does not claim a complete citywide digital twin. Fasi 4–5 are bounded living-city and destination layers, not full traffic engineering, pedestrian AI or a surveyed digital twin. Buildings without explicit height tags use deterministic estimates and displayed heights are capped at 320 metres.

The city code is split into `client/lib/city/` (data, geometry batch, district geometry, road graph, A*, navigation, professional destination mapping, procedural interior view-models, vehicle physics/collisions/models, validated district transitions, transport follower, traffic/pedestrian/light/weather simulations and world/city-life managers) and `client/components/city/` (React experience, strategic map, garage, destination picker, transport UI and separate destination experiences). `shared/city.ts`, `shared/vehicle.ts`, `shared/transport.ts` and `shared/city-life.ts` contain the data contracts and deterministic rules. Fase 2 adds `city_vehicles`, Fase 3 adds `city_transports`, and Fase 4 adds the `city_day_offset` save field plus the validated city-time endpoint. Fase 5 reuses the existing gallery, studio, relationship, auction, event, conservation and appointment tables; Fase 7 extends the existing JSON contracts without adding a parallel management database.

### Fase 2 operative perimeter and limits

Open **Mappa di New York → Città 3D · Fase 7 → Garage**. Buy and activate a vehicle, then choose **Guida · E**. On foot, exploration cameras and destination markers remain unchanged. While driving, `W`/`S` control accelerator and brake/reverse, `A`/`D` steer, Space applies the handbrake, `C` changes chase/cockpit/cinematic/top cameras, `P` toggles legal parking, `H` sounds the horn, `E` exits when safely parked, and `R` recovers the vehicle to a valid road position. On-screen pointer controls provide the same driving functions on touch devices.

The driving model is a deterministic bicycle model with drag, mass/traction factors and speed-sensitive steering; it is not a full rigid-body or wheel-by-wheel suspension simulation. Collisions use the real building footprints and road widths in a spatial grid, with substeps to reduce tunnelling. Only ground-level driveable OSM edges are currently enabled: bridges, tunnels and layered road segments are excluded. Fase 4 adds dynamic vehicle-to-vehicle and vehicle-to-pedestrian obstacle checks; dynamic impacts retain the previous safe position rather than leaving the car inside an obstacle.

Parking is allowed in OSM `parking_aisle`/service areas and at eligible curbside positions; it does not reserve a space or charge fees. Consumption, insurance and maintenance figures are catalog specifications, not yet recurring simulation costs. The garage shows the active vehicle in the real 3D district rather than a separate showroom. Position is saved on purchase, parking, exit, reset, district changes and after at least 8 metres of movement following a 5-second interval; speed is deliberately reset to zero on reload.

### Fase 3 operative perimeter and limits

Open **Mappa di New York → Città 3D · Fase 7**, select a district and then a destination. The navigator chooses the saved active-vehicle position when available, then an owned property in the district, or the district center as fallback. `RoutePlanner` evaluates multiple routable start/end accesses, excluding isolated building nodes and respecting direction, access and road class. `navigation.ts` converts the A* result into cumulative road points and turn instructions; `CityStrategicMap` and `CityWorldManager` render the same geometry.

- **Taxi:** original yellow vehicle with roof sign, 8-second real-time approach along the first road segment, 5 simulated waiting minutes, road-following trip and fare recorded as `transport` in the ledger.
- **Chauffeur:** 12-second approach, 10 simulated waiting minutes and a deterministic choice among three representation models. Cancellation while waiting refunds the fare; cancellation after departure does not.
- **Automatic transfer:** requires an active personal vehicle with a saved position in the same district. It uses that vehicle's model and color, charges no service fee and writes the final road position back to `city_vehicles` as parked.
- **Simulation:** road animation is compressed 8× for playability, while displayed speed and simulated duration remain separate. Waiting and travel advance `saves.city_time_minutes` and, across midnight, `saves.city_day_offset`; each weekly turn resets the city clock to 09:00 and day offset to zero. Fares are simulated: taxi = 3.50 USD + 2.20/km + 0.45/min; chauffeur = 45 USD + 4.80/km + 0.90/min.
- **Continuity:** `city_transports` stores mode, status, origin, destination, route, price, progress and position. Progress is written at limited intervals (6 seconds or 45 metres), not every frame. Leaving for Agenda or Messages pauses local animation; **Riprendi** reloads the stored route and resumes without charging again. Backup and delete cascade include transport rows.
- **Agenda:** appointments store `destination_json`, `travel_status` and `arrived_at`. Arrival is persistent and visible in Agenda. Fase 5 preserves typed experience links in the same JSON and opens the destination experience after arrival; the professional outcome still completes through the existing weekly simulation rather than being marked done by entry alone.

**Current limits:** automatic personal-vehicle transfer operates only within the same district. Fase 7 adds taxi, chauffeur, navigation and validated personal driving across Chelsea, Greenwich Village, SoHo and Tribeca; Brooklyn and the other remaining neighborhoods are not connected. Service vehicles follow road waypoints with simplified kinematic movement and obstacle slowing, not the full personal-vehicle physics. There is no live external taxi dispatch; NPC traffic, signals and weather are local game simulations. Waiting times, fares and the city clock are game mechanisms, not real-world predictions.

### Fase 4 operative perimeter and limits

- **Traffic:** `TrafficSimulation` spawns taxis, cars, SUVs, vans, buses and service vehicles on directed OSM edges, keeps right-hand lane offsets, chooses non-reverse turns, follows other vehicles, yields to pedestrians and stops for red/yellow signals. `TrafficManager` renders shared instanced geometry with distinct proportions. `TrafficLightManager` shows two signal heads per intersection on a deterministic 40-second cycle; pedestrians receive walk time only during the all-red interval.
- **Pedestrians:** `PedestrianSimulation` uses road-side paths, small coherent groups, pauses, signal/gap checks and crossings. Vehicles receive pedestrian obstacles and pedestrians check approaching vehicles before starting a crossing. This is lightweight rule-based behaviour, not a full social-force or navigation-mesh AI.
- **Zones and caps:** near is ≤150 m with full updates, middle is 150–400 m with reduced update frequency, and far is >400 m with hidden/recycled actors. High/medium/low quality caps are 24/16/8 vehicles, 36/24/14 pedestrians and 18/12/8 signalized intersections. Inactive actors are reused when density rises again, so oscillation cannot grow arrays beyond the caps.
- **Weather and lighting:** `WeatherManager` deterministically selects clear, cloudy, rain, heavy rain, fog or snow in 180-minute blocks from save seed, week, district and absolute time. It changes sky, sun/hemisphere light, fog, precipitation, road roughness/metalness, ground colour, night windows and street lights. Rain/snow modify grip, maximum speed and visibility; player and transport headlights/taillights respond to night. NPC light detail is intentionally simplified.
- **Clock and continuity:** exploration advances two game minutes per wall-clock second. Integer deltas are flushed at limited intervals and on `pagehide` with keepalive; failed deltas are requeued. Transport waiting/travel minutes are applied once from successful API mutations, including resume and out-of-order response protection. `cityDayOffset` preserves day rollover while the HUD continues to show normalized `HH:MM`; weekly simulation resets both fields.
- **Boundaries:** Chelsea, Greenwich Village, SoHo and Tribeca currently have local datasets and independent NPC simulation graphs. Fase 7 connects player routing, taxi/chauffeur travel and personal driving across those four districts; NPC traffic does not become a single citywide simulation. There is no live traffic feed or external weather provider. Fase 5 adds the bounded destination experiences documented below, not universal artist/collector/museum interactions. The city is a stylized procedural game environment, not a commercial-quality digital twin.

### Fase 5 operative perimeter and limits

Open **Mappa di New York → Città 3D · Fase 7**, select a district and choose a professional or cultural destination. The directory aggregates the existing artists, relationships, active auctions, events and player-property APIs; it does not duplicate their server logic. The first 48 catalog artists plus relationship artists are candidates, with deterministic per-district caps of 18 studios, 12 collectors and 8 active auctions. Artist/collector/auction positions are simulated and deterministically anchored to real OSM building centroids. User events use the actual acquired property coordinates.

- **Preview versus arrival:** every supported destination can be inspected from the map, but the preview clearly disables city-based visits, conversations, bids and restoration. A completed taxi/chauffeur/automatic trip unlocks its destination; the latest completed trip is available from `/transport/last-arrival` after reload. Driving a personal vehicle within 60 metres also unlocks the nearest supported destination, using the same persisted vehicle position after reload. Owned galleries are always enterable. There is still no pedestrian avatar or foot-proximity system.
- **Owned galleries:** the entrance loads the real `GalleryPlan` for the correct `playerPropertyId`, including persistent floors, placements, installations and staff, in the existing orbit/first-person `GalleryScene`.
- **Events:** destinations linked to real user events open the existing `EventSimulationModal`, with its real rooms, artworks, visitors, catering and report. No new event outcome is invented by the city layer.
- **Artist studios:** arrival enables the existing once-per-week studio visit, relationship memory and portfolio generation. Portfolio purchases use the existing price/cash/inventory/ledger mutation and cannot be repeated for an acquired work.
- **Collectors:** the room and its decorative compositions are indicative and do not represent NPC inventory. Profile, affinity, trust, notes, conversations, replies and any resulting appointment use the persistent relationship APIs.
- **Auctions:** the lot and bidding room use the real active auction. Bids retain server-side minimum, cash and competing-reservation checks, autonomous counterbids and settlement; merely bidding does not debit cash.
- **Restoration:** the procedural lab lists real conservation inventory and reuses the same quote formula and restore API as Operations, including operational discounts, cash, condition and completion weeks.
- **OSM museums/galleries/venues and meeting rooms:** interiors and decorative compositions are original procedural view-models, not faithful venue plans or external collections. They cannot generate visits, loans, sales, reports or other economic effects. Their supported administrative action is a real Agenda appointment.
- **Agenda and continuity:** `CityDestination.experience` is allowlisted and validated by `parseTransportDestination`, then preserved in appointment/transport JSON and backups. The common appointment form creates a real accepted appointment linked to the same destination and NPC where applicable. Entry does not automatically complete it. Fase 5 adds no new table; existing backup/delete behavior remains unchanged.
- **Rendering:** procedural interiors reuse `GalleryScene` rather than introducing a second engine. Real artwork IDs use real textures; decorative view-models never request artwork APIs and have zero economic value. Opening any destination experience pauses city RAF, input, clock and simulation after flushing pending state, preventing two 3D worlds from competing for resources.

**Fase 5 boundaries:** this is a functional vertical slice, not universal coverage. Only the bounded directory caps above are shown; there are no faithful OSM interiors, external museum collection/loan simulation, collector-owned inventory, routing beyond the Fase 7 four-district connection, remaining neighborhoods, pedestrian entrances or final commercial-quality art direction. Existing professional directory assignments retain their legacy Chelsea/SoHo/Tribeca mapping to avoid remapping saved NPC destinations; Greenwich provides real OSM POIs and local procedural restoration/meeting services. Simulated professional addresses must not be interpreted as real businesses or private homes. The latest-arrival unlock represents the last stored transport destination until another arrival; manual proximity is derived from the vehicle position rather than recorded as a separate arrival event.

### Fase 7 operative perimeter and limits

- **Real offline graph:** `scripts/build_city_routing.py` merges the checked-in `chelsea.json`, `greenwich.json`, `soho.json` and `tribeca.json` extracts by OSM way/node ID. The generated `public/data/city/routing.json` contains 17,703 nodes, 3,160 roads, 872 shared nodes and 149 unique shared roads. Pairwise shared roads are 56 Chelsea–Greenwich, 70 Greenwich–SoHo and 23 SoHo–Tribeca. It retains the SoHo projection and assigns shared nodes at latitudes `40.7395`, `40.7295` and `40.7185`; the builder makes no network request.
- **Greenwich data provenance:** `greenwich.json` contains 3,939 buildings, 642 roads and 35 named cultural POIs. It was generated from 12 limited, cached OpenStreetMap API 0.6 map tiles covering `40.7280,-74.0110,40.7410,-73.9900`, then filtered with the same cultural-POI rules as the earlier Overpass extracts. The derived JSON is local and checked in; gameplay makes no OSM/API/tile request.
- **District-aware navigation:** cross-district A* retains directed edges, real node IDs, longitude/latitude and district metadata. Route points are reprojected into the loaded district for MapLibre, Three.js, guidance and transport. The destination catalog loads all four connected districts; same-district routes continue to use the existing local planner. Verified center-to-center routes run Chelsea–SoHo in both directions through Greenwich, and the previous SoHo–Tribeca forward route remains approximately 1,088.36 m / 181.69 s.
- **Transport and driving:** taxi and chauffeur trips cross all three boundaries with persisted progress and current district. Personal driving changes district only when the converted position is valid on the destination road network (with a bounded 30-metre safe-spawn recovery). The previous 3D world is suspended during transfer so its disposal cannot overwrite the new garage or trip position. Automatic personal-vehicle transfer is deliberately rejected across districts and remains available locally.
- **Continuity:** `districtIds`, route-point metadata and position district round-trip through the existing transport JSON/SQLite storage. Reload restores the current district and progress; **Riprendi** resumes without charging again, and completion stores the arrival and appointment state through the existing APIs. Browser verification covers a Chelsea–SoHo taxi with reload in Greenwich and a return chauffeur, plus the earlier SoHo–Tribeca journey and personal-driving garage persistence.
- **Explicit boundary:** the operational corridor is Chelsea → Greenwich Village → SoHo → Tribeca, including reverse travel. Meatpacking District, Lower Manhattan, Brooklyn and other neighborhoods, citywide NPC continuity and live external routing remain unimplemented. No straight-line connector, synthetic link district or fabricated road is used. Service vehicles use simplified kinematic movement and local obstacle slowing.

## Stack

- React 19, TypeScript, Vite
- Express 5 API
- SQLite through Node 22 `node:sqlite` — a real relational file database, not browser variables or in-memory game state
- MapLibre GL JS and OpenStreetMap data
- Three.js
- Vitest and Playwright

SQLite is used for a zero-service local release. PostgreSQL, authentication, and multi-user deployment are not implemented yet.

## Run locally

Requirements: Node 22.5+ (Node 22.13+ recommended) and npm.

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The API listens on `127.0.0.1:3001` by default and Vite proxies `/api` to it.

Configuration:

- `AGT_PORT`: API port, default `3001`.
- `API_PROXY_TARGET`: optional explicit Vite API proxy target.
- `DATABASE_PATH`: database file, default `data/game.db`.

`AGT_PORT` is intentionally used instead of the generic `PORT`, which can be reserved by sandbox infrastructure. The server binds to loopback only.

### Production build

```bash
npm run build
npm start
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001). Express serves the compiled client and API from the same origin.

## Verification

```bash
npm run typecheck
npm test
npm run build
npm audit
```

The Vitest suite covers world counts, 10,000 unique fictional full/base titles, all 11 procedural subject families, 240 local museum assets, photograph/sculpture category integrity, numbered low-cost print editions with shared matrices, deterministic SVG assets, legacy migration without economic changes or museum duplicates, deterministic sequences across independent saves, file persistence, pagination, property purchase/rent, multi-floor plans, recurring costs, artwork trading, continuous auction restocking, autonomous sales, hiring/payroll, installations/maintenance/services, floor-specific purchases, persistent floor/room assignments, manual placement/removal, legacy installation repair, museum-image fallback, footprint capacity, opening schedules and ticket revenue, catering quotes and scheduled event completion, damage/theft, restoration, failed/successful recovery, generative audio configuration and autoplay guards, filodiffusione gating and music persistence, recurring artist production, articulated character geometry/animation, backup, and deletion. City coverage includes directed road graphs, A* one-way/access/mode rules, real dataset integrity, procedural LOD batches, destination mapping, offline map styles and overview deduplication. Vehicle coverage includes acceleration/braking/reverse/steering/handbrake, seven distinct procedural body meshes, real-road spawns in all districts, building/road/bounds collisions, legal parking, invalid-position recovery, 200 ms substep advancement, atomic garage purchases, ledger/net-worth integration, active selection, position validation, depreciation, backup and delete cascade. Fase 3 coverage includes routable access selection without isolated building nodes, progressive road points, turn instructions, interpolation and position-aware navigation, real OSM route validation, server-side fare calculation, atomic charging, duplicate-trip rejection, manipulated-route rollback, waiting cancellation refunds, progress persistence, appointment arrival, backup/delete cascade and automatic personal-vehicle position updates. Fase 4 coverage includes deterministic weather/density, quality caps and density oscillation, directed turns, red-light stopping, car following and pedestrian yielding, coherent pedestrian groups, dynamic obstacle classification, weather grip/speed/visibility, absolute day rollover, delayed/failed clock flushes and transport/clock API coexistence. Fase 5 coverage includes professional entity linking, deterministic simulated locations, real-versus-decorative interior view-models, experience metadata validation and round-trips through appointments/transport/backups, last-arrival save isolation and invalid-experience rejection. Fase 6 regression coverage remains within the unified graph, while Fase 7 coverage includes the real Chelsea–Greenwich–SoHo routes in both directions, all three district boundaries, shared OSM way counts, validated Chelsea–Greenwich personal-vehicle transition, real API progress in Greenwich, taxi/chauffeur arrival, unsupported Brooklyn/intermediate districts, missing metadata and automatic-transfer rejection. The current suite contains **118 tests across 18 files**.

Browser E2E:

```bash
npx playwright install chromium
npx playwright install-deps chromium
npm run test:e2e
```

The Playwright journeys start the real dev servers. The foundation journey completes gallery creation, marker hover/click with an unchanged bounding box, two-floor property rental, artwork purchase, weekly advancement, reload persistence, 2D/3D floor isolation, persistent artwork moves, real photograph/sculpture textures, catalog diversity and detail provenance, staff hiring, floor-specific alarm/café/filodiffusione footprints, global and gallery audio, multi-property Dashboard selection, conservation inventory, opening schedules, live catering quotes, event completion and the articulated 3D event crowd, artists, bidding, valuations, finance, news, settings, and backup download. The city journey loads the local overview, explores Chelsea/Greenwich Village/SoHo/Tribeca in WebGL, selects destinations and road-access nodes, changes cameras and zoom, and asserts zero external requests and zero browser errors. The Fase 2 journey purchases a vehicle, accelerates, steers, changes to cockpit camera, brakes, reverses, recovers and parks it, then verifies the exact saved position after a full reload. The two Fase 3 journeys calculate a real route, complete a taxi trip with camera changes and Agenda/resume, cancel a chauffeur with refund, complete an automatic transfer and verify the garage position, then create an appointment destination in Agenda and verify its persistent arrival. The Fase 4 journey checks active/nearby NPCs and pedestrians, movement, signals, weather, quality caps, delayed clock flushing, canvas stability, reload persistence and offline requests. The two Fase 5 journeys verify a real owned-gallery plan and event simulation, preview/arrival gating, taxi arrival, idempotent studio visit, portfolio purchase and ledger effects, Agenda metadata, last-arrival reload, collector conversation memory, real auction bidding without immediate debit, indicative museum interiors and city-clock pausing. The Fase 6 regression journeys verify real SoHo–Tribeca taxi and return-chauffeur routes in both directions, district transitions, progress/reload/resume, arrivals, automatic/unsupported-district rejection, and a personal-driving boundary crossing with exact garage persistence. The Fase 7 journey verifies a real Chelsea–Greenwich–SoHo taxi, reload and resume in Greenwich, return chauffeur, arrival persistence and automatic-transfer rejection. All eleven journeys assert zero browser errors and zero external requests. Local hero/font/GeoJSON/city assets are verified; artifacts are written to `test-results/`.

To use an isolated E2E database:

```bash
DATABASE_PATH=/tmp/agt-e2e.db npm run test:e2e
```

## Project structure

```text
client/                 React interface, pages, Three.js scenes, MapLibre styles
client/lib/city/        City data, geometry, road graph, A*, navigation, professional directories, interior view-models and world manager
client/components/city/ City React experience, strategic map, garage, transport UI and separate destination experiences
server/                 API, relational schema, garage, transports, seed, simulation, SVG generator
shared/                 Shared types, city/vehicle/transport/city-life contracts, deterministic PRNG, and catalogs
public/data/            Local OSM derivatives and attribution
public/data/city/       Chelsea/Greenwich/SoHo/Tribeca datasets, four-district routing graph, overview and ODbL notice
public/fonts/           Local fonts and OFL licenses
public/images/          Local hero image and attribution
public/museum/          Met collection metadata, 240 local JPEGs, and attribution
scripts/                Reproducible OSM fallback/city and Met asset builders
tests/                  Vitest unit/API/integration tests
e2e/                    Playwright user journeys
```

## Data and licenses

- Library notices and licenses, including Three.js MIT and the complete MapLibre BSD-3-Clause/bundled notices, are collected in `THIRD_PARTY_NOTICES.md`. The city/vehicle/transport/city-life/destination modules add no npm dependency, commercial asset, paid API or API key. Vehicle bodies, wheels, taxi sign, NPC traffic, pedestrians, signals, weather particles, service details, procedural interior view-models and decorative compositions are original procedural Three.js geometry; the local PBR environment uses Three.js `RoomEnvironment`, also MIT.
- The 1,000 procedural artists are **fictional**. No invented biography is attributed to a real person. Museum artist biographies and attribution come from Met records; reputation, quotations, availability, owners, and economic values are explicitly simulated.
- Procedural SVGs are original deterministic illustrations generated from each fictional artwork’s seed, category, movement, themes, and stored subject. They include portraits, figures, landscapes, cities, interiors, still lifes, animals, abstract/conceptual work, generative systems, and design objects. They are not represented as photographs or real sculptures.
- Game and gallery music consists of original procedural Web Audio compositions generated at runtime; no third-party tracks, samples, or streaming services are used.
- The 240 museum images are local Met Open Access / CC0 assets with object URLs, image URLs, artist metadata, and license records in `public/museum/ATTRIBUTION.md`. Rebuild the selection with `python3 scripts/fetch_museum_assets.py /tmp/MetObjects.csv`; the official CSV URL is documented in the script. Presentation version 4 migrates legacy fictional titles/subjects and reclassifies old fictional photography/sculpture as works on paper without changing economic data.
- OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0. See `public/data/ATTRIBUTION.md` and `public/data/city/ATTRIBUTION.md`; rebuild the fallback with `python3 scripts/build_osm_fallback.py` and the four city districts/overview with `python3 scripts/build_city_districts.py`. Chelsea/SoHo/Tribeca use build-time Overpass extracts; Greenwich uses 12 limited, cached OSM API map tiles. Rebuild the four-district graph entirely offline from the checked-in extracts with `python3 scripts/build_city_routing.py`. No map or routing service is used during gameplay, and no commercial API key is required. City geometry, street furniture and external/NPC interiors are original procedural interpretations, not faithful venue plans; missing building heights are estimates, and simulated property/game data is labeled separately.
- DM Sans and Italiana: SIL Open Font License; license texts are in `public/fonts/`.
- Hero photograph: Unsplash License; see `public/images/ATTRIBUTION.md`.

## Not implemented in v0.1

These modules are intentionally absent rather than represented by decorative buttons:

- Full room/grid builder and complete furnishing system; the current 3D module is driven by a deterministic persistent plan, with artwork and installation placement/move/removal controls in the gallery page and a first-person walkthrough (no free drag-and-drop inside the 3D canvas).
- A larger historical catalogue beyond the current 240 Met records and complete biographical/career simulation for real artists.
- International fairs, critics, museum loans, insurance, advanced employee training/careers, and complex multi-day event production. Current modules cover curatorial exhibitions, opening schedules, ordinary tickets and single-week events with detailed catering; Operations covers hiring/dismissal, installations, security/conservation incidents, restoration, and recovery.
- All seven acquisition channels, complex negotiations, financing, taxes, and complete accounting statements.
- Backup restore/import, PostgreSQL migration, authentication, and multi-user deployment.
- Advanced long-term artist career simulation and the complete competitor strategy set; recurring production currently covers fictional living artists only.
- Completion of the open-city expansion: routing to Meatpacking District, Lower Manhattan, Brooklyn and other remaining districts, citywide NPC continuity, faithful interiors for every OSM venue and professional interactions at every destination are intentionally absent. Fase 7 provides the tested Chelsea–Greenwich–SoHo–Tribeca connection; Fase 5 provides the bounded destination/interior perimeter documented above, and Fasi 2–4 retain their personal-vehicle, navigation, transport, traffic and pedestrian limits.

The real-estate OSM fallback contains major roads and water. The city module uses separate, more detailed local derivatives and does not request live tiles.
