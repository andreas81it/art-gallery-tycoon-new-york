import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { CITY_DISTRICT_PROJECTIONS, projectCityPoint, type CityDestination, type CityDistrictData, type CityRoutingData } from '../shared/city';
import { RoadNetworkManager } from '../client/lib/city/road-network';
import { RoutePlanner } from '../client/lib/city/route-planner';
import { buildNavigation } from '../client/lib/city/navigation';
import { quoteTransport, type CityTransportRoutePoint, type CityTransportTrip } from '../shared/transport';
import type { Appointment, DashboardData, SaveSummary } from '../shared/types';
import type { CityGarage } from '../shared/vehicle';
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

async function newSave(seed: string, capital = 1000000): Promise<SaveSummary> {
  const response = await request<SaveSummary>('/api/saves', 'POST', gameInput(seed, capital));
  expect(response.status).toBe(201);
  return response.data;
}

function place(id: string, name: string, x: number, z: number): CityDestination {
  return {
    id,
    districtId: 'soho',
    name,
    kind: id === 'origin' ? 'property' : 'gallery',
    kindLabel: id === 'origin' ? 'La tua galleria' : 'Galleria d’arte',
    lon: -74.003 + x / 84365.987,
    lat: 40.7233 - z / 110540,
    x,
    z,
    address: `${name}, SoHo`,
    description: 'Destinazione di prova collegata alla rete stradale.',
    simulated: true,
    experience: id === 'origin' ? undefined : {
      type: 'gallery',
      interior: 'gallery',
      entryLabel: 'Visita la galleria',
      appointmentKind: 'gallery_visit',
    },
  };
}

function route(): CityTransportRoutePoint[] {
  return [
    { x: 0, z: 0, lon: -74.003, lat: 40.7233, roadName: 'Broadway', distance: 0, durationSeconds: 0 },
    { x: 100, z: 0, lon: -74.003 + 100 / 84365.987, lat: 40.7233, roadName: 'Broadway', distance: 100, durationSeconds: 20 },
    { x: 100, z: 100, lon: -74.003 + 100 / 84365.987, lat: 40.7233 - 100 / 110540, roadName: 'Greene Street', distance: 200, durationSeconds: 40 },
  ];
}

function tripInput(mode: 'taxi' | 'chauffeur' | 'automatic', appointmentId: string | null = null) {
  return { mode, origin: place('origin', 'Galleria Mercer', 0, 0), destination: place('destination', 'Galleria Greene', 100, 100), route: route(), appointmentId };
}

function crossTripInput(mode: 'taxi' | 'chauffeur' | 'automatic' = 'taxi') {
  const origin = place('origin', 'Galleria Mercer', 0, 0);
  const finalLon = -74.003 + 100 / CITY_DISTRICT_PROJECTIONS.soho.metersPerDegreeLon;
  const finalLat = 40.7233 - 100 / CITY_DISTRICT_PROJECTIONS.soho.metersPerDegreeLat;
  const finalPoint = projectCityPoint(finalLon, finalLat, CITY_DISTRICT_PROJECTIONS.tribeca);
  const destination: CityDestination = {
    ...place('destination', 'Galleria Tribeca', finalPoint.x, finalPoint.z),
    districtId: 'tribeca',
    lon: finalLon,
    lat: finalLat,
  };
  return {
    mode,
    origin,
    destination,
    appointmentId: null,
    route: [
      { x: 0, z: 0, lon: -74.003, lat: 40.7233, roadName: 'Broadway', distance: 0, durationSeconds: 0, nodeId: 1, districtId: 'soho' as const },
      { x: 100, z: 0, lon: -74.003 + 100 / CITY_DISTRICT_PROJECTIONS.soho.metersPerDegreeLon, lat: 40.7233, roadName: 'Broadway', distance: 100, durationSeconds: 20, nodeId: 2, districtId: 'soho' as const },
      { x: 100, z: 100, lon: finalLon, lat: finalLat, roadName: 'West Broadway', distance: 200, durationSeconds: 40, nodeId: 3, districtId: 'tribeca' as const },
    ],
  };
}

