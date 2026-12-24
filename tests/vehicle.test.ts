import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { projectCityPoint, type CityDistrictData, type CityRoad } from '../shared/city';
import { VEHICLE_CATALOG, VEHICLE_CATALOG_BY_KEY } from '../shared/vehicle';
import { RoadNetworkManager } from '../client/lib/city/road-network';
import { createVehicleMotionState, NEUTRAL_VEHICLE_INPUT, stepVehicle, type VehicleMotionState } from '../client/lib/city/vehicle-controller';
import { VehicleCollisionManager } from '../client/lib/city/vehicle-collisions';
import { createVehicleModel } from '../client/lib/city/vehicle-model';
import { dynamicVehicleCollision, VehicleManager } from '../client/lib/city/vehicle-manager';

const specs = VEHICLE_CATALOG_BY_KEY.executive;

function road(id: number, nodes: number[]): CityRoad {
  return {
    id, name: `Road ${id}`, highway: 'residential', nodes, oneway: 0, access: '', lanes: 2,
    maxspeed: null, service: '', bridge: '', tunnel: '', layer: 0,
  };
}

function fixture(): CityDistrictData {
  return {
    version: 1,
    id: 'soho',
    name: 'Vehicle fixture',
    bounds: [0, 0, 1, 1],
    center: [0, 0],
    projection: { referenceLon: 0, referenceLat: 0, metersPerDegreeLon: 1000, metersPerDegreeLat: 1000 },
    source: { name: 'OpenStreetMap', copyright: '© OpenStreetMap contributors', license: 'ODbL 1.0', service: 'fixture', osmTimestamp: null, generatedAt: '', query: '' },
    counts: { nodes: 8, roads: 2, buildings: 1, areas: 0, pois: 0 },
    nodes: [
      [1, 0, 0, 0, 0], [2, 0, 100, 0, 0], [3, 100, 0, 0, 0], [4, 100, 100, 0, 0],
      [10, 4, 40, 0, 0], [11, 15, 40, 0, 0], [12, 15, 60, 0, 0], [13, 4, 60, 0, 0],
    ],
    roads: [road(1, [1, 2]), road(2, [3, 4])],
    buildings: [{ id: 20, nodes: [10, 11, 12, 13, 10], kind: 'commercial', name: 'Block', height: 18, levels: 5, roof: 'flat', material: 'brick', color: '#8d5949' }],
    areas: [],
    pois: [],
  };
}

function moving(state: Partial<VehicleMotionState> = {}): VehicleMotionState {
  return { ...createVehicleMotionState({ parked: false }), ...state };
}

