import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { createRandom, pick, roundMoney } from '../shared/rng.js';
import { CATEGORIES } from './content.js';
import type { Row } from './db.js';
import { insertNews, insertTransaction } from './ledger.js';
import { getActiveContract } from './artists.js';

const STUDIO_TITLES = ['Studio per una città interiore', 'Frammento di una conversazione', 'Studio su memoria e materia', 'Composizione per uno spazio nuovo', 'Appunto dal vero', 'Serie domestica n°', 'Paesaggio dopo il tramonto', 'Ricerca su segno e silenzio'];
const STUDIO_SCENES = ['astratto', 'figura', 'paesaggio', 'citta', 'interno', 'natura-morta', 'concettuale', 'generativo'];
const STUDIO_THEMES = ['Memoria', 'Identità', 'Cultura urbana', 'Natura e clima', 'Tecnologia', 'Vita quotidiana'];

export function ensureStudioSchema(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS artist_studio_visits (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      artist_id TEXT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
      week INTEGER NOT NULL,
      artwork_ids TEXT NOT NULL DEFAULT '[]',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(save_id, artist_id, week)
    );
    CREATE INDEX IF NOT EXISTS idx_studio_visits_artist ON artist_studio_visits(save_id, artist_id, week);
  `);
}

export function studioOwnerKey(artistId: string): string {
  return `studio:${artistId}`;
}

export function getStudioVisitStats(database: DatabaseSync, saveId: string, artistId: string): { visits: number; lastVisitWeek: number | null } {
  ensureStudioSchema(database);
  const row = database.prepare('SELECT COUNT(*) AS visits, MAX(week) AS last_week FROM artist_studio_visits WHERE save_id = ? AND artist_id = ?').get(saveId, artistId) as Row;
  return { visits: Number(row.visits), lastVisitWeek: row.last_week === null ? null : Number(row.last_week) };
}

export function getStudioPortfolioRows(database: DatabaseSync, saveId: string, artistId: string): Row[] {
  return database.prepare(`
    SELECT a.*, ar.name AS artist_name, ar.is_fictional AS artist_fictional,
      ar.emerging AS artist_emerging, ar.potential AS artist_potential
    FROM artworks a JOIN artists ar ON ar.id = a.artist_id
    WHERE a.save_id = ? AND a.artist_id = ? AND a.owner = ? AND a.availability = 'collection'
    ORDER BY a.created_week DESC, a.rowid DESC LIMIT 24
  `).all(saveId, artistId, studioOwnerKey(artistId)) as Row[];
}

export interface StudioGeneration {
  alreadyVisited: boolean;
  newArtworks: Row[];
  portfolio: Row[];
  message: string;
}

export function generateStudioPortfolio(database: DatabaseSync, saveId: string, artistId: string, week: number, gameDate: string): StudioGeneration {
  ensureStudioSchema(database);
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  const artist = database.prepare('SELECT * FROM artists WHERE id = ? AND save_id = ?').get(artistId, saveId) as Row | undefined;
  if (!save || !artist) throw new Error('ARTIST_NOT_FOUND');
  const existing = database.prepare('SELECT artwork_ids FROM artist_studio_visits WHERE save_id = ? AND artist_id = ? AND week = ?').get(saveId, artistId, week) as Row | undefined;
  if (existing) {
    return {
      alreadyVisited: true,
      newArtworks: [],
      portfolio: getStudioPortfolioRows(database, saveId, artistId),
      message: `Hai già visitato lo studio di ${artist.name} nella settimana ${week}: gli appunti e il portfolio sono già stati registrati.`,
    };
  }

  const random = createRandom(`${save.seed}:${saveId}:${artistId}:studio:${week}`);
  const category = CATEGORIES.find((item) => item.name === String(artist.category)) ?? CATEGORIES[0];
  const artworkCount = random() > 0.58 ? 2 : 1;
  const year = Number(String(gameDate).slice(0, 4)) || 2025;
  const newArtworks: Row[] = [];
  const artworkIds: string[] = [];
  const quotation = Number(artist.quotation);
  const potential = Number(artist.potential ?? 50);

  for (let index = 0; index < artworkCount; index += 1) {
    const id = randomUUID();
    const value = roundMoney(Math.max(350, quotation * (0.16 + random() * 0.34) * (0.8 + potential / 180)));
    const askingPrice = roundMoney(value * (1.08 + random() * 0.32));
    const width = Math.round((0.45 + random() * 1.55) * 100) / 100;
    const height = Math.round((0.55 + random() * 1.65) * 100) / 100;
    const title = `${pick(random, STUDIO_TITLES)}${index > 0 ? ` ${index + 1}` : ''} — ${artist.name}`;
    database.prepare(`
      INSERT INTO artworks (
        id, save_id, artist_id, title, year, category, subcategory, movement, themes, technique,
        width, height, materials, edition, authenticity, provenance, condition, current_value,
        historical_value, purchase_price, asking_price, owner, location, availability,
        image_seed, image_scene, image_mode, condition_status, created_week
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'collection', ?, ?, 'procedural', 'ok', ?)
    `).run(
      id, saveId, artistId, title, year, String(artist.category), 'Nuova produzione di studio', String(artist.movement),
      JSON.stringify([pick(random, STUDIO_THEMES)]), pick(random, [...category.techniques]), width, height,
      pick(random, [...category.materials]), random() > 0.72 ? 'Edizione limitata' : 'Opera unica',
      'Certificato e dichiarazione dell’artista', `Studio di ${artist.name}, visione privata settimana ${week}`,
      Math.round(88 + random() * 11), value, value, askingPrice, studioOwnerKey(artistId), `Studio di ${artist.name}`,
      Math.floor(random() * 100000), pick(random, STUDIO_SCENES), week,
    );
    database.prepare(`
      INSERT INTO artwork_valuations (save_id, artwork_id, week, game_date, value, reason)
      VALUES (?, ?, ?, ?, ?, 'Opera presentata durante la visita privata in studio')
    `).run(saveId, id, week, gameDate, value);
    artworkIds.push(id);
    newArtworks.push(database.prepare(`
      SELECT a.*, ar.name AS artist_name, ar.is_fictional AS artist_fictional,
        ar.emerging AS artist_emerging, ar.potential AS artist_potential
      FROM artworks a JOIN artists ar ON ar.id = a.artist_id WHERE a.id = ? AND a.save_id = ?
    `).get(id, saveId) as Row);
  }

  const note = artworkCount === 1
    ? `Durante la visita è emerso un nuovo lavoro e una ricerca da approfondire con il tempo.`
    : `Durante la visita sono emersi ${artworkCount} nuovi lavori, con una ricerca coerente ma ancora in evoluzione.`;
  database.prepare(`
    INSERT INTO artist_studio_visits (id, save_id, artist_id, week, artwork_ids, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), saveId, artistId, week, JSON.stringify(artworkIds), note, new Date().toISOString());
  return {
    alreadyVisited: false,
    newArtworks,
    portfolio: getStudioPortfolioRows(database, saveId, artistId),
    message: `Durante la visita in studio, ${artist.name} ti ha mostrato ${artworkCount === 1 ? 'un nuovo lavoro' : `${artworkCount} nuovi lavori`} e ti ha raccontato il processo creativo. Il portfolio è ora consultabile nella scheda dell’artista.`,
  };
}

