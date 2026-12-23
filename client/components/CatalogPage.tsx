import { useEffect, useState } from 'react';
import { ArrowRight, Search, Sparkles, UserRound, X } from 'lucide-react';
import type { Artwork, Artist, Paginated } from '../../shared/types';
import { ARTWORK_CATEGORIES } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { cx, initials } from '../lib/format';
import { ArtworkCard } from './ArtworkCard';
import { ArtistDetailModal } from './ArtistDetailModal';
import { EmptyState, LoadingBlock, Pagination } from './ui';

const CATEGORIES = ARTWORK_CATEGORIES;

export function CatalogPage({ dashboard, openArtwork, refresh, notify }: GamePageProps) {
  const [tab, setTab] = useState<'all' | 'collection' | 'artists'>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('');
  const [emergingOnly, setEmergingOnly] = useState(false);
  const [sort, setSort] = useState('title');
  const [page, setPage] = useState(1);
  const [artworks, setArtworks] = useState<Paginated<Artwork> | null>(null);
  const [artists, setArtists] = useState<Paginated<Artist> | null>(null);
  const [artistFilter, setArtistFilter] = useState<{ id: string; name: string } | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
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
    setError('');
    const request = tab === 'artists'
      ? api.artists(saveId, { page, pageSize: 24, search: debouncedSearch, category, emerging: emergingOnly ? '1' : undefined }).then(setArtists)
      : api.artworks(saveId, { page, pageSize: 24, search: debouncedSearch, category, sort, owner: tab === 'collection' ? 'player' : undefined, artistId: artistFilter?.id }).then(setArtworks);
    request.catch((reason) => { if (active) setError(reason.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [saveId, tab, page, debouncedSearch, category, emergingOnly, sort, artistFilter, dashboard.save.updatedAt]);

  const result = tab === 'artists' ? artists : artworks;

  function showArtist(artist: Artist) {
    setArtistFilter({ id: artist.id, name: artist.name });
    setTab('all');
    setPage(1);
  }

  return (
    <div className="catalog-page">
      <div className="catalog-toolbar"><div className="segmented-control">{([['all', 'Tutte le opere'], ['collection', `La mia collezione · ${dashboard.metrics.artworkCount}`], ['artists', 'Artisti']] as const).map(([id, label]) => <button key={id} className={cx(tab === id && 'active')} onClick={() => { setTab(id); setPage(1); }}>{label}</button>)}</div><label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tab === 'artists' ? 'Cerca un artista…' : 'Titolo o artista…'} />{search && <button onClick={() => setSearch('')} aria-label="Cancella ricerca"><X size={15} /></button>}</label></div>
      <div className="filter-row"><label>Categoria<select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}><option value="">Tutte le categorie</option>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label>{tab === 'artists' && <label className="emerging-filter"><input type="checkbox" checked={emergingOnly} onChange={(event) => { setEmergingOnly(event.target.checked); setPage(1); }} /> <Sparkles size={14} /> Solo emergenti</label>}{tab !== 'artists' && <label>Ordinamento<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="title">Titolo A–Z</option><option value="newest">Anno più recente</option><option value="value_desc">Valore più alto</option><option value="value_asc">Valore più basso</option></select></label>}<span>{result?.total ?? 0} risultati · caricamento paginato</span></div>
      {artistFilter && <div className="active-filter">Artista: <strong>{artistFilter.name}</strong><button onClick={() => { setArtistFilter(null); setPage(1); }}><X size={14} /> Rimuovi</button></div>}
      {error && <div className="form-error">{error}</div>}
      {loading ? <LoadingBlock label="Caricamento del catalogo" /> : tab === 'artists' ? <>
        <div className="artist-grid">{artists?.items.map((artist) => <article className="artist-card" key={artist.id}><header><span className="artist-avatar">{initials(artist.name)}</span><div><span className="eyebrow">{artist.nationality}</span><h3>{artist.name}</h3><p>{artist.birthYear}{artist.deathYear ? `–${artist.deathYear}` : '– vivente'}{artist.age !== null ? ` · ${artist.age} anni` : ''}</p></div></header><div className="artist-badges">{artist.emerging && <span className="badge badge-emerging"><Sparkles size={12} /> Emergente · potenziale {Math.round(artist.potential)}</span>}{artist.activeContract && <span className="badge badge-contract">In esclusiva · {artist.activeContract.weeksRemaining} sett. rimaste</span>}</div><span className="artist-movement">{artist.movement} · {artist.category}</span><p className="artist-bio">{artist.biography}</p><div className="artist-numbers"><div><span>Reputazione</span><strong>{Math.round(artist.reputation)}</strong></div><div><span>Popolarità</span><strong>{Math.round(artist.popularity)}</strong></div><div><span>Opere</span><strong>{artist.artworkCount}</strong></div></div><div className="artist-card-actions"><button className="button button-primary" onClick={() => setSelectedArtistId(artist.id)}>Scheda artista <UserRound size={15} /></button><button className="button button-outline" onClick={() => showArtist(artist)}>Esplora le opere <ArrowRight size={15} /></button></div></article>)}</div>
        {!artists?.items.length && <EmptyState icon={<UserRound size={25} />} title="Nessun artista trovato" description="Prova un altro nome o rimuovi i filtri." />}
      </> : <>
        <div className="artwork-grid">{artworks?.items.map((artwork) => <ArtworkCard key={artwork.id} artwork={artwork} saveId={saveId} onOpen={openArtwork} />)}</div>
        {!artworks?.items.length && <EmptyState title={tab === 'collection' ? 'La collezione è vuota' : 'Nessuna opera trovata'} description={tab === 'collection' ? 'Acquista un’opera dal market desk o partecipa a un’asta.' : 'Modifica ricerca e filtri per esplora il catalogo.'} />}
      </>}
      {!loading && result && <Pagination page={result.page} totalPages={result.totalPages} onPage={setPage} />}
      {selectedArtistId && <ArtistDetailModal saveId={saveId} artistId={selectedArtistId} cash={dashboard.save.cash} week={dashboard.save.week} onClose={() => setSelectedArtistId(null)} onUpdated={refresh} notify={notify} openArtwork={(artworkId) => { setSelectedArtistId(null); openArtwork(artworkId); }} />}
    </div>
  );
}
