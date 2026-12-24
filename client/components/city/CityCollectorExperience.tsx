import { useCallback, useEffect, useState } from 'react';
import { HeartHandshake, MessageCircle } from 'lucide-react';
import type { ConversationReply, ConversationTurn, Relationship } from '../../../shared/types';
import { api } from '../../lib/api';
import { initials } from '../../lib/format';
import { LoadingBlock } from '../ui';
import { CityAppointmentForm } from './CityAppointmentForm';
import { CityArrivalNotice } from './CityArrivalNotice';
import { CityInteriorScene } from './CityInteriorScene';
import type { CityDestinationExperienceProps } from './experience-shared';

export function CityCollectorExperience(props: CityDestinationExperienceProps) {
  const { saveId, destination, quality, arrived, onDashboard, notify, navigate, onChanged } = props;
  const npcKey = destination.experience?.npcKey ?? '';
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [turn, setTurn] = useState<ConversationTurn | null>(null);
  const [reply, setReply] = useState<ConversationReply | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const relationships = await api.relationships(saveId);
      const current = relationships.find((item) => item.npcKey === npcKey);
      if (!current) throw new Error('Collezionista non trovato nella rubrica del salvataggio.');
      setRelationship(current);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Relazione non disponibile');
    }
  }, [saveId, npcKey]);

  useEffect(() => { void load(); }, [load]);

  async function converse() {
    if (!arrived) return;
    setBusy(true);
    setReply(null);
    try {
      setTurn(await api.conversation(saveId, npcKey));
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Conversazione non disponibile', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function choose(optionId: string) {
    setBusy(true);
    try {
      const result = await api.replyConversation(saveId, npcKey, optionId);
      setReply(result);
      setRelationship(result.relationship);
      setTurn(null);
      onDashboard(await api.dashboard(saveId));
      onChanged?.();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Risposta non registrata', 'error');
    } finally {
      setBusy(false);
    }
  }

  return <div className="city-collector-experience">
    <CityArrivalNotice arrived={arrived} destinationName={destination.name} />
    <CityInteriorScene saveId={saveId} destination={destination} interior="collector" artworks={[]} quality={quality} decorativeAllowed occupantName={relationship?.npcName} occupantRole="Collezionista" />
    {error && <div className="form-error">{error}</div>}
    {!relationship && !error && <LoadingBlock label="Recupero della memoria del collezionista" />}
    {relationship && <>
      <section className="city-collector-profile">
        <span className="person-avatar">{initials(relationship.npcName)}</span>
        <div><span className="eyebrow">{relationship.subtitle}</span><h3>{relationship.npcName}</h3><p>{relationship.personality} · {relationship.interests}</p></div>
        <HeartHandshake size={25} />
      </section>
      <div className="person-meters city-collector-meters">
        <div><span>Affinità</span><div className="person-track"><i style={{ width: `${relationship.affinity}%` }} /></div><strong>{relationship.affinity}</strong></div>
        <div><span>Fiducia</span><div className="person-track trust"><i style={{ width: `${relationship.trust}%` }} /></div><strong>{relationship.trust}</strong></div>
      </div>
      <div className="city-collector-memory"><span><strong>{relationship.meetings}</strong> incontri</span><span><strong>{relationship.sales}</strong> acquisti</span><span>Ultimo incontro: <strong>{relationship.lastMeetingWeek === null ? 'mai' : `settimana ${relationship.lastMeetingWeek + 1}`}</strong></span></div>
      <p className="city-collector-opinion">«{relationship.opinion}»</p>
      {relationship.notes.length > 0 && <ul className="city-collector-notes">{relationship.notes.slice(-3).reverse().map((note, index) => <li key={index}>{note}</li>)}</ul>}
      <button className="button button-primary button-full" disabled={!arrived || busy} onClick={() => void converse()}><MessageCircle size={15} />{!arrived ? 'Raggiungi la collezione per parlare' : busy ? 'Conversazione in corso…' : turn ? 'Aggiorna la conversazione' : 'Avvia una conversazione reale'}</button>
      {turn && <div className="conversation city-collector-conversation">
        <div className="conversation-bubble"><span className="eyebrow">{turn.npcName}</span><p>{turn.message}</p></div>
        <div className="conversation-options">{turn.options.map((option) => <button key={option.id} className="conversation-option" disabled={busy} onClick={() => void choose(option.id)}><strong>{option.label}</strong><span>{option.hint}</span></button>)}</div>
      </div>}
      {reply && <div className="conversation-bubble reply"><span className="eyebrow">ESITO REGISTRATO</span><p>{reply.message}</p><strong>{reply.effect}</strong>{reply.appointment && <button className="text-button" onClick={() => navigate('agenda')}>Nuovo appuntamento in agenda →</button>}</div>}
      <p className="city-action-note">Le composizioni nella stanza sono decorative: non rappresentano l’inventario del collezionista. Profilo, memoria, conversazioni ed eventuali appuntamenti sono invece dati persistenti reali.</p>
      <CityAppointmentForm {...props} npcName={relationship.npcName} />
    </>}
  </div>;
}
