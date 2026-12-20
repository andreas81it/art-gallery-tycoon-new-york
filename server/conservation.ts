import type { DatabaseSync } from 'node:sqlite';
import type { Artwork } from '../shared/types.js';
import { createRandom, randomInt, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';
import { localId } from './db.js';
import { mapArtwork } from './mappers.js';
import { getOperationalEffects, getSecurityScore } from './operations.js';

export interface ConservationResponse {
  artworks: Artwork[];
  securityScore: number;
  restorationDiscount: number;
}

export interface ConservationIncident {
  artworkId: string;
  title: string;
  type: 'damage' | 'theft';
  condition: number;
  value: number;
}

export function getConservation(database: DatabaseSync, saveId: string): ConservationResponse {
  const rows = database.prepare(`
    SELECT a.*, ar.name AS artist_name, ar.is_fictional AS artist_fictional
    FROM artworks a JOIN artists ar ON ar.id = a.artist_id
    WHERE a.save_id = ? AND a.owner = 'player'
    ORDER BY CASE a.condition_status WHEN 'stolen' THEN 0 WHEN 'damaged' THEN 1 WHEN 'under_restoration' THEN 2 ELSE 3 END,
      a.condition ASC, a.title ASC
  `).all(saveId) as Row[];
  return {
    artworks: rows.map(mapArtwork),
    securityScore: getSecurityScore(database, saveId),
    restorationDiscount: getOperationalEffects(database, saveId).restorationDiscount,
  };
}

export function getRestorationQuote(database: DatabaseSync, saveId: string, artwork: Row): { cost: number; weeks: number } {
  const damage = Math.max(1, 100 - Number(artwork.condition));
  const baseCost = 400 + Number(artwork.current_value) * (damage / 100) * 0.22;
  const discount = getOperationalEffects(database, saveId).restorationDiscount;
  return {
    cost: roundMoney(baseCost * (1 - discount)),
    weeks: Math.min(5, 1 + Math.ceil(damage / 25)),
  };
}

export function completeRestorations(database: DatabaseSync, saveId: string, week: number): Row[] {
  const save = database.prepare('SELECT gallery_name FROM saves WHERE id = ?').get(saveId) as Row;
  const rows = database.prepare(`
    SELECT * FROM artworks WHERE save_id = ? AND owner = 'player'
      AND condition_status = 'under_restoration' AND restoration_week IS NOT NULL AND restoration_week <= ?
    ORDER BY rowid
  `).all(saveId, week) as Row[];
  const update = database.prepare(`
    UPDATE artworks SET condition = ?, condition_status = 'ok', availability = 'gallery', location = ?,
      restoration_week = NULL, damage_notes = ? WHERE id = ? AND save_id = ?
  `);
  for (const artwork of rows) {
    const condition = Math.min(100, Math.round(Number(artwork.condition) + 32));
    const note = `${String(artwork.damage_notes ?? '')} Restauro completato alla settimana ${week}; condizione attuale ${condition}/100.`.trim();
    update.run(condition, String(save.gallery_name), note, artwork.id, saveId);
  }
  return rows.map((artwork) => ({ ...artwork, restored_condition: Math.min(100, Math.round(Number(artwork.condition) + 32)) }));
}

export function processIncidents(
  database: DatabaseSync,
  saveId: string,
  week: number,
  gameDate: string,
): ConservationIncident[] {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row;
  const effects = getOperationalEffects(database, saveId);
  const rows = database.prepare(`
    SELECT * FROM artworks WHERE save_id = ? AND owner = 'player'
      AND condition_status IN ('ok', 'damaged') AND availability IN ('gallery', 'collection')
    ORDER BY rowid
  `).all(saveId) as Row[];
  const incidents: ConservationIncident[] = [];
  const valuation = database.prepare(`
    INSERT INTO artwork_valuations (save_id, artwork_id, week, game_date, value, reason) VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const artwork of rows) {
    const id = localId(saveId, String(artwork.id));
    const value = Number(artwork.current_value);
    const condition = Number(artwork.condition);
    const theftRandom = createRandom(`${save.seed}:${week}:theft:${id}`);
    const valueFactor = Math.min(2.2, 0.55 + value / 180000);
    const theftProbability = 0.0024 * (1 - effects.theftReduction) * valueFactor;
    if (theftRandom() < theftProbability) {
      const note = `${String(artwork.damage_notes ?? '')} Furto denunciato alla settimana ${week}; opera non disponibile ed esclusa dal patrimonio netto.`.trim();
      database.prepare(`
        UPDATE artworks SET condition_status = 'stolen', availability = 'stolen', location = 'Furto — recupero in corso',
          asking_price = NULL, theft_week = ?, damage_notes = ? WHERE id = ? AND save_id = ?
      `).run(week, note, artwork.id, saveId);
      incidents.push({ artworkId: String(artwork.id), title: String(artwork.title), type: 'theft', condition, value });
      continue;
    }
    const damageRandom = createRandom(`${save.seed}:${week}:damage:${id}`);
    const conditionFactor = 1 + Math.max(0, 75 - condition) / 45;
    const damageProbability = 0.006 * (1 - effects.damageReduction) * conditionFactor;
    if (damageRandom() < damageProbability) {
      const loss = randomInt(damageRandom, 8, 28);
      const updatedCondition = Math.max(12, Math.round(condition - loss));
      const updatedValue = roundMoney(Math.max(100, value * (0.65 + 0.35 * updatedCondition / Math.max(1, condition))));
      const note = `${String(artwork.damage_notes ?? '')} Danno registrato alla settimana ${week}: condizione ridotta di ${loss} punti.`.trim();
      database.prepare(`
        UPDATE artworks SET condition = ?, condition_status = 'damaged', availability = 'gallery', location = ?,
          current_value = ?, asking_price = NULL, damage_notes = ? WHERE id = ? AND save_id = ?
      `).run(updatedCondition, String(save.gallery_name), updatedValue, note, artwork.id, saveId);
      valuation.run(saveId, artwork.id, week, gameDate, updatedValue, `Danno conservativo: condizione ${updatedCondition}/100`);
      incidents.push({ artworkId: String(artwork.id), title: String(artwork.title), type: 'damage', condition: updatedCondition, value: updatedValue });
    }
  }
  return incidents;
}

export interface RecoveryAttempt {
  recovered: boolean;
  cost: number;
  chance: number;
}

export function attemptRecovery(database: DatabaseSync, saveId: string, artworkId: string, week: number): RecoveryAttempt {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row;
  const artwork = database.prepare('SELECT * FROM artworks WHERE id = ? AND save_id = ?').get(artworkId, saveId) as Row | undefined;
  if (!artwork) throw new Error('ARTWORK_NOT_FOUND');
  if (artwork.owner !== 'player' || artwork.condition_status !== 'stolen') throw new Error('ARTWORK_NOT_STOLEN');
  if (artwork.recovery_week !== null && Number(artwork.recovery_week) === week) throw new Error('RECOVERY_ALREADY_ATTEMPTED');
  const cost = roundMoney(1000 + Number(artwork.current_value) * 0.025);
  if (Number(save.cash) < cost) throw new Error('INSUFFICIENT_CASH');
  const securityScore = getSecurityScore(database, saveId);
  const chance = Math.min(0.88, 0.28 + securityScore / 160);
  const random = createRandom(`${save.seed}:${week}:recovery:${localId(saveId, artworkId)}`);
  const recovered = random() < chance;
  const note = recovered
    ? `${String(artwork.damage_notes ?? '')} Opera recuperata alla settimana ${week} dopo un costo di ${cost} USD; verificarne le condizioni.`.trim()
    : `${String(artwork.damage_notes ?? '')} Tentativo di recupero fallito alla settimana ${week}.`.trim();
  database.prepare(`
    UPDATE artworks SET condition_status = ?, availability = ?, location = ?, condition = ?,
      recovery_week = ?, damage_notes = ? WHERE id = ? AND save_id = ?
  `).run(
    recovered ? 'damaged' : 'stolen',
    recovered ? 'gallery' : 'stolen',
    recovered ? String(save.gallery_name) : 'Furto — recupero in corso',
    recovered ? Math.max(12, Number(artwork.condition) - 5) : Number(artwork.condition),
    week,
    note,
    artworkId,
    saveId,
  );
  return { recovered, cost, chance: roundMoney(chance * 100) };
}
