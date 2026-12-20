# Art Gallery Tycoon — New York

**Foundation release v0.1 — playable vertical slice, not the complete commercial game.**

A persistent, full-stack art-gallery management simulator with a real relational database, deterministic weekly simulation, a real New York map, a paginated 5,000-artwork catalog, market transactions, auctions, and a Three.js gallery viewer. The interface is Italian, desktop-first, responsive, and uses an anthracite/ivory/champagne art-direction system.

## Implemented and playable

- Multiple independent saves: create, open, delete, automatic persistence, and full JSON backup download.
- Sandbox configuration: gallery/owner identity, monogram, accent, philosophy, specialization, capital, reputation, start date, and saved seed.
- Deterministic initial world per save:
  - 30 simulated properties in 15 real NYC neighborhoods;
  - 500 explicitly fictional artists;
  - 5,000 artworks with unique full and base titles, 42 themes, 16 movements, and original deterministic SVG images across 11 subject families;
  - 1,000 collectors and 40 competitor galleries;
  - 24 timed auctions.
- MapLibre map with live OpenStreetMap tiles and a local vector OSM fallback containing 13,490 real road/water features. Geography is real; addresses, prices, and availability are simulated and labeled as such. Stable hit targets and move-end anti-collision offsets keep overlapping properties selectable without hover movement.
- Property purchase or rent with atomic cash checks, deposits, first month, recurring costs every four weeks, and net-worth updates.
- A dedicated persistent plan for every acquired property: `gallery_floors` and `gallery_rooms` store every floor, room, dimension, function, and exhibition capacity. The same plan drives the 2D SVG plan and the Three.js scene, with all-floor exploded and single-floor views.
- Catalog and artist search, filters, sorting, pagination, artwork details, technical/provenance data, and valuation history.
- Market desk purchases, player listings/unlistings, autonomous collector purchases, competitor market activity, bids, counterbids, auction settlement, and unpaid-lot fallback.
- Weekly simulation for 1, 4, or 12 weeks plus automatic advance: valuations, category indices, artist reputation, operating costs, sales, news, and detailed reports.
- Financial dashboard separating cash, theoretical artwork value, real estate, debt, transactions, and recurring obligations.
- Three.js viewer derived from the persistent property plan and actual owned artworks, with orbit/zoom, top view, cutaway walls, room labels, furniture, stairs, frames, sculptures, lights, and persistent quality settings. Up to 48 artworks are placed according to room capacity.
- Local hero image and local DM Sans/Italiana fonts; no runtime font or image CDN is required.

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

The Vitest suite covers world counts, 5,000 unique full/base titles, all 11 subject families, deterministic and duplicate-attribute-free SVG assets, full-catalog legacy migration without economic changes, deterministic sequences across independent saves, file persistence after reopening, pagination, property purchase/rent, persistent multi-floor plans and backup, recurring costs, artwork trading, insufficient funds, auction wins and unpaid lots, autonomous sales, competitor solvency, settings, backup, and deletion.

Browser E2E:

```bash
npx playwright install chromium
npx playwright install-deps chromium
npm run test:e2e
```

The Playwright test starts the real dev servers and completes gallery creation, marker hover/click with an unchanged bounding box, two-floor property rental, artwork purchase, weekly advancement, reload persistence, 2D/3D floor isolation, catalog title/scene/image diversity and visible SVG decoding, artists, bidding, valuations, finance, news, settings, and backup download. It also verifies local hero/font/GeoJSON assets. Test artifacts are written to `test-results/`.

To use an isolated E2E database:

```bash
DATABASE_PATH=/tmp/agt-e2e.db npm run test:e2e
```

## Project structure

```text
client/                 React interface, pages, Three.js scene, MapLibre style
server/                 API, relational schema, seed, simulation, SVG generator
shared/                 Shared types and deterministic PRNG
public/data/            Local OSM derivative and attribution
public/fonts/           Local fonts and OFL licenses
public/images/          Local hero image and attribution
scripts/                Reproducible OSM fallback builder
tests/                  Vitest unit/API/integration tests
e2e/                    Playwright user-journey test
```

## Data and licenses

- All initial artists are **fictional**. No invented biography is attributed to a real person.
- Artwork SVGs are original deterministic procedural illustrations generated from each artwork’s seed, category, movement, themes, and stored subject. They include portraits, figures, landscapes, cities, interiors, still lifes, animals, abstract and conceptual work, generative systems, and sculptures. They are not images of real artworks, not photorealistic paintings/photographs, and not evidence of historical accuracy. Presentation version 3 migrates legacy fictional titles/subjects at startup without changing valuations, ownership, or transactions.
- OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0. See `public/data/ATTRIBUTION.md` and rebuild with `python3 scripts/build_osm_fallback.py`.
- DM Sans and Italiana: SIL Open Font License; license texts are in `public/fonts/`.
- Hero photograph: Unsplash License; see `public/images/ATTRIBUTION.md`.

## Not implemented in v0.1

These modules are intentionally absent rather than represented by decorative buttons:

- Full room/grid builder, plan editing, first-person mode, and complete furnishing system; the current 3D module is a viewer driven by a deterministic persistent plan, not an editor.
- Real historical artists and licensed historical artwork imagery.
- Employees, exhibitions, vernissages, fairs, critics, contracts, museum loans, security, conservation, and insurance.
- All seven acquisition channels, complex negotiations, financing, taxes, and complete accounting statements.
- Backup restore/import, PostgreSQL migration, authentication, and multi-user deployment.
- Full living-artist production careers and the complete competitor strategy set.

The local OSM fallback contains major roads and water, not the full detail of live OSM tiles. Live tiles are optional when the local vector base is available.
