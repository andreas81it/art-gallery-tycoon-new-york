import type { DatabaseSync } from 'node:sqlite';
import type { Row } from './db.js';

export function advanceCityTime(database: DatabaseSync, saveId: string, deltaMinutes: number, now: string): void {
  if (!Number.isInteger(deltaMinutes) || deltaMinutes <= 0) return;
  const save = database.prepare('SELECT city_time_minutes, city_day_offset FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) return;
  const currentMinutes = Number(save.city_time_minutes ?? 540);
  const currentDayOffset = Number(save.city_day_offset ?? 0);
  const total = currentMinutes + deltaMinutes;
  const dayDelta = Math.floor(total / 1440);
  const minutes = ((total % 1440) + 1440) % 1440;
  database.prepare('UPDATE saves SET city_time_minutes = ?, city_day_offset = ?, updated_at = ? WHERE id = ?')
    .run(minutes, currentDayOffset + dayDelta, now, saveId);
}
