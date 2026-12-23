import type { DatabaseSync } from 'node:sqlite';
import type {
  Employee,
  GalleryInstallation,
  InstallationDefinition,
  InstallationResponse,
  StaffResponse,
} from '../shared/types.js';
import { createRandom, roundMoney } from '../shared/rng.js';
import { FIRST_NAMES, LAST_NAMES } from './content.js';
import type { Row } from './db.js';

export const EMPLOYEE_ROLES = [
  'Gallery Manager', 'Curatore', 'Art Advisor', 'Art Dealer', 'Sales Manager',
  'Marketing Manager', 'Social Media Manager', 'Registrar', 'Restauratore',
  'Responsabile sicurezza', 'Amministrativo', 'Assistente',
] as const;

export const INSTALLATION_CATALOG: InstallationDefinition[] = [
  { key: 'cafe', name: 'Caffè letterario', kind: 'area', description: 'Area di accoglienza per visite, presentazioni e incontri con i collezionisti.', cost: 18000, monthlyCost: 1200, effectLabel: 'Servizi settimanali e maggiore permanenza dei visitatori', theftReduction: 0, damageReduction: 0, salesBonus: 0.03, serviceWeekly: 950, reputationBonus: 0.08, restorationDiscount: 0, width: 3.2, depth: 2.2, height: 2.4, capacityCost: 1 },
  { key: 'vip-lounge', name: 'Salotto VIP', kind: 'area', description: 'Spazio riservato a trattative private e collezionisti internazionali.', cost: 26000, monthlyCost: 1800, effectLabel: 'Bonus vendite e reputazione commerciale', theftReduction: 0.03, damageReduction: 0, salesBonus: 0.05, serviceWeekly: 1450, reputationBonus: 0.12, restorationDiscount: 0, width: 3.0, depth: 2.5, height: 2.2, capacityCost: 1 },
  { key: 'alarm', name: 'Antifurto e controllo accessi', kind: 'security', description: 'Sensori, allarmi e registri degli accessi collegati al piano di sicurezza.', cost: 12000, monthlyCost: 450, effectLabel: 'Riduce sensibilmente il rischio di furto', theftReduction: 0.28, damageReduction: 0.03, salesBonus: 0, serviceWeekly: 0, reputationBonus: 0, restorationDiscount: 0, width: 0.5, depth: 0.25, height: 1.8, capacityCost: 0 },
  { key: 'cctv', name: 'Videosorveglianza', kind: 'security', description: 'Telecamere per sale, accessi e deposito con monitoraggio delle attività.', cost: 15000, monthlyCost: 600, effectLabel: 'Riduce furti e favorisce il recupero', theftReduction: 0.24, damageReduction: 0.02, salesBonus: 0, serviceWeekly: 0, reputationBonus: 0.03, restorationDiscount: 0, width: 0.4, depth: 0.3, height: 1.6, capacityCost: 0 },
  { key: 'fire-protection', name: 'Protezione antincendio', kind: 'security', description: 'Rilevatori, estintori e procedure di protezione delle opere.', cost: 10000, monthlyCost: 350, effectLabel: 'Riduce il rischio di danni gravi', theftReduction: 0.04, damageReduction: 0.25, salesBonus: 0, serviceWeekly: 0, reputationBonus: 0.04, restorationDiscount: 0, width: 0.7, depth: 0.4, height: 1.5, capacityCost: 0 },
  { key: 'climate', name: 'Controllo temperatura e umidità', kind: 'conservation', description: 'Stabilizzazione micrometrica per sale espositive e deposito.', cost: 17000, monthlyCost: 700, effectLabel: 'Riduce i danni da cause conservative', theftReduction: 0, damageReduction: 0.35, salesBonus: 0, serviceWeekly: 0, reputationBonus: 0.06, restorationDiscount: 0.05, width: 1.4, depth: 0.8, height: 1.8, capacityCost: 1 },
  { key: 'uv-filter', name: 'Filtrazione UV', kind: 'conservation', description: 'Schermi e filtri per limitare il degrado causato dalla luce.', cost: 8000, monthlyCost: 250, effectLabel: 'Riduce il degrado di opere sensibili', theftReduction: 0, damageReduction: 0.18, salesBonus: 0, serviceWeekly: 0, reputationBonus: 0.03, restorationDiscount: 0, width: 0.6, depth: 0.3, height: 2.0, capacityCost: 0 },
  { key: 'restoration-lab', name: 'Laboratorio di restauro', kind: 'conservation', description: 'Banco di restauro, strumentazione e area tecnica dedicata.', cost: 32000, monthlyCost: 1100, effectLabel: 'Sconto sui restauri e minore rischio conservativo', theftReduction: 0.02, damageReduction: 0.1, salesBonus: 0, serviceWeekly: 0, reputationBonus: 0.08, restorationDiscount: 0.35, width: 3.0, depth: 1.6, height: 2.2, capacityCost: 2 },
  { key: 'special-lights', name: 'Luci museali speciali', kind: 'lighting', description: 'Illuminazione regolabile a basso UV con scenari per ogni opera.', cost: 9000, monthlyCost: 300, effectLabel: 'Valorizza allestimento e probabilità di vendita', theftReduction: 0, damageReduction: 0.04, salesBonus: 0.04, serviceWeekly: 0, reputationBonus: 0.06, restorationDiscount: 0, width: 0.5, depth: 0.5, height: 2.4, capacityCost: 0 },
  { key: 'media-screens', name: 'Schermi e area multimedia', kind: 'media', description: 'Schermi per didascalie, video, archivio digitale e visite interattive.', cost: 14000, monthlyCost: 450, effectLabel: 'Servizi digitali e maggiore interesse del pubblico', theftReduction: 0, damageReduction: 0, salesBonus: 0.06, serviceWeekly: 520, reputationBonus: 0.07, restorationDiscount: 0, width: 2.2, depth: 0.35, height: 1.8, capacityCost: 1 },
  { key: 'filodiffusione', name: 'Filodiffusione', kind: 'media', description: 'Impianto audio distribuito per diffondere la colonna sonora scelta nelle sale della sede.', cost: 4800, monthlyCost: 180, effectLabel: 'Musica di sottofondo personalizzabile per genere in ogni galleria', theftReduction: 0, damageReduction: 0, salesBonus: 0.01, serviceWeekly: 0, reputationBonus: 0.04, restorationDiscount: 0, width: 0.9, depth: 0.35, height: 1.5, capacityCost: 0 },
  { key: 'archive', name: 'Archivio documentale protetto', kind: 'conservation', description: 'Armadi e protocolli per certificati, provenienza e documentazione.', cost: 16000, monthlyCost: 400, effectLabel: 'Protezione documentale e conservazione preventiva', theftReduction: 0.05, damageReduction: 0.12, salesBonus: 0.01, serviceWeekly: 0, reputationBonus: 0.05, restorationDiscount: 0.08, width: 1.6, depth: 0.8, height: 2.0, capacityCost: 1 },
  { key: 'event-space', name: 'Spazio eventi modulare', kind: 'area', description: 'Allestimento flessibile per vernissage, cene e presentazioni.', cost: 22000, monthlyCost: 1350, effectLabel: 'Ricavi da eventi e reputazione artistica', theftReduction: 0, damageReduction: 0, salesBonus: 0.035, serviceWeekly: 1200, reputationBonus: 0.1, restorationDiscount: 0, width: 4.0, depth: 3.0, height: 2.5, capacityCost: 2 },
];

