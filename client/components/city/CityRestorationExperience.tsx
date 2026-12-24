import { useCallback, useEffect, useState } from 'react';
import { Hammer, ShieldCheck } from 'lucide-react';
import { api, type ConservationData } from '../../lib/api';
import { restorationQuote } from '../../lib/conservation';
import { formatMoney } from '../../lib/format';
import { LoadingBlock } from '../ui';
import { CityAppointmentForm } from './CityAppointmentForm';
import { CityArrivalNotice } from './CityArrivalNotice';
import { CityInteriorScene } from './CityInteriorScene';
import type { CityDestinationExperienceProps } from './experience-shared';

export function CityRestorationExperience(props: CityDestinationExperienceProps) {
  const { saveId, destination, quality, arrived, onDashboard, notify, navigate } = props;
  const [conservation, setConservation] = useState<ConservationData | null>(null);
  const [error, setError] = useState('');
  const [confirmId, setConfirmId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setConservation(await api.conservation(saveId));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Conservazione non disponibile');
    }
  }, [saveId]);

  useEffect(() => { void load(); }, [load]);

  async function restore(artworkId: string) {
    if (!arrived) return;
    setBusy(true);
    try {
      const result = await api.restoreArtwork(saveId, artworkId);
      onDashboard(result.dashboard);
      setConservation(await api.conservation(saveId));
      setConfirmId('');
      notify('Restauro avviato: costo, stato dell’opera e disponibilità sono stati registrati.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Restauro non avviato', 'error');
    } finally {
      setBusy(false);
    }
  }

  const artworks = conservation?.artworks.filter((artwork) => artwork.conditionStatus !== 'stolen' && (artwork.conditionStatus !== 'ok' || artwork.condition < 100)) ?? [];
  return <div className="city-restoration-experience">
    <CityArrivalNotice arrived={arrived} destinationName={destination.name} />
    <CityInteriorScene saveId={saveId} destination={destination} interior="restoration" artworks={artworks} quality={quality} />
    {error && <div className="form-error">{error}</div>}
    {!conservation && !error && <LoadingBlock label="Apertura del laboratorio e dell’inventario conservativo" />}
    {conservation && <>
      <section className="city-experience-summary">
        <div><span className="eyebrow">CONSERVAZIONE REALE</span><h3>Opere che richiedono attenzione</h3><p>Il laboratorio cittadino usa lo stesso inventario, sconto operativo e ledger della pagina Operazioni.</p></div>
        <div className="city-experience-stat"><Hammer size={18} /><strong>{artworks.length}</strong><span>opere da attenzionare</span></div>
        <div className="city-experience-stat"><ShieldCheck size={18} /><strong>{Math.round(conservation.restorationDiscount * 100)}%</strong><span>sconto attivo</span></div>
      </section>
      {artworks.length === 0 ? <p className="panel-note">Nessuna opera danneggiata o in restauro. Lo stato conservativo reale è aggiornato dal gestionale.</p> : <div className="city-restoration-list">{artworks.map((artwork) => {
        const quote = restorationQuote(artwork, conservation.restorationDiscount);
        const confirming = confirmId === artwork.id;
        return <article key={artwork.id} data-artwork-id={artwork.id}>
          <div><strong>{artwork.title}</strong><small>{artwork.artistName} · condizione {artwork.condition}/100 · {artwork.conditionStatus === 'under_restoration' ? 'restauro in corso' : 'da restaurare'}</small></div>
          <span>{formatMoney(quote.cost)} · {quote.weeks} sett.</span>
          {confirming ? <div className="city-restore-confirm"><p>Confermi l’addebito di <strong>{formatMoney(quote.cost)}</strong>?</p><button className="button button-primary button-small" disabled={!arrived || busy || artwork.conditionStatus === 'under_restoration'} onClick={() => void restore(artwork.id)}>{busy ? 'Avvio…' : 'Conferma restauro'}</button><button className="button button-ghost button-small" disabled={busy} onClick={() => setConfirmId('')}>Annulla</button></div> : <button className="button button-outline button-small" disabled={!arrived || artwork.conditionStatus === 'under_restoration'} onClick={() => setConfirmId(artwork.id)}>{artwork.conditionStatus === 'under_restoration' ? 'Restauro in corso' : arrived ? 'Preventiva e avvia' : 'Disponibile dopo l’arrivo'}</button>}
        </article>;
      })}</div>}
      <div className="city-experience-inline-actions"><button className="button button-outline" onClick={() => { props.onClose(); navigate('operations'); }}>Apri la gestione operativa completa</button></div>
      <CityAppointmentForm {...props} />
    </>}
  </div>;
}
