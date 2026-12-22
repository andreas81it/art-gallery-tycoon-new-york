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

function normalizeDimension(value: number): number {
  let dimension = Number(value);
  if (!Number.isFinite(dimension) || dimension <= 0) return 1;
  for (let step = 0; step < 3 && dimension > 4; step += 1) dimension /= 100;
  return Math.min(4, Math.max(0.05, dimension));
}

export function artworkSpaceCost(artwork: { width: number; height: number }): number {
  const width = normalizeDimension(artwork.width);
  const height = normalizeDimension(artwork.height);
  const area = Math.max(0.2, width * height);
  if (area <= 2) return 1;
  if (area <= 5) return 2;
  return 3;
}

export function roomUsedSlots(database: DatabaseSync, roomId: string, excludedArtworkId?: string): number {
  const rows = database.prepare(`
    SELECT a.width, a.height FROM artwork_placements ap
    JOIN artworks a ON a.id = ap.artwork_id
    WHERE ap.room_id = ? AND ap.artwork_id <> ?
  `).all(roomId, excludedArtworkId ?? '') as Row[];
  return rows.reduce((total, row) => total + artworkSpaceCost({ width: Number(row.width), height: Number(row.height) }), 0);
}

export function roomFreeSlots(database: DatabaseSync, room: Row): number {
  return Math.max(0, effectiveRoomCapacity(database, room) - roomUsedSlots(database, String(room.id)));
}

