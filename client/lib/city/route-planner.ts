import type { CityPoint } from '../../../shared/city';
import type { CityRoadEdge, CityRoadNode, RoadNetworkManager } from './road-network';

export type RouteMode = 'driving' | 'walking';

export interface RouteOptions {
  mode?: RouteMode;
  allowRestricted?: boolean;
}

export interface CityRoute {
  nodes: number[];
  edges: CityRoadEdge[];
  distance: number;
  durationSeconds: number;
  startNode: CityRoadNode;
  endNode: CityRoadNode;
}

interface HeapEntry {
  id: number;
  priority: number;
}

class MinHeap {
  private items: HeapEntry[] = [];

  get size(): number {
    return this.items.length;
  }

  push(entry: HeapEntry): void {
    this.items.push(entry);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.items[parent].priority <= entry.priority) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = entry;
  }

  pop(): HeapEntry | undefined {
    if (this.items.length === 0) return undefined;
    const first = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length === 0) return first;
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      const right = left + 1;
      if (left >= this.items.length) break;
      const child = right < this.items.length && this.items[right].priority < this.items[left].priority ? right : left;
      if (this.items[child].priority >= last.priority) break;
      this.items[index] = this.items[child];
      index = child;
    }
    this.items[index] = last;
    return first;
  }
}

const DRIVING_EXCLUDED = new Set(['footway', 'cycleway', 'path', 'steps', 'pedestrian', 'elevator', 'construction', 'proposed']);
const WALKING_EXCLUDED = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'elevator', 'construction', 'proposed']);
const RESTRICTED_ACCESS = new Set(['private', 'no', 'restricted', 'permit', 'customers']);

function defaultSpeed(highway: string, mode: RouteMode): number {
  if (mode === 'walking') return 1.35;
  if (highway.startsWith('motorway')) return 22;
  if (highway.startsWith('trunk')) return 16;
  if (highway === 'primary' || highway === 'primary_link') return 12;
  if (highway === 'secondary' || highway === 'secondary_link') return 10;
  if (highway === 'tertiary' || highway === 'tertiary_link') return 8;
  if (highway === 'service') return 4;
  return 7;
}

function classPenalty(edge: CityRoadEdge, mode: RouteMode): number {
  if (mode === 'walking') return 1;
  if (edge.highway === 'service') return edge.service === 'parking_aisle' ? 2.8 : 1.8;
  if (edge.highway === 'living_street') return 1.25;
  if (edge.highway === 'residential' || edge.highway === 'unclassified') return 1.08;
  return 1;
}

export class RoutePlanner {
  constructor(private readonly network: RoadNetworkManager) {}

  private allowed(edge: CityRoadEdge, options: Required<RouteOptions>): boolean {
    const excluded = options.mode === 'driving' ? DRIVING_EXCLUDED : WALKING_EXCLUDED;
    if (excluded.has(edge.highway)) return false;
    if (!options.allowRestricted && RESTRICTED_ACCESS.has(edge.access)) return false;
    return true;
  }

  private cost(edge: CityRoadEdge, options: Required<RouteOptions>): { weight: number; duration: number } {
    const accessPenalty = edge.access === 'destination' ? 1.35 : 1;
    const weight = edge.length * classPenalty(edge, options.mode) * accessPenalty;
    const speed = edge.maxspeed && edge.maxspeed > 0 && options.mode === 'driving'
      ? Math.max(2, edge.maxspeed / 3.6)
      : defaultSpeed(edge.highway, options.mode);
    return { weight, duration: edge.length / speed };
  }

  findRoute(startId: number, endId: number, options: RouteOptions = {}): CityRoute | null {
    const startNode = this.network.getNode(startId);
    const endNode = this.network.getNode(endId);
    if (!startNode || !endNode) return null;
    if (startId === endId) return { nodes: [startId], edges: [], distance: 0, durationSeconds: 0, startNode, endNode };
    const resolved: Required<RouteOptions> = { mode: options.mode ?? 'driving', allowRestricted: options.allowRestricted ?? false };
    const heap = new MinHeap();
    const best = new Map<number, number>();
    const previous = new Map<number, { node: number; edge: CityRoadEdge }>();
    best.set(startId, 0);
    heap.push({ id: startId, priority: 0 });

    while (heap.size > 0) {
      const current = heap.pop()!;
      const currentCost = best.get(current.id);
      if (currentCost === undefined || current.priority > currentCost + this.heuristic(current.id, endNode)) continue;
      if (current.id === endId) break;
      for (const edge of this.network.getEdges(current.id)) {
        if (!this.allowed(edge, resolved)) continue;
        const cost = this.cost(edge, resolved);
        const candidate = currentCost + cost.weight;
        if (candidate >= (best.get(edge.to) ?? Number.POSITIVE_INFINITY)) continue;
        best.set(edge.to, candidate);
        previous.set(edge.to, { node: current.id, edge });
        heap.push({ id: edge.to, priority: candidate + this.heuristic(edge.to, endNode) });
      }
    }

    if (!previous.has(endId)) return null;
    const nodes = [endId];
    const edges: CityRoadEdge[] = [];
    let cursor = endId;
    while (cursor !== startId) {
      const step = previous.get(cursor);
      if (!step) return null;
      edges.push(step.edge);
      nodes.push(step.node);
      cursor = step.node;
    }
    nodes.reverse();
    edges.reverse();
    const distance = edges.reduce((total, edge) => total + edge.length, 0);
    const durationSeconds = edges.reduce((total, edge) => total + this.cost(edge, resolved).duration, 0);
    return { nodes, edges, distance, durationSeconds, startNode, endNode };
  }

  nearestAccessNode(point: CityPoint, options: RouteOptions = {}): CityRoadNode | null {
    const resolved: Required<RouteOptions> = { mode: options.mode ?? 'driving', allowRestricted: options.allowRestricted ?? false };
    return this.network.nearestNode(point, (node) => this.network.getIncident(node.id).some((edge) => this.allowed(edge, resolved)));
  }

  findRouteBetweenPoints(start: CityPoint, end: CityPoint, options: RouteOptions = {}): CityRoute | null {
    const resolved: Required<RouteOptions> = { mode: options.mode ?? 'driving', allowRestricted: options.allowRestricted ?? false };
    const starts = this.network.nearestNodes(start, 8, (node) => this.network.getEdges(node.id).some((edge) => this.allowed(edge, resolved)));
    const ends = this.network.nearestNodes(end, 8, (node) => this.network.getIncident(node.id).some((edge) => edge.to === node.id && this.allowed(edge, resolved)));
    const directDistance = Math.hypot(start.x - end.x, start.z - end.z);
    let best: CityRoute | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const startNode of starts) {
      for (const endNode of ends) {
        const route = this.findRoute(startNode.id, endNode.id, options);
        if (!route || (route.distance === 0 && directDistance > 20)) continue;
        const access = Math.hypot(startNode.x - start.x, startNode.z - start.z) + Math.hypot(endNode.x - end.x, endNode.z - end.z);
        const score = route.distance + access * 0.35;
        if (score < bestScore) {
          best = route;
          bestScore = score;
        }
      }
    }
    return best;
  }

  private heuristic(id: number, end: CityRoadNode): number {
    const node = this.network.getNode(id);
    return node ? Math.hypot(node.x - end.x, node.z - end.z) : 0;
  }
}
