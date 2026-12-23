import type {
  Appointment,
  AppointmentKind,
  AppointmentSlot,
  AppointmentStatus,
  Artwork,
  Artist,
  Auction,
  ConversationReply,
  ConversationTurn,
  DashboardData,
  Employee,
  EventConfiguration,
  EventExperience,
  EventQuote,
  Exhibition,
  ExhibitionInput,
  GalleryEvent,
  GalleryInstallation,
  GalleryLife,
  GalleryPlan,
  MusicGenre,
  InstallationDefinition,
  InstallationResponse,
  StaffResponse,
  StudioProfile,
  StudioVisitResult,
  NewGameInput,
  NewsEvent,
  Paginated,
  Property,
  Relationship,
  SaveSummary,
  SimulationResult,
  Transaction,
  ValuationPoint,
} from '../../shared/types';
import type { CityGarage, CityVehiclePosition, VehicleCatalogKey } from '../../shared/vehicle';
import type { CityDestination } from '../../shared/city';
import type { CityTransportPosition, CityTransportRoutePoint, CityTransportTrip, TransportMode } from '../../shared/transport';

export interface ArtworkDetail {
  artwork: Artwork;
  artist: Artist;
  valuations: ValuationPoint[];
}

export interface ArtistDetail {
  artist: Artist;
  artworks: Artwork[];
  studio: StudioProfile;
  contractOffer: { feePerYear: number; feeByYears: { years: number; fee: number }[] } | null;
}

export interface ConservationData {
  artworks: Artwork[];
  securityScore: number;
  restorationDiscount: number;
}

export interface StaffMutation {
  staff: StaffResponse;
  dashboard: DashboardData;
}

export interface InstallationMutation {
  installations: InstallationResponse;
  dashboard: DashboardData;
}

export interface ConservationMutation {
  artwork: Artwork;
  dashboard: DashboardData;
}

export interface GarageMutation {
  garage: CityGarage;
  dashboard: DashboardData;
}

export interface TransportMutation {
  trip: CityTransportTrip;
  dashboard?: DashboardData;
}

export interface TransportTripInput {
  mode: TransportMode;
  origin: CityDestination;
  destination: CityDestination;
  route: CityTransportRoutePoint[];
  appointmentId: string | null;
}

export interface RecoveryMutation extends ConservationMutation {
  recovered: boolean;
  cost: number;
  chance: number;
}

export type { Employee, GalleryInstallation, InstallationDefinition };

