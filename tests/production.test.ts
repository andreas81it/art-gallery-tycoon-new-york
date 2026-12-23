import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase, type Row } from '../server/db';
import { createGame } from '../server/seed';
import { advanceSimulation } from '../server/simulation';
import { EMERGING_PRODUCTION_WEEKS, ESTABLISHED_PRODUCTION_WEEKS, produceArtistWorks, productionIntervalFor } from '../server/production';
import { gameInput } from './helpers';

let database: DatabaseSync;
let saveId: string;

beforeEach(() => {
  database = createDatabase(':memory:');
  saveId = createGame(database, gameInput('artist-production')).id;
});

afterEach(() => {
  database.close();
});

function producedWeeks(artistId: string): number[] {
  return database.prepare("SELECT DISTINCT created_week FROM artworks WHERE save_id = ? AND artist_id = ? AND id LIKE '%-production-%' ORDER BY created_week").all(saveId, artistId).map((row) => Number((row as Row).created_week));
}

describe('artist production careers', () => {
  it('produces on emerging and established calendars without inventing works for real artists', () => {
    const emerging = database.prepare('SELECT * FROM artists WHERE save_id = ? AND emerging = 1 LIMIT 1').get(saveId) as Row;
    const established = database.prepare('SELECT * FROM artists WHERE save_id = ? AND is_fictional = 1 AND emerging = 0 AND death_year IS NULL LIMIT 1').get(saveId) as Row;
    const real = database.prepare('SELECT * FROM artists WHERE save_id = ? AND is_fictional = 0 LIMIT 1').get(saveId) as Row;
    expect(productionIntervalFor(emerging)).toBe(EMERGING_PRODUCTION_WEEKS);
    expect(productionIntervalFor(established)).toBe(ESTABLISHED_PRODUCTION_WEEKS);
    expect(productionIntervalFor(real)).toBeNull();

    const first = produceArtistWorks(database, saveId, 1, '2025-01-13');
    expect(first.worksCount).toBeGreaterThan(0);
    expect(produceArtistWorks(database, saveId, 1, '2025-01-13').worksCount).toBe(0);
    for (let week = 2; week <= 8; week += 1) produceArtistWorks(database, saveId, week, '2025-01-13');

    expect(producedWeeks(String(emerging.id))).toHaveLength(2);
    expect(producedWeeks(String(established.id))).toHaveLength(1);
    expect(producedWeeks(String(real.id))).toHaveLength(0);
    const missingAssets = database.prepare(`
      SELECT COUNT(*) AS count FROM artworks a
      LEFT JOIN artwork_valuations v ON v.save_id = a.save_id AND v.artwork_id = a.id
      WHERE a.save_id = ? AND a.id LIKE ? AND (v.id IS NULL OR a.image_scene = '' OR a.asking_price IS NULL)
    `).get(saveId, `${saveId}-production-%`) as Row;
    expect(Number(missingAssets.count)).toBe(0);
  });

  it('integrates new productions and news into weekly simulation', () => {
    const before = Number((database.prepare('SELECT COUNT(*) AS count FROM artworks WHERE save_id = ?').get(saveId) as Row).count);
    const reports = advanceSimulation(database, saveId, 1);
    const after = Number((database.prepare('SELECT COUNT(*) AS count FROM artworks WHERE save_id = ?').get(saveId) as Row).count);
    expect(after).toBeGreaterThan(before);
    expect(reports[0].headlines.some((headline) => headline.startsWith('Nuove produzioni:'))).toBe(true);
    const news = database.prepare("SELECT * FROM news WHERE save_id = ? AND category = 'Artisti' AND headline LIKE '%nuove opere%'").get(saveId) as Row | undefined;
    expect(news).toBeDefined();
  });
});
