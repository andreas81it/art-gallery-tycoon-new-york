import type { DatabaseSync } from 'node:sqlite';
import type { GalleryFloor, GalleryPlan, GalleryRoom, GalleryRoomType, PlayerProperty } from '../shared/types.js';
import { createRandom, pick } from '../shared/rng.js';
import type { Row } from './db.js';
import { mapArtwork, mapProperty } from './mappers.js';
import { getInstallations, scheduleFromRow } from './operations.js';
import { effectiveRoomCapacity, ensureArtworkPlacements, repairInstallationPlacements, roomFreeSlots } from './spatial.js';

const ROOM_TYPES: GalleryRoomType[] = ['exhibition', 'exhibition', 'vip', 'office', 'storage', 'restoration', 'archive', 'events', 'media', 'meeting'];
const ROOM_NAMES: Record<GalleryRoomType, string> = {
  reception: 'Reception',
  exhibition: 'Sala espositiva',
  vip: 'Sala VIP',
  office: 'Ufficio curatoriale',
  storage: 'Deposito',
  restoration: 'Laboratorio di restauro',
  archive: 'Archivio',
  events: 'Spazio eventi',
  media: 'Area multimediale',
  meeting: 'Sala riunioni',
};
const WALL_COLORS = ['#eee9dd', '#e5e0d5', '#dfe5df', '#e8e0d4', '#e2e2eb'];
const FLOOR_COLORS = ['#b9b09f', '#a89f8f', '#c2b8a6', '#9fa89f', '#b5aa9b'];

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function playerPropertyFromRow(row: Row): PlayerProperty {
  return {
    id: String(row.player_property_id),
    propertyId: String(row.property_id),
    tenure: row.tenure as PlayerProperty['tenure'],
    acquiredWeek: Number(row.acquired_week),
    paidAmount: Number(row.paid_amount),
    monthlyObligation: Number(row.monthly_obligation),
    ...scheduleFromRow(row),
    musicGenre: String(row.music_genre ?? 'classical') as PlayerProperty['musicGenre'],
    musicEnabled: Boolean(row.music_enabled ?? 0),
    property: mapProperty(row),
  };
}

function getPlayerProperty(database: DatabaseSync, saveId: string, playerPropertyId: string): { playerProperty: PlayerProperty; seed: string } | null {
  const row = database.prepare(`
    SELECT pp.id AS player_property_id, pp.property_id, pp.tenure, pp.acquired_week,
      pp.paid_amount, pp.monthly_obligation, pp.open_days, pp.open_time, pp.close_time, pp.ticket_price,
      pp.music_genre, pp.music_enabled, p.*, s.seed
    FROM player_properties pp
    JOIN properties p ON p.id = pp.property_id
    JOIN saves s ON s.id = pp.save_id
    WHERE pp.id = ? AND pp.save_id = ?
  `).get(playerPropertyId, saveId) as Row | undefined;
  return row ? { playerProperty: playerPropertyFromRow(row), seed: String(row.seed) } : null;
}

function distribute(total: number, weights: number[]): number[] {
  const sum = weights.reduce((accumulator, value) => accumulator + value, 0);
  return weights.map((weight) => round1(total * weight / sum));
}

export function roomExhibitionCapacity(type: GalleryRoomType, width: number, depth: number): number {
  const area = width * depth;
  if (type === 'exhibition') return clamp(Math.floor(area / 6), 5, 18);
  if (type === 'vip') return clamp(Math.floor(area / 9), 2, 8);
  if (type === 'reception') return clamp(Math.floor(area / 8), 3, 8);
  if (type === 'events') return clamp(Math.floor(area / 10), 2, 8);
  if (type === 'media') return clamp(Math.floor(area / 12), 1, 5);
  return 0;
}

