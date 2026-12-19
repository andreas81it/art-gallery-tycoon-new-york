import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, ArrowUpRight, Gavel, Info, Trophy } from 'lucide-react';
import type { Auction } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { cx, formatMoney } from '../lib/format';
import { EmptyState, LoadingBlock } from './ui';

const STATUS_LABELS: Record<Auction['status'], string> = {
  active: 'Attiva', won: 'Aggiudicata a te', lost: 'Non completata', sold: 'Aggiudicata a un competitor', expired: 'Senza offerte',
};

export function AuctionsPage({ dashboard, openArtwork, notify, refresh }: GamePageProps) {
  const [auctions, setAuctions] = useState<Auction[]>([]);
  const [history, setHistory] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bidValues, setBidValues] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState('');
  const saveId = dashboard.save.id;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = history
        ? (await Promise.all(['won', 'sold', 'expired', 'lost'].map((status) => api.auctions(saveId, status)))).flat().sort((a, b) => b.endsWeek - a.endsWeek)
        : await api.auctions(saveId, 'active');
      setAuctions(data);
      setBidValues(Object.fromEntries(data.map((auction) => [auction.id, auction.currentBid === 0 ? auction.startingBid : auction.currentBid + auction.minimumIncrement])));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Caricamento aste non riuscito');
    } finally {
      setLoading(false);
    }
  }, [saveId, history]);

  useEffect(() => { load(); }, [load, dashboard.save.updatedAt]);

  async function placeBid(auction: Auction) {
    const amount = bidValues[auction.id] ?? (auction.currentBid === 0 ? auction.startingBid : auction.currentBid + auction.minimumIncrement);
    setBusyId(auction.id);
    try {
      const result = await api.bid(saveId, auction.id, amount);
      notify(result.outbid ? `Offerta registrata, ma ${result.auction.bidder} ti ha subito superato.` : 'Sei momentaneamente in testa all’asta.', result.outbid ? 'error' : 'success');
      setBidValues((current) => ({ ...current, [auction.id]: result.auction.currentBid + result.auction.minimumIncrement }));
      await Promise.all([load(), refresh()]);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Offerta non riuscita', 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="auctions-page">
      <section className="auction-intro"><div><span className="eyebrow">LIVE & TIMED AUCTIONS</span><h2>La sala aste del mondo simulato</h2><p>Offerte minime, rilanci autonomi e aggiudicazioni alla scadenza. L’addebito avviene solo se vinci e la liquidità è sufficiente.</p></div><div className="segmented-control"><button className={cx(!history && 'active')} onClick={() => setHistory(false)}>Aste attive</button><button className={cx(history && 'active')} onClick={() => setHistory(true)}>Storico risultati</button></div></section>
      <div className="info-banner"><Info size={17} /><p>Quando sei in testa, il sistema riserva virtualmente l’importo nel controllo di disponibilità insieme alle altre aste. Non è un addebito: la cassa cambia solo all’aggiudicazione.</p></div>
      {error && <div className="form-error">{error}</div>}
      {loading ? <LoadingBlock label="Apertura della bidding room" /> : auctions.length === 0 ? <EmptyState icon={<Gavel size={26} />} title={history ? 'Nessun risultato in archivio' : 'Nessuna asta attiva'} description={history ? 'Le aste concluse appariranno qui dopo il primo avanzamento temporale.' : 'Avanza di una settimana per far evolvere il calendario delle aste.'} /> : <div className="auction-grid">{auctions.map((auction) => {
        const artwork = auction.artwork;
        if (!artwork) return null;
        const minimum = auction.currentBid === 0 ? auction.startingBid : auction.currentBid + auction.minimumIncrement;
        const weeksLeft = auction.endsWeek - dashboard.save.week;
        return <article className="auction-card" key={auction.id}><button className="auction-image" onClick={() => openArtwork(artwork.id)}><img src={`/api/saves/${saveId}/artworks/${artwork.id}/image.svg`} alt={artwork.title} loading="lazy" /><span><ArrowUpRight size={16} /></span></button><div className="auction-card-body"><div className="auction-card-title"><div><span className="eyebrow">LOTTO · {artwork.category}</span><button onClick={() => openArtwork(artwork.id)}>{artwork.title}</button><p>{artwork.artistName} · {artwork.year}</p></div><span className={cx('auction-status', auction.status)}>{STATUS_LABELS[auction.status]}</span></div><div className="auction-estimates"><span>Stima <strong>{formatMoney(auction.estimateLow, true)} – {formatMoney(auction.estimateHigh, true)}</strong></span><span><AlarmClock size={14} />{auction.status === 'active' ? weeksLeft <= 0 ? 'In chiusura' : `Chiude tra ${weeksLeft} sett.` : `Conclusa alla sett. ${auction.endsWeek}`}</span></div><div className="auction-bid-display"><div><span>Offerta corrente</span><strong>{auction.currentBid === 0 ? 'Nessuna offerta' : formatMoney(auction.currentBid)}</strong></div><div><span>Offerente</span><strong className={cx(auction.bidder === 'player' && 'positive')}>{auction.bidder === 'player' ? 'Sei tu' : auction.bidder || '—'}</strong></div></div>{auction.status === 'active' ? <div className="bid-form"><label><span>Rilancia minimo {formatMoney(minimum)}</span><div className="input-prefix"><span>$</span><input type="number" min={minimum} step={auction.minimumIncrement} value={bidValues[auction.id] ?? minimum} onChange={(event) => setBidValues((current) => ({ ...current, [auction.id]: Number(event.target.value) }))} /></div></label><button className="button button-primary" disabled={busyId === auction.id} onClick={() => placeBid(auction)}><Gavel size={16} />{busyId === auction.id ? 'Invio…' : 'Fai un’offerta'}</button></div> : <div className="auction-result"><Trophy size={16} /><span>Prezzo finale <strong>{formatMoney(auction.currentBid)}</strong></span></div>}</div></article>;
      })}</div>}
    </div>
  );
}
