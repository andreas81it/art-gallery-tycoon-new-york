import type { CityPoint } from '../../../shared/city';
import {
  cityPedestrianSignal,
  cityZoneForDistance,
  type CityDynamicObstacle,
  type CityPedestrianSignal,
  type CitySimulationZone,
} from '../../../shared/city-life';
import { createRandom } from '../../../shared/rng';
import type { CityRoadEdge, RoadNetworkManager } from './road-network';
import { cityRoadWidth, isDriveableEdge } from './road-rules';

export type PedestrianMode = 'walk' | 'wait' | 'cross';

export interface PedestrianState {
  id: string;
  groupId: string;
  edge: CityRoadEdge;
  fromNode: number;
  toNode: number;
  progress: number;
  side: -1 | 1;
  speed: number;
  x: number;
  z: number;
  heading: number;
  mode: PedestrianMode;
  pauseRemaining: number;
  crossingProgress: number;
  crossingDuration: number;
  crossingFrom: CityPoint;
  crossingTo: CityPoint;
  crossingNode: number | null;
  zone: CitySimulationZone;
  active: boolean;
  color: string;
  phase: number;
  lastUpdate: number;
}

export interface PedestrianUpdateOptions {
  delta: number;
  elapsedSeconds: number;
  focus: CityPoint;
  density: number;
  vehicles: CityDynamicObstacle[];
}

const PEDESTRIAN_COLORS = ['#33465f', '#6f3f4b', '#3f6258', '#7a6242', '#5c496e', '#366b78', '#8a4f32', '#4c5560'];

export function isPedestrianEdge(edge: CityRoadEdge): boolean {
  return isDriveableEdge(edge)
    && !['motorway', 'motorway_link', 'trunk', 'trunk_link'].includes(edge.highway)
    && !edge.bridge
    && edge.layer === 0
    && edge.length >= 6;
}

export function pedestrianPathGeometry(network: RoadNetworkManager, pedestrian: Pick<PedestrianState, 'fromNode' | 'toNode'>) {
  const a = network.getNode(pedestrian.fromNode);
  const b = network.getNode(pedestrian.toNode);
  if (!a || !b) return null;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.01) return null;
  const heading = Math.atan2(dx, dz);
  return { a, b, dx: dx / length, dz: dz / length, length, heading, rightX: Math.cos(heading), rightZ: -Math.sin(heading) };
}

export function pedestrianPosition(network: RoadNetworkManager, pedestrian: Pick<PedestrianState, 'fromNode' | 'toNode' | 'progress' | 'side' | 'edge'>) {
  const geometry = pedestrianPathGeometry(network, pedestrian);
  if (!geometry) return null;
  const edgeWidth = cityRoadWidth(pedestrian.edge.highway);
  const offset = pedestrian.side * (edgeWidth / 2 + 1.05);
  const distance = Math.max(0, Math.min(geometry.length, pedestrian.progress));
  return {
    x: geometry.a.x + geometry.dx * distance + geometry.rightX * offset,
    z: geometry.a.z + geometry.dz * distance + geometry.rightZ * offset,
    heading: geometry.heading,
    offset,
  };
}

export function pedestrianSignalAt(network: RoadNetworkManager, nodeId: number, elapsedSeconds: number): CityPedestrianSignal {
  const signalized = network.getIncident(nodeId).filter(isPedestrianEdge).length >= 3;
  return signalized ? cityPedestrianSignal(nodeId, elapsedSeconds) : 'walk';
}

export function canStartCrossing(
  signal: CityPedestrianSignal,
  vehicles: readonly CityDynamicObstacle[],
  crossingCenter: CityPoint,
): boolean {
  if (signal !== 'walk') return false;
  return !vehicles.some((vehicle) => {
    const distance = Math.hypot(vehicle.x - crossingCenter.x, vehicle.z - crossingCenter.z);
    if (distance > 13) return false;
    const dx = crossingCenter.x - vehicle.x;
    const dz = crossingCenter.z - vehicle.z;
    const forward = dx * Math.sin(vehicle.heading) + dz * Math.cos(vehicle.heading);
    return forward > -2 && distance < 13;
  });
}

