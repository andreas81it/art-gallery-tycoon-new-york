import type { DatabaseSync } from 'node:sqlite';
import { EVENT_CATALOG } from '../shared/event-catalog.js';
import type { EventCateringLine, EventReport, EventSimulation, EventSimulationVisitor } from '../shared/types.js';
import { createRandom, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';
import { INSTALLATION_CATALOG } from './operations.js';

const VISITOR_COLORS = ['#3f5f8a', '#8a3f4d', '#3f8a5f', '#8a703f', '#5f3f8a', '#3f7f8a', '#8a3f7a', '#6b6b6b', '#a05a2c', '#2c6ba0'];
const TYPE_AFFINITY: Record<string, string[]> = {
  vernissage: ['Pittura', 'Scultura', 'Installazione'],
  vip: ['Pittura', 'Scultura', 'Design e arti applicate'],
  dinner: ['Pittura', 'Grafica', 'Fotografia'],
  presentation: ['Arte digitale', 'Arte concettuale', 'Grafica'],
  workshop: ['Fotografia', 'Grafica', 'Arte concettuale'],
};

function optionLabel(options: { key: string; label: string }[], key: string): string {
  return options.find((option) => option.key === key)?.label ?? key;
}

function optionScore(options: { key: string; score: number }[], key: string): number {
  return options.find((option) => option.key === key)?.score ?? 50;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function ensureEventExperienceSchema(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS event_experience (
      event_id TEXT PRIMARY KEY REFERENCES gallery_events(id) ON DELETE CASCADE,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      payload TEXT NOT NULL,
      created_week INTEGER NOT NULL
    );
  `);
}

interface ExperienceInput {
  visitorsCount: number;
  predicted: boolean;
}

export function buildEventExperience(database: DatabaseSync, saveId: string, row: Row, week: number, input: ExperienceInput): EventSimulation {
  ensureEventExperienceSchema(database);
  const save = database.prepare('SELECT seed FROM saves WHERE id = ?').get(saveId) as Row;
  const configuration = JSON.parse(String(row.configuration));
  const eventId = String(row.id);
  const playerPropertyId = String(row.player_property_id);
  const floorLevel = Number(row.floor_level);
  const random = createRandom(`${String(save.seed)}:${eventId}:${week}:experience-v1`);
  const visitorsCount = Math.max(0, Math.round(input.visitorsCount));

  const qualityScores = [
    optionScore(EVENT_CATALOG.foods, configuration.foodType),
    optionScore(EVENT_CATALOG.foodQualities, configuration.foodQuality),
  ];
  if (configuration.wineType === 'bianco' || configuration.wineType === 'entrambi') {
    qualityScores.push(optionScore(EVENT_CATALOG.whiteWines, configuration.whiteWine), optionScore(EVENT_CATALOG.beverageQualities, configuration.wineQuality));
  }
  if (configuration.wineType === 'rosso' || configuration.wineType === 'entrambi') {
    qualityScores.push(optionScore(EVENT_CATALOG.redWines, configuration.redWine), optionScore(EVENT_CATALOG.beverageQualities, configuration.wineQuality));
  }
  if (configuration.cocktailType !== 'none') qualityScores.push(optionScore(EVENT_CATALOG.cocktails, configuration.cocktailType), optionScore(EVENT_CATALOG.beverageQualities, configuration.cocktailQuality));
  if (configuration.champagneType !== 'none') qualityScores.push(optionScore(EVENT_CATALOG.champagne, configuration.champagneType), optionScore(EVENT_CATALOG.beverageQualities, configuration.champagneQuality));
  if (configuration.softDrinkType !== 'none') qualityScores.push(optionScore(EVENT_CATALOG.softDrinks, configuration.softDrinkType), optionScore(EVENT_CATALOG.beverageQualities, configuration.softDrinkQuality));
  const qualityScore = Math.round(qualityScores.reduce((total, score) => total + score, 0) / qualityScores.length);

  const floor = database.prepare('SELECT * FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, playerPropertyId, floorLevel) as Row | undefined;
  const rooms = floor
    ? (database.prepare('SELECT * FROM gallery_rooms WHERE floor_id = ? AND save_id = ? ORDER BY position').all(floor.id, saveId) as Row[])
    : [];

  const artworkRows = floor
    ? (database.prepare(`
        SELECT ap.room_id, ap.slot, a.id, a.title, a.category, a.current_value, a.image_seed, a.width, a.height,
          ar.name AS artist_name, ar.reputation AS artist_reputation
        FROM artwork_placements ap
        JOIN artworks a ON a.id = ap.artwork_id
        JOIN artists ar ON ar.id = a.artist_id
        WHERE ap.save_id = ? AND ap.player_property_id = ? AND ap.floor_id = ?
        ORDER BY ap.room_id, ap.slot
      `).all(saveId, playerPropertyId, floor.id) as Row[])
    : [];

  const affinity = TYPE_AFFINITY[String(row.event_type)] ?? [];
  const interests = artworkRows.map((artwork) => {
    const categoryBoost = affinity.includes(String(artwork.category)) ? 26 : 0;
    const valueBoost = Math.min(18, Math.log10(Math.max(100, Number(artwork.current_value))) * 4);
    const reputationBoost = Number(artwork.artist_reputation) / 8;
    return clamp(Math.round(28 + categoryBoost + valueBoost + reputationBoost + random() * 22), 5, 99);
  });
  const interestTotal = interests.reduce((total, value) => total + value, 0);

  const visitsPerGuest = artworkRows.length > 0 ? 2.4 : 0;
  const totalVisits = Math.round(visitorsCount * visitsPerGuest);
  const artworkStats = artworkRows.map((artwork, index) => {
    const interest = interests[index];
    const share = interestTotal > 0 ? interest / interestTotal : 0;
    const visits = artworkRows.length > 0 ? Math.max(0, Math.round(totalVisits * share + (random() - 0.5) * 2)) : 0;
    const avgSeconds = Math.round(18 + interest * 1.1 + random() * 25);
    const satisfaction = clamp(Math.round(interest * 0.65 + qualityScore * 0.35 + (random() - 0.5) * 12), 0, 100);
    return {
      artworkId: String(artwork.id),
      title: String(artwork.title),
      artistName: String(artwork.artist_name),
      category: String(artwork.category),
      visits,
      avgSeconds,
      interest,
      satisfaction,
    };
  });
  const ranked = [...artworkStats].sort((a, b) => b.visits - a.visits || b.interest - a.interest);

  const catering: EventCateringLine[] = [];
  const pushCatering = (key: string, labels: { key: string; label: string }[], qualities: { key: string; label: string }[], qualityKey: string, perGuest: number): void => {
    if (!key || key === 'none') return;
    const servings = Math.max(0, Math.round(visitorsCount * perGuest));
    catering.push({
      key,
      label: optionLabel(labels, key),
      quality: optionLabel(qualities, qualityKey),
      servings,
      consumed: Math.round(servings * (0.72 + random() * 0.28)),
    });
  };
  pushCatering(configuration.foodType, EVENT_CATALOG.foods, EVENT_CATALOG.foodQualities, configuration.foodQuality, 0.9);
  if (configuration.wineType === 'bianco' || configuration.wineType === 'entrambi') {
    pushCatering(configuration.whiteWine, EVENT_CATALOG.whiteWines, EVENT_CATALOG.beverageQualities, configuration.wineQuality, 1.1);
  }
  if (configuration.wineType === 'rosso' || configuration.wineType === 'entrambi') {
    pushCatering(configuration.redWine, EVENT_CATALOG.redWines, EVENT_CATALOG.beverageQualities, configuration.wineQuality, 1.1);
  }
  pushCatering(configuration.cocktailType, EVENT_CATALOG.cocktails, EVENT_CATALOG.beverageQualities, configuration.cocktailQuality, 0.7);
  pushCatering(configuration.champagneType, EVENT_CATALOG.champagne, EVENT_CATALOG.beverageQualities, configuration.champagneQuality, 0.6);
  pushCatering(configuration.softDrinkType, EVENT_CATALOG.softDrinks, EVENT_CATALOG.beverageQualities, configuration.softDrinkQuality, 0.8);

  const expected = Math.max(1, Number(row.expected_visitors));
  const attendanceRatio = visitorsCount / expected;
  const satisfaction = clamp(Math.round(qualityScore * 0.45 + Math.min(1.2, attendanceRatio) * 32 + (random() - 0.5) * 10 - Number(row.ticket_price) * 0.06), 0, 100);
  const curators = clamp(Math.round(visitorsCount / 22), visitorsCount > 0 ? 2 : 0, 8);

  const highlights: string[] = [];
  if (ranked.length > 0) {
    highlights.push(`L’opera più osservata è «${ranked[0].title}» di ${ranked[0].artistName}: ${ranked[0].visits} visite e circa ${ranked[0].avgSeconds} secondi di attenzione media.`);
    if (ranked[1]) highlights.push(`Subito dopo «${ranked[1].title}» (${ranked[1].visits} visite): i visitatori hanno premiato la sezione ${ranked[1].category}.`);
  } else {
    highlights.push('Nessuna opera risultava esposta sul piano dell’evento: il pubblico si è concentrato su accoglienza e catering.');
  }
  const bestCatering = [...catering].sort((a, b) => b.consumed - a.consumed)[0];
  if (bestCatering) highlights.push(`Catering più apprezzato: ${bestCatering.label} (${bestCatering.quality}), con ${bestCatering.consumed} porzioni consumate su ${bestCatering.servings} preparate.`);
  highlights.push(satisfaction >= 75
    ? `Gradimento complessivo molto positivo (${satisfaction}/100): il pubblico ha apprezzato qualità e allestimento.`
    : satisfaction >= 50
      ? `Gradimento nella media (${satisfaction}/100): qualche apprezzamento ma margini di miglioramento su allestimento e accoglienza.`
      : `Gradimento debole (${satisfaction}/100): pubblico poco coinvolto, da rivedere programmazione e qualità percepita.`);

  const report: EventReport = {
    eventId,
    title: String(row.title),
    eventType: String(row.event_type),
    eventTypeLabel: optionLabel(EVENT_CATALOG.types, String(row.event_type)),
    week: Number(row.event_week),
    floorLevel,
    status: String(row.status),
    expectedVisitors: expected,
    actualVisitors: visitorsCount,
    ticketPrice: Number(row.ticket_price),
    revenue: roundMoney(Number(row.revenue)),
    totalCost: roundMoney(Number(row.total_cost)),
    reputationEffect: Number(row.reputation_effect),
    popularityEffect: Number(row.popularity_effect),
    salesEffect: Number(row.sales_effect),
    satisfaction,
    curators,
    qualityScore,
    catering,
    artworks: ranked,
    highlights,
  };

  const represented = Math.min(visitorsCount, 160);
  const visitors: EventSimulationVisitor[] = [];
  for (let index = 0; index < represented; index += 1) {
    let targetArtworkId: string | null = null;
    if (artworkRows.length > 0 && interestTotal > 0 && random() > 0.22) {
      let threshold = random() * interestTotal;
      for (let artworkIndex = 0; artworkIndex < artworkRows.length; artworkIndex += 1) {
        threshold -= interests[artworkIndex];
        if (threshold <= 0) {
          targetArtworkId = String(artworkRows[artworkIndex].id);
          break;
        }
      }
      targetArtworkId ??= String(artworkRows[artworkRows.length - 1].id);
    }
    visitors.push({
      id: index,
      targetArtworkId,
      buffet: catering.length > 0 && random() > 0.45,
      speed: 0.65 + random() * 0.8,
      color: VISITOR_COLORS[Math.floor(random() * VISITOR_COLORS.length)],
      phase: random(),
    });
  }

  const buffetRoom = rooms.find((room) => room.type === 'events') ?? rooms.find((room) => room.type === 'reception') ?? rooms[0];

  const installationRows = floor
    ? (database.prepare('SELECT * FROM gallery_installations WHERE save_id = ? AND player_property_id = ? AND floor_id = ?').all(saveId, playerPropertyId, floor.id) as Row[])
    : [];
  const installations = installationRows.map((installation) => {
    const definition = INSTALLATION_CATALOG.find((item) => item.key === String(installation.catalog_key));
    return {
      id: String(installation.id),
      key: String(installation.catalog_key),
      name: definition?.name ?? String(installation.catalog_key),
      roomId: String(installation.room_id ?? ''),
      x: Number(installation.x ?? 0),
      z: Number(installation.z ?? 0),
      width: Number(installation.width ?? definition?.width ?? 1),
      depth: Number(installation.depth ?? definition?.depth ?? 1),
      height: Number(installation.height ?? definition?.height ?? 1.6),
    };
  });

  const simulation: EventSimulation = {
    eventId,
    title: String(row.title),
    eventType: String(row.event_type),
    week: Number(row.event_week),
    floorLevel,
    predicted: input.predicted,
    visitorsCount,
    representedVisitors: represented,
    curators,
    floor: floor
      ? { id: String(floor.id), name: String(floor.name), width: Number(floor.width), depth: Number(floor.depth), height: Number(floor.height) }
      : { id: '', name: `Piano ${floorLevel}`, width: 12, depth: 10, height: 3.4 },
    rooms: rooms.map((room) => ({
      id: String(room.id),
      name: String(room.name),
      x: Number(room.x),
      z: Number(room.z),
      width: Number(room.width),
      depth: Number(room.depth),
      height: Number(room.height),
      wallColor: String(room.wall_color),
      floorColor: String(room.floor_color),
      exhibitionCapacity: Number(room.exhibition_capacity),
      position: Number(room.position),
    })),
    artworks: artworkRows.map((artwork, index) => ({
      artworkId: String(artwork.id),
      title: String(artwork.title),
      artistName: String(artwork.artist_name),
      category: String(artwork.category),
      roomId: String(artwork.room_id),
      slot: Number(artwork.slot),
      interest: interests[index],
      visits: artworkStats[index].visits,
      imageSeed: Number(artwork.image_seed),
      width: Number(artwork.width),
      height: Number(artwork.height),
    })),
    visitors,
    installations,
    buffet: buffetRoom && catering.length > 0
      ? {
          roomId: String(buffetRoom.id),
          items: catering.map((line) => ({ key: line.key, label: line.label, quality: line.quality, count: line.consumed })),
        }
      : null,
    report,
  };
  return simulation;
}

export function saveEventExperience(database: DatabaseSync, saveId: string, simulation: EventSimulation, week: number): void {
  ensureEventExperienceSchema(database);
  database.prepare(`
    INSERT INTO event_experience (event_id, save_id, payload, created_week) VALUES (?, ?, ?, ?)
    ON CONFLICT(event_id) DO UPDATE SET payload = excluded.payload, created_week = excluded.created_week
  `).run(simulation.eventId, saveId, JSON.stringify(simulation), week);
}

export function getEventExperience(database: DatabaseSync, saveId: string, eventId: string, week: number): EventSimulation | null {
  ensureEventExperienceSchema(database);
  const row = database.prepare('SELECT * FROM gallery_events WHERE id = ? AND save_id = ?').get(eventId, saveId) as Row | undefined;
  if (!row) return null;
  if (String(row.status) === 'completed') {
    const stored = database.prepare('SELECT payload FROM event_experience WHERE event_id = ? AND save_id = ?').get(eventId, saveId) as Row | undefined;
    if (stored) return JSON.parse(String(stored.payload)) as EventSimulation;
    return buildEventExperience(database, saveId, row, week, { visitorsCount: Number(row.actual_visitors ?? row.expected_visitors), predicted: false });
  }
  return buildEventExperience(database, saveId, row, week, { visitorsCount: Number(row.expected_visitors), predicted: true });
}