export function findArtworkSlot(
  database: DatabaseSync,
  saveId: string,
  playerPropertyId: string,
  floorLevel: number,
  excludedArtworkId?: string,
  roomId?: string,
  requiredSlots = 1,
): ArtworkSlot | null {
  const floor = database.prepare('SELECT * FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, playerPropertyId, floorLevel) as Row | undefined;
  if (!floor) return null;
  const rooms = (roomId
    ? database.prepare('SELECT * FROM gallery_rooms WHERE floor_id = ? AND save_id = ? AND id = ? AND player_property_id = ? ORDER BY position').all(floor.id, saveId, roomId, playerPropertyId)
    : database.prepare('SELECT * FROM gallery_rooms WHERE floor_id = ? AND save_id = ? ORDER BY position').all(floor.id, saveId)) as Row[];
  for (const room of rooms) {
    const capacity = effectiveRoomCapacity(database, room);
    const used = roomUsedSlots(database, String(room.id), excludedArtworkId);
    if (used + requiredSlots > capacity) continue;
    const rows = database.prepare('SELECT slot FROM artwork_placements WHERE room_id = ? AND artwork_id <> ?').all(room.id, excludedArtworkId ?? '') as Row[];
    const usedSlots = new Set(rows.map((row) => Number(row.slot)));
    let slot = 0;
    while (usedSlots.has(slot)) slot += 1;
    return { floor, room, slot };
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
  roomId?: string,
): ArtworkSlot {
  const floorExists = database.prepare('SELECT 1 AS present FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, playerPropertyId, floorLevel);
  if (!floorExists) throw new Error('FLOOR_NOT_FOUND');
  if (roomId) {
    const roomExists = database.prepare('SELECT 1 AS present FROM gallery_rooms WHERE id = ? AND save_id = ? AND player_property_id = ?').get(roomId, saveId, playerPropertyId);
    if (!roomExists) throw new Error('ROOM_NOT_FOUND');
  }
  const artwork = database.prepare('SELECT width, height FROM artworks WHERE id = ? AND save_id = ?').get(artworkId, saveId) as Row | undefined;
  const requiredSlots = artwork ? artworkSpaceCost({ width: Number(artwork.width), height: Number(artwork.height) }) : 1;
  const slot = findArtworkSlot(database, saveId, playerPropertyId, floorLevel, artworkId, roomId, requiredSlots);
  if (!slot) throw new Error(roomId ? 'ROOM_FULL' : 'NO_CAPACITY');
  database.prepare(`
    INSERT INTO artwork_placements (artwork_id, save_id, player_property_id, floor_id, room_id, slot, updated_week)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(artwork_id) DO UPDATE SET player_property_id = excluded.player_property_id,
      floor_id = excluded.floor_id, room_id = excluded.room_id, slot = excluded.slot, updated_week = excluded.updated_week
  `).run(artworkId, saveId, playerPropertyId, slot.floor.id, slot.room.id, slot.slot, week);
  return slot;
}

export function removeArtworkPlacement(database: DatabaseSync, saveId: string, artworkId: string): boolean {
  const result = database.prepare('DELETE FROM artwork_placements WHERE artwork_id = ? AND save_id = ?').run(artworkId, saveId);
  return result.changes > 0;
}

function removeOrphanPlacements(database: DatabaseSync, saveId: string, playerPropertyId: string): void {
  database.prepare(`
    DELETE FROM artwork_placements
    WHERE save_id = ? AND player_property_id = ? AND (
      NOT EXISTS (SELECT 1 FROM gallery_rooms r WHERE r.id = artwork_placements.room_id AND r.player_property_id = artwork_placements.player_property_id)
      OR NOT EXISTS (SELECT 1 FROM gallery_floors f WHERE f.id = artwork_placements.floor_id AND f.player_property_id = artwork_placements.player_property_id)
      OR NOT EXISTS (SELECT 1 FROM artworks a WHERE a.id = artwork_placements.artwork_id AND a.save_id = artwork_placements.save_id)
    )
  `).run(saveId, playerPropertyId);
}

export function ensureArtworkPlacements(database: DatabaseSync, saveId: string, playerPropertyId: string, week: number): void {
  removeOrphanPlacements(database, saveId, playerPropertyId);
  const floors = database.prepare('SELECT level FROM gallery_floors WHERE save_id = ? AND player_property_id = ? ORDER BY level').all(saveId, playerPropertyId) as Row[];
  const artworks = database.prepare(`
    SELECT a.id FROM artworks a WHERE a.save_id = ? AND a.owner = 'player' AND a.availability = 'gallery'
      AND a.condition_status IN ('ok', 'damaged') AND a.auto_place = 1
      AND NOT EXISTS (SELECT 1 FROM artwork_placements ap WHERE ap.artwork_id = a.id)
    ORDER BY a.rowid LIMIT 200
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
  roomId?: string,
): InstallationSpot {
  const floor = database.prepare('SELECT * FROM gallery_floors WHERE save_id = ? AND player_property_id = ? AND level = ?').get(saveId, playerPropertyId, floorLevel) as Row | undefined;
  if (!floor) throw new Error('FLOOR_NOT_FOUND');
  const rooms = (roomId
    ? database.prepare('SELECT * FROM gallery_rooms WHERE floor_id = ? AND save_id = ? AND id = ? AND player_property_id = ? ORDER BY position').all(floor.id, saveId, roomId, playerPropertyId)
    : database.prepare('SELECT * FROM gallery_rooms WHERE floor_id = ? AND save_id = ? ORDER BY position').all(floor.id, saveId)) as Row[];
  if (roomId && rooms.length === 0) throw new Error('ROOM_NOT_FOUND');
  const preference = ['events', 'vip', 'reception', 'exhibition', 'media', 'office', 'meeting', 'storage', 'archive', 'restoration'];
  rooms.sort((a, b) => preference.indexOf(String(a.type)) - preference.indexOf(String(b.type)) || Number(a.position) - Number(b.position));
  for (const room of rooms) {
    const nextCapacity = Math.max(0, Number(room.exhibition_capacity) - capacityCost(database, String(room.id), installationId) - definition.capacityCost);
    const usedSlots = roomUsedSlots(database, String(room.id));
    if (usedSlots > nextCapacity) continue;
    const spot = findSpotInRoom(database, room, definition, installationId);
    if (spot) return { floor, room, ...spot };
  }
  throw new Error(roomId ? 'ROOM_FULL' : 'NO_SPACE');
}

export function repairInstallationPlacements(database: DatabaseSync, saveId: string): void {
  const orphaned = database.prepare(`
    SELECT i.* FROM gallery_installations i
    WHERE i.save_id = ? AND (
      i.floor_id IS NULL OR i.room_id IS NULL
      OR NOT EXISTS (SELECT 1 FROM gallery_floors f WHERE f.id = i.floor_id AND f.player_property_id = i.player_property_id)
      OR NOT EXISTS (SELECT 1 FROM gallery_rooms r WHERE r.id = i.room_id AND r.player_property_id = i.player_property_id)
    )
  `).all(saveId) as Row[];
  for (const installation of orphaned) {
    const definition = INSTALLATION_CATALOG.find((item) => item.key === installation.catalog_key);
    if (!definition) continue;
    const floors = database.prepare('SELECT level FROM gallery_floors WHERE save_id = ? AND player_property_id = ? ORDER BY level').all(saveId, String(installation.player_property_id)) as Row[];
    for (const floor of floors) {
      try {
        const spot = assignInstallationToFloor(database, saveId, String(installation.player_property_id), String(installation.id), definition, Number(floor.level));
        saveInstallationSpot(database, String(installation.id), definition, spot);
        break;
      } catch (error) {
        if (error instanceof Error && (error.message === 'NO_SPACE' || error.message === 'ROOM_FULL')) continue;
        throw error;
      }
    }
  }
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