export function choosePedestrianNextPath(
  network: RoadNetworkManager,
  current: PedestrianState,
  candidates: ReadonlySet<CityRoadEdge>,
  random: () => number,
): { edge: CityRoadEdge; fromNode: number; toNode: number } | null {
  const node = current.toNode;
  const options = network.getIncident(node).filter((edge) => candidates.has(edge));
  const oriented = options.map((edge) => ({
    edge,
    fromNode: node,
    toNode: edge.from === node ? edge.to : edge.from,
  })).filter((item) => item.toNode !== current.fromNode || options.length === 1);
  const pool = oriented.length > 0 ? oriented : options.map((edge) => ({
    edge,
    fromNode: node,
    toNode: edge.from === node ? edge.to : edge.from,
  }));
  if (pool.length === 0) return null;
  const currentGeometry = pedestrianPathGeometry(network, current);
  const weighted = pool.map((item) => {
    const geometry = pedestrianPathGeometry(network, item);
    const dot = currentGeometry && geometry ? currentGeometry.dx * geometry.dx + currentGeometry.dz * geometry.dz : 0;
    return { item, weight: dot > 0.7 ? 2.2 : dot < -0.3 ? 0.25 : 1 };
  });
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let roll = random() * total;
  for (const entry of weighted) {
    roll -= entry.weight;
    if (roll <= 0) return entry.item;
  }
  return weighted[weighted.length - 1]?.item ?? null;
}

export class PedestrianSimulation {
  readonly pedestrians: PedestrianState[] = [];
  readonly candidates: CityRoadEdge[];
  private readonly candidateSet: Set<CityRoadEdge>;
  private readonly random: () => number;
  private nextId = 1;

  constructor(readonly network: RoadNetworkManager, seed: string, readonly cap: number) {
    this.candidates = network.edges.filter(isPedestrianEdge);
    this.candidateSet = new Set(this.candidates);
    this.random = createRandom(`pedestrians:${seed}`);
  }

  reset(focus: CityPoint, density: number): void {
    this.pedestrians.length = 0;
    this.nextId = 1;
    const target = this.countForDensity(density);
    for (let index = 0; index < target; index += 1) this.spawn(focus, index);
  }

  countForDensity(density: number): number {
    return Math.min(this.cap, Math.max(2, Math.round(this.cap * (0.32 + Math.max(0, Math.min(1, density)) * 0.68))));
  }

  update(options: PedestrianUpdateOptions): void {
    const delta = Math.max(0, Math.min(0.5, options.delta));
    const nextTarget = this.countForDensity(options.density);
    const activeBefore = this.pedestrians.filter((pedestrian) => pedestrian.active);
    const difference = nextTarget - activeBefore.length;
    if (difference > 0) {
      const inactive = this.pedestrians.filter((pedestrian) => !pedestrian.active);
      for (let index = 0; index < difference; index += 1) {
        const reusable = inactive[index];
        if (reusable) this.respawn(reusable, options.focus);
        else if (this.pedestrians.length < this.cap) this.spawn(options.focus, this.nextId);
      }
    } else if (difference < 0) {
      const removable = [...activeBefore].sort((a, b) => distanceSquared(b, options.focus) - distanceSquared(a, options.focus));
      for (const pedestrian of removable.slice(0, -difference)) pedestrian.active = false;
    }
    for (const pedestrian of this.pedestrians) {
      if (!pedestrian.active) continue;
      const distance = Math.hypot(pedestrian.x - options.focus.x, pedestrian.z - options.focus.z);
      pedestrian.zone = cityZoneForDistance(distance);
      if (pedestrian.zone === 'far') {
        const recycleChance = distance > 520 ? 0.42 : 0.16;
        if (this.random() < delta * recycleChance) this.respawn(pedestrian, options.focus);
        continue;
      }
      if (pedestrian.zone === 'middle' && options.elapsedSeconds - pedestrian.lastUpdate < 0.45) continue;
      const step = pedestrian.zone === 'middle'
        ? Math.min(0.8, Math.max(delta, options.elapsedSeconds - pedestrian.lastUpdate))
        : delta;
      pedestrian.lastUpdate = options.elapsedSeconds;
      this.stepPedestrian(pedestrian, step, options.elapsedSeconds, options.vehicles, options.focus);
    }
  }

  getObstacles(): CityDynamicObstacle[] {
    return this.pedestrians.filter((pedestrian) => pedestrian.active && pedestrian.zone !== 'far').map((pedestrian) => ({
      id: pedestrian.id,
      kind: 'pedestrian',
      x: pedestrian.x,
      z: pedestrian.z,
      heading: pedestrian.heading,
      length: 0.55,
      width: 0.55,
    }));
  }

