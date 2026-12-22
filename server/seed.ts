import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { NewGameInput, SaveSummary } from '../shared/types.js';
import { PRINT_CATEGORY } from '../shared/types.js';
import { createRandom, hashString, pick, randomInt, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';
import {
  CATEGORIES,
  COMPETITOR_PREFIXES,
  FIRST_NAMES,
  LAST_NAMES,
  MOVEMENTS,
  NATIONALITIES,
  NEIGHBORHOODS,
  THEMES,
} from './content.js';
import { mapSave } from './mappers.js';
import { ARTWORK_PRESENTATION_VERSION, reserveArtworkTitle, selectArtworkScene } from './artwork-presentation.js';
import { importMuseumCollection } from './museum-collection.js';
import { seedPrintEditions } from './print-editions.js';
import { ensureEmergingArtists } from './artists.js';

const CONDITIONS = ['Eccellente', 'Ottime', 'Buone', 'Da restaurare'];

export function createGame(database: DatabaseSync, input: NewGameInput): SaveSummary {
  const id = randomUUID();
  const now = new Date().toISOString();
  const reputation = input.startingReputation;
  database.exec('BEGIN IMMEDIATE');
  try {
    database.prepare(`
    INSERT INTO saves (
      id, gallery_name, owner_name, monogram, accent, philosophy, specialization,
      seed, week, game_date, cash, reputation_commercial, reputation_artistic,
      reputation_collectors, reputation_critics, reputation_international, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.galleryName,
    input.ownerName,
    input.monogram,
    input.accent,
    input.philosophy,
    input.specialization,
    input.seed,
    input.startDate,
    input.startingCapital,
    reputation,
    reputation,
    reputation,
    Math.max(0, reputation - 5),
    Math.max(0, reputation - 8),
    now,
    now,
  );

    seedWorld(database, id, input);
    importMuseumCollection(database, id);
    seedPrintEditions(database, id);
    ensureEmergingArtists(database, id);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }

  const row = database.prepare('SELECT * FROM saves WHERE id = ?').get(id) as Row;
  return mapSave(row);
}

function seedWorld(database: DatabaseSync, saveId: string, input: NewGameInput): void {
  const random = createRandom(`${input.seed}:world-v1`);
  const presentationRandom = createRandom(`${input.seed}:presentation-v2`);
  const fictionCategories = CATEGORIES.filter((category) => !['Fotografia', 'Scultura', PRINT_CATEGORY].includes(category.name));
  const competitorNames = Array.from({ length: 40 }, (_, index) =>
    `${COMPETITOR_PREFIXES[index % COMPETITOR_PREFIXES.length]} ${index < 20 ? 'Gallery' : 'Editions'}`,
  );

  const propertyStatement = database.prepare(`
    INSERT INTO properties (
      id, save_id, name, address, borough, neighborhood, latitude, longitude,
      price, monthly_rent, deposit, area, rooms, floors, ceiling_height, luminosity,
      storefront, condition, exhibition_potential, renovation_cost, monthly_cost, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')
  `);

  NEIGHBORHOODS.forEach((neighborhood, neighborhoodIndex) => {
    for (let variant = 0; variant < 2; variant += 1) {
      const index = neighborhoodIndex * 2 + variant;
      const area = randomInt(random, 75, 420);
      const multiplier = neighborhood.multiplier * (0.88 + random() * 0.28);
      const price = roundMoney(area * randomInt(random, 2600, 5200) * multiplier);
      const monthlyRent = roundMoney(price * (0.0042 + random() * 0.0018));
      const condition = pick(random, CONDITIONS);
      propertyStatement.run(
        `${saveId}-property-${index}`,
        saveId,
        `${neighborhood.name} ${variant === 0 ? 'Foundry' : 'Atelier'}`,
        `${randomInt(random, 12, 599)} ${neighborhood.street}`,
        neighborhood.borough,
        neighborhood.name,
        neighborhood.latitude + (random() - 0.5) * 0.009,
        neighborhood.longitude + (random() - 0.5) * 0.012,
        price,
        monthlyRent,
        roundMoney(monthlyRent * 2),
        area,
        Math.max(1, Math.round(area / 85)),
        randomInt(random, 1, 2),
        randomInt(random, 280, 520) / 100,
        randomInt(random, 45, 98),
        random() > 0.42 ? 1 : 0,
        condition,
        Math.min(100, Math.round(neighborhood.culture * 0.55 + area / 8 + random() * 20)),
        roundMoney(area * randomInt(random, 180, 620)),
        roundMoney(area * (2.2 + random() * 2.8)),
      );
    }
  });

  const artistStatement = database.prepare(`
    INSERT INTO artists (
      id, save_id, name, birth_year, death_year, nationality, biography, movement,
      category, reputation, popularity, quotation, rarity, productivity, is_fictional
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const artists: { id: string; name: string; category: number; movement: string; reputation: number; quotation: number; birth: number; death: number | null }[] = [];

  for (let index = 0; index < 1000; index += 1) {
    const id = `${saveId}-artist-${index}`;
    const name = `${FIRST_NAMES[index % FIRST_NAMES.length]} ${LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length]}`;
    const deceased = index % 9 === 0;
    const birth = deceased ? randomInt(random, 1925, 1955) : randomInt(random, 1950, 1998);
    const death = deceased ? Math.min(2020, birth + randomInt(random, 38, 75)) : null;
    const category = index % fictionCategories.length;
    const movement = pick(random, MOVEMENTS);
    const nationality = pick(random, NATIONALITIES);
    const reputation = Math.round(18 + random() * 76);
    const popularity = Math.round(12 + random() * 84);
    const quotation = roundMoney(500 + reputation * reputation * 28 + random() * 9000);
    const rarity = roundMoney(0.35 + random() * 0.65);
    const productivity = roundMoney(0.25 + random() * 0.75);
    const biography = `${name} è un artista immaginario di nazionalità ${nationality.toLowerCase()}, nato nel ${birth}. La sua ricerca ${movement.toLowerCase()} approfondisce ${THEMES[index % THEMES.length].toLowerCase()} attraverso il linguaggio della ${fictionCategories[category].name.toLowerCase()}. Mostre e collezioni del mondo simulato ne modificano nel tempo reputazione e quotazioni.`;
    artistStatement.run(
      id, saveId, name, birth, death, nationality, biography, movement,
      fictionCategories[category].name, reputation, popularity, quotation, rarity, productivity,
    );
    artists.push({ id, name, category, movement, reputation, quotation, birth, death });
  }

  const artworkStatement = database.prepare(`
    INSERT INTO artworks (
      id, save_id, artist_id, title, year, category, subcategory, movement, themes,
      technique, width, height, materials, edition, authenticity, provenance, condition,
      current_value, historical_value, purchase_price, asking_price, owner, location,
      availability, image_seed, image_scene, presentation_version, created_week
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 0)
  `);
  const valuationStatement = database.prepare(`
    INSERT INTO artwork_valuations (save_id, artwork_id, week, game_date, value, reason)
    VALUES (?, ?, 0, ?, ?, 'Valutazione iniziale del mondo simulato')
  `);
  const auctionArtworks = new Set(Array.from({ length: 24 }, (_, index) => index * 13));
  const usedTitles = new Set<string>();

  for (let index = 0; index < 10000; index += 1) {
    const artist = artists[Math.floor(index / 10)];
    const category = fictionCategories[artist.category];
    const id = `${saveId}-artwork-${index}`;
    const latestYear = artist.death ?? 2024;
    const year = Math.min(latestYear, artist.birth + randomInt(random, 20, Math.max(20, latestYear - artist.birth)));
    const themes = [pick(presentationRandom, THEMES)];
    if (index % 3 === 0) themes.push(pick(presentationRandom, THEMES));
    const uniqueThemes = [...new Set(themes)];
    const movement = index % 6 === 0 ? pick(presentationRandom, MOVEMENTS) : artist.movement;
    const imageSeed = hashString(`${input.seed}:image:${index}`);
    const presentationInput = { id, imageSeed, category: category.name, movement, themes: uniqueThemes, year };
    const imageScene = selectArtworkScene(presentationInput);
    const condition = 72 + random() * 28;
    const value = roundMoney(Math.max(350, artist.quotation * (0.32 + random() * 1.75) * (0.7 + condition / 160)));
    const isAuction = auctionArtworks.has(index);
    const marketRoll = random();
    const availability = isAuction ? 'auction' : marketRoll < 0.34 ? 'market' : marketRoll < 0.46 ? 'museum' : 'collection';
    const owner = isAuction ? 'auction' : availability === 'market'
      ? competitorNames[index % competitorNames.length]
      : availability === 'museum'
        ? 'Istituzione culturale'
        : `Collezione privata ${index % 1000}`;
    const askingPrice = availability === 'market' ? roundMoney(value * (1.08 + random() * 0.42)) : null;
    const title = reserveArtworkTitle(presentationInput, usedTitles);
    artworkStatement.run(
      id,
      saveId,
      artist.id,
      title,
      year,
      category.name,
      pick(presentationRandom, category.techniques),
      movement,
      JSON.stringify(uniqueThemes),
      pick(presentationRandom, category.techniques),
      roundMoney(35 + random() * 240),
      roundMoney(45 + random() * 280),
      pick(presentationRandom, category.materials),
      category.name === 'Fotografia' || category.name === 'Grafica' ? `Esemplare ${1 + (index % 8)}/8` : 'Opera unica',
      index % 17 === 0 ? 'Documentazione parziale' : 'Certificato e attribuzione verificata',
      index % 11 === 0 ? 'Provenienza da ricerca' : 'Collezione privata documentata',
      roundMoney(condition),
      value,
      value,
      askingPrice,
      owner,
      availability === 'market' ? 'Market desk' : availability === 'auction' ? 'Sala aste' : 'Collezione privata',
      availability,
      imageSeed,
      imageScene,
      ARTWORK_PRESENTATION_VERSION,
    );
    valuationStatement.run(saveId, id, input.startDate, value);
  }

  const auctionStatement = database.prepare(`
    INSERT INTO auctions (
      id, save_id, artwork_id, estimate_low, estimate_high, starting_bid,
      current_bid, minimum_increment, bidder, ends_week, status
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, '', ?, 'active')
  `);
  [...auctionArtworks].forEach((artworkIndex, index) => {
    const row = database.prepare('SELECT current_value FROM artworks WHERE id = ?').get(`${saveId}-artwork-${artworkIndex}`) as Row;
    const value = Number(row.current_value);
    auctionStatement.run(
      `${saveId}-auction-${index}`,
      saveId,
      `${saveId}-artwork-${artworkIndex}`,
      roundMoney(value * 0.72),
      roundMoney(value * 1.18),
      roundMoney(value * 0.55),
      roundMoney(Math.max(100, value * 0.06)),
      2 + (index % 7),
    );
  });

  const collectorStatement = database.prepare(`
    INSERT INTO collectors (
      id, save_id, name, nationality, liquidity, preferred_category, preferred_theme, price_sensitivity, relationship
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);
  for (let index = 0; index < 1000; index += 1) {
    collectorStatement.run(
      `${saveId}-collector-${index}`,
      saveId,
      `${FIRST_NAMES[index % FIRST_NAMES.length]} ${LAST_NAMES[Math.floor(index / FIRST_NAMES.length)]}`,
      pick(random, NATIONALITIES),
      roundMoney(15000 + random() * 4500000),
      CATEGORIES[index % CATEGORIES.length].name,
      THEMES[index % THEMES.length],
      roundMoney(0.25 + random() * 0.75),
    );
  }

  const competitorStatement = database.prepare(`
    INSERT INTO competitors (id, save_id, name, neighborhood, specialization, cash, reputation, strategy)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  competitorNames.forEach((name, index) => {
    competitorStatement.run(
      `${saveId}-competitor-${index}`,
      saveId,
      name,
      NEIGHBORHOODS[index % NEIGHBORHOODS.length].name,
      CATEGORIES[index % CATEGORIES.length].name,
      roundMoney(250000 + random() * 5000000),
      roundMoney(25 + random() * 70),
      pick(random, ['Crescita', 'Collezionismo', 'Mercato primaria', 'Internazionale'] as const),
    );
  });

  const indexStatement = database.prepare('INSERT INTO market_indices (save_id, category, week, value, change) VALUES (?, ?, 0, 100, 0)');
  CATEGORIES.forEach((category) => indexStatement.run(saveId, category.name));

  const newsStatement = database.prepare(`
    INSERT INTO news (id, save_id, week, game_date, category, headline, body, tone)
    VALUES (?, ?, 0, ?, ?, ?, ?, ?)
  `);
  newsStatement.run(
    randomUUID(), saveId, input.startDate, 'Benvenuti',
    `${input.galleryName} apre i battenti a New York`,
    `La direzione di ${input.ownerName} inizia con ${input.startingCapital.toLocaleString('en-US')} USD. Il mondo Sandbox evolve senza obiettivi imposti.`,
    'neutral',
  );
  newsStatement.run(
    randomUUID(), saveId, input.startDate, 'Mercato',
    'Aperto il market desk internazionale',
    'Migliaia di opere sono proposte da gallerie e dealer. Prezzi richiesti e valori stimati restano entità distinte.',
    'neutral',
  );
  newsStatement.run(
    randomUUID(), saveId, input.startDate, 'Immobili',
    'Trenta opportunità nei quartieri artistici',
    'Le coordinate geografiche sono reali; annunci, prezzi e disponibilità sono generati dalla simulazione.',
    'neutral',
  );
}
