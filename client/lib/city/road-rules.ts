import type { CityRoad } from '../../../shared/city';
import type { CityRoadEdge } from './road-network';

const ROAD_WIDTH: Record<string, number> = {
  motorway: 19,
  motorway_link: 13,
  trunk: 17,
  trunk_link: 12,
  primary: 14,
  primary_link: 11,
  secondary: 11,
  secondary_link: 9,
  tertiary: 9,
  tertiary_link: 8,
  residential: 8,
  unclassified: 8,
  living_street: 6,
  service: 5,
  pedestrian: 4,
};

const NON_DRIVING_HIGHWAYS = new Set(['footway', 'cycleway', 'path', 'steps', 'pedestrian', 'elevator', 'construction', 'proposed']);
const RESTRICTED_ACCESS = new Set(['private', 'no', 'restricted', 'permit']);
const NON_DRIVING_SERVICES = new Set(['emergency_access', 'driveway']);

export function cityRoadWidth(highway: string): number {
  return ROAD_WIDTH[highway] ?? 7;
}

export function isDriveableRoad(road: Pick<CityRoad, 'highway' | 'access' | 'service' | 'tunnel'>): boolean {
  return !NON_DRIVING_HIGHWAYS.has(road.highway)
    && !RESTRICTED_ACCESS.has(road.access)
    && !NON_DRIVING_SERVICES.has(road.service)
    && !road.tunnel;
}

export function isDriveableEdge(edge: CityRoadEdge): boolean {
  return isDriveableRoad(edge);
}