  private stepPedestrian(pedestrian: PedestrianState, delta: number, elapsedSeconds: number, vehicles: CityDynamicObstacle[], focus: CityPoint): void {
    if (delta <= 0) return;
    if (pedestrian.mode === 'cross') {
      pedestrian.crossingProgress = Math.min(pedestrian.crossingDuration, pedestrian.crossingProgress + delta * pedestrian.speed);
      const ratio = pedestrian.crossingDuration > 0 ? pedestrian.crossingProgress / pedestrian.crossingDuration : 1;
      pedestrian.x = lerp(pedestrian.crossingFrom.x, pedestrian.crossingTo.x, ratio);
      pedestrian.z = lerp(pedestrian.crossingFrom.z, pedestrian.crossingTo.z, ratio);
      pedestrian.heading = Math.atan2(pedestrian.crossingTo.x - pedestrian.crossingFrom.x, pedestrian.crossingTo.z - pedestrian.crossingFrom.z);
      if (ratio >= 1) {
        pedestrian.mode = 'walk';
        pedestrian.side = pedestrian.side === 1 ? -1 : 1;
        pedestrian.crossingNode = null;
        this.chooseNextPath(pedestrian, focus);
      }
      return;
    }
    if (pedestrian.pauseRemaining > 0) {
      pedestrian.pauseRemaining = Math.max(0, pedestrian.pauseRemaining - delta);
      pedestrian.mode = 'wait';
      return;
    }
    const geometry = pedestrianPathGeometry(this.network, pedestrian);
    if (!geometry) {
      this.respawn(pedestrian, focus);
      return;
    }
    const remaining = geometry.length - pedestrian.progress;
    const atIntersection = remaining < 2.2 && this.network.getIncident(pedestrian.toNode).filter(isPedestrianEdge).length >= 3;
    if (atIntersection && pedestrian.mode === 'walk' && this.random() < delta * 0.42) {
      const position = pedestrianPosition(this.network, pedestrian);
      if (position) {
        const node = this.network.getNode(pedestrian.toNode);
        if (node) {
          const center = { x: node.x, z: node.z };
          const signal = pedestrianSignalAt(this.network, pedestrian.toNode, elapsedSeconds);
          if (canStartCrossing(signal, vehicles, center)) {
            pedestrian.mode = 'cross';
            pedestrian.crossingNode = pedestrian.toNode;
            pedestrian.crossingProgress = 0;
            pedestrian.crossingFrom = { x: pedestrian.x, z: pedestrian.z };
            pedestrian.crossingTo = {
              x: node.x - (pedestrian.x - node.x),
              z: node.z - (pedestrian.z - node.z),
            };
            pedestrian.crossingDuration = Math.max(1.2, Math.hypot(pedestrian.crossingTo.x - pedestrian.crossingFrom.x, pedestrian.crossingTo.z - pedestrian.crossingFrom.z) / pedestrian.speed);
            return;
          }
          pedestrian.mode = 'wait';
          pedestrian.pauseRemaining = 0.35;
          return;
        }
      }
    }
    pedestrian.mode = 'walk';
    pedestrian.progress += pedestrian.speed * delta;
    if (pedestrian.progress >= geometry.length) {
      const overflow = Math.max(0, pedestrian.progress - geometry.length);
      if (!this.chooseNextPath(pedestrian, focus)) {
        this.respawn(pedestrian, focus);
        return;
      }
      pedestrian.progress = Math.min(overflow, 1.5);
      if (this.random() < 0.16) pedestrian.pauseRemaining = 0.8 + this.random() * 2.4;
    }
    const position = pedestrianPosition(this.network, pedestrian);
    if (!position) {
      this.respawn(pedestrian, focus);
      return;
    }
    pedestrian.x = position.x;
    pedestrian.z = position.z;
    pedestrian.heading = position.heading;
    pedestrian.zone = cityZoneForDistance(Math.hypot(pedestrian.x - focus.x, pedestrian.z - focus.z));
  }

