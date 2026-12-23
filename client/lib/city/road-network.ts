import type { CityDistrictData, CityPoint } from '../../../shared/city';

export interface CityRoadEdge {
  from: number;
  to: number;
  roadId: number;
  name: string;
  highway: string;
  length: number;
  oneway: -1 | 0 | 1;
  access: string;
  lanes: number;
  maxspeed: number | null;
  service: string;
  bridge: string;
  tunnel: string;
  layer: number;
}

export interface CityRoadNode {
  id: number;
  x: number;
  z: number;
  lon: number;
  lat: number;
}

export class RoadNetworkManager {
  readonly nodes = new Map<number, CityRoadNode>();
  readonly adjacency = new Map<number, CityRoadEdge[]>();
  readonly edges: CityRoadEdge[] = [];

  constructor(data: CityDistrictData) {
    for (const [id, x, z, lon, lat] of data.nodes) {
      this.nodes.set(id, { id, x, z, lon, lat });
      this.adjacency.set(id, []);
    }
    for (const road of data.roads) {
      for (let index = 0; index < road.nodes.length - 1; index += 1) {
        const from = road.nodes[index];
        const to = road.nodes[index + 1];
        const start = this.nodes.get(from);
        const end = this.nodes.get(to);
        if (!start || !end || from === to) continue;
        const length = Math.hypot(end.x - start.x, end.z - start.z);
        if (length < 0.01) continue;
        const edge = {
          from,
          to,
          roadId: road.id,
          name: road.name,
          highway: road.highway,
          length,
          oneway: road.oneway,
          access: road.access,
          lanes: road.lanes,
          maxspeed: road.maxspeed,
          service: road.service,
          bridge: road.bridge,
          tunnel: road.tunnel,
          layer: road.layer,
        } satisfies CityRoadEdge;
        if (road.oneway === -1) {
          this.addEdge({ ...edge, from: to, to: from });
        } else {
          this.addEdge(edge);
          if (road.oneway === 0) this.addEdge({ ...edge, from: to, to: from });
        }
      }
    }
  }

  private addEdge(edge: CityRoadEdge): void {
    this.edges.push(edge);
    const edges = this.adjacency.get(edge.from);
    if (edges) edges.push(edge);
  }

  getNode(id: number): CityRoadNode | undefined {
    return this.nodes.get(id);
  }

  getEdges(id: number): CityRoadEdge[] {
    return this.adjacency.get(id) ?? [];
  }

  degree(id: number): number {
    return this.getEdges(id).length;
  }

  nearestNode(point: CityPoint, predicate?: (node: CityRoadNode) => boolean): CityRoadNode | null {
    let nearest: CityRoadNode | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const node of this.nodes.values()) {
      if (predicate && !predicate(node)) continue;
      const distance = (node.x - point.x) ** 2 + (node.z - point.z) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = node;
      }
    }
    return nearest;
  }
}
