import * as THREE from 'three';
import type { CityDistrictData, CityPoint } from '../../../shared/city';
import {
  cityDensityLabel,
  cityDayPhase,
  cityLifeCaps,
  cityTrafficDensity,
  cityWeather,
  cityWeekday,
  cityZoneForDistance,
  CITY_PHASE_LABELS,
  CITY_WEATHER_LABELS,
  EMPTY_CITY_LIFE_TELEMETRY,
  formatCityTime,
  normalizeCityMinutes,
  type CityDynamicObstacle,
  type CityLifeContext,
  type CityLifeTelemetry,
  type CityWeather,
} from '../../../shared/city-life';
import type { CityQuality } from './city-geometry';
import type { CityGeometryResult } from './city-geometry';
import { PedestrianManager } from './pedestrian-manager';
import type { RoadNetworkManager } from './road-network';
import { TrafficLightManager } from './traffic-light-manager';
import { TrafficManager } from './traffic-manager';
import { WeatherManager, type CityWeatherEnvironment } from './weather-manager';

interface CityLifeManagerOptions {
  quality: CityQuality;
  context: CityLifeContext;
  initialMinutes: number;
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemisphere: THREE.HemisphereLight;
  fill: THREE.DirectionalLight;
  skyTexture: THREE.CanvasTexture;
  onTelemetry: (telemetry: CityLifeTelemetry) => void;
  onClockPersist?: (deltaMinutes: number) => Promise<boolean>;
}

export interface CityLifeUpdate {
  delta: number;
  elapsedSeconds: number;
  focus: CityPoint;
  heading?: number;
  externalObstacles?: CityDynamicObstacle[];
  advanceClock?: boolean;
}

export class CityLifeManager {
  readonly root = new THREE.Group();
  readonly traffic: TrafficManager;
  readonly pedestrians: PedestrianManager;
  readonly lights: TrafficLightManager;
  readonly weather: WeatherManager;
  private readonly options: CityLifeManagerOptions;
  private readonly caps: ReturnType<typeof cityLifeCaps>;
  private context: CityLifeContext;
  private minutes: number;
  private pendingClockMinutes = 0;
  private clockGeneration = 0;
  private disposed = false;
  private lastPersistAt: number | null = null;
  private lastTelemetryAt = -1;
  private lastWeather: CityWeather = 'clear';
  private density = 0.2;
  private telemetry: CityLifeTelemetry = { ...EMPTY_CITY_LIFE_TELEMETRY };

  constructor(options: CityLifeManagerOptions) {
    this.options = options;
    this.context = { ...options.context };
    this.minutes = Number.isFinite(options.initialMinutes) ? Math.max(0, options.initialMinutes) : 540;
    this.caps = cityLifeCaps(options.quality);
    this.root.name = 'city-life';
    this.traffic = new TrafficManager({ quality: options.quality, cap: this.caps.vehicles });
    this.pedestrians = new PedestrianManager(options.quality, this.caps.pedestrians);
    this.lights = new TrafficLightManager(options.quality, this.caps.lights);
    this.weather = new WeatherManager(options.quality, {
      scene: options.scene,
      sun: options.sun,
      hemisphere: options.hemisphere,
      fill: options.fill,
      skyTexture: options.skyTexture,
    }, options.context.seed);
    this.root.add(this.traffic.root, this.pedestrians.root, this.lights.root, this.weather.root);
    this.telemetry = this.makeTelemetry({ x: 0, z: 0 }, 0, 0);
  }

  setDistrict(data: CityDistrictData, network: RoadNetworkManager, focus: CityPoint, geometry: CityGeometryResult): void {
    this.context = { ...this.context, districtId: data.id };
    this.traffic.setDistrict(network, `${this.context.seed}:${this.context.week}:${data.id}`, focus, this.density);
    this.pedestrians.setDistrict(network, `${this.context.seed}:${this.context.week}:${data.id}`, focus, this.density);
    this.lights.setDistrict(network);
    this.weather.setGeometry(geometry);
    this.emitTelemetry(true, focus, 0, 0);
  }

  setContext(context: Partial<CityLifeContext>): void {
    this.context = { ...this.context, ...context };
  }

  setCityTime(minutes: number): void {
    this.clockGeneration += 1;
    this.minutes = Number.isFinite(minutes) ? Math.max(0, minutes) : 540;
    this.pendingClockMinutes = 0;
    this.lastPersistAt = null;
    this.emitTelemetry(true, this.lastFocus(), 0, 0);
  }

  addExternalCityMinutes(minutes: number): void {
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    this.minutes += minutes;
    this.emitTelemetry(true, this.lastFocus(), 0, 0);
  }

  setGeometry(geometry: CityGeometryResult | null): void {
    this.weather.setGeometry(geometry);
  }

  get environment(): CityWeatherEnvironment {
    return this.weather.currentEnvironment;
  }

  get currentMinutes(): number {
    return this.minutes;
  }

  get currentWeather(): CityWeather {
    return this.lastWeather;
  }

  get currentDensity(): number {
    return this.density;
  }

  getObstacles(): CityDynamicObstacle[] {
    return [...this.traffic.getObstacles(), ...this.pedestrians.getObstacles()];
  }

