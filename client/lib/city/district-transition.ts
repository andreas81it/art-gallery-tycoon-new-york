import {
  CITY_DISTRICT_PROJECTIONS,
  CITY_ROUTING_BOUNDARY_LAT,
  CITY_ROUTING_DISTRICT_IDS,
  projectCityPoint,
  unprojectCityPoint,
  type CityDistrictData,
  type CityDistrictId,
} from '../../../shared/city';
import type { CityVehiclePosition, CityVehicleTelemetry, VehicleCatalogItem } from '../../../shared/vehicle';
import { RoadNetworkManager } from './road-network';
import { VehicleCollisionManager } from './vehicle-collisions';
import { createVehicleMotionState } from './vehicle-controller';

const collisionCache = new WeakMap<CityDistrictData, VehicleCollisionManager>();

function collisionsFor(district: CityDistrictData): VehicleCollisionManager {
  const cached = collisionCache.get(district);
  if (cached) return cached;
  const collisions = new VehicleCollisionManager(district, new RoadNetworkManager(district));
  collisionCache.set(district, collisions);
  return collisions;
}

export function vehicleDistrictTransition(
  telemetry: CityVehicleTelemetry,
  current: CityDistrictData,
  destination: CityDistrictData,
  specs: VehicleCatalogItem,
): CityVehiclePosition | null {
  if (!telemetry.driving || telemetry.districtId !== current.id) return null;
  if (!(CITY_ROUTING_DISTRICT_IDS as readonly string[]).includes(current.id)
    || !(CITY_ROUTING_DISTRICT_IDS as readonly string[]).includes(destination.id)
    || current.id === destination.id) return null;
  const geographic = unprojectCityPoint(telemetry, current.projection);
  const nextDistrict: CityDistrictId | null = current.id === 'soho' && geographic.lat <= CITY_ROUTING_BOUNDARY_LAT
    ? 'tribeca'
    : current.id === 'tribeca' && geographic.lat >= CITY_ROUTING_BOUNDARY_LAT
      ? 'soho'
      : null;
  if (nextDistrict !== destination.id) return null;
  const converted = projectCityPoint(geographic.lon, geographic.lat, CITY_DISTRICT_PROJECTIONS[destination.id]);
  const collisions = collisionsFor(destination);
  const candidate = createVehicleMotionState({ ...converted, heading: telemetry.heading, parked: false });
  if (collisions.validatePosition(candidate, specs) === null) {
    return { districtId: destination.id, ...converted, heading: telemetry.heading, parked: false };
  }
  const spawn = collisions.findSpawn(converted, specs);
  if (!spawn || Math.hypot(spawn.x - converted.x, spawn.z - converted.z) > 30) return null;
  const recovered = createVehicleMotionState({ ...spawn, parked: false });
  if (collisions.validatePosition(recovered, specs) !== null) return null;
  return { districtId: destination.id, x: spawn.x, z: spawn.z, heading: spawn.heading, parked: false };
}