describe('personal vehicle controller', () => {
  it('accelerates progressively and respects the maximum speed', () => {
    let state = moving();
    for (let index = 0; index < 500; index += 1) {
      state = stepVehicle(state, { ...NEUTRAL_VEHICLE_INPUT, accelerator: 1 }, specs, 0.05);
    }
    expect(state.speed).toBeGreaterThan(20);
    expect(state.speed).toBeLessThanOrEqual(specs.topSpeedKmh / 3.6);
    expect(state.z).toBeGreaterThan(100);
    expect(state.wheelSpin).toBeGreaterThan(0);
  });

  it('brakes, reverses and holds a parked vehicle still', () => {
    const braking = stepVehicle(moving({ speed: 12, z: 20 }), { ...NEUTRAL_VEHICLE_INPUT, brake: 1 }, specs, 0.05);
    expect(braking.speed).toBeLessThan(12);
    let reverse = moving();
    for (let index = 0; index < 20; index += 1) reverse = stepVehicle(reverse, { ...NEUTRAL_VEHICLE_INPUT, reverse: 1 }, specs, 0.05);
    expect(reverse.speed).toBeLessThan(0);
    expect(reverse.z).toBeLessThan(0);
    const parked = stepVehicle(moving({ parked: true, speed: 4 }), { ...NEUTRAL_VEHICLE_INPUT, accelerator: 1 }, specs, 0.05);
    expect(parked.speed).toBe(0);
    expect(parked.z).toBe(0);
  });

  it('steers left and right in the same direction as the driver view', () => {
    const left = stepVehicle(moving({ speed: 8 }), { ...NEUTRAL_VEHICLE_INPUT, steering: -1 }, specs, 0.05);
    const right = stepVehicle(moving({ speed: 8 }), { ...NEUTRAL_VEHICLE_INPUT, steering: 1 }, specs, 0.05);
    expect(left.heading).toBeGreaterThan(0);
    expect(left.x).toBeGreaterThan(0);
    expect(right.heading).toBeLessThan(0);
    expect(right.x).toBeLessThan(0);
  });

  it('reduces steering at speed and stops with the handbrake', () => {
    let low = moving({ speed: 2 });
    let high = moving({ speed: 25 });
    for (let index = 0; index < 10; index += 1) {
      low = stepVehicle(low, { ...NEUTRAL_VEHICLE_INPUT, accelerator: 1, steering: 1 }, specs, 0.05);
      high = stepVehicle(high, { ...NEUTRAL_VEHICLE_INPUT, accelerator: 1, steering: 1 }, specs, 0.05);
    }
    expect(Math.abs(high.steering)).toBeLessThan(Math.abs(low.steering));
    expect(high.heading).not.toBe(low.heading);
    let stopped = moving({ speed: 8 });
    for (let index = 0; index < 20; index += 1) stopped = stepVehicle(stopped, { ...NEUTRAL_VEHICLE_INPUT, handbrake: true }, specs, 0.05);
    expect(stopped.speed).toBe(0);
  });
});

describe('vehicle road and building collisions', () => {
  it('spawns on a legal curbside position', () => {
    const data = fixture();
    const collisions = new VehicleCollisionManager(data, new RoadNetworkManager(data));
    const spawn = collisions.findSpawn({ x: 0, z: 10 }, specs);
    expect(spawn).not.toBeNull();
    const state = moving({ ...spawn, parked: true });
    expect(collisions.validatePosition(state, specs)).toBeNull();
    expect(collisions.parkingStatus(state).allowed).toBe(true);
  });

  it('prevents crossing buildings, sidewalks and district bounds', () => {
    const data = fixture();
    const collisions = new VehicleCollisionManager(data, new RoadNetworkManager(data));
    const previous = moving({ x: 3.2, z: 34, speed: 5, parked: false });
    const buildingHit = collisions.resolveMovement(previous, { ...previous, z: 45 }, specs);
    expect(buildingHit.collision).toBe('building');
    expect(buildingHit.state.z).toBeLessThan(40);
    const roadHit = collisions.resolveMovement(previous, { ...previous, x: 12, z: 10 }, specs);
    expect(roadHit.collision).toBe('road');
    expect(collisions.validatePosition(moving({ x: 1000, z: 1000 }), specs)).toBe('bounds');
  });

  it('finds valid real-road spawns in every available district', () => {
    for (const id of ['chelsea', 'greenwich', 'soho', 'tribeca'] as const) {
      const data = JSON.parse(readFileSync(new URL(`../public/data/city/${id}.json`, import.meta.url), 'utf8')) as CityDistrictData;
      const collisions = new VehicleCollisionManager(data, new RoadNetworkManager(data));
      const center = projectCityPoint(data.center[0], data.center[1], data.projection);
      const spawn = collisions.findSpawn(center, specs);
      expect(spawn, id).not.toBeNull();
      const state = moving({ ...spawn, parked: true });
      expect(collisions.validatePosition(state, specs), id).toBeNull();
      expect(collisions.parkingStatus(state).allowed, id).toBe(true);
    }
  });
});

