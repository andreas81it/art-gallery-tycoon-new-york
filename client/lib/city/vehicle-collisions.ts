import type { CityDistrictData, CityPoint } from '../../../shared/city';
import type { VehicleCatalogItem, VehicleCollisionKind } from '../../../shared/vehicle';
import type { CityRoadEdge, RoadNetworkManager } from './road-network';
import { cityRoadWidth, isDriveableEdge } from './road-rules';
import type { VehicleMotionState } from './vehicle-controller';

interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface BuildingCollider extends Bounds {
  points: CityPoint[];
}

interface RoadCollider extends Bounds {
  edge: CityRoadEdge;
  a: CityPoint;
  b: CityPoint;
  width: number;
}

interface RoadLocation {
  road: RoadCollider;
  point: CityPoint;
  ratio: number;
  distance: number;
  signedOffset: number;
}

export interface VehicleSpawn {
  x: number;
  z: number;
  heading: number;
}

export interface ParkingStatus {
  allowed: boolean;
  label: string;
}

export interface ResolvedVehicleMovement {
  state: VehicleMotionState;
  collision: VehicleCollisionKind;
}

class SpatialGrid<T extends Bounds> {
  private readonly cells = new Map<string, Set<T>>();
  readonly items: T[] = [];

  constructor(private readonly cellSize = 36) {}

  insert(item: T): void {
    this.items.push(item);
    const minX = Math.floor(item.minX / this.cellSize);
    const maxX = Math.floor(item.maxX / this.cellSize);
    const minZ = Math.floor(item.minZ / this.cellSize);
    const maxZ = Math.floor(item.maxZ / this.cellSize);
    for (let x = minX; x <= maxX; x += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        const key = `${x}:${z}`;
        const cell = this.cells.get(key) ?? new Set<T>();
        cell.add(item);
        this.cells.set(key, cell);
      }
    }
  }

  query(point: CityPoint, radius = 0): Set<T> {
    const result = new Set<T>();
    const minX = Math.floor((point.x - radius) / this.cellSize);
    const maxX = Math.floor((point.x + radius) / this.cellSize);
    const minZ = Math.floor((point.z - radius) / this.cellSize);
    const maxZ = Math.floor((point.z + radius) / this.cellSize);
    for (let x = minX; x <= maxX; x += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        const cell = this.cells.get(`${x}:${z}`);
        if (!cell) continue;
        for (const item of cell) result.add(item);
      }
    }
    return result;
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function boundsForPoints(points: CityPoint[], margin = 0): Bounds {
  return {
    minX: Math.min(...points.map((point) => point.x)) - margin,
    maxX: Math.max(...points.map((point) => point.x)) + margin,
    minZ: Math.min(...points.map((point) => point.z)) - margin,
    maxZ: Math.max(...points.map((point) => point.z)) + margin,
  };
}

