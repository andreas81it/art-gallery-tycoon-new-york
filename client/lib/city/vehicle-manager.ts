import * as THREE from 'three';
import { projectCityPoint, type CityDistrictData } from '../../../shared/city';
import type { CityDynamicObstacle } from '../../../shared/city-life';
import type { CityWeatherEnvironment } from './weather-manager';
import {
  EMPTY_VEHICLE_TELEMETRY,
  VEHICLE_CATALOG_BY_KEY,
  type CityGarage,
  type CityVehicle,
  type CityVehiclePosition,
  type CityVehicleTelemetry,
  type VehicleCatalogItem,
  type VehicleCollisionKind,
} from '../../../shared/vehicle';
import type { CityQuality } from './city-geometry';
import type { RoadNetworkManager } from './road-network';
import { VehicleCollisionManager } from './vehicle-collisions';
import { createVehicleMotionState, NEUTRAL_VEHICLE_INPUT, stepVehicle, type VehicleControlInput, type VehicleMotionState } from './vehicle-controller';
import { createVehicleModel } from './vehicle-model';

interface VehicleManagerOptions {
  quality: CityQuality;
  onPersist: (vehicleId: string, position: CityVehiclePosition) => void;
  onTelemetry: (telemetry: CityVehicleTelemetry) => void;
  onNotice: (message: string, tone?: 'success' | 'error') => void;
}

export type VehicleTouchControl = 'accelerator' | 'reverse' | 'brake' | 'left' | 'right' | 'handbrake';

export function dynamicVehicleCollision(
  state: VehicleMotionState,
  specs: VehicleCatalogItem,
  obstacles: readonly CityDynamicObstacle[],
): VehicleCollisionKind {
  for (const obstacle of obstacles) {
    if (obstacle.id === 'personal-player') continue;
    const dx = obstacle.x - state.x;
    const dz = obstacle.z - state.z;
    const forward = Math.abs(dx * Math.sin(state.heading) + dz * Math.cos(state.heading));
    const lateral = Math.abs(dx * Math.cos(state.heading) - dz * Math.sin(state.heading));
    if (forward < (specs.length + obstacle.length) * 0.42 && lateral < (specs.width + obstacle.width) * 0.48) {
      return obstacle.kind === 'pedestrian' ? 'pedestrian' : 'vehicle';
    }
  }
  return null;
}

export class VehicleManager {
  readonly root = new THREE.Group();
  private garage: CityGarage = { vehicles: [], activeVehicleId: null };
  private data: CityDistrictData | null = null;
  private network: RoadNetworkManager | null = null;
  private collisions: VehicleCollisionManager | null = null;
  private vehicle: CityVehicle | null = null;
  private specs: VehicleCatalogItem | null = null;
  private motion: VehicleMotionState | null = null;
  private model: ReturnType<typeof createVehicleModel> | null = null;
  private driving = false;
  private collision: VehicleCollisionKind = null;
  private lastTelemetryAt = 0;
  private lastPersistAt = 0;
  private persistedX = 0;
  private persistedZ = 0;
  private readonly touch: Record<VehicleTouchControl, boolean> = {
    accelerator: false,
    reverse: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
  };

  constructor(private readonly options: VehicleManagerOptions) {
    this.root.name = 'personal-vehicle';
  }

  get isDriving(): boolean {
    return this.driving;
  }

  get position(): VehicleMotionState | null {
    return this.motion;
  }

  get activeVehicle(): CityVehicle | null {
    return this.vehicle;
  }

  setDistrict(data: CityDistrictData, network: RoadNetworkManager): void {
    this.flush();
    this.driving = false;
    this.removeModel();
    this.data = data;
    this.network = network;
    this.collisions = new VehicleCollisionManager(data, network);
    this.vehicle = null;
    this.motion = null;
    this.specs = null;
    this.syncVehicle(true);
  }

  setGarage(garage: CityGarage): void {
    const previousId = this.vehicle?.id ?? null;
    this.garage = garage;
    const nextId = garage.activeVehicleId;
    if (previousId === nextId && this.model) {
      this.vehicle = garage.vehicles.find((vehicle) => vehicle.id === nextId) ?? null;
      const moved = this.vehicle && this.motion && !this.driving && (
        this.vehicle.districtId !== this.data?.id
        || Math.hypot(this.vehicle.x - this.motion.x, this.vehicle.z - this.motion.z) > 0.05
        || Math.abs(this.vehicle.heading - this.motion.heading) > 0.001
      );
      if (moved) {
        this.removeModel();
        this.motion = null;
        this.specs = null;
        this.syncVehicle(true);
      }
      return;
    }
    this.flush();
    this.driving = false;
    this.removeModel();
    this.vehicle = null;
    this.motion = null;
    this.specs = null;
    this.syncVehicle(true);
  }

