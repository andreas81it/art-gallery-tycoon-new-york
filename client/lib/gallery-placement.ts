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

export function placementPosition(placement: ArtworkPlacement): { x: number; z: number } {
  const { room, slot } = placement;
  const ratio = (slot + 1) / (room.exhibitionCapacity + 1);
  return {
    x: room.x - room.width / 2 + room.width * ratio,
    z: room.z - room.depth / 2 + 0.22,
  };
}

export function planExhibitionCapacity(plan: GalleryPlan): number {
  return plan.floors.flatMap((floor) => floor.rooms).reduce((total, room) => total + room.exhibitionCapacity, 0);
}
