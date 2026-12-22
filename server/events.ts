import type { DatabaseSync } from 'node:sqlite';
import type { EventConfiguration, EventQuote, GalleryEvent } from '../shared/types.js';
import { computeEventQuote } from '../shared/event-catalog.js';
import { createRandom, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';
import { getOperationalEffects, getSecurityScore } from './operations.js';
import { buildEventExperience, saveEventExperience } from './event-experience.js';

export function eventQuoteForProperty(
  database: DatabaseSync,
  saveId: string,
  playerPropertyId: string,
  configuration: EventConfiguration,
): EventQuote {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  const property = database.prepare(`
    SELECT pp.*, p.area FROM player_properties pp JOIN properties p ON p.id = pp.property_id
    WHERE pp.id = ? AND pp.save_id = ?
  `).get(playerPropertyId, saveId) as Row | undefined;
  if (!save || !property) throw new Error('PROPERTY_NOT_FOUND');
  const floor = database.prepare('SELECT 1 AS present FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, playerPropertyId, configuration.floorLevel);
  if (!floor) throw new Error('FLOOR_NOT_FOUND');
  const effects = getOperationalEffects(database, saveId);
  return computeEventQuote(configuration, {
    reputation: Number(save.reputation_commercial),
    securityScore: getSecurityScore(database, saveId),
    salesBonus: effects.salesBonus,
    area: Number(property.area),
  });
}

export function mapEvent(row: Row): GalleryEvent {
  return {
    id: String(row.id),
    playerPropertyId: String(row.player_property_id),
    floorLevel: Number(row.floor_level),
    eventType: String(row.event_type),
    title: String(row.title),
    eventWeek: Number(row.event_week),
    status: row.status as GalleryEvent['status'],
    ticketPrice: Number(row.ticket_price),
    totalCost: Number(row.total_cost),
    expectedVisitors: Number(row.expected_visitors),
    actualVisitors: row.actual_visitors === null ? null : Number(row.actual_visitors),
    revenue: Number(row.revenue),
    reputationEffect: Number(row.reputation_effect),
    popularityEffect: Number(row.popularity_effect),
    salesEffect: Number(row.sales_effect),
    configuration: JSON.parse(String(row.configuration)) as EventConfiguration,
  };
}

export function listEvents(database: DatabaseSync, saveId: string): GalleryEvent[] {
  const rows = database.prepare('SELECT * FROM gallery_events WHERE save_id = ? ORDER BY event_week DESC, rowid DESC LIMIT 100').all(saveId) as Row[];
  return rows.map(mapEvent);
}

export interface CompletedEvent {
  id: string;
  title: string;
  actualVisitors: number;
  revenue: number;
  reputationEffect: number;
  popularityEffect: number;
  salesEffect: number;
}

export function completeScheduledEvents(database: DatabaseSync, saveId: string, week: number): CompletedEvent[] {
  const save = database.prepare('SELECT seed FROM saves WHERE id = ?').get(saveId) as Row;
  const rows = database.prepare("SELECT * FROM gallery_events WHERE save_id = ? AND status = 'planned' AND event_week = ? ORDER BY rowid").all(saveId, week) as Row[];
  const completed: CompletedEvent[] = [];
  const update = database.prepare(`
    UPDATE gallery_events SET status = 'completed', actual_visitors = ?, revenue = ?,
      reputation_effect = ?, popularity_effect = ? WHERE id = ? AND save_id = ?
  `);
  for (const row of rows) {
    const random = createRandom(`${save.seed}:${week}:event:${row.event_type}:${row.title}:${row.event_week}`);
    const attendance = 0.75 + random() * 0.5;
    const actualVisitors = Math.max(0, Math.round(Number(row.expected_visitors) * attendance));
    const revenue = roundMoney(actualVisitors * Number(row.ticket_price));
    const reputationEffect = roundMoney(Number(row.reputation_effect) * (0.8 + random() * 0.4));
    const popularityEffect = roundMoney(Number(row.popularity_effect) * (0.8 + random() * 0.4));
    update.run(actualVisitors, revenue, reputationEffect, popularityEffect, row.id, saveId);
    const experience = buildEventExperience(database, saveId, { ...row, status: 'completed', actual_visitors: actualVisitors, revenue }, week, { visitorsCount: actualVisitors, predicted: false });
    saveEventExperience(database, saveId, experience, week);
    completed.push({
      id: String(row.id), title: String(row.title), actualVisitors, revenue,
      reputationEffect, popularityEffect, salesEffect: Number(row.sales_effect),
    });
  }
  return completed;
}