export function buyStudioArtwork(database: DatabaseSync, saveId: string, artistId: string, artworkId: string, week: number, gameDate: string): { artworkId: string; price: number } {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  const artwork = database.prepare('SELECT * FROM artworks WHERE id = ? AND save_id = ? AND artist_id = ?').get(artworkId, saveId, artistId) as Row | undefined;
  if (!save || !artwork) throw new Error('ARTWORK_NOT_FOUND');
  if (artwork.owner !== studioOwnerKey(artistId) || artwork.availability !== 'collection' || artwork.asking_price === null) {
    throw new Error('PORTFOLIO_ARTWORK_NOT_AVAILABLE');
  }
  const contract = getActiveContract(database, saveId, artistId, week);
  const listPrice = Number(artwork.asking_price);
  const price = roundMoney(contract ? listPrice * 0.8 : listPrice);
  if (Number(save.cash) < price) throw new Error('INSUFFICIENT_CASH');
  database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(price, new Date().toISOString(), saveId);
  database.prepare(`
    UPDATE artworks SET owner = 'player', availability = 'gallery', location = ?, purchase_price = ?, asking_price = NULL
    WHERE id = ? AND save_id = ?
  `).run(String(save.gallery_name), price, artworkId, saveId);
  insertTransaction(database, saveId, week, gameDate, 'artwork_purchase', -price, String(artwork.location), `Acquisto dal portfolio: ${artwork.title}`, artworkId);
  insertNews(database, saveId, week, gameDate, 'Acquisizioni', `${artwork.title} arriva dal portfolio dello studio`, `Acquisto diretto di ${roundMoney(price)} USD${contract ? ' con sconto esclusiva del 20%' : ''}. L’opera entra nella collezione della galleria.`, 'positive');
  return { artworkId, price };
}
