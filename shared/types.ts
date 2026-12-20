export type PageName = 'dashboard' | 'map' | 'gallery' | 'catalog' | 'market' | 'auctions' | 'valuations' | 'finance' | 'news' | 'settings';

export interface SaveSummary {
  id: string;
  galleryName: string;
  ownerName: string;
  monogram: string;
  accent: string;
  philosophy: string;
  specialization: string;
  week: number;
  gameDate: string;
  cash: number;
  reputation: number;
  settings: { quality: 'high' | 'medium' | 'low' };
  createdAt: string;
  updatedAt: string;
}

export interface NewGameInput {
  galleryName: string;
  ownerName: string;
  monogram: string;
  accent: string;
  philosophy: string;
  specialization: string;
  startingCapital: number;
  startingReputation: number;
  startDate: string;
  seed: string;
}

export interface Property {
  id: string;
  name: string;
  address: string;
  borough: string;
  neighborhood: string;
  latitude: number;
  longitude: number;
  price: number;
  monthlyRent: number;
  deposit: number;
  area: number;
  rooms: number;
  floors: number;
  ceilingHeight: number;
  luminosity: number;
  storefront: boolean;
  condition: string;
  exhibitionPotential: number;
  renovationCost: number;
  monthlyCost: number;
  status: 'available' | 'owned' | 'rented';
}

export interface PlayerProperty {
  id: string;
  propertyId: string;
  tenure: 'purchase' | 'rent';
  acquiredWeek: number;
  paidAmount: number;
  monthlyObligation: number;
  property: Property;
}

export type GalleryRoomType = 'reception' | 'exhibition' | 'vip' | 'office' | 'storage' | 'restoration' | 'archive' | 'events' | 'media' | 'meeting';

export interface GalleryRoom {
  id: string;
  floorId: string;
  name: string;
  type: GalleryRoomType;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  wallColor: string;
  floorColor: string;
  exhibitionCapacity: number;
  position: number;
}

export interface GalleryFloor {
  id: string;
  playerPropertyId: string;
  level: number;
  name: string;
  height: number;
  width: number;
  depth: number;
  rooms: GalleryRoom[];
}

export interface GalleryPlan {
  playerProperty: PlayerProperty;
  floors: GalleryFloor[];
}

export interface Artist {
  id: string;
  name: string;
  birthYear: number;
  deathYear: number | null;
  nationality: string;
  biography: string;
  movement: string;
  category: string;
  reputation: number;
  popularity: number;
  quotation: number;
  rarity: number;
  productivity: number;
  artworkCount?: number;
}

export type ArtworkScene = 'ritratto' | 'figura' | 'paesaggio' | 'citta' | 'interno' | 'natura-morta' | 'animale' | 'astratto' | 'concettuale' | 'generativo' | 'scultura';

export const ARTWORK_SCENE_LABELS: Record<ArtworkScene, string> = {
  ritratto: 'Ritratto',
  figura: 'Figura e gesto',
  paesaggio: 'Paesaggio',
  citta: 'Città e architettura',
  interno: 'Interno',
  'natura-morta': 'Natura morta',
  animale: 'Animale',
  astratto: 'Composizione astratta',
  concettuale: 'Lavoro concettuale',
  generativo: 'Sistema generativo',
  scultura: 'Scultura',
};

export interface Artwork {
  id: string;
  artistId: string;
  artistName: string;
  title: string;
  year: number;
  category: string;
  subcategory: string;
  movement: string;
  themes: string[];
  technique: string;
  width: number;
  height: number;
  materials: string;
  edition: string;
  authenticity: string;
  provenance: string;
  condition: number;
  currentValue: number;
  historicalValue: number;
  purchasePrice: number | null;
  askingPrice: number | null;
  owner: string;
  location: string;
  availability: 'market' | 'collection' | 'gallery' | 'auction' | 'museum';
  imageSeed: number;
  imageScene: ArtworkScene;
  presentationVersion: number;
  createdWeek: number;
}

export interface ArtworkPlacement {
  artwork: Artwork;
  room: GalleryRoom;
  floor: GalleryFloor;
  slot: number;
}

export interface Auction {
  id: string;
  artworkId: string;
  artwork?: Artwork;
  estimateLow: number;
  estimateHigh: number;
  startingBid: number;
  currentBid: number;
  minimumIncrement: number;
  bidder: string;
  endsWeek: number;
  status: 'active' | 'won' | 'lost' | 'sold' | 'expired';
}

export interface Transaction {
  id: string;
  week: number;
  gameDate: string;
  type: string;
  amount: number;
  counterparty: string;
  description: string;
  artworkId: string | null;
  artworkTitle?: string | null;
}

export interface NewsEvent {
  id: string;
  week: number;
  gameDate: string;
  category: string;
  headline: string;
  body: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface ValuationPoint {
  week: number;
  gameDate: string;
  value: number;
  reason: string;
}

export interface WeeklyReport {
  week: number;
  gameDate: string;
  startingCash: number;
  endingCash: number;
  salesRevenue: number;
  purchaseCosts: number;
  operatingCosts: number;
  salesCount: number;
  purchasesCount: number;
  averageMarketChange: number;
  headlines: string[];
}

export interface DashboardData {
  save: SaveSummary;
  properties: PlayerProperty[];
  metrics: {
    cash: number;
    inventoryValue: number;
    artworkCount: number;
    realEstateValue: number;
    debt: number;
    netWorth: number;
    weeklyCashFlow: number;
    monthlyObligations: number;
  };
  reputation: {
    commercial: number;
    artistic: number;
    collectors: number;
    critics: number;
    international: number;
  };
  recentTransactions: Transaction[];
  recentNews: NewsEvent[];
  reports: WeeklyReport[];
  marketIndices: { category: string; change: number; value: number }[];
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface SimulationResult {
  reports: WeeklyReport[];
  dashboard: DashboardData;
}
