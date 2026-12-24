import {
  CITY_DESTINATION_LABELS,
  cityDistrictContains,
  projectCityPoint,
  type CityDestination,
  type CityDestinationExperience,
  type CityDestinationKind,
  type CityDistrictData,
  type CityDistrictId,
  type CityPoi,
} from '../../../shared/city';
import { hashString } from '../../../shared/rng';
import type { Artist, Auction, GalleryEvent, PlayerProperty, Property, Relationship } from '../../../shared/types';

export interface CityProfessionalDirectory {
  artists: Artist[];
  relationships: Relationship[];
  auctions: Auction[];
  events: GalleryEvent[];
  playerProperties: PlayerProperty[];
}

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
  if (kind === 'gallery') return 'Galleria o spazio espositivo presente nei dati OpenStreetMap. L’interno 3D è una ricostruzione procedurale indicativa, non la planimetria reale; non vengono simulati acquisti o effetti economici.';
  if (kind === 'museum') return 'Istituzione culturale presente nei dati OpenStreetMap. Puoi esplorare un interno procedurale indicativo e pianificare una visita in agenda; collezioni, prestiti ed effetti economici reali non sono simulati.';
  if (kind === 'theatre' || kind === 'arts_centre') return 'Venue culturale reale nei dati OpenStreetMap. Lo spazio interno è procedurale e indicativo; puoi pianificare un appuntamento senza generare un evento o un report inesistente.';
  return 'Destinazione culturale presente nei dati OpenStreetMap. Selezionandola puoi esplorarne la posizione e il relativo accesso stradale.';
}

function poiExperience(kind: CityDestinationKind): CityDestinationExperience | undefined {
  if (kind === 'gallery' || kind === 'shop') return { type: 'gallery', interior: 'gallery', entryLabel: 'Esplora lo spazio espositivo', appointmentKind: 'gallery_visit' };
  if (kind === 'museum') return { type: 'museum', interior: 'museum', entryLabel: 'Esplora il museo', appointmentKind: 'museum_visit' };
  if (kind === 'theatre' || kind === 'arts_centre') return { type: 'venue', interior: 'event', entryLabel: 'Esplora lo spazio evento', appointmentKind: kind === 'theatre' ? 'vernissage' : 'fair' };
  return undefined;
}

const PROFESSIONAL_DISTRICT_IDS = ['chelsea', 'soho', 'tribeca'] as const;

function districtForKey(key: string): CityDistrictId {
  return PROFESSIONAL_DISTRICT_IDS[hashString(key) % PROFESSIONAL_DISTRICT_IDS.length];
}

function simulatedPoint(data: CityDistrictData, key: string): Pick<CityDestination, 'lon' | 'lat' | 'x' | 'z' | 'address'> {
  const nodes = new Map(data.nodes.map((node) => [node[0], node]));
  const buildings = data.buildings.filter((building) => building.nodes.length >= 3);
  if (buildings.length > 0) {
    const building = buildings[hashString(`${key}:building`) % buildings.length];
    const points = building.nodes.map((id) => nodes.get(id)).filter((node) => node !== undefined);
    if (points.length > 0) {
      const count = points.length;
      return {
        lon: points.reduce((total, node) => total + node[3], 0) / count,
        lat: points.reduce((total, node) => total + node[4], 0) / count,
        x: points.reduce((total, node) => total + node[1], 0) / count,
        z: points.reduce((total, node) => total + node[2], 0) / count,
        address: `${building.name || 'Edificio OSM'} · posizione di gioco simulata`.slice(0, 240),
      };
    }
  }
  const point = projectCityPoint(data.center[0], data.center[1], data.projection);
  return { lon: data.center[0], lat: data.center[1], x: point.x, z: point.z, address: `${data.name} · posizione di gioco simulata`.slice(0, 240) };
}

interface ProfessionalSeed {
  id: string;
  name: string;
  kind: CityDestinationKind;
  kindLabel: string;
  description: string;
  entityId?: string;
  status?: string;
  experience: CityDestinationExperience;
}

function professionalDestination(data: CityDistrictData, seed: ProfessionalSeed): CityDestination {
  return {
    id: seed.id,
    districtId: data.id,
    name: seed.name.slice(0, 180),
    kind: seed.kind,
    kindLabel: seed.kindLabel,
    ...simulatedPoint(data, seed.id),
    description: seed.description.slice(0, 1000),
    simulated: true,
    entityId: seed.entityId,
    status: seed.status,
    experience: seed.experience,
  };
}