async function request<T>(path: string, options: { method?: string; body?: unknown; keepalive?: boolean } = {}): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    keepalive: options.keepalive,
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Richiesta non riuscita (${response.status})`);
  return data as T;
}

function query(parameters: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(parameters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  const result = search.toString();
  return result ? `?${result}` : '';
}

export const api = {
  listSaves: () => request<SaveSummary[]>('/api/saves'),
  createSave: (input: NewGameInput) => request<SaveSummary>('/api/saves', { method: 'POST', body: input }),
  deleteSave: (saveId: string) => request<void>(`/api/saves/${saveId}`, { method: 'DELETE' }),
  dashboard: (saveId: string) => request<DashboardData>(`/api/saves/${saveId}`),
  updateSettings: (saveId: string, input: { quality?: 'high' | 'medium' | 'low'; soundtrackEnabled?: boolean; soundtrackVolume?: number }) => request<DashboardData>(`/api/saves/${saveId}/settings`, { method: 'PATCH', body: input }),
  advanceCityTime: (saveId: string, deltaMinutes: number) => request<DashboardData>(`/api/saves/${saveId}/city-time`, { method: 'PATCH', body: { deltaMinutes }, keepalive: true }),
  garage: (saveId: string) => request<CityGarage>(`/api/saves/${saveId}/garage`),
  purchaseVehicle: (saveId: string, catalogKey: VehicleCatalogKey, color: string) => request<GarageMutation>(`/api/saves/${saveId}/garage/purchase`, { method: 'POST', body: { catalogKey, color } }),
  activateVehicle: (saveId: string, vehicleId: string) => request<GarageMutation>(`/api/saves/${saveId}/garage/${vehicleId}/active`, { method: 'POST' }),
  saveVehiclePosition: (saveId: string, vehicleId: string, position: CityVehiclePosition) => request<CityGarage>(`/api/saves/${saveId}/garage/${vehicleId}/position`, { method: 'PATCH', body: position }),
  activeTransport: (saveId: string) => request<CityTransportTrip | null>(`/api/saves/${saveId}/transport/active`),
  lastArrival: (saveId: string) => request<CityTransportTrip | null>(`/api/saves/${saveId}/transport/last-arrival`),
  createTransport: (saveId: string, input: TransportTripInput) => request<TransportMutation & { dashboard: DashboardData }>(`/api/saves/${saveId}/transport/trips`, { method: 'POST', body: input }),
  updateTransport: (saveId: string, tripId: string, input: { action: 'start' | 'progress' | 'complete' | 'cancel'; position?: CityTransportPosition; progress?: number }) => request<TransportMutation>(`/api/saves/${saveId}/transport/trips/${tripId}`, { method: 'PATCH', body: input }),
  properties: (saveId: string) => request<Property[]>(`/api/saves/${saveId}/properties`),
  acquireProperty: (saveId: string, propertyId: string, mode: 'purchase' | 'rent') => request<DashboardData>(`/api/saves/${saveId}/properties/${propertyId}/acquire`, { method: 'POST', body: { mode } }),
  galleryPlan: (saveId: string, playerPropertyId: string) => request<GalleryPlan>(`/api/saves/${saveId}/properties/${playerPropertyId}/plan`),
  moveArtwork: (saveId: string, playerPropertyId: string, artworkId: string, floorLevel: number, roomId?: string) => request<GalleryPlan>(`/api/saves/${saveId}/properties/${playerPropertyId}/placements/${artworkId}`, { method: 'PUT', body: { floorLevel, roomId } }),
  unplaceArtwork: (saveId: string, playerPropertyId: string, artworkId: string) => request<GalleryPlan>(`/api/saves/${saveId}/properties/${playerPropertyId}/placements/${artworkId}`, { method: 'DELETE' }),
  updateSchedule: (saveId: string, playerPropertyId: string, input: { openDays: number[]; openTime: string; closeTime: string; ticketPrice: number }) => request<GalleryPlan>(`/api/saves/${saveId}/properties/${playerPropertyId}/schedule`, { method: 'PATCH', body: input }),
  updateGalleryMusic: (saveId: string, playerPropertyId: string, input: { genre: MusicGenre; enabled: boolean }) => request<GalleryPlan>(`/api/saves/${saveId}/properties/${playerPropertyId}/music`, { method: 'PATCH', body: input }),
  artworks: (saveId: string, parameters: Record<string, string | number | undefined>) => request<Paginated<Artwork>>(`/api/saves/${saveId}/artworks${query(parameters)}`),
  artwork: (saveId: string, artworkId: string) => request<ArtworkDetail>(`/api/saves/${saveId}/artworks/${artworkId}`),
  buyArtwork: (saveId: string, artworkId: string) => request<{ dashboard: DashboardData; artwork: Artwork }>(`/api/saves/${saveId}/artworks/${artworkId}/buy`, { method: 'POST' }),
  listArtwork: (saveId: string, artworkId: string, askingPrice: number) => request<Artwork>(`/api/saves/${saveId}/artworks/${artworkId}/list`, { method: 'POST', body: { askingPrice } }),
  unlistArtwork: (saveId: string, artworkId: string) => request<Artwork>(`/api/saves/${saveId}/artworks/${artworkId}/unlist`, { method: 'POST' }),
  unlistAllArtworks: (saveId: string) => request<{ dashboard: DashboardData }>(`/api/saves/${saveId}/artworks/unlist-all`, { method: 'POST' }),
  artists: (saveId: string, parameters: Record<string, string | number | undefined>) => request<Paginated<Artist>>(`/api/saves/${saveId}/artists${query(parameters)}`),
  artist: (saveId: string, artistId: string) => request<ArtistDetail>(`/api/saves/${saveId}/artists/${artistId}`),
  visitArtistStudio: (saveId: string, artistId: string) => request<StudioVisitResult>(`/api/saves/${saveId}/artists/${artistId}/studio-visit`, { method: 'POST' }),
  buyPortfolioArtwork: (saveId: string, artistId: string, artworkId: string) => request<{ price: number; artwork: Artwork; studio: StudioProfile; dashboard: DashboardData }>(`/api/saves/${saveId}/artists/${artistId}/portfolio/${artworkId}/buy`, { method: 'POST' }),
  exhibitions: (saveId: string) => request<Exhibition[]>(`/api/saves/${saveId}/exhibitions`),
  createExhibition: (saveId: string, input: ExhibitionInput) => request<Exhibition>(`/api/saves/${saveId}/exhibitions`, { method: 'POST', body: input }),
  updateExhibition: (saveId: string, exhibitionId: string, input: ExhibitionInput) => request<Exhibition>(`/api/saves/${saveId}/exhibitions/${exhibitionId}`, { method: 'PUT', body: input }),
  deleteExhibition: (saveId: string, exhibitionId: string) => request<void>(`/api/saves/${saveId}/exhibitions/${exhibitionId}`, { method: 'DELETE' }),
  openExhibition: (saveId: string, exhibitionId: string) => request<{ exhibition: Exhibition; dashboard: DashboardData }>(`/api/saves/${saveId}/exhibitions/${exhibitionId}/open`, { method: 'POST' }),
  signArtistContract: (saveId: string, artistId: string, years: number) => request<{ dashboard: DashboardData }>(`/api/saves/${saveId}/artists/${artistId}/contract`, { method: 'POST', body: { years } }),  auctions: (saveId: string, status = 'active') => request<Auction[]>(`/api/saves/${saveId}/auctions${query({ status })}`),
  bid: (saveId: string, auctionId: string, amount: number) => request<{ auction: Auction; outbid: boolean }>(`/api/saves/${saveId}/auctions/${auctionId}/bid`, { method: 'POST', body: { amount } }),
  staff: (saveId: string) => request<StaffResponse>(`/api/saves/${saveId}/staff`),
  hireEmployee: (saveId: string, employeeId: string) => request<StaffMutation>(`/api/saves/${saveId}/staff/${employeeId}/hire`, { method: 'POST' }),
  dismissEmployee: (saveId: string, employeeId: string) => request<StaffMutation>(`/api/saves/${saveId}/staff/${employeeId}/dismiss`, { method: 'POST' }),
  installations: (saveId: string) => request<InstallationResponse>(`/api/saves/${saveId}/installations`),
  install: (saveId: string, playerPropertyId: string, catalogKey: string, floorLevel: number) => request<InstallationMutation>(`/api/saves/${saveId}/installations`, { method: 'POST', body: { playerPropertyId, catalogKey, floorLevel } }),
  setInstallationActive: (saveId: string, installationId: string, active: boolean) => request<InstallationMutation>(`/api/saves/${saveId}/installations/${installationId}`, { method: 'PATCH', body: { active } }),
  setInstallationFloor: (saveId: string, installationId: string, floorLevel: number, roomId?: string) => request<InstallationMutation>(`/api/saves/${saveId}/installations/${installationId}`, { method: 'PATCH', body: { floorLevel, roomId } }),
  conservation: (saveId: string) => request<ConservationData>(`/api/saves/${saveId}/conservation`),
  restoreArtwork: (saveId: string, artworkId: string) => request<ConservationMutation>(`/api/saves/${saveId}/artworks/${artworkId}/restore`, { method: 'POST' }),
  recoverArtwork: (saveId: string, artworkId: string) => request<RecoveryMutation>(`/api/saves/${saveId}/artworks/${artworkId}/recover`, { method: 'POST' }),
  events: (saveId: string) => request<GalleryEvent[]>(`/api/saves/${saveId}/events`),
  quoteEvent: (saveId: string, playerPropertyId: string, configuration: EventConfiguration) => request<EventQuote>(`/api/saves/${saveId}/events/quote`, { method: 'POST', body: { playerPropertyId, configuration } }),
  createEvent: (saveId: string, playerPropertyId: string, configuration: EventConfiguration) => request<{ event: GalleryEvent; events: GalleryEvent[]; dashboard: DashboardData }>(`/api/saves/${saveId}/events`, { method: 'POST', body: { playerPropertyId, configuration } }),
  eventExperience: (saveId: string, eventId: string) => request<EventExperience>(`/api/saves/${saveId}/events/${eventId}/experience`),
  life: (saveId: string) => request<GalleryLife>(`/api/saves/${saveId}/life`),
  appointments: (saveId: string, week: number) => request<Appointment[]>(`/api/saves/${saveId}/appointments${query({ week })}`),
  createAppointment: (saveId: string, input: { week: number; day: number; slot: AppointmentSlot; kind: AppointmentKind; title: string; npcKey?: string | null; npcName?: string; notes?: string; destination?: CityDestination | null }) => request<Appointment>(`/api/saves/${saveId}/appointments`, { method: 'POST', body: input }),
  updateAppointmentDestination: (saveId: string, appointmentId: string, destination: CityDestination | null) => request<Appointment>(`/api/saves/${saveId}/appointments/${appointmentId}/destination`, { method: 'POST', body: { destination } }),
  updateAppointmentStatus: (saveId: string, appointmentId: string, status: AppointmentStatus, delegatedTo?: string) => request<Appointment>(`/api/saves/${saveId}/appointments/${appointmentId}/status`, { method: 'POST', body: { status, delegatedTo } }),
  rescheduleAppointment: (saveId: string, appointmentId: string, input: { week: number; day: number; slot: AppointmentSlot }) => request<Appointment>(`/api/saves/${saveId}/appointments/${appointmentId}/reschedule`, { method: 'POST', body: input }),
  relationships: (saveId: string) => request<Relationship[]>(`/api/saves/${saveId}/relationships`),
  conversation: (saveId: string, npcKey: string) => request<ConversationTurn>(`/api/saves/${saveId}/conversation${query({ npcKey })}`),
  replyConversation: (saveId: string, npcKey: string, optionId: string) => request<ConversationReply>(`/api/saves/${saveId}/conversation/reply`, { method: 'POST', body: { npcKey, optionId } }),
  simulate: (saveId: string, weeks: number) => request<SimulationResult>(`/api/saves/${saveId}/simulate`, { method: 'POST', body: { weeks } }),
  transactions: (saveId: string, page: number) => request<Paginated<Transaction>>(`/api/saves/${saveId}/transactions${query({ page, pageSize: 24 })}`),
  news: (saveId: string, page: number) => request<Paginated<NewsEvent>>(`/api/saves/${saveId}/news${query({ page, pageSize: 24 })}`),
  artworkImage: (saveId: string, artworkId: string) => `/api/saves/${saveId}/artworks/${artworkId}/image`,
  artworkAsset: (saveId: string, artwork: Artwork) => `/api/saves/${saveId}/artworks/${artwork.id}/image`,
  downloadBackup: async (saveId: string) => {
    const response = await fetch(`/api/saves/${saveId}/backup`);
    if (!response.ok) throw new Error('Backup non riuscito');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `art-gallery-backup-${saveId}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  },
};
