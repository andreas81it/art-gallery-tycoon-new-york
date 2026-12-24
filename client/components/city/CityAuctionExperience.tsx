import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, Gavel } from 'lucide-react';
import type { Auction } from '../../../shared/types';
import { api } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { ArtworkImage } from '../ArtworkImage';
import { LoadingBlock } from '../ui';
import { CityAppointmentForm } from './CityAppointmentForm';
import { CityArrivalNotice } from './CityArrivalNotice';
import { CityInteriorScene } from './CityInteriorScene';
import type { CityDestinationExperienceProps } from './experience-shared';

export function CityAuctionExperience(props: CityDestinationExperienceProps) {
  const { saveId, destination, dashboard, quality, arrived, onDashboard, notify, onChanged } = props;
  const auctionId = destination.entityId ?? '';
  const [auction, setAuction] = useState<Auction | null>(null);
  const [amount, setAmount] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const auctions = await api.auctions(saveId, 'active');
      const current = auctions.find((item) => item.id === auctionId);
      if (!current) throw new Error('Asta non più attiva o non collegata a questo salvataggio.');
      setAuction(current);
      setAmount(current.currentBid === 0 ? current.startingBid : current.currentBid + current.minimumIncrement);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Asta non disponibile');
    }
  }, [saveId, auctionId]);

  useEffect(() => { void load(); }, [load]);

  async function bid() {
    if (!arrived || !auction) return;
    setBusy(true);
    try {
      const result = await api.bid(saveId, auction.id, amount);
      setAuction(result.auction);
      setAmount(result.auction.currentBid + result.auction.minimumIncrement);
      onDashboard(await api.dashboard(saveId));
      onChanged?.();
      notify(result.outbid ? `Offerta registrata, ma ${result.auction.bidder} ti ha subito superato.` : 'Sei momentaneamente in testa all’asta.', result.outbid ? 'error' : 'success');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Offerta non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  const artwork = auction?.artwork;
  const minimum = auction ? auction.currentBid === 0 ? auction.startingBid : auction.currentBid + auction.minimumIncrement : 0;
  return <div className="city-auction-experience">
    <CityArrivalNotice arrived={arrived} destinationName={destination.name} />
    <CityInteriorScene saveId={saveId} destination={destination} interior="auction" artworks={artwork ? [artwork] : []} quality={quality} />
    {error && <div className="form-error">{error}</div>}
    {!auction && !error && <LoadingBlock label="Apertura della bidding room" />}
    {auction && artwork && <>
      <section className="city-auction-lot">
        <ArtworkImage saveId={saveId} artworkId={artwork.id} alt={artwork.title} loading="lazy" />
        <div><span className="eyebrow">LOTTO REALE · {artwork.category}</span><h3>{artwork.title}</h3><p>{artwork.artistName} · {artwork.year}</p><span>Stima {formatMoney(auction.estimateLow, true)} – {formatMoney(auction.estimateHigh, true)}</span></div>
        <div className="city-auction-current"><span>Offerta corrente</span><strong>{auction.currentBid === 0 ? 'Nessuna offerta' : formatMoney(auction.currentBid)}</strong><small>{auction.bidder === 'player' ? 'Sei tu in testa' : auction.bidder || 'Nessun offerente'}</small></div>
      </section>
      <div className="city-auction-deadline"><AlarmClock size={15} /><span>Chiusura alla settimana {auction.endsWeek + 1} · {Math.max(0, auction.endsWeek - dashboard.save.week)} settimane rimanenti</span></div>
      <div className="city-bid-form">
        <label>Rilancia minimo {formatMoney(minimum)}<div className="input-prefix"><span>$</span><input aria-label="Importo dell’offerta" type="number" min={minimum} step={auction.minimumIncrement} value={amount} onChange={(event) => setAmount(Number(event.target.value))} /></div></label>
        <button className="button button-primary" disabled={!arrived || busy || !Number.isFinite(amount) || amount < minimum} onClick={() => void bid()}><Gavel size={16} />{!arrived ? 'Offerta dopo l’arrivo' : busy ? 'Invio…' : 'Fai un’offerta reale'}</button>
      </div>
      <p className="city-action-note">Il server verifica offerta minima, liquidità e riserve sulle altre aste. Il competitor può rilanciare subito; l’addebito avviene solo all’aggiudicazione, non all’apertura della sala.</p>
      <CityAppointmentForm {...props} />
    </>}
  </div>;
}
