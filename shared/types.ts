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
  createdWeek: number;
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
