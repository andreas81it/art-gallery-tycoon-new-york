# Art Gallery Tycoon — New York

**Foundation release v0.1 — playable vertical slice, not the complete commercial game.**

A persistent, full-stack art-gallery management simulator with a real relational database, deterministic weekly simulation, a real New York map, a paginated 10,240-artwork catalog, market transactions, auctions, staff and installations, conservation incidents, opening schedules, ticketed events, and a Three.js gallery viewer. The interface is Italian, desktop-first, responsive, and uses an anthracite/ivory/champagne art-direction system.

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
- MapLibre map with live OpenStreetMap tiles and a local vector OSM fallback containing 13,490 real road/water features. Geography is real; addresses, prices, and availability are simulated and labeled as such. Stable hit targets and move-end anti-collision offsets keep overlapping properties selectable without hover movement.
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

The Vitest suite covers world counts, 10,000 unique fictional full/base titles, all 11 procedural subject families, 240 local museum assets, photograph/sculpture category integrity, numbered low-cost print editions with shared matrices, deterministic SVG assets, legacy migration without economic changes or museum duplicates, deterministic sequences across independent saves, file persistence, pagination, property purchase/rent, multi-floor plans, recurring costs, artwork trading, continuous auction restocking, autonomous sales, hiring/payroll, installations/maintenance/services, floor-specific purchases, persistent floor/room assignments, manual placement/removal, legacy installation repair, museum-image fallback, footprint capacity, opening schedules and ticket revenue, catering quotes and scheduled event completion, damage/theft, restoration, failed/successful recovery, generative audio configuration and autoplay guards, filodiffusione gating and music persistence, recurring artist production, articulated character geometry/animation, backup, and deletion. The current suite contains 63 tests.

Browser E2E:

```bash
npx playwright install chromium
npx playwright install-deps chromium
npm run test:e2e
```

The Playwright test starts the real dev servers and completes gallery creation, marker hover/click with an unchanged bounding box, two-floor property rental, artwork purchase, weekly advancement, reload persistence, 2D/3D floor isolation, persistent artwork moves, real photograph/sculpture textures, catalog diversity and detail provenance, staff hiring, floor-specific alarm/café/filodiffusione footprints, global and gallery audio, multi-property Dashboard selection, conservation inventory, opening schedules, live catering quotes, event completion and the articulated 3D event crowd, artists, bidding, valuations, finance, news, settings, and backup download. It also verifies local hero/font/GeoJSON assets. Test artifacts are written to `test-results/`.

To use an isolated E2E database:

```bash
DATABASE_PATH=/tmp/agt-e2e.db npm run test:e2e
```

## Project structure

```text
client/                 React interface, pages, Three.js scene, MapLibre style
server/                 API, relational schema, seed, simulation, SVG generator
shared/                 Shared types, deterministic PRNG, and event/catering catalog
public/data/            Local OSM derivative and attribution
public/fonts/           Local fonts and OFL licenses
public/images/          Local hero image and attribution
public/museum/          Met collection metadata, 240 local JPEGs, and attribution
scripts/                Reproducible OSM fallback and Met asset builders
tests/                  Vitest unit/API/integration tests
e2e/                    Playwright user-journey test
```

## Data and licenses

- The 1,000 procedural artists are **fictional**. No invented biography is attributed to a real person. Museum artist biographies and attribution come from Met records; reputation, quotations, availability, owners, and economic values are explicitly simulated.
- Procedural SVGs are original deterministic illustrations generated from each fictional artwork’s seed, category, movement, themes, and stored subject. They include portraits, figures, landscapes, cities, interiors, still lifes, animals, abstract/conceptual work, generative systems, and design objects. They are not represented as photographs or real sculptures.
- Game and gallery music consists of original procedural Web Audio compositions generated at runtime; no third-party tracks, samples, or streaming services are used.
- The 240 museum images are local Met Open Access / CC0 assets with object URLs, image URLs, artist metadata, and license records in `public/museum/ATTRIBUTION.md`. Rebuild the selection with `python3 scripts/fetch_museum_assets.py /tmp/MetObjects.csv`; the official CSV URL is documented in the script. Presentation version 4 migrates legacy fictional titles/subjects and reclassifies old fictional photography/sculpture as works on paper without changing economic data.
- OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0. See `public/data/ATTRIBUTION.md` and rebuild with `python3 scripts/build_osm_fallback.py`.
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

The local OSM fallback contains major roads and water, not the full detail of live OSM tiles. Live tiles are optional when the local vector base is available.
