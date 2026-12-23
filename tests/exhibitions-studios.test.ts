import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { Appointment, Artwork, DashboardData, Exhibition, ExhibitionInput, GalleryPlan, Paginated, Relationship, SaveSummary, SimulationResult, StudioVisitResult } from '../shared/types';
import type { ArtistDetail } from '../client/lib/api';
import { createDatabase, type Row } from '../server/db';
import { createApp } from '../server/index';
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
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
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

async function newSave(seed: string, capital = 10000000, reputation = 40): Promise<SaveSummary> {
  const response = await request<SaveSummary>('/api/saves', 'POST', { ...gameInput(seed, capital), startingReputation: reputation });
  expect(response.status).toBe(201);
  return response.data;
}

async function setupCollection(seed: string, count = 2, capital = 10000000, reputation = 40): Promise<{ save: SaveSummary; propertyId: string; artworks: Artwork[] }> {
  const save = await newSave(seed, capital, reputation);
  const property = database.prepare('SELECT id FROM properties WHERE save_id = ? AND status = \'available\' ORDER BY area DESC LIMIT 1').get(save.id) as Row;
  const acquired = await request(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
  expect(acquired.status).toBe(200);
  const dashboard = await request<DashboardData>(`/api/saves/${save.id}`);
  const propertyId = dashboard.data.properties[0].id;
  const market = await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=48`);
  const selected = market.data.items.filter((item) => Number(item.askingPrice) > 0 && Number(item.askingPrice) < 500000).slice(0, count);
  expect(selected.length).toBe(count);
  for (const artwork of selected) {
    const bought = await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    expect(bought.status).toBe(200);
  }
  const inventory = await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=player&pageSize=48`);
  return { save, propertyId, artworks: inventory.data.items };
}

function exhibitionInput(propertyId: string, artworks: Artwork[], overrides: Partial<ExhibitionInput> = {}): ExhibitionInput {
  return {
    playerPropertyId: propertyId,
    floorLevel: 0,
    title: 'Materie della città',
    theme: 'Memoria e trasformazione urbana',
    curatorialText: 'Un percorso tra gesti minimi, tracce urbane e nuove prospettive per lo spazio della galleria.',
    durationWeeks: 2,
    promotion: 'local',
    lighting: 'focused',
    artworkIds: artworks.map((artwork) => artwork.id),
    ...overrides,
  };
}

async function emergingArtist(saveId: string): Promise<{ id: string; name: string }> {
  const response = await request<Paginated<{ id: string; name: string }>>(`/api/saves/${saveId}/artists?emerging=1&pageSize=1`);
  expect(response.status).toBe(200);
  return response.data.items[0];
}

