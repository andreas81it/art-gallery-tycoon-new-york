import * as THREE from 'three';
import { CITY_DISTRICT_PROJECTIONS, projectCityPoint, type CityDistrictId, type CityPoint } from '../../../shared/city';
import {
  EMPTY_TRANSPORT_TELEMETRY,
  TRANSPORT_TIME_SCALE,
  type CityTransportPosition,
  type CityTransportRoutePoint,
  type CityTransportTrip,
  type CityTransportTelemetry,
  type TransportStatus,
} from '../../../shared/transport';
import type { VehicleCatalogKey } from '../../../shared/vehicle';
import type { CityQuality } from './city-geometry';
import type { CityDynamicObstacle } from '../../../shared/city-life';
import type { CityWeatherEnvironment } from './weather-manager';
import { followingSpeedLimit } from './traffic-simulation';
import { interpolationForDistance, navigationProgress, type CityNavigation } from './navigation';
import { createTransportModel, type TransportModel } from './transport-model';
import { createVehicleMotionState, NEUTRAL_VEHICLE_INPUT, type VehicleMotionState } from './vehicle-controller';

interface TransportManagerOptions {
  quality: CityQuality;
  onTelemetry: (telemetry: CityTransportTelemetry) => void;
  onStart: (trip: CityTransportTrip, position: CityTransportPosition) => void;
  onProgress: (trip: CityTransportTrip, position: CityTransportPosition, progress: number) => void;
  onArrived: (trip: CityTransportTrip, position: CityTransportPosition) => void;
}

export class TransportManager {
  readonly root = new THREE.Group();
  private trip: CityTransportTrip | null = null;
  private districtId: CityDistrictId | null = null;
  private navigation: CityNavigation | null = null;
  private model: TransportModel | null = null;
  private motion: VehicleMotionState = createVehicleMotionState();
  private status: TransportStatus | null = null;
  private waited = 0;
  private waitingStartedAt = 0;
  private traveled = 0;
  private speed = 0;
  private lastTelemetryAt = 0;
  private lastProgressAt = 0;
  private lastProgressDistance = 0;
  private arrivalSent = false;

  constructor(private readonly options: TransportManagerOptions) {
    this.root.name = 'city-transport';
  }

  get active(): boolean {
    return this.status === 'waiting' || this.status === 'in_progress';
  }

  get currentTrip(): CityTransportTrip | null {
    return this.trip;
  }

  get position(): CityTransportPosition | null {
    if (!this.trip) return null;
    return { districtId: this.districtId ?? this.trip.destination.districtId, x: this.motion.x, z: this.motion.z, heading: this.motion.heading };
  }

  get specs() {
    return this.model?.specs ?? null;
  }

  start(trip: CityTransportTrip, navigation: CityNavigation, personal?: { catalogKey: VehicleCatalogKey; color: string }, districtId?: CityDistrictId): void {
    this.clearModel();
    this.trip = trip;
    this.navigation = navigation;
    this.status = trip.status;
    const elapsedSinceCreation = Math.max(0, (Date.now() - Date.parse(trip.createdAt)) / 1000);
    this.waited = trip.status === 'waiting' ? Math.min(trip.waitSeconds, elapsedSinceCreation) : trip.waitSeconds;
    this.waitingStartedAt = performance.now() - this.waited * 1000;
    this.traveled = Math.max(0, Math.min(navigation.distance, trip.progress * navigation.distance));
    this.speed = 0;
    this.arrivalSent = false;
    this.lastProgressAt = 0;
    this.lastProgressDistance = this.traveled;
    this.model = createTransportModel(trip.mode, this.options.quality, trip.id, trip.mode === 'automatic' ? personal : undefined);
    this.root.add(this.model.group);
    const interpolated = interpolationForDistance(navigation, this.traveled);
    this.districtId = trip.position?.districtId ?? districtId ?? interpolated.point.districtId ?? trip.origin.districtId;
    const savedHere = trip.position?.districtId === this.districtId;
    const initial = savedHere && trip.position
      ? { x: trip.position.x, z: trip.position.z, heading: trip.position.heading }
      : { ...localizedPoint(interpolated.point, this.districtId), heading: interpolated.heading };
    this.motion = createVehicleMotionState({ ...initial, parked: true });
    if (savedHere && trip.position && trip.progress > 0) {
      const projected = navigationProgress(navigation, trip.position, this.traveled);
      this.traveled = Math.max(this.traveled, projected.traveledDistance);
    }
    this.model.update(this.motion, NEUTRAL_VEHICLE_INPUT, 0.016);
    this.emitTelemetry(true);
  }

