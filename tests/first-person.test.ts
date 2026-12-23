import { describe, expect, it } from 'vitest';
import type { GalleryFloor, GalleryInstallation, GalleryRoom } from '../shared/types';
import { moveWalkthrough, walkthroughObstaclesForFloor, walkthroughStaffObstacle, walkthroughStart } from '../client/lib/first-person';

function makeRoom(overrides: Partial<GalleryRoom> = {}): GalleryRoom {
  return {
    id: 'room-1', floorId: 'floor-1', name: 'Sala A', type: 'exhibition',
    x: 0, z: 0, width: 8, depth: 6, height: 3.2,
    wallColor: '#eee9dd', floorColor: '#b9b09f', exhibitionCapacity: 8, freeSlots: 8, position: 0,
    ...overrides,
  };
}

function makeFloor(rooms: GalleryRoom[] = [makeRoom()]): GalleryFloor {
  return {
    id: 'floor-1', playerPropertyId: 'property-1', level: 0, name: 'Piano terra',
    height: 3.2, width: 12, depth: 10, rooms,
  };
}

describe('visita della galleria in prima persona', () => {
  it('starts inside the reception near its entrance at a coherent eye height', () => {
    const floor = makeFloor([makeRoom({ type: 'reception', name: 'Reception' })]);
    const start = walkthroughStart(floor);
    expect(start.x).toBe(0);
    expect(start.z).toBeGreaterThan(0);
    expect(start.z).toBeLessThan(3);
    expect(start.eyeHeight).toBeGreaterThanOrEqual(1.35);
    expect(start.eyeHeight).toBeLessThanOrEqual(1.6);
  });

  it('moves freely inside a room and slides along a wall', () => {
    const floor = makeFloor();
    const moved = moveWalkthrough({ x: 0, z: 2.3 }, { x: 0, z: -0.5 }, floor, walkthroughObstaclesForFloor(floor, [], []));
    expect(moved.z).toBeCloseTo(1.8);
    const obstacles = walkthroughObstaclesForFloor(floor, [], []);
    const sliding = moveWalkthrough({ x: 0, z: -2.7 }, { x: 0.2, z: -0.2 }, floor, obstacles);
    expect(sliding.x).toBeCloseTo(0.2);
    expect(sliding.z).toBe(-2.7);
  });

  it('stops at solid walls but allows walking through the doorway', () => {
    const floor = makeFloor();
    const obstacles = walkthroughObstaclesForFloor(floor, [], []);
    let position = { x: 0, z: 0 };
    for (let step = 0; step < 60; step += 1) position = moveWalkthrough(position, { x: 0, z: -0.1 }, floor, obstacles);
    expect(position.z).toBeGreaterThanOrEqual(-2.73);
    expect(position.z).toBeLessThan(-2.5);

    const throughDoor = moveWalkthrough({ x: 0, z: 2.5 }, { x: 0, z: 1 }, floor, obstacles);
    expect(throughDoor.z).toBeCloseTo(3.5);
    const blockedByFrontWall = moveWalkthrough({ x: 2, z: 2.5 }, { x: 0, z: 1 }, floor, obstacles);
    expect(blockedByFrontWall.z).toBeGreaterThanOrEqual(2.5);
    expect(blockedByFrontWall.z).toBeLessThan(2.73);
  });

  it('collides with furniture and installations and respects floor boundaries', () => {
    const floor = makeFloor();
    const obstacle = { x: 0, z: 0, width: 2, depth: 1 };
    const blocked = moveWalkthrough({ x: 0, z: 1 }, { x: 0, z: -1 }, floor, [obstacle]);
    expect(blocked.x).toBe(0);
    expect(blocked.z).toBeGreaterThan(0.7);
    expect(blocked.z).toBeLessThan(1);
    const outside = moveWalkthrough({ x: 0, z: 4.8 }, { x: 0, z: 1 }, floor, []);
    expect(outside.z).toBeGreaterThan(4.8);
    expect(outside.z).toBeLessThanOrEqual(4.9);
  });

  it('converts room-local installations and staff positions into world obstacles', () => {
    const room = makeRoom({ id: 'reception', type: 'reception', x: 2, z: 1 });
    const floor = makeFloor([room]);
    const installation = {
      id: 'installation-1', playerPropertyId: 'property-1', floorLevel: 0, floorId: floor.id,
      roomId: room.id, x: 0.5, z: 0.25, width: 2, depth: 1,
    } as GalleryInstallation;
    const obstacles = walkthroughObstaclesForFloor(floor, [installation], []);
    expect(obstacles.some((item) => item.x === 2.5 && item.z === 1.25 && item.width === 2 && item.depth === 1)).toBe(true);
    expect(walkthroughStaffObstacle(room, 0.5, -0.5)).toEqual({ x: 2.5, z: 0.5, width: 0.5, depth: 0.5 });
  });
});