export function mapEmployee(row: Row): Employee {
  return {
    id: String(row.id),
    name: String(row.name),
    role: String(row.role),
    biography: String(row.biography),
    experience: Number(row.experience),
    skill: Number(row.skill),
    reliability: Number(row.reliability),
    salary: Number(row.salary),
    hiringCost: Number(row.hiring_cost),
    morale: Number(row.morale),
    status: row.status as Employee['status'],
    hiredWeek: row.hired_week === null ? null : Number(row.hired_week),
  };
}

export function mapInstallation(row: Row): GalleryInstallation {
  const definition = INSTALLATION_CATALOG.find((item) => item.key === row.catalog_key);
  if (!definition) throw new Error(`Installazione sconosciuta: ${row.catalog_key}`);
  return {
    ...definition,
    id: String(row.id),
    playerPropertyId: String(row.player_property_id),
    installedWeek: Number(row.installed_week),
    active: Boolean(row.active),
    floorId: row.floor_id === null ? null : String(row.floor_id),
    roomId: row.room_id === null ? null : String(row.room_id),
    floorLevel: row.floor_level === null || row.floor_level === undefined ? null : Number(row.floor_level),
    roomName: row.room_name === null || row.room_name === undefined ? null : String(row.room_name),
    x: Number(row.x ?? 0),
    z: Number(row.z ?? 0),
  };
}

