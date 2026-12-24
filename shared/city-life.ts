import type { CityDistrictId, CityPoint } from './city.js';
import { createRandom, hashString } from './rng.js';

export type CityWeather = 'clear' | 'cloudy' | 'rain' | 'heavy-rain' | 'fog' | 'snow';
export type CityDayPhase = 'dawn' | 'morning' | 'afternoon' | 'sunset' | 'night';
export type CitySimulationZone = 'near' | 'middle' | 'far';
export type CitySignalState = 'green' | 'yellow' | 'red';
export type CityPedestrianSignal = 'walk' | 'wait';

export interface CityDynamicObstacle {
  id: string;
  kind: 'vehicle' | 'pedestrian';
  x: number;
  z: number;
  heading: number;
  length: number;
  width: number;
}

export interface CityLifeContext {
  seed: string;
  week: number;
  gameDate: string;
  districtId: CityDistrictId;
  eventBoost?: number;
}

export interface CityLifeTelemetry {
  minutes: number;
  dayOffset: number;
  timeLabel: string;
  phase: CityDayPhase;
  phaseLabel: string;
  weather: CityWeather;
  weatherLabel: string;
  density: number;
  densityLabel: string;
  grip: number;
  speedFactor: number;
  visibility: number;
  signal: CitySignalState | 'unknown';
  signalSeconds: number;
  pedestrianSignal: CityPedestrianSignal | 'unknown';
  activeVehicles: number;
  activePedestrians: number;
  nearbyVehicles: number;
  nearbyPedestrians: number;
  farVehicles: number;
  farPedestrians: number;
  vehicleCap: number;
  pedestrianCap: number;
  trafficX: number;
  trafficZ: number;
  trafficSpeedKmh: number;
  pedestrianX: number;
  pedestrianZ: number;
  zone: CitySimulationZone;
}

export const CITY_WEATHER_LABELS: Record<CityWeather, string> = {
  clear: 'Sereno',
  cloudy: 'Nuvoloso',
  rain: 'Pioggia',
  'heavy-rain': 'Pioggia intensa',
  fog: 'Nebbia',
  snow: 'Neve',
};

export const CITY_PHASE_LABELS: Record<CityDayPhase, string> = {
  dawn: 'Alba',
  morning: 'Mattina',
  afternoon: 'Pomeriggio',
  sunset: 'Tramonto',
  night: 'Notte',
};

export const CITY_SIGNAL_LABELS: Record<CitySignalState | 'unknown', string> = {
  green: 'Verde',
  yellow: 'Giallo',
  red: 'Rosso',
  unknown: 'Nessun semaforo vicino',
};

export const EMPTY_CITY_LIFE_TELEMETRY: CityLifeTelemetry = {
  minutes: 540,
  dayOffset: 0,
  timeLabel: '09:00',
  phase: 'morning',
  phaseLabel: 'Mattina',
  weather: 'clear',
  weatherLabel: 'Sereno',
  density: 0.2,
  densityLabel: 'Scorrimento regolare',
  grip: 1,
  speedFactor: 1,
  visibility: 1900,
  signal: 'unknown',
  signalSeconds: 0,
  pedestrianSignal: 'unknown',
  activeVehicles: 0,
  activePedestrians: 0,
  nearbyVehicles: 0,
  nearbyPedestrians: 0,
  farVehicles: 0,
  farPedestrians: 0,
  vehicleCap: 0,
  pedestrianCap: 0,
  trafficX: 0,
  trafficZ: 0,
  trafficSpeedKmh: 0,
  pedestrianX: 0,
  pedestrianZ: 0,
  zone: 'near',
};

export function normalizeCityMinutes(value: number): number {
  if (!Number.isFinite(value)) return 540;
  return ((value % 1440) + 1440) % 1440;
}

export function cityTimelineMinutes(dayOffset: number, minutes: number): number {
  const days = Number.isFinite(dayOffset) ? Math.max(0, Math.floor(dayOffset)) : 0;
  return days * 1440 + normalizeCityMinutes(minutes);
}

