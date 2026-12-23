import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { projectCityPoint, type CityDistrictData, type CityRoad } from '../shared/city';
import { RoadNetworkManager } from '../client/lib/city/road-network';
import { RoutePlanner } from '../client/lib/city/route-planner';
import { buildNavigation, interpolationForDistance, navigationFromPoints, navigationProgress } from '../client/lib/city/navigation';
import { parseTransportRoute } from '../server/transport';

function road(id: number, nodes: number[], overrides: Partial<CityRoad> = {}): CityRoad {
  return {
    id,
    name: `Road ${id}`,
    highway: 'residential',
    nodes,
    oneway: 0,
    access: '',
    lanes: 1,
    maxspeed: null,
    service: '',
    bridge: '',
    tunnel: '',
    layer: 0,
    ...overrides,
  };
}

function fixture(): CityDistrictData {
  return {
    version: 1,
    id: 'soho',
    name: 'Fixture',
    bounds: [0, 0, 1, 1],
    center: [0, 0],
    projection: { referenceLon: 0, referenceLat: 0, metersPerDegreeLon: 1000, metersPerDegreeLat: 1000 },
    source: { name: 'OpenStreetMap', copyright: '© OpenStreetMap contributors', license: 'ODbL 1.0', service: 'fixture', osmTimestamp: null, generatedAt: '', query: '' },
    counts: { nodes: 6, roads: 5, buildings: 0, areas: 0, pois: 0 },
    nodes: [
      [1, 0, 0, 0, 0],
      [2, 100, 0, 0.1, 0],
      [3, 200, 0, 0.2, 0],
      [4, 100, 100, 0.1, -0.1],
      [5, 200, 100, 0.2, -0.1],
      [6, 300, 0, 0.3, 0],
    ],
    roads: [
      road(10, [1, 2, 3], { oneway: 1 }),
      road(11, [3, 5], { highway: 'secondary' }),
      road(12, [2, 4], { highway: 'primary', oneway: -1 }),
      road(13, [4, 5], { highway: 'pedestrian' }),
      road(14, [5, 6], { highway: 'service', access: 'private' }),
    ],
    buildings: [],
    areas: [],
    pois: [],
  };
}

