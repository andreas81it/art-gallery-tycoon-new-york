import { useEffect, useState } from 'react';
import { ArrowUpRight, Search, TrendingUp } from 'lucide-react';
import type { Artwork, Paginated } from '../../shared/types';
import type { ArtworkDetail } from '../lib/api';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { cx, formatDate, formatMoney, formatPercent } from '../lib/format';
import { EmptyState, LoadingBlock, ValueChart } from './ui';

export function ValuationsPage({ dashboard, openArtwork }: GamePageProps) {
  const [result, setResult] = useState<Paginated<Artwork> | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ArtworkDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const saveId = dashboard.save.id;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.artworks(saveId, { page: 1, pageSize: 18, search: debouncedSearch, sort: 'value_desc' }).then((data) => {
      if (!active) return;
      setResult(data);
      setSelectedId((current) => current && data.items.some((artwork) => artwork.id === current) ? current : data.items[0]?.id ?? null);
    }).catch((reason) => { if (active) setError(reason.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [saveId, debouncedSearch, dashboard.save.updatedAt]);

  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    let active = true;
    setDetailLoading(true);
    api.artwork(saveId, selectedId).then((data) => { if (active) setDetail(data); }).catch((reason) => { if (active) setError(reason.message); }).finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [saveId, selectedId, dashboard.save.updatedAt]);

  const artwork = detail?.artwork;
  const firstValue = detail?.valuations[0]?.value ?? artwork?.currentValue ?? 0;
  const change = artwork ? (artwork.currentValue / firstValue - 1) * 100 : 0;

  return (
    <div className="valuations-page">
      <section className="index-card-grid">{dashboard.marketIndices.map((index) => <article key={index.category}><span>{index.category}</span><strong>{index.value.toFixed(2)}</strong><small className={index.change >= 0 ? 'positive' : 'negative'}><TrendingUp size={13} />{formatPercent(index.change)} questa settimana</small></article>)}</section>
      <div className="valuation-layout">
        <aside className="panel valuation-browser"><header className="panel-header"><div><span className="eyebrow">ASSET EXPLORER</span><h3>Seleziona un’opera</h3></div></header><label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Titolo o artista…" /></label>{loading ? <LoadingBlock label="Ricerca delle opere" /> : <div className="valuation-artwork-list">{result?.items.map((item) => <button key={item.id} className={cx(selectedId === item.id && 'active')} onClick={() => setSelectedId(item.id)}><img src={`/api/saves/${saveId}/artworks/${item.id}/image.svg`} alt="" loading="lazy" /><span><strong>{item.title}</strong><small>{item.artistName}</small></span><b>{formatMoney(item.currentValue, true)}</b></button>)}{!result?.items.length && <EmptyState title="Nessun risultato" description="Prova un’altra ricerca." />}</div>}</aside>
        <section className="panel valuation-detail">{error && <div className="form-error">{error}</div>}{detailLoading || !artwork || !detail ? <LoadingBlock label="Elaborazione delle quotazioni" /> : <>
          <header className="valuation-detail-header"><div><span className="eyebrow">{artwork.category} · {artwork.movement}</span><h2>{artwork.title}</h2><p>{artwork.artistName} · {artwork.year}</p></div><button className="button button-outline" onClick={() => openArtwork(artwork.id)}>Scheda completa <ArrowUpRight size={16} /></button></header>
          <div className="valuation-numbers"><div><span>Valore attuale</span><strong>{formatMoney(artwork.currentValue)}</strong></div><div><span>Variazione storica</span><strong className={change >= 0 ? 'positive' : 'negative'}>{formatPercent(change)}</strong></div><div><span>Prezzo richiesto</span><strong>{artwork.askingPrice === null ? 'Non in vendita' : formatMoney(artwork.askingPrice)}</strong></div><div><span>Condizioni</span><strong>{artwork.condition}/100</strong></div></div>
          <ValueChart points={detail.valuations} />
          <div className="valuation-table"><h3>Motivazioni delle valutazioni</h3>{[...detail.valuations].reverse().slice(0, 8).map((point) => <div key={point.week}><span>Settimana {point.week}<small>{formatDate(point.gameDate)}</small></span><p>{point.reason}</p><strong>{formatMoney(point.value)}</strong></div>)}</div>
        </>}</section>
      </div>
    </div>
  );
}
