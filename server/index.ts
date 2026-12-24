import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import type { AppointmentKind, AppointmentSlot, AppointmentStatus, EventConfiguration, EventQuote, Exhibition, ExhibitionInput, MusicGenre, NewGameInput, Paginated, StudioProfile, StudioVisitResult } from '../shared/types.js';
import { MUSIC_GENRES } from '../shared/types.js';
import { createRandom, roundMoney } from '../shared/rng.js';
import { createDatabase, localId, type Row } from './db.js';
import { createGame } from './seed.js';
import {
  getArtwork,
  getDashboard,
  mapArtwork,
  mapArtist,
  mapAuction,
  mapNews,
  mapProperty,
  mapSave,
  mapTransaction,
} from './mappers.js';
import { advanceSimulation, insertNews, insertTransaction } from './simulation.js';
import { artworkImageSvg } from './artwork-image.js';
import { createPropertyPlan, getGalleryPlan } from './gallery-plan.js';
import { getInstallations, getStaff, INSTALLATION_CATALOG } from './operations.js';
import { attemptRecovery, getConservation, getRestorationQuote } from './conservation.js';
import { assignArtworkToFloor, assignInstallationToFloor, removeArtworkPlacement, saveInstallationSpot } from './spatial.js';
import { eventQuoteForProperty, listEvents, mapEvent } from './events.js';
import { getEventExperience } from './event-experience.js';
import { contractFeePerYear, getActiveContract, mapContract } from './artists.js';
import {
  APPOINTMENT_KIND_LABELS, APPOINTMENT_SLOTS, createAppointment, ensureInitialRelationships, ensureLifeSchema,
  getConversation, getGalleryLife, listAppointments, listRelationships, replyConversation,
  rescheduleAppointment, updateAppointmentStatus, updateAppointmentDestination, visitArtistStudio, recordArtistAcquisition,
} from './life.js';
import {
  createExhibition, deleteExhibition, ensureExhibitionSchema, exhibitionArtworkRows, listExhibitionRows,
  mapExhibition, openExhibition, updateExhibition,
} from './exhibitions.js';
import { buyStudioArtwork, ensureStudioSchema, getStudioPortfolioRows, getStudioVisitStats } from './studios.js';
import { ensureActiveAuctions } from './auctions.js';
import { ensureProductionSchema } from './production.js';
import { GarageError, getGarage, purchaseVehicle, saveVehiclePosition, setActiveVehicle } from './garage.js';
import { createTransportTrip, ensureTransportSchema, getActiveTransport, getLastArrival, parseTransportDestination, TransportError, updateTransportTrip } from './transport.js';
import { advanceCityTime } from './city-time.js';

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type SqlValue = string | number | null;

function requireSave(database: DatabaseSync, saveId: string): Row {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row | undefined;
  if (!save) throw new ApiError(404, 'Salvataggio non trovato');
  return save;
}

