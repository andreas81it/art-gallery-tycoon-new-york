import type { DatabaseSync } from 'node:sqlite';
import { createRandom, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';

export const ACTIVE_AUCTION_TARGET = 24;

export function ensureActiveAuctions(database: DatabaseSync, saveId: string, week: number, target = ACTIVE_AUCTION_TARGET): number {
  const save = database.prepare('SELECT seed FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) throw new Error('SAVE_NOT_FOUND');
  const active = database.prepare("SELECT COUNT(*) AS count FROM auctions WHERE save_id = ? AND status = 'active' AND ends_week > ?").get(saveId, week) as Row;
  const missing = Math.max(0, target - Number(active.count));
  if (missing === 0) return 0;
  const candidates = database.prepare(`
    SELECT a.* FROM artworks a
    JOIN artists ar ON ar.id = a.artist_id AND ar.save_id = a.save_id
    WHERE a.save_id = ? AND ar.is_fictional = 1
      AND a.owner <> 'player' AND a.owner NOT LIKE 'studio:%'
      AND a.availability IN ('market', 'collection')
      AND NOT EXISTS (
        SELECT 1 FROM auctions existing
        WHERE existing.save_id = a.save_id AND existing.artwork_id = a.id AND existing.status = 'active'
      )
    ORDER BY a.rowid LIMIT 500
  `).all(saveId) as Row[];
  const random = createRandom(`${String(save.seed)}:${week}:auction-restock`);
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [candidates[index], candidates[other]] = [candidates[other], candidates[index]];
  }
  const insert = database.prepare(`
    INSERT INTO auctions (
      id, save_id, artwork_id, estimate_low, estimate_high, starting_bid,
      current_bid, minimum_increment, bidder, ends_week, status
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, '', ?, 'active')
  `);
  const updateArtwork = database.prepare(`
    UPDATE artworks SET owner = 'auction', availability = 'auction', location = 'Sala aste', asking_price = NULL
    WHERE id = ? AND save_id = ?
  `);
  let created = 0;
  let serial = 0;
  for (const artwork of candidates) {
    if (created >= missing) break;
    let id = '';
    do {
      id = `${saveId}-auction-restock-${week}-${serial}`;
      serial += 1;
    } while (database.prepare('SELECT 1 FROM auctions WHERE id = ?').get(id));
    const value = Number(artwork.current_value);
    updateArtwork.run(artwork.id, saveId);
    insert.run(
      id,
      saveId,
      artwork.id,
      roundMoney(value * 0.72),
      roundMoney(value * 1.18),
      roundMoney(value * 0.55),
      roundMoney(Math.max(100, value * 0.06)),
      week + 2 + (created % 5),
    );
    created += 1;
  }
  return created;
}
