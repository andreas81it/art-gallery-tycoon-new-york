import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CityDestination } from '../shared/city.js';
import type {
  Appointment, AppointmentKind, AppointmentSlot, AppointmentStatus, ConversationOption,
  ConversationReply, ConversationTurn, GalleryLife, LifeEvent, Relationship,
} from '../shared/types.js';
import { createRandom, hashString, roundMoney } from '../shared/rng.js';
import type { Row } from './db.js';
import { insertNews, insertTransaction } from './ledger.js';
import { generateStudioPortfolio, type StudioGeneration } from './studios.js';

const DAY_LABELS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const SLOT_LABELS: Record<AppointmentSlot, string> = { morning: 'Mattina', afternoon: 'Pomeriggio', evening: 'Sera' };
const PERSONALITIES = ['Riservato e riflessivo', 'Estroverso e mondano', 'Analitico ed esigente', 'Caldo e fidelizzante', 'Ironico e colto', 'Pratico e concreto', 'Visionario e curioso', 'Diffidente ma leale'];
const INTERESTS = ['Pittura contemporanea', 'Fotografia di reportage', 'Scultura e installazioni', 'Arte digitale', 'Grafiche e stampe', 'Design da collezione', 'Artisti emergenti', 'Maestri del Novecento'];

export const APPOINTMENT_KIND_LABELS: Record<AppointmentKind, string> = {
  artist_meeting: 'Incontro con artista',
  collector_visit: 'Visita di collezionista',
  private_viewing: 'Visita privata',
  meeting: 'Riunione',
  negotiation: 'Trattativa',
  studio_visit: 'Visita allo studio',
  gallery_visit: 'Visita ad altra galleria',
  auction: 'Asta',
  fair: 'Fiera',
  vernissage: 'Vernissage',
  critic_meeting: 'Incontro con critico',
  museum_visit: 'Appuntamento con museo',
};

export const APPOINTMENT_SLOTS: AppointmentSlot[] = ['morning', 'afternoon', 'evening'];