  update(update: CityLifeUpdate): void {
    const delta = Math.max(0, Math.min(0.25, update.delta));
    if (this.lastPersistAt === null) this.lastPersistAt = update.elapsedSeconds;
    if (update.advanceClock !== false) {
      const advanced = delta * 2;
      this.minutes += advanced;
      this.pendingClockMinutes += advanced;
    }
    const weather = cityWeather(this.context, this.minutes);
    this.lastWeather = weather;
    this.density = cityTrafficDensity(this.context, this.minutes, weather, cityWeekday(this.context.gameDate, this.minutes));
    const external = update.externalObstacles ?? [];
    const pedestrianObstacles = this.pedestrians.getObstacles();
    this.weather.update(delta, update.elapsedSeconds, this.minutes, weather, update.focus);
    this.lights.update(update.elapsedSeconds, update.focus);
    this.traffic.update({
      delta,
      elapsedSeconds: update.elapsedSeconds,
      focus: update.focus,
      density: this.density,
      speedFactor: this.environment.speedFactor,
      obstacles: [...external, ...pedestrianObstacles],
    });
    this.pedestrians.update({
      delta,
      elapsedSeconds: update.elapsedSeconds,
      focus: update.focus,
      density: this.density,
      vehicles: [...external, ...this.traffic.getObstacles()],
    });
    const signal = this.lights.nearestTelemetry(update.focus, update.heading ?? 0, update.elapsedSeconds);
    this.emitTelemetry(false, update.focus, update.elapsedSeconds, signal.seconds, signal);
    if (this.pendingClockMinutes >= 1 && update.elapsedSeconds - (this.lastPersistAt ?? update.elapsedSeconds) >= 30) this.flushClock(update.elapsedSeconds);
  }

  flushClock(elapsedSeconds = (this.lastPersistAt ?? 0) + 30): void {
    const persist = this.options.onClockPersist;
    const delta = Math.min(240, Math.floor(this.pendingClockMinutes));
    if (!persist || delta <= 0) return;
    const generation = this.clockGeneration;
    this.pendingClockMinutes -= delta;
    this.lastPersistAt = elapsedSeconds;
    const restore = () => {
      if (!this.disposed && generation === this.clockGeneration) this.pendingClockMinutes += delta;
    };
    try {
      void persist(delta).then((persisted) => {
        if (!persisted) restore();
      }).catch(restore);
    } catch {
      restore();
    }
  }

  private emitTelemetry(
    force: boolean,
    focus: CityPoint,
    elapsedSeconds: number,
    signalSeconds: number,
    signal?: { signal: CityLifeTelemetry['signal']; seconds: number; pedestrianSignal: CityLifeTelemetry['pedestrianSignal'] },
  ): void {
    if (!force && elapsedSeconds - this.lastTelemetryAt < 0.2) return;
    this.lastTelemetryAt = elapsedSeconds;
    this.telemetry = this.makeTelemetry(focus, elapsedSeconds, signalSeconds, signal);
    this.options.onTelemetry(this.telemetry);
  }

  private makeTelemetry(
    focus: CityPoint,
    elapsedSeconds: number,
    signalSeconds: number,
    signal?: { signal: CityLifeTelemetry['signal']; seconds: number; pedestrianSignal: CityLifeTelemetry['pedestrianSignal'] },
  ): CityLifeTelemetry {
    const weather = this.lastWeather;
    const phase = cityDayPhase(this.minutes);
    const trafficSample = this.traffic.sample;
    const pedestrianSample = this.pedestrians.sample;
    const nearestSignal = signal ?? this.lights.nearestTelemetry(focus, 0, elapsedSeconds);
    return {
      minutes: Math.floor(normalizeCityMinutes(this.minutes)),
      dayOffset: Math.max(0, Math.floor(this.minutes / 1440)),
      timeLabel: formatCityTime(this.minutes),
      phase,
      phaseLabel: CITY_PHASE_LABELS[phase],
      weather,
      weatherLabel: CITY_WEATHER_LABELS[weather],
      density: this.density,
      densityLabel: cityDensityLabel(this.density),
      grip: this.environment.grip,
      speedFactor: this.environment.speedFactor,
      visibility: this.environment.visibility,
      signal: nearestSignal.signal,
      signalSeconds: signal?.seconds ?? signalSeconds,
      pedestrianSignal: nearestSignal.pedestrianSignal,
      activeVehicles: this.traffic.activeCount,
      activePedestrians: this.pedestrians.activeCount,
      nearbyVehicles: this.traffic.nearbyCount,
      nearbyPedestrians: this.pedestrians.nearbyCount,
      farVehicles: this.traffic.farCount,
      farPedestrians: this.pedestrians.farCount,
      vehicleCap: this.caps.vehicles,
      pedestrianCap: this.caps.pedestrians,
      trafficX: trafficSample?.x ?? 0,
      trafficZ: trafficSample?.z ?? 0,
      trafficSpeedKmh: (trafficSample?.speed ?? 0) * 3.6,
      pedestrianX: pedestrianSample?.x ?? 0,
      pedestrianZ: pedestrianSample?.z ?? 0,
      zone: cityZoneForDistance(Math.hypot((trafficSample?.x ?? focus.x) - focus.x, (trafficSample?.z ?? focus.z) - focus.z)),
    };
  }

  private lastFocus(): CityPoint {
    return this.lights.lastFocusPoint;
  }

  dispose(): void {
    this.disposed = true;
    this.flushClock();
    this.traffic.dispose();
    this.pedestrians.dispose();
    this.lights.dispose();
    this.weather.dispose();
    this.root.removeFromParent();
  }
}
