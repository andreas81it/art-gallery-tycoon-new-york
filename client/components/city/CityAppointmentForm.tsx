import { useState } from 'react';
import { CalendarPlus, Check } from 'lucide-react';
import type { Appointment, AppointmentSlot } from '../../../shared/types';
import { api } from '../../lib/api';
import type { CityDestinationExperienceProps } from './experience-shared';

const DAY_LABELS = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

export function CityAppointmentForm({ saveId, destination, dashboard, onDashboard, notify, navigate, npcName }: Pick<CityDestinationExperienceProps, 'saveId' | 'destination' | 'dashboard' | 'onDashboard' | 'notify' | 'navigate'> & { npcName?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [week, setWeek] = useState(dashboard.save.week);
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState<AppointmentSlot>('afternoon');
  const [created, setCreated] = useState<Appointment | null>(null);
  const kind = destination.experience?.appointmentKind;

  if (!kind) return null;

  async function create() {
    setBusy(true);
    try {
      const appointment = await api.createAppointment(saveId, {
        week,
        day,
        slot,
        kind: kind!,
        title: `${destination.experience?.entryLabel ?? 'Appuntamento'} · ${destination.name}`.slice(0, 120),
        npcKey: destination.experience?.npcKey ?? null,
        npcName: npcName ?? destination.experience?.npcKey ?? '',
        notes: `Destinazione: ${destination.name}. ${destination.description}`.slice(0, 500),
        destination,
      });
      setCreated(appointment);
      setOpen(false);
      onDashboard(await api.dashboard(saveId));
      notify(`Appuntamento registrato in agenda per ${destination.name}.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Appuntamento non registrato', 'error');
    } finally {
      setBusy(false);
    }
  }

  return <section className="city-experience-appointment">
    <header><div><span className="eyebrow">INTEGRAZIONE AGENDA</span><h4>Organizza la prossima visita</h4></div><CalendarPlus size={18} /></header>
    {created ? <div className="city-appointment-created"><Check size={16} /><span>Appuntamento creato per la settimana {created.week + 1}.</span><button className="text-button" onClick={() => navigate('agenda')}>Apri l’agenda →</button></div> : <>
      {!open ? <button className="button button-outline button-full" onClick={() => setOpen(true)}><CalendarPlus size={15} /> Pianifica in agenda</button> : <div className="city-appointment-form">
        <label>Settimana<input type="number" min={dashboard.save.week} max={dashboard.save.week + 8} value={week} onChange={(event) => setWeek(Number(event.target.value))} /></label>
        <label>Giorno<select value={day} onChange={(event) => setDay(Number(event.target.value))}>{DAY_LABELS.map((label, index) => <option key={label} value={index}>{label}</option>)}</select></label>
        <label>Fascia<select value={slot} onChange={(event) => setSlot(event.target.value as AppointmentSlot)}><option value="morning">Mattina</option><option value="afternoon">Pomeriggio</option><option value="evening">Sera</option></select></label>
        <div><button className="button button-primary" disabled={busy} onClick={() => void create()}>{busy ? 'Salvataggio…' : 'Conferma appuntamento'}</button><button className="button button-ghost" disabled={busy} onClick={() => setOpen(false)}>Annulla</button></div>
      </div>}
    </>}
  </section>;
}
