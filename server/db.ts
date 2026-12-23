import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { migrateArtworkPresentations } from './artwork-presentation.js';
import { migrateCatalogExtensions } from './catalog-migration.js';
import { migrateArtistProfiles } from './artists.js';

export type Row = Record<string, any>;

export function createDatabase(filename: string): DatabaseSync {
  if (filename !== ':memory:') {
    mkdirSync(dirname(resolve(filename)), { recursive: true });
  }
  const database = new DatabaseSync(filename);
  database.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  initializeSchema(database);
  migrateArtworkPresentations(database);
  migrateCatalogExtensions(database);
  migrateArtistProfiles(database);
  return database;
}

export function initializeSchema(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS saves (
      id TEXT PRIMARY KEY,
      gallery_name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      monogram TEXT NOT NULL,
      accent TEXT NOT NULL,
      philosophy TEXT NOT NULL,
      specialization TEXT NOT NULL,
      seed TEXT NOT NULL,
      week INTEGER NOT NULL DEFAULT 0,
      game_date TEXT NOT NULL,
      city_time_minutes INTEGER NOT NULL DEFAULT 540,
      city_day_offset INTEGER NOT NULL DEFAULT 0,
      cash REAL NOT NULL,
      reputation_commercial REAL NOT NULL,
      reputation_artistic REAL NOT NULL,
      reputation_collectors REAL NOT NULL,
      reputation_critics REAL NOT NULL,
      reputation_international REAL NOT NULL,
      settings TEXT NOT NULL DEFAULT '{"quality":"high"}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS properties (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      borough TEXT NOT NULL,
      neighborhood TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      price REAL NOT NULL,
      monthly_rent REAL NOT NULL,
      deposit REAL NOT NULL,
      area REAL NOT NULL,
      rooms INTEGER NOT NULL,
      floors INTEGER NOT NULL,
      ceiling_height REAL NOT NULL,
      luminosity INTEGER NOT NULL,
      storefront INTEGER NOT NULL,
      condition TEXT NOT NULL,
      exhibition_potential INTEGER NOT NULL,
      renovation_cost REAL NOT NULL,
      monthly_cost REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'available'
    );

    CREATE TABLE IF NOT EXISTS player_properties (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      property_id TEXT NOT NULL REFERENCES properties(id),
      tenure TEXT NOT NULL,
      acquired_week INTEGER NOT NULL,
      paid_amount REAL NOT NULL,
      monthly_obligation REAL NOT NULL,
      open_days TEXT NOT NULL DEFAULT '1,2,3,4,5',
      open_time TEXT NOT NULL DEFAULT '10:00',
      close_time TEXT NOT NULL DEFAULT '18:00',
      ticket_price REAL NOT NULL DEFAULT 0,
      music_genre TEXT NOT NULL DEFAULT 'classical',
      music_enabled INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS gallery_floors (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      player_property_id TEXT NOT NULL REFERENCES player_properties(id) ON DELETE CASCADE,
      level INTEGER NOT NULL,
      name TEXT NOT NULL,
      height REAL NOT NULL,
      width REAL NOT NULL,
      depth REAL NOT NULL,
      UNIQUE(player_property_id, level)
    );

    CREATE TABLE IF NOT EXISTS gallery_rooms (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      floor_id TEXT NOT NULL REFERENCES gallery_floors(id) ON DELETE CASCADE,
      player_property_id TEXT NOT NULL REFERENCES player_properties(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      x REAL NOT NULL,
      z REAL NOT NULL,
      width REAL NOT NULL,
      depth REAL NOT NULL,
      height REAL NOT NULL,
      wall_color TEXT NOT NULL,
      floor_color TEXT NOT NULL,
      exhibition_capacity INTEGER NOT NULL,
      position INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      biography TEXT NOT NULL,
      experience INTEGER NOT NULL,
      skill REAL NOT NULL,
      reliability REAL NOT NULL,
      salary REAL NOT NULL,
      hiring_cost REAL NOT NULL,
      morale REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'candidate',
      hired_week INTEGER,
      created_week INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS gallery_installations (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      player_property_id TEXT NOT NULL REFERENCES player_properties(id) ON DELETE CASCADE,
      catalog_key TEXT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      cost REAL NOT NULL,
      monthly_cost REAL NOT NULL,
      installed_week INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      floor_id TEXT,
      room_id TEXT,
      x REAL NOT NULL DEFAULT 0,
      z REAL NOT NULL DEFAULT 0,
      width REAL NOT NULL DEFAULT 0,
      depth REAL NOT NULL DEFAULT 0,
      height REAL NOT NULL DEFAULT 0,
      UNIQUE(save_id, player_property_id, catalog_key)
    );

    CREATE TABLE IF NOT EXISTS artwork_placements (
      artwork_id TEXT PRIMARY KEY REFERENCES artworks(id) ON DELETE CASCADE,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      player_property_id TEXT NOT NULL REFERENCES player_properties(id) ON DELETE CASCADE,
      floor_id TEXT NOT NULL REFERENCES gallery_floors(id) ON DELETE CASCADE,
      room_id TEXT NOT NULL REFERENCES gallery_rooms(id) ON DELETE CASCADE,
      slot INTEGER NOT NULL,
      updated_week INTEGER NOT NULL DEFAULT 0,
      UNIQUE(room_id, slot)
    );

    CREATE TABLE IF NOT EXISTS gallery_events (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      player_property_id TEXT NOT NULL REFERENCES player_properties(id) ON DELETE CASCADE,
      floor_level INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      event_week INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'planned',
      ticket_price REAL NOT NULL DEFAULT 0,
      total_cost REAL NOT NULL,
      expected_visitors INTEGER NOT NULL,
      actual_visitors INTEGER,
      revenue REAL NOT NULL DEFAULT 0,
      reputation_effect REAL NOT NULL DEFAULT 0,
      popularity_effect REAL NOT NULL DEFAULT 0,
      sales_effect REAL NOT NULL DEFAULT 0,
      configuration TEXT NOT NULL,
      created_week INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS artists (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      birth_year INTEGER NOT NULL,
      death_year INTEGER,
      nationality TEXT NOT NULL,
      biography TEXT NOT NULL,
      movement TEXT NOT NULL,
      category TEXT NOT NULL,
      reputation REAL NOT NULL,
      popularity REAL NOT NULL,
      quotation REAL NOT NULL,
      rarity REAL NOT NULL,
      productivity REAL NOT NULL,
      is_fictional INTEGER NOT NULL DEFAULT 1,
      source_url TEXT,
      license TEXT,
      external_id TEXT
    );

    CREATE TABLE IF NOT EXISTS artworks (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      artist_id TEXT NOT NULL REFERENCES artists(id),
      title TEXT NOT NULL,
      year INTEGER NOT NULL,
      category TEXT NOT NULL,
      subcategory TEXT NOT NULL,
      movement TEXT NOT NULL,
      themes TEXT NOT NULL,
      technique TEXT NOT NULL,
      width REAL NOT NULL,
      height REAL NOT NULL,
      materials TEXT NOT NULL,
      edition TEXT NOT NULL,
      authenticity TEXT NOT NULL,
      provenance TEXT NOT NULL,
      condition REAL NOT NULL,
      current_value REAL NOT NULL,
      historical_value REAL NOT NULL,
      purchase_price REAL,
      asking_price REAL,
      owner TEXT NOT NULL,
      location TEXT NOT NULL,
      availability TEXT NOT NULL,
      image_seed INTEGER NOT NULL,
      image_scene TEXT NOT NULL DEFAULT '',
      image_mode TEXT NOT NULL DEFAULT 'procedural',
      asset_path TEXT,
      source_url TEXT,
      license TEXT,
      external_id TEXT,
      presentation_version INTEGER NOT NULL DEFAULT 1,
      date_label TEXT,
      dimensions_label TEXT,
      condition_status TEXT NOT NULL DEFAULT 'ok',
      damage_notes TEXT NOT NULL DEFAULT '',
      restoration_week INTEGER,
      theft_week INTEGER,
      recovery_week INTEGER,
      created_week INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS artwork_valuations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      artwork_id TEXT NOT NULL REFERENCES artworks(id) ON DELETE CASCADE,
      week INTEGER NOT NULL,
      game_date TEXT NOT NULL,
      value REAL NOT NULL,
      reason TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      week INTEGER NOT NULL,
      game_date TEXT NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      counterparty TEXT NOT NULL,
      description TEXT NOT NULL,
      artwork_id TEXT REFERENCES artworks(id)
    );

    CREATE TABLE IF NOT EXISTS auctions (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      artwork_id TEXT NOT NULL REFERENCES artworks(id),
      estimate_low REAL NOT NULL,
      estimate_high REAL NOT NULL,
      starting_bid REAL NOT NULL,
      current_bid REAL NOT NULL DEFAULT 0,
      minimum_increment REAL NOT NULL,
      bidder TEXT NOT NULL DEFAULT '',
      ends_week INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS collectors (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      nationality TEXT NOT NULL,
      liquidity REAL NOT NULL,
      preferred_category TEXT NOT NULL,
      preferred_theme TEXT NOT NULL,
      price_sensitivity REAL NOT NULL,
      relationship REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS competitors (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      neighborhood TEXT NOT NULL,
      specialization TEXT NOT NULL,
      cash REAL NOT NULL,
      reputation REAL NOT NULL,
      strategy TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS news (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      week INTEGER NOT NULL,
      game_date TEXT NOT NULL,
      category TEXT NOT NULL,
      headline TEXT NOT NULL,
      body TEXT NOT NULL,
      tone TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS weekly_reports (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      week INTEGER NOT NULL,
      game_date TEXT NOT NULL,
      starting_cash REAL NOT NULL,
      ending_cash REAL NOT NULL,
      sales_revenue REAL NOT NULL,
      services_revenue REAL NOT NULL DEFAULT 0,
      ticket_revenue REAL NOT NULL DEFAULT 0,
      events_revenue REAL NOT NULL DEFAULT 0,
      visitors_count INTEGER NOT NULL DEFAULT 0,
      events_count INTEGER NOT NULL DEFAULT 0,
      purchase_costs REAL NOT NULL,
      operating_costs REAL NOT NULL,
      incidents_count INTEGER NOT NULL DEFAULT 0,
      restorations_count INTEGER NOT NULL DEFAULT 0,
      sales_count INTEGER NOT NULL,
      purchases_count INTEGER NOT NULL,
      average_market_change REAL NOT NULL,
      headlines TEXT NOT NULL,
      UNIQUE(save_id, week)
    );

    CREATE TABLE IF NOT EXISTS market_indices (
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      week INTEGER NOT NULL,
      value REAL NOT NULL,
      change REAL NOT NULL,
      PRIMARY KEY(save_id, category, week)
    );

    CREATE TABLE IF NOT EXISTS city_vehicles (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      catalog_key TEXT NOT NULL,
      color TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      district_id TEXT NOT NULL DEFAULT 'chelsea',
      x REAL NOT NULL DEFAULT 0,
      z REAL NOT NULL DEFAULT 0,
      heading REAL NOT NULL DEFAULT 0,
      parked INTEGER NOT NULL DEFAULT 1,
      position_initialized INTEGER NOT NULL DEFAULT 0,
      purchase_price REAL NOT NULL,
      purchased_week INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_properties_save ON properties(save_id, status, neighborhood);
    CREATE INDEX IF NOT EXISTS idx_gallery_floors_property ON gallery_floors(player_property_id, level);
    CREATE INDEX IF NOT EXISTS idx_gallery_rooms_floor ON gallery_rooms(floor_id, position);
    CREATE INDEX IF NOT EXISTS idx_employees_save ON employees(save_id, status, role);
    CREATE INDEX IF NOT EXISTS idx_installations_save ON gallery_installations(save_id, player_property_id, active);
    CREATE INDEX IF NOT EXISTS idx_placements_property ON artwork_placements(save_id, player_property_id, floor_id);
    CREATE INDEX IF NOT EXISTS idx_events_save ON gallery_events(save_id, status, event_week);
    CREATE INDEX IF NOT EXISTS idx_artworks_save ON artworks(save_id, availability, category);
    CREATE INDEX IF NOT EXISTS idx_artworks_artist ON artworks(artist_id);
    CREATE INDEX IF NOT EXISTS idx_artworks_owner ON artworks(save_id, owner);
    CREATE INDEX IF NOT EXISTS idx_valuations_artwork ON artwork_valuations(artwork_id, week);
    CREATE INDEX IF NOT EXISTS idx_transactions_save ON transactions(save_id, week DESC);
    CREATE INDEX IF NOT EXISTS idx_news_save ON news(save_id, week DESC);
    CREATE INDEX IF NOT EXISTS idx_auctions_save ON auctions(save_id, status, ends_week);
    CREATE INDEX IF NOT EXISTS idx_city_vehicles_save ON city_vehicles(save_id, is_active);
  `);
  const artworkColumns: [string, string][] = [
    ['image_scene', "TEXT NOT NULL DEFAULT ''"],
    ['presentation_version', 'INTEGER NOT NULL DEFAULT 1'],
    ['image_mode', "TEXT NOT NULL DEFAULT 'procedural'"],
    ['asset_path', 'TEXT'],
    ['source_url', 'TEXT'],
    ['license', 'TEXT'],
    ['external_id', 'TEXT'],
    ['date_label', 'TEXT'],
    ['dimensions_label', 'TEXT'],
    ['condition_status', "TEXT NOT NULL DEFAULT 'ok'"],
    ['damage_notes', "TEXT NOT NULL DEFAULT ''"],
    ['restoration_week', 'INTEGER'],
    ['theft_week', 'INTEGER'],
    ['recovery_week', 'INTEGER'],
    ['edition_size', 'INTEGER'],
    ['edition_number', 'INTEGER'],
    ['auto_place', 'INTEGER NOT NULL DEFAULT 1'],
  ];
  artworkColumns.forEach(([name, definition]) => ensureColumn(database, 'artworks', name, definition));
  const playerPropertyColumns: [string, string][] = [
    ['open_days', "TEXT NOT NULL DEFAULT '1,2,3,4,5'"],
    ['open_time', "TEXT NOT NULL DEFAULT '10:00'"],
    ['close_time', "TEXT NOT NULL DEFAULT '18:00'"],
    ['ticket_price', 'REAL NOT NULL DEFAULT 0'],
    ['music_genre', "TEXT NOT NULL DEFAULT 'classical'"],
    ['music_enabled', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  playerPropertyColumns.forEach(([name, definition]) => ensureColumn(database, 'player_properties', name, definition));
  const installationColumns: [string, string][] = [
    ['floor_id', 'TEXT'], ['room_id', 'TEXT'],
    ['x', 'REAL NOT NULL DEFAULT 0'], ['z', 'REAL NOT NULL DEFAULT 0'],
    ['width', 'REAL NOT NULL DEFAULT 0'], ['depth', 'REAL NOT NULL DEFAULT 0'], ['height', 'REAL NOT NULL DEFAULT 0'],
  ];
  installationColumns.forEach(([name, definition]) => ensureColumn(database, 'gallery_installations', name, definition));
  database.exec('CREATE INDEX IF NOT EXISTS idx_installations_room ON gallery_installations(room_id, active)');
  database.exec(`
    CREATE TRIGGER IF NOT EXISTS artwork_placement_visibility AFTER UPDATE OF owner, availability, condition_status ON artworks
    WHEN NEW.owner <> 'player' OR NEW.availability <> 'gallery' OR NEW.condition_status NOT IN ('ok', 'damaged')
    BEGIN
      DELETE FROM artwork_placements WHERE artwork_id = NEW.id;
    END
  `);
  database.exec('CREATE INDEX IF NOT EXISTS idx_artworks_condition ON artworks(save_id, owner, condition_status)');
  (['source_url', 'license', 'external_id'] as const).forEach((name) => ensureColumn(database, 'artists', name, 'TEXT'));
  ensureColumn(database, 'weekly_reports', 'services_revenue', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(database, 'weekly_reports', 'ticket_revenue', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(database, 'weekly_reports', 'events_revenue', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(database, 'weekly_reports', 'visitors_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'weekly_reports', 'events_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'weekly_reports', 'incidents_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'weekly_reports', 'restorations_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(database, 'saves', 'city_time_minutes', 'INTEGER NOT NULL DEFAULT 540');
  ensureColumn(database, 'saves', 'city_day_offset', 'INTEGER NOT NULL DEFAULT 0');
}

function ensureColumn(database: DatabaseSync, table: string, name: string, definition: string): void {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all() as Row[];
  if (!columns.some((column) => column.name === name)) {
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
  }
}

export function localId(saveId: string, id: string): string {
  return id.startsWith(`${saveId}-`) ? id.slice(saveId.length + 1) : id;
}

export function addWeeks(dateString: string, weeks: number): string {
  const date = new Date(`${dateString.slice(0, 10)}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}
