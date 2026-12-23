import type { CityDestination, CityInteriorType } from '../../../shared/city';
import { hashString } from '../../../shared/rng';
import type { Artwork, ArtworkPlacement, GalleryFloor, GalleryPlan, GalleryRoom, GalleryRoomType, PlayerProperty } from '../../../shared/types';

interface InteriorStyle {
  roomName: string;
  roomType: GalleryRoomType;
  wallColor: string;
  floorColor: string;
}

const INTERIOR_STYLES: Record<CityInteriorType, InteriorStyle> = {
  gallery: { roomName: 'Sala espositiva', roomType: 'exhibition', wallColor: '#eee9dd', floorColor: '#b9b09f' },
  studio: { roomName: 'Studio di lavoro', roomType: 'exhibition', wallColor: '#e7e0d2', floorColor: '#9b8468' },
  collector: { roomName: 'Salone della collezione', roomType: 'vip', wallColor: '#e8e0d3', floorColor: '#76594a' },
  auction: { roomName: 'Sala d’asta', roomType: 'events', wallColor: '#e5e2dc', floorColor: '#4c5452' },
  event: { roomName: 'Spazio evento', roomType: 'events', wallColor: '#eee8dc', floorColor: '#a89a82' },
  museum: { roomName: 'Galleria museale', roomType: 'exhibition', wallColor: '#f0ede6', floorColor: '#c5bdaf' },
  restoration: { roomName: 'Banco di restauro', roomType: 'restoration', wallColor: '#e3e8e2', floorColor: '#a8afa6' },
  meeting: { roomName: 'Salone degli incontri', roomType: 'meeting', wallColor: '#e9e2d7', floorColor: '#8c7159' },
};

function decorativeArtwork(destination: CityDestination, index: number): Artwork {
  const seed = hashString(`${destination.id}:decorative:${index}`);
  return {
    id: `decorative:${destination.id}:${index}`,
    artistId: 'procedural',
    artistName: 'Studio procedurale',
    title: `Composizione cromatica ${index + 1}`,
    year: 2026,
    dateLabel: null,
    dimensionsLabel: 'Elemento scenico procedurale',
    category: 'Pittura',
    subcategory: 'Composizione',
    movement: 'Procedurale',
    themes: [],
    technique: 'Geometria e colore generati localmente',
    width: 1.1 + (seed % 5) * 0.18,
    height: 0.8 + ((seed >> 3) % 5) * 0.16,
    materials: 'View-model grafico',
    edition: 'Unica',
    editionSize: null,
    editionNumber: null,
    authenticity: 'Elemento decorativo non collezionabile',
    provenance: 'Generato per questo interno procedurale',
    condition: 100,
    conditionStatus: 'ok',
    damageNotes: '',
    restorationWeek: null,
    theftWeek: null,
    recoveryWeek: null,
    currentValue: 0,
    historicalValue: 0,
    purchasePrice: null,
    askingPrice: null,
    owner: 'procedural',
    location: destination.name,
    availability: 'collection',
    imageSeed: seed,
    imageScene: (['astratto', 'concettuale', 'generativo', 'paesaggio'] as const)[seed % 4],
    imageMode: 'procedural',
    assetPath: null,
    sourceUrl: null,
    license: 'Original procedural game asset',
    externalId: null,
    artistFictional: true,
    presentationVersion: 1,
    createdWeek: 0,
  };
}

export function buildProceduralInterior(destination: CityDestination, interior: CityInteriorType, artworks: Artwork[], options: { decorative?: boolean; occupantName?: string; occupantRole?: string } = {}): {
  plan: GalleryPlan;
  placements: ArtworkPlacement[];
  decorative: boolean;
} {
  const style = INTERIOR_STYLES[interior];
  const id = `city-interior:${destination.id}`;
  const playerProperty: PlayerProperty = {
    id,
    propertyId: id,
    tenure: 'rent',
    acquiredWeek: 0,
    paidAmount: 0,
    monthlyObligation: 0,
    openDays: [0, 1, 2, 3, 4, 5],
    openTime: '10:00',
    closeTime: '18:00',
    ticketPrice: 0,
    musicGenre: 'ambient',
    musicEnabled: false,
    property: {
      id,
      name: destination.name,
      address: destination.address,
      borough: 'Manhattan',
      neighborhood: destination.districtId,
      latitude: destination.lat,
      longitude: destination.lon,
      price: 0,
      monthlyRent: 0,
      deposit: 0,
      area: 176,
      rooms: 1,
      floors: 1,
      ceilingHeight: 4.2,
      luminosity: 80,
      storefront: false,
      condition: 'Interno procedurale indicativo',
      exhibitionPotential: 0,
      renovationCost: 0,
      monthlyCost: 0,
      status: 'rented',
    },
  };
  const floor: GalleryFloor = {
    id: `${id}:floor:0`,
    playerPropertyId: id,
    level: 0,
    name: 'Piano della visita',
    height: 4.2,
    width: 16,
    depth: 11,
    rooms: [],
  };
  const room: GalleryRoom = {
    id: `${id}:room:main`,
    floorId: floor.id,
    name: style.roomName,
    type: style.roomType,
    x: 0,
    z: 0,
    width: 16,
    depth: 11,
    height: 4.2,
    wallColor: style.wallColor,
    floorColor: style.floorColor,
    exhibitionCapacity: 8,
    freeSlots: 8,
    position: 0,
  };
  floor.rooms = [room];
  const decorative = Boolean(options.decorative && artworks.length === 0);
  const visibleArtworks = decorative
    ? Array.from({ length: 4 }, (_, index) => decorativeArtwork(destination, index))
    : artworks.slice(0, 8);
  const placements = visibleArtworks.map((artwork, slot) => ({ artwork, room, floor, slot }));
  return {
    plan: {
      playerProperty,
      floors: [floor],
      placements,
      installations: [],
      staff: options.occupantName ? [{ id: `${id}:occupant`, name: options.occupantName, role: options.occupantRole ?? 'Ospite' }] : undefined,
    },
    placements,
    decorative,
  };
}