  update(
    delta: number,
    time: number,
    environment: Pick<CityWeatherEnvironment, 'grip' | 'speedFactor' | 'night'> = { grip: 1, speedFactor: 1, night: false },
    obstacles: CityDynamicObstacle[] = [],
  ): void {
    const trip = this.trip;
    const navigation = this.navigation;
    const model = this.model;
    if (!trip || !navigation || !model || !this.active || !this.status) return;
    model.setEnvironment?.(environment.night);
    const dt = Math.min(0.25, Math.max(0.001, delta));
    if (this.status === 'waiting') {
      this.waited = Math.max(this.waited, (time - this.waitingStartedAt) / 1000);
      const duration = Math.max(0.001, trip.waitSeconds);
      const approach = trip.waitSeconds <= 0 ? 0 : Math.max(0, 38 * (1 - Math.min(1, this.waited / duration)));
      const interpolated = interpolationForDistance(navigation, approach);
      this.districtId = interpolated.point.districtId ?? this.districtId ?? trip.origin.districtId;
      const localized = localizedPoint(interpolated.point, this.districtId);
      this.motion.x = localized.x;
      this.motion.z = localized.z;
      this.motion.heading = interpolated.heading + (approach > 0.1 ? Math.PI : 0);
      this.motion.speed = approach > 0.1 ? 4.5 : 0;
      this.motion.parked = false;
      this.speed = this.motion.speed;
      model.update(this.motion, NEUTRAL_VEHICLE_INPUT, dt);
      if (this.waited >= duration) {
        this.status = 'in_progress';
        this.traveled = 0;
        this.speed = 0;
        this.motion.speed = 0;
        this.options.onStart(trip, this.position!);
      }
    } else {
      const remaining = Math.max(0, navigation.distance - this.traveled);
      const maximumSpeed = (trip.mode === 'taxi' ? 10.5 : trip.mode === 'chauffeur' ? 12 : 13) * environment.speedFactor;
      const obstacleLimit = model ? followingSpeedLimit({
        x: this.motion.x,
        z: this.motion.z,
        heading: this.motion.heading,
        length: model.specs.length,
        width: model.specs.width,
        desiredSpeed: maximumSpeed,
      }, obstacles.filter((obstacle) => obstacle.id !== 'transport-player')) : maximumSpeed;
      const targetSpeed = Math.min(maximumSpeed, obstacleLimit * environment.grip, Math.sqrt(Math.max(0, remaining * 3.2)));
      this.speed = moveTowards(this.speed, targetSpeed, (targetSpeed > this.speed ? 3.2 * environment.grip : 6.5) * dt);
      this.traveled = Math.min(navigation.distance, this.traveled + this.speed * dt * TRANSPORT_TIME_SCALE);
      const interpolated = interpolationForDistance(navigation, this.traveled);
      this.districtId = interpolated.point.districtId ?? this.districtId ?? trip.origin.districtId;
      const localized = localizedPoint(interpolated.point, this.districtId);
      const headingDelta = angleDelta(this.motion.heading, interpolated.heading);
      this.motion.heading += headingDelta * Math.min(1, dt * 7);
      this.motion.x = localized.x;
      this.motion.z = localized.z;
      this.motion.speed = this.speed;
      this.motion.steering = Math.max(-0.45, Math.min(0.45, headingDelta * 1.8));
      this.motion.wheelSpin += this.speed * dt * TRANSPORT_TIME_SCALE / Math.max(0.2, model.specs.wheelRadius);
      this.motion.parked = false;
      model.update(this.motion, { accelerator: targetSpeed > this.speed ? 1 : 0, brake: targetSpeed < this.speed ? 1 : 0, reverse: 0, steering: this.motion.steering, handbrake: false }, dt);
      if (time - this.lastProgressAt > 6000 || Math.abs(this.traveled - this.lastProgressDistance) > 45) {
        this.lastProgressAt = time;
        this.lastProgressDistance = this.traveled;
        this.options.onProgress(trip, this.position!, this.progress);
      }
      if (remaining <= 0.08 || this.traveled >= navigation.distance) this.complete();
    }
    if (time - this.lastTelemetryAt > 100) this.emitTelemetry();
  }

