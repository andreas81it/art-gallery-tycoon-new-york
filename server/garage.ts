import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { CITY_DISTRICT_IDS, type CityDistrictId } from '../shared/city.js';
import {
  isVehicleCatalogKey,
  isVehicleColor,
  VEHICLE_CATALOG_BY_KEY,
  type CityGarage,
  type CityVehicle,
  type CityVehiclePosition,
  type VehicleCatalogKey,
} from '../shared/vehicle.js';
import type { Row } from './db.js';
import { insertNews, insertTransaction } from './ledger.js';

export class GarageError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

function residualValue(row: Row, currentWeek: number): number {
  const key = String(row.catalog_key) as VehicleCatalogKey;
  const item = VEHICLE_CATALOG_BY_KEY[key];
  const ownedWeeks = Math.max(0, currentWeek - Number(row.purchased_week));
  const rate = Math.max(item.residualRate, 1 - ownedWeeks * 0.008);
  return Math.round(Number(row.purchase_price) * rate);
}

function mapVehicle(row: Row, currentWeek: number): CityVehicle | null {
  const catalogKey = String(row.catalog_key);
  if (!isVehicleCatalogKey(catalogKey)) return null;
  return {
    id: String(row.id),
    catalogKey,
    color: String(row.color),
    active: Boolean(row.is_active),
    districtId: String(row.district_id) as CityDistrictId,
    x: Number(row.x),
    z: Number(row.z),
    heading: Number(row.heading),
    parked: Boolean(row.parked),
    positionInitialized: Boolean(row.position_initialized),
    purchasePrice: Number(row.purchase_price),
    purchasedWeek: Number(row.purchased_week),
    residualValue: residualValue(row, currentWeek),
  };
}

export function getGarage(database: DatabaseSync, saveId: string): CityGarage {
  const save = database.prepare('SELECT week FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) throw new GarageError(404, 'Salvataggio non trovato');
  const rows = database.prepare('SELECT * FROM city_vehicles WHERE save_id = ? ORDER BY created_at, rowid').all(saveId) as Row[];
  const vehicles = rows.map((row) => mapVehicle(row, Number(save.week))).filter((vehicle): vehicle is CityVehicle => vehicle !== null);
  return { vehicles, activeVehicleId: vehicles.find((vehicle) => vehicle.active)?.id ?? null };
}

export function purchaseVehicle(database: DatabaseSync, saveId: string, input: { catalogKey?: unknown; color?: unknown }): CityGarage {
  const catalogKey = String(input.catalogKey ?? '');
  const color = String(input.color ?? '').toLowerCase();
  if (!isVehicleCatalogKey(catalogKey)) throw new GarageError(400, 'Modello di veicolo non valido');
  if (!isVehicleColor(color)) throw new GarageError(400, 'Colore del veicolo non valido');
  const item = VEHICLE_CATALOG_BY_KEY[catalogKey];
  database.exec('BEGIN IMMEDIATE');
  try {
    const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
    if (!save) throw new GarageError(404, 'Salvataggio non trovato');
    if (Number(save.cash) < item.price) throw new GarageError(400, `Liquidità insufficiente: servono ${item.price.toLocaleString('it-IT')} USD`);
    const id = randomUUID();
    const now = new Date().toISOString();
    database.prepare('UPDATE city_vehicles SET is_active = 0, updated_at = ? WHERE save_id = ?').run(now, saveId);
    database.prepare(`
      INSERT INTO city_vehicles (
        id, save_id, catalog_key, color, is_active, district_id, x, z, heading, parked,
        position_initialized, purchase_price, purchased_week, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 1, 'chelsea', 0, 0, 0, 1, 0, ?, ?, ?, ?)
    `).run(id, saveId, catalogKey, color, item.price, Number(save.week), now, now);
    database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(item.price, now, saveId);
    insertTransaction(
      database, saveId, Number(save.week), String(save.game_date), 'vehicle_purchase', -item.price,
      item.brand, `Acquisto veicolo: ${item.brand} ${item.name}`,
    );
    insertNews(
      database, saveId, Number(save.week), String(save.game_date), 'Garage',
      `${item.brand} ${item.name} entra nel tuo garage`,
      `Veicolo registrato nel salvataggio e pronto per la guida in Chelsea. Valore di acquisto: ${item.price.toLocaleString('it-IT')} USD.`,
      'positive',
    );
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return getGarage(database, saveId);
}

export function setActiveVehicle(database: DatabaseSync, saveId: string, vehicleId: string): CityGarage {
  database.exec('BEGIN IMMEDIATE');
  try {
    const owned = database.prepare('SELECT id FROM city_vehicles WHERE id = ? AND save_id = ?').get(vehicleId, saveId);
    if (!owned) throw new GarageError(404, 'Veicolo non trovato nel garage');
    const now = new Date().toISOString();
    database.prepare('UPDATE city_vehicles SET is_active = 0, updated_at = ? WHERE save_id = ?').run(now, saveId);
    database.prepare('UPDATE city_vehicles SET is_active = 1, updated_at = ? WHERE id = ? AND save_id = ?').run(now, vehicleId, saveId);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return getGarage(database, saveId);
}

export function saveVehiclePosition(database: DatabaseSync, saveId: string, vehicleId: string, input: Partial<CityVehiclePosition>): CityGarage {
  const districtId = String(input.districtId ?? '');
  const x = Number(input.x);
  const z = Number(input.z);
  const heading = Number(input.heading);
  if (!(CITY_DISTRICT_IDS as readonly string[]).includes(districtId)) throw new GarageError(400, 'Quartiere non valido');
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 10000 || Math.abs(z) > 10000) {
    throw new GarageError(400, 'Posizione del veicolo non valida');
  }
  if (!Number.isFinite(heading) || Math.abs(heading) > 100000) throw new GarageError(400, 'Orientamento del veicolo non valido');
  if (typeof input.parked !== 'boolean') throw new GarageError(400, 'Stato di parcheggio non valido');
  const result = database.prepare(`
    UPDATE city_vehicles SET district_id = ?, x = ?, z = ?, heading = ?, parked = ?,
      position_initialized = 1, updated_at = ?
    WHERE id = ? AND save_id = ?
  `).run(districtId, x, z, heading, input.parked ? 1 : 0, new Date().toISOString(), vehicleId, saveId);
  if (Number(result.changes) === 0) throw new GarageError(404, 'Veicolo non trovato nel garage');
  return getGarage(database, saveId);
}