export function formatCityTime(value: number): string {
  const minutes = Math.floor(normalizeCityMinutes(value));
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function cityDayPhase(value: number): CityDayPhase {
  const minutes = normalizeCityMinutes(value);
  if (minutes >= 300 && minutes < 420) return 'dawn';
  if (minutes >= 420 && minutes < 720) return 'morning';
  if (minutes >= 720 && minutes < 1020) return 'afternoon';
  if (minutes >= 1020 && minutes < 1140) return 'sunset';
  return 'night';
}

export function cityWeekday(gameDate: string, minutes = 0): number {
  const timestamp = Date.parse(`${gameDate.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(timestamp)) return 1;
  const dayOffset = Math.floor(minutes / 1440);
  return new Date(timestamp + dayOffset * 86400000).getUTCDay();
}

export function cityWeather(context: CityLifeContext, value: number): CityWeather {
  const absoluteMinutes = Number.isFinite(value) ? value : 540;
  const block = Math.floor(absoluteMinutes / 180);
  const month = Number(gameDateMonth(context.gameDate));
  const random = createRandom(`city-weather:${context.seed}:${context.week}:${context.districtId}:${block}`);
  const roll = random();
  const winter = month === 12 || month === 1 || month === 2;
  if (winter && roll < 0.08) return 'snow';
  if (roll < 0.12) return 'fog';
  if (roll < 0.25) return 'rain';
  if (roll < 0.31) return 'heavy-rain';
  if (roll < 0.58) return 'cloudy';
  return 'clear';
}

function gameDateMonth(gameDate: string): number {
  const month = Number(gameDate.slice(5, 7));
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : 1;
}

export function cityTrafficDensity(
  context: CityLifeContext,
  value: number,
  weather: CityWeather,
  weekday = cityWeekday(context.gameDate, value),
): number {
  const minutes = normalizeCityMinutes(value);
  const hour = minutes / 60;
  const weekend = weekday === 0 || weekday === 6;
  const morningRush = Math.exp(-((hour - 8.25) ** 2) / 1.7);
  const eveningRush = Math.exp(-((hour - 17.75) ** 2) / 2.4);
  const districtFactor = context.districtId === 'chelsea' ? 1 : context.districtId === 'greenwich' ? 0.95 : context.districtId === 'soho' ? 0.9 : 0.76;
  const weekendFactor = weekend ? 0.72 : 1;
  const weatherFactor = weather === 'heavy-rain' ? 1.13 : weather === 'rain' || weather === 'snow' ? 1.07 : weather === 'fog' ? 1.03 : 1;
  const eventBoost = Math.max(0, Math.min(0.28, context.eventBoost ?? 0));
  const density = (0.16 + (morningRush * 0.5 + eveningRush * 0.58) * (weekend ? 0.48 : 1)) * districtFactor * weekendFactor * weatherFactor + eventBoost;
  return Math.max(0.06, Math.min(0.98, density));
}

export function cityDensityLabel(density: number): string {
  if (density >= 0.78) return 'Traffico intenso';
  if (density >= 0.52) return 'Traffico moderato';
  if (density >= 0.28) return 'Traffico fluido';
  return 'Scorrimento regolare';
}

export function cityWeatherGrip(weather: CityWeather): number {
  if (weather === 'heavy-rain') return 0.72;
  if (weather === 'snow') return 0.62;
  if (weather === 'rain') return 0.86;
  if (weather === 'fog') return 0.94;
  return 1;
}

export function cityWeatherSpeedFactor(weather: CityWeather): number {
  if (weather === 'heavy-rain') return 0.76;
  if (weather === 'snow') return 0.68;
  if (weather === 'rain') return 0.88;
  if (weather === 'fog') return 0.9;
  return 1;
}

export function cityVisibility(weather: CityWeather, value: number): number {
  const night = cityDayPhase(value) === 'night';
  const base = weather === 'fog' ? 240 : weather === 'heavy-rain' ? 620 : weather === 'rain' ? 1050 : weather === 'snow' ? 520 : 1900;
  return night ? base * 0.72 : base;
}

export function cityZoneForDistance(distance: number): CitySimulationZone {
  if (distance <= 150) return 'near';
  if (distance <= 400) return 'middle';
  return 'far';
}

export function cityLifeCaps(quality: 'high' | 'medium' | 'low'): { vehicles: number; pedestrians: number; lights: number } {
  if (quality === 'high') return { vehicles: 24, pedestrians: 36, lights: 18 };
  if (quality === 'medium') return { vehicles: 16, pedestrians: 24, lights: 12 };
  return { vehicles: 8, pedestrians: 14, lights: 8 };
}

export function citySignal(nodeId: number, axis: 0 | 1, elapsedSeconds: number): { state: CitySignalState; seconds: number } {
  const cycle = 40;
  const offset = hashString(`signal:${nodeId}`) % cycle;
  const time = ((elapsedSeconds + offset) % cycle + cycle) % cycle;
  const greenStart = axis === 0 ? 0 : 20;
  const greenEnd = axis === 0 ? 14 : 34;
  const yellowEnd = axis === 0 ? 17 : 37;
  if (time >= greenStart && time < greenEnd) return { state: 'green', seconds: Math.ceil(greenEnd - time) };
  if (time >= greenEnd && time < yellowEnd) return { state: 'yellow', seconds: Math.ceil(yellowEnd - time) };
  const nextGreen = axis === 0 ? 40 : time < 20 ? 20 : 60;
  return { state: 'red', seconds: Math.max(1, Math.ceil(nextGreen - time)) };
}

export function cityPedestrianSignal(nodeId: number, elapsedSeconds: number): CityPedestrianSignal {
  const first = citySignal(nodeId, 0, elapsedSeconds).state;
  const second = citySignal(nodeId, 1, elapsedSeconds).state;
  return first === 'red' && second === 'red' ? 'walk' : 'wait';
}

export function cityEdgeAxis(pointA: CityPoint, pointB: CityPoint): 0 | 1 {
  return Math.abs(pointB.x - pointA.x) >= Math.abs(pointB.z - pointA.z) ? 0 : 1;
}

export function cityEventBoost(events: readonly { week: number; important?: boolean }[], week: number): number {
  const count = events.filter((event) => event.week === week && event.important).length;
  return Math.min(0.28, count * 0.07);
}
