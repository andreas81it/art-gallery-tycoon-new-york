import type { AppointmentKind, AppointmentSlot, AppointmentStatus } from '../../shared/types';

export const DAY_LABELS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
export const DAY_SHORT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export const SLOT_LABELS: Record<AppointmentSlot, string> = {
  morning: 'Mattina',
  afternoon: 'Pomeriggio',
  evening: 'Sera',
};

export const SLOT_HINTS: Record<AppointmentSlot, string> = {
  morning: '09:00 – 13:00',
  afternoon: '14:00 – 18:00',
  evening: '18:00 – 21:00',
};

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

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  proposed: 'Proposta da accettare',
  accepted: 'Confermato',
  declined: 'Rifiutato',
  delegated: 'Delegato',
  done: 'Concluso',
  expired: 'Scaduto',
};

export const NPC_TYPE_LABELS: Record<string, string> = {
  collector: 'Collezionista',
  artist: 'Artista',
  employee: 'Team',
  museum: 'Istituzione',
  critic: 'Critico',
  dealer: 'Dealer',
};
