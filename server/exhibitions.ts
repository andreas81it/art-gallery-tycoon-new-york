import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Exhibition, ExhibitionInput, ExhibitionLighting, ExhibitionPromotion } from '../shared/types.js';
import { EXHIBITION_LIGHTING, EXHIBITION_PROMOTIONS, exhibitionOpeningCost } from '../shared/exhibitions.js';
import { createRandom, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';
import { insertNews, insertTransaction } from './ledger.js';
import { createPropertyPlan } from './gallery-plan.js';
import { assignArtworkToFloor, removeArtworkPlacement } from './spatial.js';
import { insertLifeEvent, recordArtistExhibition, recordCollectorSale } from './life.js';

export function ensureExhibitionSchema(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS exhibitions (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      player_property_id TEXT NOT NULL REFERENCES player_properties(id) ON DELETE CASCADE,
      floor_level INTEGER NOT NULL,
      title TEXT NOT NULL,
      theme TEXT NOT NULL,
      curatorial_text TEXT NOT NULL,
      start_week INTEGER NOT NULL,
      end_week INTEGER NOT NULL,
      duration_weeks INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      promotion TEXT NOT NULL DEFAULT 'none',
      lighting TEXT NOT NULL DEFAULT 'focused',
      opening_cost REAL NOT NULL DEFAULT 0,
      total_visitors INTEGER NOT NULL DEFAULT 0,
      total_sales INTEGER NOT NULL DEFAULT 0,
      total_revenue REAL NOT NULL DEFAULT 0,
      reputation_effect REAL NOT NULL DEFAULT 0,
      created_week INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_exhibitions_save ON exhibitions(save_id, status, start_week);
    CREATE TABLE IF NOT EXISTS exhibition_artworks (
      exhibition_id TEXT NOT NULL REFERENCES exhibitions(id) ON DELETE CASCADE,
      artwork_id TEXT NOT NULL REFERENCES artworks(id) ON DELETE CASCADE,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      display_order INTEGER NOT NULL,
      PRIMARY KEY(exhibition_id, artwork_id)
    );
    CREATE INDEX IF NOT EXISTS idx_exhibition_artworks_save ON exhibition_artworks(save_id, artwork_id);
  `);
}

function normalizedInput(database: DatabaseSync, saveId: string, input: ExhibitionInput): ExhibitionInput {
  const title = String(input.title ?? '').trim();
  const theme = String(input.theme ?? '').trim();
  const curatorialText = String(input.curatorialText ?? '').trim();
  if (title.length < 3 || title.length > 120) throw new Error('INVALID_TITLE');
  if (theme.length < 3 || theme.length > 160) throw new Error('INVALID_THEME');
  if (curatorialText.length < 20 || curatorialText.length > 5000) throw new Error('INVALID_CURATORIAL_TEXT');
  const durationWeeks = Number(input.durationWeeks);
  if (!Number.isInteger(durationWeeks) || durationWeeks < 1 || durationWeeks > 12) throw new Error('INVALID_DURATION');
  const floorLevel = Number(input.floorLevel);
  if (!Number.isInteger(floorLevel) || floorLevel < 0) throw new Error('FLOOR_NOT_FOUND');
  const promotion = String(input.promotion) as ExhibitionPromotion;
  const lighting = String(input.lighting) as ExhibitionLighting;
  if (!EXHIBITION_PROMOTIONS.some((item) => item.key === promotion)) throw new Error('INVALID_PROMOTION');
  if (!EXHIBITION_LIGHTING.some((item) => item.key === lighting)) throw new Error('INVALID_LIGHTING');
  const property = database.prepare('SELECT id FROM player_properties WHERE id = ? AND save_id = ?').get(String(input.playerPropertyId), saveId);
  if (!property) throw new Error('PROPERTY_NOT_FOUND');
  createPropertyPlan(database, saveId, String(input.playerPropertyId));
  const floor = database.prepare('SELECT id FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, String(input.playerPropertyId), floorLevel);
  if (!floor) throw new Error('FLOOR_NOT_FOUND');
  const artworkIds = [...new Set((Array.isArray(input.artworkIds) ? input.artworkIds : []).map(String))];
  if (artworkIds.length < 1 || artworkIds.length > 12) throw new Error('INVALID_ARTWORK_COUNT');
  for (const artworkId of artworkIds) {
    const artwork = database.prepare("SELECT id FROM artworks WHERE id = ? AND save_id = ? AND owner = 'player' AND availability = 'gallery' AND condition_status IN ('ok', 'damaged')").get(artworkId, saveId);
    if (!artwork) throw new Error('ARTWORK_NOT_EXHIBITABLE');
  }
  return {
    playerPropertyId: String(input.playerPropertyId), floorLevel, title, theme, curatorialText,
    durationWeeks, promotion, lighting, artworkIds,
  };
}

function replaceArtworkLinks(database: DatabaseSync, saveId: string, exhibitionId: string, artworkIds: string[]): void {
  database.prepare('DELETE FROM exhibition_artworks WHERE exhibition_id = ? AND save_id = ?').run(exhibitionId, saveId);
  const insert = database.prepare('INSERT INTO exhibition_artworks (exhibition_id, artwork_id, save_id, display_order) VALUES (?, ?, ?, ?)');
  artworkIds.forEach((artworkId, index) => insert.run(exhibitionId, artworkId, saveId, index));
}

export function createExhibition(database: DatabaseSync, saveId: string, rawInput: ExhibitionInput, week: number): string {
  ensureExhibitionSchema(database);
  const input = normalizedInput(database, saveId, rawInput);
  const id = randomUUID();
  database.prepare(`
    INSERT INTO exhibitions (
      id, save_id, player_property_id, floor_level, title, theme, curatorial_text,
      start_week, end_week, duration_weeks, status, promotion, lighting, opening_cost, created_week, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)
  `).run(
    id, saveId, input.playerPropertyId, input.floorLevel, input.title, input.theme, input.curatorialText,
    week, week + input.durationWeeks, input.durationWeeks, input.promotion, input.lighting,
    exhibitionOpeningCost(input.artworkIds.length, input.promotion), week, new Date().toISOString(),
  );
  replaceArtworkLinks(database, saveId, id, input.artworkIds);
  return id;
}

export function updateExhibition(database: DatabaseSync, saveId: string, exhibitionId: string, rawInput: ExhibitionInput, week: number): void {
  const existing = database.prepare("SELECT status FROM exhibitions WHERE id = ? AND save_id = ?").get(exhibitionId, saveId) as Row | undefined;
  if (!existing) throw new Error('EXHIBITION_NOT_FOUND');
  if (existing.status !== 'draft') throw new Error('EXHIBITION_NOT_EDITABLE');
  const input = normalizedInput(database, saveId, rawInput);
  database.prepare(`
    UPDATE exhibitions SET player_property_id = ?, floor_level = ?, title = ?, theme = ?, curatorial_text = ?,
      start_week = ?, end_week = ?, duration_weeks = ?, promotion = ?, lighting = ?, opening_cost = ?
    WHERE id = ? AND save_id = ?
  `).run(
    input.playerPropertyId, input.floorLevel, input.title, input.theme, input.curatorialText,
    week, week + input.durationWeeks, input.durationWeeks, input.promotion, input.lighting,
    exhibitionOpeningCost(input.artworkIds.length, input.promotion), exhibitionId, saveId,
  );
  replaceArtworkLinks(database, saveId, exhibitionId, input.artworkIds);
}

export function deleteExhibition(database: DatabaseSync, saveId: string, exhibitionId: string): void {
  const existing = database.prepare('SELECT status FROM exhibitions WHERE id = ? AND save_id = ?').get(exhibitionId, saveId) as Row | undefined;
  if (!existing) throw new Error('EXHIBITION_NOT_FOUND');
  if (existing.status !== 'draft') throw new Error('EXHIBITION_NOT_EDITABLE');
  database.prepare('DELETE FROM exhibition_artworks WHERE exhibition_id = ? AND save_id = ?').run(exhibitionId, saveId);
  database.prepare('DELETE FROM exhibitions WHERE id = ? AND save_id = ?').run(exhibitionId, saveId);
}

function artworkRowsForExhibition(database: DatabaseSync, saveId: string, exhibitionId: string): Row[] {
  return database.prepare(`
    SELECT a.*, ar.name AS artist_name, ar.is_fictional AS artist_fictional,
      ar.emerging AS artist_emerging, ar.potential AS artist_potential
    FROM exhibition_artworks ea
    JOIN artworks a ON a.id = ea.artwork_id AND a.save_id = ea.save_id
    JOIN artists ar ON ar.id = a.artist_id
    WHERE ea.exhibition_id = ? AND ea.save_id = ? ORDER BY ea.display_order
  `).all(exhibitionId, saveId) as Row[];
}

export function listExhibitionRows(database: DatabaseSync, saveId: string): Row[] {
  ensureExhibitionSchema(database);
  return database.prepare(`
    SELECT e.*, p.name AS gallery_name FROM exhibitions e
    JOIN player_properties pp ON pp.id = e.player_property_id
    JOIN properties p ON p.id = pp.property_id
    WHERE e.save_id = ? ORDER BY e.created_week DESC, e.rowid DESC LIMIT 100
  `).all(saveId) as Row[];
}

export function exhibitionArtworkRows(database: DatabaseSync, saveId: string, exhibitionId: string): Row[] {
  return artworkRowsForExhibition(database, saveId, exhibitionId);
}

export function openExhibition(database: DatabaseSync, saveId: string, exhibitionId: string, week: number, gameDate: string): void {
  const exhibition = database.prepare('SELECT * FROM exhibitions WHERE id = ? AND save_id = ?').get(exhibitionId, saveId) as Row | undefined;
  if (!exhibition) throw new Error('EXHIBITION_NOT_FOUND');
  if (exhibition.status !== 'draft') throw new Error('EXHIBITION_NOT_EDITABLE');
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row;
  const artworks = artworkRowsForExhibition(database, saveId, exhibitionId);
  if (artworks.length === 0) throw new Error('INVALID_ARTWORK_COUNT');
  for (const artwork of artworks) {
    if (artwork.owner !== 'player' || artwork.availability !== 'gallery' || !['ok', 'damaged'].includes(String(artwork.condition_status))) {
      throw new Error('ARTWORK_NOT_EXHIBITABLE');
    }
    const conflicting = database.prepare(`
      SELECT 1 AS present FROM exhibition_artworks ea
      JOIN exhibitions e ON e.id = ea.exhibition_id AND e.save_id = ea.save_id
      WHERE ea.save_id = ? AND ea.artwork_id = ? AND e.status = 'open' AND e.id <> ? LIMIT 1
    `).get(saveId, artwork.id, exhibitionId);
    if (conflicting) throw new Error('ARTWORK_ALREADY_EXHIBITED');
  }
  const cost = Number(exhibition.opening_cost);
  if (Number(save.cash) < cost) throw new Error('INSUFFICIENT_CASH');
  const playerPropertyId = String(exhibition.player_property_id);
  const floorLevel = Number(exhibition.floor_level);
  createPropertyPlan(database, saveId, playerPropertyId);
  for (const artwork of artworks) {
    assignArtworkToFloor(database, saveId, playerPropertyId, String(artwork.id), floorLevel, week);
  }
  database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(cost, new Date().toISOString(), saveId);
  database.prepare(`
    UPDATE exhibitions SET status = 'open', start_week = ?, end_week = ? WHERE id = ? AND save_id = ?
  `).run(week, week + Number(exhibition.duration_weeks), exhibitionId, saveId);
  insertTransaction(database, saveId, week, gameDate, 'exhibition_opening', -cost, String(exhibition.title), `Allestimento e promozione della mostra: ${exhibition.title}`);
  insertNews(database, saveId, week, gameDate, 'Mostre', `Apre «${exhibition.title}»`, `${artworks.length} opere, tema «${exhibition.theme}». ${String(exhibition.curatorial_text).slice(0, 240)}`, 'positive');
  insertLifeEvent(database, saveId, week, 0, 'exhibition', `Mostra aperta: ${exhibition.title}`, `${artworks.length} opere allestite al piano ${floorLevel}. Il progetto resta visitabile nel 3D e genererà visite ed effetti durante le prossime settimane.`, null, 'positive', true);
  const artistIds = [...new Set(artworks.map((artwork) => String(artwork.artist_id)))];
  for (const artistId of artistIds) recordArtistExhibition(database, saveId, artistId, week, String(exhibition.title));
}

export interface ExhibitionWeeklyResult {
  visitors: number;
  salesRevenue: number;
  salesCount: number;
  reputationEffect: number;
}

export function advanceExhibitions(database: DatabaseSync, saveId: string, week: number, gameDate: string): ExhibitionWeeklyResult {
  ensureExhibitionSchema(database);
  const result: ExhibitionWeeklyResult = { visitors: 0, salesRevenue: 0, salesCount: 0, reputationEffect: 0 };
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row;
  const rows = database.prepare("SELECT * FROM exhibitions WHERE save_id = ? AND status = 'open' ORDER BY rowid").all(saveId) as Row[];
  for (const exhibition of rows) {
    if (week > Number(exhibition.end_week)) {
      database.prepare("UPDATE exhibitions SET status = 'closed' WHERE id = ? AND save_id = ?").run(exhibition.id, saveId);
      insertLifeEvent(database, saveId, week, 5, 'exhibition', `Mostra conclusa: ${exhibition.title}`, `${exhibition.total_visitors} visite complessive, ${exhibition.total_sales} vendite e ${roundMoney(Number(exhibition.total_revenue))} USD di ricavi. Le opere invendute restano nella tua collezione.`, null, 'neutral', true);
      insertNews(database, saveId, week, gameDate, 'Mostre', `Si chiude «${exhibition.title}»`, `${exhibition.total_visitors} visite e ${exhibition.total_sales} vendite durante il progetto espositivo.`, 'neutral');
      continue;
    }
    if (week < Number(exhibition.start_week)) continue;
    const artworks = artworkRowsForExhibition(database, saveId, String(exhibition.id)).filter((artwork) => artwork.owner === 'player' && artwork.availability === 'gallery');
    const random = createRandom(`${save.seed}:${saveId}:${exhibition.id}:week:${week}`);
    const promotion = EXHIBITION_PROMOTIONS.find((item) => item.key === String(exhibition.promotion)) ?? EXHIBITION_PROMOTIONS[0];
    const lighting = EXHIBITION_LIGHTING.find((item) => item.key === String(exhibition.lighting)) ?? EXHIBITION_LIGHTING[1];
    const reputation = Number(save.reputation_commercial);
    const visitors = Math.max(0, Math.round((6 + artworks.length * 4) * promotion.reach * lighting.quality * (0.65 + reputation / 130) * (0.8 + random() * 0.4)));
    const reputationGain = roundMoney((0.12 + artworks.length * 0.025) * lighting.quality * (0.85 + random() * 0.3));
    result.visitors += visitors;
    result.reputationEffect = roundMoney(result.reputationEffect + reputationGain);
    database.prepare('UPDATE exhibitions SET total_visitors = total_visitors + ?, reputation_effect = reputation_effect + ? WHERE id = ? AND save_id = ?')
      .run(visitors, reputationGain, exhibition.id, saveId);

    const saleChance = Math.min(0.38, 0.07 + promotion.reach * 0.045 + reputation * 0.001);
    if (artworks.length > 0 && random() < saleChance) {
      const artwork = artworks[Math.floor(random() * artworks.length)];
      const price = roundMoney(Number(artwork.current_value) * (0.95 + random() * 0.25));
      const collector = database.prepare('SELECT * FROM collectors WHERE save_id = ? AND liquidity >= ? ORDER BY relationship DESC, liquidity DESC LIMIT 1').get(saveId, price) as Row | undefined;
      if (collector) {
        const collectorId = String(collector.id);
        const collectorName = String(collector.name);
        database.prepare("UPDATE artworks SET owner = ?, availability = 'collection', location = 'Collezione privata', asking_price = NULL WHERE id = ? AND save_id = ?")
          .run(`collector:${collectorId}`, artwork.id, saveId);
        database.prepare('UPDATE collectors SET liquidity = liquidity - ?, relationship = relationship + 3 WHERE id = ? AND save_id = ?').run(price, collectorId, saveId);
        removeArtworkPlacement(database, saveId, String(artwork.id));
        insertTransaction(database, saveId, week, gameDate, 'sale', price, collectorName, `Vendita durante la mostra «${exhibition.title}»: ${artwork.title}`, String(artwork.id));
        database.prepare('UPDATE exhibitions SET total_sales = total_sales + 1, total_revenue = total_revenue + ? WHERE id = ? AND save_id = ?').run(price, exhibition.id, saveId);
        recordCollectorSale(database, saveId, collectorId, collectorName, week, String(artwork.title), price, String(collector.preferred_category));
        insertNews(database, saveId, week, gameDate, 'Vendite', `${collectorName} acquista durante «${exhibition.title}»`, `«${artwork.title}» viene ceduta per ${roundMoney(price)} USD grazie al progetto espositivo.`, 'positive');
        insertLifeEvent(database, saveId, week, 4, 'exhibition', `Vendita durante «${exhibition.title}»`, `${collectorName} ha acquistato «${artwork.title}» dopo la visita alla mostra.`, collectorName, 'positive', true);
        result.salesRevenue = roundMoney(result.salesRevenue + price);
        result.salesCount += 1;
      }
    }
  }
  return result;
}

export function mapExhibition(row: Row, artworks: Exhibition['artworks']): Exhibition {
  return {
    id: String(row.id),
    playerPropertyId: String(row.player_property_id),
    galleryName: String(row.gallery_name),
    floorLevel: Number(row.floor_level),
    title: String(row.title),
    theme: String(row.theme),
    curatorialText: String(row.curatorial_text),
    startWeek: Number(row.start_week),
    endWeek: Number(row.end_week),
    durationWeeks: Number(row.duration_weeks),
    status: row.status as Exhibition['status'],
    promotion: String(row.promotion) as ExhibitionPromotion,
    lighting: String(row.lighting) as ExhibitionLighting,
    openingCost: Number(row.opening_cost),
    totalVisitors: Number(row.total_visitors),
    totalSales: Number(row.total_sales),
    totalRevenue: Number(row.total_revenue),
    reputationEffect: Number(row.reputation_effect),
    createdWeek: Number(row.created_week),
    artworks,
  };
}
