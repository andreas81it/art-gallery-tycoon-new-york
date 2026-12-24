import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CITY_APPOINTMENT_KINDS,
  CITY_DESTINATION_LABELS,
  CITY_DISTRICT_IDS,
  CITY_DISTRICT_PROJECTIONS,
  CITY_ROUTING_DISTRICT_IDS,
  CITY_EXPERIENCE_TYPES,
  CITY_INTERIOR_TYPES,
  projectCityPoint,
  type CityAppointmentKind,
  type CityDestination,
  type CityDestinationExperience,
  type CityDestinationKind,
  type CityDistrictId,
  type CityExperienceType,
  type CityInteriorType,
} from '../shared/city.js';
import {
  isTransportMode,
  quoteTransport,
  TRANSPORT_MODE_LABELS,
  transportDistrictIds,
  type CityTransportPosition,
  type CityTransportRoutePoint,
  type CityTransportTrip,
  type TransportMode,
  type TransportStatus,
} from '../shared/transport.js';
import type { Row } from './db.js';
import { insertNews, insertTransaction } from './ledger.js';
import { advanceCityTime } from './city-time.js';

export class TransportError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function ensureTransportSchema(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS city_transports (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      appointment_id TEXT REFERENCES appointments(id) ON DELETE SET NULL,
      vehicle_id TEXT REFERENCES city_vehicles(id) ON DELETE SET NULL,
      mode TEXT NOT NULL,
      status TEXT NOT NULL,
      origin_json TEXT NOT NULL,
      destination_json TEXT NOT NULL,
      route_json TEXT NOT NULL,
      distance REAL NOT NULL,
      duration_seconds REAL NOT NULL,
      cost REAL NOT NULL,
      wait_seconds REAL NOT NULL,
      wait_game_minutes INTEGER NOT NULL,
      travel_game_minutes INTEGER NOT NULL,
      progress REAL NOT NULL DEFAULT 0,
      position_json TEXT,
      created_week INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_city_transports_save ON city_transports(save_id, status, updated_at);
    CREATE INDEX IF NOT EXISTS idx_city_transports_appointment ON city_transports(appointment_id, status);
  `);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TransportError(400, `${label} non valido`);
  return value as Record<string, unknown>;
}

function finite(value: unknown, label: string, minimum: number, maximum: number): number {
  const result = Number(value);
  if (!Number.isFinite(result) || result < minimum || result > maximum) throw new TransportError(400, `${label} non valido`);
  return result;
}

function text(value: unknown, label: string, maximum: number, minimum = 0): string {
  const result = String(value ?? '').trim();
  if (result.length < minimum || result.length > maximum) throw new TransportError(400, `${label} non valido`);
  return result;
}

function parseDestinationExperience(value: unknown, label: string): CityDestinationExperience | undefined {
  if (value === undefined || value === null) return undefined;
  const input = record(value, `${label}: esperienza`);
  const type = text(input.type, `${label}: tipo esperienza`, 60, 1) as CityExperienceType;
  if (!(CITY_EXPERIENCE_TYPES as readonly string[]).includes(type)) throw new TransportError(400, `${label}: tipo esperienza non valido`);
  const interiorValue = input.interior;
  const interior = interiorValue === null ? null : text(interiorValue, `${label}: interno`, 60, 1) as CityInteriorType;
  if (interior !== null && !(CITY_INTERIOR_TYPES as readonly string[]).includes(interior)) throw new TransportError(400, `${label}: interno non valido`);
  const appointmentKind = input.appointmentKind === undefined || input.appointmentKind === null
    ? undefined
    : text(input.appointmentKind, `${label}: appuntamento`, 60, 1) as CityAppointmentKind;
  if (appointmentKind && !(CITY_APPOINTMENT_KINDS as readonly string[]).includes(appointmentKind)) throw new TransportError(400, `${label}: tipologia di appuntamento non valida`);
  return {
    type,
    interior,
    entryLabel: text(input.entryLabel, `${label}: azione di ingresso`, 120, 1),
    appointmentKind,
    npcKey: input.npcKey === undefined || input.npcKey === null ? undefined : text(input.npcKey, `${label}: personaggio`, 180, 1),
    playerPropertyId: input.playerPropertyId === undefined || input.playerPropertyId === null ? undefined : text(input.playerPropertyId, `${label}: sede`, 180, 1),
  };
}

export function parseTransportDestination(value: unknown, label = 'Destinazione'): CityDestination {
  const input = record(value, label);
  const id = text(input.id, `${label}: identificativo`, 180, 1);
  const districtId = text(input.districtId, `${label}: quartiere`, 40, 1) as CityDistrictId;
  if (!(CITY_DISTRICT_IDS as readonly string[]).includes(districtId)) throw new TransportError(400, `${label}: quartiere non valido`);
  const kind = text(input.kind, `${label}: tipologia`, 40, 1) as CityDestinationKind;
  if (!(kind in CITY_DESTINATION_LABELS)) throw new TransportError(400, `${label}: tipologia non valida`);
  return {
    id,
    districtId,
    name: text(input.name, `${label}: nome`, 180, 1),
    kind,
    kindLabel: text(input.kindLabel, `${label}: etichetta`, 100, 1),
    lon: finite(input.lon, `${label}: longitudine`, -180, 180),
    lat: finite(input.lat, `${label}: latitudine`, -90, 90),
    x: finite(input.x, `${label}: coordinata X`, -100000, 100000),
    z: finite(input.z, `${label}: coordinata Z`, -100000, 100000),
    address: text(input.address, `${label}: indirizzo`, 240),
    description: text(input.description, `${label}: descrizione`, 1000),
    simulated: Boolean(input.simulated),
    entityId: input.entityId === undefined || input.entityId === null ? undefined : text(input.entityId, `${label}: entità`, 180, 1),
    status: input.status === undefined || input.status === null ? undefined : text(input.status, `${label}: stato`, 60),
    experience: parseDestinationExperience(input.experience, label),
  };
}

export function parseTransportRoute(value: unknown): CityTransportRoutePoint[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 5000) throw new TransportError(400, 'Il percorso deve contenere da 2 a 5.000 punti');
  const route = value.map((item, index) => {
    const point = record(item, `Punto ${index + 1} del percorso`);
    const districtId = point.districtId === undefined || point.districtId === null
      ? undefined
      : text(point.districtId, `Distretto del punto ${index + 1}`, 40, 1) as CityDistrictId;
    if (districtId && !(CITY_DISTRICT_IDS as readonly string[]).includes(districtId)) throw new TransportError(400, `Distretto non valido al punto ${index + 1}`);
    const nodeId = point.nodeId === undefined || point.nodeId === null ? undefined : finite(point.nodeId, `Nodo del punto ${index + 1}`, 0, Number.MAX_SAFE_INTEGER);
    if (nodeId !== undefined && !Number.isInteger(nodeId)) throw new TransportError(400, `Nodo non valido al punto ${index + 1}`);
    return {
      x: finite(point.x, 'Coordinata X del percorso', -100000, 100000),
      z: finite(point.z, 'Coordinata Z del percorso', -100000, 100000),
      lon: finite(point.lon, 'Longitudine del percorso', -180, 180),
      lat: finite(point.lat, 'Latitudine del percorso', -90, 90),
      roadName: text(point.roadName, 'Strada del percorso', 180),
      distance: finite(point.distance, 'Distanza progressiva', 0, 200000),
      durationSeconds: finite(point.durationSeconds, 'Durata progressiva', 0, 86400),
      nodeId,
      districtId,
    };
  });
  let geometricDistance = 0;
  let previousDistance = 0;
  let previousDuration = 0;
  for (let index = 0; index < route.length; index += 1) {
    const point = route[index];
    if (point.distance < previousDistance || point.durationSeconds < previousDuration) throw new TransportError(400, 'Le distanze e le durate progressive non sono monotone');
    if (index > 0) {
      const previous = route[index - 1];
      const segment = Math.hypot(point.x - previous.x, point.z - previous.z);
      if (segment > 2000) throw new TransportError(400, 'Il percorso contiene un collegamento stradale non valido');
      geometricDistance += segment;
      if (Math.abs((point.distance - previous.distance) - segment) > Math.max(2, segment * 0.03)) {
        throw new TransportError(400, 'La distanza del percorso non coincide con la geometria stradale');
      }
    }
    previousDistance = point.distance;
    previousDuration = point.durationSeconds;
  }
  const final = route[route.length - 1];
  if (geometricDistance < 5 || Math.abs(final.distance - geometricDistance) > Math.max(5, geometricDistance * 0.03)) {
    throw new TransportError(400, 'Percorso stradale troppo breve o non coerente');
  }
  if (final.durationSeconds < geometricDistance / 30 || final.durationSeconds > geometricDistance / 1.5 + 300) {
    throw new TransportError(400, 'La durata stimata del percorso non è plausibile');
  }
  return route;
}

function validateTransportDistricts(origin: CityDestination, destination: CityDestination, route: CityTransportRoutePoint[]): CityDistrictId[] {
  const crossDistrict = origin.districtId !== destination.districtId;
  if (crossDistrict && (!(CITY_ROUTING_DISTRICT_IDS as readonly string[]).includes(origin.districtId) || !(CITY_ROUTING_DISTRICT_IDS as readonly string[]).includes(destination.districtId))) {
    throw new TransportError(400, 'Il routing interquartiere è disponibile soltanto tra Chelsea, Greenwich Village, SoHo e Tribeca');
  }
  if (crossDistrict && route.some((point) => !point.districtId)) throw new TransportError(400, 'Ogni punto del percorso interquartiere deve indicare il proprio quartiere');
  if (crossDistrict && route.some((point) => !point.districtId || !(CITY_ROUTING_DISTRICT_IDS as readonly string[]).includes(point.districtId))) {
    throw new TransportError(400, 'Il routing interquartiere è disponibile soltanto tra Chelsea, Greenwich Village, SoHo e Tribeca');
  }
  const firstDistrict = route[0].districtId ?? origin.districtId;
  const lastDistrict = route[route.length - 1].districtId ?? destination.districtId;
  if (firstDistrict !== origin.districtId || lastDistrict !== destination.districtId) throw new TransportError(400, 'Il percorso non collega il quartiere di origine a quello di destinazione');
  const districtIds = transportDistrictIds({ origin, destination, route });
  if (!crossDistrict && districtIds.some((districtId) => districtId !== origin.districtId)) throw new TransportError(400, 'Un percorso locale non può cambiare quartiere');
  return districtIds;
}

function endpointPosition(point: CityTransportRoutePoint, districtId: CityDistrictId, heading: number): CityTransportPosition {
  return {
    districtId,
    ...projectCityPoint(point.lon, point.lat, CITY_DISTRICT_PROJECTIONS[districtId]),
    heading,
  };
}

function parsePosition(value: unknown, districtIds: readonly CityDistrictId[]): CityTransportPosition {
  const input = record(value, 'Posizione del trasporto');
  const districtId = text(input.districtId, 'Quartiere della posizione', 40, 1) as CityDistrictId;
  if (!districtIds.includes(districtId)) throw new TransportError(400, 'Il veicolo si trova in un quartiere non incluso nel percorso');
  return {
    districtId,
    x: finite(input.x, 'Posizione X', -100000, 100000),
    z: finite(input.z, 'Posizione Z', -100000, 100000),
    heading: finite(input.heading, 'Orientamento', -100000, 100000),
  };
}

function mapTrip(row: Row): CityTransportTrip {
  const origin = JSON.parse(String(row.origin_json)) as CityDestination;
  const destination = JSON.parse(String(row.destination_json)) as CityDestination;
  const route = JSON.parse(String(row.route_json)) as CityTransportRoutePoint[];
  return {
    id: String(row.id),
    mode: String(row.mode) as TransportMode,
    status: String(row.status) as TransportStatus,
    appointmentId: row.appointment_id === null ? null : String(row.appointment_id),
    vehicleId: row.vehicle_id === null ? null : String(row.vehicle_id),
    origin,
    destination,
    route,
    districtIds: transportDistrictIds({ origin, destination, route }),
    distance: Number(row.distance),
    durationSeconds: Number(row.duration_seconds),
    cost: Number(row.cost),
    waitSeconds: Number(row.wait_seconds),
    waitGameMinutes: Number(row.wait_game_minutes),
    travelGameMinutes: Number(row.travel_game_minutes),
    progress: Number(row.progress),
    position: row.position_json === null ? null : JSON.parse(String(row.position_json)) as CityTransportPosition,
    createdWeek: Number(row.created_week),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function getTrip(database: DatabaseSync, saveId: string, tripId: string): CityTransportTrip {
  const row = database.prepare('SELECT * FROM city_transports WHERE id = ? AND save_id = ?').get(tripId, saveId) as Row | undefined;
  if (!row) throw new TransportError(404, 'Viaggio non trovato');
  return mapTrip(row);
}

export function getActiveTransport(database: DatabaseSync, saveId: string): CityTransportTrip | null {
  ensureTransportSchema(database);
  const row = database.prepare("SELECT * FROM city_transports WHERE save_id = ? AND status IN ('waiting','in_progress') ORDER BY updated_at DESC LIMIT 1").get(saveId) as Row | undefined;
  return row ? mapTrip(row) : null;
}

export function getLastArrival(database: DatabaseSync, saveId: string): CityTransportTrip | null {
  ensureTransportSchema(database);
  const row = database.prepare("SELECT * FROM city_transports WHERE save_id = ? AND status = 'completed' ORDER BY updated_at DESC LIMIT 1").get(saveId) as Row | undefined;
  return row ? mapTrip(row) : null;
}

function updateAppointmentTravel(database: DatabaseSync, saveId: string, appointmentId: string | null, status: string, arrivedAt: string | null = null): void {
  if (!appointmentId) return;
  database.prepare('UPDATE appointments SET travel_status = ?, arrived_at = COALESCE(?, arrived_at) WHERE id = ? AND save_id = ?')
    .run(status, arrivedAt, appointmentId, saveId);
}

function addGameMinutes(database: DatabaseSync, saveId: string, minutes: number, now: string): void {
  advanceCityTime(database, saveId, minutes, now);
}

export function createTransportTrip(database: DatabaseSync, saveId: string, body: unknown): CityTransportTrip {
  ensureTransportSchema(database);
  const input = record(body, 'Richiesta di trasporto');
  const mode = text(input.mode, 'Modalità di trasporto', 30, 1);
  if (!isTransportMode(mode)) throw new TransportError(400, 'Modalità di trasporto non valida');
  const origin = parseTransportDestination(input.origin, 'Origine');
  const destination = parseTransportDestination(input.destination);
  const route = parseTransportRoute(input.route);
  validateTransportDistricts(origin, destination, route);
  if (mode === 'automatic' && origin.districtId !== destination.districtId) throw new TransportError(409, 'Il trasferimento automatico resta disponibile soltanto nello stesso quartiere: usa taxi o autista per il percorso interquartiere');
  const appointmentId = input.appointmentId === null || input.appointmentId === undefined || input.appointmentId === ''
    ? null
    : text(input.appointmentId, 'Appuntamento', 100, 1);
  const final = route[route.length - 1];
  const quote = quoteTransport(mode, final.distance, final.durationSeconds);
  const id = randomUUID();
  const now = new Date().toISOString();
  database.exec('BEGIN IMMEDIATE');
  try {
    const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
    if (!save) throw new TransportError(404, 'Salvataggio non trovato');
    const active = database.prepare("SELECT id FROM city_transports WHERE save_id = ? AND status IN ('waiting','in_progress') LIMIT 1").get(saveId) as Row | undefined;
    if (active) throw new TransportError(409, 'Completa o annulla il viaggio già in corso');
    let vehicleId: string | null = null;
    if (mode === 'automatic') {
      const vehicle = database.prepare('SELECT * FROM city_vehicles WHERE save_id = ? AND is_active = 1').get(saveId) as Row | undefined;
      if (!vehicle || !Number(vehicle.position_initialized)) throw new TransportError(409, 'Per il trasferimento automatico serve un’automobile attiva con posizione salvata');
      if (String(vehicle.district_id) !== origin.districtId) throw new TransportError(409, 'L’automobile attiva si trova in un altro quartiere');
      const first = route[0];
      if (Math.hypot(Number(vehicle.x) - first.x, Number(vehicle.z) - first.z) > 250) throw new TransportError(409, 'Il percorso non inizia dalla posizione dell’automobile attiva');
      vehicleId = String(vehicle.id);
    }
    if (appointmentId) {
      const appointment = database.prepare('SELECT * FROM appointments WHERE id = ? AND save_id = ?').get(appointmentId, saveId) as Row | undefined;
      if (!appointment) throw new TransportError(404, 'Appuntamento non trovato');
      if (String(appointment.status) !== 'accepted') throw new TransportError(409, 'Conferma l’appuntamento prima di organizzarne il viaggio');
      const appointmentDestination = appointment.destination_json ? JSON.parse(String(appointment.destination_json)) as CityDestination : null;
      if (appointmentDestination?.id !== destination.id) throw new TransportError(409, 'La destinazione del viaggio non coincide con quella dell’appuntamento');
    }
    if (Number(save.cash) < quote.cost) throw new TransportError(400, `Liquidità insufficiente: serve ${quote.cost.toLocaleString('it-IT')} USD`);
    database.prepare(`
      INSERT INTO city_transports (
        id, save_id, appointment_id, vehicle_id, mode, status, origin_json, destination_json, route_json,
        distance, duration_seconds, cost, wait_seconds, wait_game_minutes, travel_game_minutes,
        progress, position_json, created_week, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'waiting', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?)
    `).run(
      id, saveId, appointmentId, vehicleId, mode, JSON.stringify(origin), JSON.stringify(destination), JSON.stringify(route),
      final.distance, final.durationSeconds, quote.cost, quote.waitSeconds, quote.waitGameMinutes, quote.travelGameMinutes,
      Number(save.week), now, now,
    );
    if (quote.cost > 0) {
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(quote.cost, now, saveId);
      insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'transport', -quote.cost, TRANSPORT_MODE_LABELS[mode], `${TRANSPORT_MODE_LABELS[mode]} verso ${destination.name}`, null);
    }
    updateAppointmentTravel(database, saveId, appointmentId, 'booked');
    insertNews(database, saveId, Number(save.week), String(save.game_date), 'City desk', `${TRANSPORT_MODE_LABELS[mode]} prenotato`,
      `Destinazione: ${destination.name}. Distanza stradale ${Math.round(final.distance)} m; costo ${quote.cost.toLocaleString('it-IT')} USD.`, 'neutral');
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return getTrip(database, saveId, id);
}

export function updateTransportTrip(database: DatabaseSync, saveId: string, tripId: string, body: unknown): CityTransportTrip {
  const input = record(body, 'Aggiornamento del trasporto');
  const action = text(input.action, 'Azione del trasporto', 30, 1);
  if (!['start', 'progress', 'complete', 'cancel'].includes(action)) throw new TransportError(400, 'Azione del trasporto non valida');
  const now = new Date().toISOString();
  database.exec('BEGIN IMMEDIATE');
  try {
    const row = database.prepare('SELECT * FROM city_transports WHERE id = ? AND save_id = ?').get(tripId, saveId) as Row | undefined;
    if (!row) throw new TransportError(404, 'Viaggio non trovato');
    const trip = mapTrip(row);
    if (trip.status === 'completed' || trip.status === 'cancelled') throw new TransportError(409, 'Questo viaggio è già concluso');
    const destinationPosition = endpointPosition(trip.route[trip.route.length - 1], trip.destination.districtId, trip.position?.heading ?? 0);
    const districtIds = transportDistrictIds(trip);
    if (action === 'start') {
      if (trip.status !== 'waiting') throw new TransportError(409, 'Il veicolo è già in viaggio');
      const position = input.position === undefined
        ? endpointPosition(trip.route[0], trip.origin.districtId, 0)
        : parsePosition(input.position, districtIds);
      if (position.districtId !== trip.origin.districtId) throw new TransportError(400, 'Il viaggio deve iniziare dal quartiere di origine');
      database.prepare("UPDATE city_transports SET status = 'in_progress', position_json = ?, updated_at = ? WHERE id = ?")
        .run(JSON.stringify(position), now, tripId);
      addGameMinutes(database, saveId, trip.waitGameMinutes, now);
      updateAppointmentTravel(database, saveId, trip.appointmentId, 'in_progress');
    } else if (action === 'progress') {
      if (trip.status !== 'in_progress') throw new TransportError(409, 'Il viaggio non è in corso');
      const position = parsePosition(input.position, districtIds);
      const progress = finite(input.progress, 'Avanzamento del viaggio', 0, 1);
      if (progress + 0.001 < trip.progress) throw new TransportError(400, 'L’avanzamento del viaggio non può tornare indietro');
      database.prepare('UPDATE city_transports SET progress = ?, position_json = ?, updated_at = ? WHERE id = ?')
        .run(progress, JSON.stringify(position), now, tripId);
    } else if (action === 'complete') {
      const position = input.position === undefined ? destinationPosition : parsePosition(input.position, districtIds);
      if (position.districtId !== trip.destination.districtId) throw new TransportError(400, 'Il viaggio può concludersi soltanto nel quartiere di destinazione');
      const minutes = trip.travelGameMinutes + (trip.status === 'waiting' ? trip.waitGameMinutes : 0);
      database.prepare("UPDATE city_transports SET status = 'completed', progress = 1, position_json = ?, updated_at = ? WHERE id = ?")
        .run(JSON.stringify(position), now, tripId);
      addGameMinutes(database, saveId, minutes, now);
      updateAppointmentTravel(database, saveId, trip.appointmentId, 'arrived', now);
      if (trip.vehicleId) {
        database.prepare(`UPDATE city_vehicles SET district_id = ?, x = ?, z = ?, heading = ?, parked = 1,
          position_initialized = 1, updated_at = ? WHERE id = ? AND save_id = ?`)
          .run(position.districtId, position.x, position.z, position.heading, now, trip.vehicleId, saveId);
      }
    } else {
      if (trip.status === 'waiting' && trip.cost > 0) {
        database.prepare('UPDATE saves SET cash = cash + ?, updated_at = ? WHERE id = ?').run(trip.cost, now, saveId);
        const save = database.prepare('SELECT week, game_date FROM saves WHERE id = ?').get(saveId) as Row;
        insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'transport_refund', trip.cost, TRANSPORT_MODE_LABELS[trip.mode], `Rimborso viaggio annullato verso ${trip.destination.name}`, null);
      }
      database.prepare("UPDATE city_transports SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, tripId);
      updateAppointmentTravel(database, saveId, trip.appointmentId, 'not_requested');
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return getTrip(database, saveId, tripId);
}
