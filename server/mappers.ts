import type { DatabaseSync } from 'node:sqlite';
import type {
  Artwork,
  ArtworkScene,
  Artist,
  Auction,
  DashboardData,
  NewsEvent,
  PlayerProperty,
  Property,
  SaveSummary,
  Transaction,
  WeeklyReport,
} from '../shared/types.js';
import type { Row } from './db.js';
import { getOperationalEffects, getSecurityScore, scheduleFromRow } from './operations.js';
import { getGalleryLife } from './life.js';
import { EMERGING_PRODUCTION_WEEKS, ESTABLISHED_PRODUCTION_WEEKS } from './production.js';
import { getGarage } from './garage.js';

export function mapSave(row: Row): SaveSummary {
  const settings = JSON.parse(String(row.settings)) as Partial<SaveSummary['settings']>;
  return {
    id: String(row.id),
    galleryName: String(row.gallery_name),
    ownerName: String(row.owner_name),
    monogram: String(row.monogram),
    accent: String(row.accent),
    philosophy: String(row.philosophy),
    specialization: String(row.specialization),
    seed: String(row.seed),
    week: Number(row.week),
    gameDate: String(row.game_date),
    cityTimeMinutes: Number(row.city_time_minutes ?? 540),
    cityDayOffset: Number(row.city_day_offset ?? 0),
    cash: Number(row.cash),
    reputation: Number(row.reputation_commercial),
    settings: {
      quality: settings.quality ?? 'high',
      soundtrackEnabled: Boolean(settings.soundtrackEnabled ?? false),
      soundtrackVolume: Number(settings.soundtrackVolume ?? 0.35),
    },
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapProperty(row: Row): Property {
  return {
    id: String(row.id),
    name: String(row.name),
    address: String(row.address),
    borough: String(row.borough),
    neighborhood: String(row.neighborhood),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    price: Number(row.price),
    monthlyRent: Number(row.monthly_rent),
    deposit: Number(row.deposit),
    area: Number(row.area),
    rooms: Number(row.rooms),
    floors: Number(row.floors),
    ceilingHeight: Number(row.ceiling_height),
    luminosity: Number(row.luminosity),
    storefront: Boolean(row.storefront),
    condition: String(row.condition),
    exhibitionPotential: Number(row.exhibition_potential),
    renovationCost: Number(row.renovation_cost),
    monthlyCost: Number(row.monthly_cost),
    status: row.status as Property['status'],
  };
}

export function mapArtwork(row: Row): Artwork {
  return {
    id: String(row.id),
    artistId: String(row.artist_id),
    artistName: String(row.artist_name ?? ''),
    artistEmerging: row.artist_emerging === undefined ? undefined : Boolean(row.artist_emerging),
    artistPotential: row.artist_potential === undefined ? undefined : Number(row.artist_potential),
    title: String(row.title),
    year: Number(row.year),
    dateLabel: row.date_label === null ? null : String(row.date_label),
    dimensionsLabel: row.dimensions_label === null ? null : String(row.dimensions_label),
    category: String(row.category),
    subcategory: String(row.subcategory),
    movement: String(row.movement),
    themes: JSON.parse(String(row.themes)) as string[],
    technique: String(row.technique),
    width: Number(row.width),
    height: Number(row.height),
    materials: String(row.materials),
    edition: String(row.edition),
    editionSize: row.edition_size === null || row.edition_size === undefined ? null : Number(row.edition_size),
    editionNumber: row.edition_number === null || row.edition_number === undefined ? null : Number(row.edition_number),
    authenticity: String(row.authenticity),
    provenance: String(row.provenance),
    condition: Number(row.condition),
    conditionStatus: row.condition_status as Artwork['conditionStatus'],
    damageNotes: String(row.damage_notes ?? ''),
    restorationWeek: row.restoration_week === null ? null : Number(row.restoration_week),
    theftWeek: row.theft_week === null ? null : Number(row.theft_week),
    recoveryWeek: row.recovery_week === null ? null : Number(row.recovery_week),
    currentValue: Number(row.current_value),
    historicalValue: Number(row.historical_value),
    purchasePrice: row.purchase_price === null ? null : Number(row.purchase_price),
    askingPrice: row.asking_price === null ? null : Number(row.asking_price),
    owner: String(row.owner),
    location: String(row.location),
    availability: row.availability as Artwork['availability'],
    imageSeed: Number(row.image_seed),
    imageScene: String(row.image_scene) as ArtworkScene,
    imageMode: row.image_mode as Artwork['imageMode'],
    assetPath: row.asset_path === null ? null : String(row.asset_path),
    sourceUrl: row.source_url === null ? null : String(row.source_url),
    license: row.license === null ? null : String(row.license),
    externalId: row.external_id === null ? null : String(row.external_id),
    artistFictional: Boolean(row.artist_fictional ?? row.is_fictional ?? 1),
    presentationVersion: Number(row.presentation_version),
    createdWeek: Number(row.created_week),
  };
}

export function mapArtist(row: Row, referenceYear?: number): Artist {
  const birthYear = Number(row.birth_year);
  const deathYear = row.death_year === null || row.death_year === undefined ? null : Number(row.death_year);
  const isFictional = Boolean(row.is_fictional ?? 1);
  const emerging = Boolean(row.emerging ?? 0);
  const productionIntervalWeeks = isFictional && deathYear === null
    ? emerging ? EMERGING_PRODUCTION_WEEKS : ESTABLISHED_PRODUCTION_WEEKS
    : null;
  return {
    id: String(row.id),
    name: String(row.name),
    birthYear,
    deathYear,
    nationality: String(row.nationality),
    biography: String(row.biography),
    movement: String(row.movement),
    category: String(row.category),
    reputation: Number(row.reputation),
    popularity: Number(row.popularity),
    quotation: Number(row.quotation),
    rarity: Number(row.rarity),
    productivity: Number(row.productivity),
    productionIntervalWeeks,
    lastProductionWeek: row.last_production_week === null || row.last_production_week === undefined ? null : Number(row.last_production_week),
    isFictional,
    sourceUrl: row.source_url === null || row.source_url === undefined ? null : String(row.source_url),
    license: row.license === null || row.license === undefined ? null : String(row.license),
    externalId: row.external_id === null || row.external_id === undefined ? null : String(row.external_id),
    artworkCount: row.artwork_count === undefined ? undefined : Number(row.artwork_count),
    sex: String(row.sex ?? ''),
    interests: String(row.interests ?? ''),
    character: String(row.character ?? ''),
    potential: Number(row.potential ?? 50),
    artStyle: String(row.art_style ?? ''),
    emerging,
    city: String(row.city ?? ''),
    education: String(row.education ?? ''),
    age: deathYear !== null ? deathYear - birthYear : referenceYear !== undefined ? referenceYear - birthYear : null,
  };
}

const artworkSelect = `
  SELECT a.*, ar.name AS artist_name, ar.is_fictional AS artist_fictional
  FROM artworks a
  JOIN artists ar ON ar.id = a.artist_id
`;

export function getArtwork(database: DatabaseSync, saveId: string, artworkId: string): Artwork | null {
  const row = database.prepare(`${artworkSelect} WHERE a.save_id = ? AND a.id = ?`).get(saveId, artworkId) as Row | undefined;
  return row ? mapArtwork(row) : null;
}

export function getDashboard(database: DatabaseSync, saveId: string): DashboardData {
  const saveRow = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!saveRow) throw new Error('SAVE_NOT_FOUND');
  const save = mapSave(saveRow);

  const propertyRows = database.prepare(`
    SELECT pp.id AS player_property_id, pp.property_id, pp.tenure, pp.acquired_week,
      pp.paid_amount, pp.monthly_obligation, pp.open_days, pp.open_time, pp.close_time, pp.ticket_price,
      pp.music_genre, pp.music_enabled, p.*
    FROM player_properties pp
    JOIN properties p ON p.id = pp.property_id
    WHERE pp.save_id = ?
    ORDER BY pp.acquired_week DESC
  `).all(saveId) as Row[];
  const properties: PlayerProperty[] = propertyRows.map((row) => ({
    id: String(row.player_property_id),
    propertyId: String(row.property_id),
    tenure: row.tenure as PlayerProperty['tenure'],
    acquiredWeek: Number(row.acquired_week),
    paidAmount: Number(row.paid_amount),
    monthlyObligation: Number(row.monthly_obligation),
    ...scheduleFromRow(row),
    musicGenre: String(row.music_genre ?? 'classical') as PlayerProperty['musicGenre'],
    musicEnabled: Boolean(row.music_enabled ?? 0),
    property: mapProperty(row),
  }));

  const inventory = database.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(current_value), 0) AS value
    FROM artworks WHERE save_id = ? AND owner = 'player' AND condition_status <> 'stolen'
  `).get(saveId) as Row;
  const operations = database.prepare(`
    SELECT
      (SELECT COUNT(*) FROM employees WHERE save_id = ? AND status = 'active') AS staff_count,
      (SELECT COUNT(*) FROM gallery_installations WHERE save_id = ? AND active = 1 AND room_id IS NOT NULL) AS installations_count
  `).get(saveId, saveId) as Row;
  const effects = getOperationalEffects(database, saveId);
  const securityScore = getSecurityScore(database, saveId);
  const damaged = database.prepare("SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND owner = 'player' AND condition_status IN ('damaged', 'under_restoration')").get(saveId) as Row;
  const stolen = database.prepare("SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND owner = 'player' AND condition_status = 'stolen'").get(saveId) as Row;
  const realEstateValue = properties
    .filter((item) => item.tenure === 'purchase')
    .reduce((total, item) => total + item.property.price, 0);
  const monthlyObligations = properties.reduce(
    (total, item) => total + item.monthlyObligation + item.property.monthlyCost * effects.operatingMultiplier,
    effects.monthlySalaries + effects.monthlyInstallations,
  );
  const inventoryValue = Number(inventory.value);
  const vehicleValue = getGarage(database, saveId).vehicles.reduce((total, vehicle) => total + vehicle.residualValue, 0);
  const cash = Number(saveRow.cash);

  const transactionRows = database.prepare(`
    SELECT t.*, a.title AS artwork_title FROM transactions t
    LEFT JOIN artworks a ON a.id = t.artwork_id
    WHERE t.save_id = ? ORDER BY t.rowid DESC LIMIT 8
  `).all(saveId) as Row[];
  const recentTransactions = transactionRows.map(mapTransaction);

  const newsRows = database.prepare('SELECT * FROM news WHERE save_id = ? ORDER BY rowid DESC LIMIT 6').all(saveId) as Row[];
  const reportRows = database.prepare('SELECT * FROM weekly_reports WHERE save_id = ? ORDER BY week DESC LIMIT 12').all(saveId) as Row[];
  const indexRows = database.prepare(`
    SELECT category, value, change FROM market_indices
    WHERE save_id = ? AND week = (SELECT MAX(week) FROM market_indices WHERE save_id = ?)
    ORDER BY category
  `).all(saveId, saveId) as Row[];

  return {
    save,
    properties,
    metrics: {
      cash,
      inventoryValue,
      artworkCount: Number(inventory.count),
      realEstateValue,
      vehicleValue,
      debt: Math.max(0, -cash),
      netWorth: cash + inventoryValue + realEstateValue + vehicleValue,
      weeklyCashFlow: reportRows.length > 0 ? Number(reportRows[0].ending_cash) - Number(reportRows[0].starting_cash) : 0,
      monthlyObligations,
      staffCount: Number(operations.staff_count),
      activeInstallations: Number(operations.installations_count),
      securityScore,
      damagedArtworks: Number(damaged.count),
      stolenArtworks: Number(stolen.count),
    },
    reputation: {
      commercial: Number(saveRow.reputation_commercial),
      artistic: Number(saveRow.reputation_artistic),
      collectors: Number(saveRow.reputation_collectors),
      critics: Number(saveRow.reputation_critics),
      international: Number(saveRow.reputation_international),
    },
    recentTransactions,
    recentNews: newsRows.map(mapNews),
    reports: reportRows.map(mapReport).reverse(),
    life: getGalleryLife(database, saveId, Number(saveRow.week), String(saveRow.game_date)),
    marketIndices: indexRows.map((row) => ({
      category: String(row.category),
      value: Number(row.value),
      change: Number(row.change),
    })),
  };
}

export function mapTransaction(row: Row): Transaction {
  return {
    id: String(row.id),
    week: Number(row.week),
    gameDate: String(row.game_date),
    type: String(row.type),
    amount: Number(row.amount),
    counterparty: String(row.counterparty),
    description: String(row.description),
    artworkId: row.artwork_id === null ? null : String(row.artwork_id),
    artworkTitle: row.artwork_title ?? null,
  };
}

export function mapNews(row: Row): NewsEvent {
  return {
    id: String(row.id),
    week: Number(row.week),
    gameDate: String(row.game_date),
    category: String(row.category),
    headline: String(row.headline),
    body: String(row.body),
    tone: row.tone as NewsEvent['tone'],
  };
}

export function mapReport(row: Row): WeeklyReport {
  return {
    week: Number(row.week),
    gameDate: String(row.game_date),
    startingCash: Number(row.starting_cash),
    endingCash: Number(row.ending_cash),
    salesRevenue: Number(row.sales_revenue),
    servicesRevenue: Number(row.services_revenue ?? 0),
    ticketRevenue: Number(row.ticket_revenue ?? 0),
    eventsRevenue: Number(row.events_revenue ?? 0),
    visitorsCount: Number(row.visitors_count ?? 0),
    eventsCount: Number(row.events_count ?? 0),
    purchaseCosts: Number(row.purchase_costs),
    operatingCosts: Number(row.operating_costs),
    incidentsCount: Number(row.incidents_count ?? 0),
    restorationsCount: Number(row.restorations_count ?? 0),
    salesCount: Number(row.sales_count),
    purchasesCount: Number(row.purchases_count),
    averageMarketChange: Number(row.average_market_change),
    headlines: JSON.parse(String(row.headlines)) as string[],
  };
}

export function mapAuction(row: Row): Auction {
  return {
    id: String(row.id),
    artworkId: String(row.artwork_id),
    estimateLow: Number(row.estimate_low),
    estimateHigh: Number(row.estimate_high),
    startingBid: Number(row.starting_bid),
    currentBid: Number(row.current_bid),
    minimumIncrement: Number(row.minimum_increment),
    bidder: String(row.bidder),
    endsWeek: Number(row.ends_week),
    status: row.status as Auction['status'],
  };
}
