export const CITY_DISTRICT_IDS = ['chelsea', 'soho', 'tribeca', 'greenwich'] as const;
export type CityDistrictId = typeof CITY_DISTRICT_IDS[number];
export const CITY_ROUTING_DISTRICT_IDS = ['chelsea', 'greenwich', 'soho', 'tribeca'] as const;
export const CITY_ROUTING_BOUNDARY_LAT = 40.7185;
export type CityRoutingDistrictId = typeof CITY_ROUTING_DISTRICT_IDS[number];
export const CITY_DISTRICT_NAMES: Record<CityDistrictId, string> = {
  chelsea: 'Chelsea',
  soho: 'SoHo',
  tribeca: 'Tribeca',
  greenwich: 'Greenwich Village',
};
export const CITY_DISTRICT_BOUNDARIES = [
  { north: 'chelsea', south: 'greenwich', latitude: 40.7395 },
  { north: 'greenwich', south: 'soho', latitude: 40.7295 },
  { north: 'soho', south: 'tribeca', latitude: 40.7185 },
] as const;

export function cityDistrictTransitionForLatitude(districtId: CityDistrictId, latitude: number): CityDistrictId | null {
  for (const boundary of CITY_DISTRICT_BOUNDARIES) {
    if (districtId === boundary.north && latitude <= boundary.latitude) return boundary.south;
    if (districtId === boundary.south && latitude >= boundary.latitude) return boundary.north;
  }
  return null;
}

export type CityNode = [id: number, x: number, z: number, lon: number, lat: number];

export interface CityRoad {
  id: number;
  name: string;
  highway: string;
  nodes: number[];
  oneway: -1 | 0 | 1;
  access: string;
  lanes: number;
  maxspeed: number | null;
  service: string;
  bridge: string;
  tunnel: string;
  layer: number;
}

export interface CityBuilding {
  id: number;
  nodes: number[];
  kind: string;
  name: string;
  height: number;
  levels: number;
  roof: string;
  material: string;
  color: string;
}

export interface CityArea {
  id: number;
  kind: 'water' | 'park' | 'grass' | 'pitch';
  name: string;
  nodes: number[];
}

export interface CityPoi {
  id: string;
  name: string;
  kind: string;
  lon: number;
  lat: number;
  x: number;
  z: number;
  address: string;
}

export interface CityProjection {
  referenceLon: number;
  referenceLat: number;
  metersPerDegreeLon: number;
  metersPerDegreeLat: number;
}

export const CITY_DISTRICT_PROJECTIONS: Record<CityDistrictId, CityProjection> = {
  chelsea: { referenceLon: -74.0014, referenceLat: 40.7465, metersPerDegreeLon: 84336.573, metersPerDegreeLat: 110540 },
  soho: { referenceLon: -74.003, referenceLat: 40.7233, metersPerDegreeLon: 84365.987, metersPerDegreeLat: 110540 },
  tribeca: { referenceLon: -74.0086, referenceLat: 40.7163, metersPerDegreeLon: 84374.859, metersPerDegreeLat: 110540 },
  greenwich: { referenceLon: -74.003, referenceLat: 40.7345, metersPerDegreeLon: 84351.789, metersPerDegreeLat: 110540 },
};

export interface CityDistrictSource {
  name: 'OpenStreetMap';
  copyright: string;
  license: 'ODbL 1.0';
  service: string;
  osmTimestamp: string | null;
  generatedAt: string;
  query: string;
}

export interface CityDistrictData {
  version: 1;
  id: CityDistrictId;
  name: string;
  bounds: [south: number, west: number, north: number, east: number];
  center: [lon: number, lat: number];
  projection: CityProjection;
  source: CityDistrictSource;
  counts: {
    nodes: number;
    roads: number;
    buildings: number;
    areas: number;
    pois: number;
  };
  nodes: CityNode[];
  roads: CityRoad[];
  buildings: CityBuilding[];
  areas: CityArea[];
  pois: CityPoi[];
}

export type CityRoadNetworkData = Pick<CityDistrictData, 'nodes' | 'roads'>;

export interface CityRoutingData extends CityRoadNetworkData {
  version: 1;
  districtIds: CityRoutingDistrictId[];
  bounds: CityDistrictData['bounds'];
  projection: CityProjection;
  nodeDistricts: Record<string, CityDistrictId>;
  source: CityDistrictSource;
  counts: {
    nodes: number;
    roads: number;
    sharedNodes: number;
    sharedRoads: number;
    sharedRoadPairs?: Record<string, number>;
  };
}

