import type { CityDestination, CityDistrictId, CityPoint } from './city.js';

export const TRANSPORT_MODES = ['taxi', 'chauffeur', 'automatic'] as const;
export type TransportMode = typeof TRANSPORT_MODES[number];
export type TransportStatus = 'waiting' | 'in_progress' | 'completed' | 'cancelled';

export interface CityTransportRoutePoint extends CityPoint {
  lon: number;
  lat: number;
  roadName: string;
  distance: number;
  durationSeconds: number;
  nodeId?: number;
  districtId?: CityDistrictId;
}

export interface CityTransportPosition extends CityPoint {
  districtId: CityDistrictId;
  heading: number;
}

export interface CityTransportTrip {
  id: string;
  mode: TransportMode;
  status: TransportStatus;
  appointmentId: string | null;
  vehicleId: string | null;
  origin: CityDestination;
  destination: CityDestination;
  route: CityTransportRoutePoint[];
  districtIds?: CityDistrictId[];
  distance: number;
  durationSeconds: number;
  cost: number;
  waitSeconds: number;
  waitGameMinutes: number;
  travelGameMinutes: number;
  progress: number;
  position: CityTransportPosition | null;
  createdWeek: number;
  createdAt: string;
  updatedAt: string;
}

export function transportDistrictIds(trip: Pick<CityTransportTrip, 'origin' | 'destination' | 'route' | 'districtIds'>): CityDistrictId[] {
  if (trip.districtIds && trip.districtIds.length > 0) return trip.districtIds;
  return [...new Set([
    trip.origin.districtId,
    ...trip.route.map((point) => point.districtId).filter((districtId): districtId is CityDistrictId => Boolean(districtId)),
    trip.destination.districtId,
  ])];
}

export function transportServesDistrict(trip: Pick<CityTransportTrip, 'origin' | 'destination' | 'route' | 'districtIds'>, districtId: CityDistrictId): boolean {
  return transportDistrictIds(trip).includes(districtId);
}

export interface CityTransportTelemetry {
  tripId: string | null;
  districtId: CityDistrictId | null;
  mode: TransportMode | null;
  status: TransportStatus | null;
  speedKmh: number;
  progress: number;
  remainingSeconds: number;
  x: number;
  z: number;
  heading: number;
}

export interface TransportQuote {
  mode: TransportMode;
  cost: number;
  waitSeconds: number;
  waitGameMinutes: number;
  travelGameMinutes: number;
}

export const EMPTY_TRANSPORT_TELEMETRY: CityTransportTelemetry = {
  tripId: null,
  districtId: null,
  mode: null,
  status: null,
  speedKmh: 0,
  progress: 0,
  remainingSeconds: 0,
  x: 0,
  z: 0,
  heading: 0,
};

export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  taxi: 'Taxi di New York',
  chauffeur: 'Autista privato',
  automatic: 'Trasferimento automatico',
};

export const TRANSPORT_STATUS_LABELS: Record<TransportStatus, string> = {
  waiting: 'In attesa del veicolo',
  in_progress: 'Viaggio in corso',
  completed: 'Destinazione raggiunta',
  cancelled: 'Viaggio annullato',
};

export const TRANSPORT_TIME_SCALE = 8;

export function isTransportMode(value: string): value is TransportMode {
  return (TRANSPORT_MODES as readonly string[]).includes(value);
}

export function quoteTransport(mode: TransportMode, distance: number, durationSeconds: number): TransportQuote {
  const safeDistance = Math.max(0, distance);
  const safeDuration = Math.max(0, durationSeconds);
  const kilometers = safeDistance / 1000;
  const minutes = safeDuration / 60;
  const cost = mode === 'taxi'
    ? 3.5 + kilometers * 2.2 + minutes * 0.45
    : mode === 'chauffeur'
      ? 45 + kilometers * 4.8 + minutes * 0.9
      : 0;
  return {
    mode,
    cost: Math.round(cost * 100) / 100,
    waitSeconds: mode === 'taxi' ? 8 : mode === 'chauffeur' ? 12 : 0,
    waitGameMinutes: mode === 'taxi' ? 5 : mode === 'chauffeur' ? 10 : 0,
    travelGameMinutes: Math.max(mode === 'automatic' ? 0 : 1, Math.ceil(safeDuration / 60)),
  };
}
