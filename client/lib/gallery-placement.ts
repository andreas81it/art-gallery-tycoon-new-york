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

export function placementPosition(placement: ArtworkPlacement): { x: number; z: number; rotationY: number } {
  const { room, slot } = placement;
  const capacity = Math.max(1, room.exhibitionCapacity);
  const perWall = Math.max(1, Math.ceil(capacity / 4));
  const wall = Math.min(3, Math.floor(slot / perWall));
  const indexOnWall = slot - wall * perWall;
  const countOnWall = Math.max(1, Math.min(perWall, capacity - wall * perWall));
  const t = (indexOnWall + 1) / (countOnWall + 1);
  const inset = 0.3;
  const halfW = Math.max(0.5, room.width / 2 - inset);
  const halfD = Math.max(0.5, room.depth / 2 - inset);
  if (wall === 0) return { x: room.x - halfW + 2 * halfW * t, z: room.z - halfD, rotationY: 0 };
  if (wall === 1) return { x: room.x + halfW, z: room.z - halfD + 2 * halfD * t, rotationY: -Math.PI / 2 };
  if (wall === 2) return { x: room.x + halfW - 2 * halfW * t, z: room.z + halfD, rotationY: Math.PI };
  return { x: room.x - halfW, z: room.z + halfD - 2 * halfD * t, rotationY: Math.PI / 2 };
}

export function planExhibitionCapacity(plan: GalleryPlan): number {
  return plan.floors.flatMap((floor) => floor.rooms).reduce((total, room) => total + room.exhibitionCapacity, 0);
}
