import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { Appointment, ConversationReply, ConversationTurn, DashboardData, GalleryLife, Paginated, Relationship, Artwork, SaveSummary, SimulationResult, StaffResponse } from '../shared/types';
import { createDatabase, type Row } from '../server/db';
import { createApp } from '../server/index';
import { createAppointment } from '../server/life';
import { gameInput } from './helpers';

let database: DatabaseSync;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  database = createDatabase(':memory:');
  const app = createApp(database);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  database.close();
});

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<{ status: number; data: T }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json();
  return { status: response.status, data: data as T };
}

async function newSave(seed: string): Promise<SaveSummary> {
  const response = await request<SaveSummary>('/api/saves', 'POST', gameInput(seed));
  expect(response.status).toBe(201);
  return response.data;
}

async function collectorFor(saveId: string): Promise<Relationship> {
  const relationships = await request<Relationship[]>(`/api/saves/${saveId}/relationships`);
  const collector = relationships.data.find((item) => item.npcType === 'collector');
  expect(collector).toBeDefined();
  return collector!;
}

describe('gallery life API', () => {
  it('exposes gallery life in the dashboard with seeded relationships', async () => {
    const save = await newSave('life-dashboard');
    const dashboard = await request<DashboardData>(`/api/saves/${save.id}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.data.life.week).toBe(0);
    expect(dashboard.data.life.todayLabel).toContain('settimana 0');
    expect(dashboard.data.life.events).toEqual([]);
    expect(dashboard.data.life.relationships.length).toBeGreaterThan(0);
    expect(dashboard.data.life.relationships[0].npcType).toBe('collector');
    expect(dashboard.data.life.relationships[0].personality.length).toBeGreaterThan(0);

    const life = await request<GalleryLife>(`/api/saves/${save.id}/life`);
    expect(life.status).toBe(200);
    expect(life.data.pendingCount).toBe(0);
    expect(life.data.gameDate).toBe(save.gameDate);
  });

  it('creates, reschedules and declines appointments with validation', async () => {
    const save = await newSave('life-appointments');
    const collector = await collectorFor(save.id);
    const created = await request<Appointment>(`/api/saves/${save.id}/appointments`, 'POST', {
      week: 0, day: 2, slot: 'evening', kind: 'private_viewing', title: 'Visita privata di prova',
      npcKey: collector.npcKey, npcName: collector.npcName, notes: 'Nota di contesto',
    });
    expect(created.status).toBe(201);
    expect(created.data.status).toBe('accepted');
    expect(created.data.npcName).toBe(collector.npcName);

    const invalidSlot = await request(`/api/saves/${save.id}/appointments`, 'POST', { week: 0, day: 2, slot: 'night', kind: 'meeting', title: 'Titolo valido' });
    expect(invalidSlot.status).toBe(400);
    const invalidDay = await request(`/api/saves/${save.id}/appointments`, 'POST', { week: 0, day: 9, slot: 'morning', kind: 'meeting', title: 'Titolo valido' });
    expect(invalidDay.status).toBe(400);
    const pastWeek = await request(`/api/saves/${save.id}/appointments`, 'POST', { week: -1, day: 1, slot: 'morning', kind: 'meeting', title: 'Titolo valido' });
    expect(pastWeek.status).toBe(400);
    const shortTitle = await request(`/api/saves/${save.id}/appointments`, 'POST', { week: 0, day: 1, slot: 'morning', kind: 'meeting', title: 'ab' });
    expect(shortTitle.status).toBe(400);

    const rescheduled = await request<Appointment>(`/api/saves/${save.id}/appointments/${created.data.id}/reschedule`, 'POST', { week: 1, day: 4, slot: 'morning' });
    expect(rescheduled.status).toBe(200);
    expect(rescheduled.data.day).toBe(4);
    expect(rescheduled.data.slot).toBe('morning');
    expect(rescheduled.data.week).toBe(1);

    const weekOne = await request<Appointment[]>(`/api/saves/${save.id}/appointments?week=1`);
    expect(weekOne.data.map((item) => item.id)).toContain(created.data.id);

    const declined = await request<Appointment>(`/api/saves/${save.id}/appointments/${created.data.id}/status`, 'POST', { status: 'declined' });
    expect(declined.status).toBe(200);
    expect(declined.data.status).toBe('declined');
    const locked = await request(`/api/saves/${save.id}/appointments/${created.data.id}/status`, 'POST', { status: 'accepted' });
    expect(locked.status).toBe(409);
  });

  it('delegates appointments to active employees only', async () => {
    const save = await newSave('life-delegation');
    const staff = await request<StaffResponse>(`/api/saves/${save.id}/staff`);
    const candidate = staff.data.candidates[0];
    const hired = await request(`/api/saves/${save.id}/staff/${candidate.id}/hire`, 'POST');
    expect(hired.status).toBe(200);

    const created = await request<Appointment>(`/api/saves/${save.id}/appointments`, 'POST', {
      week: 0, day: 1, slot: 'afternoon', kind: 'meeting', title: 'Riunione delegabile',
    });
    const rejected = await request(`/api/saves/${save.id}/appointments/${created.data.id}/status`, 'POST', { status: 'delegated', delegatedTo: 'nesuno' });
    expect(rejected.status).toBe(400);

    const delegated = await request<Appointment>(`/api/saves/${save.id}/appointments/${created.data.id}/status`, 'POST', { status: 'delegated', delegatedTo: candidate.id });
    expect(delegated.status).toBe(200);
    expect(delegated.data.status).toBe('delegated');
    expect(delegated.data.delegatedName).toBe(candidate.name);

    const reclaimed = await request<Appointment>(`/api/saves/${save.id}/appointments/${created.data.id}/status`, 'POST', { status: 'accepted' });
    expect(reclaimed.data.status).toBe('accepted');
    expect(reclaimed.data.delegatedTo).toBeNull();
  });

  it('holds contextual conversations with persistent effects and appointment creation', async () => {
    const save = await newSave('life-conversation');
    const collector = await collectorFor(save.id);
    const turn = await request<ConversationTurn>(`/api/saves/${save.id}/conversation?npcKey=${encodeURIComponent(collector.npcKey)}`);
    expect(turn.status).toBe(200);
    expect(turn.data.options.map((option) => option.id)).toContain('catch_up');
    expect(turn.data.options.map((option) => option.id)).toContain('private_viewing');
    expect(turn.data.message.length).toBeGreaterThan(20);

    const chat = await request<ConversationReply>(`/api/saves/${save.id}/conversation/reply`, 'POST', { npcKey: collector.npcKey, optionId: 'catch_up' });
    expect(chat.status).toBe(200);
    expect(chat.data.relationship.affinity).toBeGreaterThan(collector.affinity);
    expect(chat.data.relationship.meetings).toBe(collector.meetings + 1);
    expect(chat.data.relationship.notes.length).toBeGreaterThan(0);

    const viewing = await request<ConversationReply>(`/api/saves/${save.id}/conversation/reply`, 'POST', { npcKey: collector.npcKey, optionId: 'private_viewing' });
    expect(viewing.status).toBe(200);
    expect(viewing.data.appointment).not.toBeNull();
    expect(viewing.data.appointment!.status).toBe('accepted');
    expect(viewing.data.appointment!.npcKey).toBe(collector.npcKey);

    const agenda = await request<Appointment[]>(`/api/saves/${save.id}/appointments?week=0`);
    expect(agenda.data.map((item) => item.id)).toContain(viewing.data.appointment!.id);

    const unknownOption = await request(`/api/saves/${save.id}/conversation/reply`, 'POST', { npcKey: collector.npcKey, optionId: 'invalid' });
    expect(unknownOption.status).toBe(404);
    const unknownPerson = await request(`/api/saves/${save.id}/conversation?npcKey=collector:nessuno`);
    expect(unknownPerson.status).toBe(404);
  });

  it('completes accepted appointments during simulation and expires unanswered proposals', async () => {
    const save = await newSave('life-simulation');
    const collector = await collectorFor(save.id);
    const accepted = await request<Appointment>(`/api/saves/${save.id}/appointments`, 'POST', {
      week: 0, day: 3, slot: 'evening', kind: 'collector_visit', title: 'Visita conclusiva',
      npcKey: collector.npcKey, npcName: collector.npcName,
    });
    createAppointment(database, save.id, { week: 0, day: 1, slot: 'morning', kind: 'studio_visit', title: 'Proposta ignorata', createdWeek: 0 });

    const simulated = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    expect(simulated.status).toBe(200);
    expect(simulated.data.dashboard.save.week).toBe(1);
    expect(simulated.data.dashboard.life.events.length).toBeGreaterThan(0);

    const weekZero = await request<Appointment[]>(`/api/saves/${save.id}/appointments?week=0`);
    const done = weekZero.data.find((item) => item.id === accepted.data.id)!;
    expect(done.status).toBe('done');
    expect(done.outcome).toBeTruthy();
    const expired = weekZero.data.find((item) => item.title === 'Proposta ignorata')!;
    expect(expired.status).toBe('expired');

    const relationships = await request<Relationship[]>(`/api/saves/${save.id}/relationships`);
    const updated = relationships.data.find((item) => item.npcKey === collector.npcKey)!;
    expect(updated.meetings).toBeGreaterThanOrEqual(collector.meetings + 1);
    expect(updated.lastMeetingWeek).toBe(0);

    const eventTitles = simulated.data.dashboard.life.events.map((event) => event.title);
    expect(eventTitles).toContain('Visita conclusiva');
  });

  it('includes direct visit sales in the weekly report accounting', async () => {
    const save = await newSave('life-direct-sales');
    const collector = await collectorFor(save.id);
    database.prepare('UPDATE collectors SET liquidity = 100000000 WHERE id = ? AND save_id = ?').run(collector.npcKey.split(':')[1], save.id);

    const market = await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?page=1&pageSize=48&owner=market&sort=value_asc`);
    const cheap = market.data.items.filter((item) => Number(item.askingPrice) > 0 && Number(item.askingPrice) < 500000).slice(0, 3);
    expect(cheap.length).toBeGreaterThan(0);
    for (const artwork of cheap) {
      const bought = await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
      expect(bought.status).toBe(200);
    }

    let directSaleChecked = false;
    for (let week = 0; week < 12 && !directSaleChecked; week += 1) {
      database.prepare("UPDATE artworks SET availability = 'market', asking_price = current_value * 3 WHERE save_id = ? AND owner = 'player'").run(save.id);
      database.prepare('UPDATE relationships SET affinity = 100, trust = 100 WHERE save_id = ? AND npc_key = ?').run(save.id, collector.npcKey);
      const listed = database.prepare("SELECT id FROM artworks WHERE save_id = ? AND owner = 'player' AND availability = 'market' AND asking_price IS NOT NULL").all(save.id) as Row[];
      if (listed.length === 0) continue;
      await request<Appointment>(`/api/saves/${save.id}/appointments`, 'POST', {
        week, day: 2, slot: 'evening', kind: 'private_viewing', title: `Visita vendita settimana ${week}`,
        npcKey: collector.npcKey, npcName: collector.npcName,
      });
      const simulated = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
      expect(simulated.status).toBe(200);
      const directSales = database.prepare("SELECT amount FROM transactions WHERE save_id = ? AND week = ? AND description LIKE 'Vendita durante visita%'").all(save.id, week + 1) as Row[];
      if (directSales.length > 0) {
        const report = simulated.data.reports[0];
        const total = directSales.reduce((sum, row) => sum + Number(row.amount), 0);
        expect(report.week).toBe(week + 1);
        expect(report.salesCount).toBeGreaterThanOrEqual(directSales.length);
        expect(report.salesRevenue).toBeGreaterThanOrEqual(total);
        const relationship = database.prepare('SELECT sales FROM relationships WHERE save_id = ? AND npc_key = ?').get(save.id, collector.npcKey) as Row;
        expect(Number(relationship.sales)).toBeGreaterThanOrEqual(1);
        directSaleChecked = true;
      }
    }
    expect(directSaleChecked).toBe(true);
  });
});
