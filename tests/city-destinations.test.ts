import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { CityDistrictData, CityIndex } from '../shared/city';
import type { Property } from '../shared/types';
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