export function createPropertyPlan(database: DatabaseSync, saveId: string, playerPropertyId: string): boolean {
  const existing = database.prepare('SELECT 1 AS present FROM gallery_floors WHERE player_property_id = ? AND save_id = ? LIMIT 1').get(playerPropertyId, saveId);
  if (existing) return true;
  const record = getPlayerProperty(database, saveId, playerPropertyId);
  if (!record) return false;
  const { playerProperty, seed } = record;
  const { property } = playerProperty;
  const random = createRandom(`${seed}:gallery-plan-v1:${playerPropertyId}`);
  const floorCount = Math.max(1, property.floors);
  const roomCount = Math.max(property.rooms, floorCount);
  if (property.rooms < roomCount) {
    database.prepare('UPDATE properties SET rooms = ? WHERE id = ? AND save_id = ?').run(roomCount, property.id, saveId);
  }

  const floorInsert = database.prepare(`
    INSERT INTO gallery_floors (id, save_id, player_property_id, level, name, height, width, depth)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const roomInsert = database.prepare(`
    INSERT INTO gallery_rooms (
      id, save_id, floor_id, player_property_id, name, type, x, z, width, depth,
      height, wall_color, floor_color, exhibition_capacity, position
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const counts = Array.from({ length: floorCount }, () => 1);
  for (let index = floorCount; index < roomCount; index += 1) counts[index % floorCount] += 1;
  let globalRoomIndex = 0;

  for (let level = 0; level < floorCount; level += 1) {
    const floorId = `${playerPropertyId}-floor-${level}`;
    const floorArea = property.area / floorCount;
    const width = round1(clamp(Math.sqrt(floorArea * 1.45) * (0.92 + random() * 0.16), 7, 18));
    const depth = round1(clamp(floorArea / width, 4.5, 22));
    const height = property.ceilingHeight;
    floorInsert.run(floorId, saveId, playerPropertyId, level, level === 0 ? 'Piano terra' : `Piano ${level}`, height, width, depth);

    const count = counts[level];
    const columns = count === 1 ? 1 : count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / columns);
    const gap = 0.55;
    const columnWeights = Array.from({ length: columns }, () => 0.82 + random() * 0.36);
    const rowWeights = Array.from({ length: rows }, () => 0.86 + random() * 0.28);
    const widths = distribute(width - gap * (columns - 1), columnWeights);
    const depths = distribute(depth - gap * (rows - 1), rowWeights);
    const xStarts = widths.map((_, index) => -width / 2 + widths.slice(0, index).reduce((sum, value) => sum + value, 0) + gap * index);
    const zStarts = depths.map((_, index) => -depth / 2 + depths.slice(0, index).reduce((sum, value) => sum + value, 0) + gap * index);
    const usedNames = new Map<string, number>();

    for (let roomIndex = 0; roomIndex < count; roomIndex += 1) {
      const column = roomIndex % columns;
      const row = Math.floor(roomIndex / columns);
      const roomWidth = widths[column];
      const roomDepth = depths[row];
      let type: GalleryRoomType;
      if (globalRoomIndex === 0) type = 'reception';
      else if (globalRoomIndex === 1 || (roomIndex === 0 && level > 0)) type = 'exhibition';
      else type = pick(random, ROOM_TYPES);
      const baseName = type === 'exhibition' ? `Sala ${String.fromCharCode(65 + (globalRoomIndex % 26))}` : ROOM_NAMES[type];
      const nameCount = (usedNames.get(baseName) ?? 0) + 1;
      usedNames.set(baseName, nameCount);
      const name = nameCount === 1 ? baseName : `${baseName} ${nameCount}`;
      const capacity = roomExhibitionCapacity(type, roomWidth, roomDepth);
      const roomId = `${floorId}-room-${roomIndex}`;
      roomInsert.run(
        roomId,
        saveId,
        floorId,
        playerPropertyId,
        name,
        type,
        round1(xStarts[column] + roomWidth / 2),
        round1(zStarts[row] + roomDepth / 2),
        roomWidth,
        roomDepth,
        height,
        pick(random, WALL_COLORS),
        pick(random, FLOOR_COLORS),
        capacity,
        globalRoomIndex,
      );
      globalRoomIndex += 1;
    }
  }
  return true;
}

function ensurePropertyPlan(database: DatabaseSync, saveId: string, playerPropertyId: string): void {
  const existing = database.prepare('SELECT 1 AS present FROM gallery_floors WHERE player_property_id = ? AND save_id = ? LIMIT 1').get(playerPropertyId, saveId);
  if (existing) return;
  database.exec('BEGIN IMMEDIATE');
  try {
    createPropertyPlan(database, saveId, playerPropertyId);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

export function getGalleryPlan(database: DatabaseSync, saveId: string, playerPropertyId: string): GalleryPlan | null {
  const record = getPlayerProperty(database, saveId, playerPropertyId);
  if (!record) return null;
  ensurePropertyPlan(database, saveId, playerPropertyId);
  const save = database.prepare('SELECT week FROM saves WHERE id = ?').get(saveId) as Row;
  repairInstallationPlacements(database, saveId);
  ensureArtworkPlacements(database, saveId, playerPropertyId, Number(save.week));
  const floorRows = database.prepare(`
    SELECT * FROM gallery_floors WHERE save_id = ? AND player_property_id = ? ORDER BY level
  `).all(saveId, playerPropertyId) as Row[];
  const roomStatement = database.prepare('SELECT * FROM gallery_rooms WHERE floor_id = ? AND save_id = ? ORDER BY position');
  const floors: GalleryFloor[] = floorRows.map((floor) => {
    const rooms: GalleryRoom[] = (roomStatement.all(floor.id, saveId) as Row[]).map((room) => ({
      id: String(room.id),
      floorId: String(room.floor_id),
      name: String(room.name),
      type: room.type as GalleryRoomType,
      x: Number(room.x),
      z: Number(room.z),
      width: Number(room.width),
      depth: Number(room.depth),
      height: Number(room.height),
      wallColor: String(room.wall_color),
      floorColor: String(room.floor_color),
      exhibitionCapacity: effectiveRoomCapacity(database, room),
      freeSlots: roomFreeSlots(database, room),
      position: Number(room.position),
    }));
    return {
      id: String(floor.id),
      playerPropertyId: String(floor.player_property_id),
      level: Number(floor.level),
      name: String(floor.name),
      height: Number(floor.height),
      width: Number(floor.width),
      depth: Number(floor.depth),
      rooms,
    };
  });
  const refreshed = getPlayerProperty(database, saveId, playerPropertyId);
  const placementRows = database.prepare(`
    SELECT ap.floor_id, ap.room_id, ap.slot, a.*, ar.name AS artist_name, ar.is_fictional AS artist_fictional
    FROM artwork_placements ap
    JOIN artworks a ON a.id = ap.artwork_id
    JOIN artists ar ON ar.id = a.artist_id
    WHERE ap.save_id = ? AND ap.player_property_id = ? ORDER BY ap.floor_id, ap.room_id, ap.slot
  `).all(saveId, playerPropertyId) as Row[];
  const placements = placementRows.flatMap((row) => {
    const floor = floors.find((item) => item.id === String(row.floor_id));
    const room = floor?.rooms.find((item) => item.id === String(row.room_id));
    return floor && room ? [{ floor, room, slot: Number(row.slot), artwork: mapArtwork(row) }] : [];
  });
  const installations = getInstallations(database, saveId).installed
    .filter((installation) => installation.playerPropertyId === playerPropertyId);
  const propertyRows = database.prepare('SELECT id FROM player_properties WHERE save_id = ? ORDER BY rowid').all(saveId) as Row[];
  const propertyIndex = Math.max(0, propertyRows.findIndex((row) => String(row.id) === playerPropertyId));
  const propertyCount = Math.max(1, propertyRows.length);
  const staff = (database.prepare("SELECT id, name, role FROM employees WHERE save_id = ? AND status = 'active' ORDER BY role, name").all(saveId) as Row[])
    .filter((_, index) => index % propertyCount === propertyIndex)
    .map((employee) => ({ id: String(employee.id), name: String(employee.name), role: String(employee.role) }));
  return { playerProperty: refreshed?.playerProperty ?? record.playerProperty, floors, placements, installations, staff };
}