  private syncVehicle(force: boolean): void {
    if (!force || !this.data || !this.network || !this.collisions) {
      this.emitTelemetry(true);
      return;
    }
    const vehicle = this.garage.vehicles.find((item) => item.id === this.garage.activeVehicleId) ?? null;
    this.vehicle = vehicle;
    if (!vehicle) {
      this.emitTelemetry(true);
      return;
    }
    const specs = VEHICLE_CATALOG_BY_KEY[vehicle.catalogKey];
    this.specs = specs;
    const center = projectCityPoint(this.data.center[0], this.data.center[1], this.data.projection);
    const savedHere = vehicle.positionInitialized && vehicle.districtId === this.data.id;
    const preferred = savedHere ? { x: vehicle.x, z: vehicle.z } : center;
    let motion = createVehicleMotionState(savedHere ? vehicle : { parked: true });
    const shouldPersist = !savedHere || this.collisions.validatePosition(motion, specs) !== null;
    if (shouldPersist) {
      const spawn = this.collisions.findSpawn(preferred, specs);
      if (!spawn) {
        this.options.onNotice('Non è stato possibile trovare un accesso stradale libero per il veicolo.', 'error');
        this.emitTelemetry(true);
        return;
      }
      motion = createVehicleMotionState({ ...spawn, parked: true });
    } else {
      motion.parked = vehicle.parked;
    }
    this.motion = motion;
    this.collision = null;
    this.model = createVehicleModel(specs, vehicle.color, this.options.quality);
    this.model.group.userData.vehicleId = vehicle.id;
    this.root.add(this.model.group);
    this.model.update(this.motion, NEUTRAL_VEHICLE_INPUT, 0.016);
    this.persistedX = motion.x;
    this.persistedZ = motion.z;
    vehicle.positionInitialized = true;
    vehicle.districtId = this.data.id;
    vehicle.x = motion.x;
    vehicle.z = motion.z;
    vehicle.heading = motion.heading;
    if (shouldPersist) this.flush();
    this.emitTelemetry(true);
  }

  private removeModel(): void {
    this.model?.dispose();
    this.model = null;
  }

  enter(): boolean {
    if (!this.vehicle || !this.motion || !this.model) {
      this.options.onNotice('Acquista o seleziona un veicolo nel garage.', 'error');
      return false;
    }
    this.driving = true;
    this.motion.parked = false;
    this.motion.speed = 0;
    this.collision = null;
    this.clearTouch();
    this.emitTelemetry(true);
    return true;
  }

  exit(): boolean {
    if (!this.driving || !this.motion || !this.collisions || !this.specs) return false;
    if (Math.abs(this.motion.speed) > 0.45) {
      this.options.onNotice('Rallenta e ferma il veicolo prima di scendere.', 'error');
      return false;
    }
    const parking = this.collisions.parkingStatus(this.motion);
    if (!parking.allowed) {
      this.options.onNotice('Per scendere in sicurezza raggiungi un’area di sosta consentita.', 'error');
      return false;
    }
    this.motion.speed = 0;
    this.motion.parked = true;
    this.driving = false;
    this.clearTouch();
    this.flush();
    this.emitTelemetry(true);
    return true;
  }

  toggleParked(): boolean {
    if (!this.driving || !this.motion || !this.collisions) return false;
    if (this.motion.parked) {
      this.motion.parked = false;
      this.emitTelemetry(true);
      return true;
    }
    if (Math.abs(this.motion.speed) > 0.45) {
      this.options.onNotice('Ferma il veicolo prima di attivare il parcheggio.', 'error');
      return false;
    }
    const parking = this.collisions.parkingStatus(this.motion);
    if (!parking.allowed) {
      this.options.onNotice(parking.label, 'error');
      return false;
    }
    this.motion.speed = 0;
    this.motion.parked = true;
    this.flush();
    this.emitTelemetry(true);
    this.options.onNotice(parking.label);
    return true;
  }

  reset(): void {
    if (!this.motion || !this.collisions || !this.specs || !this.data) return;
    const spawn = this.collisions.findSpawn(this.motion, this.specs)
      ?? this.collisions.findSpawn(projectCityPoint(this.data.center[0], this.data.center[1], this.data.projection), this.specs);
    if (!spawn) {
      this.options.onNotice('Nessun punto stradale sicuro disponibile per il riposizionamento.', 'error');
      return;
    }
    this.motion = { ...createVehicleMotionState({ ...spawn, parked: !this.driving }), speed: 0 };
    this.collision = null;
    this.flush();
    this.emitTelemetry(true);
    this.options.onNotice('Veicolo riposizionato sul nodo stradale sicuro più vicino.');
  }

