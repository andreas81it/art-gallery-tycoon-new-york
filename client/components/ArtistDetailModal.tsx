import { useEffect, useState } from 'react';
import { BadgeCheck, Sparkles, UserRound } from 'lucide-react';
import type { ArtistDetail } from '../lib/api';
import { api } from '../lib/api';
import { formatMoney, initials } from '../lib/format';
import { LoadingBlock, Modal } from './ui';
import { ArtworkImage } from './ArtworkImage';

const SEX_LABELS: Record<string, string> = { F: 'Femmina', M: 'Maschio', X: 'Non binario' };

export function ArtistDetailModal({ saveId, artistId, cash, week, onClose, onUpdated, openArtwork, notify }: {
  saveId: string;
  artistId: string;
  cash: number;
  week: number;
  onClose: () => void;
  onUpdated: () => Promise<void>;
  openArtwork: (artworkId: string) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [detail, setDetail] = useState<ArtistDetail | null>(null);
  const [error, setError] = useState('');
  const [years, setYears] = useState(3);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.artist(saveId, artistId).then((data) => { if (active) setDetail(data); })
      .catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [saveId, artistId]);

  async function signContract() {
    setBusy(true);
    try {
      await api.signArtistContract(saveId, artistId, years);
      notify(`Contratto in esclusiva firmato per ${years} ann${years === 1 ? 'o' : 'i'}: le opere dell’artista sono riservate alla tua galleria con sconto del 20%.`);
      const data = await api.artist(saveId, artistId);
      setDetail(data);
      await onUpdated();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Contratto non riuscito', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function visitStudio() {
    setBusy(true);
    try {
      const result = await api.visitArtistStudio(saveId, artistId);
      notify(result.message);
      setDetail(await api.artist(saveId, artistId));
      await onUpdated();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Visita in studio non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function buyFromPortfolio(artworkId: string) {
    setBusy(true);
    try {
      const result = await api.buyPortfolioArtwork(saveId, artistId, artworkId);
      notify(`Opera acquisita dal portfolio per ${formatMoney(result.price)}: ora è nella tua collezione.`);
      setDetail(await api.artist(saveId, artistId));
      await onUpdated();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Acquisto dal portfolio non riuscito', 'error');
    } finally {
      setBusy(false);
    }
  }

  const artist = detail?.artist;
  const contract = artist?.activeContract;
  const selectedFee = detail?.contractOffer?.feeByYears.find((item) => item.years === years)?.fee ?? 0;

  return <Modal title={artist?.name ?? 'Scheda artista'} eyebrow="Profilo dell’artista" onClose={onClose} wide>
    {error && <div className="form-error">{error}</div>}
    {!detail && !error && <LoadingBlock label="Caricamento della scheda artista" />}
    {detail && artist && <div className="artist-detail">
      <header className="artist-detail-header">
        <span className="artist-avatar">{initials(artist.name)}</span>
        <div>
          <span className="eyebrow">{artist.nationality} · {artist.city}</span>
          <h3>{artist.name}</h3>
          <p>{artist.birthYear}{artist.deathYear ? `–${artist.deathYear}` : '– vivente'}{artist.age !== null ? ` · ${artist.age} anni${artist.deathYear ? ' (alla scomparsa)' : ''}` : ''}</p>
          <div className="artist-badges">
            {artist.emerging && <span className="badge badge-emerging"><Sparkles size={12} /> Artista emergente</span>}
            {contract && <span className="badge badge-contract"><BadgeCheck size={12} /> In esclusiva con la tua galleria</span>}
          </div>
        </div>
      </header>

      <div className="artist-detail-grid">
        <div><span>Sesso</span><strong>{SEX_LABELS[artist.sex] ?? artist.sex ?? '—'}</strong></div>
        <div><span>Età</span><strong>{artist.age !== null ? `${artist.age} anni` : '—'}</strong></div>
        <div><span>Base operativa</span><strong>{artist.city || artist.nationality}</strong></div>
        <div><span>Formazione</span><strong>{artist.education || '—'}</strong></div>
        <div><span>Movimento</span><strong>{artist.movement}</strong></div>
        <div><span>Tipologia d’arte</span><strong>{artist.category}</strong></div>
        <div className="artist-detail-wide"><span>Stile e tecniche</span><strong>{artist.artStyle}</strong></div>
        <div className="artist-detail-wide"><span>Interessi</span><strong>{artist.interests || '—'}</strong></div>
        <div className="artist-detail-wide"><span>Carattere</span><strong>{artist.character || '—'}</strong></div>
      </div>

      <p className="artist-bio">{artist.biography}</p>

      <div className="artist-numbers artist-detail-numbers">
        <div><span>Reputazione</span><strong>{Math.round(artist.reputation)}</strong></div>
        <div><span>Popolarità</span><strong>{Math.round(artist.popularity)}</strong></div>
        <div><span>Potenziale</span><strong>{Math.round(artist.potential)}/100</strong></div>
        <div><span>Quotazione</span><strong>{formatMoney(artist.quotation)}</strong></div>
        <div><span>Rarità</span><strong>{Math.round(artist.rarity)}</strong></div>
        <div><span>Produttività</span><strong>{Math.round(artist.productivity)}</strong></div>
        <div><span>Ciclo di produzione</span><strong>{artist.productionIntervalWeeks ? `Ogni ${artist.productionIntervalWeeks} sett.` : '—'}</strong></div>
        <div><span>Ultimo nuovo lavoro</span><strong>{artist.lastProductionWeek !== null ? `Settimana ${artist.lastProductionWeek}` : '—'}</strong></div>
      </div>
      <div className="potential-bar" aria-label={`Potenziale ${Math.round(artist.potential)} su 100`}><span style={{ width: `${Math.min(100, Math.max(0, artist.potential))}%` }} /></div>
      {artist.productionIntervalWeeks && <p className="panel-note">L’artista produce nuovi lavori ogni {artist.productionIntervalWeeks} settimane. Le novità vengono distribuite tra market e portfolio dello studio; produttività e potenziale influenzano valore e quantità.</p>}

      <section className="artist-studio">
        <header className="artist-studio-header"><div><span className="eyebrow">RICERCA IN CORSO</span><h4>Studio & portfolio privato</h4></div><button className="button button-outline" disabled={busy || detail.studio.lastVisitWeek === week} onClick={() => void visitStudio()}>{detail.studio.lastVisitWeek === week ? 'Studio visitato questa settimana' : 'Visita lo studio'}</button></header>
        <p>{detail.studio.visits === 0 ? 'Non hai ancora visitato lo studio. Una visita privata fa conoscere il processo creativo, rafforza la relazione e può rivelare nuovi lavori.' : `${detail.studio.visits} ${detail.studio.visits === 1 ? 'visita registrata' : 'visite registrate'} · ultimo incontro in settimana ${detail.studio.lastVisitWeek}. Puoi tornare in studio una volta per settimana.`}</p>
        {detail.studio.portfolio.length === 0 ? <p className="panel-note">Il portfolio è temporaneamente vuoto: prossime produzioni e visite in studio potranno aggiungere nuovi lavori disponibili per l’acquisto.</p> : <div className="studio-portfolio-grid">{detail.studio.portfolio.map((artwork) => <article key={artwork.id} className="studio-portfolio-card">
          <button className="studio-portfolio-image" onClick={() => openArtwork(artwork.id)}><ArtworkImage saveId={saveId} artworkId={artwork.id} alt={artwork.title} loading="lazy" /></button>
          <div><strong>{artwork.title}</strong><small>{artwork.year} · {artwork.technique}</small><span>Valore {formatMoney(artwork.currentValue)} · Portfolio {formatMoney(artwork.askingPrice ?? 0)}</span></div>
          <button className="button button-primary button-small" disabled={busy || cash < (artwork.askingPrice ?? 0)} onClick={() => void buyFromPortfolio(artwork.id)}>Acquista dal portfolio</button>
        </article>)}</div>}
      </section>

      {artist.emerging && <section className="artist-contract">
        <h4><BadgeCheck size={16} /> Contratto di vendita in esclusiva</h4>
        {contract ? <div className="contract-active">
          <p>Contratto attivo da {contract.years} ann{contract.years === 1 ? 'o' : 'i'} · canone {formatMoney(contract.fee)}</p>
          <p><strong>{contract.weeksRemaining} settimane rimanenti</strong> (scade alla settimana {contract.endWeek + 1}). Fino ad allora: sconto del 20% sulle sue opere e crescita accelerata di reputazione e quotazioni, soprattutto per i lavori che tieni esposti in galleria.</p>
        </div> : detail.contractOffer ? <div className="contract-offer">
          <p>Investi sull’artista legando a te la vendita delle sue opere per un periodo determinato. Canone da {formatMoney(detail.contractOffer.feePerYear)} all’anno, in base a quotazione e potenziale.</p>
          <div className="contract-form">
            <label>Durata<select value={years} disabled={busy} onChange={(event) => setYears(Number(event.target.value))}>{detail.contractOffer.feeByYears.map((item) => <option key={item.years} value={item.years}>{item.years} ann{item.years === 1 ? 'o' : 'i'} · {formatMoney(item.fee)}</option>)}</select></label>
            <button className="button button-primary" disabled={busy || cash < selectedFee} onClick={() => void signContract()}>{busy ? 'Firma in corso…' : `Stipula per ${formatMoney(selectedFee)}`}</button>
          </div>
          {cash < selectedFee && <p className="form-error">Liquidità insufficiente: servono {formatMoney(selectedFee)}.</p>}
        </div> : null}
      </section>}

      <section className="artist-detail-works">
        <h4><UserRound size={16} /> Opere dell’artista ({detail.artworks.length})</h4>
        <div className="artist-works-grid">{detail.artworks.map((artwork) => <button key={artwork.id} className="artist-work" onClick={() => openArtwork(artwork.id)}>
          <ArtworkImage saveId={saveId} artworkId={artwork.id} alt={artwork.title} loading="lazy" />
          <span>{artwork.title}</span>
          <small>{artwork.year} · {formatMoney(artwork.currentValue)}{artwork.availability === 'market' ? ' · in vendita' : ''}</small>
        </button>)}</div>
      </section>
    </div>}
  </Modal>;
}
