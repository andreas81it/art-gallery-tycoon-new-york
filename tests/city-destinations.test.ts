import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { CityDestination, CityDistrictData, CityIndex } from '../shared/city';
import type { Artist, Artwork, Auction, GalleryEvent, PlayerProperty, Property, Relationship } from '../shared/types';
import type { CityProfessionalDirectory } from '../client/lib/city/destinations';
import { buildProceduralInterior } from '../client/lib/city/interiors';
import { destinationsForDistrict, destinationKindForPoi } from '../client/lib/city/destinations';

const readJson = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T;

describe('city destinations and offline map assets', () => {
  it('maps cultural POIs and labels simulated property locations separately', () => {
    const data = readJson<CityDistrictData>('../public/data/city/soho.json');
    const property = {
      id: 'property-test',
      name: 'Galleria test',
      address: '123 Greene Street',
      neighborhood: 'SoHo',
      longitude: data.center[0],
      latitude: data.center[1],
      status: 'rented',
    } as Property;
    const destinations = destinationsForDistrict(data, [property]);
    const mappedProperty = destinations.find((item) => item.id === 'property:property-test');
    expect(mappedProperty).toMatchObject({ kind: 'property', simulated: true, status: 'rented', name: 'Galleria test' });
    expect(mappedProperty?.x).toBeCloseTo(0);
    expect(mappedProperty?.z).toBeCloseTo(0);
    expect(destinations.filter((item) => item.id.startsWith('osm:')).every((item) => !item.simulated)).toBe(true);
    expect(destinationKindForPoi({ kind: 'tourism:museum' } as CityDistrictData['pois'][number])).toBe('museum');
    expect(destinationKindForPoi({ kind: 'tourism:gallery' } as CityDistrictData['pois'][number])).toBe('gallery');
  });

  it('links professional destinations to real save entities and deterministic procedural locations', () => {
    const districts = (['chelsea', 'greenwich', 'soho', 'tribeca'] as const).map((id) => readJson<CityDistrictData>(`../public/data/city/${id}.json`));
    const data = districts.find((item) => item.id === 'soho')!;
    const property = {
      id: 'property-test', name: 'Galleria test', address: '123 Greene Street', neighborhood: 'SoHo',
      longitude: data.center[0], latitude: data.center[1], status: 'owned',
    } as Property;
    const playerProperty = { id: 'player-property-test', propertyId: property.id } as PlayerProperty;
    const relationship = {
      npcKey: 'collector:collector-test', npcType: 'collector', npcName: 'Collezionista Test', subtitle: 'Collezionista',
      affinity: 72, trust: 64, meetings: 3,
    } as Relationship;
    const directory: CityProfessionalDirectory = {
      artists: [{ id: 'artist-test', name: 'Artista Test' } as Artist],
      relationships: [relationship],
      auctions: [{ id: 'auction-test', status: 'active', endsWeek: 2, artwork: { title: 'Lotto Test', artistName: 'Artista Test' } } as Auction],
      events: [{ id: 'event-test', playerPropertyId: playerProperty.id, title: 'Vernissage Test', eventWeek: 1, status: 'planned' } as GalleryEvent],
      playerProperties: [playerProperty],
    };
    const destinations = districts.flatMap((district) => destinationsForDistrict(district, [property], directory));
    const owned = destinations.find((item) => item.id === 'property:property-test');
    expect(owned?.experience).toMatchObject({ type: 'owned_gallery', playerPropertyId: playerProperty.id, interior: 'gallery' });
    expect(destinations.find((item) => item.id === 'artist:artist-test')?.experience).toMatchObject({ type: 'artist_studio', npcKey: 'artist:artist-test' });
    expect(destinations.find((item) => item.id === 'artist:artist-test')?.entityId).toBe('artist-test');
    expect(destinations.find((item) => item.id === 'artist:artist-test')?.districtId).toBe('tribeca');
    expect(destinations.find((item) => item.id === 'collector:collector-test')?.experience).toMatchObject({ type: 'collector', npcKey: relationship.npcKey });
    expect(destinations.find((item) => item.id === 'collector:collector-test')?.districtId).toBe('chelsea');
    expect(destinations.find((item) => item.id === 'auction:auction-test')?.entityId).toBe('auction-test');
    expect(destinations.find((item) => item.id === 'auction:auction-test')?.districtId).toBe('soho');
    const event = destinations.find((item) => item.id === 'event:event-test');
    expect(event).toMatchObject({ districtId: 'soho', entityId: 'event-test', lon: property.longitude, lat: property.latitude });
    expect(event?.experience).toMatchObject({ type: 'event', playerPropertyId: playerProperty.id });
    const artist = destinations.find((item) => item.id === 'artist:artist-test')!;
    const repeated = destinationsForDistrict(districts.find((item) => item.id === artist.districtId)!, [property], directory).find((item) => item.id === artist.id)!;
    expect(repeated).toMatchObject({ x: artist.x, z: artist.z, lon: artist.lon, lat: artist.lat, simulated: true });
    expect(destinations.filter((item) => item.id === 'artist:artist-test')).toHaveLength(1);
    expect(destinations.some((item) => item.id === `restoration:${data.id}`)).toBe(true);
    expect(destinations.some((item) => item.id === `meeting:${data.id}`)).toBe(true);
    const greenwich = districts.find((district) => district.id === 'greenwich')!;
    const greenwichDestinations = destinationsForDistrict(greenwich, [property], directory);
    expect(greenwichDestinations.some((item) => item.id === 'restoration:greenwich')).toBe(true);
    expect(greenwichDestinations.some((item) => item.id === 'meeting:greenwich')).toBe(true);
    expect(greenwichDestinations.some((item) => item.id.startsWith('osm:') && !item.simulated)).toBe(true);
    expect(greenwichDestinations.filter((item) => /^(artist|collector|auction):/.test(item.id))).toHaveLength(0);
    const longNameDestinations = districts.flatMap((district) => destinationsForDistrict(district, [property], { ...directory, artists: [{ id: 'long-artist', name: 'A'.repeat(240) } as Artist] }));
    const longArtist = longNameDestinations.find((item) => item.id === 'artist:long-artist')!;
    expect(longArtist.name).toHaveLength(180);
    expect(longArtist.address.length).toBeLessThanOrEqual(240);
    expect(longArtist.description.length).toBeLessThanOrEqual(1000);
  });

  it('builds procedural interior view-models without mixing decorative and real artworks', () => {
    const destination = {
      id: 'artist:artist-test', districtId: 'soho', name: 'Studio Test', kind: 'studio', kindLabel: 'Studio',
      lon: -74, lat: 40.7, x: 0, z: 0, address: 'Simulated', description: '', simulated: true,
    } as CityDestination;
    const decorative = buildProceduralInterior(destination, 'studio', [], { decorative: true, occupantName: 'Artista Test', occupantRole: 'Artista' });
    expect(decorative.decorative).toBe(true);
    expect(decorative.placements).toHaveLength(4);
    expect(decorative.plan.staff?.[0]).toMatchObject({ name: 'Artista Test', role: 'Artista' });
    expect(decorative.placements.every((placement) => placement.artwork.id.startsWith('decorative:') && placement.artwork.currentValue === 0 && placement.artwork.askingPrice === null)).toBe(true);
    const real = { id: 'artwork-real', title: 'Opera reale', currentValue: 5000 } as Artwork;
    const studio = buildProceduralInterior(destination, 'studio', [real]);
    expect(studio.decorative).toBe(false);
    expect(studio.placements.map((placement) => placement.artwork.id)).toEqual(['artwork-real']);
    expect(studio.plan.playerProperty.paidAmount).toBe(0);
    expect(studio.plan.playerProperty.monthlyObligation).toBe(0);
  });

  it('keeps both MapLibre styles free of live tile and commercial map URLs', () => {
    const fallback = readFileSync(new URL('../client/lib/map-style.ts', import.meta.url), 'utf8');
    const city = readFileSync(new URL('../client/lib/city/map-style.ts', import.meta.url), 'utf8');
    for (const source of [fallback, city]) {
      expect(source).not.toContain('tile.openstreetmap.org');
      expect(source).not.toContain('https://');
      expect(source).not.toContain('mapbox');
      expect(source).not.toContain('google');
    }
  });

  it('matches index counts and deduplicates overview features by OSM ID', () => {
    const index = readJson<CityIndex>('../public/data/city/index.json');
    for (const summary of index.districts) {
      const data = readJson<CityDistrictData>(`../public/data/city/${summary.id}.json`);
      expect(summary.counts).toEqual(data.counts);
    }
    const overview = readJson<{ features: { properties: Record<string, string | number> }[] }>('../public/data/city/overview.geojson');
    const keys = overview.features.filter((feature) => feature.properties.kind !== 'district').map((feature) => `${feature.properties.kind}:${feature.properties.osmId}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(overview.features.length).toBeGreaterThan(9000);
  });
});
