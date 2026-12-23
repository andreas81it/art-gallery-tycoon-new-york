import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2, Camera, Compass, Expand, GalleryHorizontalEnd, Info, Map as MapIcon, MapPin,
  Minus, Plus, RotateCcw, Search, X,
} from 'lucide-react';
import {
  CITY_CAMERA_LABELS,
  type CityCameraMode,
  type CityDistrictData,
  type CityDistrictId,
  type CityIndex,
  type CityRenderStats,
} from '../../../shared/city';
import type { DashboardData, PageName, Property } from '../../../shared/types';
import { loadCityDistrict, loadCityIndex } from '../../lib/city/data';
import { destinationsForDistrict } from '../../lib/city/destinations';
import { RoadNetworkManager } from '../../lib/city/road-network';
import { CityWorldManager } from '../../lib/city/world';
import { cx } from '../../lib/format';
import { EmptyState, LoadingBlock } from '../ui';
import { CityStrategicMap } from './CityStrategicMap';

const CAMERA_MODES: CityCameraMode[] = ['top', 'isometric', 'free', 'cinematic'];

export function CityExperience({ dashboard, properties, navigate, notify }: {
  dashboard: DashboardData;
  properties: Property[];
  navigate: (page: PageName) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [index, setIndex] = useState<CityIndex | null>(null);
  const [indexError, setIndexError] = useState('');
  const [view, setView] = useState<'map' | 'explore'>('map');
  const [districtId, setDistrictId] = useState<CityDistrictId | null>(null);
  const [data, setData] = useState<CityDistrictData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState<CityCameraMode>('isometric');
  const [stats, setStats] = useState<CityRenderStats | null>(null);
  const [loadingDistrict, setLoadingDistrict] = useState(false);
  const [worldReady, setWorldReady] = useState(false);
  const [worldError, setWorldError] = useState('');
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'property' | 'gallery' | 'museum' | 'other'>('all');
  const canvasContainer = useRef<HTMLDivElement>(null);
  const worldRef = useRef<CityWorldManager | null>(null);
  const loadSequence = useRef(0);
  const quality = dashboard.save.settings.quality;
  const destinations = useMemo(() => data ? destinationsForDistrict(data, properties) : [], [data, properties]);

  useEffect(() => {
    let active = true;
    loadCityIndex().then((result) => {
      if (active) setIndex(result);
    }).catch((reason) => {
      if (active) setIndexError(reason instanceof Error ? reason.message : 'Mappa città non disponibile');
    });
    return () => { active = false; };
  }, []);

  const loadDistrict = useCallback(async (id: CityDistrictId, explore: boolean) => {
    const sequence = ++loadSequence.current;
    setDistrictId(id);
    setLoadingDistrict(true);
    setWorldError('');
    setSelectedId(null);
    setData(null);
    setStats(null);
    if (!explore) setView('map');
    try {
      const result = await loadCityDistrict(id);
      if (sequence !== loadSequence.current) return;
      setData(result);
      if (explore) setView('explore');
    } catch (reason) {
      if (sequence !== loadSequence.current) return;
      const message = reason instanceof Error ? reason.message : 'Quartiere non disponibile';
      setWorldError(message);
      notify(message, 'error');
    } finally {
      if (sequence === loadSequence.current) setLoadingDistrict(false);
    }
  }, [notify]);

  const selected = useMemo(() => destinations.find((item) => item.id === selectedId) ?? null, [destinations, selectedId]);
  const network = useMemo(() => data ? new RoadNetworkManager(data) : null, [data]);
  const access = useMemo(() => {
    if (!network || !selected) return null;
    const node = network.nearestNode(selected);
    if (!node) return null;
    return { node, distance: Math.hypot(node.x - selected.x, node.z - selected.z) };
  }, [network, selected]);

  const filteredDestinations = useMemo(() => destinations.filter((destination) => {
    const matchesSearch = `${destination.name} ${destination.kindLabel} ${destination.address}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesKind = kindFilter === 'all' || (kindFilter === 'other'
      ? !['property', 'gallery', 'museum'].includes(destination.kind)
      : destination.kind === kindFilter);
    return matchesSearch && matchesKind;
  }), [destinations, search, kindFilter]);

  const handleWorldSelect = useCallback((id: string | null) => setSelectedId(id), []);
  const handleStats = useCallback((next: CityRenderStats) => setStats(next), []);
  const handleCameraChange = useCallback((mode: CityCameraMode) => setCameraMode(mode), []);
  const handleWorldError = useCallback((message: string) => setWorldError(message), []);

  useEffect(() => {
    if (view !== 'explore' || !data || !canvasContainer.current) return;
    let cancelled = false;
    let world: CityWorldManager | null = null;
    setWorldReady(false);
    const timer = window.setTimeout(() => {
      if (cancelled || !canvasContainer.current) return;
      try {
        world = new CityWorldManager({
          container: canvasContainer.current,
          quality,
          onSelect: handleWorldSelect,
          onStats: handleStats,
          onCameraChange: handleCameraChange,
          onError: handleWorldError,
        });
        worldRef.current = world;
        world.setDistrict(data, destinations);
        world.setCameraMode(cameraMode);
        setWorldReady(true);
      } catch (reason) {
        setWorldError(reason instanceof Error ? reason.message : 'WebGL non disponibile');
      }
    }, 40);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      world?.dispose();
      if (worldRef.current === world) worldRef.current = null;
      setWorldReady(false);
    };
  }, [view, data, destinations, quality, handleWorldSelect, handleStats, handleCameraChange, handleWorldError]);

  useEffect(() => {
    if (view !== 'explore' || !worldReady) return;
    if (selected) worldRef.current?.focusDestination(selected);
    else worldRef.current?.clearSelection();
  }, [selected, view, worldReady]);

  const chooseDestination = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

  function exploreSelected() {
    if (!selected) return;
    setView('explore');
  }

  function changeCamera(mode: CityCameraMode) {
    setCameraMode(mode);
    worldRef.current?.setCameraMode(mode);
  }

  function resetWorld() {
    setSelectedId(null);
    worldRef.current?.resetView();
  }

  const districtSummary = index?.districts.find((item) => item.id === districtId) ?? null;

  if (indexError) return <EmptyState icon={<MapIcon size={26} />} title="Mappa città non disponibile" description={indexError} />;
  if (!index) return <LoadingBlock label="Caricamento della geografia locale di New York" />;

  return (
    <div className="city-experience">
      <div className="info-banner"><Info size={17} /><p><strong>Fase 1 · esplorazione 3D operativa.</strong> Chelsea, SoHo e Tribeca usano dati OSM locali. Guida, taxi, autista, traffico, meteo e visite interne non sono ancora attivi in questa fase.</p></div>
      <div className="city-toolbar panel">
        <div className="city-view-tabs" role="tablist" aria-label="Vista della città">
          <button role="tab" aria-selected={view === 'map'} className={cx(view === 'map' && 'active')} onClick={() => setView('map')}><MapIcon size={15} /> Mappa generale</button>
          <button role="tab" aria-selected={view === 'explore'} className={cx(view === 'explore' && 'active')} disabled={!data} onClick={() => setView('explore')}><Expand size={15} /> Esplora in 3D</button>
        </div>
        <div className="city-district-tabs" aria-label="Quartieri disponibili">
          {index.districts.map((district) => <button key={district.id} className={cx(districtId === district.id && 'active')} onClick={() => void loadDistrict(district.id, false)}>{district.name}<span>{district.counts.buildings.toLocaleString('it-IT')} edifici</span></button>)}
        </div>
        <button className="button button-outline button-small" onClick={() => navigate('gallery')}><GalleryHorizontalEnd size={14} /> Torna alla galleria</button>
      </div>

      {view === 'map' ? (
        <div className="city-map-layout">
          <section className="city-map-main panel">
            <CityStrategicMap index={index} districtId={districtId} destinations={destinations} selectedDestinationId={selectedId} onDistrictSelect={(id) => void loadDistrict(id, false)} onDestinationSelect={chooseDestination} />
            {loadingDistrict && <div className="city-map-loading"><LoadingBlock label="Caricamento del quartiere e delle destinazioni" /></div>}
          </section>
          <aside className="city-map-sidebar">
            <section className="panel city-district-detail">
              <span className="eyebrow">NEW YORK · FASE 1</span>
              <h2>{districtSummary?.name ?? 'Scegli un quartiere'}</h2>
              <p>{districtSummary ? 'Esplora la geografia reale, gli edifici procedurali e le destinazioni culturali collegate alla mappa.' : 'Seleziona Chelsea, SoHo o Tribeca dalla mappa o dai tab per caricare il relativo dataset locale.'}</p>
              {districtSummary && <div className="city-district-numbers"><div><strong>{districtSummary.counts.buildings.toLocaleString('it-IT')}</strong><span>edifici</span></div><div><strong>{districtSummary.counts.roads.toLocaleString('it-IT')}</strong><span>strade</span></div><div><strong>{districtSummary.counts.pois.toLocaleString('it-IT')}</strong><span>POI OSM</span></div></div>}
              <button className="button button-primary button-full" disabled={!data || loadingDistrict} onClick={() => setView('explore')}><Expand size={15} /> Esplora il quartiere in 3D</button>
            </section>
            <section className="panel city-how-to">
              <span className="eyebrow">CONTROLLI</span>
              <h3>La città è da vivere, non da completare</h3>
              <p>Trascina per orbitare, usa la rotella per zoomare e clicca un marker. Nella vista 3D: <strong>WASD</strong> per muoverti, <strong>C</strong> per cambiare telecamera, <strong>R</strong> per reimpostare la vista.</p>
              <p className="city-offline-note"><Compass size={14} /> Nessun tile live o servizio cartografico commerciale viene richiesto durante il gameplay.</p>
            </section>
          </aside>
        </div>
      ) : (
        <div className="city-explore-layout">
          <aside className="panel city-destination-panel">
            <header className="city-panel-header"><div><span className="eyebrow">DESTINATIONS</span><h3>Luoghi da esplorare</h3></div><span>{filteredDestinations.length}</span></header>
            <label className="city-search"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cerca galleria, museo, indirizzo…" aria-label="Cerca destinazioni" />{search && <button onClick={() => setSearch('')} aria-label="Cancella ricerca"><X size={13} /></button>}</label>
            <div className="city-kind-filters">{(['all', 'property', 'gallery', 'museum', 'other'] as const).map((kind) => <button key={kind} className={cx(kindFilter === kind && 'active')} onClick={() => setKindFilter(kind)}>{kind === 'all' ? 'Tutti' : kind === 'property' ? 'Immobili' : kind === 'gallery' ? 'Gallerie' : kind === 'museum' ? 'Musei' : 'Altri'}</button>)}</div>
            <div className="city-destination-list">
              {filteredDestinations.map((destination) => <button key={destination.id} className={cx('city-destination-card', selectedId === destination.id && 'active')} onClick={() => chooseDestination(destination.id)}><span className={cx('city-destination-kind', `kind-${destination.kind}`)}>{destination.kindLabel}</span><strong>{destination.name}</strong><small>{destination.address || `${destination.lat.toFixed(5)}, ${destination.lon.toFixed(5)}`}</small>{destination.simulated && <em>Posizione di gioco simulata</em>}</button>)}
              {filteredDestinations.length === 0 && <EmptyState title="Nessuna destinazione" description="Modifica la ricerca o il filtro per vedere altri luoghi." />}
            </div>
          </aside>

          <section className="city-viewport panel">
            <div ref={canvasContainer} className="city-canvas-container" />
            {!worldReady && !worldError && <div className="city-world-loading"><LoadingBlock label="Generazione della geometria 3D e dei marker" /></div>}
            {worldError && <div className="city-world-error"><Info size={22} /><strong>Vista 3D non disponibile</strong><p>{worldError}</p><button className="button button-outline" onClick={() => setView('map')}>Torna alla mappa</button></div>}
            <div className="city-viewport-top"><span className="city-live-badge"><i /> {data?.name} · {CITY_CAMERA_LABELS[cameraMode]}</span><span className="city-quality-badge">Qualità {quality === 'high' ? 'alta' : quality === 'medium' ? 'bilanciata' : 'essenziale'}</span></div>
            <div className="city-camera-controls" aria-label="Telecamere"><Camera size={15} />{CAMERA_MODES.map((mode) => <button key={mode} className={cx(cameraMode === mode && 'active')} onClick={() => changeCamera(mode)}>{CITY_CAMERA_LABELS[mode]}</button>)}</div>
            <div className="city-viewport-actions"><button className="icon-button" onClick={() => worldRef.current?.zoom(0.8)} aria-label="Ingrandisci"><Plus size={17} /></button><button className="icon-button" onClick={() => worldRef.current?.zoom(1.25)} aria-label="Riduci"><Minus size={17} /></button><button className="icon-button" onClick={resetWorld} aria-label="Reimposta vista"><RotateCcw size={16} /></button></div>
            <div className="city-viewport-help">Trascina · rotella · WASD · C telecamera · R reset</div>
            <div className="city-render-stats"><span>Draw call <strong>{stats?.drawCalls ?? '—'}</strong></span><span>Triangoli <strong>{stats ? stats.triangles.toLocaleString('it-IT') : '—'}</strong></span><span>Geometrie <strong>{stats?.geometries ?? '—'}</strong></span></div>
          </section>

          <aside className="panel city-inspector">
            {selected ? <>
              <header className="city-panel-header"><div><span className="eyebrow">DESTINAZIONE SELEZIONATA</span><h3>{selected.name}</h3></div><button className="icon-button" onClick={() => setSelectedId(null)} aria-label="Chiudi destinazione"><X size={16} /></button></header>
              <span className={cx('city-inspector-kind', `kind-${selected.kind}`)}>{selected.kindLabel}</span>
              <p className="city-inspector-address"><MapPin size={14} /> {selected.address || `${selected.lat.toFixed(5)}, ${selected.lon.toFixed(5)}`}</p>
              <p className="city-inspector-description">{selected.description}</p>
              {selected.simulated && <div className="city-simulated-note">Indirizzo e disponibilità sono dati di gioco simulati, non un annuncio reale.</div>}
              {access && <div className="city-access-card"><span className="eyebrow">ACCESSO ALLA RETE STRADALE</span><strong>{Math.round(access.distance)} m dal nodo OSM più vicino</strong><span>Nodo {access.node.id} · {access.node.lon.toFixed(5)}, {access.node.lat.toFixed(5)}</span><small>Il grafo A* è pronto per la navigazione della Fase 3; qui viene mostrato solo il punto di accesso.</small></div>}
              <button className="button button-primary button-full" onClick={exploreSelected}><Expand size={15} /> Centra la vista 3D</button>
              {selected.kind === 'property' && selected.status !== 'available' && <button className="button button-outline button-full" onClick={() => navigate('gallery')}><Building2 size={15} /> Apri la mia galleria 3D</button>}
            </> : <EmptyState icon={<MapPin size={25} />} title="Seleziona un luogo" description="Clicca un marker nella scena o una destinazione nell’elenco per vedere dettagli e accesso stradale." />}
            <div className="city-inspector-footer"><span className="eyebrow">FONTE GEOGRAFICA</span><p>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · ODbL 1.0</p><small>Estratto locale {data?.source.osmTimestamp?.slice(0, 10) ?? 'non disponibile'} · geometria procedurale originale</small></div>
          </aside>
        </div>
      )}
      <footer className="city-attribution-footer">Dati geografici © OpenStreetMap contributors, ODbL 1.0 · Asset 3D procedurali originali · Nessuna API cartografica a pagamento · <button onClick={() => setView('map')}>Mappa generale</button></footer>
    </div>
  );
}