export function ensureLifeSchema(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS relationships (
      npc_key TEXT NOT NULL,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      npc_type TEXT NOT NULL,
      npc_name TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      affinity REAL NOT NULL DEFAULT 50,
      trust REAL NOT NULL DEFAULT 50,
      meetings INTEGER NOT NULL DEFAULT 0,
      sales INTEGER NOT NULL DEFAULT 0,
      last_meeting_week INTEGER,
      last_sale_week INTEGER,
      personality TEXT NOT NULL DEFAULT '',
      interests TEXT NOT NULL DEFAULT '',
      opinion TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (save_id, npc_key)
    );
    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      week INTEGER NOT NULL,
      day INTEGER NOT NULL,
      slot TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      npc_key TEXT,
      npc_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'proposed',
      delegated_to TEXT,
      delegated_name TEXT,
      notes TEXT NOT NULL DEFAULT '',
      outcome TEXT,
      destination_json TEXT,
      travel_status TEXT NOT NULL DEFAULT 'not_requested',
      arrived_at TEXT,
      created_week INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_appointments_week ON appointments(save_id, week, day, slot);
    CREATE TABLE IF NOT EXISTS life_events (
      id TEXT PRIMARY KEY,
      save_id TEXT NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
      week INTEGER NOT NULL,
      day INTEGER NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      npc_name TEXT,
      tone TEXT NOT NULL DEFAULT 'neutral',
      important INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_life_events_week ON life_events(save_id, week, day);
  `);
  const columns = database.prepare('PRAGMA table_info(appointments)').all() as Row[];
  const additions: [string, string][] = [
    ['destination_json', 'TEXT'],
    ['travel_status', "TEXT NOT NULL DEFAULT 'not_requested'"],
    ['arrived_at', 'TEXT'],
  ];
  for (const [name, definition] of additions) {
    if (!columns.some((column) => column.name === name)) database.exec(`ALTER TABLE appointments ADD COLUMN ${name} ${definition}`);
  }
}

function clamp(value: number, minimum = 0, maximum = 100): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function npcKey(npcType: string, npcId: string): string {
  return `${npcType}:${npcId}`;
}

function mapRelationship(row: Row): Relationship {
  return {
    npcKey: String(row.npc_key),
    npcType: String(row.npc_type),
    npcName: String(row.npc_name),
    subtitle: String(row.subtitle ?? ''),
    affinity: Math.round(Number(row.affinity)),
    trust: Math.round(Number(row.trust)),
    meetings: Number(row.meetings),
    sales: Number(row.sales),
    lastMeetingWeek: row.last_meeting_week === null ? null : Number(row.last_meeting_week),
    lastSaleWeek: row.last_sale_week === null ? null : Number(row.last_sale_week),
    personality: String(row.personality ?? ''),
    interests: String(row.interests ?? ''),
    opinion: String(row.opinion ?? ''),
    notes: JSON.parse(String(row.notes ?? '[]')) as string[],
  };
}

export function ensureRelationship(database: DatabaseSync, saveId: string, npcType: string, npcId: string, npcName: string, subtitle = ''): Relationship {
  ensureLifeSchema(database);
  const key = npcKey(npcType, npcId);
  const existing = database.prepare('SELECT * FROM relationships WHERE save_id = ? AND npc_key = ?').get(saveId, key) as Row | undefined;
  if (existing) return mapRelationship(existing);
  const seed = hashString(`${saveId}:${key}`);
  const random = createRandom(`${saveId}:${key}:profile`);
  const personality = PERSONALITIES[seed % PERSONALITIES.length];
  const interests = `${INTERESTS[seed % INTERESTS.length]}, ${INTERESTS[(seed >> 3) % INTERESTS.length]}`;
  const affinity = 42 + (seed % 18);
  database.prepare(`
    INSERT INTO relationships (npc_key, save_id, npc_type, npc_name, subtitle, affinity, trust, personality, interests, opinion, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]')
  `).run(key, saveId, npcType, npcName, subtitle, affinity, clamp(affinity - 6 + random() * 12), personality, interests, 'Ti sta ancora valutando: il rapporto è ai primi passi.');
  return mapRelationship(database.prepare('SELECT * FROM relationships WHERE save_id = ? AND npc_key = ?').get(saveId, key) as Row);
}

export function ensureInitialRelationships(database: DatabaseSync, saveId: string): void {
  ensureLifeSchema(database);
  const collectors = database.prepare('SELECT id, name, preferred_category FROM collectors WHERE save_id = ? ORDER BY liquidity DESC LIMIT 20').all(saveId) as Row[];
  for (const collector of collectors) {
    ensureRelationship(database, saveId, 'collector', String(collector.id), String(collector.name), `Collezionista · interessato a ${collector.preferred_category}`);
  }
  const artists = database.prepare(`
    SELECT DISTINCT a.id, a.name FROM artists a
    JOIN artist_contracts c ON c.artist_id = a.id AND c.save_id = a.save_id AND c.status = 'active'
    WHERE a.save_id = ?
  `).all(saveId) as Row[];
  for (const artist of artists) {
    ensureRelationship(database, saveId, 'artist', String(artist.id), String(artist.name), 'Artista in esclusiva');
  }
  const employees = database.prepare("SELECT id, name, role FROM employees WHERE save_id = ? AND status = 'active'").all(saveId) as Row[];
  for (const employee of employees) {
    ensureRelationship(database, saveId, 'employee', String(employee.id), String(employee.name), String(employee.role));
  }
}

export function listRelationships(database: DatabaseSync, saveId: string, limit = 60): Relationship[] {
  ensureLifeSchema(database);
  const rows = database.prepare('SELECT * FROM relationships WHERE save_id = ? ORDER BY affinity DESC, meetings DESC, npc_name LIMIT ?').all(saveId, limit) as Row[];
  return rows.map(mapRelationship);
}

export function getRelationship(database: DatabaseSync, saveId: string, key: string): Relationship | null {
  const row = database.prepare('SELECT * FROM relationships WHERE save_id = ? AND npc_key = ?').get(saveId, key) as Row | undefined;
  return row ? mapRelationship(row) : null;
}

function opinionFor(affinity: number, trust: number, meetings: number): string {
  if (meetings === 0) return 'Non ci siamo ancora incontrati di persona: il giudizio si sta formando.';
  if (affinity >= 80 && trust >= 70) return 'Ti considera un punto di riferimento del suo mondo dell’arte e torna volentieri in galleria.';
  if (affinity >= 65) return 'Ha una buona opinione di te e della galleria: il rapporto è solido e in crescita.';
  if (affinity >= 45) return 'Ti osserva con interesse ma senza abbandonarsi: il rapporto è ancora in costruzione.';
  if (affinity >= 30) return 'È tiepido verso la galleria: serve costanza e attenzione per riconquistarlo.';
  return 'Il rapporto si è raffreddato: c’è del lavoro da fare per recuperare fiducia.';
}

export function recordMeeting(database: DatabaseSync, saveId: string, key: string, week: number, note: string, affinityDelta: number, trustDelta = 0): Relationship {
  const current = getRelationship(database, saveId, key);
  if (!current) throw new Error('RELATIONSHIP_NOT_FOUND');
  const notes = [...current.notes, `Settimana ${week}: ${note}`].slice(-12);
  const affinity = clamp(current.affinity + affinityDelta);
  const trust = clamp(current.trust + trustDelta);
  database.prepare(`
    UPDATE relationships SET affinity = ?, trust = ?, meetings = meetings + 1, last_meeting_week = ?, notes = ?, opinion = ?
    WHERE save_id = ? AND npc_key = ?
  `).run(affinity, trust, week, JSON.stringify(notes), opinionFor(affinity, trust, current.meetings + 1), saveId, key);
  return getRelationship(database, saveId, key)!;
}

export function recordCollectorSale(database: DatabaseSync, saveId: string, collectorId: string, collectorName: string, week: number, artworkTitle: string, price: number, preferredCategory: string): void {
  const key = ensureRelationship(database, saveId, 'collector', collectorId, collectorName, `Collezionista · interessato a ${preferredCategory}`).npcKey;
  const current = getRelationship(database, saveId, key)!;
  const affinity = clamp(current.affinity + 5);
  const trust = clamp(current.trust + 4);
  const notes = [...current.notes, `Settimana ${week}: ha acquistato «${artworkTitle}» per ${roundMoney(price)} USD.`].slice(-12);
  database.prepare(`
    UPDATE relationships SET affinity = ?, trust = ?, sales = sales + 1, last_sale_week = ?, notes = ?, opinion = ?
    WHERE save_id = ? AND npc_key = ?
  `).run(affinity, trust, week, JSON.stringify(notes), opinionFor(affinity, trust, current.meetings), saveId, key);
}

export function visitArtistStudio(database: DatabaseSync, saveId: string, artistId: string, week: number, gameDate: string): StudioGeneration {
  const artist = database.prepare('SELECT id, name, city FROM artists WHERE id = ? AND save_id = ?').get(artistId, saveId) as Row | undefined;
  if (!artist) throw new Error('ARTIST_NOT_FOUND');
  const key = ensureRelationship(database, saveId, 'artist', artistId, String(artist.name), `Artista · studio a ${artist.city}`).npcKey;
  const generated = generateStudioPortfolio(database, saveId, artistId, week, gameDate);
  if (!generated.alreadyVisited) {
    recordMeeting(database, saveId, key, week, generated.message, 5 + generated.newArtworks.length, 3);
    insertLifeEvent(database, saveId, week, 2, 'studio', `Visita allo studio di ${artist.name}`, generated.message, String(artist.name), 'positive', generated.newArtworks.length > 0);
    insertNews(database, saveId, week, gameDate, 'Artisti', `Visita privata nello studio di ${artist.name}`, generated.message, 'positive');
  }
  return generated;
}

export function recordArtistAcquisition(database: DatabaseSync, saveId: string, artistId: string, week: number, artworkTitle: string, price: number): void {
  const artist = database.prepare('SELECT id, name, city FROM artists WHERE id = ? AND save_id = ?').get(artistId, saveId) as Row | undefined;
  if (!artist) return;
  const key = ensureRelationship(database, saveId, 'artist', artistId, String(artist.name), `Artista · studio a ${artist.city}`).npcKey;
  const current = getRelationship(database, saveId, key)!;
  const affinity = clamp(current.affinity + 4);
  const trust = clamp(current.trust + 3);
  const notes = [...current.notes, `Settimana ${week}: hai acquistato «${artworkTitle}» dal suo portfolio per ${roundMoney(price)} USD.`].slice(-12);
  database.prepare(`
    UPDATE relationships SET affinity = ?, trust = ?, sales = sales + 1, last_sale_week = ?, notes = ?, opinion = ?
    WHERE save_id = ? AND npc_key = ?
  `).run(affinity, trust, week, JSON.stringify(notes), opinionFor(affinity, trust, current.meetings), saveId, key);
}

export function recordArtistExhibition(database: DatabaseSync, saveId: string, artistId: string, week: number, exhibitionTitle: string): void {
  const artist = database.prepare('SELECT id, name, city FROM artists WHERE id = ? AND save_id = ?').get(artistId, saveId) as Row | undefined;
  if (!artist) return;
  const key = ensureRelationship(database, saveId, 'artist', artistId, String(artist.name), `Artista · studio a ${artist.city}`).npcKey;
  const current = getRelationship(database, saveId, key)!;
  const affinity = clamp(current.affinity + 3);
  const trust = clamp(current.trust + 2);
  const notes = [...current.notes, `Settimana ${week}: il suo lavoro è stato incluso nel progetto «${exhibitionTitle}» della tua galleria.`].slice(-12);
  database.prepare('UPDATE relationships SET affinity = ?, trust = ?, notes = ?, opinion = ? WHERE save_id = ? AND npc_key = ?')
    .run(affinity, trust, JSON.stringify(notes), opinionFor(affinity, trust, current.meetings), saveId, key);
}

function mapAppointment(row: Row): Appointment {
  return {
    id: String(row.id),
    week: Number(row.week),
    day: Number(row.day),
    slot: String(row.slot) as AppointmentSlot,
    kind: String(row.kind) as AppointmentKind,
    title: String(row.title),
    npcKey: row.npc_key === null ? null : String(row.npc_key),
    npcName: String(row.npc_name ?? ''),
    status: String(row.status) as AppointmentStatus,
    delegatedTo: row.delegated_to === null ? null : String(row.delegated_to),
    delegatedName: row.delegated_name === null ? null : String(row.delegated_name),
    notes: String(row.notes ?? ''),
    outcome: row.outcome === null ? null : String(row.outcome),
    destination: row.destination_json ? JSON.parse(String(row.destination_json)) as CityDestination : null,
    travelStatus: String(row.travel_status ?? 'not_requested') as Appointment['travelStatus'],
    arrivedAt: row.arrived_at === null || row.arrived_at === undefined ? null : String(row.arrived_at),
    createdWeek: Number(row.created_week),
  };
}

export function listAppointments(database: DatabaseSync, saveId: string, week: number): Appointment[] {
  ensureLifeSchema(database);
  const rows = database.prepare('SELECT * FROM appointments WHERE save_id = ? AND week = ? ORDER BY day, slot, rowid').all(saveId, week) as Row[];
  return rows.map(mapAppointment);
}

export function createAppointment(database: DatabaseSync, saveId: string, input: {
  week: number; day: number; slot: AppointmentSlot; kind: AppointmentKind; title: string;
  npcKey?: string | null; npcName?: string; notes?: string; status?: AppointmentStatus; createdWeek: number;
  destination?: CityDestination | null;
}): Appointment {
  ensureLifeSchema(database);
  const id = randomUUID();
  database.prepare(`
    INSERT INTO appointments (id, save_id, week, day, slot, kind, title, npc_key, npc_name, status, notes, destination_json, created_week)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, saveId, input.week, input.day, input.slot, input.kind, input.title, input.npcKey ?? null, input.npcName ?? '', input.status ?? 'proposed', input.notes ?? '', input.destination ? JSON.stringify(input.destination) : null, input.createdWeek);
  return mapAppointment(database.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Row);
}

