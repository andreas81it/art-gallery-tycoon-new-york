import { describe, expect, it } from 'vitest';
import type { CityDistrictData, CityRoad } from '../shared/city';
import {
  cityDayPhase,
  cityDensityLabel,
  cityLifeCaps,
  cityPedestrianSignal,
  citySignal,
  cityTrafficDensity,
  cityWeather,
  cityWeatherGrip,
  cityWeatherSpeedFactor,
  cityVisibility,
  cityZoneForDistance,
  formatCityTime,
  normalizeCityMinutes,
} from '../shared/city-life';
import { RoadNetworkManager } from '../client/lib/city/road-network';
import {
  chooseTrafficNextEdge,
  followingSpeedLimit,
  TrafficSimulation,
  trafficEdgePosition,
  trafficSignalForEdge,
} from '../client/lib/city/traffic-simulation';
import { canStartCrossing, PedestrianSimulation } from '../client/lib/city/pedestrian-simulation';

function road(id: number, nodes: number[]): CityRoad {
  return {
    id,
    name: `Road ${id}`,
    highway: 'residential',
    nodes,
    oneway: 0,
    access: '',
    lanes: 1,
    maxspeed: 25,
    service: '',
    bridge: '',
    tunnel: '',
    layer: 0,
  };
}

function fixture(): CityDistrictData {
  return {
    version: 1,
    id: 'chelsea',
    name: 'Fixture',
    bounds: [0, 0, 1, 1],
    center: [0, 0],
    projection: { referenceLon: 0, referenceLat: 0, metersPerDegreeLon: 1000, metersPerDegreeLat: 1000 },
    source: { name: 'OpenStreetMap', copyright: '© OpenStreetMap contributors', license: 'ODbL 1.0', service: 'fixture', osmTimestamp: null, generatedAt: '', query: '' },
    counts: { nodes: 9, roads: 12, buildings: 0, areas: 0, pois: 0 },
    nodes: [
      [1, 0, 0, 0, 0], [2, 100, 0, 0.1, 0], [3, 200, 0, 0.2, 0],
      [4, 0, 100, 0, -0.1], [5, 100, 100, 0.1, -0.1], [6, 200, 100, 0.2, -0.1],
      [7, 0, 200, 0, -0.2], [8, 100, 200, 0.1, -0.2], [9, 200, 200, 0.2, -0.2],
    ],
    roads: [
      road(1, [1, 2, 3]), road(2, [4, 5, 6]), road(3, [7, 8, 9]),
      road(4, [1, 4, 7]), road(5, [2, 5, 8]), road(6, [3, 6, 9]),
    ],
    buildings: [], areas: [], pois: [],
  };
}

const context = { seed: 'life-test', week: 4, gameDate: '2026-01-05', districtId: 'chelsea' as const };