function artistSeeds(directory: CityProfessionalDirectory): ProfessionalSeed[] {
  const artists = new Map<string, { name: string; relationship?: Relationship }>();
  for (const artist of directory.artists) artists.set(artist.id, { name: artist.name });
  for (const relationship of directory.relationships) {
    if (!relationship.npcKey.startsWith('artist:')) continue;
    const id = relationship.npcKey.slice('artist:'.length);
    artists.set(id, { name: relationship.npcName, relationship });
  }
  return [...artists.entries()]
    .sort(([leftId, left], [rightId, right]) => Number(Boolean(right.relationship)) - Number(Boolean(left.relationship)) || left.name.localeCompare(right.name) || leftId.localeCompare(rightId))
    .map(([id, artist]) => ({
      id: `artist:${id}`,
      name: `Studio di ${artist.name}`,
      kind: 'studio' as const,
      kindLabel: CITY_DESTINATION_LABELS.studio,
      entityId: id,
      status: artist.relationship ? 'relationship' : 'directory',
      description: `${artist.relationship ? `Relazione persistente: affinità ${artist.relationship.affinity}, fiducia ${artist.relationship.trust}.` : 'Artista presente nel catalogo del salvataggio.'} La visita usa il portfolio reale dello studio; indirizzo e interno sono procedurali e simulati.`,
      experience: { type: 'artist_studio', interior: 'studio', entryLabel: 'Visita lo studio', appointmentKind: 'studio_visit', npcKey: `artist:${id}` },
    }));
}

function collectorSeeds(directory: CityProfessionalDirectory): ProfessionalSeed[] {
  return directory.relationships
    .filter((relationship) => relationship.npcKey.startsWith('collector:'))
    .sort((left, right) => right.affinity - left.affinity || left.npcName.localeCompare(right.npcName))
    .map((relationship) => {
      const id = relationship.npcKey.slice('collector:'.length);
      return {
        id: relationship.npcKey,
        name: `${relationship.npcName} · collezione privata`,
        kind: 'collector' as const,
        kindLabel: CITY_DESTINATION_LABELS.collector,
        entityId: id,
        status: 'relationship',
        description: `${relationship.subtitle}. Affinità ${relationship.affinity}, fiducia ${relationship.trust}, ${relationship.meetings} incontri. L’interno e l’allestimento sono indicativi: conversazioni e appuntamenti usano la memoria NPC reale.`,
        experience: { type: 'collector', interior: 'collector', entryLabel: 'Incontra il collezionista', appointmentKind: 'collector_visit', npcKey: relationship.npcKey },
      };
    });
}

function auctionSeeds(directory: CityProfessionalDirectory): ProfessionalSeed[] {
  return directory.auctions
    .filter((auction) => auction.status === 'active')
    .sort((left, right) => left.endsWeek - right.endsWeek || left.id.localeCompare(right.id))
    .map((auction) => ({
      id: `auction:${auction.id}`,
      name: `Asta · ${auction.artwork?.title ?? 'Lotto d’arte'}`,
      kind: 'auction' as const,
      kindLabel: CITY_DESTINATION_LABELS.auction,
      entityId: auction.id,
      status: auction.status,
      description: `Lotto reale del salvataggio${auction.artwork ? ` di ${auction.artwork.artistName}` : ''}. Offerte e riserve sono gestite dal sistema d’aste; sala e posizione sono procedurali e simulate.`,
      experience: { type: 'auction', interior: 'auction', entryLabel: 'Entra nella sala d’aste', appointmentKind: 'auction' },
    }));
}