describe('dynamic city obstacles', () => {
  it('distinguishes vehicles and pedestrians and ignores the player self-obstacle', () => {
    const state = moving({ x: 0, z: 0, heading: 0 });
    expect(dynamicVehicleCollision(state, specs, [
      { id: 'npc', kind: 'vehicle', x: 0, z: 2, heading: 0, length: 4.5, width: 1.8 },
    ])).toBe('vehicle');
    expect(dynamicVehicleCollision(state, specs, [
      { id: 'pedestrian', kind: 'pedestrian', x: 0, z: 2, heading: 0, length: 0.55, width: 0.55 },
    ])).toBe('pedestrian');
    expect(dynamicVehicleCollision(state, specs, [
      { id: 'personal-player', kind: 'vehicle', x: 0, z: 0, heading: 0, length: 4.5, width: 1.8 },
    ])).toBeNull();
    expect(dynamicVehicleCollision(state, specs, [
      { id: 'far', kind: 'vehicle', x: 30, z: 30, heading: 0, length: 4.5, width: 1.8 },
    ])).toBeNull();
  });
});

describe('procedural personal vehicle models', () => {
  it('builds seven distinct body shapes with working animation and disposal', () => {
    const signatures = new Set<string>();
    for (const item of VEHICLE_CATALOG) {
      const model = createVehicleModel(item, '#b79a67', 'medium');
      let meshes = 0;
      model.group.traverse((object) => { if (object instanceof THREE.Mesh) meshes += 1; });
      expect(meshes).toBeGreaterThan(25);
      const bounds = new THREE.Box3().setFromObject(model.group);
      const size = bounds.getSize(new THREE.Vector3());
      expect(size.z).toBeGreaterThan(item.length);
      expect(size.z).toBeLessThan(item.length + 1);
      expect(size.x).toBeGreaterThanOrEqual(item.width);
      signatures.add(`${size.x.toFixed(2)}:${size.y.toFixed(2)}:${size.z.toFixed(2)}:${meshes}`);
      model.update(moving({ x: 4, z: 8, speed: 5, steering: 0.2, wheelSpin: 2 }), { ...NEUTRAL_VEHICLE_INPUT, brake: 1 }, 0.016);
      expect(model.group.position.x).toBe(4);
      expect(model.group.position.z).toBe(8);
      model.dispose();
    }
    expect(signatures.size).toBe(VEHICLE_CATALOG.length);
  });
});

describe('vehicle runtime recovery and substeps', () => {
  it('repairs an invalid saved position and advances 200 ms in four safe steps', () => {
    const data = fixture();
    const network = new RoadNetworkManager(data);
    const collisions = new VehicleCollisionManager(data, network);
    const persisted: unknown[] = [];
    const manager = new VehicleManager({
      quality: 'low',
      onPersist: (vehicleId, position) => persisted.push({ vehicleId, position }),
      onTelemetry: () => undefined,
      onNotice: () => undefined,
    });
    manager.setGarage({
      activeVehicleId: 'vehicle-1',
      vehicles: [{
        id: 'vehicle-1', catalogKey: 'executive', color: '#20242a', active: true,
        districtId: 'soho', x: 12, z: 10, heading: 0, parked: true, positionInitialized: true,
        purchasePrice: specs.price, purchasedWeek: 0, residualValue: specs.price,
      }],
    });
    manager.setDistrict(data, network);
    const recovered = manager.position;
    expect(recovered).not.toBeNull();
    expect(collisions.validatePosition(recovered!, specs)).toBeNull();
    expect(persisted.length).toBeGreaterThan(0);
    expect(manager.enter()).toBe(true);
    let expected = { ...recovered!, parked: false, speed: 0 };
    for (let index = 0; index < 4; index += 1) expected = stepVehicle(expected, { ...NEUTRAL_VEHICLE_INPUT, accelerator: 1 }, specs, 0.05);
    manager.update(0.2, { ...NEUTRAL_VEHICLE_INPUT, accelerator: 1 }, 1000);
    expect(manager.position?.speed).toBeCloseTo(expected.speed, 5);
    expect(manager.position?.x).toBeCloseTo(expected.x, 5);
    expect(manager.position?.z).toBeCloseTo(expected.z, 5);
    manager.dispose();
  });
});
