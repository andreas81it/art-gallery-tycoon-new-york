import type { DatabaseSync } from 'node:sqlite';
import type { InstallationDefinition } from '../shared/types.js';
import type { Row } from './db.js';
import { INSTALLATION_CATALOG } from './operations.js';

export interface ArtworkSlot {
  floor: Row;
  room: Row;
  slot: number;
}

export interface InstallationSpot {
  floor: Row;
  room: Row;
  x: number;
  z: number;
}

function capacityCost(database: DatabaseSync, roomId: string, excludedInstallationId?: string): number {
  const rows = database.prepare('SELECT catalog_key FROM gallery_installations WHERE room_id = ? AND id <> ?').all(roomId, excludedInstallationId ?? '') as Row[];
  return rows.reduce((total, row) => total + (INSTALLATION_CATALOG.find((item) => item.key === row.catalog_key)?.capacityCost ?? 0), 0);
}

export function effectiveRoomCapacity(database: DatabaseSync, room: Row): number {
  return Math.max(0, Number(room.exhibition_capacity) - capacityCost(database, String(room.id)));
}

export function findArtworkSlot(
  database: DatabaseSync,
  saveId: string,
  playerPropertyId: string,
  floorLevel: number,
  excludedArtworkId?: string,
): ArtworkSlot | null {
  const floor = database.prepare('SELECT * FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, playerPropertyId, floorLevel) as Row | undefined;
  if (!floor) return null;
  const rooms = database.prepare('SELECT * FROM gallery_rooms WHERE floor_id = ? AND save_id = ? ORDER BY position').all(floor.id, saveId) as Row[];
  for (const room of rooms) {
    const capacity = effectiveRoomCapacity(database, room);
    if (capacity <= 0) continue;
    const used = database.prepare('SELECT slot FROM artwork_placements WHERE room_id = ? AND artwork_id <> ?').all(room.id, excludedArtworkId ?? '') as Row[];
    const occupied = new Set(used.map((row) => Number(row.slot)));
    for (let slot = 0; slot < capacity; slot += 1) {
      if (!occupied.has(slot)) return { floor, room, slot };
    }
  }
  return null;
}

export function assignArtworkToFloor(
  database: DatabaseSync,
  saveId: string,
  playerPropertyId: string,
  artworkId: string,
  floorLevel: number,
  week: number,
): ArtworkSlot {
  const floorExists = database.prepare('SELECT 1 AS present FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, playerPropertyId, floorLevel);
  if (!floorExists) throw new Error('FLOOR_NOT_FOUND');
  const slot = findArtworkSlot(database, saveId, playerPropertyId, floorLevel, artworkId);
  if (!slot) throw new Error('NO_CAPACITY');
  database.prepare(`
    INSERT INTO artwork_placements (artwork_id, save_id, player_property_id, floor_id, room_id, slot, updated_week)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(artwork_id) DO UPDATE SET player_property_id = excluded.player_property_id,
      floor_id = excluded.floor_id, room_id = excluded.room_id, slot = excluded.slot, updated_week = excluded.updated_week
  `).run(artworkId, saveId, playerPropertyId, slot.floor.id, slot.room.id, slot.slot, week);
  return slot;
}

export function ensureArtworkPlacements(database: DatabaseSync, saveId: string, playerPropertyId: string, week: number): void {
  const floors = database.prepare('SELECT level FROM gallery_floors WHERE save_id = ? AND player_property_id = ? ORDER BY level').all(saveId, playerPropertyId) as Row[];
  const artworks = database.prepare(`
    SELECT a.id FROM artworks a WHERE a.save_id = ? AND a.owner = 'player' AND a.availability = 'gallery'
      AND a.condition_status IN ('ok', 'damaged')
      AND NOT EXISTS (SELECT 1 FROM artwork_placements ap WHERE ap.artwork_id = a.id)
    ORDER BY a.rowid LIMIT 48
  `).all(saveId) as Row[];
  for (const artwork of artworks) {
    for (const floor of floors) {
      try {
        assignArtworkToFloor(database, saveId, playerPropertyId, String(artwork.id), Number(floor.level), week);
        break;
      } catch (error) {
        if (error instanceof Error && error.message === 'NO_CAPACITY') continue;
        throw error;
      }
    }
  }
}

function overlaps(x: number, z: number, width: number, depth: number, other: Row): boolean {
  const otherWidth = Number(other.width);
  const otherDepth = Number(other.depth);
  if (otherWidth <= 0 || otherDepth <= 0) return false;
  return Math.abs(x - Number(other.x)) * 2 < width + otherWidth + 0.35
    && Math.abs(z - Number(other.z)) * 2 < depth + otherDepth + 0.35;
}

function findSpotInRoom(database: DatabaseSync, room: Row, definition: InstallationDefinition, excludedInstallationId?: string): { x: number; z: number } | null {
  if (definition.width + 0.5 > Number(room.width) || definition.depth + 0.5 > Number(room.depth)) return null;
  const others = database.prepare('SELECT * FROM gallery_installations WHERE room_id = ? AND id <> ?').all(room.id, excludedInstallationId ?? '') as Row[];
  const xValues = [-Number(room.width) / 2 + definition.width / 2 + 0.25, 0, Number(room.width) / 2 - definition.width / 2 - 0.25];
  const zValues = [-Number(room.depth) / 2 + definition.depth / 2 + 0.25, 0, Number(room.depth) / 2 - definition.depth / 2 - 0.25];
  const candidates = [
    [xValues[0], zValues[0]], [xValues[2], zValues[0]], [xValues[0], zValues[2]], [xValues[2], zValues[2]],
    [xValues[1], zValues[0]], [xValues[0], zValues[1]], [xValues[2], zValues[1]], [xValues[1], zValues[2]], [0, 0],
  ];
  for (const [x, z] of candidates) {
    if (!others.some((other) => overlaps(x, z, definition.width, definition.depth, other))) {
      return { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 };
    }
  }
  return null;
}

export function assignInstallationToFloor(
  database: DatabaseSync,
  saveId: string,
  playerPropertyId: string,
  installationId: string,
  definition: InstallationDefinition,
  floorLevel: number,
): InstallationSpot {
  const floor = database.prepare('SELECT * FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, playerPropertyId, floorLevel) as Row | undefined;
  if (!floor) throw new Error('FLOOR_NOT_FOUND');
  const rooms = database.prepare('SELECT * FROM gallery_rooms WHERE floor_id = ? AND save_id = ? ORDER BY position').all(floor.id, saveId) as Row[];
  const preference = ['events', 'vip', 'reception', 'exhibition', 'media', 'office', 'meeting', 'storage', 'archive', 'restoration'];
  rooms.sort((a, b) => preference.indexOf(String(a.type)) - preference.indexOf(String(b.type)) || Number(a.position) - Number(b.position));
  for (const room of rooms) {
    const nextCapacity = Math.max(0, Number(room.exhibition_capacity) - capacityCost(database, String(room.id), installationId) - definition.capacityCost);
    const placed = database.prepare('SELECT COUNT(*) AS count FROM artwork_placements WHERE room_id = ?').get(room.id) as Row;
    if (Number(placed.count) > nextCapacity) continue;
    const spot = findSpotInRoom(database, room, definition, installationId);
    if (spot) return { floor, room, ...spot };
  }
  throw new Error('NO_SPACE');
}

export function saveInstallationSpot(
  database: DatabaseSync,
  installationId: string,
  definition: InstallationDefinition,
  spot: InstallationSpot,
): void {
  database.prepare(`
    UPDATE gallery_installations SET floor_id = ?, room_id = ?, x = ?, z = ?, width = ?, depth = ?, height = ?
    WHERE id = ?
  `).run(spot.floor.id, spot.room.id, spot.x, spot.z, definition.width, definition.depth, definition.height, installationId);
}
