import { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, MapPin, Navigation, UserCheck, X } from 'lucide-react';
import type { CityDestination } from '../../shared/city';
import type { Appointment, AppointmentKind, AppointmentSlot, Employee, Relationship } from '../../shared/types';
import { api } from '../lib/api';
import type { GamePageProps } from '../lib/page';
import { cx } from '../lib/format';
import { APPOINTMENT_KIND_LABELS, APPOINTMENT_STATUS_LABELS, DAY_LABELS, DAY_SHORT, SLOT_HINTS, SLOT_LABELS } from '../lib/life';
import { EmptyState, LoadingBlock, Modal } from './ui';
import { AppointmentDestinationPicker } from './city/AppointmentDestinationPicker';
import { requestCityTrip } from '../lib/city/trip-request';

const SLOTS: AppointmentSlot[] = ['morning', 'afternoon', 'evening'];
const KINDS = Object.keys(APPOINTMENT_KIND_LABELS) as AppointmentKind[];
const TRAVEL_LABELS: Record<Appointment['travelStatus'], string> = {
  not_requested: 'Trasporto non richiesto',
  booked: 'Trasporto prenotato',
  in_progress: 'Viaggio in corso',
  arrived: 'Destinazione raggiunta',
};

export function AgendaPage({ dashboard, refresh, notify, navigate }: GamePageProps) {
  const saveId = dashboard.save.id;
  const currentWeek = dashboard.save.week;
  const [week, setWeek] = useState(currentWeek);
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  const [staff, setStaff] = useState<Employee[]>([]);
  const [people, setPeople] = useState<Relationship[]>([]);
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [delegateTo, setDelegateTo] = useState('');
  const [destinationDraft, setDestinationDraft] = useState<CityDestination | null>(null);
  const [reschedule, setReschedule] = useState({ day: 0, slot: 'morning' as AppointmentSlot, week: currentWeek });
  const [form, setForm] = useState({ title: '', kind: 'meeting' as AppointmentKind, day: 0, slot: 'morning' as AppointmentSlot, npcKey: '', notes: '', destination: null as CityDestination | null });

  const load = useCallback(async () => {
    const [items, staffResponse, relationships] = await Promise.all([
      api.appointments(saveId, week),
      api.staff(saveId),
      api.relationships(saveId),
    ]);
    setAppointments(items);
    setStaff(staffResponse.employees);
    setPeople(relationships);
  }, [saveId, week]);

  useEffect(() => {
    setAppointments(null);
    load().catch((reason) => notify(reason instanceof Error ? reason.message : 'Agenda non disponibile', 'error'));
  }, [load, notify]);

  useEffect(() => {
    if (week !== currentWeek) setWeek(currentWeek);
  }, [currentWeek, week]);

  async function run(action: () => Promise<unknown>, message: string, closeModal = true) {
    setBusy(true);
    try {
      await action();
      await Promise.all([load(), refresh()]);
      if (closeModal) setSelected(null);
      notify(message);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Operazione non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  function openDetail(appointment: Appointment) {
    setSelected(appointment);
    setDestinationDraft(appointment.destination);
    setDelegateTo('');
    setReschedule({ day: appointment.day, slot: appointment.slot, week: appointment.week });
  }

  async function create() {
    const person = people.find((item) => item.npcKey === form.npcKey);
    await run(() => api.createAppointment(saveId, {
      week,
      day: form.day,
      slot: form.slot,
      kind: form.kind,
      title: form.title,
      npcKey: person?.npcKey ?? null,
      npcName: person?.npcName ?? '',
      notes: form.notes,
      destination: form.destination,
    }), 'Appuntamento aggiunto all’agenda', false);
    setShowCreate(false);
    setForm({ title: '', kind: 'meeting', day: 0, slot: 'morning', npcKey: '', notes: '', destination: null });
  }

  const editable = selected && (selected.status === 'proposed' || selected.status === 'accepted' || selected.status === 'delegated');

  return (
    <div className="agenda-page">
      <section className="panel agenda-toolbar">
        <div className="agenda-week-nav">
          <button className="icon-button" disabled={week <= 0 || busy} onClick={() => setWeek((value) => value - 1)} aria-label="Settimana precedente"><ChevronLeft size={18} /></button>
          <div><span className="eyebrow">SETTIMANA {week}{week === currentWeek ? ' · CORRENTE' : week > currentWeek ? ' · FUTURA' : ' · ARCHIVIO'}</span><h3>{week === currentWeek ? 'La settimana che stai vivendo' : week > currentWeek ? 'Programmazione futura' : 'Settimane trascorse'}</h3></div>
          <button className="icon-button" disabled={week >= currentWeek + 8 || busy} onClick={() => setWeek((value) => value + 1)} aria-label="Settimana successiva"><ChevronRight size={18} /></button>
        </div>
        <div className="agenda-toolbar-actions">
          <p>Gli appuntamenti confermati si svolgono quando fai avanzare il mondo. Le proposte non accettate scadono a fine settimana; puoi delegare al tuo staff.</p>
          <button className="button button-primary" onClick={() => setShowCreate((value) => !value)}><CalendarPlus size={16} /> Nuovo appuntamento</button>
        </div>
      </section>

      {showCreate && (
        <section className="panel agenda-create">
          <header className="panel-header"><div><span className="eyebrow">NUOVO IMPEGNO</span><h3>Scrivi un appuntamento in agenda</h3></div></header>
          <div className="agenda-create-grid">
            <label>Titolo<input value={form.title} maxLength={120} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Es. Visita allo studio di…" /></label>
            <label>Tipologia<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as AppointmentKind })}>{KINDS.map((kind) => <option key={kind} value={kind}>{APPOINTMENT_KIND_LABELS[kind]}</option>)}</select></label>
            <label>Persona (facoltativo)<select value={form.npcKey} onChange={(event) => setForm({ ...form, npcKey: event.target.value })}><option value="">Nessuna persona collegata</option>{people.map((person) => <option key={person.npcKey} value={person.npcKey}>{person.npcName} · {person.subtitle}</option>)}</select></label>
            <label>Giorno<select value={form.day} onChange={(event) => setForm({ ...form, day: Number(event.target.value) })}>{DAY_LABELS.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label>
            <label>Fascia oraria<select value={form.slot} onChange={(event) => setForm({ ...form, slot: event.target.value as AppointmentSlot })}>{SLOTS.map((slot) => <option key={slot} value={slot}>{SLOT_LABELS[slot]} · {SLOT_HINTS[slot]}</option>)}</select></label>
            <label>Note<input value={form.notes} maxLength={500} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Contesto, obiettivi, appunti" /></label>
          </div>
          <div className="agenda-destination-field"><span className="eyebrow">SPOSTAMENTO · FACOLTATIVO</span><AppointmentDestinationPicker saveId={saveId} value={form.destination} disabled={busy} onChange={(destination) => setForm({ ...form, destination })} /></div>
          <div className="modal-actions">
            <button className="button button-ghost" onClick={() => setShowCreate(false)}>Annulla</button>
            <button className="button button-primary" disabled={busy || form.title.trim().length < 3} onClick={() => create()}>Salva in agenda · settimana {week}</button>
          </div>
        </section>
      )}

      {appointments === null ? <LoadingBlock label="Apertura dell’agenda" /> : (
        <section className="panel agenda-board">
          <div className="agenda-grid">
            <div className="agenda-head-row">
              <div className="agenda-corner" />
              {DAY_LABELS.map((day, index) => <div key={day} className="agenda-day-head"><strong>{DAY_SHORT[index]}</strong><span>{day}</span></div>)}
            </div>
            {SLOTS.map((slot) => (
              <div key={slot} className="agenda-row">
                <div className="agenda-slot-label"><strong>{SLOT_LABELS[slot]}</strong><span>{SLOT_HINTS[slot]}</span></div>
                {DAY_LABELS.map((day, dayIndex) => {
                  const items = appointments.filter((appointment) => appointment.day === dayIndex && appointment.slot === slot);
                  return (
                    <div key={day} className={cx('agenda-cell', items.length > 0 && 'filled')}>
                      {items.map((appointment) => (
                        <button key={appointment.id} className={cx('agenda-card', `status-${appointment.status}`)} onClick={() => openDetail(appointment)}>
                          <span className="agenda-card-kind">{APPOINTMENT_KIND_LABELS[appointment.kind]}</span>
                          <strong>{appointment.title}</strong>
                          {appointment.npcName && <small>{appointment.npcName}</small>}
                          <span className={cx('status-badge', appointment.status)}>{APPOINTMENT_STATUS_LABELS[appointment.status]}</span>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {appointments.length === 0 && <EmptyState title="Settimana libera" description="Nessun appuntamento in questa settimana: programmane uno oppure fai avanzare il mondo per ricevere proposte da artisti, collezionisti e istituzioni." />}
        </section>
      )}

      {selected && (
        <Modal title={selected.title} eyebrow={`${APPOINTMENT_KIND_LABELS[selected.kind]} · settimana ${selected.week}`} onClose={() => setSelected(null)} locked={busy}>
          <div className="appointment-detail">
            <div className="appointment-detail-meta">
              <span><Clock size={14} /> {DAY_LABELS[selected.day]} · {SLOT_LABELS[selected.slot]} ({SLOT_HINTS[selected.slot]})</span>
              <span className={cx('status-badge', selected.status)}>{APPOINTMENT_STATUS_LABELS[selected.status]}</span>
            </div>
            {selected.npcName && <p className="appointment-person">Con <strong>{selected.npcName}</strong></p>}
            {selected.notes && <p className="appointment-notes">{selected.notes}</p>}
            {selected.delegatedName && <p className="appointment-notes">Delegato a <strong>{selected.delegatedName}</strong>: la qualità del dipendente influenza l’esito.</p>}
            {selected.outcome && <div className="appointment-outcome"><span className="eyebrow">ESITO</span><p>{selected.outcome}</p></div>}

            <div className="appointment-travel">
              <span className="eyebrow">DESTINAZIONE E TRASPORTO</span>
              {selected.destination ? <p className="appointment-destination-selected"><MapPin size={14} /><span><strong>{selected.destination.name}</strong><small>{selected.destination.address || selected.destination.kindLabel} · {selected.destination.districtId}</small></span></p> : <p>Nessun luogo cittadino associato. Puoi selezionarne uno qui sotto.</p>}
              <span className={cx('status-badge', selected.travelStatus === 'arrived' && 'accepted')}>{TRAVEL_LABELS[selected.travelStatus]}</span>
              {selected.status === 'accepted' && selected.destination && selected.travelStatus !== 'arrived' && <button className="button button-primary button-full" disabled={busy} onClick={() => { requestCityTrip({ appointmentId: selected.id, destination: selected.destination! }); setSelected(null); navigate('map'); }}><Navigation size={15} /> Pianifica il viaggio in città</button>}
              {selected.travelStatus === 'arrived' && <p className="appointment-arrived-note"><Check size={14} /> Arrivo registrato. L’esito professionale resta collegato alla normale simulazione dell’appuntamento.</p>}
            </div>

            {(selected.status === 'proposed' || selected.status === 'accepted') && <div className="appointment-destination-edit"><AppointmentDestinationPicker saveId={saveId} value={destinationDraft} disabled={busy} onChange={setDestinationDraft} /><button className="button button-outline button-full" disabled={busy} onClick={() => run(() => api.updateAppointmentDestination(saveId, selected.id, destinationDraft), 'Destinazione dell’appuntamento aggiornata')}>Salva destinazione</button></div>}

            {editable && (
              <>
                <div className="appointment-actions">
                  {selected.status === 'proposed' && <>
                    <button className="button button-primary" disabled={busy} onClick={() => run(() => api.updateAppointmentStatus(saveId, selected.id, 'accepted'), 'Appuntamento confermato')}><Check size={15} /> Accetta</button>
                    <button className="button button-ghost" disabled={busy} onClick={() => run(() => api.updateAppointmentStatus(saveId, selected.id, 'declined'), 'Proposta rifiutata')}><X size={15} /> Rifiuta</button>
                  </>}
                  {selected.status === 'delegated' && <button className="button button-outline" disabled={busy} onClick={() => run(() => api.updateAppointmentStatus(saveId, selected.id, 'accepted'), 'Appuntamento ripreso in mano')}>Riprendi in mano</button>}
                </div>

                {staff.length > 0 && selected.status !== 'delegated' && (
                  <div className="appointment-delegate">
                    <label>Delega a un dipendente<select value={delegateTo} onChange={(event) => setDelegateTo(event.target.value)}><option value="">Seleziona…</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.role} · abilità {Math.round(member.skill)}</option>)}</select></label>
                    <button className="button button-outline" disabled={busy || !delegateTo} onClick={() => run(() => api.updateAppointmentStatus(saveId, selected.id, 'delegated', delegateTo), 'Appuntamento delegato')}><UserCheck size={15} /> Delega</button>
                  </div>
                )}

                <div className="appointment-reschedule">
                  <span className="eyebrow">RIPROGRAMMA</span>
                  <div>
                    <label>Giorno<select value={reschedule.day} onChange={(event) => setReschedule({ ...reschedule, day: Number(event.target.value) })}>{DAY_LABELS.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label>
                    <label>Fascia<select value={reschedule.slot} onChange={(event) => setReschedule({ ...reschedule, slot: event.target.value as AppointmentSlot })}>{SLOTS.map((slot) => <option key={slot} value={slot}>{SLOT_LABELS[slot]}</option>)}</select></label>
                    <label>Settimana<select value={reschedule.week} onChange={(event) => setReschedule({ ...reschedule, week: Number(event.target.value) })}>{Array.from({ length: 9 }, (_, index) => currentWeek + index).map((value) => <option key={value} value={value}>Settimana {value}</option>)}</select></label>
                    <button className="button button-outline" disabled={busy} onClick={() => run(() => api.rescheduleAppointment(saveId, selected.id, reschedule), 'Appuntamento riprogrammato')}>Salva orario</button>
                  </div>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
