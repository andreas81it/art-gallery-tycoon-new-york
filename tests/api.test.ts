import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { Artist, Artwork, Auction, DashboardData, EventExperience, EventQuote, GalleryEvent, GalleryPlan, InstallationResponse, NewGameInput, Paginated, Property, SaveSummary, SimulationResult, StaffResponse, Transaction } from '../shared/types';
import { createDatabase, type Row } from '../server/db';
import { createApp } from '../server/index';
import { advanceSimulation } from '../server/simulation';
import { gameInput } from './helpers';
import type { ArtistDetail } from '../client/lib/api';
import { createRandom } from '../shared/rng';
import { defaultEventConfiguration } from '../shared/event-catalog';
import { PRINT_EDITION_TOTAL } from '../server/print-editions';
import { EMERGING_ARTWORK_COUNT, EMERGING_ARTIST_COUNT } from '../server/artists';
import { artworkSpaceCost } from '../server/spatial';
import { INSTALLATION_CATALOG } from '../server/operations';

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

async function newSave(seed: string, capital = 10000000): Promise<SaveSummary> {
  const input: NewGameInput = gameInput(seed, capital);
  const response = await request<SaveSummary>('/api/saves', 'POST', input);
  expect(response.status).toBe(201);
  return response.data;
}

describe('game API', () => {
  it('validates input and paginates the massive catalog', async () => {
    const invalid = await request('/api/saves', 'POST', { ...gameInput('invalid'), startingCapital: 1 });
    expect(invalid.status).toBe(400);
    const save = await newSave('pagination');
    const first = await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?page=1&pageSize=24`);
    const second = await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?page=2&pageSize=24`);
    expect(first.status).toBe(200);
    expect(first.data.total).toBe(10240 + PRINT_EDITION_TOTAL + EMERGING_ARTWORK_COUNT);
    expect(first.data.totalPages).toBe(Math.ceil((10240 + PRINT_EDITION_TOTAL + EMERGING_ARTWORK_COUNT) / 24));
    expect(first.data.items).toHaveLength(24);
    expect(first.data.items[0].id).not.toBe(second.data.items[0].id);
    const artists = await request<Paginated<unknown>>(`/api/saves/${save.id}/artists?pageSize=24`);
    expect(artists.data.total).toBeGreaterThanOrEqual(1200);
    const properties = await request<Property[]>(`/api/saves/${save.id}/properties`);
    expect(properties.data).toHaveLength(30);
    const auctions = await request<Auction[]>(`/api/saves/${save.id}/auctions`);
    expect(auctions.data).toHaveLength(24);

    const firstImage = await fetch(`${baseUrl}/api/saves/${save.id}/artworks/${save.id}-artwork-0/image`);
    const secondImage = await fetch(`${baseUrl}/api/saves/${save.id}/artworks/${save.id}-artwork-1/image.svg`);
    expect(firstImage.headers.get('content-type')).toContain('image/svg+xml');
    expect(await firstImage.text()).not.toBe(await secondImage.text());
    const photograph = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?category=Fotografia&pageSize=1`)).data.items[0];
    expect(photograph.imageMode).toBe('museum');
    expect(photograph.artistFictional).toBe(false);
    const museumImage = await fetch(`${baseUrl}/api/saves/${save.id}/artworks/${photograph.id}/image`);
    expect(museumImage.headers.get('content-type')).toContain('image/jpeg');
    expect((await museumImage.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });

  it('buys a property atomically and rejects a double acquisition', async () => {
    const save = await newSave('property-purchase');
    const properties = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data;
    const property = properties[0];
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'purchase' });
    expect(acquired.status).toBe(200);
    expect(acquired.data.metrics.cash).toBeCloseTo(save.cash - property.price, 2);
    expect(acquired.data.metrics.realEstateValue).toBeCloseTo(property.price, 2);
    expect(acquired.data.properties[0].tenure).toBe('purchase');
    const duplicate = await request(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'purchase' });
    expect(duplicate.status).toBe(409);
    const dashboard = (await request<DashboardData>(`/api/saves/${save.id}`)).data;
    expect(dashboard.metrics.cash).toBeCloseTo(acquired.data.metrics.cash, 2);
    const ledger = (await request<Paginated<Transaction>>(`/api/saves/${save.id}/transactions`)).data;
    expect(ledger.total).toBe(1);
    expect(ledger.items[0].amount).toBeCloseTo(-property.price, 2);
  });

  it('creates a deterministic persistent plan for every floor and room', async () => {
    const save = await newSave('gallery-plan');
    const properties = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data;
    const property = properties.find((item) => item.floors === 2)!;
    expect(property).toBeDefined();
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'purchase' });
    const playerPropertyId = acquired.data.properties[0].id;
    const response = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(response.status).toBe(200);
    expect(response.data.playerProperty.id).toBe(playerPropertyId);
    expect(response.data.floors).toHaveLength(2);
    expect(response.data.floors.flatMap((floor) => floor.rooms).length).toBeGreaterThanOrEqual(Math.max(property.rooms, 2));
    response.data.floors.forEach((floor, level) => {
      expect(floor.level).toBe(level);
      expect(floor.width).toBeGreaterThan(0);
      expect(floor.depth).toBeGreaterThan(0);
      expect(floor.height).toBeGreaterThan(0);
      expect(floor.rooms.length).toBeGreaterThan(0);
      floor.rooms.forEach((room) => {
        expect(room.floorId).toBe(floor.id);
        expect(room.width).toBeGreaterThan(0);
        expect(room.depth).toBeGreaterThan(0);
        expect(room.exhibitionCapacity).toBeGreaterThanOrEqual(0);
      });
    });
    const repeated = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(repeated.data).toEqual(response.data);
    const storedFloors = database.prepare('SELECT COUNT(*) AS count FROM gallery_floors WHERE player_property_id = ?').get(playerPropertyId) as Row;
    const storedRooms = database.prepare('SELECT COUNT(*) AS count FROM gallery_rooms WHERE player_property_id = ?').get(playerPropertyId) as Row;
    expect(Number(storedFloors.count)).toBe(2);
    expect(Number(storedRooms.count)).toBe(response.data.floors.flatMap((floor) => floor.rooms).length);
    const backup = await request<{ data: { gallery_floors: unknown[]; gallery_rooms: unknown[] } }>(`/api/saves/${save.id}/backup`);
    expect(backup.data.data.gallery_floors).toHaveLength(2);
    expect(backup.data.data.gallery_rooms).toHaveLength(Number(storedRooms.count));
  });

  it('charges rent, deposit and recurring property obligations', async () => {
    const save = await newSave('property-rent');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data[1];
    const initialCost = property.deposit + property.monthlyRent;
    const rented = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    expect(rented.status).toBe(200);
    expect(rented.data.metrics.cash).toBeCloseTo(save.cash - initialCost, 2);
    const monthly = property.monthlyRent + property.monthlyCost;
    expect(rented.data.metrics.monthlyObligations).toBeCloseTo(monthly, 2);
    const simulation = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 4 });
    expect(simulation.status).toBe(200);
    expect(simulation.data.reports).toHaveLength(4);
    expect(simulation.data.reports[3].operatingCosts).toBeCloseTo(monthly, 2);
    expect(simulation.data.dashboard.metrics.cash).toBeCloseTo(rented.data.metrics.cash - monthly, 2);
  });

  it('buys, lists and unlists an artwork with real inventory and cash changes', async () => {
    const save = await newSave('artwork-trade');
    const market = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=1`)).data.items[0];
    const bought = await request<{ dashboard: DashboardData; artwork: Artwork }>(`/api/saves/${save.id}/artworks/${market.id}/buy`, 'POST');
    expect(bought.status).toBe(200);
    expect(bought.data.artwork.owner).toBe('player');
    expect(bought.data.artwork.availability).toBe('gallery');
    expect(bought.data.dashboard.metrics.artworkCount).toBe(1);
    expect(bought.data.dashboard.metrics.cash).toBeCloseTo(save.cash - Number(market.askingPrice), 2);
    const duplicate = await request(`/api/saves/${save.id}/artworks/${market.id}/buy`, 'POST');
    expect(duplicate.status).toBe(409);
    const listed = await request<Artwork>(`/api/saves/${save.id}/artworks/${market.id}/list`, 'POST', { askingPrice: market.currentValue });
    expect(listed.status).toBe(200);
    expect(listed.data.availability).toBe('market');
    expect(listed.data.owner).toBe('player');
    const unlisted = await request<Artwork>(`/api/saves/${save.id}/artworks/${market.id}/unlist`, 'POST');
    expect(unlisted.status).toBe(200);
    expect(unlisted.data.availability).toBe('gallery');
    expect(unlisted.data.askingPrice).toBeNull();
  });

  it('rejects an acquisition without spendable cash', async () => {
    const save = await newSave('insufficient-funds', 10000);
    const artwork = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_desc&pageSize=1`)).data.items[0];
    expect(Number(artwork.askingPrice)).toBeGreaterThan(save.cash);
    const response = await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    expect(response.status).toBe(400);
    const dashboard = (await request<DashboardData>(`/api/saves/${save.id}`)).data;
    expect(dashboard.metrics.cash).toBe(save.cash);
    expect(dashboard.metrics.artworkCount).toBe(0);
  });

  it('validates bids and settles a won auction against cash and inventory', async () => {
    const save = await newSave('auction-win');
    const auction = (await request<Auction[]>(`/api/saves/${save.id}/auctions`)).data[0];
    const minimum = auction.currentBid === 0 ? auction.startingBid : auction.currentBid + auction.minimumIncrement;
    const invalid = await request(`/api/saves/${save.id}/auctions/${auction.id}/bid`, 'POST', { amount: minimum - 1 });
    expect(invalid.status).toBe(400);
    const bid = await request<{ auction: Auction }>(`/api/saves/${save.id}/auctions/${auction.id}/bid`, 'POST', { amount: minimum });
    expect(bid.status).toBe(200);
    expect((await request<DashboardData>(`/api/saves/${save.id}`)).data.metrics.cash).toBe(save.cash);

    database.prepare("UPDATE auctions SET bidder = 'player', current_bid = ?, ends_week = 1 WHERE id = ?").run(minimum, auction.id);
    const simulation = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    expect(simulation.status).toBe(200);
    expect(simulation.data.dashboard.metrics.cash).toBeCloseTo(save.cash - minimum, 2);
    expect(simulation.data.dashboard.metrics.artworkCount).toBe(1);
    const settled = database.prepare('SELECT status FROM auctions WHERE id = ?').get(auction.id) as Row;
    expect(settled.status).toBe('won');
    expect(simulation.data.reports[0].purchaseCosts).toBeCloseTo(minimum, 2);
  });

  it('returns an unpaid lot to the market without changing inventory or cash', async () => {
    const save = await newSave('auction-unpaid', 10000);
    const auction = (await request<Auction[]>(`/api/saves/${save.id}/auctions`)).data[0];
    database.prepare("UPDATE auctions SET bidder = 'player', current_bid = 9999999, ends_week = 1 WHERE id = ?").run(auction.id);
    const simulation = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    expect(simulation.status).toBe(200);
    expect(simulation.data.dashboard.metrics.cash).toBe(save.cash);
    expect(simulation.data.dashboard.metrics.artworkCount).toBe(0);
    const settled = database.prepare('SELECT status FROM auctions WHERE id = ?').get(auction.id) as Row;
    const artwork = database.prepare('SELECT owner, availability FROM artworks WHERE id = ?').get(auction.artworkId) as Row;
    expect(settled.status).toBe('lost');
    expect(artwork.owner).toBe('Art dealer');
    expect(artwork.availability).toBe('market');
  });

  it('produces autonomous collector sales from actual listings', async () => {
    const save = await newSave('autonomous-sale-v1');
    const artwork = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=1`)).data.items[0];
    await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    await request(`/api/saves/${save.id}/artworks/${artwork.id}/list`, 'POST', { askingPrice: Math.max(1, Math.round(artwork.currentValue * 0.5)) });
    database.prepare('UPDATE saves SET reputation_commercial = 100, reputation_collectors = 100 WHERE id = ?').run(save.id);
    const cashBefore = (await request<DashboardData>(`/api/saves/${save.id}`)).data.metrics.cash;
    advanceSimulation(database, save.id, 12);
    const sold = database.prepare('SELECT owner, availability FROM artworks WHERE id = ?').get(artwork.id) as Row;
    expect(sold.owner).not.toBe('player');
    expect(sold.availability).toBe('collection');
    const dashboard = (await request<DashboardData>(`/api/saves/${save.id}`)).data;
    expect(dashboard.metrics.cash).toBeGreaterThan(cashBefore);
    expect(dashboard.metrics.artworkCount).toBe(0);
    const sale = database.prepare("SELECT * FROM transactions WHERE save_id = ? AND type = 'sale' AND artwork_id = ?").get(save.id, artwork.id) as Row;
    expect(sale).toBeDefined();
    expect(Number(sale.amount)).toBeGreaterThan(0);
  });

  it('hires specific roles and charges staff, installations and services in weekly reports', async () => {
    const save = await newSave('operations-economics');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data[0];
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const candidates = await request<StaffResponse>(`/api/saves/${save.id}/staff`);
    expect(candidates.status).toBe(200);
    expect(candidates.data.candidates).toHaveLength(24);
    expect(new Set(candidates.data.candidates.map((employee) => employee.role)).size).toBe(12);
    const candidate = candidates.data.candidates.find((employee) => employee.role === 'Sales Manager')!;
    const hired = await request<{ staff: StaffResponse; dashboard: DashboardData }>(`/api/saves/${save.id}/staff/${candidate.id}/hire`, 'POST');
    expect(hired.status).toBe(200);
    expect(hired.data.staff.employees).toHaveLength(1);
    expect(hired.data.dashboard.metrics.staffCount).toBe(1);
    expect(hired.data.dashboard.metrics.cash).toBeCloseTo(acquired.data.metrics.cash - candidate.hiringCost, 2);

    const catalog = await request<InstallationResponse>(`/api/saves/${save.id}/installations`);
    const alarm = catalog.data.catalog.find((item) => item.key === 'alarm')!;
    const cafe = catalog.data.catalog.find((item) => item.key === 'cafe')!;
    let cash = hired.data.dashboard.metrics.cash;
    for (const definition of [alarm, cafe]) {
      const installed = await request<{ installations: InstallationResponse; dashboard: DashboardData }>(`/api/saves/${save.id}/installations`, 'POST', { playerPropertyId, catalogKey: definition.key, floorLevel: 0 });
      expect(installed.status).toBe(200);
      cash -= definition.cost;
      expect(installed.data.dashboard.metrics.cash).toBeCloseTo(cash, 2);
    }
    const simulation = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 4 });
    expect(simulation.status).toBe(200);
    const monthly = property.monthlyRent + property.monthlyCost + candidate.salary + alarm.monthlyCost + cafe.monthlyCost;
    expect(simulation.data.reports[3].operatingCosts).toBeCloseTo(monthly, 2);
    simulation.data.reports.forEach((report) => expect(report.servicesRevenue).toBeCloseTo(cafe.serviceWeekly, 2));
    expect(simulation.data.dashboard.metrics.activeInstallations).toBe(2);
    expect(simulation.data.dashboard.metrics.securityScore).toBeGreaterThan(0);
    expect(simulation.data.dashboard.metrics.monthlyObligations).toBeCloseTo(monthly, 2);

    const installedAlarm = simulation.data.dashboard.metrics.activeInstallations === 2
      ? (await request<InstallationResponse>(`/api/saves/${save.id}/installations`)).data.installed.find((item) => item.key === 'alarm')!
      : null;
    expect(installedAlarm).not.toBeNull();
    const toggled = await request<{ dashboard: DashboardData }>(`/api/saves/${save.id}/installations/${installedAlarm!.id}`, 'PATCH', { active: false });
    expect(toggled.status).toBe(200);
    expect(toggled.data.dashboard.metrics.activeInstallations).toBe(1);
    expect(toggled.data.dashboard.metrics.monthlyObligations).toBeCloseTo(monthly - alarm.monthlyCost, 2);
    const backup = await request<{ data: { employees: unknown[]; gallery_installations: unknown[] } }>(`/api/saves/${save.id}/backup`);
    expect(backup.data.data.employees).toHaveLength(24);
    expect(backup.data.data.gallery_installations).toHaveLength(2);
  });

  it('starts and completes a real restoration with cost and availability changes', async () => {
    const save = await newSave('restoration-flow');
    const artwork = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=1`)).data.items[0];
    await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    database.prepare("UPDATE artworks SET condition = 40, condition_status = 'damaged', availability = 'gallery' WHERE id = ?").run(artwork.id);
    const invalidListing = await request(`/api/saves/${save.id}/artworks/${artwork.id}/list`, 'POST', { askingPrice: artwork.currentValue });
    expect(invalidListing.status).toBe(409);
    const before = (await request<DashboardData>(`/api/saves/${save.id}`)).data;
    const expectedCost = Math.round((400 + artwork.currentValue * 0.6 * 0.22) * 100) / 100;
    const restored = await request<{ artwork: Artwork; dashboard: DashboardData }>(`/api/saves/${save.id}/artworks/${artwork.id}/restore`, 'POST');
    expect(restored.status).toBe(200);
    expect(restored.data.artwork.conditionStatus).toBe('under_restoration');
    expect(restored.data.artwork.availability).toBe('restoration');
    expect(restored.data.dashboard.metrics.cash).toBeCloseTo(before.metrics.cash - expectedCost, 2);
    const duplicate = await request(`/api/saves/${save.id}/artworks/${artwork.id}/restore`, 'POST');
    expect(duplicate.status).toBe(409);

    const local = artwork.id.slice(save.id.length + 1);
    let nonce = 0;
    let safeSeed = '';
    while (nonce < 10000) {
      const candidateSeed = `restoration-safe-${nonce}`;
      const theft = createRandom(`${candidateSeed}:1:theft:${local}`)();
      const damage = createRandom(`${candidateSeed}:1:damage:${local}`)();
      const valueFactor = Math.min(2.2, 0.55 + artwork.currentValue / 180000);
      if (theft >= 0.0024 * valueFactor && damage >= 0.0064) { safeSeed = candidateSeed; break; }
      nonce += 1;
    }
    expect(safeSeed).not.toBe('');
    database.prepare('UPDATE saves SET seed = ? WHERE id = ?').run(safeSeed, save.id);
    database.prepare('UPDATE artworks SET restoration_week = 1 WHERE id = ?').run(artwork.id);
    const simulation = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    expect(simulation.data.reports[0].restorationsCount).toBe(1);
    expect(simulation.data.reports[0].incidentsCount).toBe(0);
    const completed = await request<{ artwork: Artwork }>(`/api/saves/${save.id}/artworks/${artwork.id}`);
    expect(completed.data.artwork.conditionStatus).toBe('ok');
    expect(completed.data.artwork.condition).toBe(72);
    expect(completed.data.artwork.availability).toBe('gallery');
  });

  it('persists artwork floor assignments and charges installation footprints against capacity', async () => {
    const save = await newSave('spatial-flow');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data.find((item) => item.floors === 2)!;
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const market = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=2`)).data.items;
    for (const artwork of market) await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    const initial = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(initial.data.placements).toHaveLength(2);
    const moved = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${market[0].id}`, 'PUT', { floorLevel: 1 });
    expect(moved.status).toBe(200);
    expect(moved.data.placements.find((placement) => placement.artwork.id === market[0].id)?.floor.level).toBe(1);
    const reopened = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(reopened.data.placements.find((placement) => placement.artwork.id === market[0].id)?.floor.level).toBe(1);

    const installed = await request<{ installations: InstallationResponse }>(`/api/saves/${save.id}/installations`, 'POST', { playerPropertyId, catalogKey: 'cafe', floorLevel: 0 });
    expect(installed.status).toBe(200);
    const cafe = installed.data.installations.installed[0];
    expect(cafe.floorLevel).toBe(0);
    expect(cafe.roomId).not.toBeNull();
    const cafeCost = INSTALLATION_CATALOG.find((item) => item.key === 'cafe')!.capacityCost;
    expect(cafe.capacityCost).toBe(cafeCost);
    const withCafe = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    const room = withCafe.data.floors.flatMap((floor) => floor.rooms).find((item) => item.id === cafe.roomId)!;
    const rawRoom = database.prepare('SELECT exhibition_capacity FROM gallery_rooms WHERE id = ?').get(cafe.roomId) as Row;
    expect(room.exhibitionCapacity).toBe(Math.max(0, Number(rawRoom.exhibition_capacity) - cafeCost));
    expect(withCafe.data.installations).toHaveLength(1);

    const installedUpstairs = await request<{ installations: InstallationResponse }>(`/api/saves/${save.id}/installations`, 'POST', { playerPropertyId, catalogKey: 'alarm', floorLevel: 1 });
    expect(installedUpstairs.status).toBe(200);
    expect(installedUpstairs.data.installations.installed.find((installation) => installation.key === 'alarm')?.floorLevel).toBe(1);
    const invalidFloor = await request(`/api/saves/${save.id}/installations`, 'POST', { playerPropertyId, catalogKey: 'cctv', floorLevel: 99 });
    expect(invalidFloor.status).toBe(404);

    database.prepare('UPDATE gallery_rooms SET exhibition_capacity = 0 WHERE floor_id = (SELECT id FROM gallery_floors WHERE player_property_id = ? AND level = 1)').run(playerPropertyId);
    const full = await request(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${market[1].id}`, 'PUT', { floorLevel: 1 });
    expect(full.status).toBe(409);
    await request(`/api/saves/${save.id}/artworks/${market[0].id}/list`, 'POST', { askingPrice: market[0].currentValue });
    const placement = database.prepare('SELECT COUNT(*) AS count FROM artwork_placements WHERE artwork_id = ?').get(market[0].id) as Row;
    expect(Number(placement.count)).toBe(0);
  });

  it('places, moves and removes artworks in a chosen room and repairs unlocated installations', async () => {
    const save = await newSave('room-placement-flow');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data.find((item) => item.floors === 2)!;
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const market = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=2`)).data.items;
    for (const artwork of market) await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    const initial = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(initial.data.placements).toHaveLength(2);

    const targetRoom = initial.data.floors.flatMap((floor) => floor.rooms).find((room) => room.exhibitionCapacity > 0)!;
    const targetFloor = initial.data.floors.find((floor) => floor.rooms.some((room) => room.id === targetRoom.id))!;
    const moved = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${market[0].id}`, 'PUT', { floorLevel: targetFloor.level, roomId: targetRoom.id });
    expect(moved.status).toBe(200);
    expect(moved.data.placements.find((placement) => placement.artwork.id === market[0].id)?.room.id).toBe(targetRoom.id);

    const missingRoom = await request(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${market[0].id}`, 'PUT', { floorLevel: targetFloor.level, roomId: 'room-does-not-exist' });
    expect(missingRoom.status).toBe(404);

    const removed = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${market[0].id}`, 'DELETE');
    expect(removed.status).toBe(200);
    expect(removed.data.placements.find((placement) => placement.artwork.id === market[0].id)).toBeUndefined();
    const replaced = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${market[0].id}`, 'PUT', { floorLevel: targetFloor.level, roomId: targetRoom.id });
    expect(replaced.status).toBe(200);
    expect(replaced.data.placements.find((placement) => placement.artwork.id === market[0].id)?.room.id).toBe(targetRoom.id);

    database.prepare(`
      INSERT INTO gallery_installations (id, save_id, player_property_id, catalog_key, name, kind, cost, monthly_cost, installed_week, active, floor_id, room_id)
      VALUES (?, ?, ?, 'alarm', 'Antifurto legacy', 'security', 12000, 450, 0, 1, NULL, NULL)
    `).run(`${save.id}-legacy-alarm`, save.id, playerPropertyId);
    const repaired = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    const alarm = repaired.data.installations.find((installation) => installation.id === `${save.id}-legacy-alarm`)!;
    expect(alarm.floorLevel).not.toBeNull();
    expect(alarm.roomId).not.toBeNull();

    const anotherRoom = repaired.data.floors.flatMap((floor) => floor.rooms).find((room) => room.id !== alarm.roomId)!;
    const anotherFloor = repaired.data.floors.find((floor) => floor.rooms.some((room) => room.id === anotherRoom.id))!;
    const relocated = await request<{ installations: InstallationResponse }>(`/api/saves/${save.id}/installations/${alarm.id}`, 'PATCH', { floorLevel: anotherFloor.level, roomId: anotherRoom.id });
    expect(relocated.status).toBe(200);
    expect(relocated.data.installations.installed.find((installation) => installation.id === alarm.id)?.roomId).toBe(anotherRoom.id);
  });

  it('places player artworks held in collection and keeps unavailable ones blocked', async () => {
    const save = await newSave('collection-placement');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data.find((item) => item.floors === 2)!;
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const market = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=2`)).data.items;
    for (const artwork of market) await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');

    database.prepare("UPDATE artworks SET availability = 'collection' WHERE id = ?").run(market[0].id);
    const moved = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${market[0].id}`, 'PUT', { floorLevel: 0 });
    expect(moved.status).toBe(200);
    expect(moved.data.placements.find((placement) => placement.artwork.id === market[0].id)).toBeDefined();
    const collected = await request<{ artwork: Artwork }>(`/api/saves/${save.id}/artworks/${market[0].id}`);
    expect(collected.data.artwork.availability).toBe('gallery');

    database.prepare("UPDATE artworks SET availability = 'restoration', condition_status = 'under_restoration' WHERE id = ?").run(market[1].id);
    const blocked = await request(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${market[1].id}`, 'PUT', { floorLevel: 0 });
    expect(blocked.status).toBe(409);
  });

  it('places player market listings by withdrawing them automatically', async () => {
    const save = await newSave('market-placement');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data.find((item) => item.floors === 2)!;
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const artwork = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=1`)).data.items[0];
    await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    await request(`/api/saves/${save.id}/artworks/${artwork.id}/list`, 'POST', { askingPrice: artwork.currentValue * 2 });
    const listed = await request<{ artwork: Artwork }>(`/api/saves/${save.id}/artworks/${artwork.id}`);
    expect(listed.data.artwork.availability).toBe('market');
    expect(listed.data.artwork.askingPrice).not.toBeNull();

    const placed = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/placements/${artwork.id}`, 'PUT', { floorLevel: 0 });
    expect(placed.status).toBe(200);
    expect(placed.data.placements.find((placement) => placement.artwork.id === artwork.id)).toBeDefined();
    const after = await request<{ artwork: Artwork }>(`/api/saves/${save.id}/artworks/${artwork.id}`);
    expect(after.data.artwork.availability).toBe('gallery');
    expect(after.data.artwork.askingPrice).toBeNull();
  });

  it('withdraws every player listing at once and returns artworks to the gallery', async () => {
    const save = await newSave('unlist-all-flow');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data.find((item) => item.floors === 2)!;
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const market = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=2`)).data.items;
    for (const artwork of market) {
      await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
      await request(`/api/saves/${save.id}/artworks/${artwork.id}/list`, 'POST', { askingPrice: artwork.currentValue * 2 });
    }
    const listed = await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=player&pageSize=48`);
    expect(listed.data.items.every((artwork) => artwork.availability === 'market')).toBe(true);

    const result = await request<{ dashboard: DashboardData }>(`/api/saves/${save.id}/artworks/unlist-all`, 'POST');
    expect(result.status).toBe(200);
    const after = await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=player&pageSize=48`);
    expect(after.data.items.every((artwork) => artwork.availability === 'gallery' && artwork.askingPrice === null)).toBe(true);
    const plan = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(plan.data.placements.length).toBeGreaterThan(0);
  });

  it('offers generous per-floor capacity and charges large artworks more slots', async () => {
    expect(artworkSpaceCost({ width: 1, height: 1 })).toBe(1);
    expect(artworkSpaceCost({ width: 1.5, height: 2 })).toBe(2);
    expect(artworkSpaceCost({ width: 2.5, height: 2.4 })).toBe(3);
    const save = await newSave('capacity-flow');
    const properties = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data;
    const property = [...properties].sort((a, b) => b.area - a.area)[0];
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const plan = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(plan.status).toBe(200);
    const rooms = plan.data.floors.flatMap((floor) => floor.rooms);
    const totalCapacity = rooms.reduce((total, room) => total + room.exhibitionCapacity, 0);
    expect(totalCapacity).toBeGreaterThanOrEqual(8);
    expect(rooms.some((room) => room.type === 'exhibition' && room.exhibitionCapacity >= 4)).toBe(true);
  });

  it('signs exclusivity contracts with emerging artists and discounts their artworks', async () => {
    const save = await newSave('contract-flow');
    const artists = await request<Paginated<Artist>>(`/api/saves/${save.id}/artists?emerging=1&pageSize=5`);
    expect(artists.data.total).toBe(EMERGING_ARTIST_COUNT);
    const emerging = artists.data.items[0];
    expect(emerging.emerging).toBe(true);
    expect(emerging.interests.length).toBeGreaterThan(0);
    expect(emerging.character.length).toBeGreaterThan(0);
    expect(emerging.potential).toBeGreaterThanOrEqual(52);
    expect(emerging.age).toBeGreaterThan(0);

    const detail = await request<ArtistDetail>(`/api/saves/${save.id}/artists/${emerging.id}`);
    expect(detail.status).toBe(200);
    expect(detail.data.artworks.length).toBeGreaterThanOrEqual(2);
    expect(detail.data.contractOffer).not.toBeNull();
    const artwork = detail.data.artworks.find((item) => item.availability === 'market' && item.askingPrice !== null)!;
    expect(artwork.askingPrice!).toBeLessThan(20000);

    const before = await request<DashboardData>(`/api/saves/${save.id}`);
    const signed = await request<DashboardData>(`/api/saves/${save.id}/artists/${emerging.id}/contract`, 'POST', { years: 2 });
    expect(signed.status).toBe(200);
    const after = await request<DashboardData>(`/api/saves/${save.id}`);
    expect(after.data.save.cash).toBeLessThan(before.data.save.cash);

    const duplicate = await request(`/api/saves/${save.id}/artists/${emerging.id}/contract`, 'POST', { years: 1 });
    expect(duplicate.status).toBe(409);

    const detailAfter = await request<ArtistDetail>(`/api/saves/${save.id}/artists/${emerging.id}`);
    expect(detailAfter.data.artist.activeContract).not.toBeNull();
    expect(detailAfter.data.artist.activeContract!.years).toBe(2);

    const bought = await request<{ artwork: Artwork }>(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    expect(bought.status).toBe(200);
    const expectedPrice = Math.round(Number(artwork.askingPrice) * 0.8 * 100) / 100;
    expect(bought.data.artwork.purchasePrice).toBeCloseTo(expectedPrice, 2);
  });

  it('serves a procedural fallback when a museum image asset is missing', async () => {
    const save = await newSave('image-fallback');
    const photograph = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?category=Fotografia&pageSize=1`)).data.items[0];
    database.prepare("UPDATE artworks SET asset_path = 'assets/missing-file.jpg' WHERE id = ?").run(photograph.id);
    const response = await fetch(`${baseUrl}/api/saves/${save.id}/artworks/${photograph.id}/image`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('image/svg+xml');
    expect(response.headers.get('x-artwork-image-fallback')).toBe('museum-asset-missing');
    const body = await response.text();
    expect(body).toContain('<svg');
    expect(response.headers.get('cache-control')).toBe('no-cache');

    const forced = await fetch(`${baseUrl}/api/saves/${save.id}/artworks/${photograph.id}/image?format=svg`);
    expect(forced.status).toBe(200);
    expect(forced.headers.get('content-type')).toContain('image/svg+xml');
    expect(forced.headers.get('cache-control')).toBe('no-cache');
  });

  it('updates opening schedule, staffing costs, visitors and ticket revenue', async () => {
    const save = await newSave('schedule-flow');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data[0];
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const staff = await request<StaffResponse>(`/api/saves/${save.id}/staff`);
    const candidate = staff.data.candidates.find((employee) => employee.role === 'Sales Manager')!;
    await request(`/api/saves/${save.id}/staff/${candidate.id}/hire`, 'POST');
    const invalid = await request(`/api/saves/${save.id}/properties/${playerPropertyId}/schedule`, 'PATCH', { openDays: [], openTime: '10:00', closeTime: '18:00', ticketPrice: 20 });
    expect(invalid.status).toBe(400);
    const scheduled = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/schedule`, 'PATCH', { openDays: [1, 3, 5], openTime: '10:00', closeTime: '12:00', ticketPrice: 25 });
    expect(scheduled.status).toBe(200);
    expect(scheduled.data.playerProperty.openDays).toEqual([1, 3, 5]);
    expect(scheduled.data.playerProperty.ticketPrice).toBe(25);
    const before = await request<DashboardData>(`/api/saves/${save.id}`);
    const staffingMultiplier = 0.55 + 0.45 * 6 / 40;
    const expectedMonthly = property.monthlyRent + property.monthlyCost * 0.25 + candidate.salary * staffingMultiplier;
    expect(before.data.metrics.monthlyObligations).toBeCloseTo(expectedMonthly, 2);
    const simulation = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 4 });
    expect(simulation.status).toBe(200);
    expect(simulation.data.reports[0].visitorsCount).toBeGreaterThan(0);
    expect(simulation.data.reports[0].ticketRevenue).toBeCloseTo(simulation.data.reports[0].visitorsCount * 25, 2);
    expect(simulation.data.reports[0].servicesRevenue).toBeCloseTo(simulation.data.reports[0].ticketRevenue, 2);
    expect(Math.abs(simulation.data.reports[3].operatingCosts - expectedMonthly)).toBeLessThanOrEqual(0.02);
  });

  it('reports the gallery location of each player artwork in the collection', async () => {
    const save = await newSave('collection-location');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data[0];
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const market = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=2`)).data.items;
    for (const artwork of market) await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    const collection = await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=player&pageSize=10`);
    const located = collection.data.items.filter((item) => item.placementInfo);
    expect(located.length).toBeGreaterThan(0);
    expect(located[0].placementInfo?.galleryName).toBe(property.name);
    expect(located[0].placementInfo?.roomName).toBeTruthy();
    expect(located[0].placementInfo?.floorName).toBeTruthy();
  });

  it('builds a 3D event experience with visitors, catering and artwork interest report', async () => {
    const save = await newSave('event-experience-flow');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data.find((item) => item.floors === 2)!;
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const market = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=6`)).data.items;
    for (const artwork of market) await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);

    const configuration = {
      ...defaultEventConfiguration(0), title: 'Notte dei collezionisti', eventWeek: 1, floorLevel: 0, ticketPrice: 25,
      foodType: 'finger', foodQuality: 'alta', wineType: 'entrambi', whiteWine: 'chardonnay', redWine: 'merlot', wineQuality: 'alta',
      cocktailType: 'signature', cocktailQuality: 'alta', champagneType: 'brut', champagneQuality: 'media', softDrinkType: 'bio', softDrinkQuality: 'media',
    };
    const created = await request<{ event: GalleryEvent }>(`/api/saves/${save.id}/events`, 'POST', { playerPropertyId, configuration });
    expect(created.status).toBe(201);
    const eventId = created.data.event.id;

    const preview = await request<EventExperience>(`/api/saves/${save.id}/events/${eventId}/experience`);
    expect(preview.status).toBe(200);
    expect(preview.data.simulation.predicted).toBe(true);
    expect(preview.data.simulation.visitors.length).toBeGreaterThan(0);

    await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    const experience = await request<EventExperience>(`/api/saves/${save.id}/events/${eventId}/experience`);
    expect(experience.status).toBe(200);
    const simulation = experience.data.simulation;
    expect(simulation.predicted).toBe(false);
    expect(simulation.visitorsCount).toBeGreaterThan(0);
    expect(simulation.visitors.length).toBe(simulation.representedVisitors);
    expect(simulation.report.actualVisitors).toBe(simulation.visitorsCount);
    expect(simulation.report.catering.length).toBeGreaterThanOrEqual(4);
    expect(simulation.report.artworks.length).toBeGreaterThan(0);
    expect(simulation.report.artworks[0].visits).toBeGreaterThan(0);
    expect(simulation.report.satisfaction).toBeGreaterThanOrEqual(0);
    expect(simulation.report.satisfaction).toBeLessThanOrEqual(100);
    expect(simulation.report.highlights.length).toBeGreaterThan(0);
    expect(simulation.buffet?.items.length).toBeGreaterThan(0);
    expect(simulation.rooms.length).toBeGreaterThan(0);
    const targeted = simulation.visitors.filter((visitor) => visitor.targetArtworkId !== null).length;
    expect(targeted).toBeGreaterThan(0);
  });

  it('quotes catering choices and completes a scheduled event with real effects', async () => {
    const save = await newSave('event-flow');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data.find((item) => item.floors === 2)!;
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const configuration = {
      ...defaultEventConfiguration(0), title: 'Collettiva d’inverno', eventWeek: 1, floorLevel: 1, ticketPrice: 30,
      foodType: 'dinner', foodQuality: 'gourmet', wineType: 'entrambi', whiteWine: 'chardonnay', redWine: 'nebbiolo', wineQuality: 'grand-cru',
      cocktailType: 'signature', cocktailQuality: 'alta', champagneType: 'blanc', champagneQuality: 'grand-cru', softDrinkType: 'bio', softDrinkQuality: 'alta',
    };
    const quoted = await request<EventQuote>(`/api/saves/${save.id}/events/quote`, 'POST', { playerPropertyId, configuration });
    expect(quoted.status).toBe(200);
    expect(quoted.data.totalCost).toBeGreaterThan(quoted.data.baseCost);
    expect(quoted.data.beverageCost).toBeGreaterThan(0);
    expect(quoted.data.expectedVisitors).toBeGreaterThan(0);
    const lowerQuality = await request<EventQuote>(`/api/saves/${save.id}/events/quote`, 'POST', { playerPropertyId, configuration: { ...configuration, wineQuality: 'base', champagneType: 'none' } });
    expect(lowerQuality.data.totalCost).toBeLessThan(quoted.data.totalCost);
    expect(lowerQuality.data.qualityScore).toBeLessThan(quoted.data.qualityScore);
    const created = await request<{ event: GalleryEvent; dashboard: DashboardData }>(`/api/saves/${save.id}/events`, 'POST', { playerPropertyId, configuration });
    expect(created.status).toBe(201);
    expect(created.data.event.status).toBe('planned');
    expect(created.data.dashboard.metrics.cash).toBeCloseTo(acquired.data.metrics.cash - quoted.data.totalCost, 2);
    const simulation = await request<SimulationResult>(`/api/saves/${save.id}/simulate`, 'POST', { weeks: 1 });
    expect(simulation.data.reports[0].eventsCount).toBe(1);
    expect(simulation.data.reports[0].eventsRevenue).toBeGreaterThan(0);
    expect(simulation.data.reports[0].servicesRevenue).toBeCloseTo(simulation.data.reports[0].eventsRevenue, 2);
    expect(simulation.data.dashboard.reputation.commercial).toBeGreaterThan(40);
    const events = await request<GalleryEvent[]>(`/api/saves/${save.id}/events`);
    expect(events.data[0].status).toBe('completed');
    expect(events.data[0].actualVisitors).toBeGreaterThan(0);
    expect(events.data[0].revenue).toBeCloseTo(simulation.data.reports[0].eventsRevenue, 2);
  });

  it('excludes stolen art from net worth and supports failed and successful recovery attempts', async () => {
    const save = await newSave('recovery-flow');
    const artwork = (await request<Paginated<Artwork>>(`/api/saves/${save.id}/artworks?owner=market&sort=value_asc&pageSize=1`)).data.items[0];
    await request(`/api/saves/${save.id}/artworks/${artwork.id}/buy`, 'POST');
    database.prepare("UPDATE artworks SET condition_status = 'stolen', availability = 'stolen', theft_week = 0 WHERE id = ?").run(artwork.id);
    const stolenDashboard = (await request<DashboardData>(`/api/saves/${save.id}`)).data;
    expect(stolenDashboard.metrics.artworkCount).toBe(0);
    expect(stolenDashboard.metrics.inventoryValue).toBe(0);
    expect(stolenDashboard.metrics.stolenArtworks).toBe(1);
    const local = artwork.id.slice(save.id.length + 1);
    const cost = Math.round((1000 + artwork.currentValue * 0.025) * 100) / 100;

    let failSeed = '';
    for (let nonce = 0; nonce < 1000 && !failSeed; nonce += 1) {
      const candidate = `recovery-fail-${nonce}`;
      if (createRandom(`${candidate}:0:recovery:${local}`)() >= 0.28) failSeed = candidate;
    }
    database.prepare('UPDATE saves SET seed = ? WHERE id = ?').run(failSeed, save.id);
    const failed = await request<{ recovered: boolean; cost: number; artwork: Artwork; dashboard: DashboardData }>(`/api/saves/${save.id}/artworks/${artwork.id}/recover`, 'POST');
    expect(failed.status).toBe(200);
    expect(failed.data.recovered).toBe(false);
    expect(failed.data.cost).toBeCloseTo(cost, 2);
    expect(failed.data.artwork.conditionStatus).toBe('stolen');
    expect(failed.data.dashboard.metrics.cash).toBeCloseTo(stolenDashboard.metrics.cash - cost, 2);
    const duplicate = await request(`/api/saves/${save.id}/artworks/${artwork.id}/recover`, 'POST');
    expect(duplicate.status).toBe(409);

    let winSeed = '';
    for (let nonce = 0; nonce < 1000 && !winSeed; nonce += 1) {
      const candidate = `recovery-win-${nonce}`;
      if (createRandom(`${candidate}:1:recovery:${local}`)() < 0.28) winSeed = candidate;
    }
    database.prepare('UPDATE saves SET seed = ?, week = 1 WHERE id = ?').run(winSeed, save.id);
    const recovered = await request<{ recovered: boolean; artwork: Artwork; dashboard: DashboardData }>(`/api/saves/${save.id}/artworks/${artwork.id}/recover`, 'POST');
    expect(recovered.status).toBe(200);
    expect(recovered.data.recovered).toBe(true);
    expect(recovered.data.artwork.conditionStatus).toBe('damaged');
    expect(recovered.data.artwork.availability).toBe('gallery');
    expect(recovered.data.dashboard.metrics.artworkCount).toBe(1);
    expect(recovered.data.dashboard.metrics.stolenArtworks).toBe(0);
  });

  it('persists soundtrack preferences and gates gallery music behind filodiffusione', async () => {
    const save = await newSave('gallery-audio');
    const property = (await request<Property[]>(`/api/saves/${save.id}/properties`)).data.find((item) => item.floors === 2)!;
    const acquired = await request<DashboardData>(`/api/saves/${save.id}/properties/${property.id}/acquire`, 'POST', { mode: 'rent' });
    const playerPropertyId = acquired.data.properties[0].id;
    const blocked = await request(`/api/saves/${save.id}/properties/${playerPropertyId}/music`, 'PATCH', { genre: 'techno', enabled: true });
    expect(blocked.status).toBe(409);
    const installed = await request<{ installations: InstallationResponse }>(`/api/saves/${save.id}/installations`, 'POST', { playerPropertyId, catalogKey: 'filodiffusione', floorLevel: 1 });
    expect(installed.status).toBe(200);
    expect(installed.data.installations.installed[0].floorLevel).toBe(1);
    const music = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/music`, 'PATCH', { genre: 'techno', enabled: true });
    expect(music.status).toBe(200);
    expect(music.data.playerProperty.musicGenre).toBe('techno');
    expect(music.data.playerProperty.musicEnabled).toBe(true);
    const reopened = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(reopened.data.playerProperty.musicGenre).toBe('techno');
    expect(reopened.data.playerProperty.musicEnabled).toBe(true);
    const settings = await request<DashboardData>(`/api/saves/${save.id}/settings`, 'PATCH', { soundtrackEnabled: true, soundtrackVolume: 0.55 });
    expect(settings.data.save.settings).toMatchObject({ quality: 'high', soundtrackEnabled: true, soundtrackVolume: 0.55 });
    const installationId = installed.data.installations.installed[0].id;
    const disabled = await request<{ installations: InstallationResponse }>(`/api/saves/${save.id}/installations/${installationId}`, 'PATCH', { active: false });
    expect(disabled.status).toBe(200);
    const afterDisable = await request<GalleryPlan>(`/api/saves/${save.id}/properties/${playerPropertyId}/plan`);
    expect(afterDisable.data.playerProperty.musicEnabled).toBe(false);
    const invalid = await request(`/api/saves/${save.id}/properties/${playerPropertyId}/music`, 'PATCH', { genre: 'rock', enabled: false });
    expect(invalid.status).toBe(400);
  });

  it('persists settings, exports a complete backup and deletes a save', async () => {
    const save = await newSave('backup-settings');
    const settings = await request<DashboardData>(`/api/saves/${save.id}/settings`, 'PATCH', { quality: 'low' });
    expect(settings.status).toBe(200);
    expect(settings.data.save.settings.quality).toBe('low');
    const backup = await request<{ data: { artworks: unknown[]; save: Row } }>(`/api/saves/${save.id}/backup`);
    expect(backup.status).toBe(200);
    expect(backup.data.data.artworks).toHaveLength(10240 + PRINT_EDITION_TOTAL + EMERGING_ARTWORK_COUNT);
    expect(backup.data.data.save.seed).toBe('backup-settings');
    const removed = await request(`/api/saves/${save.id}`, 'DELETE');
    expect(removed.status).toBe(204);
    expect((await request(`/api/saves/${save.id}`)).status).toBe(404);
  });
});