function projection(point: CityPoint, a: CityPoint, b: CityPoint): { ratio: number; point: CityPoint; distance: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSquared = dx * dx + dz * dz;
  const ratio = lengthSquared === 0 ? 0 : clamp(((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared, 0, 1);
  const projected = { x: a.x + dx * ratio, z: a.z + dz * ratio };
  return { ratio, point: projected, distance: Math.hypot(point.x - projected.x, point.z - projected.z) };
}

function pointInPolygon(point: CityPoint, polygon: CityPoint[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index];
    const b = polygon[previous];
    if ((a.z > point.z) !== (b.z > point.z) && point.x < (b.x - a.x) * (point.z - a.z) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

function cross(a: CityPoint, b: CityPoint, c: CityPoint): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function segmentsIntersect(a: CityPoint, b: CityPoint, c: CityPoint, d: CityPoint): boolean {
  const first = cross(a, b, c);
  const second = cross(a, b, d);
  const third = cross(c, d, a);
  const fourth = cross(c, d, b);
  return ((first > 0 && second < 0) || (first < 0 && second > 0))
    && ((third > 0 && fourth < 0) || (third < 0 && fourth > 0));
}

function vehicleCorners(state: VehicleMotionState, specs: VehicleCatalogItem): CityPoint[] {
  const forward = { x: Math.sin(state.heading), z: Math.cos(state.heading) };
  const right = { x: Math.cos(state.heading), z: -Math.sin(state.heading) };
  const halfLength = specs.length * 0.47;
  const halfWidth = specs.width * 0.47;
  return [
    { x: state.x + forward.x * halfLength + right.x * halfWidth, z: state.z + forward.z * halfLength + right.z * halfWidth },
    { x: state.x + forward.x * halfLength - right.x * halfWidth, z: state.z + forward.z * halfLength - right.z * halfWidth },
    { x: state.x - forward.x * halfLength - right.x * halfWidth, z: state.z - forward.z * halfLength - right.z * halfWidth },
    { x: state.x - forward.x * halfLength + right.x * halfWidth, z: state.z - forward.z * halfLength + right.z * halfWidth },
  ];
}

export class VehicleCollisionManager {
  private readonly buildings = new SpatialGrid<BuildingCollider>();
  private readonly roads = new SpatialGrid<RoadCollider>();
  private readonly bounds: Bounds;

  constructor(data: CityDistrictData, network: RoadNetworkManager) {
    const nodes = new Map<number, CityPoint>(data.nodes.map(([id, x, z]) => [id, { x, z }]));
    for (const building of data.buildings) {
      const points = building.nodes.map((id) => nodes.get(id)).filter((point): point is CityPoint => Boolean(point));
      if (points.length < 3 || building.height < 2.8) continue;
      if (points[0].x !== points[points.length - 1].x || points[0].z !== points[points.length - 1].z) points.push(points[0]);
      this.buildings.insert({ points, ...boundsForPoints(points, 1) });
    }
    for (const edge of network.edges) {
      if (!isDriveableEdge(edge) || edge.bridge || edge.layer !== 0) continue;
      const a = network.getNode(edge.from);
      const b = network.getNode(edge.to);
      if (!a || !b) continue;
      const width = cityRoadWidth(edge.highway);
      this.roads.insert({ edge, a, b, width, ...boundsForPoints([a, b], width / 2 + 2) });
    }
    const points = [...network.nodes.values()];
    this.bounds = points.length > 0 ? boundsForPoints(points, 80) : { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
  }

  private locateRoad(point: CityPoint): RoadLocation | null {
    let best: RoadLocation | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const road of this.roads.query(point, 2)) {
      const projected = projection(point, road.a, road.b);
      if (projected.distance > road.width / 2 + 0.45) continue;
      const dx = road.b.x - road.a.x;
      const dz = road.b.z - road.a.z;
      const length = Math.hypot(dx, dz) || 1;
      const right = { x: dz / length, z: -dx / length };
      const signedOffset = (point.x - projected.point.x) * right.x + (point.z - projected.point.z) * right.z;
      const score = projected.distance / (road.width / 2);
      if (score >= bestScore) continue;
      bestScore = score;
      best = { road, point: projected.point, ratio: projected.ratio, distance: projected.distance, signedOffset };
    }
    return best;
  }

  private hitsBuilding(state: VehicleMotionState, specs: VehicleCatalogItem): boolean {
    const corners = vehicleCorners(state, specs);
    for (const building of this.buildings.query(state, specs.length)) {
      if (pointInPolygon(state, building.points) || corners.some((corner) => pointInPolygon(corner, building.points))) return true;
      for (let index = 0; index < corners.length; index += 1) {
        const a = corners[index];
        const b = corners[(index + 1) % corners.length];
        for (let edge = 0; edge < building.points.length - 1; edge += 1) {
          if (segmentsIntersect(a, b, building.points[edge], building.points[edge + 1])) return true;
        }
      }
    }
    return false;
  }

  validatePosition(state: VehicleMotionState, specs: VehicleCatalogItem): VehicleCollisionKind {
    if (state.x < this.bounds.minX || state.x > this.bounds.maxX || state.z < this.bounds.minZ || state.z > this.bounds.maxZ) return 'bounds';
    if (this.hitsBuilding(state, specs)) return 'building';
    const points = [{ x: state.x, z: state.z }, ...vehicleCorners(state, specs)];
    return points.every((point) => this.locateRoad(point) !== null) ? null : 'road';
  }

  resolveMovement(previous: VehicleMotionState, proposed: VehicleMotionState, specs: VehicleCatalogItem): ResolvedVehicleMovement {
    const issue = this.validatePosition(proposed, specs);
    if (!issue) return { state: proposed, collision: null };
    const candidates = [
      { ...proposed, x: proposed.x, z: previous.z, speed: proposed.speed * 0.45 },
      { ...proposed, x: previous.x, z: proposed.z, speed: proposed.speed * 0.45 },
    ];
    let best: VehicleMotionState | null = null;
    let bestDistance = -1;
    for (const candidate of candidates) {
      if (this.validatePosition(candidate, specs)) continue;
      const distance = (candidate.x - previous.x) ** 2 + (candidate.z - previous.z) ** 2;
      if (distance <= bestDistance) continue;
      best = candidate;
      bestDistance = distance;
    }
    if (best) return { state: best, collision: issue };
    return {
      state: { ...previous, steering: proposed.steering, speed: 0, wheelSpin: previous.wheelSpin },
      collision: issue,
    };
  }

  parkingStatus(state: VehicleMotionState): ParkingStatus {
    if (Math.abs(state.speed) > 0.45) return { allowed: false, label: 'Ferma il veicolo per parcheggiare' };
    const location = this.locateRoad(state);
    if (!location) return { allowed: false, label: 'Posizione fuori dalla carreggiata' };
    const { edge, width } = location.road;
    if (edge.service === 'parking_aisle') return { allowed: true, label: 'Parcheggio in corsia dedicata' };
    if (edge.highway === 'service') return { allowed: true, label: 'Sosta consentita nell’area di servizio' };
    const curbside = Math.abs(location.signedOffset) >= width * 0.27;
    const allowedRoad = !['motorway', 'motorway_link', 'trunk', 'trunk_link'].includes(edge.highway);
    if (curbside && allowedRoad) return { allowed: true, label: 'Sosta consentita sul margine della carreggiata' };
    return { allowed: false, label: 'Sposta il veicolo sul margine o in un’area di parcheggio' };
  }

  findSpawn(preferred: CityPoint, specs: VehicleCatalogItem): VehicleSpawn | null {
    const sorted = [...this.roads.items].sort((first, second) => {
      const firstProjection = projection(preferred, first.a, first.b);
      const secondProjection = projection(preferred, second.a, second.b);
      return firstProjection.distance - secondProjection.distance;
    });
    let fallback: VehicleSpawn | null = null;
    for (const road of sorted.slice(0, 120)) {
      const projected = projection(preferred, road.a, road.b);
      const dx = road.b.x - road.a.x;
      const dz = road.b.z - road.a.z;
      const length = Math.hypot(dx, dz) || 1;
      const heading = Math.atan2(dx, dz);
      const right = { x: dz / length, z: -dx / length };
      const offset = Math.min(road.width * 0.34, Math.max(0, road.width / 2 - specs.width / 2 - 0.45));
      const ratios = [...new Set([clamp(projected.ratio, 0.08, 0.92), 0.5, 0.2, 0.8])];
      for (const ratio of ratios) {
        const center = { x: road.a.x + dx * ratio, z: road.a.z + dz * ratio };
        const spawn = { x: center.x + right.x * offset, z: center.z + right.z * offset, heading };
        const state = { ...spawn, speed: 0, steering: 0, wheelSpin: 0, parked: true };
        if (this.validatePosition(state, specs)) continue;
        const result = { x: spawn.x, z: spawn.z, heading: spawn.heading };
        if (this.parkingStatus(state).allowed) return result;
        fallback ??= result;
      }
    }
    return fallback;
  }
}
