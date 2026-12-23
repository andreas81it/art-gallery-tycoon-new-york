import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createDatabase, initializeSchema, addWeeks, localId, type Row } from '../server/db';
import { createGame } from '../server/seed';
import { advanceSimulation } from '../server/simulation';
import { getArtwork, getDashboard } from '../server/mappers';
import { artworkImageSvg } from '../server/artwork-image';
import { ARTWORK_PRESENTATION_VERSION } from '../server/artwork-presentation';
import { createRandom } from '../shared/rng';
import { processIncidents } from '../server/conservation';
import { PRINT_EDITIONS, PRINT_EDITION_TOTAL, seedPrintEditions } from '../server/print-editions';
import { PRINT_CATEGORY } from '../shared/types';
import { EMERGING_ARTIST_COUNT, EMERGING_ARTWORK_COUNT } from '../server/artists';
import { gameInput } from './helpers';

let database: DatabaseSync;

beforeEach(() => {
  database = createDatabase(':memory:');
});

afterEach(() => {
  database.close();
});

describe('deterministic world and persistence', () => {
  it('creates the complete initial relational world', () => {
    const save = createGame(database, gameInput('world-counts'));
    const expected = { properties: 30, artworks: 10240 + PRINT_EDITION_TOTAL + EMERGING_ARTWORK_COUNT, collectors: 1000, competitors: 40, auctions: 24 };
    for (const [table, count] of Object.entries(expected)) {
      const row = database.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE save_id = ?`).get(save.id) as Row;
      expect(Number(row.count), table).toBe(count);
    }
    const fictional = database.prepare('SELECT COUNT(*) AS count FROM artists WHERE save_id = ? AND is_fictional = 1').get(save.id) as Row;
    expect(Number(fictional.count)).toBe(1000 + EMERGING_ARTIST_COUNT);
    const museum = database.prepare("SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND image_mode = 'museum'").get(save.id) as Row;
    expect(Number(museum.count)).toBe(240);
    const artists = database.prepare('SELECT COUNT(*) AS count FROM artists WHERE save_id = ?').get(save.id) as Row;
    expect(Number(artists.count)).toBeGreaterThanOrEqual(1200);
    expect(getDashboard(database, save.id).metrics.cash).toBe(10000000);
  });

  it('generates distinct coherent SVG assets', () => {
    const save = createGame(database, gameInput('image-seeds'));
    const first = getArtwork(database, save.id, `${save.id}-artwork-0`)!;
    const second = getArtwork(database, save.id, `${save.id}-artwork-1`)!;
    const firstSvg = artworkImageSvg(first);
    const secondSvg = artworkImageSvg(second);
    expect(firstSvg).toContain('<svg');
    expect(firstSvg).toContain(first.title);
    expect(firstSvg).not.toBe(secondSvg);
    expect(first.imageSeed).not.toBe(second.imageSeed);
  });

  it('uses local real museum assets for every photograph and sculpture', () => {
    const save = createGame(database, gameInput('museum-catalog'));
    const rows = database.prepare(`
      SELECT a.*, ar.is_fictional FROM artworks a JOIN artists ar ON ar.id = a.artist_id
      WHERE a.save_id = ? AND a.category IN ('Fotografia', 'Scultura')
    `).all(save.id) as Row[];
    expect(rows).toHaveLength(120);
    expect(rows.filter((row) => row.category === 'Fotografia')).toHaveLength(60);
    expect(rows.filter((row) => row.category === 'Scultura')).toHaveLength(60);
    for (const row of rows) {
      expect(Number(row.is_fictional)).toBe(0);
      expect(String(row.image_mode)).toBe('museum');
      expect(String(row.source_url)).toContain('metmuseum.org');
      expect(String(row.license)).toContain('CC0');
      expect(existsSync(join(process.cwd(), 'public/museum', String(row.asset_path)))).toBe(true);
    }
    expect(new Set(rows.map((row) => String(row.asset_path))).size).toBe(120);
    const fictional = database.prepare("SELECT COUNT(*) AS count FROM artworks a JOIN artists ar ON ar.id = a.artist_id WHERE a.save_id = ? AND ar.is_fictional = 1 AND a.category IN ('Fotografia', 'Scultura')").get(save.id) as Row;
    expect(Number(fictional.count)).toBe(0);
    const allMuseum = database.prepare("SELECT asset_path FROM artworks WHERE save_id = ? AND image_mode = 'museum'").all(save.id) as Row[];
    expect(allMuseum).toHaveLength(240);
    expect(new Set(allMuseum.map((row) => String(row.asset_path))).size).toBe(240);
  });

  it('generates low-cost numbered print editions with shared matrices', () => {
    const save = createGame(database, gameInput('print-editions'));
    const rows = database.prepare('SELECT * FROM artworks WHERE save_id = ? AND category = ?').all(save.id, PRINT_CATEGORY) as Row[];
    expect(rows).toHaveLength(PRINT_EDITION_TOTAL);
    expect(new Set(rows.map((row) => String(row.title))).size).toBe(PRINT_EDITIONS.length);
    for (const edition of PRINT_EDITIONS) {
      const copies = rows.filter((row) => String(row.id).startsWith(`${save.id}-print-${edition.key}-`));
      expect(copies).toHaveLength(edition.size);
      expect(new Set(copies.map((row) => Number(row.edition_number))).size).toBe(edition.size);
      expect(Math.min(...copies.map((row) => Number(row.edition_number)))).toBe(1);
      expect(Math.max(...copies.map((row) => Number(row.edition_number)))).toBe(edition.size);
      expect(new Set(copies.map((row) => Number(row.edition_size)))).toEqual(new Set([edition.size]));
      expect(new Set(copies.map((row) => Number(row.image_seed)))).toHaveLength(1);
      expect(new Set(copies.map((row) => String(row.image_scene)))).toHaveLength(1);
      expect(new Set(copies.map((row) => String(row.title)))).toHaveLength(1);
      for (const copy of copies) {
        expect(Number(copy.current_value)).toBeGreaterThanOrEqual(90);
        expect(Number(copy.current_value)).toBeLessThanOrEqual(500);
        expect(String(copy.edition)).toContain(`Esemplare ${Number(copy.edition_number)}/${edition.size}`);
        expect(String(copy.technique)).toBe(edition.technique);
        if (copy.asking_price !== null) expect(Number(copy.asking_price)).toBeLessThanOrEqual(620);
      }
      expect(copies.some((copy) => String(copy.availability) === 'market')).toBe(true);
    }
    const otherCategories = database.prepare('SELECT MAX(current_value) AS maxValue FROM artworks WHERE save_id = ? AND category <> ?').get(save.id, PRINT_CATEGORY) as Row;
    const printMax = database.prepare('SELECT MAX(current_value) AS maxValue FROM artworks WHERE save_id = ? AND category = ?').get(save.id, PRINT_CATEGORY) as Row;
    expect(Number(printMax.maxValue)).toBeLessThan(Number(otherCategories.maxValue));
    expect(seedPrintEditions(database, save.id)).toBe(0);
  });

  it('generates unique titles and distinct deterministic scenes across the catalogue', () => {
    const save = createGame(database, gameInput('presentation-diversity'));
    const titleCounts = database.prepare(`SELECT COUNT(*) AS total, COUNT(DISTINCT title) AS unique_titles FROM artworks WHERE save_id = ? AND image_mode = 'procedural' AND category <> '${PRINT_CATEGORY}' AND id NOT LIKE '%-emerging-artist-%'`).get(save.id) as Row;
    expect(Number(titleCounts.total)).toBe(10000);
    expect(Number(titleCounts.unique_titles)).toBe(10000);
    const titles = database.prepare(`SELECT title FROM artworks WHERE save_id = ? AND image_mode = 'procedural' AND category <> '${PRINT_CATEGORY}' AND id NOT LIKE '%-emerging-artist-%'`).all(save.id).map((row) => String((row as Row).title));
    expect(new Set(titles.map((title) => title.split(' — ')[0])).size).toBe(10000);
    const numberedTitles = database.prepare(`SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND image_mode = 'procedural' AND category <> '${PRINT_CATEGORY}' AND id NOT LIKE '%-emerging-artist-%' AND title GLOB '* [0-9][0-9][0-9][0-9]'`).get(save.id) as Row;
    expect(Number(numberedTitles.count)).toBe(0);
    const scenes = database.prepare("SELECT image_scene, COUNT(*) AS count FROM artworks WHERE save_id = ? AND image_mode = 'procedural' GROUP BY image_scene").all(save.id) as Row[];
    expect(scenes).toHaveLength(11);
    scenes.forEach((scene) => expect(Number(scene.count)).toBeGreaterThan(100));
    const svgs = new Set<string>();
    scenes.forEach((scene) => {
      const row = database.prepare("SELECT id FROM artworks WHERE save_id = ? AND image_mode = 'procedural' AND image_scene = ? LIMIT 1").get(save.id, scene.image_scene) as Row;
      const artwork = getArtwork(database, save.id, String(row.id))!;
      const svg = artworkImageSvg(artwork);
      expect(svg).toContain(`data-scene="${String(scene.image_scene)}"`);
      expect(svg).toContain('Illustrazione vettoriale procedurale originale');
      expect(svg).not.toMatch(/<text[^>]*font-family="[^"]*"[^>]*font-family=/);
      expect(artworkImageSvg(artwork)).toBe(svg);
      svgs.add(svg);
    });
    expect(svgs.size).toBe(11);
    const sampleRows = database.prepare("SELECT id FROM artworks WHERE save_id = ? AND image_mode = 'procedural' ORDER BY rowid LIMIT 24").all(save.id) as Row[];
    const sampleSvgs = sampleRows.map((row) => artworkImageSvg(getArtwork(database, save.id, String(row.id))!));
    expect(new Set(sampleSvgs).size).toBe(24);
  });

  it('adds conservation columns before creating their indexes on a legacy schema', () => {
    const legacy = new DatabaseSync(':memory:');
    try {
      legacy.exec(`
        CREATE TABLE saves (id TEXT PRIMARY KEY);
        CREATE TABLE artists (id TEXT PRIMARY KEY);
        CREATE TABLE player_properties (
          id TEXT PRIMARY KEY, save_id TEXT, property_id TEXT, tenure TEXT,
          acquired_week INTEGER, paid_amount REAL, monthly_obligation REAL
        );
        CREATE TABLE gallery_installations (
          id TEXT PRIMARY KEY, save_id TEXT, player_property_id TEXT, catalog_key TEXT,
          name TEXT, kind TEXT, cost REAL, monthly_cost REAL, installed_week INTEGER, active INTEGER
        );
        CREATE TABLE artworks (
          id TEXT PRIMARY KEY, save_id TEXT, artist_id TEXT, category TEXT,
          availability TEXT, owner TEXT, condition REAL
        );
      `);
      expect(() => initializeSchema(legacy)).not.toThrow();
      const columns = legacy.prepare('PRAGMA table_info(artworks)').all() as Row[];
      expect(columns.some((column) => column.name === 'condition_status')).toBe(true);
      const indexes = legacy.prepare('PRAGMA index_list(artworks)').all() as Row[];
      expect(indexes.some((index) => index.name === 'idx_artworks_condition')).toBe(true);
      const propertyColumns = legacy.prepare('PRAGMA table_info(player_properties)').all() as Row[];
      expect(propertyColumns.some((column) => column.name === 'open_days')).toBe(true);
      expect(propertyColumns.some((column) => column.name === 'ticket_price')).toBe(true);
      const installationColumns = legacy.prepare('PRAGMA table_info(gallery_installations)').all() as Row[];
      expect(installationColumns.some((column) => column.name === 'room_id')).toBe(true);
      expect(installationColumns.some((column) => column.name === 'width')).toBe(true);
    } finally {
      legacy.close();
    }
  });

  it('migrates legacy fictional artwork titles without changing their economic data', () => {
    const directory = mkdtempSync(join(tmpdir(), 'agt-presentation-'));
    const filename = join(directory, 'game.db');
    try {
      const fileDatabase = createDatabase(filename);
      const save = createGame(fileDatabase, gameInput('presentation-migration'));
      const artworkId = `${save.id}-artwork-42`;
      const before = fileDatabase.prepare('SELECT current_value FROM artworks WHERE id = ?').get(artworkId) as Row;
      fileDatabase.prepare(`UPDATE artworks SET image_scene = '', presentation_version = 1, category = 'Pittura', movement = 'Arte relazionale', themes = '[\"Memoria\"]' WHERE save_id = ? AND image_mode = 'procedural' AND category <> '${PRINT_CATEGORY}'`).run(save.id);
      const protectedId = `${save.id}-artwork-50`;
      fileDatabase.prepare('UPDATE artists SET is_fictional = 0 WHERE id = (SELECT artist_id FROM artworks WHERE id = ?)').run(protectedId);
      fileDatabase.prepare("UPDATE artworks SET title = 'Opera storica protetta', image_scene = '', presentation_version = 1 WHERE id = ?").run(protectedId);
      const legacyId = `${save.id}-artwork-60`;
      fileDatabase.prepare("UPDATE artworks SET title = 'Legacy photo', category = 'Fotografia', image_scene = 'fotografia', presentation_version = ? WHERE id = ?").run(ARTWORK_PRESENTATION_VERSION, legacyId);
      fileDatabase.prepare("UPDATE artists SET category = 'Fotografia' WHERE id = (SELECT artist_id FROM artworks WHERE id = ?)").run(legacyId);
      fileDatabase.close();

      const reopened = createDatabase(filename);
      const migrated = reopened.prepare('SELECT * FROM artworks WHERE id = ?').get(artworkId) as Row;
      expect(String(migrated.image_scene)).not.toBe('');
      expect(Number(migrated.presentation_version)).toBe(ARTWORK_PRESENTATION_VERSION);
      expect(Number(migrated.current_value)).toBe(Number(before.current_value));
      const protectedArtwork = reopened.prepare('SELECT * FROM artworks WHERE id = ?').get(protectedId) as Row;
      expect(String(protectedArtwork.title)).toBe('Opera storica protetta');
      expect(String(protectedArtwork.image_scene)).toBe('');
      expect(Number(protectedArtwork.presentation_version)).toBe(1);
      const legacy = reopened.prepare('SELECT * FROM artworks WHERE id = ?').get(legacyId) as Row;
      expect(String(legacy.category)).toBe('Grafica');
      expect(String(legacy.subcategory)).toBe('Studio fotografico su carta');
      expect(String(legacy.image_scene)).toBe('documento');
      expect(String(legacy.title)).toContain('studio su carta');
      const museumCount = reopened.prepare("SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND image_mode = 'museum'").get(save.id) as Row;
      expect(Number(museumCount.count)).toBe(240);
      const counts = reopened.prepare(`SELECT COUNT(*) AS total, COUNT(DISTINCT title) AS unique_titles, SUM(CASE WHEN presentation_version = ${ARTWORK_PRESENTATION_VERSION} AND image_scene <> '' THEN 1 ELSE 0 END) AS migrated FROM artworks WHERE save_id = ? AND id NOT LIKE '%-emerging-artist-%'`).get(save.id) as Row;
      expect(Number(counts.total)).toBe(10240 + PRINT_EDITION_TOTAL);
      expect(Number(counts.unique_titles)).toBe(10235 + PRINT_EDITIONS.length);
      expect(Number(counts.migrated)).toBe(10230 + PRINT_EDITION_TOTAL);
      const emerging = reopened.prepare('SELECT COUNT(*) AS count FROM artists WHERE save_id = ? AND emerging = 1').get(save.id) as Row;
      expect(Number(emerging.count)).toBe(EMERGING_ARTIST_COUNT);
      const emergingWorks = reopened.prepare("SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND id LIKE '%-emerging-artist-%' AND availability = 'market'").get(save.id) as Row;
      expect(Number(emergingWorks.count)).toBeGreaterThanOrEqual(20);
      const printsAfterMigration = reopened.prepare('SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND category = ?').get(save.id, PRINT_CATEGORY) as Row;
      expect(Number(printsAfterMigration.count)).toBe(PRINT_EDITION_TOTAL);
      reopened.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('repeats the same market sequence for the same seed across independent saves', () => {
    const other = createDatabase(':memory:');
    try {
      const firstSave = createGame(database, gameInput('repeatable-seed'));
      const secondSave = createGame(other, gameInput('repeatable-seed'));
      const firstReports = advanceSimulation(database, firstSave.id, 4);
      const secondReports = advanceSimulation(other, secondSave.id, 4);
      expect(firstReports.map((report) => report.averageMarketChange)).toEqual(secondReports.map((report) => report.averageMarketChange));
      const firstValues = database.prepare('SELECT current_value FROM artworks WHERE save_id = ? ORDER BY rowid').all(firstSave.id).map((row) => Number((row as Row).current_value));
      const secondValues = other.prepare('SELECT current_value FROM artworks WHERE save_id = ? ORDER BY rowid').all(secondSave.id).map((row) => Number((row as Row).current_value));
      expect(firstValues).toEqual(secondValues);
      expect(localId(firstSave.id, `${firstSave.id}-artwork-42`)).toBe('artwork-42');
    } finally {
      other.close();
    }
  });

  it('persists game time, valuations and inventory after reopening the database', () => {
    const directory = mkdtempSync(join(tmpdir(), 'agt-test-'));
    const filename = join(directory, 'game.db');
    let saveId = '';
    try {
      const fileDatabase = createDatabase(filename);
      const save = createGame(fileDatabase, gameInput('file-persistence'));
      saveId = save.id;
      advanceSimulation(fileDatabase, save.id, 1);
      fileDatabase.close();

      const reopened = createDatabase(filename);
      const dashboard = getDashboard(reopened, saveId);
      expect(dashboard.save.week).toBe(1);
      expect(dashboard.save.gameDate).toBe('2025-01-13');
      expect(dashboard.reports).toHaveLength(1);
      const valuations = reopened.prepare('SELECT COUNT(*) AS count FROM artwork_valuations WHERE save_id = ?').get(saveId) as Row;
      const produced = reopened.prepare('SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND id LIKE ?').get(saveId, `${saveId}-production-%`) as Row;
      expect(Number(produced.count)).toBeGreaterThan(0);
      expect(Number(valuations.count)).toBe(2 * (10240 + PRINT_EDITION_TOTAL + EMERGING_ARTWORK_COUNT) + Number(produced.count));
      reopened.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('keeps competitors solvent and exposes player overdraft as debt', () => {
    const save = createGame(database, gameInput('solvency-check'));
    advanceSimulation(database, save.id, 12);
    const negative = database.prepare('SELECT COUNT(*) AS count FROM competitors WHERE save_id = ? AND cash < 0').get(save.id) as Row;
    expect(Number(negative.count)).toBe(0);
    database.prepare('UPDATE saves SET cash = -5000 WHERE id = ?').run(save.id);
    const dashboard = getDashboard(database, save.id);
    expect(dashboard.metrics.debt).toBe(5000);
    expect(dashboard.metrics.netWorth).toBe(-5000);
  });

  it('generates deterministic theft and damage with concrete inventory consequences', () => {
    const save = createGame(database, gameInput('incident-flow'));
    const artworkId = `${save.id}-artwork-0`;
    database.prepare("UPDATE artworks SET owner = 'player', availability = 'gallery', condition = 100, condition_status = 'ok', asking_price = NULL WHERE id = ?").run(artworkId);
    const artwork = database.prepare('SELECT * FROM artworks WHERE id = ?').get(artworkId) as Row;
    const local = localId(save.id, artworkId);
    const valueFactor = Math.min(2.2, 0.55 + Number(artwork.current_value) / 180000);
    const theftProbability = 0.0024 * valueFactor;
    let theftSeed = '';
    for (let nonce = 0; nonce < 10000 && !theftSeed; nonce += 1) {
      const candidate = `theft-${nonce}`;
      if (createRandom(`${candidate}:1:theft:${local}`)() < theftProbability) theftSeed = candidate;
    }
    database.prepare('UPDATE saves SET seed = ? WHERE id = ?').run(theftSeed, save.id);
    const thefts = processIncidents(database, save.id, 1, '2025-01-13');
    expect(thefts).toHaveLength(1);
    expect(thefts[0].type).toBe('theft');
    const stolen = database.prepare('SELECT * FROM artworks WHERE id = ?').get(artworkId) as Row;
    expect(String(stolen.condition_status)).toBe('stolen');
    expect(String(stolen.availability)).toBe('stolen');
    expect(getDashboard(database, save.id).metrics.artworkCount).toBe(0);

    database.prepare("UPDATE artworks SET availability = 'gallery', condition_status = 'ok', condition = 100 WHERE id = ?").run(artworkId);
    let damageSeed = '';
    for (let nonce = 0; nonce < 10000 && !damageSeed; nonce += 1) {
      const candidate = `damage-${nonce}`;
      const theftRoll = createRandom(`${candidate}:2:theft:${local}`)();
      const damageRoll = createRandom(`${candidate}:2:damage:${local}`)();
      if (theftRoll >= theftProbability && damageRoll < 0.006) damageSeed = candidate;
    }
    database.prepare('UPDATE saves SET seed = ? WHERE id = ?').run(damageSeed, save.id);
    const damages = processIncidents(database, save.id, 2, '2025-01-20');
    expect(damages).toHaveLength(1);
    expect(damages[0].type).toBe('damage');
    const damaged = database.prepare('SELECT * FROM artworks WHERE id = ?').get(artworkId) as Row;
    expect(String(damaged.condition_status)).toBe('damaged');
    expect(Number(damaged.condition)).toBeLessThan(100);
    expect(Number(damaged.current_value)).toBeLessThan(Number(artwork.current_value));
    expect(getDashboard(database, save.id).metrics.damagedArtworks).toBe(1);
  });

  it('uses stable random streams and calendar arithmetic', () => {
    const first = createRandom('same-seed');
    const second = createRandom('same-seed');
    expect(Array.from({ length: 8 }, () => first())).toEqual(Array.from({ length: 8 }, () => second()));
    expect(addWeeks('2024-02-26', 1)).toBe('2024-03-04');
    expect(addWeeks('2025-12-29', 1)).toBe('2026-01-05');
  });
});