function ensureCandidates(database: DatabaseSync, saveId: string): void {
  const existing = database.prepare('SELECT COUNT(*) AS count FROM employees WHERE save_id = ?').get(saveId) as Row;
  if (Number(existing.count) > 0) return;
  const save = database.prepare('SELECT * FROM saves WHERE id = ?').get(saveId) as Row;
  const statement = database.prepare(`
    INSERT INTO employees (
      id, save_id, name, role, biography, experience, skill, reliability,
      salary, hiring_cost, morale, status, created_week
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'candidate', ?)
  `);
  for (let index = 0; index < EMPLOYEE_ROLES.length * 2; index += 1) {
    const random = createRandom(`${save.seed}:staff-candidate:${index}`);
    const role = EMPLOYEE_ROLES[index % EMPLOYEE_ROLES.length];
    const name = `${FIRST_NAMES[(index * 3 + 7) % FIRST_NAMES.length]} ${LAST_NAMES[(index * 5 + 11) % LAST_NAMES.length]}`;
    const experience = Math.floor(2 + random() * 24);
    const skill = Math.round(38 + random() * 58);
    const reliability = Math.round(55 + random() * 45);
    const salary = roundMoney(1500 + skill * 24 + experience * 32 + random() * 900);
    const biography = `${name} è un profilo professionale immaginario con ${experience} anni di esperienza come ${role}. Competenze, affidabilità e motivazione influenzano le operazioni simulate della galleria.`;
    statement.run(
      `${saveId}-employee-${index}`, saveId, name, role, biography, experience, skill,
      reliability, salary, roundMoney(salary * 0.6), Math.round(62 + random() * 38), Number(save.week),
    );
  }
}

export function getStaff(database: DatabaseSync, saveId: string): StaffResponse {
  ensureCandidates(database, saveId);
  const rows = database.prepare('SELECT * FROM employees WHERE save_id = ? ORDER BY status, role, skill DESC, name').all(saveId) as Row[];
  const mapped = rows.map(mapEmployee);
  return {
    candidates: mapped.filter((employee) => employee.status === 'candidate'),
    employees: mapped.filter((employee) => employee.status === 'active'),
  };
}

export function getInstallations(database: DatabaseSync, saveId: string): InstallationResponse {
  const rows = database.prepare(`
    SELECT i.*, f.level AS floor_level, r.name AS room_name FROM gallery_installations i
    LEFT JOIN gallery_floors f ON f.id = i.floor_id
    LEFT JOIN gallery_rooms r ON r.id = i.room_id
    WHERE i.save_id = ? ORDER BY i.installed_week, i.name
  `).all(saveId) as Row[];
  return { catalog: INSTALLATION_CATALOG, installed: rows.map(mapInstallation) };
}

export function scheduleFromRow(row: Row): { openDays: number[]; openTime: string; closeTime: string; ticketPrice: number } {
  const openDays = String(row.open_days ?? '1,2,3,4,5').split(',').map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  return {
    openDays: openDays.length > 0 ? openDays : [1, 2, 3, 4, 5],
    openTime: String(row.open_time ?? '10:00'),
    closeTime: String(row.close_time ?? '18:00'),
    ticketPrice: Number(row.ticket_price ?? 0),
  };
}

export function openHoursPerWeek(openDays: number[], openTime: string, closeTime: string): number {
  const minutes = (time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
  };
  const dailyHours = Math.max(0, minutes(closeTime) - minutes(openTime)) / 60;
  return Math.round(openDays.length * dailyHours * 100) / 100;
}

export interface OperationalEffects {
  salesBonus: number;
  theftReduction: number;
  damageReduction: number;
  restorationDiscount: number;
  serviceWeekly: number;
  reputationBonus: number;
  monthlySalaries: number;
  monthlyInstallations: number;
  openHoursWeekly: number;
  operatingMultiplier: number;
  staffingMultiplier: number;
}