describe('city life shared rules', () => {
  it('normalizes time and identifies all day phases', () => {
    expect(normalizeCityMinutes(1440 + 30)).toBe(30);
    expect(normalizeCityMinutes(-10)).toBe(1430);
    expect(formatCityTime(540)).toBe('09:00');
    expect(cityDayPhase(360)).toBe('dawn');
    expect(cityDayPhase(540)).toBe('morning');
    expect(cityDayPhase(800)).toBe('afternoon');
    expect(cityDayPhase(1080)).toBe('sunset');
    expect(cityDayPhase(1200)).toBe('night');
  });

  it('keeps weather deterministic and changes density for rush hour, weekend and events', () => {
    expect(cityWeather(context, 540)).toBe(cityWeather(context, 540));
    const weekdayRush = cityTrafficDensity(context, 8.25 * 60, 'clear', 1);
    const weekdayNight = cityTrafficDensity(context, 2 * 60, 'clear', 1);
    const weekendRush = cityTrafficDensity(context, 8.25 * 60, 'clear', 6);
    const eventRush = cityTrafficDensity({ ...context, eventBoost: 0.2 }, 8.25 * 60, 'clear', 1);
    expect(weekdayRush).toBeGreaterThan(weekdayNight);
    expect(weekdayRush).toBeGreaterThan(weekendRush);
    expect(eventRush).toBeGreaterThan(weekdayRush);
    expect(cityDensityLabel(0.9)).toBe('Traffico intenso');
    expect(cityWeatherGrip('snow')).toBeLessThan(cityWeatherGrip('rain'));
    expect(cityWeatherSpeedFactor('heavy-rain')).toBeLessThan(cityWeatherSpeedFactor('rain'));
    expect(cityVisibility('fog', 1200)).toBeLessThan(cityVisibility('fog', 540));
    expect(cityVisibility('clear', 540)).toBe(1900);
  });

  it('bounds quality caps and distance zones', () => {
    expect(cityLifeCaps('high')).toEqual({ vehicles: 24, pedestrians: 36, lights: 18 });
    expect(cityLifeCaps('medium')).toEqual({ vehicles: 16, pedestrians: 24, lights: 12 });
    expect(cityLifeCaps('low')).toEqual({ vehicles: 8, pedestrians: 14, lights: 8 });
    expect(cityZoneForDistance(150)).toBe('near');
    expect(cityZoneForDistance(150.01)).toBe('middle');
    expect(cityZoneForDistance(400)).toBe('middle');
    expect(cityZoneForDistance(400.01)).toBe('far');
  });

  it('alternates signal axes and only walks pedestrians during the all-red interval', () => {
    const states = Array.from({ length: 40 }, (_, second) => citySignal(5, 0, second - (citySignal(5, 0, 0).seconds)));
    expect(states.some((item) => item.state === 'green')).toBe(true);
    expect(states.some((item) => item.state === 'yellow')).toBe(true);
    expect(states.some((item) => item.state === 'red')).toBe(true);
    const walk = Array.from({ length: 80 }, (_, second) => cityPedestrianSignal(5, second));
    expect(walk).toContain('walk');
    expect(walk).toContain('wait');
  });
});

describe('directed NPC traffic simulation', () => {
  it('follows directed edges and chooses a non-reverse turn when an alternative exists', () => {
    const network = new RoadNetworkManager(fixture());
    const simulation = new TrafficSimulation(network, 'fixture', 8);
    const current = network.getEdges(2).find((edge) => edge.to === 3)!;
    const next = chooseTrafficNextEdge(network, current, new Set(simulation.candidates), () => 0);
    expect(next).toBeDefined();
    expect(next!.from).toBe(3);
    expect(next!.to).not.toBe(2);
    const position = trafficEdgePosition(network, current, 50, 1);
    expect(position).toBeDefined();
    expect(position!.x).toBeCloseTo(150);
  });

  it('slows for a vehicle ahead and stops for a red light before the stop line', () => {
    const network = new RoadNetworkManager(fixture());
    const simulation = new TrafficSimulation(network, 'fixture', 1);
    simulation.reset({ x: 100, z: 100 }, 0.5);
    const vehicle = simulation.vehicles[0];
    expect(vehicle).toBeDefined();
    const edge = network.getEdges(2).find((item) => item.to === 5)!;
    vehicle.edge = edge;
    vehicle.progress = edge.length - 8;
    vehicle.speed = 8;
    vehicle.desiredSpeed = 10;
    vehicle.laneOffset = 0;
    const position = trafficEdgePosition(network, edge, vehicle.progress, 0)!;
    vehicle.x = position.x;
    vehicle.z = position.z;
    vehicle.heading = position.heading;
    const redTime = Array.from({ length: 80 }, (_, second) => second).find((second) => trafficSignalForEdge(network, edge, second) === 'red')!;
    expect(redTime).toBeDefined();
    for (let index = 0; index < 20; index += 1) {
      simulation.update({ delta: 0.1, elapsedSeconds: redTime + index * 0.1, focus: { x: vehicle.x, z: vehicle.z }, density: 0.5, obstacles: [] });
    }
    expect(vehicle.progress).toBeLessThanOrEqual(edge.length - 2.8 + 0.001);
    expect(vehicle.speed).toBeLessThan(1);

    const follower = { x: 0, z: 0, heading: 0, length: 4, width: 2, desiredSpeed: 12 };
    expect(followingSpeedLimit(follower, [{ id: 'leader', kind: 'vehicle', x: 0, z: 8, heading: 0, length: 4, width: 2 }])).toBeLessThan(12);
  });

  it('caps active NPCs and reuses inactive vehicles when density oscillates', () => {
    const network = new RoadNetworkManager(fixture());
    const simulation = new TrafficSimulation(network, 'fixture', 3);
    simulation.reset({ x: 100, z: 100 }, 1);
    for (let index = 0; index < 12; index += 1) {
      const density = index % 2 === 0 ? 0 : 1;
      simulation.update({ delta: 0.2, elapsedSeconds: index + 1, focus: { x: 100, z: 100 }, density });
      expect(simulation.vehicles.length).toBeLessThanOrEqual(3);
      expect(simulation.vehicles.filter((vehicle) => vehicle.active).length).toBeLessThanOrEqual(3);
    }
    simulation.update({ delta: 0.2, elapsedSeconds: 20, focus: { x: 100, z: 100 }, density: 1 });
    expect(simulation.vehicles).toHaveLength(3);
    expect(simulation.vehicles.every((vehicle) => vehicle.active)).toBe(true);
  });

  it('yields to a pedestrian in the travel lane', () => {
    const follower = { x: 0, z: 0, heading: 0, length: 4, width: 2, desiredSpeed: 12 };
    const limit = followingSpeedLimit(follower, [
      { id: 'pedestrian', kind: 'pedestrian', x: 0, z: 7, heading: 0, length: 0.55, width: 0.55 },
    ]);
    expect(limit).toBeLessThan(12);
  });
});

