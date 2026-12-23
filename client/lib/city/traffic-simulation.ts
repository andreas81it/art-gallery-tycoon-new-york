import type { CityPoint } from '../../../shared/city';
import {
  cityEdgeAxis,
  citySignal,
  cityZoneForDistance,
  type CityDynamicObstacle,
  type CitySignalState,
  type CitySimulationZone,
} from '../../../shared/city-life';
import { createRandom } from '../../../shared/rng';
import type { CityRoadEdge, RoadNetworkManager } from './road-network';
import { cityRoadWidth, isDriveableEdge } from './road-rules';

export type NpcVehicleKind = 'taxi' | 'car' | 'suv' | 'van' | 'bus' | 'service';

export interface NpcVehicleState {
  id: string;
  kind: NpcVehicleKind;
  edge: CityRoadEdge;
  progress: number;
  speed: number;
  desiredSpeed: number;
  x: number;
  z: number;
  heading: number;
  laneOffset: number;
  length: number;
  width: number;
  height: number;
  color: string;
  zone: CitySimulationZone;
  active: boolean;
  waiting: boolean;
  signalState: CitySignalState;
  lastUpdate: number;
}

export interface TrafficUpdateOptions {
  delta: number;
  elapsedSeconds: number;
  focus: CityPoint;
  density: number;
  speedFactor?: number;
  obstacles?: CityDynamicObstacle[];
}

const TRAFFIC_HIGHWAYS = new Set([
  'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link',
  'residential', 'unclassified', 'living_street',
]);

const KIND_DIMENSIONS: Record<NpcVehicleKind, { length: number; width: number; height: number; speed: number }> = {
  taxi: { length: 4.9, width: 1.86, height: 1.62, speed: 10.5 },
  car: { length: 4.5, width: 1.82, height: 1.45, speed: 11.5 },
  suv: { length: 4.95, width: 1.98, height: 1.8, speed: 10.8 },
  van: { length: 5.5, width: 2.05, height: 2.25, speed: 9.2 },
  bus: { length: 10.8, width: 2.5, height: 3.1, speed: 8.2 },
  service: { length: 5.1, width: 2, height: 2.1, speed: 9.5 },
};

const COLORS = ['#d7d9d4', '#20242a', '#66717a', '#783f3d', '#314d64', '#e5e0d4', '#4c5b4c'];

export function isTrafficEdge(edge: CityRoadEdge): boolean {
  return isDriveableEdge(edge)
    && TRAFFIC_HIGHWAYS.has(edge.highway)
    && !edge.bridge
    && edge.layer === 0
    && edge.length >= 7;
}

export function trafficEdgeGeometry(network: RoadNetworkManager, edge: CityRoadEdge): { a: CityPoint; b: CityPoint; dx: number; dz: number; length: number; heading: number; rightX: number; rightZ: number } | null {
  const a = network.getNode(edge.from);
  const b = network.getNode(edge.to);
  if (!a || !b) return null;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.01) return null;
  const heading = Math.atan2(dx, dz);
  return { a, b, dx: dx / length, dz: dz / length, length, heading, rightX: dz / length, rightZ: -dx / length };
}

export function trafficEdgePosition(network: RoadNetworkManager, edge: CityRoadEdge, progress: number, laneOffset: number): { x: number; z: number; heading: number } | null {
  const geometry = trafficEdgeGeometry(network, edge);
  if (!geometry) return null;
  const distance = Math.max(0, Math.min(edge.length, progress));
  return {
    x: geometry.a.x + geometry.dx * distance + geometry.rightX * laneOffset,
    z: geometry.a.z + geometry.dz * distance + geometry.rightZ * laneOffset,
    heading: geometry.heading,
  };
}

