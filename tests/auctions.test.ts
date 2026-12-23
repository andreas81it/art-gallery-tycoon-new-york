import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase, type Row } from '../server/db';
import { createGame } from '../server/seed';
import { advanceSimulation } from '../server/simulation';
import { ACTIVE_AUCTION_TARGET, ensureActiveAuctions } from '../server/auctions';
import { gameInput } from './helpers';

let database: DatabaseSync;
let saveId: string;

beforeEach(() => {
  database = createDatabase(':memory:');
  saveId = createGame(database, gameInput('continuous-auctions')).id;
});

afterEach(() => {
  database.close();
});

function activeAuctions(week: number): Row[] {
  return database.prepare("SELECT * FROM auctions WHERE save_id = ? AND status = 'active' AND ends_week > ?").all(saveId, week) as Row[];
}

describe('continuous auction calendar', () => {
  it('restocks expired lots without duplicating active auctions', () => {
    database.prepare("UPDATE auctions SET status = 'expired' WHERE save_id = ?").run(saveId);
    database.prepare("UPDATE artworks SET owner = 'Art dealer', availability = 'market', location = 'Market desk' WHERE save_id = ? AND availability = 'auction'").run(saveId);
    expect(ensureActiveAuctions(database, saveId, 9)).toBe(ACTIVE_AUCTION_TARGET);
    expect(activeAuctions(9)).toHaveLength(ACTIVE_AUCTION_TARGET);
    expect(ensureActiveAuctions(database, saveId, 9)).toBe(0);
    expect(activeAuctions(9)).toHaveLength(ACTIVE_AUCTION_TARGET);
    const invalidArtworks = database.prepare("SELECT COUNT(*) AS count FROM auctions a JOIN artworks w ON w.id = a.artwork_id WHERE a.save_id = ? AND a.status = 'active' AND (w.availability <> 'auction' OR w.owner <> 'auction')").get(saveId) as Row;
    expect(Number(invalidArtworks.count)).toBe(0);
  });

  it('keeps a full calendar after every weekly settlement', () => {
    for (let week = 1; week <= 10; week += 1) {
      advanceSimulation(database, saveId, 1);
      expect(activeAuctions(week)).toHaveLength(ACTIVE_AUCTION_TARGET);
    }
  });
});
