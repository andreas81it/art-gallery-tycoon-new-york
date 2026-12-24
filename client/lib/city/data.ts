import type { CityDistrictData, CityDistrictId, CityIndex, CityRoutingData } from '../../../shared/city';

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Dataset città non disponibile (${response.status})`);
  return response.json() as Promise<T>;
}

let indexPromise: Promise<CityIndex> | null = null;
let routingPromise: Promise<CityRoutingData> | null = null;
const districtPromises = new Map<CityDistrictId, Promise<CityDistrictData>>();

export function loadCityIndex(): Promise<CityIndex> {
  if (!indexPromise) {
    indexPromise = fetchJson<CityIndex>('/data/city/index.json').catch((error) => {
      indexPromise = null;
      throw error;
    });
  }
  return indexPromise;
}

export function loadCityRouting(): Promise<CityRoutingData> {
  if (!routingPromise) {
    routingPromise = fetchJson<CityRoutingData>('/data/city/routing.json').catch((error) => {
      routingPromise = null;
      throw error;
    });
  }
  return routingPromise;
}

export function loadCityDistrict(id: CityDistrictId): Promise<CityDistrictData> {
  const existing = districtPromises.get(id);
  if (existing) return existing;
  const promise = fetchJson<CityDistrictData>(`/data/city/${id}.json`).catch((error) => {
    districtPromises.delete(id);
    throw error;
  });
  districtPromises.set(id, promise);
  return promise;
}
