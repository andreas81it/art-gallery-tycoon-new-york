import type { DatabaseSync } from 'node:sqlite';
import { PRINT_CATEGORY } from '../shared/types.js';
import { createRandom, hashString, pick, randomInt, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';
import { ARTWORK_PRESENTATION_VERSION, reserveArtworkTitle, selectArtworkScene } from './artwork-presentation.js';

export interface PrintEditionDefinition {
  key: string;
  technique: 'Serigrafia' | 'Litografia';
  movement: string;
  size: number;
  basePrice: number;
  themes: string[];
}

export const PRINT_EDITIONS: PrintEditionDefinition[] = [
  { key: 'city-pop', technique: 'Serigrafia', movement: 'Pop art', size: 130, basePrice: 240, themes: ['Cultura urbana', 'Spazio pubblico'] },
  { key: 'silent-geometry', technique: 'Litografia', movement: 'Astrattismo geometrico', size: 75, basePrice: 380, themes: ['Astrattismo', 'Architettura'] },
  { key: 'memory-archive', technique: 'Serigrafia', movement: 'Contemporaneo', size: 50, basePrice: 420, themes: ['Memoria', 'Archivio'] },
  { key: 'new-york-nights', technique: 'Litografia', movement: 'Realismo poetico', size: 100, basePrice: 190, themes: ['Paesaggio', 'Viaggio'] },
];

export const PRINT_EDITION_TOTAL = PRINT_EDITIONS.reduce((total, edition) => total + edition.size, 0);

export function seedPrintEditions(database: DatabaseSync, saveId: string): number {
  const existing = database.prepare('SELECT COUNT(*) AS count FROM artworks WHERE save_id = ? AND (category = ? OR id LIKE ?)').get(saveId, PRINT_CATEGORY, `${saveId}-print-%`) as Row;
  if (Number(existing.count) > 0) return 0;
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) return 0;
  const seed = String(save.seed);
  const week = Number(save.week);
  const gameDate = String(save.game_date);
  const artists = database.prepare("SELECT * FROM artists WHERE save_id = ? AND is_fictional = 1 AND category = 'Grafica' ORDER BY rowid LIMIT ?").all(saveId, PRINT_EDITIONS.length) as Row[];
  const fallbackArtists = artists.length >= PRINT_EDITIONS.length ? [] : database.prepare('SELECT * FROM artists WHERE save_id = ? AND is_fictional = 1 ORDER BY rowid LIMIT ?').all(saveId, PRINT_EDITIONS.length) as Row[];
  const editionArtists = PRINT_EDITIONS.map((_, index) => artists[index] ?? fallbackArtists[index]);
  if (editionArtists.some((artist) => !artist)) return 0;

  const usedTitles = new Set<string>();
  const titleRows = database.prepare('SELECT title FROM artworks WHERE save_id = ?').all(saveId) as Row[];
  titleRows.forEach((row) => {
    const title = String(row.title);
    usedTitles.add(title);
    usedTitles.add(title.split(' — ')[0]);
  });

  const artworkStatement = database.prepare(`
    INSERT INTO artworks (
      id, save_id, artist_id, title, year, category, subcategory, movement, themes,
      technique, width, height, materials, edition, edition_size, edition_number,
      authenticity, provenance, condition, current_value, historical_value,
      purchase_price, asking_price, owner, location, availability,
      image_seed, image_scene, image_mode, presentation_version, condition_status,
      damage_notes, created_week
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 'procedural', ?, 'ok', '', ?)
  `);
  const valuationStatement = database.prepare(`
    INSERT INTO artwork_valuations (save_id, artwork_id, week, game_date, value, reason)
    VALUES (?, ?, ?, ?, ?, 'Valutazione iniziale dell’edizione a tiratura numerata; opera non unica del mondo simulato')
  `);

  let inserted = 0;
  PRINT_EDITIONS.forEach((edition, editionIndex) => {
    const artist = editionArtists[editionIndex] as Row;
    const random = createRandom(`${seed}:print-edition:${edition.key}`);
    const imageSeed = hashString(`${seed}:print-edition-image:${edition.key}`);
    const year = randomInt(random, 1965, 2023);
    const presentationInput = {
      id: `${saveId}-print-edition-${edition.key}`,
      imageSeed,
      category: PRINT_CATEGORY,
      movement: edition.movement,
      themes: edition.themes,
      year,
    };
    const imageScene = selectArtworkScene(presentationInput);
    const title = reserveArtworkTitle(presentationInput, usedTitles);
    const width = randomInt(random, 50, 76);
    const height = randomInt(random, 65, 110);
    const materials = pick(random, ['Inchiostri su carta da serigrafia', 'Carta cotone e pigmenti', 'Carta velina e inchiostro litografico']);

    for (let number = 1; number <= edition.size; number += 1) {
      const value = roundMoney(Math.max(90, edition.basePrice * (0.88 + random() * 0.3)));
      const marketRoll = random();
      const availability = marketRoll < 0.7 ? 'market' : marketRoll < 0.9 ? 'collection' : 'museum';
      const owner = availability === 'market'
        ? `Editions ${edition.technique === 'Serigrafia' ? 'Serigrafia' : 'Litografia'} ${editionIndex + 1} (simulato)`
        : availability === 'museum' ? 'Istituzione culturale' : `Collezione privata ${editionIndex + 1}`;
      const askingPrice = availability === 'market' ? roundMoney(value * (1.04 + random() * 0.18)) : null;
      const artworkId = `${saveId}-print-${edition.key}-${number}`;
      const condition = randomInt(random, 86, 100);
      artworkStatement.run(
        artworkId, saveId, String(artist.id), title, year, PRINT_CATEGORY,
        'Edizione limitata numerata', edition.movement, JSON.stringify(edition.themes),
        edition.technique, width, height, materials,
        `Esemplare ${number}/${edition.size} · tiratura numerata`, edition.size, number,
        'Certificato di autenticità e tiratura verificata',
        'Edizione stampata e distribuita dal laboratorio dell’artista nel mondo simulato; ogni esemplare è numerato e non è un pezzo unico',
        condition, value, value, askingPrice, owner,
        availability === 'market' ? 'Market desk — edizioni a prezzo accessibile' : 'Collezione privata',
        availability, imageSeed, imageScene, ARTWORK_PRESENTATION_VERSION, week,
      );
      valuationStatement.run(saveId, artworkId, week, gameDate, value);
      inserted += 1;
    }
  });
  return inserted;
}
