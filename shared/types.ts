import type { CityDestination } from './city.js';

export type PageName = 'dashboard' | 'agenda' | 'people' | 'map' | 'gallery' | 'catalog' | 'market' | 'auctions' | 'valuations' | 'operations' | 'events' | 'exhibitions' | 'finance' | 'news' | 'settings';

export interface SaveSummary {
  id: string;
  galleryName: string;
  ownerName: string;
  monogram: string;
  accent: string;
  philosophy: string;
  specialization: string;
  seed: string;
  week: number;
  gameDate: string;
  cityTimeMinutes: number;
  cityDayOffset: number;
  cash: number;
  reputation: number;
  settings: { quality: 'high' | 'medium' | 'low'; soundtrackEnabled: boolean; soundtrackVolume: number };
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

export const MUSIC_GENRES = ['classical', 'new-age', 'pop', 'techno', 'jazz', 'ambient'] as const;
export type MusicGenre = typeof MUSIC_GENRES[number];
export const MUSIC_GENRE_LABELS: Record<MusicGenre, string> = {
  classical: 'Classica',
  'new-age': 'New age',
  pop: 'Pop',
  techno: 'Techno',
  jazz: 'Jazz',
  ambient: 'Ambient',
};

export interface PlayerProperty {
  id: string;
  propertyId: string;
  tenure: 'purchase' | 'rent';
  acquiredWeek: number;
  paidAmount: number;
  monthlyObligation: number;
  openDays: number[];
  openTime: string;
  closeTime: string;
  ticketPrice: number;
  musicGenre: MusicGenre;
  musicEnabled: boolean;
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
  freeSlots?: number;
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

export interface GalleryStaffMember {
  id: string;
  name: string;
  role: string;
}

export interface GalleryPlan {
  playerProperty: PlayerProperty;
  floors: GalleryFloor[];
  placements: ArtworkPlacement[];
  installations: GalleryInstallation[];
  staff?: GalleryStaffMember[];
}

export interface ArtistContract {
  id: string;
  artistId: string;
  startWeek: number;
  endWeek: number;
  years: number;
  fee: number;
  status: string;
  weeksRemaining: number;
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
  productionIntervalWeeks: number | null;
  lastProductionWeek: number | null;
  isFictional: boolean;
  sourceUrl: string | null;
  license: string | null;
  externalId: string | null;
  artworkCount?: number;
  sex: string;
  interests: string;
  character: string;
  potential: number;
  artStyle: string;
  emerging: boolean;
  city: string;
  education: string;
  age: number | null;
  activeContract?: ArtistContract | null;
}

export type ArtworkScene = 'ritratto' | 'figura' | 'paesaggio' | 'citta' | 'interno' | 'natura-morta' | 'animale' | 'astratto' | 'concettuale' | 'generativo' | 'scultura' | 'fotografia' | 'design' | 'documento';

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
  fotografia: 'Fotografia documentaria',
  design: 'Design e oggetto',
  documento: 'Documento museale',
};

export type ArtworkConditionStatus = 'ok' | 'damaged' | 'under_restoration' | 'stolen';

export const PRINT_CATEGORY = 'Serigrafie e litografie';

export const ARTWORK_CATEGORIES = [
  'Pittura',
  'Scultura',
  'Fotografia',
  'Arte digitale',
  'Grafica',
  'Arte concettuale',
  'Design e arti applicate',
  PRINT_CATEGORY,
] as const;

export interface Artwork {
  id: string;
  artistId: string;
  artistName: string;
  artistEmerging?: boolean;
  artistPotential?: number;
  placementInfo?: { galleryName: string; floorName: string; roomName: string; floorLevel: number } | null;
  title: string;
  year: number;
  dateLabel: string | null;
  dimensionsLabel: string | null;
  category: string;
  subcategory: string;
  movement: string;
  themes: string[];
  technique: string;
  width: number;
  height: number;
  materials: string;
  edition: string;
  editionSize: number | null;
  editionNumber: number | null;
  authenticity: string;
  provenance: string;
  condition: number;
  conditionStatus: ArtworkConditionStatus;
  damageNotes: string;
  restorationWeek: number | null;
  theftWeek: number | null;
  recoveryWeek: number | null;
  currentValue: number;
  historicalValue: number;
  purchasePrice: number | null;
  askingPrice: number | null;
  owner: string;
  location: string;
  availability: 'market' | 'collection' | 'gallery' | 'auction' | 'museum' | 'restoration' | 'stolen';
  imageSeed: number;
  imageScene: ArtworkScene;
  imageMode: 'procedural' | 'museum';
  assetPath: string | null;
  sourceUrl: string | null;
  license: string | null;
  externalId: string | null;
  artistFictional: boolean;
  presentationVersion: number;
  createdWeek: number;
}

export interface ArtworkPlacement {
  artwork: Artwork;
  room: GalleryRoom;
  floor: GalleryFloor;
  slot: number;
}

export type EmployeeStatus = 'candidate' | 'active' | 'dismissed' | 'resigned';

export interface Employee {
  id: string;
  name: string;
  role: string;
  biography: string;
  experience: number;
  skill: number;
  reliability: number;
  salary: number;
  hiringCost: number;
  morale: number;
  status: EmployeeStatus;
  hiredWeek: number | null;
}

export interface StaffResponse {
  candidates: Employee[];
  employees: Employee[];
}

export type InstallationKind = 'area' | 'security' | 'conservation' | 'lighting' | 'media' | 'service';

export interface InstallationDefinition {
  key: string;
  name: string;
  kind: InstallationKind;
  description: string;
  cost: number;
  monthlyCost: number;
  effectLabel: string;
  theftReduction: number;
  damageReduction: number;
  salesBonus: number;
  serviceWeekly: number;
  reputationBonus: number;
  restorationDiscount: number;
  width: number;
  depth: number;
  height: number;
  capacityCost: number;
}

export interface GalleryInstallation extends InstallationDefinition {
  id: string;
  playerPropertyId: string;
  installedWeek: number;
  active: boolean;
  floorId: string | null;
  roomId: string | null;
  floorLevel: number | null;
  roomName: string | null;
  x: number;
  z: number;
}

export interface InstallationResponse {
  catalog: InstallationDefinition[];
  installed: GalleryInstallation[];
}

export interface EventConfiguration {
  eventType: string;
  title: string;
  eventWeek: number;
  floorLevel: number;
  ticketPrice: number;
  foodType: string;
  foodQuality: string;
  wineType: string;
  whiteWine: string;
  redWine: string;
  wineQuality: string;
  cocktailType: string;
  cocktailQuality: string;
  champagneType: string;
  champagneQuality: string;
  softDrinkType: string;
  softDrinkQuality: string;
}

export interface EventQuote {
  baseCost: number;
  foodCost: number;
  beverageCost: number;
  staffCost: number;
  totalCost: number;
  expectedVisitors: number;
  potentialRevenue: number;
  reputationEffect: number;
  popularityEffect: number;
  salesEffect: number;
  qualityScore: number;
}

export interface GalleryEvent {
  id: string;
  playerPropertyId: string;
  floorLevel: number;
  eventType: string;
  title: string;
  eventWeek: number;
  status: 'planned' | 'completed' | 'cancelled';
  ticketPrice: number;
  totalCost: number;
  expectedVisitors: number;
  actualVisitors: number | null;
  revenue: number;
  reputationEffect: number;
  popularityEffect: number;
  salesEffect: number;
  configuration: EventConfiguration;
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
  servicesRevenue: number;
  ticketRevenue: number;
  eventsRevenue: number;
  visitorsCount: number;
  eventsCount: number;
  purchaseCosts: number;
  operatingCosts: number;
  incidentsCount: number;
  restorationsCount: number;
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
    vehicleValue: number;
    debt: number;
    netWorth: number;
    weeklyCashFlow: number;
    monthlyObligations: number;
    staffCount: number;
    activeInstallations: number;
    securityScore: number;
    damagedArtworks: number;
    stolenArtworks: number;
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
  life: GalleryLife;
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

export interface EventArtworkInterest {
  artworkId: string;
  title: string;
  artistName: string;
  category: string;
  visits: number;
  avgSeconds: number;
  interest: number;
  satisfaction: number;
}

export interface EventCateringLine {
  key: string;
  label: string;
  quality: string;
  servings: number;
  consumed: number;
}

export interface EventReport {
  eventId: string;
  title: string;
  eventType: string;
  eventTypeLabel: string;
  week: number;
  floorLevel: number;
  status: string;
  expectedVisitors: number;
  actualVisitors: number;
  ticketPrice: number;
  revenue: number;
  totalCost: number;
  reputationEffect: number;
  popularityEffect: number;
  salesEffect: number;
  satisfaction: number;
  curators: number;
  qualityScore: number;
  catering: EventCateringLine[];
  artworks: EventArtworkInterest[];
  highlights: string[];
}

export interface EventSimulationVisitor {
  id: number;
  targetArtworkId: string | null;
  buffet: boolean;
  speed: number;
  color: string;
  phase: number;
}

export interface EventSimulation {
  eventId: string;
  title: string;
  eventType: string;
  week: number;
  floorLevel: number;
  predicted: boolean;
  visitorsCount: number;
  representedVisitors: number;
  curators: number;
  floor: { id: string; name: string; width: number; depth: number; height: number };
  rooms: { id: string; name: string; x: number; z: number; width: number; depth: number; height: number; wallColor: string; floorColor: string; exhibitionCapacity: number; position: number }[];
  artworks: { artworkId: string; title: string; artistName: string; category: string; roomId: string; slot: number; interest: number; visits: number; imageSeed: number; width: number; height: number }[];
  visitors: EventSimulationVisitor[];
  installations: { id: string; key: string; name: string; roomId: string; x: number; z: number; width: number; depth: number; height: number }[];
  buffet: { roomId: string; items: { key: string; label: string; quality: string; count: number }[] } | null;
  report: EventReport;
}

export interface EventExperience {
  event: GalleryEvent;
  simulation: EventSimulation;
}

export type AppointmentKind = 'artist_meeting' | 'collector_visit' | 'private_viewing' | 'meeting' | 'negotiation' | 'studio_visit' | 'gallery_visit' | 'auction' | 'fair' | 'vernissage' | 'critic_meeting' | 'museum_visit';
export type AppointmentStatus = 'proposed' | 'accepted' | 'declined' | 'delegated' | 'done' | 'expired';
export type AppointmentSlot = 'morning' | 'afternoon' | 'evening';
export type AppointmentTravelStatus = 'not_requested' | 'booked' | 'in_progress' | 'arrived';

export interface Appointment {
  id: string;
  week: number;
  day: number;
  slot: AppointmentSlot;
  kind: AppointmentKind;
  title: string;
  npcKey: string | null;
  npcName: string;
  status: AppointmentStatus;
  delegatedTo: string | null;
  delegatedName: string | null;
  notes: string;
  outcome: string | null;
  destination: CityDestination | null;
  travelStatus: AppointmentTravelStatus;
  arrivedAt: string | null;
  createdWeek: number;
}

export interface Relationship {
  npcKey: string;
  npcType: string;
  npcName: string;
  subtitle: string;
  affinity: number;
  trust: number;
  meetings: number;
  sales: number;
  lastMeetingWeek: number | null;
  lastSaleWeek: number | null;
  personality: string;
  interests: string;
  opinion: string;
  notes: string[];
}

export interface LifeEvent {
  id: string;
  week: number;
  day: number;
  kind: string;
  title: string;
  body: string;
  npcName: string | null;
  tone: 'positive' | 'neutral' | 'negative';
  important: boolean;
}

export interface GalleryLife {
  week: number;
  gameDate: string;
  todayLabel: string;
  events: LifeEvent[];
  appointments: Appointment[];
  pendingCount: number;
  relationships: Relationship[];
}

export interface ConversationOption {
  id: string;
  label: string;
  hint: string;
}

export interface ConversationTurn {
  npcKey: string;
  npcName: string;
  npcRole: string;
  message: string;
  options: ConversationOption[];
}

export interface ConversationReply {
  message: string;
  effect: string;
  relationship: Relationship;
  appointment: Appointment | null;
}

export type ExhibitionStatus = 'draft' | 'open' | 'closed';
export type ExhibitionPromotion = 'none' | 'local' | 'city' | 'international';
export type ExhibitionLighting = 'natural' | 'focused' | 'dramatic';

export interface Exhibition {
  id: string;
  playerPropertyId: string;
  galleryName: string;
  floorLevel: number;
  title: string;
  theme: string;
  curatorialText: string;
  startWeek: number;
  endWeek: number;
  durationWeeks: number;
  status: ExhibitionStatus;
  promotion: ExhibitionPromotion;
  lighting: ExhibitionLighting;
  openingCost: number;
  totalVisitors: number;
  totalSales: number;
  totalRevenue: number;
  reputationEffect: number;
  createdWeek: number;
  artworks: Artwork[];
}

export interface ExhibitionInput {
  playerPropertyId: string;
  floorLevel: number;
  title: string;
  theme: string;
  curatorialText: string;
  durationWeeks: number;
  promotion: ExhibitionPromotion;
  lighting: ExhibitionLighting;
  artworkIds: string[];
}

export interface StudioProfile {
  visits: number;
  lastVisitWeek: number | null;
  portfolio: Artwork[];
}

export interface StudioVisitResult {
  week: number;
  alreadyVisited: boolean;
  message: string;
  newArtworks: Artwork[];
  portfolio: Artwork[];
}
