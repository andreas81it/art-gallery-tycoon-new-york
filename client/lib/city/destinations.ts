import {
  CITY_DESTINATION_LABELS,
  cityDistrictContains,
  projectCityPoint,
  type CityDestination,
  type CityDestinationKind,
  type CityDistrictData,
  type CityPoi,
} from '../../../shared/city';
import type { Property } from '../../../shared/types';

export function destinationKindForPoi(poi: CityPoi): CityDestinationKind {
  if (poi.kind === 'tourism:museum') return 'museum';
  if (poi.kind === 'tourism:gallery' || poi.kind === 'shop:gallery') return 'gallery';
  if (poi.kind === 'amenity:theatre') return 'theatre';
  if (poi.kind === 'amenity:arts_centre') return 'arts_centre';
  if (poi.kind === 'tourism:artwork') return 'artwork';
  if (poi.kind === 'tourism:attraction') return 'attraction';
  if (poi.kind === 'shop:art') return 'shop';
  return 'other';
}

function poiDescription(kind: CityDestinationKind): string {
  if (kind === 'gallery') return 'Galleria o spazio espositivo reale presente nei dati OpenStreetMap. La visita interna e le attività commerciali saranno integrate nelle fasi successive.';
  if (kind === 'museum') return 'Istituzione culturale reale presente nei dati OpenStreetMap. La visita interna e gli eventuali prestiti sono fuori dal perimetro della Fase 1.';
  return 'Destinazione culturale reale presente nei dati OpenStreetMap. Selezionandola puoi esplorarne la posizione e il relativo accesso stradale.';
}

export function destinationsForDistrict(data: CityDistrictData, properties: Property[]): CityDestination[] {
  const destinations: CityDestination[] = data.pois.map((poi) => {
    const kind = destinationKindForPoi(poi);
    return {
      id: `osm:${poi.id}`,
      districtId: data.id,
      name: poi.name,
      kind,
      kindLabel: CITY_DESTINATION_LABELS[kind],
      lon: poi.lon,
      lat: poi.lat,
      x: poi.x,
      z: poi.z,
      address: poi.address,
      description: poiDescription(kind),
      simulated: false,
    };
  });
  for (const property of properties) {
    if (!cityDistrictContains(data, property.longitude, property.latitude, 0.001)) continue;
    const point = projectCityPoint(property.longitude, property.latitude, data.projection);
    const owned = property.status === 'owned' || property.status === 'rented';
    destinations.push({
      id: `property:${property.id}`,
      districtId: data.id,
      name: property.name,
      kind: 'property',
      kindLabel: owned ? 'La tua galleria' : 'Immobile simulato',
      lon: property.longitude,
      lat: property.latitude,
      x: point.x,
      z: point.z,
      address: property.address,
      description: owned
        ? 'Sede collegata al tuo salvataggio. Il viewer della galleria resta disponibile dal modulo La mia galleria 3D.'
        : 'Posizione reale di riferimento con indirizzo, prezzo e disponibilità simulati dal mondo di gioco.',
      simulated: true,
      entityId: property.id,
      status: property.status,
    });
  }
  return destinations.sort((a, b) => {
    if (a.kind === 'property' && b.kind !== 'property') return -1;
    if (b.kind === 'property' && a.kind !== 'property') return 1;
    return a.name.localeCompare(b.name);
  });
}