  private chooseNextPath(pedestrian: PedestrianState, focus: CityPoint): boolean {
    const next = choosePedestrianNextPath(this.network, pedestrian, this.candidateSet, this.random);
    if (!next) return false;
    pedestrian.edge = next.edge;
    pedestrian.fromNode = next.fromNode;
    pedestrian.toNode = next.toNode;
    pedestrian.progress = 0;
    const position = pedestrianPosition(this.network, pedestrian);
    if (position) {
      pedestrian.x = position.x;
      pedestrian.z = position.z;
      pedestrian.heading = position.heading;
    } else {
      this.respawn(pedestrian, focus);
      return false;
    }
    return true;
  }

  private spawn(focus: CityPoint, index: number): void {
    const pedestrian = this.createPedestrian(focus, index);
    if (pedestrian) this.pedestrians.push(pedestrian);
  }

  private respawn(pedestrian: PedestrianState, focus: CityPoint): void {
    const replacement = this.createPedestrian(focus, this.nextId, pedestrian.groupId, pedestrian.id);
    if (replacement) Object.assign(pedestrian, replacement, { id: pedestrian.id, active: true });
  }

  private createPedestrian(focus: CityPoint, index: number, groupId?: string, excludeId?: string): PedestrianState | null {
    if (this.candidates.length === 0) return null;
    const nearby = this.candidates.map((edge) => {
      const a = this.network.getNode(edge.from);
      const b = this.network.getNode(edge.to);
      if (!a || !b) return { edge, distance: Number.POSITIVE_INFINITY };
      return { edge, distance: distanceSquared({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, focus) };
    }).filter((item) => item.distance < 330 ** 2).sort((a, b) => a.distance - b.distance).slice(0, 90);
    const close = nearby.filter((item) => item.distance < 110 ** 2).slice(0, 30);
    const pool = close.length > 0 && index % 3 !== 0 ? close : nearby.length > 0 ? nearby.slice(0, 90) : this.candidates.map((edge) => ({ edge, distance: 0 }));
    const id = `pedestrian-${this.nextId++}`;
    const group = groupId ?? `group-${Math.floor(index / 3)}`;
    const leader = this.pedestrians.find((item) => item.groupId === group && item.id !== excludeId && item.active && item.zone !== 'far' && distanceSquared(item, focus) < 330 ** 2);
    const edge = leader?.edge ?? pool[Math.floor(this.random() * pool.length)]?.edge;
    if (!edge) return null;
    const reverse = this.random() > 0.5;
    const fromNode = leader?.fromNode ?? (reverse ? edge.to : edge.from);
    const toNode = leader?.toNode ?? (reverse ? edge.from : edge.to);
    const length = Math.hypot((this.network.getNode(toNode)?.x ?? 0) - (this.network.getNode(fromNode)?.x ?? 0), (this.network.getNode(toNode)?.z ?? 0) - (this.network.getNode(fromNode)?.z ?? 0));
    const side: -1 | 1 = leader?.side ?? (this.random() > 0.5 ? 1 : -1);
    const base: PedestrianState = {
      id,
      groupId: group,
      edge,
      fromNode,
      toNode,
      progress: leader ? Math.max(0, Math.min(length, leader.progress + (this.random() - 0.5) * 2.4)) : length * (0.12 + this.random() * 0.76),
      side,
      speed: leader ? Math.max(0.75, leader.speed + (this.random() - 0.5) * 0.12) : 1.05 + this.random() * 0.5,
      x: 0,
      z: 0,
      heading: 0,
      mode: 'walk',
      pauseRemaining: leader ? leader.pauseRemaining : this.random() < 0.14 ? 1 + this.random() * 2 : 0,
      crossingProgress: 0,
      crossingDuration: 1,
      crossingFrom: { x: 0, z: 0 },
      crossingTo: { x: 0, z: 0 },
      crossingNode: null,
      zone: 'near',
      active: true,
      color: PEDESTRIAN_COLORS[Math.floor(this.random() * PEDESTRIAN_COLORS.length)],
      phase: leader ? leader.phase + (this.random() - 0.5) * 0.3 : this.random() * Math.PI * 2,
      lastUpdate: 0,
    };
    const position = pedestrianPosition(this.network, base);
    if (!position) return null;
    base.x = position.x;
    base.z = position.z;
    base.heading = position.heading;
    base.zone = cityZoneForDistance(Math.hypot(base.x - focus.x, base.z - focus.z));
    return base;
  }
}

function lerp(a: number, b: number, ratio: number): number {
  return a + (b - a) * ratio;
}

function distanceSquared(a: CityPoint, b: CityPoint): number {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}