describe('mostre curatoriali e studio degli artisti', () => {
  it('validates, updates and deletes curatorial drafts', async () => {
    const { save, propertyId, artworks } = await setupCollection('exhibition-drafts');
    const invalid = await request(`/api/saves/${save.id}/exhibitions`, 'POST', exhibitionInput(propertyId, artworks, { curatorialText: 'Troppo corto' }));
    expect(invalid.status).toBe(400);
    const empty = await request(`/api/saves/${save.id}/exhibitions`, 'POST', exhibitionInput(propertyId, artworks, { artworkIds: [] }));
    expect(empty.status).toBe(400);

    const created = await request<Exhibition>(`/api/saves/${save.id}/exhibitions`, 'POST', exhibitionInput(propertyId, artworks));
    expect(created.status).toBe(201);
    expect(created.data.status).toBe('draft');
    expect(created.data.artworks).toHaveLength(2);
    expect(created.data.openingCost).toBe(3700);

    const updated = await request<Exhibition>(`/api/saves/${save.id}/exhibitions/${created.data.id}`, 'PUT', exhibitionInput(propertyId, artworks, { title: 'Progetto rivisto', promotion: 'none', durationWeeks: 3 }));
    expect(updated.status).toBe(200);
    expect(updated.data.title).toBe('Progetto rivisto');
    expect(updated.data.openingCost).toBe(1200);
    expect(updated.data.durationWeeks).toBe(3);

    const disposable = await request<Exhibition>(`/api/saves/${save.id}/exhibitions`, 'POST', exhibitionInput(propertyId, artworks.slice(0, 1), { title: 'Bozza da eliminare' }));
    const removed = await request(`/api/saves/${save.id}/exhibitions/${disposable.data.id}`, 'DELETE');
    expect(removed.status).toBe(204);
    const list = await request<Exhibition[]>(`/api/saves/${save.id}/exhibitions`);
    expect(list.data.map((item) => item.id)).not.toContain(disposable.data.id);
  });

  it('opens real placements, prevents double booking, generates visits and closes on schedule', async () => {
    const { save, propertyId, artworks } = await setupCollection('exhibition-open');
    const before = await request<DashboardData>(`/api/saves/${save.id}`);
    const created = await request<Exhibition>(`/api/saves/${save.id}/exhibitions`, 'POST', exhibitionInput(propertyId, artworks, { durationWeeks: 1 }));
    const opened = await request<{ exhibition: Exhibition; dashboard: DashboardData }>(`/api/saves/${save.id}/exhibitions/${created.data.id}/open`, 'POST');
    expect(opened.status).toBe(200);
    expect(opened.data.exhibition.status).toBe('open');
    expect(opened.data.exhibition.endWeek).toBe(1);
    expect(before.data.metrics.cash - opened.data.dashboard.metrics.cash).toBeCloseTo(created.data.openingCost, 2);

    const plan = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${propertyId}/plan`);
    const placed = plan.data.placements.filter((placement) => artworks.some((artwork) => artwork.id === placement.artwork.id));
    expect(placed).toHaveLength(2);
    expect(placed.every((placement) => placement.floor.level === 0)).toBe(true);

    const conflicting = await request<Exhibition>(`/api/saves/${save.id}/exhibitions`, 'POST', exhibitionInput(propertyId, artworks.slice(0, 1), { title: 'Conflitto espositivo' }));
    const rejected = await request(`/api/saves/${save.id}/exhibitions/${conflicting.data.id}/open`, 'POST');
    expect(rejected.status).toBe(409);
    const lockedUpdate = await request(`/api/saves/${save.id}/exhibitions/${created.data.id}`, 'PUT', exhibitionInput(propertyId, artworks));
    expect(lockedUpdate.status).toBe(409);

    const firstWeek = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    expect(firstWeek.status).toBe(200);
    let list = await request<Exhibition[]>(`/api/saves/${save.id}/exhibitions`);
    const active = list.data.find((item) => item.id === created.data.id)!;
    expect(active.status).toBe('open');
    expect(active.totalVisitors).toBeGreaterThan(0);
    expect(firstWeek.data.reports[0].visitorsCount).toBeGreaterThanOrEqual(active.totalVisitors);

    await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    list = await request<Exhibition[]>(`/api/saves/${save.id}/exhibitions`);
    expect(list.data.find((item) => item.id === created.data.id)!.status).toBe('closed');
    const dashboard = await request<DashboardData>(`/api/saves/${save.id}`);
    expect(dashboard.data.life.events.some((event) => event.title === 'Mostra conclusa: Materie della città')).toBe(true);
  });

  it('visits a studio once per week and buys portfolio works with persistent effects', async () => {
    const save = await newSave('studio-portfolio');
    const artist = await emergingArtist(save.id);
    const initial = await request<ArtistDetail>(`/api/saves/${save.id}/artists/${artist.id}`);
    expect(initial.data.studio.visits).toBe(0);
    expect(initial.data.studio.portfolio).toEqual([]);

    const visit = await request<StudioVisitResult>(`/api/saves/${save.id}/artists/${artist.id}/studio-visit`, 'POST');
    expect(visit.status).toBe(200);
    expect(visit.data.alreadyVisited).toBe(false);
    expect(visit.data.newArtworks.length).toBeGreaterThan(0);
    expect(visit.data.portfolio.length).toBeGreaterThanOrEqual(visit.data.newArtworks.length);
    expect(visit.data.newArtworks[0].owner).toBe(`studio:${artist.id}`);

    const duplicate = await request<StudioVisitResult>(`/api/saves/${save.id}/artists/${artist.id}/studio-visit`, 'POST');
    expect(duplicate.data.alreadyVisited).toBe(true);
    expect(duplicate.data.newArtworks).toEqual([]);
    const detailed = await request<ArtistDetail>(`/api/saves/${save.id}/artists/${artist.id}`);
    expect(detailed.data.studio.visits).toBe(1);

    const relationships = await request<Relationship[]>(`/api/saves/${save.id}/relationships`);
    const relationship = relationships.data.find((item) => item.npcKey === `artist:${artist.id}`)!;
    expect(relationship.meetings).toBe(1);
    expect(relationship.notes.length).toBeGreaterThan(0);

    const before = await request<DashboardData>(`/api/saves/${save.id}`);
    const artwork = visit.data.portfolio[0];
    const purchase = await request<{ price: number; artwork: Artwork; dashboard: DashboardData }>(`/api/saves/${save.id}/artists/${artist.id}/portfolio/${artwork.id}/buy`, 'POST');
    expect(purchase.status).toBe(200);
    expect(purchase.data.artwork.owner).toBe('player');
    expect(purchase.data.artwork.availability).toBe('gallery');
    expect(before.data.metrics.cash - purchase.data.dashboard.metrics.cash).toBeCloseTo(purchase.data.price, 2);
    const after = await request<ArtistDetail>(`/api/saves/${save.id}/artists/${artist.id}`);
    expect(after.data.studio.portfolio.length).toBe(visit.data.portfolio.length - 1);
    const secondPurchase = await request(`/api/saves/${save.id}/artists/${artist.id}/portfolio/${artwork.id}/buy`, 'POST');
    expect(secondPurchase.status).toBe(409);
  });

  it('completes scheduled studio appointments through the weekly simulation', async () => {
    const save = await newSave('studio-agenda');
    const artist = await emergingArtist(save.id);
    const created = await request<Appointment>(`/api/saves/${save.id}/appointments`, 'POST', {
      week: 0, day: 2, slot: 'afternoon', kind: 'studio_visit', title: `Visita allo studio di ${artist.name}`,
      npcKey: `artist:${artist.id}`, npcName: artist.name,
    });
    expect(created.status).toBe(201);
    const simulated = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    expect(simulated.status).toBe(200);
    const appointments = await request<Appointment[]>(`/api/saves/${save.id}/appointments?week=0`);
    const completed = appointments.data.find((item) => item.id === created.data.id)!;
    expect(completed.status).toBe('done');
    expect(completed.outcome).toContain('studio');
    const detail = await request<ArtistDetail>(`/api/saves/${save.id}/artists/${artist.id}`);
    expect(detail.data.studio.visits).toBe(1);
    expect(detail.data.studio.portfolio.length).toBeGreaterThan(0);
  });

  it('includes exhibition sales in weekly revenue and sales counts', async () => {
    const { save, propertyId, artworks } = await setupCollection('exhibition-sales', 6, 100000000, 100);
    database.prepare('UPDATE collectors SET liquidity = 1000000000 WHERE save_id = ?').run(save.id);
    const first = await request<Exhibition>(`/api/saves/${save.id}/exhibitions`, 'POST', exhibitionInput(propertyId, artworks.slice(0, 3), { title: 'Prima mostra vendita', durationWeeks: 12, promotion: 'international' }));
    const second = await request<Exhibition>(`/api/saves/${save.id}/exhibitions`, 'POST', exhibitionInput(propertyId, artworks.slice(3, 6), { title: 'Seconda mostra vendita', durationWeeks: 12, promotion: 'international' }));
    expect((await request(`/api/saves/${save.id}/exhibitions/${first.data.id}/open`, 'POST')).status).toBe(200);
    expect((await request(`/api/saves/${save.id}/exhibitions/${second.data.id}/open`, 'POST')).status).toBe(200);

    let checked = false;
    for (let week = 1; week <= 12 && !checked; week += 1) {
      const simulated = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
      expect(simulated.status).toBe(200);
      const sales = database.prepare("SELECT amount FROM transactions WHERE save_id = ? AND week = ? AND description LIKE 'Vendita durante la mostra%'").all(save.id, week) as Row[];
      if (sales.length > 0) {
        const total = sales.reduce((sum, row) => sum + Number(row.amount), 0);
        expect(simulated.data.reports[0].salesCount).toBeGreaterThanOrEqual(sales.length);
        expect(simulated.data.reports[0].salesRevenue).toBeGreaterThanOrEqual(Math.round(total * 100) / 100);
        checked = true;
      }
    }
    expect(checked).toBe(true);
  });
});