function transaction<T>(database: DatabaseSync, action: () => T): T {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    database.exec('COMMIT');
    return result;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function pageParameters(query: Record<string, unknown>): { page: number; pageSize: number; offset: number } {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(48, Math.max(1, Number(query.pageSize) || 24));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function paginated<T>(items: T[], total: number, page: number, pageSize: number): Paginated<T> {
  return { items, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

function validateNewGame(body: Partial<NewGameInput>): NewGameInput {
  const galleryName = String(body.galleryName ?? '').trim();
  const ownerName = String(body.ownerName ?? '').trim();
  const monogram = String(body.monogram ?? '').trim().toUpperCase();
  const accent = String(body.accent ?? '#b79a67');
  const philosophy = String(body.philosophy ?? '').trim();
  const specialization = String(body.specialization ?? '').trim();
  const startingCapital = Number(body.startingCapital);
  const startingReputation = Number(body.startingReputation);
  const startDate = String(body.startDate ?? '');
  const seed = String(body.seed ?? '').trim() || randomUUID();

  if (galleryName.length < 2 || galleryName.length > 60) throw new ApiError(400, 'Il nome della galleria deve contenere da 2 a 60 caratteri');
  if (ownerName.length < 2 || ownerName.length > 60) throw new ApiError(400, 'Inserisci il nome del proprietario');
  if (monogram.length < 1 || monogram.length > 4) throw new ApiError(400, 'Il monogramma deve contenere da 1 a 4 caratteri');
  if (!/^#[0-9a-fA-F]{6}$/.test(accent)) throw new ApiError(400, 'Colore di identità non valido');
  if (!philosophy || !specialization) throw new ApiError(400, 'Seleziona filosofia e specializzazione');
  if (!Number.isFinite(startingCapital) || startingCapital < 10000 || startingCapital > 100000000) {
    throw new ApiError(400, 'Il capitale iniziale deve essere tra 10.000 e 100.000.000 USD');
  }
  if (!Number.isFinite(startingReputation) || startingReputation < 0 || startingReputation > 100) {
    throw new ApiError(400, 'La reputazione iniziale deve essere tra 0 e 100');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || Number.isNaN(Date.parse(`${startDate}T12:00:00Z`))) {
    throw new ApiError(400, 'Data di inizio non valida');
  }
  return {
    galleryName,
    ownerName,
    monogram,
    accent,
    philosophy,
    specialization,
    startingCapital,
    startingReputation,
    startDate,
    seed: seed.slice(0, 120),
  };
}

function throwEventError(error: unknown): never {
  const message = error instanceof Error ? error.message : 'Configurazione evento non valida';
  if (message === 'PROPERTY_NOT_FOUND') throw new ApiError(404, 'Sede non trovata');
  if (message === 'FLOOR_NOT_FOUND') throw new ApiError(404, 'Piano dell’evento non trovato');
  throw new ApiError(400, message);
}

function minimumBid(auction: Row): number {
  return Number(auction.current_bid) === 0
    ? Number(auction.starting_bid)
    : Number(auction.current_bid) + Number(auction.minimum_increment);
}

function validDay(value: unknown): number {
  const day = Number(value);
  if (!Number.isInteger(day) || day < 0 || day > 6) throw new ApiError(400, 'Giorno non valido');
  return day;
}

function validSlot(value: unknown): AppointmentSlot {
  const slot = String(value ?? '') as AppointmentSlot;
  if (!APPOINTMENT_SLOTS.includes(slot)) throw new ApiError(400, 'Fascia oraria non valida');
  return slot;
}

function validKind(value: unknown): AppointmentKind {
  const kind = String(value ?? '') as AppointmentKind;
  if (!(kind in APPOINTMENT_KIND_LABELS)) throw new ApiError(400, 'Tipologia di appuntamento non valida');
  return kind;
}

function validWeek(value: unknown, currentWeek: number): number {
  const week = Number(value ?? currentWeek);
  if (!Number.isInteger(week) || week < currentWeek || week > currentWeek + 8) {
    throw new ApiError(400, 'Scegli una settimana tra quella corrente e le successive 8');
  }
  return week;
}

function exhibitionPayload(database: DatabaseSync, saveId: string, exhibitionId?: string): Exhibition[] {
  return listExhibitionRows(database, saveId)
    .filter((row) => !exhibitionId || String(row.id) === exhibitionId)
    .map((row) => mapExhibition(row, exhibitionArtworkRows(database, saveId, String(row.id)).map(mapArtwork)));
}

function studioPayload(database: DatabaseSync, saveId: string, artistId: string): StudioProfile {
  return {
    ...getStudioVisitStats(database, saveId, artistId),
    portfolio: getStudioPortfolioRows(database, saveId, artistId).map(mapArtwork),
  };
}

function throwCuratorialError(error: unknown): never {
  const code = error instanceof Error ? error.message : '';
  const errors: Record<string, { status: number; message: string }> = {
    INVALID_TITLE: { status: 400, message: 'Il titolo deve contenere da 3 a 120 caratteri' },
    INVALID_THEME: { status: 400, message: 'Il tema deve contenere da 3 a 160 caratteri' },
    INVALID_CURATORIAL_TEXT: { status: 400, message: 'Il testo curatoriale deve contenere da 20 a 5.000 caratteri' },
    INVALID_DURATION: { status: 400, message: 'La durata deve essere tra 1 e 12 settimane' },
    INVALID_PROMOTION: { status: 400, message: 'Piano di promozione non valido' },
    INVALID_LIGHTING: { status: 400, message: 'Illuminazione non valida' },
    INVALID_ARTWORK_COUNT: { status: 400, message: 'Seleziona da 1 a 12 opere' },
    ARTWORK_NOT_EXHIBITABLE: { status: 409, message: 'Una delle opere non è più disponibile per l’esposizione' },
    ARTWORK_ALREADY_EXHIBITED: { status: 409, message: 'Un’opera è già allestita in un’altra mostra aperta' },
    PROPERTY_NOT_FOUND: { status: 404, message: 'Sede non trovata' },
    FLOOR_NOT_FOUND: { status: 404, message: 'Piano non trovato' },
    EXHIBITION_NOT_FOUND: { status: 404, message: 'Mostra non trovata' },
    EXHIBITION_NOT_EDITABLE: { status: 409, message: 'Solo le bozze possono essere modificate o eliminate' },
    NO_CAPACITY: { status: 409, message: 'Il piano non ha capienza sufficiente: riduci le opere o scegli un altro piano' },
    ROOM_FULL: { status: 409, message: 'Lo spazio scelto non ha capienza sufficiente' },
    INSUFFICIENT_CASH: { status: 400, message: 'Liquidità insufficiente per completare l’operazione' },
    ARTIST_NOT_FOUND: { status: 404, message: 'Artista non trovato' },
    ARTWORK_NOT_FOUND: { status: 404, message: 'Opera non trovata' },
    PORTFOLIO_ARTWORK_NOT_AVAILABLE: { status: 409, message: 'Questa opera non è più disponibile nel portfolio' },
  };
  const mapped = errors[code];
  if (mapped) throw new ApiError(mapped.status, mapped.message);
  throw error;
}

export function createApp(database: DatabaseSync) {
  const app = express();
  ensureLifeSchema(database);
  ensureTransportSchema(database);
  ensureStudioSchema(database);
  ensureExhibitionSchema(database);
  ensureProductionSchema(database);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok', database: 'sqlite' });
  });

  app.get('/api/saves', (_request, response) => {
    const rows = database.prepare('SELECT * FROM saves ORDER BY updated_at DESC').all() as Row[];
    response.json(rows.map(mapSave));
  });

  app.post('/api/saves', (request, response) => {
    const input = validateNewGame(request.body as Partial<NewGameInput>);
    const save = createGame(database, input);
    response.status(201).json(save);
  });

  app.get('/api/saves/:saveId', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(getDashboard(database, request.params.saveId));
  });

  app.delete('/api/saves/:saveId', (request, response) => {
    requireSave(database, request.params.saveId);
    database.prepare('DELETE FROM saves WHERE id = ?').run(request.params.saveId);
    response.status(204).end();
  });

  app.patch('/api/saves/:saveId/city-time', (request, response) => {
    const saveId = request.params.saveId;
    requireSave(database, saveId);
    const deltaMinutes = Number(request.body?.deltaMinutes);
    if (!Number.isInteger(deltaMinutes) || deltaMinutes <= 0 || deltaMinutes > 240) {
      throw new ApiError(400, 'L’avanzo dell’orologio deve essere un intero tra 1 e 240 minuti');
    }
    const now = new Date().toISOString();
    advanceCityTime(database, saveId, deltaMinutes, now);
    response.json(getDashboard(database, saveId));
  });

  app.patch('/api/saves/:saveId/settings', (request, response) => {
    const save = requireSave(database, request.params.saveId);
    const current = JSON.parse(String(save.settings)) as Record<string, unknown>;
    const quality = String(request.body?.quality ?? current.quality ?? 'high');
    if (!['high', 'medium', 'low'].includes(quality)) throw new ApiError(400, 'Qualità grafica non valida');
    if (request.body?.soundtrackEnabled !== undefined && typeof request.body.soundtrackEnabled !== 'boolean') {
      throw new ApiError(400, 'Stato della colonna sonora non valido');
    }
    const soundtrackEnabled = request.body?.soundtrackEnabled === undefined
      ? Boolean(current.soundtrackEnabled ?? false)
      : request.body.soundtrackEnabled as boolean;
    const soundtrackVolume = Number(request.body?.soundtrackVolume ?? current.soundtrackVolume ?? 0.35);
    if (!Number.isFinite(soundtrackVolume) || soundtrackVolume < 0 || soundtrackVolume > 1) {
      throw new ApiError(400, 'Il volume deve essere compreso tra 0 e 1');
    }
    const settings = { ...current, quality, soundtrackEnabled, soundtrackVolume: Math.round(soundtrackVolume * 100) / 100 };
    database.prepare('UPDATE saves SET settings = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(settings), new Date().toISOString(), request.params.saveId,
    );
    response.json(getDashboard(database, request.params.saveId));
  });

  app.get('/api/saves/:saveId/properties', (request, response) => {
    requireSave(database, request.params.saveId);
    const conditions = ['save_id = ?'];
    const parameters: SqlValue[] = [request.params.saveId];
    if (request.query.neighborhood) {
      conditions.push('neighborhood = ?');
      parameters.push(String(request.query.neighborhood));
    }
    if (request.query.borough) {
      conditions.push('borough = ?');
      parameters.push(String(request.query.borough));
    }
    if (request.query.status) {
      conditions.push('status = ?');
      parameters.push(String(request.query.status));
    }
    const rows = database.prepare(`
      SELECT * FROM properties WHERE ${conditions.join(' AND ')} ORDER BY borough, neighborhood, price
    `).all(...parameters) as Row[];
    response.json(rows.map(mapProperty));
  });

  app.post('/api/saves/:saveId/properties/:propertyId/acquire', (request, response) => {
    const saveId = request.params.saveId;
    const propertyId = request.params.propertyId;
    const mode = String(request.body?.mode ?? '');
    if (!['purchase', 'rent'].includes(mode)) throw new ApiError(400, 'Seleziona acquisto o affitto');

    transaction(database, () => {
      const save = requireSave(database, saveId);
      const property = database.prepare('SELECT * FROM properties WHERE id = ? AND save_id = ?').get(propertyId, saveId) as Row | undefined;
      if (!property) throw new ApiError(404, 'Immobile non trovato');
      if (property.status !== 'available') throw new ApiError(409, 'Questo immobile non è più disponibile');
      const paidAmount = mode === 'purchase'
        ? Number(property.price)
        : Number(property.deposit) + Number(property.monthly_rent);
      if (Number(save.cash) < paidAmount) throw new ApiError(400, `Liquidità insufficiente: servono ${paidAmount.toLocaleString('en-US')} USD`);

      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(paidAmount, new Date().toISOString(), saveId);
      database.prepare('UPDATE properties SET status = ? WHERE id = ?').run(mode === 'purchase' ? 'owned' : 'rented', propertyId);
      const playerPropertyId = randomUUID();
      database.prepare(`
        INSERT INTO player_properties (id, save_id, property_id, tenure, acquired_week, paid_amount, monthly_obligation)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        playerPropertyId, saveId, propertyId, mode, Number(save.week), paidAmount,
        mode === 'rent' ? Number(property.monthly_rent) : 0,
      );
      createPropertyPlan(database, saveId, playerPropertyId);
      insertTransaction(
        database, saveId, Number(save.week), String(save.game_date),
        mode === 'purchase' ? 'property_purchase' : 'property_rent', -paidAmount,
        String(property.address), `${mode === 'purchase' ? 'Acquisto' : 'Affitto con deposito e primo canone'}: ${property.name}`,
      );
      insertNews(
        database, saveId, Number(save.week), String(save.game_date), 'Immobili',
        `${property.name} è la tua nuova sede`,
        `${mode === 'purchase' ? 'Acquisto' : 'Contratto di affitto'} registrato in ${property.neighborhood}. I costi ricorrenti saranno addebitati ogni quattro settimane.`,
        'positive',
      );
    });
    response.json(getDashboard(database, saveId));
  });

  app.get('/api/saves/:saveId/properties/:playerPropertyId/plan', (request, response) => {
    requireSave(database, request.params.saveId);
    const plan = getGalleryPlan(database, request.params.saveId, request.params.playerPropertyId);
    if (!plan) throw new ApiError(404, 'Planimetria non trovata');
    response.json(plan);
  });

  app.put('/api/saves/:saveId/properties/:playerPropertyId/placements/:artworkId', (request, response) => {
    const saveId = request.params.saveId;
    const playerPropertyId = request.params.playerPropertyId;
    const artworkId = request.params.artworkId;
    const floorLevel = Number(request.body?.floorLevel);
    const roomId = request.body?.roomId === undefined || request.body?.roomId === null || request.body?.roomId === '' ? undefined : String(request.body.roomId);
    if (!Number.isInteger(floorLevel) || floorLevel < 0) throw new ApiError(400, 'Piano di destinazione non valido');
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const property = database.prepare('SELECT id FROM player_properties WHERE id = ? AND save_id = ?').get(playerPropertyId, saveId);
      if (!property) throw new ApiError(404, 'Sede non trovata');
      const artwork = database.prepare('SELECT * FROM artworks WHERE id = ? AND save_id = ?').get(artworkId, saveId) as Row | undefined;
      if (!artwork) throw new ApiError(404, 'Opera non trovata');
      const conditionStatus = String(artwork.condition_status ?? 'ok');
      if (artwork.owner !== 'player' || !['gallery', 'collection', 'market'].includes(String(artwork.availability)) || !['ok', 'damaged'].includes(conditionStatus)) {
        throw new ApiError(409, 'Solo le tue opere disponibili e integre possono essere collocate in galleria');
      }
      createPropertyPlan(database, saveId, playerPropertyId);
      try {
        assignArtworkToFloor(database, saveId, playerPropertyId, artworkId, floorLevel, Number(save.week), roomId);
        database.prepare("UPDATE artworks SET auto_place = 1, availability = 'gallery', asking_price = NULL, location = ? WHERE id = ? AND save_id = ?").run(String(save.gallery_name), artworkId, saveId);
      } catch (error) {
        if (error instanceof Error && error.message === 'FLOOR_NOT_FOUND') throw new ApiError(404, 'Piano non trovato');
        if (error instanceof Error && error.message === 'ROOM_NOT_FOUND') throw new ApiError(404, 'Sala non trovata nel piano scelto');
        if (error instanceof Error && error.message === 'ROOM_FULL') throw new ApiError(409, 'La sala scelta non ha slot liberi: seleziona un’altra sala o libera un opera');
        if (error instanceof Error && error.message === 'NO_CAPACITY') throw new ApiError(409, 'Il piano scelto non ha slot liberi: sposta un’opera o riduci gli ingombri');
        throw error;
      }
    });
    response.json(getGalleryPlan(database, saveId, playerPropertyId));
  });

  app.delete('/api/saves/:saveId/properties/:playerPropertyId/placements/:artworkId', (request, response) => {
    const saveId = request.params.saveId;
    const playerPropertyId = request.params.playerPropertyId;
    const artworkId = request.params.artworkId;
    transaction(database, () => {
      requireSave(database, saveId);
      const property = database.prepare('SELECT id FROM player_properties WHERE id = ? AND save_id = ?').get(playerPropertyId, saveId);
      if (!property) throw new ApiError(404, 'Sede non trovata');
      const artwork = database.prepare('SELECT * FROM artworks WHERE id = ? AND save_id = ?').get(artworkId, saveId) as Row | undefined;
      if (!artwork) throw new ApiError(404, 'Opera non trovata');
      if (artwork.owner !== 'player') throw new ApiError(409, 'Solo le tue opere possono essere rimosse dall’allestimento');
      removeArtworkPlacement(database, saveId, artworkId);
      database.prepare('UPDATE artworks SET auto_place = 0 WHERE id = ? AND save_id = ?').run(artworkId, saveId);
    });
    response.json(getGalleryPlan(database, saveId, playerPropertyId));
  });

  app.patch('/api/saves/:saveId/properties/:playerPropertyId/schedule', (request, response) => {
    const saveId = request.params.saveId;
    const playerPropertyId = request.params.playerPropertyId;
    const openDays: number[] = Array.isArray(request.body?.openDays)
      ? Array.from(new Set<number>(request.body.openDays.map((value: unknown) => Number(value))))
      : [];
    const openTime = String(request.body?.openTime ?? '');
    const closeTime = String(request.body?.closeTime ?? '');
    const ticketPrice = Number(request.body?.ticketPrice);
    const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    if (openDays.length === 0 || openDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
      throw new ApiError(400, 'Seleziona almeno un giorno di apertura valido');
    }
    if (!timePattern.test(openTime) || !timePattern.test(closeTime) || minutes(closeTime) <= minutes(openTime)) {
      throw new ApiError(400, 'Gli orari di apertura non sono validi');
    }
    if (!Number.isFinite(ticketPrice) || ticketPrice < 0 || ticketPrice > 1000) {
      throw new ApiError(400, 'Il biglietto deve essere tra 0 e 1.000 USD');
    }
    transaction(database, () => {
      requireSave(database, saveId);
      const result = database.prepare(`
        UPDATE player_properties SET open_days = ?, open_time = ?, close_time = ?, ticket_price = ?
        WHERE id = ? AND save_id = ?
      `).run(openDays.sort().join(','), openTime, closeTime, roundMoney(ticketPrice), playerPropertyId, saveId);
      if (result.changes === 0) throw new ApiError(404, 'Sede non trovata');
    });
    response.json(getGalleryPlan(database, saveId, playerPropertyId));
  });

  app.patch('/api/saves/:saveId/properties/:playerPropertyId/music', (request, response) => {
    const saveId = request.params.saveId;
    const playerPropertyId = request.params.playerPropertyId;
    const genre = String(request.body?.genre ?? '') as MusicGenre;
    const enabled = request.body?.enabled;
    if (!MUSIC_GENRES.includes(genre)) throw new ApiError(400, 'Genere musicale non valido');
    if (typeof enabled !== 'boolean') throw new ApiError(400, 'Stato della musica non valido');
    transaction(database, () => {
      requireSave(database, saveId);
      const property = database.prepare('SELECT id FROM player_properties WHERE id = ? AND save_id = ?').get(playerPropertyId, saveId);
      if (!property) throw new ApiError(404, 'Sede non trovata');
      if (enabled) {
        const system = database.prepare(`
          SELECT id FROM gallery_installations
          WHERE save_id = ? AND player_property_id = ? AND catalog_key = 'filodiffusione'
            AND active = 1 AND room_id IS NOT NULL
        `).get(saveId, playerPropertyId);
        if (!system) throw new ApiError(409, 'Installa e attiva la filodiffusione in questa sede per diffondere la musica');
      }
      database.prepare('UPDATE player_properties SET music_genre = ?, music_enabled = ? WHERE id = ? AND save_id = ?')
        .run(genre, Number(enabled), playerPropertyId, saveId);
    });
    response.json(getGalleryPlan(database, saveId, playerPropertyId));
  });

  app.get('/api/saves/:saveId/artworks', (request, response) => {
    requireSave(database, request.params.saveId);
    const { page, pageSize, offset } = pageParameters(request.query);
    const conditions = ['a.save_id = ?'];
    const parameters: SqlValue[] = [request.params.saveId];
    if (request.query.search) {
      conditions.push('(a.title LIKE ? OR ar.name LIKE ?)');
      const search = `%${String(request.query.search).slice(0, 100)}%`;
      parameters.push(search, search);
    }
    if (request.query.category) {
      conditions.push('a.category = ?');
      parameters.push(String(request.query.category));
    }
    if (request.query.artistId) {
      conditions.push('a.artist_id = ?');
      parameters.push(String(request.query.artistId));
    }
    if (request.query.owner === 'player') {
      conditions.push("a.owner = 'player'");
    } else if (request.query.owner === 'market') {
      conditions.push("a.availability = 'market' AND a.owner <> 'player' AND a.asking_price IS NOT NULL");
    } else if (request.query.availability) {
      conditions.push('a.availability = ?');
      parameters.push(String(request.query.availability));
    }
    const where = conditions.join(' AND ');
    const from = 'FROM artworks a JOIN artists ar ON ar.id = a.artist_id';
    const total = Number((database.prepare(`SELECT COUNT(*) AS count ${from} WHERE ${where}`).get(...parameters) as Row).count);
    const sort = {
      title: 'a.title ASC',
      value_asc: 'a.current_value ASC',
      value_desc: 'a.current_value DESC',
      newest: 'a.year DESC, a.title ASC',
    }[String(request.query.sort ?? 'title') as 'title'] ?? 'a.title ASC';
    const rows = database.prepare(`
      SELECT a.*, ar.name AS artist_name, ar.is_fictional AS artist_fictional,
        ar.emerging AS artist_emerging, ar.potential AS artist_potential ${from} WHERE ${where}
      ORDER BY ${sort} LIMIT ? OFFSET ?
    `).all(...parameters, pageSize, offset) as Row[];
    const artworkIds = rows.map((row) => String(row.id));
    const placementMap = new Map<string, { galleryName: string; floorName: string; roomName: string; floorLevel: number }>();
    if (artworkIds.length > 0) {
      const placeholders = artworkIds.map(() => '?').join(',');
      const placementRows = database.prepare(`
        SELECT ap.artwork_id, p.name AS gallery_name, f.name AS floor_name, f.level, r.name AS room_name
        FROM artwork_placements ap
        JOIN gallery_floors f ON f.id = ap.floor_id
        JOIN gallery_rooms r ON r.id = ap.room_id
        JOIN player_properties pp ON pp.id = ap.player_property_id
        JOIN properties p ON p.id = pp.property_id
        WHERE ap.save_id = ? AND ap.artwork_id IN (${placeholders})
      `).all(request.params.saveId, ...artworkIds) as Row[];
      for (const placement of placementRows) {
        placementMap.set(String(placement.artwork_id), {
          galleryName: String(placement.gallery_name),
          floorName: String(placement.floor_name),
          roomName: String(placement.room_name),
          floorLevel: Number(placement.level),
        });
      }
    }
    response.json(paginated(rows.map((row) => ({
      ...mapArtwork(row),
      placementInfo: placementMap.get(String(row.id)) ?? null,
    })), total, page, pageSize));
  });

  const sendArtworkImage = (request: Request, response: Response) => {
    const artwork = getArtwork(database, String(request.params.saveId), String(request.params.artworkId));
    if (!artwork) throw new ApiError(404, 'Opera non trovata');
    const forceSvg = request.query.format === 'svg';
    if (!forceSvg && artwork.imageMode === 'museum' && artwork.assetPath) {
      const roots = [resolve('public/museum'), resolve('dist/client/museum')];
      for (const root of roots) {
        const path = resolve(root, artwork.assetPath);
        if (path.startsWith(`${root}/`) && existsSync(path)) {
          response.set('Cache-Control', 'public, max-age=86400');
          response.set('Content-Type', 'image/jpeg');
          response.sendFile(path);
          return;
        }
      }
      response.set('X-Artwork-Image-Fallback', 'museum-asset-missing');
    }
    response.set('Cache-Control', 'no-cache');
    response.set('Content-Type', 'image/svg+xml; charset=utf-8');
    response.send(artworkImageSvg(artwork));
  };
  app.get('/api/saves/:saveId/artworks/:artworkId/image', sendArtworkImage);
  app.get('/api/saves/:saveId/artworks/:artworkId/image.svg', sendArtworkImage);

  app.get('/api/saves/:saveId/artworks/:artworkId', (request, response) => {
    const artwork = getArtwork(database, request.params.saveId, request.params.artworkId);
    if (!artwork) throw new ApiError(404, 'Opera non trovata');
    const artist = database.prepare('SELECT * FROM artists WHERE id = ? AND save_id = ?').get(artwork.artistId, request.params.saveId) as Row;
    const valuations = database.prepare(`
      SELECT week, game_date, value, reason FROM artwork_valuations
      WHERE artwork_id = ? AND save_id = ? ORDER BY week
    `).all(artwork.id, request.params.saveId) as Row[];
    response.json({
      artwork,
      artist: mapArtist(artist),
      valuations: valuations.map((row) => ({
        week: Number(row.week), gameDate: String(row.game_date), value: Number(row.value), reason: String(row.reason),
      })),
    });
  });

  app.post('/api/saves/:saveId/artworks/:artworkId/buy', (request, response) => {
    const saveId = request.params.saveId;
    const artworkId = request.params.artworkId;
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const artwork = database.prepare('SELECT * FROM artworks WHERE id = ? AND save_id = ?').get(artworkId, saveId) as Row | undefined;
      if (!artwork) throw new ApiError(404, 'Opera non trovata');
      if (artwork.availability !== 'market' || artwork.owner === 'player' || artwork.asking_price === null || artwork.condition_status !== 'ok') {
        throw new ApiError(409, 'Questa opera non è acquistabile dal market desk');
      }
      const contract = getActiveContract(database, saveId, String(artwork.artist_id), Number(save.week));
      const listPrice = Number(artwork.asking_price);
      const price = contract ? Math.round(listPrice * 0.8 * 100) / 100 : listPrice;
      if (Number(save.cash) < price) throw new ApiError(400, 'Liquidità insufficiente per completare l’acquisto');
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(price, new Date().toISOString(), saveId);
      database.prepare(`
        UPDATE artworks SET owner = 'player', availability = 'gallery', location = ?,
          purchase_price = ?, asking_price = NULL WHERE id = ? AND save_id = ?
      `).run(String(save.gallery_name), price, artworkId, saveId);
      database.prepare('UPDATE competitors SET cash = cash + ? WHERE save_id = ? AND name = ?').run(price, saveId, String(artwork.owner));
      insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'artwork_purchase', -price, String(artwork.owner), `Acquisto: ${artwork.title}`, artworkId);
      insertNews(database, saveId, Number(save.week), String(save.game_date), 'Acquisizioni', `${artwork.title} entra in galleria`, `Acquisto di ${price.toLocaleString('en-US')} USD da ${artwork.owner}${contract ? ' con sconto esclusiva del 20%' : ''}.`, 'positive');
    });
    response.json({ dashboard: getDashboard(database, saveId), artwork: getArtwork(database, saveId, artworkId) });
  });

  app.post('/api/saves/:saveId/artworks/:artworkId/list', (request, response) => {
    const saveId = request.params.saveId;
    const artworkId = request.params.artworkId;
    const askingPrice = Number(request.body?.askingPrice);
    if (!Number.isFinite(askingPrice) || askingPrice <= 0 || askingPrice > 1000000000) {
      throw new ApiError(400, 'Inserisci un prezzo richiesto valido');
    }
    transaction(database, () => {
      requireSave(database, saveId);
      const artwork = database.prepare('SELECT * FROM artworks WHERE id = ? AND save_id = ?').get(artworkId, saveId) as Row | undefined;
      if (!artwork) throw new ApiError(404, 'Opera non trovata');
      if (artwork.owner !== 'player' || !['gallery', 'collection'].includes(String(artwork.availability)) || artwork.condition_status !== 'ok') {
        throw new ApiError(409, 'Solo le tue opere integre e disponibili possono essere messe in vendita');
      }
      database.prepare("UPDATE artworks SET availability = 'market', asking_price = ?, location = 'Market desk' WHERE id = ? AND save_id = ?")
        .run(roundMoney(askingPrice), artworkId, saveId);
    });
    response.json(getArtwork(database, saveId, artworkId));
  });

  app.post('/api/saves/:saveId/artworks/:artworkId/unlist', (request, response) => {
    const saveId = request.params.saveId;
    const artworkId = request.params.artworkId;
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const result = database.prepare(`
        UPDATE artworks SET availability = 'gallery', asking_price = NULL, location = ?
        WHERE id = ? AND save_id = ? AND owner = 'player' AND availability = 'market'
      `).run(String(save.gallery_name), artworkId, saveId);
      if (result.changes === 0) throw new ApiError(409, 'L’opera non è una tua inserzione attiva');
    });
    response.json(getArtwork(database, saveId, artworkId));
  });

  app.post('/api/saves/:saveId/artworks/unlist-all', (request, response) => {
    const saveId = request.params.saveId;
    transaction(database, () => {
      const save = requireSave(database, saveId);
      database.prepare("UPDATE artworks SET availability = 'gallery', asking_price = NULL, location = ? WHERE save_id = ? AND owner = 'player' AND availability = 'market'")
        .run(String(save.gallery_name), saveId);
    });
    response.json({ dashboard: getDashboard(database, saveId) });
  });

  app.get('/api/saves/:saveId/artists', (request, response) => {
    const save = requireSave(database, request.params.saveId);
    const referenceYear = Number(String(save.game_date).slice(0, 4)) || undefined;
    const { page, pageSize, offset } = pageParameters(request.query);
    const conditions = ['ar.save_id = ?'];
    const parameters: SqlValue[] = [request.params.saveId];
    if (request.query.search) {
      conditions.push('ar.name LIKE ?');
      parameters.push(`%${String(request.query.search).slice(0, 100)}%`);
    }
    if (request.query.category) {
      conditions.push('ar.category = ?');
      parameters.push(String(request.query.category));
    }
    if (request.query.emerging === '1') {
      conditions.push('ar.emerging = 1');
    }
    const where = conditions.join(' AND ');
    const total = Number((database.prepare(`SELECT COUNT(*) AS count FROM artists ar WHERE ${where}`).get(...parameters) as Row).count);
    const rows = database.prepare(`
      SELECT ar.*, COUNT(a.id) AS artwork_count,
        (SELECT ap.last_week FROM artist_production ap WHERE ap.save_id = ar.save_id AND ap.artist_id = ar.id) AS last_production_week
      FROM artists ar
      LEFT JOIN artworks a ON a.artist_id = ar.id
      WHERE ${where} GROUP BY ar.id ORDER BY ar.emerging DESC, ar.reputation DESC, ar.name LIMIT ? OFFSET ?
    `).all(...parameters, pageSize, offset) as Row[];
    const week = Number(save.week);
    response.json(paginated(rows.map((row) => ({
      ...mapArtist(row, referenceYear),
      activeContract: mapContract(getActiveContract(database, String(save.id), String(row.id), week), week),
    })), total, page, pageSize));
  });

  app.get('/api/saves/:saveId/artists/:artistId', (request, response) => {
    const save = requireSave(database, request.params.saveId);
    const saveId = String(save.id);
    const artistId = String(request.params.artistId);
    const row = database.prepare(`
      SELECT ar.*, (SELECT COUNT(*) FROM artworks a WHERE a.artist_id = ar.id) AS artwork_count,
        (SELECT ap.last_week FROM artist_production ap WHERE ap.save_id = ar.save_id AND ap.artist_id = ar.id) AS last_production_week
      FROM artists ar WHERE ar.id = ? AND ar.save_id = ?
    `).get(artistId, saveId) as Row | undefined;
    if (!row) throw new ApiError(404, 'Artista non trovato');
    const referenceYear = Number(String(save.game_date).slice(0, 4)) || undefined;
    const week = Number(save.week);
    const artworks = database.prepare(`
      SELECT a.*, ar.name AS artist_name, ar.emerging AS artist_emerging, ar.potential AS artist_potential
      FROM artworks a JOIN artists ar ON ar.id = a.artist_id
      WHERE a.artist_id = ? AND a.save_id = ? ORDER BY a.year DESC, a.title LIMIT 60
    `).all(artistId, saveId) as Row[];
    const contract = getActiveContract(database, saveId, artistId, week);
    response.json({
      artist: { ...mapArtist(row, referenceYear), activeContract: mapContract(contract, week) },
      artworks: artworks.map(mapArtwork),
      studio: studioPayload(database, saveId, artistId),
      contractOffer: row.emerging && !contract ? {
        feePerYear: contractFeePerYear(row),
        feeByYears: [1, 2, 3, 4, 5].map((years) => ({ years, fee: Math.round(contractFeePerYear(row) * years * 100) / 100 })),
      } : null,
    });
  });

  app.post('/api/saves/:saveId/artists/:artistId/contract', (request, response) => {
    const saveId = String(request.params.saveId);
    const artistId = String(request.params.artistId);
    const years = Number(request.body?.years);
    if (!Number.isInteger(years) || years < 1 || years > 5) {
      throw new ApiError(400, 'La durata del contratto deve essere tra 1 e 5 anni');
    }
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const artist = database.prepare('SELECT * FROM artists WHERE id = ? AND save_id = ?').get(artistId, saveId) as Row | undefined;
      if (!artist) throw new ApiError(404, 'Artista non trovato');
      if (!artist.emerging) throw new ApiError(409, 'I contratti in esclusiva sono riservati agli artisti emergenti');
      const week = Number(save.week);
      if (getActiveContract(database, saveId, artistId, week)) {
        throw new ApiError(409, 'Esiste già un contratto in esclusiva attivo per questo artista');
      }
      const fee = Math.round(contractFeePerYear(artist) * years * 100) / 100;
      if (Number(save.cash) < fee) throw new ApiError(400, 'Liquidità insufficiente per stipulare il contratto');
      const weeks = years * 48;
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(fee, new Date().toISOString(), saveId);
      database.prepare(`
        INSERT INTO artist_contracts (id, save_id, artist_id, start_week, end_week, years, fee, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
      `).run(`${saveId}-contract-${artistId}-${week}`, saveId, artistId, week, week + weeks, years, fee, new Date().toISOString());
      database.prepare('UPDATE artists SET reputation = MIN(100, reputation + 4), popularity = MIN(100, popularity + 5) WHERE id = ? AND save_id = ?').run(artistId, saveId);
      insertTransaction(database, saveId, week, String(save.game_date), 'artist_contract', -fee, String(artist.name), `Contratto in esclusiva ${years} ann${years === 1 ? 'o' : 'i'}: ${artist.name}`, null);
      insertNews(database, saveId, week, String(save.game_date), 'Artisti', `Exclusiva firmata con ${artist.name}`, `Contratto di ${years} ann${years === 1 ? 'o' : 'i'} per ${fee.toLocaleString('en-US')} USD. Le sue opere saranno riservate alla tua galleria e il suo valore potrà crescere.`, 'positive');
    });
    response.json({ dashboard: getDashboard(database, saveId) });
  });

  app.get('/api/saves/:saveId/auctions', (request, response) => {
    const saveId = request.params.saveId;
    const save = requireSave(database, saveId);
    const status = String(request.query.status ?? 'active');
    if (status === 'active') {
      transaction(database, () => ensureActiveAuctions(database, saveId, Number(save.week)));
    }
    const rows = database.prepare(`
      SELECT * FROM auctions WHERE save_id = ? AND status = ?
        AND (? <> 'active' OR ends_week > ?)
      ORDER BY ends_week, rowid LIMIT 100
    `).all(saveId, status, status, Number(save.week)) as Row[];
    response.json(rows.map((row) => ({
      ...mapAuction(row),
      artwork: getArtwork(database, saveId, String(row.artwork_id)),
    })));
  });

  app.post('/api/saves/:saveId/auctions/:auctionId/bid', (request, response) => {
    const saveId = request.params.saveId;
    const auctionId = request.params.auctionId;
    const amount = Number(request.body?.amount);
    let outbid = false;
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const auction = database.prepare('SELECT * FROM auctions WHERE id = ? AND save_id = ?').get(auctionId, saveId) as Row | undefined;
      if (!auction) throw new ApiError(404, 'Asta non trovata');
      if (auction.status !== 'active' || Number(auction.ends_week) <= Number(save.week)) {
        throw new ApiError(409, 'Questa asta non accetta più offerte');
      }
      const minimum = minimumBid(auction);
      if (!Number.isFinite(amount) || amount < minimum) throw new ApiError(400, `L’offerta minima è ${minimum.toLocaleString('en-US')} USD`);
      const reserved = database.prepare("SELECT COALESCE(SUM(current_bid), 0) AS total FROM auctions WHERE save_id = ? AND bidder = 'player' AND status = 'active' AND id <> ?")
        .get(saveId, auctionId) as Row;
      if (amount + Number(reserved.total) > Number(save.cash)) {
        throw new ApiError(400, 'Liquidità insufficiente considerando le altre aste in cui sei in testa');
      }
      database.prepare("UPDATE auctions SET current_bid = ?, bidder = 'player' WHERE id = ?").run(amount, auctionId);

      const random = createRandom(`${save.seed}:${save.week}:live-bid:${localId(saveId, auctionId)}:${amount}`);
      if (random() < 0.24) {
        const competitors = database.prepare('SELECT * FROM competitors WHERE save_id = ? AND cash >= ? ORDER BY reputation DESC, rowid').all(saveId, amount + Number(auction.minimum_increment)) as Row[];
        if (competitors.length > 0) {
          const competitor = competitors[Math.floor(random() * competitors.length)];
          const counterbid = amount + Number(auction.minimum_increment);
          database.prepare('UPDATE auctions SET current_bid = ?, bidder = ? WHERE id = ?').run(counterbid, competitor.name, auctionId);
          outbid = true;
        }
      }
    });
    const auction = database.prepare('SELECT * FROM auctions WHERE id = ?').get(auctionId) as Row;
    response.json({
      auction: { ...mapAuction(auction), artwork: getArtwork(database, saveId, String(auction.artwork_id)) },
      outbid,
    });
  });

  app.get('/api/saves/:saveId/staff', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(getStaff(database, request.params.saveId));
  });

  app.post('/api/saves/:saveId/staff/:employeeId/hire', (request, response) => {
    const saveId = request.params.saveId;
    const employeeId = request.params.employeeId;
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const employee = database.prepare('SELECT * FROM employees WHERE id = ? AND save_id = ?').get(employeeId, saveId) as Row | undefined;
      if (!employee) throw new ApiError(404, 'Candidato non trovato');
      if (employee.status !== 'candidate') throw new ApiError(409, 'Questo profilo non è più disponibile');
      const cost = Number(employee.hiring_cost);
      if (Number(save.cash) < cost) throw new ApiError(400, 'Liquidità insufficiente per il costo di assunzione');
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(cost, new Date().toISOString(), saveId);
      database.prepare("UPDATE employees SET status = 'active', hired_week = ? WHERE id = ? AND save_id = ?").run(Number(save.week), employeeId, saveId);
      insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'staff_hiring', -cost, String(employee.name), `Assunzione: ${employee.role}`);
      insertNews(database, saveId, Number(save.week), String(save.game_date), 'Personale', `${employee.name} entra nel team`, `Nuovo ${employee.role} con salario mensile di ${Number(employee.salary).toLocaleString('en-US')} USD.`, 'positive');
    });
    response.json({ staff: getStaff(database, saveId), dashboard: getDashboard(database, saveId) });
  });

  app.post('/api/saves/:saveId/staff/:employeeId/dismiss', (request, response) => {
    const saveId = request.params.saveId;
    const employeeId = request.params.employeeId;
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const employee = database.prepare('SELECT * FROM employees WHERE id = ? AND save_id = ?').get(employeeId, saveId) as Row | undefined;
      if (!employee) throw new ApiError(404, 'Dipendente non trovato');
      if (employee.status !== 'active') throw new ApiError(409, 'Il dipendente non è attivo');
      const severance = Number(employee.salary);
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(severance, new Date().toISOString(), saveId);
      database.prepare("UPDATE employees SET status = 'dismissed' WHERE id = ? AND save_id = ?").run(employeeId, saveId);
      insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'staff_severance', -severance, String(employee.name), `Licenziamento e mensilità di preavviso: ${employee.role}`);
    });
    response.json({ staff: getStaff(database, saveId), dashboard: getDashboard(database, saveId) });
  });

  app.get('/api/saves/:saveId/installations', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(getInstallations(database, request.params.saveId));
  });

  app.post('/api/saves/:saveId/installations', (request, response) => {
    const saveId = request.params.saveId;
    const playerPropertyId = String(request.body?.playerPropertyId ?? '');
    const catalogKey = String(request.body?.catalogKey ?? '');
    const floorLevel = Number(request.body?.floorLevel);
    if (!Number.isInteger(floorLevel) || floorLevel < 0) throw new ApiError(400, 'Seleziona il piano di installazione');
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const definition = INSTALLATION_CATALOG.find((item) => item.key === catalogKey);
      if (!definition) throw new ApiError(400, 'Installazione non valida');
      const property = database.prepare('SELECT * FROM player_properties WHERE id = ? AND save_id = ?').get(playerPropertyId, saveId) as Row | undefined;
      if (!property) throw new ApiError(404, 'Sede non trovata');
      const duplicate = database.prepare('SELECT id FROM gallery_installations WHERE save_id = ? AND player_property_id = ? AND catalog_key = ?').get(saveId, playerPropertyId, catalogKey);
      if (duplicate) throw new ApiError(409, 'Installazione già presente in questa sede');
      if (Number(save.cash) < definition.cost) throw new ApiError(400, 'Liquidità insufficiente per l’installazione');
      createPropertyPlan(database, saveId, playerPropertyId);
      const installationId = randomUUID();
      let spot: ReturnType<typeof assignInstallationToFloor>;
      try {
        spot = assignInstallationToFloor(database, saveId, playerPropertyId, installationId, definition, floorLevel);
      } catch (error) {
        if (error instanceof Error && error.message === 'FLOOR_NOT_FOUND') throw new ApiError(404, 'Piano non trovato');
        if (error instanceof Error && error.message === 'NO_SPACE') throw new ApiError(409, 'Spazio insufficiente nel piano: sposta le opere o scegli un altro piano');
        throw error;
      }
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(definition.cost, new Date().toISOString(), saveId);
      database.prepare(`
        INSERT INTO gallery_installations (
          id, save_id, player_property_id, catalog_key, name, kind, cost, monthly_cost, installed_week, active,
          floor_id, room_id, x, z, width, depth, height
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
      `).run(installationId, saveId, playerPropertyId, catalogKey, definition.name, definition.kind, definition.cost, definition.monthlyCost, Number(save.week), spot.floor.id, spot.room.id, spot.x, spot.z, definition.width, definition.depth, definition.height);
      insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'installation', -definition.cost, 'Allestimento galleria', `Installazione: ${definition.name}`);
      insertNews(database, saveId, Number(save.week), String(save.game_date), 'Galleria', `Installazione attivata: ${definition.name}`, `${definition.effectLabel}. Costo ricorrente: ${definition.monthlyCost.toLocaleString('en-US')} USD ogni quattro settimane.`, 'positive');
    });
    response.json({ installations: getInstallations(database, saveId), dashboard: getDashboard(database, saveId) });
  });

  app.patch('/api/saves/:saveId/installations/:installationId', (request, response) => {
    const saveId = request.params.saveId;
    const installationId = request.params.installationId;
    transaction(database, () => {
      requireSave(database, saveId);
      const installation = database.prepare('SELECT * FROM gallery_installations WHERE id = ? AND save_id = ?').get(installationId, saveId) as Row | undefined;
      if (!installation) throw new ApiError(404, 'Installazione non trovata');
      if (request.body?.active !== undefined) {
        database.prepare('UPDATE gallery_installations SET active = ? WHERE id = ? AND save_id = ?').run(Number(request.body.active ? 1 : 0), installationId, saveId);
        if (!request.body.active && installation.catalog_key === 'filodiffusione') {
          database.prepare('UPDATE player_properties SET music_enabled = 0 WHERE id = ? AND save_id = ?')
            .run(installation.player_property_id, saveId);
        }
      }
      if (request.body?.floorLevel !== undefined) {
        const floorLevel = Number(request.body.floorLevel);
        const roomId = request.body?.roomId === undefined || request.body?.roomId === null || request.body?.roomId === '' ? undefined : String(request.body.roomId);
        const definition = INSTALLATION_CATALOG.find((item) => item.key === installation.catalog_key);
        if (!definition || !Number.isInteger(floorLevel) || floorLevel < 0) throw new ApiError(400, 'Piano di installazione non valido');
        createPropertyPlan(database, saveId, String(installation.player_property_id));
        try {
          const spot = assignInstallationToFloor(database, saveId, String(installation.player_property_id), installationId, definition, floorLevel, roomId);
          saveInstallationSpot(database, installationId, definition, spot);
        } catch (error) {
          if (error instanceof Error && error.message === 'FLOOR_NOT_FOUND') throw new ApiError(404, 'Piano non trovato');
          if (error instanceof Error && error.message === 'ROOM_NOT_FOUND') throw new ApiError(404, 'Sala non trovata nel piano scelto');
          if (error instanceof Error && error.message === 'ROOM_FULL') throw new ApiError(409, 'Spazio insufficiente nella sala scelta: seleziona un’altra sala');
          if (error instanceof Error && error.message === 'NO_SPACE') throw new ApiError(409, 'Spazio insufficiente nel piano scelto');
          throw error;
        }
      }
      database.prepare('UPDATE saves SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), saveId);
    });
    response.json({ installations: getInstallations(database, saveId), dashboard: getDashboard(database, saveId) });
  });

  app.get('/api/saves/:saveId/conservation', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(getConservation(database, request.params.saveId));
  });

  app.post('/api/saves/:saveId/artworks/:artworkId/restore', (request, response) => {
    const saveId = request.params.saveId;
    const artworkId = request.params.artworkId;
    transaction(database, () => {
      const save = requireSave(database, saveId);
      const artwork = database.prepare('SELECT * FROM artworks WHERE id = ? AND save_id = ?').get(artworkId, saveId) as Row | undefined;
      if (!artwork) throw new ApiError(404, 'Opera non trovata');
      if (artwork.owner !== 'player' || !['ok', 'damaged'].includes(String(artwork.condition_status)) || Number(artwork.condition) >= 100) {
        throw new ApiError(409, 'Solo una tua opera danneggiata o usurata può essere restaurata');
      }
      const quote = getRestorationQuote(database, saveId, artwork);
      if (Number(save.cash) < quote.cost) throw new ApiError(400, `Liquidità insufficiente: il restauro costa ${quote.cost.toLocaleString('en-US')} USD`);
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(quote.cost, new Date().toISOString(), saveId);
      database.prepare(`
        UPDATE artworks SET condition_status = 'under_restoration', availability = 'restoration',
          location = 'Laboratorio di restauro', restoration_week = ?, asking_price = NULL WHERE id = ? AND save_id = ?
      `).run(Number(save.week) + quote.weeks, artworkId, saveId);
      insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'restoration', -quote.cost, 'Laboratorio di restauro', `Restauro: ${artwork.title}`, artworkId);
      insertNews(database, saveId, Number(save.week), String(save.game_date), 'Conservazione', `Restauro avviato per ${artwork.title}`, `Completamento previsto alla settimana ${Number(save.week) + quote.weeks}. L’opera non è disponibile per vendita o prestito.`, 'neutral');
    });
    response.json({ artwork: getArtwork(database, saveId, artworkId), dashboard: getDashboard(database, saveId) });
  });

  app.post('/api/saves/:saveId/artworks/:artworkId/recover', (request, response) => {
    const saveId = request.params.saveId;
    const artworkId = request.params.artworkId;
    let result: { recovered: boolean; cost: number; chance: number };
    transaction(database, () => {
      const save = requireSave(database, saveId);
      try {
        result = attemptRecovery(database, saveId, artworkId, Number(save.week));
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (code === 'ARTWORK_NOT_FOUND') throw new ApiError(404, 'Opera non trovata');
        if (code === 'ARTWORK_NOT_STOLEN') throw new ApiError(409, 'Solo un’opera rubata può essere recuperata');
        if (code === 'RECOVERY_ALREADY_ATTEMPTED') throw new ApiError(409, 'Hai già tentato il recupero in questa settimana');
        if (code === 'INSUFFICIENT_CASH') throw new ApiError(400, 'Liquidità insufficiente per finanziare il recupero');
        throw error;
      }
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(result.cost, new Date().toISOString(), saveId);
      const artwork = database.prepare('SELECT title FROM artworks WHERE id = ?').get(artworkId) as Row;
      insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'recovery', -result.cost, 'Unità di recupero arte', `Recupero: ${artwork.title}`, artworkId);
      insertNews(
        database, saveId, Number(save.week), String(save.game_date), 'Sicurezza',
        result.recovered ? `${artwork.title} recuperata` : `Recupero fallito per ${artwork.title}`,
        result.recovered ? 'L’opera è rientrata in galleria danneggiata e deve essere sottoposta a restauro.' : 'L’opera risulta ancora rubata; potrai riprovare nella settimana successiva.',
        result.recovered ? 'positive' : 'negative',
      );
    });
    response.json({ ...result!, artwork: getArtwork(database, saveId, artworkId), dashboard: getDashboard(database, saveId) });
  });

  app.get('/api/saves/:saveId/events', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(listEvents(database, request.params.saveId));
  });

  app.get('/api/saves/:saveId/events/:eventId/experience', (request, response) => {
    const save = requireSave(database, request.params.saveId);
    const eventRow = database.prepare('SELECT * FROM gallery_events WHERE id = ? AND save_id = ?').get(String(request.params.eventId), String(save.id)) as Row | undefined;
    if (!eventRow) throw new ApiError(404, 'Evento non trovato');
    const simulation = getEventExperience(database, String(save.id), String(request.params.eventId), Number(save.week));
    if (!simulation) throw new ApiError(404, 'Esperienza evento non disponibile');
    response.json({ event: mapEvent(eventRow), simulation });
  });

  app.post('/api/saves/:saveId/events/quote', (request, response) => {
    const saveId = request.params.saveId;
    requireSave(database, saveId);
    try {
      response.json(eventQuoteForProperty(
        database,
        saveId,
        String(request.body?.playerPropertyId ?? ''),
        request.body?.configuration as EventConfiguration,
      ));
    } catch (error) {
      throwEventError(error);
    }
  });

  app.post('/api/saves/:saveId/events', (request, response) => {
    const saveId = request.params.saveId;
    const playerPropertyId = String(request.body?.playerPropertyId ?? '');
    const configuration = request.body?.configuration as EventConfiguration;
    let eventId = '';
    transaction(database, () => {
      const save = requireSave(database, saveId);
      if (!configuration || !Number.isInteger(configuration.eventWeek) || configuration.eventWeek <= Number(save.week) || configuration.eventWeek > Number(save.week) + 12) {
        throw new ApiError(400, 'Scegli una settimana futura entro le prossime 12');
      }
      let quote: EventQuote;
      try {
        quote = eventQuoteForProperty(database, saveId, playerPropertyId, configuration);
      } catch (error) {
        throwEventError(error);
      }
      if (Number(save.cash) < quote.totalCost) throw new ApiError(400, `Liquidità insufficiente: l’evento costa ${quote.totalCost.toLocaleString('en-US')} USD`);
      eventId = randomUUID();
      database.prepare(`
        INSERT INTO gallery_events (
          id, save_id, player_property_id, floor_level, event_type, title, event_week, status,
          ticket_price, total_cost, expected_visitors, actual_visitors, revenue, reputation_effect,
          popularity_effect, sales_effect, configuration, created_week
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'planned', ?, ?, ?, NULL, 0, ?, ?, ?, ?, ?)
      `).run(
        eventId, saveId, playerPropertyId, configuration.floorLevel, configuration.eventType, configuration.title.trim(), configuration.eventWeek,
        roundMoney(configuration.ticketPrice), quote.totalCost, quote.expectedVisitors,
        quote.reputationEffect, quote.popularityEffect, quote.salesEffect, JSON.stringify(configuration), Number(save.week),
      );
      database.prepare('UPDATE saves SET cash = cash - ?, updated_at = ? WHERE id = ?').run(quote.totalCost, new Date().toISOString(), saveId);
      insertTransaction(database, saveId, Number(save.week), String(save.game_date), 'event_planning', -quote.totalCost, 'Organizzazione eventi', `Evento: ${configuration.title.trim()}`, null);
      insertNews(database, saveId, Number(save.week), String(save.game_date), 'Eventi', `${configuration.title.trim()} è in programmazione`, `Settimana ${configuration.eventWeek}: ${quote.expectedVisitors} ospiti attesi. Costo autorizzato ${quote.totalCost.toLocaleString('en-US')} USD.`, 'positive');
    });
    const row = database.prepare('SELECT * FROM gallery_events WHERE id = ?').get(eventId) as Row;
    response.status(201).json({ event: mapEvent(row), events: listEvents(database, saveId), dashboard: getDashboard(database, saveId) });
  });

  app.get('/api/saves/:saveId/life', (request, response) => {
    const save = requireSave(database, request.params.saveId);
    response.json(getGalleryLife(database, request.params.saveId, Number(save.week), String(save.game_date)));
  });

  app.get('/api/saves/:saveId/appointments', (request, response) => {
    const save = requireSave(database, request.params.saveId);
    const requested = Number(request.query.week ?? save.week);
    const week = Number.isInteger(requested) && requested >= 0 ? requested : Number(save.week);
    response.json(listAppointments(database, request.params.saveId, week));
  });

  app.post('/api/saves/:saveId/appointments', (request, response) => {
    const saveId = request.params.saveId;
    const appointment = transaction(database, () => {
      const save = requireSave(database, saveId);
      const currentWeek = Number(save.week);
      const title = String(request.body?.title ?? '').trim();
      if (title.length < 3 || title.length > 120) throw new ApiError(400, 'Il titolo deve contenere da 3 a 120 caratteri');
      return createAppointment(database, saveId, {
        week: validWeek(request.body?.week, currentWeek),
        day: validDay(request.body?.day),
        slot: validSlot(request.body?.slot),
        kind: validKind(request.body?.kind),
        title,
        npcKey: request.body?.npcKey ? String(request.body.npcKey) : null,
        npcName: String(request.body?.npcName ?? '').slice(0, 120),
        notes: String(request.body?.notes ?? '').slice(0, 500),
        destination: request.body?.destination ? parseTransportDestination(request.body.destination) : null,
        status: 'accepted',
        createdWeek: currentWeek,
      });
    });
    response.status(201).json(appointment);
  });

  app.post('/api/saves/:saveId/appointments/:appointmentId/status', (request, response) => {
    const saveId = request.params.saveId;
    const appointmentId = request.params.appointmentId;
    const appointment = transaction(database, () => {
      requireSave(database, saveId);
      const existing = database.prepare('SELECT * FROM appointments WHERE id = ? AND save_id = ?').get(appointmentId, saveId) as Row | undefined;
      if (!existing) throw new ApiError(404, 'Appuntamento non trovato');
      if (!['proposed', 'accepted', 'delegated'].includes(String(existing.status))) throw new ApiError(409, 'Questo appuntamento è già stato concluso o rifiutato');
      const status = String(request.body?.status ?? '') as AppointmentStatus;
      if (!['accepted', 'declined', 'delegated'].includes(status)) throw new ApiError(400, 'Stato non valido');
      let delegated: { id: string; name: string } | null | undefined;
      if (status === 'delegated') {
        const employee = database.prepare("SELECT id, name FROM employees WHERE id = ? AND save_id = ? AND status = 'active'").get(String(request.body?.delegatedTo ?? ''), saveId) as Row | undefined;
        if (!employee) throw new ApiError(400, 'Seleziona un dipendente attivo a cui delegare');
        delegated = { id: String(employee.id), name: String(employee.name) };
      } else if (status === 'accepted') {
        delegated = null;
      }
      return updateAppointmentStatus(database, saveId, appointmentId, status, delegated)!;
    });
    response.json(appointment);
  });

  app.post('/api/saves/:saveId/appointments/:appointmentId/reschedule', (request, response) => {
    const saveId = request.params.saveId;
    const appointmentId = request.params.appointmentId;
    const appointment = transaction(database, () => {
      const save = requireSave(database, saveId);
      const existing = database.prepare('SELECT * FROM appointments WHERE id = ? AND save_id = ?').get(appointmentId, saveId) as Row | undefined;
      if (!existing) throw new ApiError(404, 'Appuntamento non trovato');
      if (!['proposed', 'accepted', 'delegated'].includes(String(existing.status))) throw new ApiError(409, 'Questo appuntamento è già stato concluso o rifiutato');
      const updated = rescheduleAppointment(
        database, saveId, appointmentId,
        validWeek(request.body?.week, Number(save.week)),
        validDay(request.body?.day),
        validSlot(request.body?.slot),
      );
      return updated!;
    });
    response.json(appointment);
  });

  app.post('/api/saves/:saveId/appointments/:appointmentId/destination', (request, response) => {
    const saveId = request.params.saveId;
    const appointmentId = request.params.appointmentId;
    const appointment = transaction(database, () => {
      requireSave(database, saveId);
      const existing = database.prepare('SELECT * FROM appointments WHERE id = ? AND save_id = ?').get(appointmentId, saveId) as Row | undefined;
      if (!existing) throw new ApiError(404, 'Appuntamento non trovato');
      if (!['proposed', 'accepted'].includes(String(existing.status))) throw new ApiError(409, 'Questo appuntamento non può essere modificato');
      const activeTrip = database.prepare("SELECT id FROM city_transports WHERE save_id = ? AND appointment_id = ? AND status IN ('waiting','in_progress')").get(saveId, appointmentId) as Row | undefined;
      if (activeTrip) throw new ApiError(409, 'Annulla il viaggio in corso prima di cambiare destinazione');
      const destination = request.body?.destination ? parseTransportDestination(request.body.destination) : null;
      return updateAppointmentDestination(database, saveId, appointmentId, destination)!;
    });
    response.json(appointment);
  });

  app.get('/api/saves/:saveId/relationships', (request, response) => {
    const saveId = request.params.saveId;
    requireSave(database, saveId);
    ensureInitialRelationships(database, saveId);
    response.json(listRelationships(database, saveId, 100));
  });

  app.get('/api/saves/:saveId/conversation', (request, response) => {
    const save = requireSave(database, request.params.saveId);
    const turn = getConversation(database, request.params.saveId, String(request.query.npcKey ?? ''), Number(save.week));
    if (!turn) throw new ApiError(404, 'Personaggio non trovato');
    response.json(turn);
  });

  app.post('/api/saves/:saveId/conversation/reply', (request, response) => {
    const saveId = request.params.saveId;
    const reply = transaction(database, () => {
      const save = requireSave(database, saveId);
      const result = replyConversation(
        database, saveId,
        String(request.body?.npcKey ?? ''),
        String(request.body?.optionId ?? ''),
        Number(save.week),
      );
      if (!result) throw new ApiError(404, 'Conversazione non disponibile');
      return result;
    });
    response.json(reply);
  });

  app.get('/api/saves/:saveId/exhibitions', (request, response) => {
    const saveId = request.params.saveId;
    requireSave(database, saveId);
    response.json(exhibitionPayload(database, saveId));
  });

  app.post('/api/saves/:saveId/exhibitions', (request, response) => {
    const saveId = request.params.saveId;
    try {
      const exhibitionId = transaction(database, () => {
        const save = requireSave(database, saveId);
        return createExhibition(database, saveId, request.body as ExhibitionInput, Number(save.week));
      });
      response.status(201).json(exhibitionPayload(database, saveId, exhibitionId)[0]);
    } catch (error) {
      throwCuratorialError(error);
    }
  });

  app.put('/api/saves/:saveId/exhibitions/:exhibitionId', (request, response) => {
    const saveId = request.params.saveId;
    const exhibitionId = request.params.exhibitionId;
    try {
      transaction(database, () => {
        const save = requireSave(database, saveId);
        updateExhibition(database, saveId, exhibitionId, request.body as ExhibitionInput, Number(save.week));
      });
      response.json(exhibitionPayload(database, saveId, exhibitionId)[0]);
    } catch (error) {
      throwCuratorialError(error);
    }
  });

  app.delete('/api/saves/:saveId/exhibitions/:exhibitionId', (request, response) => {
    const saveId = request.params.saveId;
    try {
      transaction(database, () => {
        requireSave(database, saveId);
        deleteExhibition(database, saveId, request.params.exhibitionId);
      });
      response.status(204).end();
    } catch (error) {
      throwCuratorialError(error);
    }
  });

  app.post('/api/saves/:saveId/exhibitions/:exhibitionId/open', (request, response) => {
    const saveId = request.params.saveId;
    const exhibitionId = request.params.exhibitionId;
    try {
      transaction(database, () => {
        const save = requireSave(database, saveId);
        openExhibition(database, saveId, exhibitionId, Number(save.week), String(save.game_date));
      });
      response.json({ exhibition: exhibitionPayload(database, saveId, exhibitionId)[0], dashboard: getDashboard(database, saveId) });
    } catch (error) {
      throwCuratorialError(error);
    }
  });

  app.post('/api/saves/:saveId/artists/:artistId/studio-visit', (request, response) => {
    const saveId = request.params.saveId;
    const artistId = request.params.artistId;
    try {
      const generated = transaction(database, () => {
        const save = requireSave(database, saveId);
        return visitArtistStudio(database, saveId, artistId, Number(save.week), String(save.game_date));
      });
      const result: StudioVisitResult = {
        week: Number((requireSave(database, saveId) as Row).week),
        alreadyVisited: generated.alreadyVisited,
        message: generated.message,
        newArtworks: generated.newArtworks.map(mapArtwork),
        portfolio: generated.portfolio.map(mapArtwork),
      };
      response.json(result);
    } catch (error) {
      throwCuratorialError(error);
    }
  });

  app.post('/api/saves/:saveId/artists/:artistId/portfolio/:artworkId/buy', (request, response) => {
    const saveId = request.params.saveId;
    const artistId = request.params.artistId;
    const artworkId = request.params.artworkId;
    try {
      const purchase = transaction(database, () => {
        const save = requireSave(database, saveId);
        const artwork = database.prepare('SELECT title FROM artworks WHERE id = ? AND save_id = ? AND artist_id = ?').get(artworkId, saveId, artistId) as Row | undefined;
        if (!artwork) throw new Error('ARTWORK_NOT_FOUND');
        const result = buyStudioArtwork(database, saveId, artistId, artworkId, Number(save.week), String(save.game_date));
        recordArtistAcquisition(database, saveId, artistId, Number(save.week), String(artwork.title), result.price);
        return result;
      });
      response.json({
        price: purchase.price,
        artwork: getArtwork(database, saveId, artworkId),
        studio: studioPayload(database, saveId, artistId),
        dashboard: getDashboard(database, saveId),
      });
    } catch (error) {
      throwCuratorialError(error);
    }
  });

  app.get('/api/saves/:saveId/garage', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(getGarage(database, request.params.saveId));
  });

  app.post('/api/saves/:saveId/garage/purchase', (request, response) => {
    const saveId = request.params.saveId;
    const garage = purchaseVehicle(database, saveId, request.body ?? {});
    response.status(201).json({ garage, dashboard: getDashboard(database, saveId) });
  });

  app.post('/api/saves/:saveId/garage/:vehicleId/active', (request, response) => {
    const saveId = request.params.saveId;
    const garage = setActiveVehicle(database, saveId, request.params.vehicleId);
    response.json({ garage, dashboard: getDashboard(database, saveId) });
  });

  app.patch('/api/saves/:saveId/garage/:vehicleId/position', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(saveVehiclePosition(database, request.params.saveId, request.params.vehicleId, request.body ?? {}));
  });

  app.get('/api/saves/:saveId/transport/active', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(getActiveTransport(database, request.params.saveId));
  });

  app.get('/api/saves/:saveId/transport/last-arrival', (request, response) => {
    requireSave(database, request.params.saveId);
    response.json(getLastArrival(database, request.params.saveId));
  });

  app.post('/api/saves/:saveId/transport/trips', (request, response) => {
    const saveId = request.params.saveId;
    const trip = createTransportTrip(database, saveId, request.body ?? {});
    response.status(201).json({ trip, dashboard: getDashboard(database, saveId) });
  });

  app.patch('/api/saves/:saveId/transport/trips/:tripId', (request, response) => {
    const saveId = request.params.saveId;
    const trip = updateTransportTrip(database, saveId, request.params.tripId, request.body ?? {});
    const dashboard = String(request.body?.action ?? '') === 'progress' ? undefined : getDashboard(database, saveId);
    response.json({ trip, dashboard });
  });

  app.post('/api/saves/:saveId/simulate', (request, response) => {
    const saveId = request.params.saveId;
    requireSave(database, saveId);
    const weeks = Number(request.body?.weeks);
    if (![1, 4, 12].includes(weeks)) throw new ApiError(400, 'Puoi avanzare di 1, 4 o 12 settimane');
    const reports = advanceSimulation(database, saveId, weeks);
    response.json({ reports, dashboard: getDashboard(database, saveId) });
  });

  app.get('/api/saves/:saveId/transactions', (request, response) => {
    requireSave(database, request.params.saveId);
    const { page, pageSize, offset } = pageParameters(request.query);
    const total = Number((database.prepare('SELECT COUNT(*) AS count FROM transactions WHERE save_id = ?').get(request.params.saveId) as Row).count);
    const rows = database.prepare(`
      SELECT t.*, a.title AS artwork_title FROM transactions t
      LEFT JOIN artworks a ON a.id = t.artwork_id
      WHERE t.save_id = ? ORDER BY t.week DESC, t.rowid DESC LIMIT ? OFFSET ?
    `).all(request.params.saveId, pageSize, offset) as Row[];
    response.json(paginated(rows.map(mapTransaction), total, page, pageSize));
  });

  app.get('/api/saves/:saveId/news', (request, response) => {
    requireSave(database, request.params.saveId);
    const { page, pageSize, offset } = pageParameters(request.query);
    const total = Number((database.prepare('SELECT COUNT(*) AS count FROM news WHERE save_id = ?').get(request.params.saveId) as Row).count);
    const rows = database.prepare('SELECT * FROM news WHERE save_id = ? ORDER BY week DESC, rowid DESC LIMIT ? OFFSET ?')
      .all(request.params.saveId, pageSize, offset) as Row[];
    response.json(paginated(rows.map(mapNews), total, page, pageSize));
  });

  app.get('/api/saves/:saveId/backup', (request, response) => {
    const save = requireSave(database, request.params.saveId);
    const tables = [
      'properties', 'player_properties', 'gallery_floors', 'gallery_rooms', 'artwork_placements', 'employees', 'gallery_installations',
      'gallery_events', 'artists', 'artworks', 'artwork_valuations', 'transactions', 'auctions', 'collectors', 'competitors',
      'news', 'weekly_reports', 'market_indices', 'relationships', 'appointments', 'life_events',
      'exhibitions', 'exhibition_artworks', 'artist_studio_visits', 'artist_production', 'city_vehicles', 'city_transports',
    ];
    const data: Record<string, unknown> = { save };
    for (const table of tables) {
      data[table] = database.prepare(`SELECT * FROM ${table} WHERE save_id = ?`).all(request.params.saveId);
    }
    response.set('Content-Disposition', `attachment; filename="art-gallery-backup-${request.params.saveId}.json"`);
    response.json({ version: 1, exportedAt: new Date().toISOString(), data });
  });

  app.use('/api', (_request, response) => {
    response.status(404).json({ error: 'Endpoint non trovato' });
  });

  const clientPath = resolve('dist/client');
  if (existsSync(clientPath)) {
    app.use(express.static(clientPath));
    app.use((request, response, next) => {
      if (request.method === 'GET' && !request.path.startsWith('/api')) {
        response.sendFile(resolve(clientPath, 'index.html'));
      } else {
        next();
      }
    });
  }

  app.use((error: Error, _request: Request, response: Response, _next: NextFunction) => {
    if (error instanceof ApiError || error instanceof GarageError || error instanceof TransportError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    console.error(error);
    response.status(500).json({ error: 'Errore interno del server' });
  });

  return app;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  const database = createDatabase(process.env.DATABASE_PATH ?? resolve('data/game.db'));
  const app = createApp(database);
  const port = Number(process.env.AGT_PORT ?? 3001);
  app.listen(port, '127.0.0.1', () => {
    console.log(`Art Gallery Tycoon disponibile su http://127.0.0.1:${port}`);
  });
}