export function chooseTrafficNextEdge(
  network: RoadNetworkManager,
  current: CityRoadEdge,
  candidates: ReadonlySet<CityRoadEdge>,
  random: () => number,
): CityRoadEdge | null {
  const options = network.getEdges(current.to).filter((edge) => candidates.has(edge));
  const withoutReverse = options.filter((edge) => !(edge.from === current.to && edge.to === current.from));
  const pool = withoutReverse.length > 0 ? withoutReverse : options;
  if (pool.length > 0) {
    const currentGeometry = trafficEdgeGeometry(network, current);
    const weighted = pool.map((edge) => {
      const geometry = trafficEdgeGeometry(network, edge);
      if (!geometry || !currentGeometry) return { edge, weight: 0.1 };
      const dot = currentGeometry.dx * geometry.dx + currentGeometry.dz * geometry.dz;
      const straightBoost = dot > 0.75 ? 2.4 : dot < -0.2 ? 0.18 : 1;
      const roadBoost = edge.highway === 'primary' || edge.highway === 'secondary' ? 1.25 : 1;
      return { edge, weight: straightBoost * roadBoost };
    });
    const total = weighted.reduce((sum, item) => sum + item.weight, 0);
    let roll = random() * total;
    for (const item of weighted) {
      roll -= item.weight;
      if (roll <= 0) return item.edge;
    }
    return weighted[weighted.length - 1]?.edge ?? null;
  }
  const reverse = network.getEdges(current.to).find((edge) => candidates.has(edge) && edge.to === current.from);
  return reverse ?? null;
}

export function trafficSignalForEdge(network: RoadNetworkManager, edge: CityRoadEdge, elapsedSeconds: number): CitySignalState {
  const geometry = trafficEdgeGeometry(network, edge);
  const intersection = network.getNode(edge.to);
  if (!geometry || !intersection || network.getIncident(edge.to).filter(isTrafficEdge).length < 3) return 'green';
  return citySignal(edge.to, cityEdgeAxis(geometry.a, geometry.b), elapsedSeconds).state;
}

export function followingSpeedLimit(
  vehicle: Pick<NpcVehicleState, 'x' | 'z' | 'heading' | 'length' | 'width' | 'desiredSpeed'>,
  obstacles: readonly CityDynamicObstacle[],
): number {
  let limit = vehicle.desiredSpeed;
  const forwardX = Math.sin(vehicle.heading);
  const forwardZ = Math.cos(vehicle.heading);
  const rightX = Math.cos(vehicle.heading);
  const rightZ = -Math.sin(vehicle.heading);
  for (const obstacle of obstacles) {
    const dx = obstacle.x - vehicle.x;
    const dz = obstacle.z - vehicle.z;
    const forward = dx * forwardX + dz * forwardZ;
    const lateral = Math.abs(dx * rightX + dz * rightZ);
    const combinedWidth = (vehicle.width + obstacle.width) * 0.5 + 0.45;
    if (forward <= 0 || lateral >= combinedWidth) continue;
    const gap = forward - (vehicle.length + obstacle.length) * 0.5;
    if (gap > 22) continue;
    const safeGap = Math.max(0, gap - 2.2);
    limit = Math.min(limit, Math.max(0, safeGap * 1.35));
    if (gap < 1.2) limit = 0;
  }
  return Math.max(0, limit);
}

export class TrafficSimulation {
  readonly vehicles: NpcVehicleState[] = [];
  readonly candidates: CityRoadEdge[];
  private readonly candidateSet: Set<CityRoadEdge>;
  private readonly random: () => number;
  private nextId = 1;

  constructor(readonly network: RoadNetworkManager, seed: string, readonly cap: number) {
    this.candidates = network.edges.filter(isTrafficEdge);
    this.candidateSet = new Set(this.candidates);
    this.random = createRandom(`traffic:${seed}`);
  }

  reset(focus: CityPoint, density: number): void {
    this.vehicles.length = 0;
    this.nextId = 1;
    const target = this.countForDensity(density);
    for (let index = 0; index < target; index += 1) this.spawn(focus, index);
  }

  countForDensity(density: number): number {
    return Math.min(this.cap, Math.max(1, Math.round(this.cap * (0.28 + Math.max(0, Math.min(1, density)) * 0.72))));
  }