export interface CityDistrictSummary {
  id: CityDistrictId;
  name: string;
  bounds: CityDistrictData['bounds'];
  center: CityDistrictData['center'];
  counts: CityDistrictData['counts'];
  source: CityDistrictSource;
  url: string;
}

export interface CityIndex {
  version: 1;
  generatedAt: string;
  attribution: string;
  districts: CityDistrictSummary[];
}

export type CityDestinationKind = 'property' | 'gallery' | 'museum' | 'theatre' | 'arts_centre' | 'artwork' | 'attraction' | 'shop' | 'studio' | 'collector' | 'auction' | 'event' | 'restoration' | 'meeting' | 'other';

export const CITY_APPOINTMENT_KINDS = ['artist_meeting', 'collector_visit', 'private_viewing', 'meeting', 'negotiation', 'studio_visit', 'gallery_visit', 'auction', 'fair', 'vernissage', 'critic_meeting', 'museum_visit'] as const;
export type CityAppointmentKind = typeof CITY_APPOINTMENT_KINDS[number];

export const CITY_EXPERIENCE_TYPES = ['owned_gallery', 'artist_studio', 'collector', 'auction', 'event', 'museum', 'gallery', 'venue', 'restoration', 'meeting'] as const;
export type CityExperienceType = typeof CITY_EXPERIENCE_TYPES[number];

export const CITY_INTERIOR_TYPES = ['gallery', 'studio', 'collector', 'auction', 'event', 'museum', 'restoration', 'meeting'] as const;
export type CityInteriorType = typeof CITY_INTERIOR_TYPES[number];

export interface CityDestinationExperience {
  type: CityExperienceType;
  interior: CityInteriorType | null;
  entryLabel: string;
  appointmentKind?: CityAppointmentKind;
  npcKey?: string;
  playerPropertyId?: string;
}

export interface CityDestination {
  id: string;
  districtId: CityDistrictId;
  name: string;
  kind: CityDestinationKind;
  kindLabel: string;
  lon: number;
  lat: number;
  x: number;
  z: number;
  address: string;
  description: string;
  simulated: boolean;
  entityId?: string;
  status?: string;
  experience?: CityDestinationExperience;
}

export type CityCameraMode = 'top' | 'isometric' | 'free' | 'cinematic' | 'chase' | 'cockpit';

export interface CityRenderStats {
  buildings: number;
  roads: number;
  destinations: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
}

export interface CityPoint {
  x: number;
  z: number;
}

export function projectCityPoint(lon: number, lat: number, projection: CityProjection): CityPoint {
  return {
    x: (lon - projection.referenceLon) * projection.metersPerDegreeLon,
    z: (projection.referenceLat - lat) * projection.metersPerDegreeLat,
  };
}

export function unprojectCityPoint(point: CityPoint, projection: CityProjection): { lon: number; lat: number } {
  return {
    lon: projection.referenceLon + point.x / projection.metersPerDegreeLon,
    lat: projection.referenceLat - point.z / projection.metersPerDegreeLat,
  };
}

export function convertCityPoint(point: CityPoint, from: CityProjection, to: CityProjection): CityPoint {
  const geographic = unprojectCityPoint(point, from);
  return projectCityPoint(geographic.lon, geographic.lat, to);
}

export function cityDistrictContains(district: Pick<CityDistrictData, 'bounds'>, lon: number, lat: number, margin = 0): boolean {
  const [south, west, north, east] = district.bounds;
  return lat >= south - margin && lat <= north + margin && lon >= west - margin && lon <= east + margin;
}

export const CITY_CAMERA_LABELS: Record<CityCameraMode, string> = {
  top: 'Dall’alto',
  isometric: 'Isometrica',
  free: 'Libera',
  cinematic: 'Cinematografica',
  chase: 'Terza persona',
  cockpit: 'Abitacolo',
};

export const CITY_DESTINATION_LABELS: Record<CityDestinationKind, string> = {
  property: 'Immobile / galleria',
  gallery: 'Galleria d’arte',
  museum: 'Museo',
  theatre: 'Teatro',
  arts_centre: 'Centro arti',
  artwork: 'Opera pubblica',
  attraction: 'Luogo culturale',
  shop: 'Spazio d’arte',
  studio: 'Studio d’artista',
  collector: 'Collezione privata',
  auction: 'Casa d’aste',
  event: 'Evento culturale',
  restoration: 'Laboratorio di restauro',
  meeting: 'Spazio per incontri',
  other: 'Destinazione',
};
