import type { ArtworkPlacement, GalleryFloor, GalleryInstallation, GalleryRoom } from '../../shared/types';
import { doorWidthFor, placementPosition, renderWallHeight } from './gallery-placement';

export interface WalkthroughPosition {
  x: number;
  z: number;
}

export interface WalkthroughObstacle {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface WalkthroughStart extends WalkthroughPosition {
  eyeHeight: number;
}

const WALL_HALF_THICKNESS = 0.06;
const PLAYER_RADIUS = 0.22;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function circleIntersectsBox(x: number, z: number, obstacle: WalkthroughObstacle, radius: number): boolean {
  const nearestX = clamp(x, obstacle.x - obstacle.width / 2, obstacle.x + obstacle.width / 2);
  const nearestZ = clamp(z, obstacle.z - obstacle.depth / 2, obstacle.z + obstacle.depth / 2);
  const dx = x - nearestX;
  const dz = z - nearestZ;
  return dx * dx + dz * dz < radius * radius;
}

function wallObstacles(room: GalleryRoom): WalkthroughObstacle[] {
  const minX = room.x - room.width / 2;
  const maxX = room.x + room.width / 2;
  const minZ = room.z - room.depth / 2;
  const maxZ = room.z + room.depth / 2;
  const doorWidth = doorWidthFor(room);
  const segmentWidth = Math.max(0.1, (room.width - doorWidth) / 2);
  return [
    { x: room.x, z: minZ, width: room.width, depth: WALL_HALF_THICKNESS * 2 },
    { x: minX, z: room.z, width: WALL_HALF_THICKNESS * 2, depth: room.depth },
    { x: maxX, z: room.z, width: WALL_HALF_THICKNESS * 2, depth: room.depth },
    { x: minX + segmentWidth / 2, z: maxZ, width: segmentWidth, depth: WALL_HALF_THICKNESS * 2 },
    { x: maxX - segmentWidth / 2, z: maxZ, width: segmentWidth, depth: WALL_HALF_THICKNESS * 2 },
  ];
}

function furnitureObstacles(room: GalleryRoom): WalkthroughObstacle[] {
  const local: WalkthroughObstacle[] = [];
  if (room.type === 'reception') {
    local.push({ x: 0, z: room.depth * 0.2, width: Math.min(2.4, room.width * 0.55), depth: 0.72 });
    local.push({ x: 0, z: -room.depth * 0.15, width: Math.min(2, room.width * 0.45), depth: 0.65 });
  } else if (room.type === 'office' || room.type === 'meeting') {
    local.push({ x: 0, z: 0, width: Math.min(2, room.width * 0.6), depth: 0.85 });
  } else if (room.type === 'storage' || room.type === 'archive') {
    const shelfX = room.width / 2 - 0.28;
    local.push({ x: -shelfX, z: 0, width: 0.45, depth: room.depth * 0.7 });
    local.push({ x: shelfX, z: 0, width: 0.45, depth: room.depth * 0.7 });
  } else if (room.type === 'restoration') {
    local.push({ x: 0, z: 0, width: Math.min(2.1, room.width * 0.65), depth: 1 });
  } else if (room.type === 'events') {
    for (let row = 0; row < 2; row += 1) {
      for (let column = -1; column <= 1; column += 1) {
        local.push({ x: column * 0.75, z: row * 0.85 - 0.4, width: 0.48, depth: 0.45 });
      }
    }
  }
  return local.map((obstacle) => ({ ...obstacle, x: obstacle.x + room.x, z: obstacle.z + room.z }));
}

export function walkthroughObstaclesForFloor(floor: GalleryFloor, installations: GalleryInstallation[], placements: ArtworkPlacement[]): WalkthroughObstacle[] {
  const obstacles = floor.rooms.flatMap((room) => [...wallObstacles(room), ...furnitureObstacles(room)]);
  for (const installation of installations) {
    if (installation.floorLevel !== floor.level || !installation.roomId) continue;
    const room = floor.rooms.find((item) => item.id === installation.roomId);
    if (!room) continue;
    obstacles.push({
      x: room.x + installation.x,
      z: room.z + installation.z,
      width: installation.width,
      depth: installation.depth,
    });
  }
  for (const placement of placements) {
    if (placement.floor.level !== floor.level || placement.artwork.category !== 'Scultura') continue;
    const roomPlacements = placements.filter((item) => item.room.id === placement.room.id);
    const index = Math.max(0, roomPlacements.findIndex((item) => item.artwork.id === placement.artwork.id));
    const point = placementPosition({ ...placement, slot: index }, roomPlacements.length);
    obstacles.push({ x: point.x, z: point.z, width: 0.85, depth: 0.85 });
  }
  return obstacles;
}

export function walkthroughStart(floor: GalleryFloor): WalkthroughStart {
  const room = floor.rooms.find((item) => item.type === 'reception') ?? floor.rooms.find((item) => item.type === 'exhibition') ?? floor.rooms[0];
  if (!room) return { x: 0, z: 0, eyeHeight: 1.6 };
  return {
    x: room.x,
    z: room.z + room.depth / 2 - Math.max(0.45, Math.min(0.7, room.depth * 0.12)),
    eyeHeight: Math.max(1.35, Math.min(1.6, renderWallHeight(room) - 0.25)),
  };
}

function collides(x: number, z: number, floor: GalleryFloor, obstacles: WalkthroughObstacle[], radius: number): boolean {
  if (Math.abs(x) > floor.width / 2 + 0.12 - radius || Math.abs(z) > floor.depth / 2 + 0.12 - radius) return true;
  return obstacles.some((obstacle) => circleIntersectsBox(x, z, obstacle, radius));
}

export function moveWalkthrough(
  position: WalkthroughPosition,
  delta: WalkthroughPosition,
  floor: GalleryFloor,
  obstacles: WalkthroughObstacle[],
  radius = PLAYER_RADIUS,
): WalkthroughPosition {
  const distance = Math.hypot(delta.x, delta.z);
  const steps = Math.max(1, Math.ceil(distance / Math.max(0.05, radius * 0.5)));
  const step = { x: delta.x / steps, z: delta.z / steps };
  const next = { x: position.x, z: position.z };
  for (let index = 0; index < steps; index += 1) {
    const candidateX = next.x + step.x;
    if (!collides(candidateX, next.z, floor, obstacles, radius)) next.x = candidateX;
    const candidateZ = next.z + step.z;
    if (!collides(next.x, candidateZ, floor, obstacles, radius)) next.z = candidateZ;
  }
  return next;
}

export function walkthroughStaffObstacle(room: GalleryRoom, x: number, z: number): WalkthroughObstacle {
  return { x: room.x + x, z: room.z + z, width: 0.5, depth: 0.5 };
}