export function getOperationalEffects(database: DatabaseSync, saveId: string): OperationalEffects {
  const effects: OperationalEffects = {
    salesBonus: 0,
    theftReduction: 0,
    damageReduction: 0,
    restorationDiscount: 0,
    serviceWeekly: 0,
    reputationBonus: 0,
    monthlySalaries: 0,
    monthlyInstallations: 0,
    openHoursWeekly: 40,
    operatingMultiplier: 1,
    staffingMultiplier: 1,
  };
  const employees = database.prepare("SELECT * FROM employees WHERE save_id = ? AND status = 'active'").all(saveId) as Row[];
  for (const employee of employees) {
    const effectiveness = Number(employee.skill) / 100 * (0.55 + Number(employee.morale) / 220);
    effects.monthlySalaries += Number(employee.salary);
    switch (employee.role) {
      case 'Gallery Manager':
        effects.salesBonus += effectiveness * 0.018;
        effects.theftReduction += effectiveness * 0.05;
        effects.serviceWeekly += 180 * effectiveness;
        break;
      case 'Curatore':
        effects.salesBonus += effectiveness * 0.012;
        effects.reputationBonus += effectiveness * 0.09;
        break;
      case 'Art Advisor':
      case 'Art Dealer':
        effects.salesBonus += effectiveness * 0.032;
        break;
      case 'Sales Manager':
        effects.salesBonus += effectiveness * 0.038;
        break;
      case 'Marketing Manager':
      case 'Social Media Manager':
        effects.salesBonus += effectiveness * 0.018;
        effects.serviceWeekly += 240 * effectiveness;
        effects.reputationBonus += effectiveness * 0.04;
        break;
      case 'Registrar':
        effects.damageReduction += effectiveness * 0.24;
        break;
      case 'Restauratore':
        effects.damageReduction += effectiveness * 0.12;
        effects.restorationDiscount += effectiveness * 0.25;
        break;
      case 'Responsabile sicurezza':
        effects.theftReduction += effectiveness * 0.35 * (Number(employee.reliability) / 100);
        break;
      case 'Amministrativo':
        effects.reputationBonus += effectiveness * 0.025;
        break;
      case 'Assistente':
        effects.damageReduction += effectiveness * 0.05;
        effects.serviceWeekly += 150 * effectiveness;
        break;
    }
  }
  const installations = database.prepare('SELECT * FROM gallery_installations WHERE save_id = ? AND active = 1 AND room_id IS NOT NULL').all(saveId) as Row[];
  for (const row of installations) {
    const definition = INSTALLATION_CATALOG.find((item) => item.key === row.catalog_key);
    if (!definition) continue;
    effects.salesBonus += definition.salesBonus;
    effects.theftReduction += definition.theftReduction;
    effects.damageReduction += definition.damageReduction;
    effects.restorationDiscount += definition.restorationDiscount;
    effects.serviceWeekly += definition.serviceWeekly;
    effects.reputationBonus += definition.reputationBonus;
    effects.monthlyInstallations += Number(row.monthly_cost);
  }
  const properties = database.prepare('SELECT * FROM player_properties WHERE save_id = ?').all(saveId) as Row[];
  if (properties.length > 0) {
    const totalHours = properties.reduce((total, row) => {
      const schedule = scheduleFromRow(row);
      return total + openHoursPerWeek(schedule.openDays, schedule.openTime, schedule.closeTime);
    }, 0);
    effects.openHoursWeekly = Math.round(totalHours / properties.length * 100) / 100;
  }
  effects.operatingMultiplier = Math.min(2.5, Math.max(0.25, effects.openHoursWeekly / 40));
  effects.staffingMultiplier = Math.min(1.8, Math.max(0.55, 0.55 + 0.45 * effects.openHoursWeekly / 40));
  effects.monthlySalaries *= effects.staffingMultiplier;
  effects.serviceWeekly *= effects.operatingMultiplier;
  effects.salesBonus = Math.min(0.35, effects.salesBonus);
  effects.theftReduction = Math.min(0.88, effects.theftReduction);
  effects.damageReduction = Math.min(0.85, effects.damageReduction);
  effects.restorationDiscount = Math.min(0.65, effects.restorationDiscount);
  effects.serviceWeekly = roundMoney(effects.serviceWeekly);
  effects.monthlySalaries = roundMoney(effects.monthlySalaries);
  effects.monthlyInstallations = roundMoney(effects.monthlyInstallations);
  return effects;
}

export function getSecurityScore(database: DatabaseSync, saveId: string): number {
  const effects = getOperationalEffects(database, saveId);
  const cctv = database.prepare("SELECT COUNT(*) AS count FROM gallery_installations WHERE save_id = ? AND active = 1 AND room_id IS NOT NULL AND catalog_key = 'cctv'").get(saveId) as Row;
  const recoveryBonus = Number(cctv.count) > 0 ? 8 : 0;
  return Math.round(Math.min(100, effects.theftReduction * 100 + recoveryBonus));
}
