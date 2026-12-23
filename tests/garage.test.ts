import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import type { DashboardData, Paginated, SaveSummary, Transaction } from '../shared/types';
import type { CityGarage } from '../shared/vehicle';
import { VEHICLE_CATALOG_BY_KEY } from '../shared/vehicle';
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
  return { status: response.status, data: (response.status === 204 ? null : await response.json()) as T };
}

async function newSave(seed: string, capital = 100000): Promise<SaveSummary> {
  const response = await request<SaveSummary>('/api/saves', 'POST', gameInput(seed, capital));
  expect(response.status).toBe(201);
  return response.data;
}

describe('persistent personal garage', () => {
  it('purchases atomically, records the ledger and preserves net worth', async () => {
    const save = await newSave('garage-purchase');
    const empty = await request<CityGarage>(`/api/saves/${save.id}/garage`);
    expect(empty.data.vehicles).toEqual([]);
    const invalid = await request(`/api/saves/${save.id}/garage/purchase`, 'POST', { catalogKey: 'unknown', color: '#20242a' });
    expect(invalid.status).toBe(400);
    const purchased = await request<{ garage: CityGarage; dashboard: DashboardData }>(`/api/saves/${save.id}/garage/purchase`, 'POST', { catalogKey: 'executive', color: '#20242a' });
    expect(purchased.status).toBe(201);
    const vehicle = purchased.data.garage.vehicles[0];
    expect(purchased.data.garage.activeVehicleId).toBe(vehicle.id);
    expect(vehicle.positionInitialized).toBe(false);
    expect(vehicle.residualValue).toBe(VEHICLE_CATALOG_BY_KEY.executive.price);
    expect(purchased.data.dashboard.metrics.cash).toBe(save.cash - vehicle.purchasePrice);
    expect(purchased.data.dashboard.metrics.vehicleValue).toBe(vehicle.purchasePrice);
    expect(purchased.data.dashboard.metrics.netWorth).toBeCloseTo(save.cash, 2);
    const ledger = await request<Paginated<Transaction>>(`/api/saves/${save.id}/transactions`);
    expect(ledger.data.total).toBe(1);
    expect(ledger.data.items[0].type).toBe('vehicle_purchase');
    expect(ledger.data.items[0].amount).toBe(-vehicle.purchasePrice);
  });

  it('rejects insufficient funds without changing cash or garage', async () => {
    const save = await newSave('garage-insufficient', 10000);
    const response = await request(`/api/saves/${save.id}/garage/purchase`, 'POST', { catalogKey: 'executive', color: '#20242a' });
    expect(response.status).toBe(400);
    const dashboard = await request<DashboardData>(`/api/saves/${save.id}`);
    expect(dashboard.data.metrics.cash).toBe(10000);
    expect(dashboard.data.metrics.vehicleValue).toBe(0);
    const garage = await request<CityGarage>(`/api/saves/${save.id}/garage`);
    expect(garage.data.vehicles).toEqual([]);
  });

  it('validates and persists position, active selection and backup data', async () => {
    const save = await newSave('garage-position');
    const first = await request<{ garage: CityGarage }>(`/api/saves/${save.id}/garage/purchase`, 'POST', { catalogKey: 'executive', color: '#20242a' });
    const second = await request<{ garage: CityGarage }>(`/api/saves/${save.id}/garage/purchase`, 'POST', { catalogKey: 'electric', color: '#e7e0d2' });
    const firstId = first.data.garage.vehicles[0].id;
    const secondId = second.data.garage.vehicles[1].id;
    expect(second.data.garage.activeVehicleId).toBe(secondId);
    const invalid = await request(`/api/saves/${save.id}/garage/${firstId}/position`, 'PATCH', { districtId: 'brooklyn', x: 0, z: 0, heading: 0, parked: true });
    expect(invalid.status).toBe(400);
    const position = { districtId: 'soho', x: 12.5, z: -8, heading: 1.2, parked: true };
    const saved = await request<CityGarage>(`/api/saves/${save.id}/garage/${firstId}/position`, 'PATCH', position);
    expect(saved.status).toBe(200);
    expect(saved.data.vehicles[0]).toMatchObject({ ...position, positionInitialized: true });
    const activated = await request<{ garage: CityGarage }>(`/api/saves/${save.id}/garage/${firstId}/active`, 'POST');
    expect(activated.data.garage.activeVehicleId).toBe(firstId);
    expect(activated.data.garage.vehicles.find((vehicle) => vehicle.id === secondId)?.active).toBe(false);
    const backup = await request<{ data: { city_vehicles: unknown[] } }>(`/api/saves/${save.id}/backup`);
    expect(backup.data.data.city_vehicles).toHaveLength(2);
    database.prepare('UPDATE saves SET week = 8 WHERE id = ?').run(save.id);
    const depreciated = await request<CityGarage>(`/api/saves/${save.id}/garage`);
    expect(depreciated.data.vehicles[0].residualValue).toBeLessThan(depreciated.data.vehicles[0].purchasePrice);
    const removed = await request(`/api/saves/${save.id}`, 'DELETE');
    expect(removed.status).toBe(204);
    const remaining = database.prepare('SELECT COUNT(*) AS count FROM city_vehicles WHERE save_id = ?').get(save.id) as Row;
    expect(Number(remaining.count)).toBe(0);
  });
});