export function updateAppointmentStatus(database: DatabaseSync, saveId: string, appointmentId: string, status: AppointmentStatus, delegated?: { id: string; name: string } | null, outcome?: string): Appointment | null {
  const existing = database.prepare('SELECT * FROM appointments WHERE id = ? AND save_id = ?').get(appointmentId, saveId) as Row | undefined;
  if (!existing) return null;
  if (delegated === undefined) {
    database.prepare('UPDATE appointments SET status = ?, outcome = COALESCE(?, outcome) WHERE id = ? AND save_id = ?')
      .run(status, outcome ?? null, appointmentId, saveId);
  } else {
    database.prepare('UPDATE appointments SET status = ?, delegated_to = ?, delegated_name = ?, outcome = COALESCE(?, outcome) WHERE id = ? AND save_id = ?')
      .run(status, delegated?.id ?? null, delegated?.name ?? null, outcome ?? null, appointmentId, saveId);
  }
  return mapAppointment(database.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as Row);
}

export function rescheduleAppointment(database: DatabaseSync, saveId: string, appointmentId: string, week: number, day: number, slot: AppointmentSlot): Appointment | null {
  const existing = database.prepare('SELECT * FROM appointments WHERE id = ? AND save_id = ?').get(appointmentId, saveId) as Row | undefined;
  if (!existing) return null;
  database.prepare('UPDATE appointments SET week = ?, day = ?, slot = ? WHERE id = ? AND save_id = ?').run(week, day, slot, appointmentId, saveId);
  return mapAppointment(database.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as Row);
}

