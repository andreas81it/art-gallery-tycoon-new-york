import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cityDistrictTransitionForLatitude, convertCityPoint, projectCityPoint, type CityDistrictData, type CityRoad, type CityRoutingData } from '../shared/city';
import { RoadNetworkManager } from '../client/lib/city/road-network';
import { RoutePlanner } from '../client/lib/city/route-planner';
import { buildNavigation, interpolationForDistance, navigationForDistrict, navigationFromPoints, navigationProgress } from '../client/lib/city/navigation';
import { parseTransportRoute } from '../server/transport';
import { vehicleDistrictTransition } from '../client/lib/city/district-transition';
import { VehicleCollisionManager } from '../client/lib/city/vehicle-collisions';
import { createVehicleMotionState } from '../client/lib/city/vehicle-controller';
import { VEHICLE_CATALOG_BY_KEY, type CityVehicleTelemetry } from '../shared/vehicle';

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

  it('preserves the real SoHo–Tribeca route inside the unified four-district graph', () => {
    const routing = JSON.parse(readFileSync(new URL('../public/data/city/routing.json', import.meta.url), 'utf8')) as CityRoutingData;
    const soho = JSON.parse(readFileSync(new URL('../public/data/city/soho.json', import.meta.url), 'utf8')) as CityDistrictData;
    const tribeca = JSON.parse(readFileSync(new URL('../public/data/city/tribeca.json', import.meta.url), 'utf8')) as CityDistrictData;
    expect(routing.districtIds).toEqual(['chelsea', 'greenwich', 'soho', 'tribeca']);
    expect(routing.counts.sharedNodes).toBeGreaterThan(0);
    expect(routing.counts.sharedRoads).toBeGreaterThan(0);
    expect(routing.counts.sharedRoadPairs).toMatchObject({
      'chelsea:greenwich': 56,
      'greenwich:soho': 70,
      'soho:tribeca': 23,
    });
    const network = new RoadNetworkManager(routing);
    const planner = new RoutePlanner(network);
    const start = projectCityPoint(soho.center[0], soho.center[1], routing.projection);
    const end = projectCityPoint(tribeca.center[0], tribeca.center[1], routing.projection);
    const route = planner.findRouteBetweenPoints(start, end);
    expect(route).not.toBeNull();
    expect(route!.distance).toBeGreaterThan(500);
    expect(route!.distance).toBeCloseTo(1088.3634109096015, 6);
    expect(route!.durationSeconds).toBeCloseTo(181.6893959726183, 6);
    const reverse = planner.findRouteBetweenPoints(end, start);
    expect(reverse).not.toBeNull();
    expect(reverse!.distance).toBeGreaterThan(500);
    const navigation = buildNavigation(route!, network, (nodeId) => routing.nodeDistricts[String(nodeId)]);
    navigation.points[0].districtId = 'soho';
    navigation.points[navigation.points.length - 1].districtId = 'tribeca';
    expect(new Set(navigation.points.map((point) => point.districtId))).toEqual(new Set(['soho', 'tribeca']));
    expect(navigation.points.every((point) => Number.isInteger(point.nodeId))).toBe(true);
    expect(() => parseTransportRoute(navigation.points)).not.toThrow();
    const localized = navigationForDistrict(navigation.points, tribeca, navigation.distance, navigation.durationSeconds);
    expect(localized.distance).toBeCloseTo(navigation.distance);
    expect(localized.points[0].x).toBeCloseTo(projectCityPoint(navigation.points[0].lon, navigation.points[0].lat, tribeca.projection).x);
    expect(localized.points[0].districtId).toBe('soho');
    expect(localized.points[localized.points.length - 1].districtId).toBe('tribeca');
    const converted = convertCityPoint(localized.points[0], tribeca.projection, routing.projection);
    expect(converted.x).toBeCloseTo(navigation.points[0].x, 1);
    expect(converted.z).toBeCloseTo(navigation.points[0].z, 1);
  });

  it('routes Chelsea through Greenwich Village to SoHo and back on shared OSM ways', () => {
    const routing = JSON.parse(readFileSync(new URL('../public/data/city/routing.json', import.meta.url), 'utf8')) as CityRoutingData;
    const chelsea = JSON.parse(readFileSync(new URL('../public/data/city/chelsea.json', import.meta.url), 'utf8')) as CityDistrictData;
    const soho = JSON.parse(readFileSync(new URL('../public/data/city/soho.json', import.meta.url), 'utf8')) as CityDistrictData;
    const network = new RoadNetworkManager(routing);
    const planner = new RoutePlanner(network);
    const start = projectCityPoint(chelsea.center[0], chelsea.center[1], routing.projection);
    const end = projectCityPoint(soho.center[0], soho.center[1], routing.projection);
    for (const [origin, destination, expected] of [
      [start, end, ['chelsea', 'greenwich', 'soho']],
      [end, start, ['soho', 'greenwich', 'chelsea']],
    ] as const) {
      const route = planner.findRouteBetweenPoints(origin, destination);
      expect(route).not.toBeNull();
      expect(route!.distance).toBeGreaterThan(2000);
      expect(route!.nodes.every((nodeId) => Number.isInteger(nodeId))).toBe(true);
      const navigation = buildNavigation(route!, network, (nodeId) => routing.nodeDistricts[String(nodeId)]);
      expect([...new Set(navigation.points.map((point) => point.districtId))]).toEqual(expected);
      expect(navigation.points.every((point) => Boolean(point.districtId) && Number.isInteger(point.nodeId))).toBe(true);
      expect(() => parseTransportRoute(navigation.points)).not.toThrow();
    }
  });

  it('uses each real district boundary in both directions', () => {
    expect(cityDistrictTransitionForLatitude('chelsea', 40.7395)).toBe('greenwich');
    expect(cityDistrictTransitionForLatitude('greenwich', 40.7395)).toBe('chelsea');
    expect(cityDistrictTransitionForLatitude('greenwich', 40.7295)).toBe('soho');
    expect(cityDistrictTransitionForLatitude('soho', 40.7295)).toBe('greenwich');
    expect(cityDistrictTransitionForLatitude('soho', 40.7185)).toBe('tribeca');
    expect(cityDistrictTransitionForLatitude('tribeca', 40.7185)).toBe('soho');
    expect(cityDistrictTransitionForLatitude('chelsea', 40.75)).toBeNull();
  });

  it('validates a personal-vehicle district transition against the destination road network', () => {
    const soho = JSON.parse(readFileSync(new URL('../public/data/city/soho.json', import.meta.url), 'utf8')) as CityDistrictData;
    const tribeca = JSON.parse(readFileSync(new URL('../public/data/city/tribeca.json', import.meta.url), 'utf8')) as CityDistrictData;
    const telemetry: CityVehicleTelemetry = {
      vehicleId: 'vehicle-1', districtId: 'soho', driving: true, speedKmh: 20, gear: 'D',
      x: -343.2, z: 531, heading: -0.13, parked: false, parkingAllowed: false, parkingLabel: '', collision: null,
    };
    const specs = VEHICLE_CATALOG_BY_KEY.electric;
    const position = vehicleDistrictTransition(telemetry, soho, tribeca, specs);
    expect(position).not.toBeNull();
    expect(position).toMatchObject({ districtId: 'tribeca', parked: false });
    const collisions = new VehicleCollisionManager(tribeca, new RoadNetworkManager(tribeca));
    expect(collisions.validatePosition(createVehicleMotionState({ ...position!, parked: false }), specs)).toBeNull();
    expect(vehicleDistrictTransition({ ...telemetry, z: 0 }, soho, tribeca, specs)).toBeNull();
    expect(vehicleDistrictTransition({ ...telemetry, driving: false }, soho, tribeca, specs)).toBeNull();
  });

  it('validates a personal-vehicle Chelsea–Greenwich transition on a shared OSM node', () => {
    const chelsea = JSON.parse(readFileSync(new URL('../public/data/city/chelsea.json', import.meta.url), 'utf8')) as CityDistrictData;
    const greenwich = JSON.parse(readFileSync(new URL('../public/data/city/greenwich.json', import.meta.url), 'utf8')) as CityDistrictData;
    const node = chelsea.nodes.find((item) => item[0] === 42432214)!;
    const point = projectCityPoint(node[3], node[4], chelsea.projection);
    const telemetry: CityVehicleTelemetry = {
      vehicleId: 'vehicle-1', districtId: 'chelsea', driving: true, speedKmh: 20, gear: 'D',
      x: point.x, z: point.z, heading: 0, parked: false, parkingAllowed: false, parkingLabel: '', collision: null,
    };
    const specs = VEHICLE_CATALOG_BY_KEY.electric;
    const position = vehicleDistrictTransition(telemetry, chelsea, greenwich, specs);
    expect(position).not.toBeNull();
    expect(position).toMatchObject({ districtId: 'greenwich', parked: false });
    const collisions = new VehicleCollisionManager(greenwich, new RoadNetworkManager(greenwich));
    expect(collisions.validatePosition(createVehicleMotionState({ ...position!, parked: false }), specs)).toBeNull();
  });

  it('loads real district derivatives with connected road references and named POIs', () => {
    for (const id of ['chelsea', 'greenwich', 'soho', 'tribeca'] as const) {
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
