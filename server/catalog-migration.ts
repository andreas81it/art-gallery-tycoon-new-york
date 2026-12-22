import type { DatabaseSync } from 'node:sqlite';
import { ARTWORK_PRESENTATION_VERSION } from './artwork-presentation.js';
import { CATEGORIES } from './content.js';
import type { Row } from './db.js';
import { importMuseumCollection } from './museum-collection.js';
import { repairInstallationPlacements } from './spatial.js';
import { seedPrintEditions } from './print-editions.js';
import { roomExhibitionCapacity } from './gallery-plan.js';

export function migrateCatalogExtensions(database: DatabaseSync): void {
  database.exec('BEGIN IMMEDIATE');
  try {
    const legacy = database.prepare(`
      SELECT a.* FROM artworks a
      JOIN artists ar ON ar.id = a.artist_id
      WHERE ar.is_fictional = 1 AND a.category IN ('Fotografia', 'Scultura')
    `).all() as Row[];
    const artworkUpdate = database.prepare(`
      UPDATE artworks SET title = ?, category = 'Grafica', subcategory = ?, movement = 'Studio e ricerca su carta',
        technique = 'Disegno e tecnica mista su carta', materials = 'Carta, grafite e tecnica mista',
        image_scene = 'documento', presentation_version = ? WHERE id = ?
    `);
    for (const artwork of legacy) {
      const isPhotograph = artwork.category === 'Fotografia';
      const title = String(artwork.title).includes(' — studio su carta')
        ? String(artwork.title)
        : `${artwork.title} — studio su carta (${String(artwork.id).slice(-8)})`;
      artworkUpdate.run(
        title,
        isPhotograph ? 'Studio fotografico su carta' : 'Studio preparatorio per scultura',
        ARTWORK_PRESENTATION_VERSION,
        artwork.id,
      );
    }
    const legacyArtists = database.prepare("SELECT * FROM artists WHERE is_fictional = 1 AND category IN ('Fotografia', 'Scultura')").all() as Row[];
    const artistUpdate = database.prepare("UPDATE artists SET category = 'Grafica', biography = ? WHERE id = ?");
    for (const artist of legacyArtists) {
      const note = ' I lavori un tempo presentati come fotografia o scultura sono ora classificati esplicitamente come studi su carta; le opere fotografiche e scultoree del catalogo sono record museali reali.';
      const biography = String(artist.biography).includes('sono ora classificati')
        ? String(artist.biography)
        : `${artist.biography}${note}`;
      artistUpdate.run(biography, artist.id);
    }

    database.prepare(`UPDATE artworks SET condition_status = 'ok'
      WHERE condition_status IS NULL OR condition_status NOT IN ('ok', 'damaged', 'under_restoration', 'stolen')`).run();
    database.prepare(`UPDATE artworks SET availability = 'gallery'
      WHERE owner = 'player' AND (availability IS NULL OR availability NOT IN ('gallery', 'collection', 'market', 'auction', 'restoration', 'stolen'))`).run();
    database.prepare(`UPDATE artworks SET availability = 'gallery'
      WHERE owner = 'player' AND availability = 'market' AND asking_price IS NULL`).run();

    const rooms = database.prepare('SELECT id, type, width, depth FROM gallery_rooms').all() as Row[];
    const roomCapacityUpdate = database.prepare('UPDATE gallery_rooms SET exhibition_capacity = ? WHERE id = ?');
    for (const room of rooms) {
      roomCapacityUpdate.run(roomExhibitionCapacity(String(room.type) as never, Number(room.width), Number(room.depth)), String(room.id));
    }

    const saves = database.prepare('SELECT id, week FROM saves').all() as Row[];
    const indexStatement = database.prepare(`
      INSERT OR IGNORE INTO market_indices (save_id, category, week, value, change) VALUES (?, ?, ?, 100, 0)
    `);
    for (const save of saves) {
      for (const category of CATEGORIES) indexStatement.run(save.id, category.name, Number(save.week));
      importMuseumCollection(database, String(save.id));
      seedPrintEditions(database, String(save.id));
      repairInstallationPlacements(database, String(save.id));
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