describe('city road network and A* routing', () => {
  it('builds directed edges from OSM node IDs and finds the nearest node', () => {
    const network = new RoadNetworkManager(fixture());
    expect(network.nodes.size).toBe(6);
    expect(network.getEdges(1).map((edge) => edge.to)).toEqual([2]);
    expect(network.getEdges(2).map((edge) => edge.to)).toEqual([3]);
    expect(network.getEdges(4).map((edge) => edge.to)).toContain(2);
    expect(network.nearestNode({ x: 190, z: 5 })?.id).toBe(3);
  });

  it('respects one-way streets and disconnected routes', () => {
    const planner = new RoutePlanner(new RoadNetworkManager(fixture()));
    const forward = planner.findRoute(1, 3);
    expect(forward?.nodes).toEqual([1, 2, 3]);
    expect(forward?.distance).toBeCloseTo(200);
    expect(planner.findRoute(3, 1)).toBeNull();
    expect(planner.findRoute(1, 999)).toBeNull();
  });

  it('separates driving from walking and honors restricted access', () => {
    const planner = new RoutePlanner(new RoadNetworkManager(fixture()));
    const driving = planner.findRoute(4, 5, { mode: 'driving' });
    expect(driving?.nodes).toEqual([4, 2, 3, 5]);
    expect(driving?.edges.some((edge) => edge.roadId === 13)).toBe(false);
    expect(planner.findRoute(4, 5, { mode: 'walking' })?.nodes).toEqual([4, 5]);
    expect(planner.findRoute(5, 6, { mode: 'driving' })).toBeNull();
    expect(planner.findRoute(5, 6, { mode: 'driving', allowRestricted: true })?.nodes).toEqual([5, 6]);
  });

  it('builds progressive road points, turn instructions and position-aware navigation', () => {
    const network = new RoadNetworkManager(fixture());
    const planner = new RoutePlanner(network);
    const route = planner.findRoute(4, 5, { mode: 'driving' })!;
    const navigation = buildNavigation(route, network);
    expect(navigation.distance).toBeCloseTo(300);
    expect(navigation.points.map((point) => point.distance)).toEqual([0, 100, 200, 300]);
    expect(navigation.instructions.some((instruction) => instruction.kind === 'left' || instruction.kind === 'right')).toBe(true);
    expect(navigation.instructions[navigation.instructions.length - 1]).toMatchObject({ kind: 'arrive', atDistance: 300 });
    const halfway = interpolationForDistance(navigation, 150);
    expect(halfway.point.x).toBeCloseTo(150);
    expect(halfway.point.z).toBeCloseTo(0);
    const progress = navigationProgress(navigation, { x: 152, z: 3 });
    expect(progress.distanceFromRoute).toBeLessThan(5);
    expect(progress.instruction).not.toBeNull();
    const restored = navigationFromPoints(navigation.points, navigation.distance, navigation.durationSeconds);
    expect(restored.instructions.length).toBeGreaterThan(1);
    expect(navigationProgress(restored, halfway.point).instruction).not.toBeNull();
    expect(() => parseTransportRoute(navigation.points)).not.toThrow();
  });

  it('ignores isolated building nodes when choosing real road accesses', () => {
    const data = JSON.parse(readFileSync(new URL('../public/data/city/soho.json', import.meta.url), 'utf8')) as CityDistrictData;
    const network = new RoadNetworkManager(data);
    const planner = new RoutePlanner(network);
    const start = projectCityPoint(data.center[0], data.center[1], data.projection);
    const end = projectCityPoint(-73.99727074724902, 40.726703812433826, data.projection);
    expect(network.nearestNode(end)?.id).toBe(10616738234);
    expect(network.degree(network.nearestNode(end)!.id)).toBe(0);
    const access = planner.nearestAccessNode(end)!;
    expect(network.edges.some((edge) => edge.from === access.id || edge.to === access.id)).toBe(true);
    const route = planner.findRouteBetweenPoints(start, end);
    expect(route).not.toBeNull();
    expect(route!.distance).toBeGreaterThan(500);
    expect(network.degree(route!.endNode.id)).toBeGreaterThan(0);
  });

  it('loads real district derivatives with connected road references and named POIs', () => {
    for (const id of ['chelsea', 'soho', 'tribeca'] as const) {
      const data = JSON.parse(readFileSync(new URL(`../public/data/city/${id}.json`, import.meta.url), 'utf8')) as CityDistrictData;
      const network = new RoadNetworkManager(data);
      expect(data.id).toBe(id);
      expect(data.nodes.length).toBeGreaterThan(1000);
      expect(data.buildings.length).toBeGreaterThan(500);
      expect(data.pois.length).toBeGreaterThan(20);
      expect(data.pois.every((poi) => poi.name.length > 0)).toBe(true);
      expect(network.edges.length).toBeGreaterThan(100);
      for (const edge of network.edges) {
        expect(network.nodes.has(edge.from)).toBe(true);
        expect(network.nodes.has(edge.to)).toBe(true);
        expect(edge.length).toBeGreaterThan(0);
      }
      const planner = new RoutePlanner(network);
      const startId = network.edges[0].from;
      let validated = false;
      for (const nodeId of [...network.nodes.keys()].slice(0, 120)) {
        const route = planner.findRoute(startId, nodeId);
        if (!route || route.distance < 50) continue;
        const navigation = buildNavigation(route, network);
        expect(() => parseTransportRoute(navigation.points)).not.toThrow();
        validated = true;
        break;
      }
      expect(validated).toBe(true);
    }
  });
});
