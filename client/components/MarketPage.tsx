import { useEffect, useState } from 'react';
import { Info, Search, Store } from 'lucide-react';
import type { Artwork, Paginated } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import { ArtworkCard } from './ArtworkCard';
import { EmptyState, LoadingBlock, Pagination } from './ui';

const CATEGORIES = ['Pittura', 'Scultura', 'Fotografia', 'Arte digitale', 'Grafica', 'Arte concettuale', 'Design e arti applicate'];

export function MarketPage({ dashboard, openArtwork }: GamePageProps) {
  const [result, setResult] = useState<Paginated<Artwork> | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('value_desc');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const saveId = dashboard.save.id;

  useEffect(() => {
    const timer = window.setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.artworks(saveId, { owner: 'market', page, pageSize: 24, search: debouncedSearch, category, sort })
      .then((data) => { if (active) setResult(data); })
      .catch((reason) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [saveId, page, debouncedSearch, category, sort, dashboard.save.updatedAt]);

  return (
    <div className="market-page">
      <section className="market-summary"><div><span className="eyebrow">PRIMARY & SECONDARY MARKET</span><h2>Opere disponibili dalle gallerie</h2><p>Acquista al prezzo richiesto. Liquidità e inventario vengono aggiornati nella stessa transazione database.</p></div><div><span>Liquidità disponibile</span><strong>{formatMoney(dashboard.metrics.cash)}</strong><small>{result?.total ?? 0} inserzioni nel filtro corrente</small></div></section>
      <div className="info-banner"><Info size={17} /><p><strong>Prezzo richiesto ≠ valore stimato.</strong> Il premium o lo sconto rispetto alla quotazione influenza le future vendite e va valutato insieme a provenienza, condizioni e reputazione dell’artista.</p></div>
      <div className="filter-row market-filters"><label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cerca nel market desk…" /></label><label>Categoria<select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}><option value="">Tutte</option>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label><label>Ordina<select aria-label="Ordina" value={sort} onChange={(event) => setSort(event.target.value)}><option value="value_desc">Valore più alto</option><option value="value_asc">Valore più basso</option><option value="newest">Anno più recente</option><option value="title">Titolo A–Z</option></select></label></div>
      {error && <div className="form-error">{error}</div>}
      {loading ? <LoadingBlock label="Apertura del market desk" /> : <><div className="artwork-grid">{result?.items.map((artwork) => <ArtworkCard key={artwork.id} artwork={artwork} saveId={saveId} onOpen={openArtwork} />)}</div>{!result?.items.length && <EmptyState icon={<Store size={26} />} title="Nessuna inserzione trovata" description="Modifica i filtri. Nuove opere possono entrare sul mercato durante la simulazione." />}<Pagination page={result?.page ?? 1} totalPages={result?.totalPages ?? 1} onPage={setPage} /></>}
    </div>
  );
}
