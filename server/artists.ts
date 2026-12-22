import type { DatabaseSync } from 'node:sqlite';
import { createRandom, pick } from '../shared/rng.js';
import type { ArtistContract } from '../shared/types.js';
import { CATEGORIES } from './content.js';
import type { Row } from './db.js';

function pickMany(random: () => number, list: string[], count: number): string {
  const chosen = new Set<string>();
  let guard = 0;
  while (chosen.size < count && guard < 40) { chosen.add(pick(random, list)); guard += 1; }
  return [...chosen].join(', ');
}

const INTERESTS = [
  'Architettura', 'Fotografia di strada', 'Jazz e improvvisazione', 'Letteratura contemporanea',
  'Cinema d’autore', 'Design industriale', 'Natura e giardini', 'Storia sociale',
  'Musica elettronica', 'Teatro sperimentale', 'Cucina e cultura alimentare', 'Viaggi e mappe',
  'Scienze naturali', 'Arte antica', 'Cultura urbana e street art', 'Poesia',
];
const CHARACTERS = [
  'Riservato', 'Estroverso', 'Metodico', 'Sperimentale', 'Ironico', 'Contemplativo',
  'Determinato', 'Eclettico', 'Perfezionista', 'Visionario', 'Collaborativo', 'Indipendente',
];
const CITIES = ['Brooklyn, NY', 'Queens, NY', 'Bronx, NY', 'Newark, NJ', 'Jersey City, NJ', 'Philadelphia, PA', 'Boston, MA', 'Detroit, MI', 'Chicago, IL', 'Los Angeles, CA'];
const EDUCATION = ['Accademia di Belle Arti', 'Autodidatta', 'Master in Arti Visive', 'Scuola d’arte comunale', 'Studio con maestro artigiano', 'Università, storia dell’arte'];
const EMERGING_NAMES = [
  'Maya Okafor', 'Jonas Lindqvist', 'Sofía Herrera', 'Darius Cole', 'Lena Kowalski',
  'Mateo Rossi', 'Aisha Benali', 'Theo Nakamura', 'Ingrid Solberg', 'Kofi Mensah',
  'Giulia Ferretti', 'Elijah Brooks', 'Nora Haddad', 'Lucas Moreau', 'Zara Ahmed',
  'Finn O’Connor', 'Bianca Santos', 'Kaito Tanaka', 'Amara Diallo', 'Oliver Novak',
  'Chiara Lombardi', 'Malik Johnson', 'Freya Nielsen', 'Diego Fuentes',
];
const EMERGING_CATEGORIES = ['Pittura', 'Grafica', 'Arte digitale', 'Arte concettuale', 'Design e arti applicate'];
const EMERGING_SCENES = ['astratto', 'figura', 'paesaggio', 'generativo', 'concettuale', 'design', 'interno', 'natura-morta'];

