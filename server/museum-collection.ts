import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createRandom, hashString, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';

export interface MuseumCollectionRecord {
  id: number;
  group: 'photograph' | 'sculpture' | 'painting' | 'print' | 'drawing' | 'design';
  title: string;
  asset: string;
  source: string;
  imageSource: string;
  license: string;
  artistId: string;
  artistName: string;
  artistDisplay: string;
  birthYear: number;
  deathYear: number | null;
  nationality: string;
  year: number;
  dateLabel: string;
  medium: string;
  classification: string;
  artworkType: string;
  department: string;
  dimensions: string;
  creditLine: string;
  provenance: string;
  terms: string[];
  style: string;
}

let cachedCollection: MuseumCollectionRecord[] | null = null;

export function loadMuseumCollection(): MuseumCollectionRecord[] {
  if (cachedCollection) return cachedCollection;
  const path = [resolve('public/museum/collection.json'), resolve('dist/client/museum/collection.json')]
    .find((candidate) => existsSync(candidate));
  if (!path) throw new Error('Collezione museale locale non trovata');
  cachedCollection = JSON.parse(readFileSync(path, 'utf8')) as MuseumCollectionRecord[];
  return cachedCollection;
}

const GROUP_DETAILS = {
  photograph: { category: 'Fotografia', scene: 'fotografia', movement: 'Fotografia documentaria' },
  sculpture: { category: 'Scultura', scene: 'scultura', movement: 'Scultura storica e moderna' },
  painting: { category: 'Pittura', scene: 'documento', movement: 'Pittura storica' },
  print: { category: 'Grafica', scene: 'documento', movement: 'Grafica d’arte' },
  drawing: { category: 'Grafica', scene: 'documento', movement: 'Disegno e studio preparatorio' },
  design: { category: 'Design e arti applicate', scene: 'design', movement: 'Design da collezione' },
} as const;

function dimensionsInCentimeters(record: MuseumCollectionRecord): { width: number; height: number } {
  const match = record.dimensions.match(/(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*cm/i);
  if (match) return { width: Number(match[1]), height: Number(match[2]) };
  return record.group === 'sculpture' ? { width: 45, height: 80 } : { width: 40, height: 50 };
}

function artistKey(record: MuseumCollectionRecord): string {
  return `${record.artistId}:${record.artistName}:${record.birthYear}:${record.deathYear ?? ''}`;
}

export function importMuseumCollection(database: DatabaseSync, saveId: string): number {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) return 0;
  const records = loadMuseumCollection();
  const existing = database.prepare("SELECT external_id FROM artworks WHERE save_id = ? AND image_mode = 'museum'").all(saveId) as Row[];
  const existingIds = new Set(existing.map((row) => String(row.external_id)));
  const pending = records.filter((record) => !existingIds.has(String(record.id)));
  if (pending.length === 0) return 0;

  const week = Number(save.week);
  const gameDate = String(save.game_date);
  const seed = String(save.seed);
  const artistStatement = database.prepare(`
    INSERT OR IGNORE INTO artists (
      id, save_id, name, birth_year, death_year, nationality, biography, movement,
      category, reputation, popularity, quotation, rarity, productivity, is_fictional,
      source_url, license, external_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `);
  const artworkStatement = database.prepare(`
    INSERT INTO artworks (
      id, save_id, artist_id, title, year, category, subcategory, movement, themes,
      technique, width, height, materials, edition, authenticity, provenance, condition,
      current_value, historical_value, purchase_price, asking_price, owner, location,
      availability, image_seed, image_scene, image_mode, asset_path, source_url, license,
      external_id, presentation_version, date_label, dimensions_label, condition_status,
      damage_notes, created_week
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 'museum', ?, ?, ?, ?, 4, ?, ?, 'ok', '', ?)
  `);
  const valuationStatement = database.prepare(`
    INSERT INTO artwork_valuations (save_id, artwork_id, week, game_date, value, reason)
    VALUES (?, ?, ?, ?, ?, 'Valutazione simulata iniziale; dato museale e valore di mercato distinti')
  `);

  let imported = 0;
  for (const record of pending) {
    const details = GROUP_DETAILS[record.group];
    const random = createRandom(`${seed}:museum:${record.id}`);
    const key = artistKey(record);
    const artistHash = hashString(key);
    const artistId = `${saveId}-museum-artist-${artistHash}`;
    const artistRandom = createRandom(`${seed}:museum-artist:${key}`);
    const reputation = Math.round(38 + artistRandom() * 58);
    const popularity = Math.round(32 + artistRandom() * 64);
    const quotation = roundMoney(4000 + reputation * reputation * 85 + artistRandom() * 80000);
    const artistName = record.artistName.trim() || 'Autore non identificato';
    const nationality = record.nationality.trim() || 'Non documentata';
    const lifeDates = record.birthYear > 0
      ? `Nato nel ${record.birthYear}${record.deathYear ? `, deceduto nel ${record.deathYear}` : ''}.`
      : 'Date di nascita e morte non documentate nel record museale.';
    const biography = `${artistName}. ${lifeDates} Nazionalità catalografica: ${nationality}. ${record.artistDisplay.trim()} Scheda derivata dai metadati del Metropolitan Museum of Art; reputazione, popolarità e quotazioni sono parametri simulati dal gioco e non valutazioni del museo.`;
    artistStatement.run(
      artistId, saveId, artistName, record.birthYear, record.deathYear, nationality, biography,
      details.movement, details.category, reputation, popularity, quotation,
      roundMoney(0.55 + artistRandom() * 0.45), roundMoney(artistRandom() * 0.35),
      record.source, record.license, `${record.artistId}:${artistHash}`,
    );

    const artworkId = `${saveId}-museum-artwork-${record.id}`;
    const condition = Math.round(76 + random() * 24);
    const value = roundMoney(Math.max(1200, quotation * (0.45 + random() * 2.4)));
    const marketRoll = random();
    const availability = marketRoll < 0.42 ? 'market' : marketRoll < 0.68 ? 'museum' : 'collection';
    const owner = availability === 'market' ? 'Market desk museale (simulato)' : availability === 'museum' ? 'Istituzione culturale (disponibilità simulata)' : 'Collezione privata (simulata)';
    const askingPrice = availability === 'market' ? roundMoney(value * (1.08 + random() * 0.35)) : null;
    const dimensions = dimensionsInCentimeters(record);
    const themes = record.terms.length > 0 ? record.terms.slice(0, 4) : [record.department];
    artworkStatement.run(
      artworkId, saveId, artistId, record.title, record.year, details.category,
      record.classification || record.artworkType, details.movement, JSON.stringify(themes),
      record.medium, dimensions.width, dimensions.height, record.medium,
      record.group === 'photograph' || record.group === 'print' ? 'Edizione catalografica museale' : 'Opera unica catalogata',
      'Attribuzione e catalogo Met; due diligence di gioco simulata',
      record.provenance || record.creditLine, condition, value, value, askingPrice, owner,
      availability === 'market' ? 'Market desk — disponibilità simulata' : 'Deposito del mondo simulato',
      availability, hashString(`${seed}:${record.id}:image`), details.scene,
      record.asset, record.source, record.license, String(record.id), record.dateLabel, record.dimensions, week,
    );
    valuationStatement.run(saveId, artworkId, week, gameDate, value);
    imported += 1;
  }
  return imported;
}