describe('city navigation and transport API', () => {
  it('quotes taxi, chauffeur and automatic transfers from road distance and duration', () => {
    const taxi = quoteTransport('taxi', 200, 40);
    const chauffeur = quoteTransport('chauffeur', 200, 40);
    const automatic = quoteTransport('automatic', 200, 40);
    expect(taxi.cost).toBeGreaterThan(0);
    expect(chauffeur.cost).toBeGreaterThan(taxi.cost);
    expect(automatic.cost).toBe(0);
    expect(taxi.waitGameMinutes).toBe(5);
    expect(chauffeur.waitGameMinutes).toBe(10);
    expect(automatic.waitSeconds).toBe(0);
  });

  it('charges a taxi, persists progress and marks the linked appointment as arrived', async () => {
    const save = await newSave('transport-taxi');
    const destination = place('destination', 'Galleria Greene', 100, 100);
    const appointment = await request<Appointment>(`/api/saves/${save.id}/appointments`, 'POST', {
      week: 0, day: 2, slot: 'afternoon', kind: 'gallery_visit', title: 'Visita alla galleria Greene', destination,
    });
    expect(appointment.status).toBe(201);
    expect(appointment.data.destination?.id).toBe('destination');
    expect(appointment.data.destination?.experience).toEqual(destination.experience);
    expect(appointment.data.travelStatus).toBe('not_requested');
    const created = await request<{ trip: CityTransportTrip; dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips`, 'POST', tripInput('taxi', appointment.data.id));
    expect(created.status).toBe(201);
    const trip = created.data.trip;
    expect(trip.status).toBe('waiting');
    expect(trip.destination.experience).toEqual(destination.experience);
    expect(trip.cost).toBe(quoteTransport('taxi', 200, 40).cost);
    expect(created.data.dashboard.metrics.cash).toBeCloseTo(save.cash - trip.cost, 2);
    expect(created.data.dashboard.life.appointments[0].travelStatus).toBe('booked');
    const duplicate = await request(`/api/saves/${save.id}/transport/trips`, 'POST', tripInput('taxi'));
    expect(duplicate.status).toBe(409);
    const active = await request<CityTransportTrip | null>(`/api/saves/${save.id}/transport/active`);
    expect(active.data?.id).toBe(trip.id);

    const started = await request<{ trip: CityTransportTrip; dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips/${trip.id}`, 'PATCH', { action: 'start' });
    expect(started.status).toBe(200);
    expect(started.data.trip.status).toBe('in_progress');
    expect(started.data.dashboard.save.cityTimeMinutes).toBe(545);
    const position = { districtId: 'soho', x: 100, z: 0, heading: Math.PI / 2 };
    const progress = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips/${trip.id}`, 'PATCH', { action: 'progress', position, progress: 0.5 });
    expect(progress.status).toBe(200);
    expect(progress.data.trip.progress).toBe(0.5);
    expect(progress.data.trip.position).toEqual(position);
    const finalPosition = { districtId: 'soho', x: 100, z: 100, heading: Math.PI };
    const completed = await request<{ trip: CityTransportTrip; dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips/${trip.id}`, 'PATCH', { action: 'complete', position: finalPosition });
    expect(completed.status).toBe(200);
    expect(completed.data.trip.status).toBe('completed');
    expect(completed.data.trip.progress).toBe(1);
    expect(completed.data.dashboard.save.cityTimeMinutes).toBe(546);
    expect(completed.data.dashboard.life.appointments[0].travelStatus).toBe('arrived');
    expect(completed.data.dashboard.life.appointments[0].arrivedAt).not.toBeNull();
    const lastArrival = await request<CityTransportTrip | null>(`/api/saves/${save.id}/transport/last-arrival`);
    expect(lastArrival.data?.id).toBe(trip.id);
    expect(lastArrival.data?.destination.experience).toEqual(destination.experience);
    const backup = await request<{ data: { city_transports: { destination_json: string }[] } }>(`/api/saves/${save.id}/backup`);
    expect(backup.data.data.city_transports).toHaveLength(1);
    expect(JSON.parse(backup.data.data.city_transports[0].destination_json).experience).toEqual(destination.experience);
    const otherSave = await newSave('transport-arrival-isolation');
    const isolatedArrival = await request<CityTransportTrip | null>(`/api/saves/${otherSave.id}/transport/last-arrival`);
    expect(isolatedArrival.data).toBeNull();
    const removed = await request(`/api/saves/${save.id}`, 'DELETE');
    expect(removed.status).toBe(204);
    const remaining = database.prepare('SELECT COUNT(*) AS count FROM city_transports WHERE save_id = ?').get(save.id) as Row;
    expect(Number(remaining.count)).toBe(0);
  });

  it('refunds a chauffeur cancelled while waiting and rejects a manipulated route atomically', async () => {
    const save = await newSave('transport-refund');
    const created = await request<{ trip: CityTransportTrip; dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips`, 'POST', tripInput('chauffeur'));
    expect(created.status).toBe(201);
    const trip = created.data.trip;
    expect(created.data.dashboard.metrics.cash).toBeCloseTo(save.cash - trip.cost, 2);
    const cancelled = await request<{ trip: CityTransportTrip; dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips/${trip.id}`, 'PATCH', { action: 'cancel' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.data.trip.status).toBe('cancelled');
    expect(cancelled.data.dashboard.metrics.cash).toBeCloseTo(save.cash, 2);
    expect(cancelled.data.dashboard.recentTransactions.some((item) => item.type === 'transport_refund' && item.amount === trip.cost)).toBe(true);

    const manipulated = tripInput('taxi');
    manipulated.route[2].distance = 9000;
    const invalid = await request(`/api/saves/${save.id}/transport/trips`, 'POST', manipulated);
    expect(invalid.status).toBe(400);
    const dashboard = await request<DashboardData>(`/api/saves/${save.id}`);
    expect(dashboard.data.metrics.cash).toBeCloseTo(save.cash, 2);
    const crossDistrict = tripInput('taxi');
    crossDistrict.destination.districtId = 'chelsea';
    expect((await request(`/api/saves/${save.id}/transport/trips`, 'POST', crossDistrict)).status).toBe(400);
    const invalidExperience = tripInput('taxi');
    invalidExperience.destination.experience = { type: 'unknown', interior: 'gallery', entryLabel: 'Entra' } as CityDestination['experience'];
    expect((await request(`/api/saves/${save.id}/transport/trips`, 'POST', invalidExperience)).status).toBe(400);
  });

  it('validates clock deltas and preserves day rollover across transport updates', async () => {
    const save = await newSave('transport-clock');
    for (const deltaMinutes of [0, -2, 1.5, 241, null]) {
      const invalid = await request(`/api/saves/${save.id}/city-time`, 'PATCH', { deltaMinutes });
      expect(invalid.status).toBe(400);
    }
    database.prepare('UPDATE saves SET city_time_minutes = 1430, city_day_offset = 0 WHERE id = ?').run(save.id);
    const rolled = await request<DashboardData>(`/api/saves/${save.id}/city-time`, 'PATCH', { deltaMinutes: 20 });
    expect(rolled.status).toBe(200);
    expect(rolled.data.save.cityTimeMinutes).toBe(10);
    expect(rolled.data.save.cityDayOffset).toBe(1);

    database.prepare('UPDATE saves SET city_time_minutes = 1430, city_day_offset = 4 WHERE id = ?').run(save.id);
    const created = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips`, 'POST', tripInput('taxi'));
    expect(created.status).toBe(201);
    const started = await request<{ dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips/${created.data.trip.id}`, 'PATCH', { action: 'start' });
    expect(started.data.dashboard.save.cityTimeMinutes).toBe(1435);
    expect(started.data.dashboard.save.cityDayOffset).toBe(4);
    const completed = await request<{ dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips/${created.data.trip.id}`, 'PATCH', { action: 'complete' });
    expect(completed.data.dashboard.save.cityTimeMinutes).toBe(1436);
    expect(completed.data.dashboard.save.cityDayOffset).toBe(4);
    const explored = await request<DashboardData>(`/api/saves/${save.id}/city-time`, 'PATCH', { deltaMinutes: 4 });
    expect(explored.data.save.cityTimeMinutes).toBe(0);
    expect(explored.data.save.cityDayOffset).toBe(5);
    const wrapped = await request<DashboardData>(`/api/saves/${save.id}/city-time`, 'PATCH', { deltaMinutes: 240 });
    expect(wrapped.data.save.cityTimeMinutes).toBe(240);
    expect(wrapped.data.save.cityDayOffset).toBe(5);
  });

  it('moves the active personal vehicle only after a valid automatic transfer', async () => {
    const save = await newSave('transport-automatic');
    const missing = await request(`/api/saves/${save.id}/transport/trips`, 'POST', tripInput('automatic'));
    expect(missing.status).toBe(409);
    const purchased = await request<{ garage: CityGarage }>(`/api/saves/${save.id}/garage/purchase`, 'POST', { catalogKey: 'electric', color: '#e7e0d2' });
    const vehicleId = purchased.data.garage.activeVehicleId!;
    const parked = await request<CityGarage>(`/api/saves/${save.id}/garage/${vehicleId}/position`, 'PATCH', { districtId: 'soho', x: 0, z: 0, heading: 0, parked: true });
    expect(parked.status).toBe(200);
    const created = await request<{ trip: CityTransportTrip; dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips`, 'POST', tripInput('automatic'));
    expect(created.status).toBe(201);
    expect(created.data.trip.vehicleId).toBe(vehicleId);
    expect(created.data.trip.cost).toBe(0);
    expect(created.data.dashboard.metrics.cash).toBe(save.cash - 58000);
    const completed = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips/${created.data.trip.id}`, 'PATCH', {
      action: 'complete', position: { districtId: 'soho', x: 100, z: 100, heading: 1.4 },
    });
    expect(completed.status).toBe(200);
    const garage = await request<CityGarage>(`/api/saves/${save.id}/garage`);
    expect(garage.data.vehicles[0]).toMatchObject({ districtId: 'soho', x: 100, z: 100, heading: 1.4, parked: true, positionInitialized: true });
  });

  it('persists a SoHo–Tribeca taxi across districts and rejects unsupported inter-district requests', async () => {
    const save = await newSave('transport-interdistrict');
    const input = crossTripInput('taxi');
    const created = await request<{ trip: CityTransportTrip; dashboard: DashboardData }>(`/api/saves/${save.id}/transport/trips`, 'POST', input);
    expect(created.status).toBe(201);
    expect(created.data.trip.districtIds).toEqual(['soho', 'tribeca']);
    expect(created.data.trip.cost).toBe(quoteTransport('taxi', 200, 40).cost);
    const tripId = created.data.trip.id;
    const started = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'start', position: { districtId: 'soho', x: 0, z: 0, heading: 0 },
    });
    expect(started.status).toBe(200);
    const progress = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'progress', progress: 0.5, position: { districtId: 'tribeca', x: input.destination.x, z: input.destination.z, heading: 1 },
    });
    expect(progress.status).toBe(200);
    expect(progress.data.trip.position?.districtId).toBe('tribeca');
    const completed = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'complete', position: { districtId: 'tribeca', x: input.destination.x, z: input.destination.z, heading: 1 },
    });
    expect(completed.status).toBe(200);
    expect(completed.data.trip.position).toMatchObject({ districtId: 'tribeca', x: input.destination.x, z: input.destination.z });
    const lastArrival = await request<CityTransportTrip | null>(`/api/saves/${save.id}/transport/last-arrival`);
    expect(lastArrival.data?.districtIds).toEqual(['soho', 'tribeca']);

    const automatic = await request(`/api/saves/${save.id}/transport/trips`, 'POST', crossTripInput('automatic'));
    expect(automatic.status).toBe(409);
    const unsupportedOrigin = crossTripInput('taxi');
    unsupportedOrigin.origin.districtId = 'brooklyn' as CityDestination['districtId'];
    unsupportedOrigin.route[0].districtId = 'brooklyn' as CityDestination['districtId'];
    expect((await request(`/api/saves/${save.id}/transport/trips`, 'POST', unsupportedOrigin)).status).toBe(400);
    const missingDistrict = crossTripInput('taxi');
    delete missingDistrict.route[1].districtId;
    expect((await request(`/api/saves/${save.id}/transport/trips`, 'POST', missingDistrict)).status).toBe(400);
    const unsupportedIntermediate = crossTripInput('taxi');
    unsupportedIntermediate.route[1].districtId = 'brooklyn' as CityDestination['districtId'];
    expect((await request(`/api/saves/${save.id}/transport/trips`, 'POST', unsupportedIntermediate)).status).toBe(400);
  });

  it('accepts a real Chelsea–Greenwich–SoHo route and persists intermediate progress', async () => {
    const save = await newSave('transport-greenwich-corridor');
    const routing = JSON.parse(readFileSync(new URL('../public/data/city/routing.json', import.meta.url), 'utf8')) as CityRoutingData;
    const chelsea = JSON.parse(readFileSync(new URL('../public/data/city/chelsea.json', import.meta.url), 'utf8')) as CityDistrictData;
    const soho = JSON.parse(readFileSync(new URL('../public/data/city/soho.json', import.meta.url), 'utf8')) as CityDistrictData;
    const network = new RoadNetworkManager(routing);
    const planner = new RoutePlanner(network);
    const start = projectCityPoint(chelsea.center[0], chelsea.center[1], routing.projection);
    const end = projectCityPoint(soho.center[0], soho.center[1], routing.projection);
    const route = planner.findRouteBetweenPoints(start, end)!;
    expect(route).toBeTruthy();
    const navigation = buildNavigation(route, network, (nodeId) => routing.nodeDistricts[String(nodeId)]);
    const first = navigation.points[0]!;
    const last = navigation.points[navigation.points.length - 1]!;
    first.districtId = 'chelsea';
    last.districtId = 'soho';
    const destinationFor = (data: CityDistrictData, id: string): CityDestination => {
      const point = projectCityPoint(data.center[0], data.center[1], data.projection);
      return {
        id, districtId: data.id, name: `${data.name} test`, kind: 'gallery', kindLabel: 'Galleria d’arte',
        lon: data.center[0], lat: data.center[1], x: point.x, z: point.z,
        address: data.name, description: 'Destinazione di prova sul grafo OSM reale.', simulated: true,
      };
    };
    const positionFor = (point: typeof first, districtId: CityDestination['districtId']) => ({
      districtId,
      ...projectCityPoint(point.lon, point.lat, CITY_DISTRICT_PROJECTIONS[districtId]),
      heading: 0,
    });
    const created = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips`, 'POST', {
      mode: 'taxi', origin: destinationFor(chelsea, 'origin-chelsea'), destination: destinationFor(soho, 'destination-soho'),
      route: navigation.points, appointmentId: null,
    });
    expect(created.status).toBe(201);
    expect(created.data.trip.districtIds).toEqual(['chelsea', 'greenwich', 'soho']);
    const tripId = created.data.trip.id;
    expect((await request(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'start', position: positionFor(first, 'chelsea'),
    })).status).toBe(200);
    const intermediate = navigation.points.find((point) => point.districtId === 'greenwich')!;
    const progress = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'progress', position: positionFor(intermediate, 'greenwich'), progress: intermediate.distance / navigation.distance,
    });
    expect(progress.status).toBe(200);
    expect(progress.data.trip.position?.districtId).toBe('greenwich');
    const completed = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'complete', position: positionFor(last, 'soho'),
    });
    expect(completed.status).toBe(200);
    expect(completed.data.trip.position?.districtId).toBe('soho');
  });

  it('supports chauffeur progress and arrival across SoHo and Tribeca', async () => {
    const save = await newSave('transport-interdistrict-chauffeur');
    const input = crossTripInput('chauffeur');
    const created = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips`, 'POST', input);
    expect(created.status).toBe(201);
    const tripId = created.data.trip.id;
    expect((await request(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'start', position: { districtId: 'tribeca', x: input.destination.x, z: input.destination.z, heading: 0 },
    })).status).toBe(400);
    expect((await request(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'start', position: { districtId: 'soho', x: 0, z: 0, heading: 0 },
    })).status).toBe(200);
    expect((await request(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'progress', progress: 0.5, position: { districtId: 'tribeca', x: input.destination.x, z: input.destination.z, heading: 1 },
    })).status).toBe(200);
    expect((await request(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'complete', position: { districtId: 'soho', x: 0, z: 0, heading: 0 },
    })).status).toBe(400);
    const completed = await request<{ trip: CityTransportTrip }>(`/api/saves/${save.id}/transport/trips/${tripId}`, 'PATCH', {
      action: 'complete', position: { districtId: 'tribeca', x: input.destination.x, z: input.destination.z, heading: 1 },
    });
    expect(completed.status).toBe(200);
    expect(completed.data.trip.position?.districtId).toBe('tribeca');
  });
});