describe('pedestrian simulation', () => {
  it('requires a walk signal and a safe gap before crossing', () => {
    const center = { x: 0, z: 0 };
    expect(canStartCrossing('wait', [], center)).toBe(false);
    expect(canStartCrossing('walk', [], center)).toBe(true);
    expect(canStartCrossing('walk', [{ id: 'car', kind: 'vehicle', x: 0, z: -5, heading: 0, length: 4, width: 2 }], center)).toBe(false);
    expect(canStartCrossing('walk', [{ id: 'car', kind: 'vehicle', x: 0, z: -30, heading: 0, length: 4, width: 2 }], center)).toBe(true);
  });

  it('creates bounded pedestrians on real road-side paths', () => {
    const network = new RoadNetworkManager(fixture());
    const simulation = new PedestrianSimulation(network, 'fixture', 5);
    simulation.reset({ x: 100, z: 100 }, 0.7);
    expect(simulation.pedestrians.length).toBeLessThanOrEqual(5);
    expect(simulation.pedestrians.length).toBeGreaterThan(0);
    const before = simulation.pedestrians.map((pedestrian) => ({ x: pedestrian.x, z: pedestrian.z }));
    simulation.update({ delta: 0.2, elapsedSeconds: 1, focus: { x: 100, z: 100 }, density: 0.7, vehicles: [] });
    expect(simulation.pedestrians.some((pedestrian, index) => Math.hypot(pedestrian.x - before[index].x, pedestrian.z - before[index].z) > 0)).toBe(true);
  });

  it('spawns coherent small groups on the same sidewalk path', () => {
    const network = new RoadNetworkManager(fixture());
    const simulation = new PedestrianSimulation(network, 'fixture-groups', 6);
    simulation.reset({ x: 100, z: 100 }, 1);
    const group = simulation.pedestrians.filter((pedestrian) => pedestrian.groupId === 'group-0');
    expect(group).toHaveLength(3);
    expect(new Set(group.map((pedestrian) => `${pedestrian.edge.roadId}:${pedestrian.fromNode}:${pedestrian.toNode}:${pedestrian.side}`)).size).toBe(1);
  });

  it('reuses inactive pedestrians without growing beyond the quality cap', () => {
    const network = new RoadNetworkManager(fixture());
    const simulation = new PedestrianSimulation(network, 'fixture', 5);
    simulation.reset({ x: 100, z: 100 }, 1);
    for (let index = 0; index < 12; index += 1) {
      simulation.update({ delta: 0.2, elapsedSeconds: index + 1, focus: { x: 100, z: 100 }, density: index % 2 === 0 ? 0 : 1, vehicles: [] });
      expect(simulation.pedestrians.length).toBeLessThanOrEqual(5);
      expect(simulation.pedestrians.filter((pedestrian) => pedestrian.active).length).toBeLessThanOrEqual(5);
    }
    simulation.update({ delta: 0.2, elapsedSeconds: 20, focus: { x: 100, z: 100 }, density: 1, vehicles: [] });
    expect(simulation.pedestrians).toHaveLength(5);
    expect(simulation.pedestrians.every((pedestrian) => pedestrian.active)).toBe(true);
  });
});