function eventDestinations(data: CityDistrictData, properties: Property[], directory: CityProfessionalDirectory): CityDestination[] {
  const destinations: CityDestination[] = [];
  for (const event of directory.events) {
    if (event.status === 'cancelled') continue;
    const playerProperty = directory.playerProperties.find((item) => item.id === event.playerPropertyId);
    const property = properties.find((item) => item.id === playerProperty?.propertyId);
    if (!playerProperty || !property || !cityDistrictContains(data, property.longitude, property.latitude, 0.001)) continue;
    const point = projectCityPoint(property.longitude, property.latitude, data.projection);
    destinations.push({
      id: `event:${event.id}`,
      districtId: data.id,
      name: event.title.slice(0, 180),
      kind: 'event',
      kindLabel: CITY_DESTINATION_LABELS.event,
      lon: property.longitude,
      lat: property.latitude,
      x: point.x,
      z: point.z,
      address: property.address.slice(0, 240),
      description: `Evento reale del gestionale · settimana ${event.eventWeek} · ${event.status}. Apre la simulazione 3D e il report esistenti, con opere, ospiti, catering ed effetti economici già registrati.`.slice(0, 1000),
      simulated: true,
      entityId: event.id,
      status: event.status,
      experience: { type: 'event', interior: 'event', entryLabel: event.status === 'completed' ? 'Rivedi l’evento 3D' : 'Apri l’anteprima dell’evento', appointmentKind: 'vernissage', playerPropertyId: playerProperty.id },
    });
  }
  return destinations;
}

function professionalDestinations(data: CityDistrictData, properties: Property[], directory: CityProfessionalDirectory): CityDestination[] {
  const destinations: CityDestination[] = [];
  const groups: { seeds: ProfessionalSeed[]; limit: number }[] = [
    { seeds: artistSeeds(directory), limit: 18 },
    { seeds: collectorSeeds(directory), limit: 12 },
    { seeds: auctionSeeds(directory), limit: 8 },
  ];
  for (const group of groups) {
    const localized = group.seeds.filter((seed) => districtForKey(seed.id) === data.id).slice(0, group.limit);
    destinations.push(...localized.map((seed) => professionalDestination(data, seed)));
  }
  destinations.push(...eventDestinations(data, properties, directory));
  destinations.push(professionalDestination(data, {
    id: `restoration:${data.id}`,
    name: `Laboratorio di restauro · ${data.name}`,
    kind: 'restoration',
    kindLabel: CITY_DESTINATION_LABELS.restoration,
    description: 'Servizio procedurale collegato alle opere e ai costi di conservazione reali del salvataggio. Posizione e ambiente sono simulati; ogni restauro aggiorna inventario, ledger e stato dell’opera.',
    experience: { type: 'restoration', interior: 'restoration', entryLabel: 'Consulta il laboratorio', appointmentKind: 'meeting' },
  }));
  destinations.push(professionalDestination(data, {
    id: `meeting:${data.id}`,
    name: `Salone per incontri · ${data.name}`,
    kind: 'meeting',
    kindLabel: CITY_DESTINATION_LABELS.meeting,
    description: 'Spazio procedurale per appuntamenti professionali. Non genera incontri o esiti automatici: la prenotazione viene registrata nell’agenda esistente.',
    experience: { type: 'meeting', interior: 'meeting', entryLabel: 'Esplora il salone', appointmentKind: 'meeting' },
  }));
  return destinations;
}

export function destinationsForDistrict(data: CityDistrictData, properties: Property[], directory?: CityProfessionalDirectory): CityDestination[] {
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
      experience: poiExperience(kind),
    };
  });
  for (const property of properties) {
    if (!cityDistrictContains(data, property.longitude, property.latitude, 0.001)) continue;
    const point = projectCityPoint(property.longitude, property.latitude, data.projection);
    const owned = property.status === 'owned' || property.status === 'rented';
    const playerProperty = directory?.playerProperties.find((item) => item.propertyId === property.id);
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
        ? 'Sede collegata al tuo salvataggio. L’ingresso apre la planimetria persistente, con opere, installazioni e personale reali.'
        : 'Posizione reale di riferimento con indirizzo, prezzo e disponibilità simulati dal mondo di gioco.',
      simulated: true,
      entityId: property.id,
      status: property.status,
      experience: owned && playerProperty ? { type: 'owned_gallery', interior: 'gallery', entryLabel: 'Entra nella tua galleria', appointmentKind: 'private_viewing', playerPropertyId: playerProperty.id } : undefined,
    });
  }
  if (directory) destinations.push(...professionalDestinations(data, properties, directory));
  return destinations.sort((left, right) => {
    const priority = (destination: CityDestination): number => destination.kind === 'property' ? 0 : ['studio', 'collector', 'auction', 'event', 'restoration', 'meeting'].includes(destination.kind) ? 1 : 2;
    return priority(left) - priority(right) || left.name.localeCompare(right.name);
  });
}
