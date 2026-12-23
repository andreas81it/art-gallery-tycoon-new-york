import type { DatabaseSync } from 'node:sqlite';
import { createRandom, hashString, pick, roundMoney } from '../shared/rng.js';
import { PRINT_CATEGORY } from '../shared/types.js';
import { ARTWORK_PRESENTATION_VERSION, selectArtworkScene } from './artwork-presentation.js';
import { CATEGORIES, THEMES } from './content.js';
import { localId, type Row } from './db.js';

export const EMERGING_PRODUCTION_WEEKS = 4;
export const ESTABLISHED_PRODUCTION_WEEKS = 8;

const PRODUCTION_TITLES = [
  'Studio per una città interiore', 'Frammento di una conversazione', 'Ricerca su memoria e materia',
  'Composizione per uno spazio nuovo', 'Appunto dal vero', 'Paesaggio dopo il tramonto',
  'Segno e silenzio', 'Serie domestica', 'Mappa di un assente', 'Materia e tempo',
] as const;

const PRODUCTION_SCENES = ['astratto', 'figura', 'paesaggio', 'citta', 'interno', 'natura-morta', 'concettuale', 'generativo'] as const;

export interface ProductionResult {
  worksCount: number;
  artistsCount: number;
  emergingWorks: number;
}

export function ensureProductionSchema(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS artist_production (
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      artist_id TEXT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
      last_week INTEGER NOT NULL,
      total_works INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(save_id, artist_id)
    );
    CREATE INDEX IF NOT EXISTS idx_artist_production_week ON artist_production(save_id, last_week);
  `);
}

export function productionIntervalFor(artist: Row): number | null {
  if (!Number(artist.is_fictional) || artist.death_year !== null && artist.death_year !== undefined) return null;
  return Number(artist.emerging) ? EMERGING_PRODUCTION_WEEKS : ESTABLISHED_PRODUCTION_WEEKS;
}

export function produceArtistWorks(database: DatabaseSync, saveId: string, week: number, gameDate: string): ProductionResult {
  ensureProductionSchema(database);
  const save = database.prepare('SELECT seed FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) throw new Error('SAVE_NOT_FOUND');
  const seed = String(save.seed);
  const artists = database.prepare(`
    SELECT ar.*, ap.last_week, ap.total_works FROM artists ar
    LEFT JOIN artist_production ap ON ap.save_id = ar.save_id AND ap.artist_id = ar.id
    WHERE ar.save_id = ? AND ar.is_fictional = 1 AND ar.death_year IS NULL
    ORDER BY ar.rowid
  `).all(saveId) as Row[];
  const artworkInsert = database.prepare(`
    INSERT INTO artworks (
      id, save_id, artist_id, title, year, category, subcategory, movement, themes, technique,
      width, height, materials, edition, authenticity, provenance, condition, current_value,
      historical_value, purchase_price, asking_price, owner, location, availability,
      image_seed, image_scene, image_mode, presentation_version, condition_status, created_week
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 'procedural', ?, 'ok', ?
    )
  `);
  const valuationInsert = database.prepare(`
    INSERT INTO artwork_valuations (save_id, artwork_id, week, game_date, value, reason)
    VALUES (?, ?, ?, ?, ?, 'Nuova produzione registrata nel ciclo creativo dell’artista')
  `);
  const productionUpdate = database.prepare(`
    INSERT INTO artist_production (save_id, artist_id, last_week, total_works)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(save_id, artist_id) DO UPDATE SET
      last_week = excluded.last_week,
      total_works = artist_production.total_works + excluded.total_works
  `);
  const result: ProductionResult = { worksCount: 0, artistsCount: 0, emergingWorks: 0 };
  const year = Number(gameDate.slice(0, 4)) || 2025;

  for (const artist of artists) {
    const interval = productionIntervalFor(artist);
    if (!interval) continue;
    if (artist.last_week !== null && week - Number(artist.last_week) < interval) continue;
    const artistLocalId = localId(saveId, String(artist.id));
    const phase = hashString(`${seed}:${artistLocalId}:production-phase`) % interval;
    if ((week + phase) % interval !== 0) continue;
    const random = createRandom(`${seed}:${week}:production:${artistLocalId}`);
    const productivityRaw = Number(artist.productivity ?? 0.5);
    const productivity = productivityRaw <= 1 ? productivityRaw : productivityRaw / 100;
    const count = random() < 0.12 + productivity * 0.28 ? 2 : 1;
    const category = CATEGORIES.find((item) => item.name === String(artist.category)) ?? CATEGORIES[0];
    const previousWorks = Number(artist.total_works ?? 0);
    let createdForArtist = 0;

    for (let index = 0; index < count; index += 1) {
      const productionNumber = previousWorks + index + 1;
      const id = `${saveId}-production-${artistLocalId}-${week}-${index}`;
      const themes = [pick(random, THEMES)];
      if (random() > 0.65) themes.push(pick(random, THEMES));
      const uniqueThemes = [...new Set(themes)];
      const imageSeed = Math.floor(random() * 100000);
      const movement = String(artist.movement);
      const presentation = { id, imageSeed, category: String(artist.category), movement, themes: uniqueThemes, year };
      const imageScene = random() > 0.35
        ? selectArtworkScene(presentation)
        : pick(random, PRODUCTION_SCENES);
      const value = roundMoney(Math.max(350, Number(artist.quotation) * (0.16 + random() * 0.34) * (0.8 + Number(artist.potential ?? 50) / 180)));
      const askingPrice = roundMoney(value * (1.08 + random() * 0.32));
      const toMarket = random() < (Number(artist.emerging) ? 0.55 : 0.7);
      const owner = toMarket ? 'Art dealer' : `studio:${artist.id}`;
      const location = toMarket ? 'Market desk' : `Studio di ${artist.name}`;
      const availability = toMarket ? 'market' : 'collection';
      const title = `${pick(random, PRODUCTION_TITLES)} n° ${productionNumber} — ${artist.name}`;
      artworkInsert.run(
        id, saveId, artist.id, title, year, artist.category,
        Number(artist.emerging) ? 'Nuova produzione emergente' : 'Nuova produzione di studio',
        movement, JSON.stringify(uniqueThemes), pick(random, [...category.techniques]),
        Math.round((0.45 + random() * 1.55) * 100) / 100,
        Math.round((0.55 + random() * 1.65) * 100) / 100,
        pick(random, [...category.materials]),
        String(artist.category) === PRINT_CATEGORY || random() > 0.72 ? 'Edizione limitata' : 'Opera unica',
        'Certificato e dichiarazione dell’artista',
        `Studio di ${artist.name}, produzione settimana ${week}`,
        Math.round(88 + random() * 11), value, value, askingPrice, owner, location, availability,
        imageSeed, imageScene, ARTWORK_PRESENTATION_VERSION, week,
      );
      valuationInsert.run(saveId, id, week, gameDate, value);
      createdForArtist += 1;
      result.worksCount += 1;
      if (Number(artist.emerging)) result.emergingWorks += 1;
    }
    productionUpdate.run(saveId, artist.id, week, createdForArtist);
    result.artistsCount += 1;
  }
  return result;
}
