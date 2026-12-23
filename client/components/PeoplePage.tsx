import { useCallback, useEffect, useState } from 'react';
import { HeartHandshake, MessageCircle, UsersRound } from 'lucide-react';
import type { ConversationReply, ConversationTurn, Relationship } from '../../shared/types';
import { api } from '../lib/api';
import type { GamePageProps } from '../lib/page';
import { cx, initials } from '../lib/format';
import { NPC_TYPE_LABELS } from '../lib/life';
import { EmptyState, LoadingBlock, Modal } from './ui';

const FILTERS = [
  { id: 'all', label: 'Tutti' },
  { id: 'collector', label: 'Collezionisti' },
  { id: 'artist', label: 'Artisti' },
  { id: 'employee', label: 'Il tuo team' },
  { id: 'other', label: 'Istituzioni e altri' },
];

export function PeoplePage({ dashboard, refresh, notify, navigate }: GamePageProps) {
  const saveId = dashboard.save.id;
  const [relationships, setRelationships] = useState<Relationship[] | null>(null);
  const [filter, setFilter] = useState('all');
  const [talkingTo, setTalkingTo] = useState<Relationship | null>(null);

  const load = useCallback(async () => {
    setRelationships(await api.relationships(saveId));
  }, [saveId]);

  useEffect(() => {
    load().catch((reason) => notify(reason instanceof Error ? reason.message : 'Relazioni non disponibili', 'error'));
  }, [load, notify, dashboard.save.week]);

  const visible = (relationships ?? []).filter((relationship) => {
    if (filter === 'all') return true;
    if (filter === 'other') return !['collector', 'artist', 'employee'].includes(relationship.npcType);
    return relationship.npcType === filter;
  });

  return (
    <div className="people-page">
      <section className="panel people-intro">
        <div><span className="eyebrow">RELAZIONI PERSISTENTI</span><h3>Le persone della tua galleria ricordano tutto</h3><p>Affinità e fiducia crescono con visite, vendite e conversazioni. Ogni personaggio ha carattere, interessi e una memoria degli incontri: ciò che costruisci qui influenza vendite, proposte e eventi futuri.</p></div>
        <HeartHandshake size={34} />
      </section>
      <div className="people-filters">
        {FILTERS.map((item) => <button key={item.id} className={cx('button', filter === item.id ? 'button-primary' : 'button-ghost')} onClick={() => setFilter(item.id)}>{item.label}</button>)}
      </div>
      {relationships === null ? <LoadingBlock label="Apertura della rubrica" /> : visible.length === 0 ? (
        <section className="panel"><EmptyState icon={<UsersRound size={24} />} title="Nessuna persona in questa categoria" description="Le relazioni nascono con le vendite, gli appuntamenti e le conversazioni. Fai avanzare il mondo per conoscere nuovo pubblico." /></section>
      ) : (
        <div className="people-grid">
          {visible.map((relationship) => (
            <article key={relationship.npcKey} className="panel person-card">
              <header>
                <span className="person-avatar">{initials(relationship.npcName)}</span>
                <div><span className="eyebrow">{NPC_TYPE_LABELS[relationship.npcType] ?? relationship.npcType}</span><h3>{relationship.npcName}</h3><small>{relationship.subtitle}</small></div>
              </header>
              <p className="person-personality">{relationship.personality} · {relationship.interests}</p>
              <div className="person-meters">
                <div><span>Affinità</span><div className="person-track"><i style={{ width: `${relationship.affinity}%` }} /></div><strong>{relationship.affinity}</strong></div>
                <div><span>Fiducia</span><div className="person-track trust"><i style={{ width: `${relationship.trust}%` }} /></div><strong>{relationship.trust}</strong></div>
              </div>
              <div className="person-stats">
                <span><strong>{relationship.meetings}</strong> incontri</span>
                <span><strong>{relationship.sales}</strong> acquisti</span>
                <span>Ultimo incontro: <strong>{relationship.lastMeetingWeek === null ? 'mai' : `sett. ${relationship.lastMeetingWeek}`}</strong></span>
              </div>
              <p className="person-opinion">«{relationship.opinion}»</p>
              {relationship.notes.length > 0 && <ul className="person-notes">{relationship.notes.slice(-2).reverse().map((note, index) => <li key={index}>{note}</li>)}</ul>}
              <button className="button button-outline button-full" onClick={() => setTalkingTo(relationship)}><MessageCircle size={15} /> Parla con {relationship.npcName.split(' ')[0]}</button>
            </article>
          ))}
        </div>
      )}
      {talkingTo && (
        <ConversationModal
          saveId={saveId}
          relationship={talkingTo}
          notify={notify}
          navigate={navigate}
          onClose={() => setTalkingTo(null)}
          onChanged={async () => { await Promise.all([load(), refresh()]); }}
        />
      )}
    </div>
  );
}

function ConversationModal({ saveId, relationship, onClose, onChanged, notify, navigate }: {
  saveId: string;
  relationship: Relationship;
  onClose: () => void;
  onChanged: () => Promise<void>;
  notify: (message: string, tone?: 'success' | 'error') => void;
  navigate: GamePageProps['navigate'];
}) {
  const [turn, setTurn] = useState<ConversationTurn | null>(null);
  const [reply, setReply] = useState<ConversationReply | null>(null);
  const [current, setCurrent] = useState(relationship);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.conversation(saveId, current.npcKey)
      .then(setTurn)
      .catch((reason) => notify(reason instanceof Error ? reason.message : 'Conversazione non disponibile', 'error'));
  }, [saveId, current.npcKey, current.meetings, notify]);

  async function choose(optionId: string) {
    setBusy(true);
    setReply(null);
    try {
      const result = await api.replyConversation(saveId, current.npcKey, optionId);
      setReply(result);
      setCurrent(result.relationship);
      await onChanged();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Risposta non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={current.npcName} eyebrow={current.subtitle || NPC_TYPE_LABELS[current.npcType]} onClose={onClose} locked={busy} wide>
      <div className="conversation">
        <div className="conversation-profile">
          <span className="person-avatar">{initials(current.npcName)}</span>
          <div>
            <p>{current.personality} · {current.interests}</p>
            <div className="person-meters">
              <div><span>Affinità</span><div className="person-track"><i style={{ width: `${current.affinity}%` }} /></div><strong>{current.affinity}</strong></div>
              <div><span>Fiducia</span><div className="person-track trust"><i style={{ width: `${current.trust}%` }} /></div><strong>{current.trust}</strong></div>
            </div>
          </div>
        </div>

        {turn && <div className="conversation-bubble"><span className="eyebrow">{current.npcName}</span><p>{turn.message}</p></div>}
        {reply && <div className="conversation-bubble reply"><span className="eyebrow">LA TUA CONVERSAZIONE</span><p>{reply.message}</p><strong>{reply.effect}</strong>{reply.appointment && <button className="text-button" onClick={() => { onClose(); navigate('agenda'); }}>Vai all’agenda: nuovo appuntamento creato →</button>}</div>}

        {turn && (
          <div className="conversation-options">
            {turn.options.map((option) => (
              <button key={option.id} className="conversation-option" disabled={busy} onClick={() => choose(option.id)}>
                <strong>{option.label}</strong>
                <span>{option.hint}</span>
              </button>
            ))}
          </div>
        )}
        <p className="conversation-footnote">Ogni scelta viene registrata nella memoria del personaggio e modifica il rapporto in modo persistente.</p>
      </div>
    </Modal>
  );
}