function ensureColumn(database: DatabaseSync, table: string, column: string, definition: string): void {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all() as Row[];
  if (!columns.some((item) => String(item.name) === column)) {
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function contractFeePerYear(artist: Row): number {
  const quotation = Number(artist.quotation);
  const potential = Number(artist.potential ?? 50);
  return roundMoney(Math.max(1200, quotation * (1.4 + potential / 120)));
}

export function mapContract(row: Row | null, week: number): ArtistContract | null {
  if (!row) return null;
  return {
    id: String(row.id),
    artistId: String(row.artist_id),
    startWeek: Number(row.start_week),
    endWeek: Number(row.end_week),
    years: Number(row.years),
    fee: Number(row.fee),
    status: String(row.status),
    weeksRemaining: Math.max(0, Number(row.end_week) - week),
  };
}

export function getActiveContract(database: DatabaseSync, saveId: string, artistId: string, week: number): Row | null {
  const contract = database.prepare(`
    SELECT * FROM artist_contracts WHERE save_id = ? AND artist_id = ? AND status = 'active'
    ORDER BY start_week DESC LIMIT 1
  `).get(saveId, artistId) as Row | undefined;
  if (!contract) return null;
  if (Number(contract.end_week) < week) {
    database.prepare("UPDATE artist_contracts SET status = 'expired' WHERE id = ?").run(String(contract.id));
    return null;
  }
  return contract;
}

export const EMERGING_ARTIST_COUNT = EMERGING_NAMES.length;
export const EMERGING_ARTWORKS_PER_ARTIST = 2;
export const EMERGING_ARTWORK_COUNT = EMERGING_ARTIST_COUNT * EMERGING_ARTWORKS_PER_ARTIST;

export function ensureEmergingArtists(database: DatabaseSync, saveId: string): void {
  const save = database.prepare('SELECT seed, game_date FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) return;
  const gameYear = Number(String(save.game_date).slice(0, 4)) || 2025;
  const artistInsert = database.prepare(`
    INSERT OR IGNORE INTO artists (
      id, save_id, name, birth_year, death_year, nationality, biography, movement, category,
      reputation, popularity, quotation, rarity, productivity, is_fictional,
      sex, interests, character, potential, art_style, emerging, city, education
    ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const artworkInsert = database.prepare(`
    INSERT OR IGNORE INTO artworks (
      id, save_id, artist_id, title, year, category, subcategory, movement, themes, technique,
      width, height, materials, edition, authenticity, provenance, condition, current_value,
      historical_value, purchase_price, asking_price, owner, location, availability,
      image_seed, image_scene, image_mode, condition_status, created_week
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'Art dealer', 'Market desk', 'market', ?, ?, 'procedural', 'ok', 0)
  `);
  const titles = ['Studio su vuoto urbano', 'Frammento di memoria', 'Serie periferica', 'Composizione in transito', 'Appunto per una mappa', 'Ritratto di gruppo immaginario', 'Paesaggio intermedio', 'Segno e cancellazione'];
  const valuationInsert = database.prepare(`
    INSERT INTO artwork_valuations (save_id, artwork_id, week, game_date, value, reason)
    VALUES (?, ?, 0, ?, ?, 'Valutazione iniziale del mondo simulato')
  `);

  EMERGING_NAMES.forEach((name, index) => {
    const id = `${saveId}-emerging-artist-${index + 1}`;
    const random = createRandom(`${save.seed}:emerging:${name}`);
    const category = EMERGING_CATEGORIES[index % EMERGING_CATEGORIES.length];
    const categoryInfo = CATEGORIES.find((item) => item.name === category) ?? CATEGORIES[0];
    const potential = Math.round(52 + random() * 44);
    const reputation = Math.round(8 + random() * 20);
    const quotation = roundMoney(1400 + random() * 4200 + potential * 18);
    const age = index < 4 ? 18 + (index % 3) : 18 + Math.floor(random() * 23);
    const birthYear = gameYear - age;
    const sex = pick(random, ['F', 'M', 'X']);
    const interests = pickMany(random, INTERESTS, 3);
    const character = pickMany(random, CHARACTERS, 2);
    const biography = `${name} è una voce emergente della scena artistica internazionale, con studio a ${pick(random, CITIES)}. La sua ricerca, ancora lontana dai circuiti affermati, viene seguita con attenzione da gallerie e collezionisti disposti a investire sul lungo periodo.`;
    const nationality = pick(random, ['Statunitense', 'Statunitense', 'Italiana', 'Spagnola', 'Svedese', 'Giapponese', 'Ghanese', 'Marocchina', 'Polacca', 'Britannica']);
    artistInsert.run(
      id, saveId, name, birthYear, nationality, biography, 'Nuove tendenze e ricerca emergente', category,
      reputation, Math.round(10 + random() * 25), quotation, Math.round(20 + random() * 30), Math.round(40 + random() * 45),
      sex, interests, character, potential, `${categoryInfo.techniques[0]} e ricerca personale`, pick(random, CITIES), pick(random, EDUCATION),
    );
    const artworkCount = EMERGING_ARTWORKS_PER_ARTIST;
    for (let artworkIndex = 0; artworkIndex < artworkCount; artworkIndex += 1) {
      const artworkId = `${id}-artwork-${artworkIndex + 1}`;
      const width = Math.round((0.5 + random() * 1.6) * 100) / 100;
      const height = Math.round((0.6 + random() * 1.7) * 100) / 100;
      const value = roundMoney(Math.max(450, quotation * (0.18 + random() * 0.5)));
      const inserted = artworkInsert.run(
        artworkId, saveId, id, `${pick(random, titles)} n° ${artworkIndex + 1} — ${name}`, gameYear - Math.floor(random() * 3),
        category, 'Produzione emergente', 'Nuove tendenze e ricerca emergente', JSON.stringify([pick(random, ['Identità', 'Memoria', 'Cultura urbana', 'Tecnologia', 'Natura e clima'])]),
        pick(random, [...categoryInfo.techniques]), width, height, pick(random, [...categoryInfo.materials]),
        random() > 0.6 ? 'Edizione limitata' : 'Opera unica', 'Certificato dell’artista', 'Studio dell’artista, vendita primaria',
        Math.round(78 + random() * 20), value, value, roundMoney(value * 1.05),
        Math.floor(random() * 100000), pick(random, EMERGING_SCENES),
      );
      if (Number(inserted.changes) > 0) valuationInsert.run(saveId, artworkId, String(save.game_date), value);
    }
  });
}

export function migrateArtistProfiles(database: DatabaseSync): void {
  database.exec('BEGIN IMMEDIATE');
  try {
    ensureColumn(database, 'artists', 'sex', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(database, 'artists', 'interests', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(database, 'artists', 'character', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(database, 'artists', 'potential', 'INTEGER NOT NULL DEFAULT 50');
    ensureColumn(database, 'artists', 'art_style', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(database, 'artists', 'emerging', 'INTEGER NOT NULL DEFAULT 0');
    ensureColumn(database, 'artists', 'city', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(database, 'artists', 'education', "TEXT NOT NULL DEFAULT ''");
    database.exec(`
      CREATE TABLE IF NOT EXISTS artist_contracts (
        id TEXT PRIMARY KEY,
        save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
        artist_id TEXT NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
        start_week INTEGER NOT NULL,
        end_week INTEGER NOT NULL,
        years INTEGER NOT NULL,
        fee REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_artist_contracts_save ON artist_contracts(save_id, artist_id, status);
    `);

    const artists = database.prepare('SELECT * FROM artists').all() as Row[];
    const update = database.prepare(`
      UPDATE artists SET sex = ?, interests = ?, character = ?, potential = ?, art_style = ?, city = ?, education = ?
      WHERE id = ?
    `);
    for (const artist of artists) {
      const random = createRandom(`${artist.id}:artist-profile-v1`);
      const potential = artist.emerging ? Number(artist.potential) : Math.round(18 + random() * 62);
      update.run(
        String(artist.sex) || pick(random, ['F', 'M']),
        String(artist.interests) || pickMany(random, INTERESTS, 3),
        String(artist.character) || pickMany(random, CHARACTERS, 2),
        potential,
        String(artist.art_style) || `${artist.movement} · ${artist.category}`,
        String(artist.city) || String(artist.nationality),
        String(artist.education) || pick(random, EDUCATION),
        String(artist.id),
      );
    }

    const saves = database.prepare('SELECT id FROM saves').all() as Row[];
    for (const save of saves) ensureEmergingArtists(database, String(save.id));
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
