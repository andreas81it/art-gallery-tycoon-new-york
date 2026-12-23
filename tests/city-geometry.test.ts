import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { CityDistrictData } from '../shared/city';
import { generateCityGeometry, disposeCityGeometry } from '../client/lib/city/city-geometry';
import { destinationsForDistrict } from '../client/lib/city/destinations';

const data = JSON.parse(readFileSync(new URL('../public/data/city/soho.json', import.meta.url), 'utf8')) as CityDistrictData;

describe('procedural city geometry', () => {
  it('builds a batched district with real footprints, roads and interactive destination instances', () => {
    const destinations = destinationsForDistrict(data, []);
    const result = generateCityGeometry(data, destinations, 'medium');
    expect(result.group.children.length).toBeGreaterThan(8);
    expect(result.markerMeshes).toHaveLength(2);
    expect(result.destinationIds).toHaveLength(destinations.length);
    expect(result.triangles).toBeGreaterThan(10000);
    expect(result.bounds.maxX).toBeGreaterThan(result.bounds.minX);
    expect(result.group.getObjectByName(`city-${data.id}`)).toBeDefined();
    disposeCityGeometry(result.group);
  });

  it('reduces geometric detail at lower quality without changing destination data', () => {
    const destinations = destinationsForDistrict(data, []);
    const high = generateCityGeometry(data, destinations, 'high');
    const low = generateCityGeometry(data, destinations, 'low');
    expect(low.triangles).toBeLessThan(high.triangles);
    expect(low.destinationIds).toEqual(high.destinationIds);
    disposeCityGeometry(high.group);
    disposeCityGeometry(low.group);
  });
});
