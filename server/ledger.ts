import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { roundMoney } from '../shared/rng.js';

export function insertTransaction(
  database: DatabaseSync,
  saveId: string,
  week: number,
  gameDate: string,
  type: string,
  amount: number,
  counterparty: string,
  description: string,
  artworkId: string | null = null,
): void {
  database.prepare(`
    INSERT INTO transactions (id, save_id, week, game_date, type, amount, counterparty, description, artwork_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), saveId, week, gameDate, type, roundMoney(amount), counterparty, description, artworkId);
}

export function insertNews(
  database: DatabaseSync,
  saveId: string,
  week: number,
  gameDate: string,
  category: string,
  headline: string,
  body: string,
  tone: 'positive' | 'negative' | 'neutral' = 'neutral',
): void {
  database.prepare(`
    INSERT INTO news (id, save_id, week, game_date, category, headline, body, tone)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), saveId, week, gameDate, category, headline, body, tone);
}