export function updateAppointmentDestination(database: DatabaseSync, saveId: string, appointmentId: string, destination: CityDestination | null): Appointment | null {
  const existing = database.prepare('SELECT * FROM appointments WHERE id = ? AND save_id = ?').get(appointmentId, saveId) as Row | undefined;
  if (!existing) return null;
  database.prepare("UPDATE appointments SET destination_json = ?, travel_status = 'not_requested', arrived_at = NULL WHERE id = ? AND save_id = ?")
    .run(destination ? JSON.stringify(destination) : null, appointmentId, saveId);
  return mapAppointment(database.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as Row);
}

export function insertLifeEvent(database: DatabaseSync, saveId: string, week: number, day: number, kind: string, title: string, body: string, npcName: string | null, tone: LifeEvent['tone'], important = false): void {
  database.prepare(`
    INSERT INTO life_events (id, save_id, week, day, kind, title, body, npc_name, tone, important, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), saveId, week, day, kind, title, body, npcName, tone, important ? 1 : 0, new Date().toISOString());
}

function mapLifeEvent(row: Row): LifeEvent {
  return {
    id: String(row.id), week: Number(row.week), day: Number(row.day), kind: String(row.kind),
    title: String(row.title), body: String(row.body ?? ''), npcName: row.npc_name === null ? null : String(row.npc_name),
    tone: String(row.tone) as LifeEvent['tone'], important: Boolean(row.important),
  };
}

function activeContracts(database: DatabaseSync, saveId: string, week: number): Row[] {
  return database.prepare(`
    SELECT c.*, a.name AS artist_name, a.id AS artist_id FROM artist_contracts c
    JOIN artists a ON a.id = c.artist_id
    WHERE c.save_id = ? AND c.status = 'active' AND c.end_week >= ?
  `).all(saveId, week) as Row[];
}

interface LifeSales {
  salesRevenue: number;
  salesCount: number;
}

function completeAppointments(database: DatabaseSync, saveId: string, appointmentWeek: number, transactionWeek: number, gameDate: string): LifeSales {
  const result: LifeSales = { salesRevenue: 0, salesCount: 0 };
  const rows = database.prepare("SELECT * FROM appointments WHERE save_id = ? AND week = ? AND status IN ('accepted','delegated')").all(saveId, appointmentWeek) as Row[];
  for (const row of rows) {
    const appointment = mapAppointment(row);
    const random = createRandom(`${saveId}:${appointment.id}:outcome`);
    const delegated = appointment.status === 'delegated';
    const staff = delegated
      ? (database.prepare('SELECT name, skill FROM employees WHERE id = ? AND save_id = ?').get(appointment.delegatedTo, saveId) as Row | undefined)
      : undefined;
    const skillFactor = delegated ? 0.55 + Number(staff?.skill ?? 50) / 160 : 1;
    let outcome = '';
    let affinityDelta = Math.round((4 + random() * 5) * skillFactor);
    let sold = false;
    if (appointment.npcKey) {
      const [npcType, ...rest] = appointment.npcKey.split(':');
      ensureRelationship(database, saveId, npcType, rest.join(':'), appointment.npcName);
      if (npcType === 'artist' && appointment.kind === 'studio_visit') {
        const studio = generateStudioPortfolio(database, saveId, rest.join(':'), appointmentWeek, gameDate);
        outcome = delegated && studio.newArtworks.length > 0
          ? `${appointment.delegatedName} ha visitato lo studio per tuo conto. ${studio.message}`
          : studio.message;
        affinityDelta += Math.min(6, studio.newArtworks.length * 2);
        if (studio.newArtworks.length > 0) {
          insertNews(database, saveId, transactionWeek, gameDate, 'Artisti', `Nuovi lavori dallo studio di ${appointment.npcName}`, studio.message, 'positive');
        }
      }
      if (npcType === 'collector' && (appointment.kind === 'collector_visit' || appointment.kind === 'private_viewing') && result.salesCount === 0) {
        const relationship = getRelationship(database, saveId, appointment.npcKey)!;
        const willBuy = relationship.affinity >= 55 && random() < 0.22 + relationship.affinity / 420;
        if (willBuy) {
          const artwork = database.prepare("SELECT * FROM artworks WHERE save_id = ? AND owner = 'player' AND availability = 'market' AND asking_price IS NOT NULL ORDER BY asking_price DESC LIMIT 1").get(saveId) as Row | undefined;
          const collector = database.prepare('SELECT liquidity FROM collectors WHERE id = ? AND save_id = ?').get(rest.join(':'), saveId) as Row | undefined;
          if (artwork && collector && Number(collector.liquidity) >= Number(artwork.asking_price)) {
            const price = Number(artwork.asking_price);
            database.prepare("UPDATE artworks SET owner = ?, availability = 'collection', location = 'Collezione privata', asking_price = NULL WHERE id = ? AND save_id = ?").run(appointment.npcKey, String(artwork.id), saveId);
            database.prepare('UPDATE collectors SET liquidity = liquidity - ?, relationship = relationship + 2 WHERE id = ? AND save_id = ?').run(price, rest.join(':'), saveId);
            insertTransaction(database, saveId, transactionWeek, gameDate, 'sale', price, appointment.npcName, `Vendita durante visita: ${artwork.title}`, String(artwork.id));
            database.prepare('UPDATE relationships SET sales = sales + 1, last_sale_week = ?, trust = MIN(100, trust + 6) WHERE save_id = ? AND npc_key = ?').run(appointmentWeek, saveId, appointment.npcKey);
            insertNews(database, saveId, transactionWeek, gameDate, 'Vendite', `${appointment.npcName} acquista «${artwork.title}»`, `Vendita conclusa durante ${delegated ? `la visita guidata da ${appointment.delegatedName}` : 'la visita privata'} per ${roundMoney(price)} USD.`, 'positive');
            outcome = `Visita conclusa con l’acquisto di «${artwork.title}» per ${roundMoney(price)} USD.`;
            affinityDelta += 6;
            result.salesRevenue = roundMoney(result.salesRevenue + price);
            result.salesCount += 1;
            sold = true;
          }
        }
      }
      if (!outcome) {
        outcome = delegated
          ? `${appointment.delegatedName} ha gestito l’appuntamento: ${APPOINTMENT_KIND_LABELS[appointment.kind].toLowerCase()} conclusa con esito ${skillFactor >= 0.85 ? 'positivo' : 'nella media'}.`
          : `${APPOINTMENT_KIND_LABELS[appointment.kind]} conclusa: il rapporto con ${appointment.npcName || 'l’ospite'} si è rafforzato.`;
      }
      recordMeeting(database, saveId, appointment.npcKey, appointmentWeek, outcome, affinityDelta, Math.round(2 * skillFactor));
    } else {
      outcome = delegated
        ? `${appointment.delegatedName} ha gestito l’impegno al posto tuo.`
        : 'Impegno portato a termine secondo programma.';
    }
    updateAppointmentStatus(database, saveId, appointment.id, 'done', undefined, outcome);
    insertLifeEvent(database, saveId, appointmentWeek, appointment.day, 'appointment', appointment.title, outcome, appointment.npcName || null, sold ? 'positive' : 'neutral', sold);
  }
  database.prepare("UPDATE appointments SET status = 'expired', outcome = 'Nessuna risposta ricevuta entro la settimana: proposta scaduta.' WHERE save_id = ? AND week = ? AND status = 'proposed'").run(saveId, appointmentWeek);
  return result;
}

function generateDailyLife(database: DatabaseSync, saveId: string, week: number): void {
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row;
  const random = createRandom(`${saveId}:${week}:daily-life`);
  const purchases = database.prepare("SELECT COUNT(*) AS count FROM transactions WHERE save_id = ? AND week = ? AND type = 'artwork_purchase'").get(saveId, week) as Row;
  if (Number(purchases.count) > 0) {
    const latest = database.prepare("SELECT description, counterparty FROM transactions WHERE save_id = ? AND week = ? AND type = 'artwork_purchase' ORDER BY rowid DESC LIMIT 1").get(saveId, week) as Row | undefined;
    insertLifeEvent(database, saveId, week, Math.floor(random() * 5), 'delivery', 'Nuove opere in galleria', `${latest?.description ?? 'Nuove acquisizioni'} sono state consegnate e affidate al registro di ${latest?.counterparty ?? 'fornitore'}. Da catalogare e collocare in sala.`, null, 'positive');
  }
  const contracts = activeContracts(database, saveId, week);
  for (const contract of contracts.slice(0, 2)) {
    if (random() > 0.45) {
      const key = npcKey('artist', String(contract.artist_id));
      ensureRelationship(database, saveId, 'artist', String(contract.artist_id), String(contract.artist_name), 'Artista in esclusiva');
      insertLifeEvent(database, saveId, week, Math.floor(random() * 6), 'artist', `${contract.artist_name} ti scrive dal suo studio`, 'Ti ha inviato foto dei lavori in corso e chiede un tuo parere prima di proporli al mercato. La vostra esclusiva sta dando frutti.', String(contract.artist_name), 'positive');
      recordMeeting(database, saveId, key, week, 'Scambio di messaggi dal suo studio sull’evoluzione dei lavori.', 1, 1);
    }
  }
  const staff = database.prepare("SELECT id, name, role, morale FROM employees WHERE save_id = ? AND status = 'active' ORDER BY rowid LIMIT 3").all(saveId) as Row[];
  for (const member of staff) {
    ensureRelationship(database, saveId, 'employee', String(member.id), String(member.name), String(member.role));
  }
  if (staff.length > 0 && random() > 0.35) {
    const member = staff[Math.floor(random() * staff.length)];
    const low = Number(member.morale) < 45;
    insertLifeEvent(database, saveId, week, Math.floor(random() * 5), 'staff', low ? `${member.name} sembra meno motivato` : `Briefing di staff con ${member.name}`, low
      ? `${member.name} (${member.role}) ha segnalato stanchezza e carico di lavoro: valutare un colloquio o una redistribuzione dei compiti.`
      : `${member.name} (${member.role}) ha presentato l’aggiornamento settimanale su visite, sala e collezionisti.`, String(member.name), low ? 'negative' : 'neutral');
  }
  if (random() > 0.55) {
    insertLifeEvent(database, saveId, week, Math.floor(random() * 6), 'admin', 'Giornata di gestione ordinaria', 'Catalogazione, corrispondenza con i fornitori e controllo degli spazi: una settimana di normale lavoro di galleria, senza eventi straordinari.', null, 'neutral');
  }
  if (Number(save.reputation_commercial) >= 55 && random() > 0.6) {
    insertLifeEvent(database, saveId, week, Math.floor(random() * 5), 'request', 'Richiesta di informazioni dalla città', 'Una galleria amica ti ha chiesto disponibilità e dettagli sulla tua prossima programmazione espositiva.', null, 'neutral');
  }
}

function generateEmergentEvents(database: DatabaseSync, saveId: string, week: number, reputation: { commercial: number; artistic: number }): void {
  const random = createRandom(`${saveId}:${week}:emergent`);

  if (reputation.commercial >= 50 && random() < 0.34) {
    const candidate = database.prepare(`
      SELECT a.id, a.name FROM artists a WHERE a.save_id = ? AND a.emerging = 1
      AND NOT EXISTS (SELECT 1 FROM artist_contracts c WHERE c.save_id = a.save_id AND c.artist_id = a.id AND c.status = 'active')
      ORDER BY a.potential DESC LIMIT 1
    `).get(saveId) as Row | undefined;
    if (candidate) {
      const key = npcKey('artist', String(candidate.id));
      ensureRelationship(database, saveId, 'artist', String(candidate.id), String(candidate.name), 'Artista emergente da scoprire');
      createAppointment(database, saveId, {
        week, day: 1 + Math.floor(random() * 4), slot: random() > 0.5 ? 'afternoon' : 'morning',
        kind: 'studio_visit', title: `Visita allo studio di ${candidate.name}`, npcKey: key, npcName: String(candidate.name),
        notes: 'L’artista ha chiesto di presentarti i nuovi lavori dal vivo.', createdWeek: week,
      });
      insertLifeEvent(database, saveId, week, Math.floor(random() * 5), 'opportunity', `${candidate.name} cerca un confronto con te`, `${candidate.name}, artista emergente seguito con interesse dalla scena, propone una visita al suo studio. Trovi la proposta in Agenda.`, String(candidate.name), 'positive', true);
    }
  }

  const collectors = listRelationships(database, saveId, 40).filter((item) => item.npcType === 'collector' && item.affinity >= 62);
  if (collectors.length > 0 && random() < 0.3) {
    const collector = collectors[Math.floor(random() * collectors.length)];
    createAppointment(database, saveId, {
      week, day: Math.floor(random() * 5), slot: 'evening', kind: 'private_viewing',
      title: `Visita privata con ${collector.npcName}`, npcKey: collector.npcKey, npcName: collector.npcName,
      notes: 'Vuole vedere da vicino le opere che hai in galleria prima di decidere.', createdWeek: week,
    });
    insertLifeEvent(database, saveId, week, Math.floor(random() * 5), 'opportunity', `${collector.npcName} chiede una visita privata`, 'Un collezionista che ti conosce già vuole vedere le opere in galleria fuori dall’orario pubblico. Trovi la proposta in Agenda.', collector.npcName, 'positive', true);
  }

  if (reputation.artistic >= 55 && random() < 0.22) {
    const key = npcKey('museum', 'loan-request');
    ensureRelationship(database, saveId, 'museum', 'loan-request', 'Ufficio prestiti museali', 'Istituzione museale');
    createAppointment(database, saveId, {
      week, day: 2, slot: 'morning', kind: 'museum_visit', title: 'Incontro per un possibile prestito museale',
      npcKey: key, npcName: 'Ufficio prestiti museali', notes: 'Valutano un’opera della tua collezione per una mostra istituzionale.', createdWeek: week,
    });
    insertLifeEvent(database, saveId, week, 2, 'opportunity', 'Un museo ti contatta per un prestito', 'La reputazione artistica della galleria ha attirato l’attenzione di un istituto: vogliono valutare un’opera in prestito. Trovi l’appuntamento in Agenda.', 'Ufficio prestiti museali', 'positive', true);
  }

  const expiring = activeContracts(database, saveId, week + 4).filter((contract) => Number(contract.end_week) - week <= 4);
  if (expiring.length > 0 && random() < 0.5) {
    const contract = expiring[0];
    const key = npcKey('artist', String(contract.artist_id));
    ensureRelationship(database, saveId, 'artist', String(contract.artist_id), String(contract.artist_name), 'Artista in esclusiva');
    createAppointment(database, saveId, {
      week, day: 3, slot: 'afternoon', kind: 'negotiation', title: `Rinnovo del contratto con ${contract.artist_name}`,
      npcKey: key, npcName: String(contract.artist_name), notes: 'L’esclusiva sta per scadere: l’artista vuole parlare del futuro della collaborazione.', createdWeek: week,
    });
    insertLifeEvent(database, saveId, week, 3, 'relationship', `${contract.artist_name} chiede chiarimenti sul contratto`, 'La vostra esclusiva sta per scadere e l’artista teme che il rapporto si interrompa. È il momento di parlare di rinnovo.', String(contract.artist_name), 'negative', true);
  }
}

export function simulateGalleryLife(database: DatabaseSync, saveId: string, previousWeek: number, week: number, gameDate: string, reputation: { commercial: number; artistic: number }): LifeSales {
  ensureLifeSchema(database);
  ensureInitialRelationships(database, saveId);
  const completed = completeAppointments(database, saveId, previousWeek, week, gameDate);
  generateDailyLife(database, saveId, week);
  generateEmergentEvents(database, saveId, week, reputation);
  return completed;
}

function dayIndexForDate(gameDate: string): number {
  const date = new Date(`${gameDate.slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return 0;
  return (date.getUTCDay() + 6) % 7;
}

export function getGalleryLife(database: DatabaseSync, saveId: string, week: number, gameDate: string): GalleryLife {
  ensureLifeSchema(database);
  ensureInitialRelationships(database, saveId);
  const eventRows = database.prepare('SELECT * FROM life_events WHERE save_id = ? ORDER BY week DESC, day DESC, rowid DESC LIMIT 14').all(saveId) as Row[];
  const appointments = listAppointments(database, saveId, week);
  const pendingCount = Number((database.prepare("SELECT COUNT(*) AS count FROM appointments WHERE save_id = ? AND status = 'proposed'").get(saveId) as Row).count);
  return {
    week,
    gameDate,
    todayLabel: `${DAY_LABELS[dayIndexForDate(gameDate)]} · settimana ${week}`,
    events: eventRows.map(mapLifeEvent),
    appointments,
    pendingCount,
    relationships: listRelationships(database, saveId, 8),
  };
}

function pickLine(random: () => number, lines: string[]): string {
  return lines[Math.floor(random() * lines.length)];
}

export function getConversation(database: DatabaseSync, saveId: string, key: string, week: number): ConversationTurn | null {
  const relationship = getRelationship(database, saveId, key);
  if (!relationship) return null;
  const random = createRandom(`${saveId}:${key}:${week}:conversation`);
  const memory = relationship.meetings === 0
    ? pickLine(random, ['È il nostro primo vero colloquio: mi fa piacere conoscerti.', 'Non ci siamo mai parlati a lungo: raccontami della tua galleria.'])
    : relationship.lastSaleWeek !== null
      ? pickLine(random, [`Dopo l’ultimo acquisto di settimana ${relationship.lastSaleWeek} volevo risentirti: come sta andando la galleria?`, 'Il rapporto nato con quella vendita continua: che novità hai per me?'])
      : pickLine(random, [`Ci siamo già incontrati ${relationship.meetings} ${relationship.meetings === 1 ? 'volta' : 'volte'}: mi fa piacere ritrovarci.`, `L’ultima volta, alla settimana ${relationship.lastMeetingWeek ?? 'scorso'}, avevamo lasciato un buon dialogo.`]);
  const personalityLine = relationship.affinity >= 65
    ? pickLine(random, ['Tra noi c’è ormai confidenza: parlami pure con franchezza.', 'Apprezzo il modo in cui porti avanti la galleria: dimmi cosa bolle in pentola.'])
    : relationship.affinity >= 40
      ? pickLine(random, ['Sto ancora capendo il tuo modo di lavorare: partiamo da qualcosa di concreto.', 'Mi interessa capire che direzione stai dando alla tua programmazione.'])
      : pickLine(random, ['Vorrei capire se la tua galleria fa davvero per me.', 'Non ti conosco abbastanza: convincimi con i fatti.']);
  const options: ConversationOption[] = [
    { id: 'catch_up', label: 'Fare due chiacchiere e ascoltarlo', hint: 'Rafforza il rapporto personale, senza finalità immediate.' },
  ];
  if (relationship.npcType === 'collector') {
    options.push({ id: 'private_viewing', label: 'Proporre una visita privata in galleria', hint: 'Crea un appuntamento da confermare in Agenda.' });
    options.push({ id: 'artwork_talk', label: 'Presentargli un’opera della collezione', hint: 'Può aumentarne l’interesse e la fiducia.' });
  } else if (relationship.npcType === 'artist') {
    options.push({ id: 'studio_visit', label: 'Proporre una visita al suo studio', hint: 'Crea un appuntamento per vedere i nuovi lavori.' });
    options.push({ id: 'artwork_talk', label: 'Discutere dei suoi lavori in corso', hint: 'Approfondisce il rapporto professionale.' });
  } else {
    options.push({ id: 'meeting', label: 'Fissare una riunione di lavoro', hint: 'Crea un appuntamento operativo in Agenda.' });
  }
  options.push({ id: 'business', label: 'Portare il discorso su prezzi e affari', hint: 'Utile ma può raffreddare un rapporto ancora fragile.' });
  return {
    npcKey: key,
    npcName: relationship.npcName,
    npcRole: relationship.subtitle || relationship.npcType,
    message: `${memory} ${personalityLine}`,
    options,
  };
}

export function replyConversation(database: DatabaseSync, saveId: string, key: string, optionId: string, week: number): ConversationReply | null {
  const relationship = getRelationship(database, saveId, key);
  if (!relationship) return null;
  const random = createRandom(`${saveId}:${key}:${week}:${optionId}:reply`);
  const firstName = relationship.npcName.split(' ')[0];
  let message = '';
  let effect = '';
  let appointment: Appointment | null = null;
  let affinityDelta = 0;
  let trustDelta = 0;

  if (optionId === 'catch_up') {
    affinityDelta = 3;
    trustDelta = 1;
    message = pickLine(random, [
      `${firstName} si rilassa: «Finalmente una conversazione senza fretta. La tua galleria mi ricorda perché ho iniziato a collezionare.»`,
      `«Mi fa piacere vederti» dice ${firstName}. «Raccontami chi stai seguendo in questo periodo: mi fido del tuo occhio.»`,
      `${firstName} annuisce. «La costanza è ciò che distingue una galleria dalle altre. Continuiamo a parlarne.»`,
    ]);
    effect = 'Relazione personale rafforzata.';
  } else if (optionId === 'private_viewing' || optionId === 'studio_visit' || optionId === 'meeting') {
    const kind: AppointmentKind = optionId === 'private_viewing' ? 'private_viewing' : optionId === 'studio_visit' ? 'studio_visit' : 'meeting';
    affinityDelta = 4;
    trustDelta = 2;
    appointment = createAppointment(database, saveId, {
      week,
      day: 1 + Math.floor(random() * 5),
      slot: random() > 0.5 ? 'afternoon' : 'evening',
      kind,
      title: optionId === 'private_viewing' ? `Visita privata con ${relationship.npcName}` : optionId === 'studio_visit' ? `Visita allo studio di ${relationship.npcName}` : `Riunione con ${relationship.npcName}`,
      npcKey: key,
      npcName: relationship.npcName,
      notes: 'Appuntamento nato da una conversazione diretta.', status: 'accepted', createdWeek: week,
    });
    message = pickLine(random, [
      `«Volentieri» risponde ${firstName}. «Fissiamo e ne parliamo con calma: sarò puntuale.»`,
      `${firstName} segna l’appuntamento. «Mi fa piacere: ci vediamo e guardiamo le opere senza fretta.»`,
      `«D’accord» dice ${firstName}. «Ti aspetto: porta pure le ultime novità.»`,
    ]);
    effect = 'Nuovo appuntamento creato in Agenda per questa settimana.';
  } else if (optionId === 'artwork_talk') {
    affinityDelta = relationship.npcType === 'collector' ? 4 : 3;
    trustDelta = 2;
    const artwork = database.prepare("SELECT title FROM artworks WHERE save_id = ? AND owner = 'player' ORDER BY current_value DESC LIMIT 1").get(saveId) as Row | undefined;
    message = artwork
      ? pickLine(random, [
          `Parlate di «${artwork.title}». ${firstName} osserva a lungo: «È il tipo di lavoro che può dare identità a una collezione.»`,
          `${firstName} ascolta con attenzione la storia dell’opera e chiede provenienza e condizioni. «I dettagli contano quanto l’immagine.»`,
        ])
      : `${firstName} ti ascolta parlare dei lavori in galleria e promette di passare a vederli.`;
    effect = 'Interesse per le opere aumentato.';
    insertLifeEvent(database, saveId, week, Math.floor(random() * 6), 'conversation', `Conversazione su un’opera con ${relationship.npcName}`, message, relationship.npcName, 'positive');
  } else if (optionId === 'business') {
    if (relationship.affinity >= 60) {
      affinityDelta = 1;
      trustDelta = 2;
      message = pickLine(random, [
        `${firstName} apprezza la concretezza: «Parliamo di numeri quando vuoi, ma non dimenticare le persone.»`,
        `«Sui prezzi sono aperto al dialogo» dice ${firstName}. «Ma voglio capire anche il progetto culturale dietro.»`,
      ]);
      effect = 'Trattativa aperta: fiducia aumentata.';
    } else {
      affinityDelta = -4;
      trustDelta = -1;
      message = pickLine(random, [
        `${firstName} si irrigidisce: «Preferisco parli d’arte prima di prezzi. Non siamo ancora a quel punto.»`,
        `«Andiamo piano con gli affari» risponde ${firstName}. «Devi prima dimostrare cosa sai fare in galleria.»`,
      ]);
      effect = 'Il rapporto si è raffreddato: troppa fretta sugli affari.';
    }
  } else {
    return null;
  }
  const updated = recordMeeting(database, saveId, key, week, `Conversazione: ${optionId}. ${effect}`, affinityDelta, trustDelta);
  return { message, effect, relationship: updated, appointment };
}

export function appointmentSlotLabel(slot: AppointmentSlot): string {
  return SLOT_LABELS[slot];
}

export function appointmentDayLabel(day: number): string {
  return DAY_LABELS[((day % 7) + 7) % 7];
}

export { DAY_LABELS, SLOT_LABELS };
