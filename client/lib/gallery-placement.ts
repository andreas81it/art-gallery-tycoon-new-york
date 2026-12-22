import type { Artwork, ArtworkPlacement, GalleryPlan } from '../../shared/types';

export type FloorSelection = number | 'all';

export function buildArtworkPlacements(plan: GalleryPlan, artworks: Artwork[], selectedFloor: FloorSelection): ArtworkPlacement[] {
  const slots = plan.floors.flatMap((floor) => floor.rooms
    .filter((room) => room.exhibitionCapacity > 0)
    .sort((a, b) => a.position - b.position)
    .flatMap((room) => Array.from({ length: room.exhibitionCapacity }, (_, slot) => ({ floor, room, slot }))));
  return artworks.slice(0, Math.min(48, slots.length)).map((artwork, index) => ({
    artwork,
    floor: slots[index].floor,
    room: slots[index].room,
    slot: slots[index].slot,
  })).filter((placement) => selectedFloor === 'all' || placement.floor.level === selectedFloor);
}

export interface PlacementPoint {
  x: number;
  z: number;
  rotationY: number;
  wallLength: number;
  itemsOnWall: number;
}

export function doorWidthFor(room: { width: number }): number {
  return Math.min(0.9, room.width * 0.3);
}

export function placementPosition(placement: ArtworkPlacement, totalInRoom?: number): PlacementPoint {
  const { room, slot } = placement;
  const count = Math.max(1, totalInRoom ?? room.exhibitionCapacity);
  const perWall = Math.max(1, Math.ceil(count / 4));
  const wall = Math.min(3, Math.floor(slot / perWall));
  const indexOnWall = slot - wall * perWall;
  const itemsOnWall = Math.max(1, Math.min(perWall, count - wall * perWall));
  const t = (indexOnWall + 1) / (itemsOnWall + 1);
  const inset = 0.3;
  const halfW = Math.max(0.5, room.width / 2 - inset);
  const halfD = Math.max(0.5, room.depth / 2 - inset);
  const wallLength = wall === 0 || wall === 2 ? room.width : room.depth;
  if (wall === 0) return { x: room.x - halfW + 2 * halfW * t, z: room.z - halfD, rotationY: 0, wallLength, itemsOnWall };
  if (wall === 1) return { x: room.x + halfW, z: room.z - halfD + 2 * halfD * t, rotationY: -Math.PI / 2, wallLength, itemsOnWall };
  if (wall === 2) {
    const doorHalf = doorWidthFor(room) / 2 + 0.3;
    const usableHalf = Math.max(0.35, halfW - doorHalf);
    const side = indexOnWall % 2;
    const sideIndex = Math.floor(indexOnWall / 2);
    const sideCount = Math.max(1, Math.ceil(itemsOnWall / 2));
    const localT = (sideIndex + 1) / (sideCount + 1);
    const offset = doorHalf + usableHalf * localT;
    return { x: side === 0 ? room.x + offset : room.x - offset, z: room.z + halfD, rotationY: Math.PI, wallLength, itemsOnWall };
  }
  return { x: room.x - halfW, z: room.z + halfD - 2 * halfD * t, rotationY: Math.PI / 2, wallLength, itemsOnWall };
}

export function planExhibitionCapacity(plan: GalleryPlan): number {
  return plan.floors.flatMap((floor) => floor.rooms).reduce((total, room) => total + room.exhibitionCapacity, 0);
}

export function artworkRealSize(artwork: Pick<Artwork, 'width' | 'height'>): { width: number; height: number } {
  const normalize = (value: number): number => {
    let dimension = Number(value);
    if (!Number.isFinite(dimension) || dimension <= 0) return 1;
    for (let step = 0; step < 3 && dimension > 4; step += 1) dimension /= 100;
    return Math.min(4, Math.max(0.05, dimension));
  };
  return { width: normalize(artwork.width), height: normalize(artwork.height) };
}

export function artworkSpaceCost(artwork: Pick<Artwork, 'width' | 'height'>): number {
  const size = artworkRealSize(artwork);
  const area = Math.max(0.2, size.width * size.height);
  if (area <= 2) return 1;
  if (area <= 5) return 2;
  return 3;
}

export const GALLERY_VERTICAL_SCALE = 0.6;

export function renderWallHeight(room: { height: number }): number {
  const height = Number(room.height);
  const base = !Number.isFinite(height) || height <= 0 ? 3.2 : height;
  return Math.max(1.9, Math.min(base, 3.6) * GALLERY_VERTICAL_SCALE);
}
