import { ArrowRight, CalendarClock, ChevronRight, MessageCircle, Sparkles, UsersRound } from 'lucide-react';
import type { GalleryLife } from '../../shared/types';
import { formatDate } from '../lib/format';
import { APPOINTMENT_STATUS_LABELS, DAY_LABELS, SLOT_LABELS } from '../lib/life';
import { EmptyState } from './ui';

export function GalleryLifePanel({ life, navigate }: { life: GalleryLife; navigate: (page: 'agenda' | 'people') => void }) {
  const upcoming = life.appointments.filter((appointment) => appointment.status === 'accepted' || appointment.status === 'delegated' || appointment.status === 'proposed').slice(0, 4);
  const keyPeople = life.relationships.slice(0, 3);

  return (
    <section className="panel life-panel">
      <header className="panel-header">
        <div><span className="eyebrow">GALLERY LIFE</span><h3>Che cosa succede oggi nella tua galleria?</h3></div>
        <div className="life-header-actions">
          <span className="life-today">{life.todayLabel} · {formatDate(life.gameDate, true)}</span>
          <button className="text-button" onClick={() => navigate('agenda')}>Apri l’agenda <ArrowRight size={15} /></button>
        </div>
      </header>
      <div className="life-grid">
        <div className="life-events">
          {life.events.length === 0 ? (
            <EmptyState
              icon={<Sparkles size={24} />}
              title="La galleria è ancora in silenzio"
              description="Avanzamento di una settimana: arriveranno visite, messaggi dagli artisti, attività di staff e giornate di normale gestione. Puoi anche scrivere il primo appuntamento in Agenda."
              action={<button className="button button-outline" onClick={() => navigate('agenda')}>Programma la settimana <ChevronRight size={15} /></button>}
            />
          ) : life.events.slice(0, 5).map((event) => (
            <article key={event.id} className={`life-event ${event.important ? 'important' : ''}`}>
              <span className={`life-tone ${event.tone}`} />
              <div>
                <span className="life-event-meta">{DAY_LABELS[event.day] ?? 'In settimana'} · settimana {event.week}{event.npcName ? ` · ${event.npcName}` : ''}</span>
                <h4>{event.title}</h4>
                <p>{event.body}</p>
              </div>
            </article>
          ))}
        </div>
        <div className="life-side">
          <div className="life-block">
            <h4><CalendarClock size={15} /> In agenda questa settimana</h4>
            {upcoming.length === 0 ? <p className="life-empty">Nessun appuntamento programmato: la settimana è libera.</p> : upcoming.map((appointment) => (
              <button key={appointment.id} className="life-appointment" onClick={() => navigate('agenda')}>
                <span>{DAY_LABELS[appointment.day]} · {SLOT_LABELS[appointment.slot]}</span>
                <strong>{appointment.title}</strong>
                <small className={`status-text ${appointment.status}`}>{APPOINTMENT_STATUS_LABELS[appointment.status]}</small>
              </button>
            ))}
            <button className="text-button" onClick={() => navigate('agenda')}>Gestisci l’agenda <ArrowRight size={14} /></button>
          </div>
          <div className="life-block">
            <h4><UsersRound size={15} /> Relazioni chiave</h4>
            {keyPeople.length === 0 ? <p className="life-empty">I rapporti si costruiscono con visite, vendite e conversazioni.</p> : keyPeople.map((relationship) => (
              <button key={relationship.npcKey} className="life-person" onClick={() => navigate('people')}>
                <span className="life-person-avatar">{relationship.npcName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('')}</span>
                <span className="life-person-info"><strong>{relationship.npcName}</strong><small>{relationship.subtitle}</small></span>
                <span className="life-affinity" title={`Affinità ${relationship.affinity}/100`}><i style={{ width: `${relationship.affinity}%` }} /></span>
              </button>
            ))}
            <button className="text-button" onClick={() => navigate('people')}>Tutte le persone <ArrowRight size={14} /></button>
          </div>
          {life.pendingCount > 0 && (
            <button className="life-pending" onClick={() => navigate('agenda')}>
              <MessageCircle size={17} />
              <span><strong>{life.pendingCount} {life.pendingCount === 1 ? 'proposta attende' : 'proposte attendono'} la tua risposta</strong><small>Accetta, rifiuta o delega: le conseguenze sono persistenti.</small></span>
              <ChevronRight size={16} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