  update(options: TrafficUpdateOptions): void {
    const delta = Math.max(0, Math.min(0.5, options.delta));
    const speedFactor = options.speedFactor ?? 1;
    const obstacles = options.obstacles ?? [];
    const nextTarget = this.countForDensity(options.density);
    const activeBefore = this.vehicles.filter((vehicle) => vehicle.active);
    const difference = nextTarget - activeBefore.length;
    if (difference > 0) {
      const inactive = this.vehicles.filter((vehicle) => !vehicle.active);
      for (let index = 0; index < difference; index += 1) {
        const reusable = inactive[index];
        if (reusable) this.respawn(reusable, options.focus);
        else if (this.vehicles.length < this.cap) this.spawn(options.focus, this.nextId);
      }
    } else if (difference < 0) {
      const removable = [...activeBefore].sort((a, b) => distanceSquared(b, options.focus) - distanceSquared(a, options.focus));
      for (const vehicle of removable.slice(0, -difference)) vehicle.active = false;
    }

    const active = this.vehicles.filter((vehicle) => vehicle.active && vehicle.zone !== 'far');
    const dynamicObstacles = [...obstacles, ...active.map((vehicle) => ({
      id: vehicle.id,
      kind: 'vehicle' as const,
      x: vehicle.x,
      z: vehicle.z,
      heading: vehicle.heading,
      length: vehicle.length,
      width: vehicle.width,
    }))];

    for (const vehicle of this.vehicles) {
      if (!vehicle.active) continue;
      const distance = Math.hypot(vehicle.x - options.focus.x, vehicle.z - options.focus.z);
      vehicle.zone = cityZoneForDistance(distance);
      if (vehicle.zone === 'far') {
        vehicle.waiting = false;
        const recycleChance = distance > 520 ? 0.5 : 0.18;
        if (this.random() < delta * recycleChance) this.respawn(vehicle, options.focus);
        continue;
      }
      if (vehicle.zone === 'middle' && options.elapsedSeconds - vehicle.lastUpdate < 0.3) continue;
      const step = vehicle.zone === 'middle'
        ? Math.min(0.65, Math.max(delta, options.elapsedSeconds - vehicle.lastUpdate))
        : delta;
      vehicle.lastUpdate = options.elapsedSeconds;
      this.stepVehicle(vehicle, step, options.elapsedSeconds, speedFactor, dynamicObstacles, options.focus);
    }
  }

  getObstacles(): CityDynamicObstacle[] {
    return this.vehicles.filter((vehicle) => vehicle.active && vehicle.zone !== 'far').map((vehicle) => ({
      id: vehicle.id,
      kind: 'vehicle',
      x: vehicle.x,
      z: vehicle.z,
      heading: vehicle.heading,
      length: vehicle.length,
      width: vehicle.width,
    }));
  }

  private stepVehicle(
    vehicle: NpcVehicleState,
    delta: number,
    elapsedSeconds: number,
    speedFactor: number,
    obstacles: CityDynamicObstacle[],
    focus: CityPoint,
  ): void {
    if (delta <= 0) return;
    const geometry = trafficEdgeGeometry(this.network, vehicle.edge);
    if (!geometry) {
      this.respawn(vehicle, focus);
      return;
    }
    const signal = trafficSignalForEdge(this.network, vehicle.edge, elapsedSeconds);
    vehicle.signalState = signal;
    const distanceToEnd = Math.max(0, vehicle.edge.length - vehicle.progress);
    const stopLine = Math.max(0, distanceToEnd - 3.2);
    let target = vehicle.desiredSpeed * speedFactor;
    if ((signal === 'red' || signal === 'yellow') && distanceToEnd < 24 && vehicle.progress <= vehicle.edge.length - 2.8) {
      target = Math.min(target, Math.sqrt(Math.max(0, stopLine * 2.8)));
      if (stopLine < 0.35) target = 0;
    }
    const otherObstacles = obstacles.filter((obstacle) => obstacle.id !== vehicle.id);
    target = Math.min(target, followingSpeedLimit(vehicle, otherObstacles));
    vehicle.waiting = target < 0.15 && vehicle.desiredSpeed > 0;
    const acceleration = target > vehicle.speed ? 2.4 : 5.8;
    vehicle.speed = moveTowards(vehicle.speed, target, acceleration * delta);
    let travel = vehicle.speed * delta;
    if ((signal === 'red' || signal === 'yellow') && vehicle.progress <= vehicle.edge.length - 2.8) {
      travel = Math.min(travel, Math.max(0, vehicle.edge.length - 2.8 - vehicle.progress));
    }
    vehicle.progress += travel;
    if (vehicle.progress >= vehicle.edge.length - 0.01) {
      const overflow = Math.max(0, vehicle.progress - vehicle.edge.length);
      const next = chooseTrafficNextEdge(this.network, vehicle.edge, this.candidateSet, this.random);
      if (!next) {
        this.respawn(vehicle, focus);
        return;
      }
      vehicle.edge = next;
      vehicle.progress = Math.min(overflow, next.length * 0.5);
      vehicle.laneOffset = laneOffsetForEdge(next);
    }
    const position = trafficEdgePosition(this.network, vehicle.edge, vehicle.progress, vehicle.laneOffset);
    if (!position) {
      this.respawn(vehicle, focus);
      return;
    }
    vehicle.x = position.x;
    vehicle.z = position.z;
    vehicle.heading = position.heading;
    vehicle.zone = cityZoneForDistance(Math.hypot(vehicle.x - focus.x, vehicle.z - focus.z));
  }

