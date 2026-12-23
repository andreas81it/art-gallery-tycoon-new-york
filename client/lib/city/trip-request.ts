import type { CityDestination } from '../../../shared/city';

const STORAGE_KEY = 'agt-city-trip-request';

export interface CityTripRequest {
  appointmentId: string;
  destination: CityDestination;
}

export function requestCityTrip(value: CityTripRequest): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
}

export function consumeCityTripRequest(): CityTripRequest | null {
  const stored = sessionStorage.getItem(STORAGE_KEY);
  if (!stored) return null;
  sessionStorage.removeItem(STORAGE_KEY);
  try {
    const value = JSON.parse(stored) as Partial<CityTripRequest>;
    if (!value.appointmentId || !value.destination?.id || !value.destination.districtId) return null;
    return value as CityTripRequest;
  } catch {
    return null;
  }
}
