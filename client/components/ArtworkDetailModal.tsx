import { useEffect, useState, type FormEvent } from 'react';
import { BadgeCheck, MapPin, Tag, Trash2, UserRound } from 'lucide-react';
import type { ArtworkDetail } from '../lib/api';
import { ARTWORK_SCENE_LABELS } from '../../shared/types';
import { api } from '../lib/api';
import { formatDate, formatMoney, formatPercent } from '../lib/format';
import { ConfirmDialog, LoadingBlock, ValueChart } from './ui';
import { availabilityLabel } from './ArtworkCard';
import { ArtworkImage } from './ArtworkImage';

export function ArtworkDetailModal({ saveId, artworkId, cash, onClose, onUpdated, notify }: {
  saveId: string;
  artworkId: string;
  cash: number;
  onClose: () => void;
  onUpdated: () => Promise<void>;
  notify: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [detail, setDetail] = useState<ArtworkDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmBuy, setConfirmBuy] = useState(false);
  const [askingPrice, setAskingPrice] = useState(0);

  useEffect(() => {
    let active = true;
    api.artwork(saveId, artworkId).then((data) => {
      if (!active) return;
      setDetail(data);
      setAskingPrice(Math.round(data.artwork.askingPrice ?? data.artwork.currentValue * 1.15));
    }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [saveId, artworkId]);

  async function buy() {
    setBusy(true);
    try {
      await api.buyArtwork(saveId, artworkId);
      setConfirmBuy(false);
      notify('Acquisto completato: liquidità e inventario aggiornati.');
      await onUpdated();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Acquisto non riuscito', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function list(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api.listArtwork(saveId, artworkId, askingPrice);
      notify('Opera pubblicata sul market desk.');
      await onUpdated();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Inserzione non riuscita', 'error');
      setBusy(false);
    }
  }

  async function unlist() {
    setBusy(true);
    try {
      await api.unlistArtwork(saveId, artworkId);
      notify('Inserzione ritirata. L’opera torna nella galleria.');
      await onUpdated();
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Ritiro non riuscito', 'error');
      setBusy(false);
    }
  }

  if (error) return <div className="modal-backdrop"><section className="modal"><div className="form-error">{error}</div><button className="button button-primary" onClick={onClose}>Chiudi</button></section></div>;
  if (!detail) return <div className="modal-backdrop"><section className="modal"><LoadingBlock label="Apertura della scheda opera" /></section></div>;
  const { artwork, artist, valuations } = detail;
  const firstValue = valuations[0]?.value ?? artwork.currentValue;
  const totalChange = (artwork.currentValue / firstValue - 1) * 100;
  const canBuy = artwork.availability === 'market' && artwork.owner !== 'player' && artwork.askingPrice !== null;
  const canList = artwork.owner === 'player' && artwork.conditionStatus === 'ok' && ['gallery', 'collection'].includes(artwork.availability);
  const canUnlist = artwork.owner === 'player' && artwork.conditionStatus === 'ok' && artwork.availability === 'market';

  const modal = (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="modal artwork-detail-modal" role="dialog" aria-modal="true" aria-label={artwork.title}>
        <header className="artwork-detail-topbar"><span className="eyebrow">CATALOGUE RAISONNÉ · {artwork.id.slice(-12)}</span><button className="button button-ghost" onClick={onClose} disabled={busy}>Chiudi</button></header>
        <div className="artwork-detail-scroll">
          <div className="artwork-detail-main">
            <div className="artwork-detail-image"><ArtworkImage saveId={saveId} artworkId={artwork.id} alt={`${artwork.title} di ${artwork.artistName}`} /><span>{artwork.imageMode === 'museum' ? 'Immagine del Metropolitan Museum of Art · Open Access / CC0 · mercato simulato' : `Illustrazione procedurale originale · ${ARTWORK_SCENE_LABELS[artwork.imageScene]} · non è una riproduzione fotografica`}</span></div>
            <div className="artwork-detail-copy"><span className="eyebrow">{artwork.category} · {artwork.subcategory}</span><h2>{artwork.title}</h2><h3>{artwork.artistName}, {artwork.year}</h3><div className="artwork-themes">{artwork.themes.map((theme) => <span key={theme}>{theme}</span>)}</div><p className="artwork-movement">{artwork.movement} · {artwork.technique}</p>
              {artwork.editionSize !== null && artwork.editionNumber !== null && <div className="artwork-edition-detail"><strong>Opera non unica: esemplare n° {artwork.editionNumber} di {artwork.editionSize}</strong><span>Questa opera appartiene a un’edizione a tiratura numerata: esistono altri {artwork.editionSize - 1} esemplari della stessa matrice, ciascuno con il proprio numero. Il prezzo riflette la natura riprodotta e accessibile dell’edizione.</span></div>}
              <div className="artwork-valuation"><div><span>Valore stimato attuale</span><strong>{formatMoney(artwork.currentValue)}</strong><small className={totalChange >= 0 ? 'positive' : 'negative'}>{formatPercent(totalChange)} dall’inizio</small></div>{artwork.askingPrice !== null && <div><span>Prezzo richiesto</span><strong>{formatMoney(artwork.askingPrice)}</strong><small>Prezzo e stima restano distinti</small></div>}</div>
              <div className="artwork-owner"><MapPin size={16} /><div><span>{availabilityLabel(artwork)}</span><strong>{artwork.location}</strong></div></div>
              {artwork.conditionStatus !== 'ok' && <div className="condition-banner"><strong>Stato: {artwork.conditionStatus === 'stolen' ? 'rubata' : artwork.conditionStatus === 'under_restoration' ? 'in restauro' : 'danneggiata'} · {artwork.condition}/100</strong><p>{artwork.damageNotes || 'Consulta Operations per gestire il prossimo intervento.'}</p>{artwork.restorationWeek !== null && <span>Rientro previsto: settimana {artwork.restorationWeek}</span>}</div>}
              {artwork.imageMode === 'museum' && <div className="museum-provenance"><BadgeCheck size={15} /><span>Record museale reale; quotazioni e disponibilità sono simulati.</span>{artwork.sourceUrl && <a href={artwork.sourceUrl} target="_blank" rel="noreferrer">Fonte Met</a>}<small>{artwork.license}</small></div>}
              {canBuy && <button className="button button-primary button-large button-full" disabled={cash < Number(artwork.askingPrice) || busy} onClick={() => setConfirmBuy(true)}><Tag size={17} /> Acquista per {formatMoney(Number(artwork.askingPrice))}</button>}
              {canBuy && cash < Number(artwork.askingPrice) && <p className="form-error">Liquidità insufficiente. Il valore dell’opera non viene considerato come cassa spendibile.</p>}
              {canList && <form className="list-form" onSubmit={list}><label className="field"><span>Prezzo richiesto sul market desk</span><div className="input-prefix"><span>$</span><input type="number" min="1" step="100" value={askingPrice} onChange={(event) => setAskingPrice(Number(event.target.value))} required /></div></label><button className="button button-primary" disabled={busy || askingPrice <= 0}>Pubblica inserzione</button><small>La vendita non è immediata: collezionisti e competitor valutano prezzo, preferenze e reputazione durante le settimane.</small></form>}
              {canUnlist && <button className="button button-outline button-full" onClick={unlist} disabled={busy}><Trash2 size={16} /> Ritira l’inserzione · {formatMoney(Number(artwork.askingPrice))}</button>}
              {artwork.availability === 'auction' && <div className="info-banner">Opera attualmente in asta. Le offerte si gestiscono dalla Bidding room.</div>}
            </div>
          </div>
          <div className="artwork-detail-grid">
            <section><h3>Scheda tecnica</h3><dl className="detail-list"><div><dt>Soggetto</dt><dd>{ARTWORK_SCENE_LABELS[artwork.imageScene]}</dd></div><div><dt>Dimensioni</dt><dd>{artwork.dimensionsLabel ?? `${artwork.width} × ${artwork.height} cm`}</dd></div><div><dt>Data catalografica</dt><dd>{artwork.dateLabel ?? artwork.year}</dd></div><div><dt>Materiali</dt><dd>{artwork.materials}</dd></div><div><dt>Edizione</dt><dd>{artwork.edition}{artwork.editionSize !== null && artwork.editionNumber !== null ? ` · n° ${artwork.editionNumber} di ${artwork.editionSize}` : ''}</dd></div><div><dt>Autenticità</dt><dd>{artwork.authenticity}</dd></div><div><dt>Provenienza</dt><dd>{artwork.provenance}</dd></div><div><dt>Condizioni</dt><dd>{artwork.condition}/100</dd></div><div><dt>Prezzo di acquisto</dt><dd>{artwork.purchasePrice === null ? 'Non registrato' : formatMoney(artwork.purchasePrice)}</dd></div></dl></section>
            <section><h3>L’artista</h3><div className="artist-detail-head"><span><UserRound size={22} /></span><div><strong>{artist.name}</strong><small>{artist.nationality} · {artist.birthYear > 0 ? `${artist.birthYear}${artist.deathYear ? `–${artist.deathYear}` : '– vivente'}` : 'date non documentate'}</small></div></div><p>{artist.biography}</p><div className="artist-detail-meta"><span><BadgeCheck size={14} /> {artist.isFictional ? 'Artista immaginario' : 'Dati biografici dal record Met'}</span><span>Reputazione {Math.round(artist.reputation)}/100</span><span>Popolarità {Math.round(artist.popularity)}/100</span></div></section>
          </div>
          <section className="valuation-history"><header><div><span className="eyebrow">PROVENIENCE & VALUE</span><h3>Storico delle quotazioni</h3></div><span>{valuations.length} registrazioni</span></header><ValueChart points={valuations} />{valuations.length > 0 && <div className="valuation-reason"><strong>Settimana {valuations[valuations.length - 1].week} · {formatDate(valuations[valuations.length - 1].gameDate)}</strong><p>{valuations[valuations.length - 1].reason}</p></div>}</section>
        </div>
      </section>
    </div>
  );

  return <>{modal}{confirmBuy && <ConfirmDialog title="Confermare l’acquisizione?" description={<div className="acquisition-confirm"><strong>{artwork.title}</strong><p>{artwork.artistName} · {artwork.year}</p><div><span>Prezzo richiesto</span><strong>{formatMoney(Number(artwork.askingPrice))}</strong></div><div className="total"><span>Liquidità residua</span><strong>{formatMoney(cash - Number(artwork.askingPrice))}</strong></div><p>Il valore stimato resta {formatMoney(artwork.currentValue)} e può evolvere indipendentemente dal prezzo pagato.</p></div>} confirmLabel="Conferma acquisto" busy={busy} onClose={() => setConfirmBuy(false)} onConfirm={buy} />}</>;
}