  skip(): void {
    if (!this.active) return;
    this.traveled = this.navigation?.distance ?? 0;
    this.complete();
  }

  cancel(): void {
    this.clear();
  }

  clear(): void {
    this.clearModel();
    this.trip = null;
    this.districtId = null;
    this.navigation = null;
    this.status = null;
    this.speed = 0;
    this.traveled = 0;
    this.waited = 0;
    this.options.onTelemetry({ ...EMPTY_TRANSPORT_TELEMETRY });
  }

  dispose(): void {
    this.clear();
    this.root.removeFromParent();
  }

  private get progress(): number {
    return this.navigation && this.navigation.distance > 0 ? Math.max(0, Math.min(1, this.traveled / this.navigation.distance)) : 0;
  }

  private complete(): void {
    const trip = this.trip;
    const navigation = this.navigation;
    const model = this.model;
    if (!trip || !navigation || !model || this.arrivalSent) return;
    const interpolated = interpolationForDistance(navigation, navigation.distance);
    this.traveled = navigation.distance;
    this.speed = 0;
    this.status = 'completed';
    this.districtId = interpolated.point.districtId ?? trip.destination.districtId;
    const localized = localizedPoint(interpolated.point, this.districtId);
    this.motion.x = localized.x;
    this.motion.z = localized.z;
    this.motion.heading = interpolated.heading;
    this.motion.speed = 0;
    this.motion.parked = true;
    model.update(this.motion, NEUTRAL_VEHICLE_INPUT, 0.016);
    this.arrivalSent = true;
    this.emitTelemetry(true);
    this.options.onArrived(trip, this.position!);
  }

  private emitTelemetry(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastTelemetryAt < 90) return;
    this.lastTelemetryAt = now;
    const trip = this.trip;
    const navigation = this.navigation;
    if (!trip || !navigation || !this.status) {
      this.options.onTelemetry({ ...EMPTY_TRANSPORT_TELEMETRY });
      return;
    }
    const current = interpolationForDistance(navigation, this.traveled);
    const remainingSeconds = this.status === 'waiting'
      ? Math.max(0, trip.waitSeconds - this.waited)
      : Math.max(0, navigation.durationSeconds - current.point.durationSeconds) / TRANSPORT_TIME_SCALE;
    this.options.onTelemetry({
      tripId: trip.id,
      districtId: this.districtId,
      mode: trip.mode,
      status: this.status,
      speedKmh: Math.abs(this.speed) * 3.6,
      progress: this.progress,
      remainingSeconds,
      x: this.motion.x,
      z: this.motion.z,
      heading: this.motion.heading,
    });
  }

  private clearModel(): void {
    this.model?.dispose();
    this.model = null;
  }
}

function localizedPoint(point: CityTransportRoutePoint, districtId: CityDistrictId): CityPoint {
  return projectCityPoint(point.lon, point.lat, CITY_DISTRICT_PROJECTIONS[districtId]);
}

function moveTowards(value: number, target: number, amount: number): number {
  if (value < target) return Math.min(target, value + amount);
  if (value > target) return Math.max(target, value - amount);
  return target;
}

function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
