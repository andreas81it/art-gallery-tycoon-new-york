import { describe, expect, it } from 'vitest';
import type { Artwork, GalleryPlan } from '../shared/types';
import { buildArtworkPlacements, planExhibitionCapacity } from '../client/lib/gallery-placement';

const plan = {
  floors: [
    { id: 'floor-0', level: 0, rooms: [{ id: 'room-0', position: 0, exhibitionCapacity: 1, x: 0, z: 0, width: 5, depth: 5 }] },
    { id: 'floor-1', level: 1, rooms: [{ id: 'room-1', position: 1, exhibitionCapacity: 1, x: 0, z: 0, width: 5, depth: 5 }] },
  ],
} as GalleryPlan;
const artworks = [{ id: 'artwork-a' }, { id: 'artwork-b' }] as Artwork[];

describe('gallery artwork placement', () => {
  it('keeps room assignments stable when isolating a floor', () => {
    const all = buildArtworkPlacements(plan, artworks, 'all');
    expect(all.map((placement) => placement.room.id)).toEqual(['room-0', 'room-1']);
    const upper = buildArtworkPlacements(plan, artworks, 1);
    expect(upper).toHaveLength(1);
    expect(upper[0]).toEqual(all[1]);
    expect(upper[0].artwork.id).toBe('artwork-b');
    expect(planExhibitionCapacity(plan)).toBe(2);
  });
});