  private spawn(focus: CityPoint, index: number): void {
    const vehicle = this.createVehicle(focus, index);
    if (vehicle) this.vehicles.push(vehicle);
  }

  private respawn(vehicle: NpcVehicleState, focus: CityPoint): void {
    const replacement = this.createVehicle(focus, this.nextId++);
    if (!replacement) return;
    Object.assign(vehicle, replacement, { id: vehicle.id, active: true });
  }

  private createVehicle(focus: CityPoint, index: number): NpcVehicleState | null {
    if (this.candidates.length === 0) return null;
    const nearby = this.candidates
      .map((edge) => {
        const geometry = trafficEdgeGeometry(this.network, edge);
        if (!geometry) return { edge, distance: Number.POSITIVE_INFINITY };
        const middle = { x: (geometry.a.x + geometry.b.x) / 2, z: (geometry.a.z + geometry.b.z) / 2 };
        return { edge, distance: distanceSquared(middle, focus) };
      })
      .filter((item) => item.distance < 360 ** 2)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 100);
    const close = nearby.filter((item) => item.distance < 120 ** 2).slice(0, 32);
    const pool = close.length > 0 && index % 3 !== 0 ? close : nearby.length > 0 ? nearby.slice(0, 100) : this.candidates.map((edge) => ({ edge, distance: 0 }));
    const selected = pool[Math.floor(this.random() * pool.length)]?.edge;
    if (!selected) return null;
    const kind = (['car', 'taxi', 'suv', 'car', 'van', 'service', 'car', 'bus'] as NpcVehicleKind[])[index % 8];
    const { speed: baseSpeed, ...dimensions } = KIND_DIMENSIONS[kind];
    const id = `npc-${this.nextId++}`;
    const progress = selected.length * (0.12 + this.random() * 0.76);
    const laneOffset = laneOffsetForEdge(selected);
    const position = trafficEdgePosition(this.network, selected, progress, laneOffset);
    if (!position) return null;
    return {
      id,
      kind,
      edge: selected,
      progress,
      speed: baseSpeed * 0.35,
      desiredSpeed: baseSpeed * (0.82 + this.random() * 0.22),
      x: position.x,
      z: position.z,
      heading: position.heading,
      laneOffset,
      ...dimensions,
      color: kind === 'taxi' ? '#f2c230' : kind === 'bus' ? '#d7d9d4' : kind === 'service' ? '#e7e0d2' : COLORS[Math.floor(this.random() * COLORS.length)],
      zone: cityZoneForDistance(Math.hypot(position.x - focus.x, position.z - focus.z)),
      active: true,
      waiting: false,
      signalState: 'green',
      lastUpdate: 0,
    };
  }
}

function laneOffsetForEdge(edge: CityRoadEdge): number {
  return Math.min(1.85, cityRoadWidth(edge.highway) * 0.2);
}

function distanceSquared(a: CityPoint, b: CityPoint): number {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}

function moveTowards(value: number, target: number, amount: number): number {
  if (value < target) return Math.min(target, value + amount);
  if (value > target) return Math.max(target, value - amount);
  return target;
}