  setTouchControl(control: VehicleTouchControl, pressed: boolean): void {
    this.touch[control] = pressed;
  }

  clearTouch(): void {
    for (const key of Object.keys(this.touch) as VehicleTouchControl[]) this.touch[key] = false;
  }

  update(
    delta: number,
    input: VehicleControlInput,
    time: number,
    environment: Pick<CityWeatherEnvironment, 'grip' | 'speedFactor' | 'night'> = { grip: 1, speedFactor: 1, night: false },
    dynamicObstacles: CityDynamicObstacle[] = [],
  ): void {
    if (!this.motion || !this.model || !this.specs || !this.collisions) return;
    this.model.setEnvironment?.(environment.night);
    if (this.driving && !this.motion.parked) {
      const combined: VehicleControlInput = {
        accelerator: Math.max(input.accelerator, this.touch.accelerator ? 1 : 0),
        brake: Math.max(input.brake, this.touch.brake ? 1 : 0),
        reverse: Math.max(input.reverse, this.touch.reverse ? 1 : 0),
        steering: clamp(input.steering + (this.touch.right ? 1 : 0) - (this.touch.left ? 1 : 0), -1, 1),
        handbrake: input.handbrake || this.touch.handbrake,
      };
      const totalDelta = Math.min(0.2, delta);
      const steps = Math.max(1, Math.ceil(totalDelta / 0.05));
      const stepDelta = totalDelta / steps;
      for (let index = 0; index < steps; index += 1) {
        const proposed = stepVehicle(this.motion, combined, this.specs, stepDelta, environment);
        const resolved = this.collisions.resolveMovement(this.motion, proposed, this.specs);
        const dynamicCollision = resolved.collision ? null : dynamicVehicleCollision(resolved.state, this.specs, dynamicObstacles);
        if (dynamicCollision) {
          this.motion = { ...this.motion, speed: 0 };
          this.collision = dynamicCollision;
          break;
        }
        this.motion = resolved.state;
        this.collision = resolved.collision;
        if (resolved.collision) break;
      }
      this.model.update(this.motion, combined, totalDelta);
      const distance = Math.hypot(this.motion.x - this.persistedX, this.motion.z - this.persistedZ);
      if (distance > 8 && time - this.lastPersistAt > 5000) this.flush();
    } else {
      this.model.update(this.motion, NEUTRAL_VEHICLE_INPUT, delta);
    }
    if (time - this.lastTelemetryAt > 100) this.emitTelemetry();
  }

  private emitTelemetry(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastTelemetryAt < 90) return;
    this.lastTelemetryAt = now;
    if (!this.vehicle || !this.motion || !this.collisions) {
      this.options.onTelemetry({ ...EMPTY_VEHICLE_TELEMETRY });
      return;
    }
    const parking = this.collisions.parkingStatus(this.motion);
    const speedKmh = this.motion.speed * 3.6;
    this.options.onTelemetry({
      vehicleId: this.vehicle.id,
      districtId: this.data?.id ?? null,
      driving: this.driving,
      speedKmh,
      gear: this.motion.parked ? 'P' : speedKmh < -0.2 ? 'R' : Math.abs(speedKmh) < 0.2 ? 'N' : 'D',
      x: this.motion.x,
      z: this.motion.z,
      heading: this.motion.heading,
      parked: this.motion.parked,
      parkingAllowed: parking.allowed,
      parkingLabel: parking.label,
      collision: this.collision,
    });
  }

  flush(): void {
    if (!this.vehicle || !this.motion || !this.data || !this.vehicle.positionInitialized) return;
    const position: CityVehiclePosition = {
      districtId: this.data.id,
      x: this.motion.x,
      z: this.motion.z,
      heading: this.motion.heading,
      parked: this.motion.parked,
    };
    this.vehicle = { ...this.vehicle, ...position };
    this.garage = {
      ...this.garage,
      vehicles: this.garage.vehicles.map((vehicle) => vehicle.id === this.vehicle?.id ? this.vehicle! : vehicle),
    };
    this.persistedX = position.x;
    this.persistedZ = position.z;
    this.lastPersistAt = performance.now();
    this.options.onPersist(this.vehicle.id, position);
  }

  dispose(flush = true): void {
    if (flush) this.flush();
    this.clearTouch();
    this.removeModel();
    this.root.removeFromParent();
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
