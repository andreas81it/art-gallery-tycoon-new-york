import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase, addWeeks, localId, type Row } from '../server/db';
import { createGame } from '../server/seed';
import { advanceSimulation } from '../server/simulation';
import { getArtwork, getDashboard } from '../server/mappers';
import { artworkImageSvg } from '../server/artwork-image';
import { createRandom } from '../shared/rng';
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
    const expected = { properties: 30, artists: 500, artworks: 5000, collectors: 1000, competitors: 40, auctions: 24 };
    for (const [table, count] of Object.entries(expected)) {
      const row = database.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE save_id = ?`).get(save.id) as Row;
      expect(Number(row.count), table).toBe(count);
    }
    const fictional = database.prepare('SELECT COUNT(*) AS count FROM artists WHERE save_id = ? AND is_fictional = 1').get(save.id) as Row;
    expect(Number(fictional.count)).toBe(500);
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
      expect(Number(valuations.count)).toBe(10000);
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

  it('uses stable random streams and calendar arithmetic', () => {
    const first = createRandom('same-seed');
    const second = createRandom('same-seed');
    expect(Array.from({ length: 8 }, () => first())).toEqual(Array.from({ length: 8 }, () => second()));
    expect(addWeeks('2024-02-26', 1)).toBe('2024-03-04');
    expect(addWeeks('2025-12-29', 1)).toBe('2026-01-05');
  });
});
