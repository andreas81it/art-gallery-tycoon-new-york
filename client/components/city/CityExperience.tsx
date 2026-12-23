import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Building2, Camera, Car, Compass, Expand,
  GalleryHorizontalEnd, Gauge, Hand, Info, KeyRound, Map as MapIcon, MapPin, Minus, Plus,
  RotateCcw, Search, Volume2, Warehouse, X,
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
import {
  EMPTY_VEHICLE_TELEMETRY,
  VEHICLE_CATALOG_BY_KEY,
  type CityGarage,
  type CityVehiclePosition,
  type CityVehicleTelemetry,
  type VehicleCatalogKey,
} from '../../../shared/vehicle';
import { api } from '../../lib/api';
import { loadCityDistrict, loadCityIndex } from '../../lib/city/data';
import { destinationsForDistrict } from '../../lib/city/destinations';
import { RoadNetworkManager } from '../../lib/city/road-network';
import type { VehicleTouchControl } from '../../lib/city/vehicle-manager';
import { CityWorldManager } from '../../lib/city/world';
import { cx } from '../../lib/format';
import { EmptyState, LoadingBlock } from '../ui';
import { CityGaragePanel } from './CityGaragePanel';
import { CityStrategicMap } from './CityStrategicMap';

const EXPLORE_CAMERA_MODES: CityCameraMode[] = ['top', 'isometric', 'free', 'cinematic'];
const DRIVING_CAMERA_MODES: CityCameraMode[] = ['chase', 'cockpit', 'cinematic', 'top'];
const COLLISION_LABELS = { building: 'Ostacolo: edificio', road: 'Limite della carreggiata', bounds: 'Limite del quartiere' };

export function CityExperience({ dashboard, properties, navigate, notify, onDashboard }: {
  dashboard: DashboardData;
  properties: Property[];
  navigate: (page: PageName) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
  onDashboard: (dashboard: DashboardData) => void;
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
  const [garageOpen, setGarageOpen] = useState(false);
  const [garage, setGarage] = useState<CityGarage | null>(null);
  const [garageBusy, setGarageBusy] = useState(false);
  const [telemetry, setTelemetry] = useState<CityVehicleTelemetry>({ ...EMPTY_VEHICLE_TELEMETRY });
  const canvasContainer = useRef<HTMLDivElement>(null);
  const worldRef = useRef<CityWorldManager | null>(null);
  const loadSequence = useRef(0);
  const garageRef = useRef<CityGarage | null>(null);
  const cameraModeRef = useRef(cameraMode);
  const mountedRef = useRef(true);
  const persistSequence = useRef(0);
  const quality = dashboard.save.settings.quality;
  const saveId = dashboard.save.id;
  const destinations = useMemo(() => data ? destinationsForDistrict(data, properties) : [], [data, properties]);
  cameraModeRef.current = cameraMode;

  const updateGarage = useCallback((next: CityGarage) => {
    garageRef.current = next;
    if (mountedRef.current) setGarage(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    loadCityIndex().then((result) => {
      if (active) setIndex(result);
    }).catch((reason) => {
      if (active) setIndexError(reason instanceof Error ? reason.message : 'Mappa città non disponibile');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    garageRef.current = null;
    setGarage(null);
    api.garage(saveId).then((result) => {
      if (active) updateGarage(result);
    }).catch((reason) => {
      if (active) notify(reason instanceof Error ? reason.message : 'Garage non disponibile', 'error');
    });
    return () => { active = false; };
  }, [saveId, notify, updateGarage]);

  const loadDistrict = useCallback(async (id: CityDistrictId, explore: boolean) => {
    worldRef.current?.flushVehicle();
    const sequence = ++loadSequence.current;
    setDistrictId(id);
    setLoadingDistrict(true);
    setWorldError('');
    setSelectedId(null);
    setData(null);
    setStats(null);
    setTelemetry({ ...EMPTY_VEHICLE_TELEMETRY });
    setCameraMode('isometric');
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
  const activeVehicle = garage?.vehicles.find((vehicle) => vehicle.id === garage.activeVehicleId) ?? null;
  const activeSpecs = activeVehicle ? VEHICLE_CATALOG_BY_KEY[activeVehicle.catalogKey] : null;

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
  const handleVehicleTelemetry = useCallback((next: CityVehicleTelemetry) => setTelemetry(next), []);
  const handleVehicleNotice = useCallback((message: string, tone?: 'success' | 'error') => notify(message, tone), [notify]);
  const handleVehiclePersist = useCallback((vehicleId: string, position: CityVehiclePosition) => {
    const sequence = ++persistSequence.current;
    api.saveVehiclePosition(saveId, vehicleId, position).then((next) => {
      if (sequence === persistSequence.current) updateGarage(next);
    }).catch((reason) => {
      if (mountedRef.current && sequence === persistSequence.current) notify(reason instanceof Error ? reason.message : 'Salvataggio del veicolo non riuscito', 'error');
    });
  }, [saveId, notify, updateGarage]);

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
          onVehicleTelemetry: handleVehicleTelemetry,
          onVehiclePersist: handleVehiclePersist,
          onVehicleNotice: handleVehicleNotice,
        });
        worldRef.current = world;
        world.setDistrict(data, destinations);
        if (garageRef.current) world.setGarage(garageRef.current);
        world.setCameraMode(cameraModeRef.current);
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
  }, [view, data, destinations, quality, handleWorldSelect, handleStats, handleCameraChange, handleWorldError, handleVehicleTelemetry, handleVehiclePersist, handleVehicleNotice]);

  useEffect(() => {
    if (garage && worldReady) worldRef.current?.setGarage(garage);
  }, [garage, worldReady]);

  useEffect(() => {
    if (view !== 'explore' || !worldReady || garageOpen) return;
    if (selected) worldRef.current?.focusDestination(selected);
    else worldRef.current?.clearSelection();
  }, [selected, view, worldReady, garageOpen]);

  useEffect(() => {
    if (garageOpen && worldReady) worldRef.current?.focusVehicle();
  }, [garageOpen, worldReady, garage?.activeVehicleId]);

  const chooseDestination = useCallback((id: string) => {
    setGarageOpen(false);
    setSelectedId(id);
  }, []);

  function exploreSelected() {
    if (!selected) return;
    setGarageOpen(false);
    setView('explore');
  }

  function changeCamera(mode: CityCameraMode) {
    setCameraMode(mode);
    worldRef.current?.setCameraMode(mode);
  }

  function resetWorld() {
    if (telemetry.driving) {
      worldRef.current?.resetVehicle();
      return;
    }
    setSelectedId(null);
    worldRef.current?.resetView();
  }

  function selectDistrict(id: CityDistrictId) {
    setGarageOpen(false);
    void loadDistrict(id, false);
  }

  function openGarage() {
    setSelectedId(null);
    if (!data) void loadDistrict('chelsea', true);
    else setView('explore');
    setGarageOpen(true);
  }

  async function purchase(key: VehicleCatalogKey, color: string) {
    setGarageBusy(true);
    try {
      const result = await api.purchaseVehicle(saveId, key, color);
      updateGarage(result.garage);
      onDashboard(result.dashboard);
      notify('Veicolo acquistato, attivato e pronto per la guida.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Acquisto del veicolo non riuscito', 'error');
    } finally {
      setGarageBusy(false);
    }
  }

  async function activate(vehicleId: string) {
    setGarageBusy(true);
    worldRef.current?.flushVehicle();
    try {
      const result = await api.activateVehicle(saveId, vehicleId);
      updateGarage(result.garage);
      onDashboard(result.dashboard);
      notify('Veicolo attivo aggiornato.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Selezione del veicolo non riuscita', 'error');
    } finally {
      setGarageBusy(false);
    }
  }

  function touchProps(control: VehicleTouchControl) {
    const release = () => worldRef.current?.setTouchControl(control, false);
    return {
      onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        worldRef.current?.setTouchControl(control, true);
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onContextMenu: (event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault(),
    };
  }

  const districtSummary = index?.districts.find((item) => item.id === districtId) ?? null;
  const cameraModes = telemetry.driving ? DRIVING_CAMERA_MODES : EXPLORE_CAMERA_MODES;
  const speed = Math.abs(Math.round(telemetry.speedKmh));

  if (indexError) return <EmptyState icon={<MapIcon size={26} />} title="Mappa città non disponibile" description={indexError} />;
  if (!index) return <LoadingBlock label="Caricamento della geografia locale di New York" />;

  return (
    <div className="city-experience">
      <div className="info-banner"><Info size={17} /><p><strong>Fase 2 · garage e automobile personale guidabile.</strong> Guida, collisioni, parcheggio e salvataggio sono operativi. Taxi, autista, traffico NPC, semafori, meteo e integrazione agenda arrivano nelle fasi successive.</p></div>
      <div className="city-toolbar panel">
        <div className="city-view-tabs" role="tablist" aria-label="Vista della città">
          <button role="tab" aria-selected={view === 'map' && !garageOpen} className={cx(view === 'map' && !garageOpen && 'active')} onClick={() => { setGarageOpen(false); setView('map'); }}><MapIcon size={15} /> Mappa generale</button>
          <button role="tab" aria-selected={view === 'explore' && !garageOpen} className={cx(view === 'explore' && !garageOpen && 'active')} disabled={!data} onClick={() => { setGarageOpen(false); setView('explore'); }}><Expand size={15} /> Esplora in 3D</button>
          <button role="tab" aria-selected={garageOpen} className={cx(garageOpen && 'active')} onClick={openGarage}><Warehouse size={15} /> Garage</button>
        </div>
        <div className="city-district-tabs" aria-label="Quartieri disponibili">
          {index.districts.map((district) => <button key={district.id} className={cx(districtId === district.id && 'active')} onClick={() => selectDistrict(district.id)}>{district.name}<span>{district.counts.buildings.toLocaleString('it-IT')} edifici</span></button>)}
        </div>
        <button className="button button-outline button-small" onClick={() => { worldRef.current?.flushVehicle(); navigate('gallery'); }}><GalleryHorizontalEnd size={14} /> Torna alla galleria</button>
      </div>

      {view === 'map' && !garageOpen ? (
        <div className="city-map-layout">
          <section className="city-map-main panel">
            <CityStrategicMap index={index} districtId={districtId} destinations={destinations} selectedDestinationId={selectedId} onDistrictSelect={selectDistrict} onDestinationSelect={chooseDestination} />
            {loadingDistrict && <div className="city-map-loading"><LoadingBlock label="Caricamento del quartiere e delle destinazioni" /></div>}
          </section>
          <aside className="city-map-sidebar">
            <section className="panel city-district-detail">
              <span className="eyebrow">NEW YORK · FASE 2</span>
              <h2>{districtSummary?.name ?? 'Scegli un quartiere'}</h2>
              <p>{districtSummary ? 'Esplora la geografia reale, guida la tua automobile e raggiunge le destinazioni culturali sulla rete stradale locale.' : 'Seleziona Chelsea, SoHo o Tribeca dalla mappa o dai tab per caricare il relativo dataset locale.'}</p>
              {districtSummary && <div className="city-district-numbers"><div><strong>{districtSummary.counts.buildings.toLocaleString('it-IT')}</strong><span>edifici</span></div><div><strong>{districtSummary.counts.roads.toLocaleString('it-IT')}</strong><span>strade</span></div><div><strong>{districtSummary.counts.pois.toLocaleString('it-IT')}</strong><span>POI OSM</span></div></div>}
              <button className="button button-primary button-full" disabled={!data || loadingDistrict} onClick={() => setView('explore')}><Expand size={15} /> Esplora il quartiere in 3D</button>
              <button className="button button-outline button-full city-map-garage-button" onClick={openGarage}><Warehouse size={15} /> Apri il garage</button>
            </section>
            <section className="panel city-how-to">
              <span className="eyebrow">CONTROLLI</span>
              <h3>La città è da vivere, non da completare</h3>
              <p>A piedi: <strong>WASD</strong> per muovere la vista, <strong>C</strong> per la telecamera, <strong>R</strong> per reimpostare. In auto: <strong>W/S</strong> acceleratore e freno-retromarcia, <strong>A/D</strong> sterzo, <strong>Spazio</strong> freno a mano, <strong>E</strong> entrare/uscire, <strong>P</strong> parcheggiare.</p>
              <p className="city-offline-note"><Compass size={14} /> Nessun tile live, asset commerciale o servizio cartografico a pagamento viene richiesto durante il gameplay.</p>
            </section>
          </aside>
        </div>
      ) : (
        <div className={cx('city-explore-layout', garageOpen && 'city-garage-open')}>
          {garageOpen ? <CityGaragePanel garage={garage} cash={dashboard.metrics.cash} busy={garageBusy || !garage} telemetry={telemetry} districtName={data?.name ?? 'Chelsea'} onPurchase={(key, color) => void purchase(key, color)} onActivate={(id) => void activate(id)} onEnter={() => worldRef.current?.enterActiveVehicle()} onExit={() => worldRef.current?.exitActiveVehicle()} onPark={() => worldRef.current?.toggleParked()} onReset={() => worldRef.current?.resetVehicle()} onFocus={() => worldRef.current?.focusVehicle()} /> : <aside className="panel city-destination-panel">
            <header className="city-panel-header"><div><span className="eyebrow">DESTINATIONS</span><h3>Luoghi da esplorare</h3></div><span>{filteredDestinations.length}</span></header>
            <label className="city-search"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cerca galleria, museo, indirizzo…" aria-label="Cerca destinazioni" />{search && <button onClick={() => setSearch('')} aria-label="Cancella ricerca"><X size={13} /></button>}</label>
            <div className="city-kind-filters">{(['all', 'property', 'gallery', 'museum', 'other'] as const).map((kind) => <button key={kind} className={cx(kindFilter === kind && 'active')} onClick={() => setKindFilter(kind)}>{kind === 'all' ? 'Tutti' : kind === 'property' ? 'Immobili' : kind === 'gallery' ? 'Gallerie' : kind === 'museum' ? 'Musei' : 'Altri'}</button>)}</div>
            <div className="city-destination-list">
              {filteredDestinations.map((destination) => <button key={destination.id} className={cx('city-destination-card', selectedId === destination.id && 'active')} onClick={() => chooseDestination(destination.id)}><span className={cx('city-destination-kind', `kind-${destination.kind}`)}>{destination.kindLabel}</span><strong>{destination.name}</strong><small>{destination.address || `${destination.lat.toFixed(5)}, ${destination.lon.toFixed(5)}`}</small>{destination.simulated && <em>Posizione di gioco simulata</em>}</button>)}
              {filteredDestinations.length === 0 && <EmptyState title="Nessuna destinazione" description="Modifica la ricerca o il filtro per vedere altri luoghi." />}
            </div>
          </aside>}

          <section className={cx('city-viewport', 'panel', telemetry.driving && 'driving')}>
            <div ref={canvasContainer} className="city-canvas-container" />
            {!worldReady && !worldError && <div className="city-world-loading"><LoadingBlock label="Generazione della geometria 3D e dei marker" /></div>}
            {worldError && <div className="city-world-error"><Info size={22} /><strong>Vista 3D non disponibile</strong><p>{worldError}</p><button className="button button-outline" onClick={() => setView('map')}>Torna alla mappa</button></div>}
            <div className="city-viewport-top"><span className="city-live-badge"><i /> {data?.name} · {CITY_CAMERA_LABELS[cameraMode]}</span><span className="city-quality-badge">Qualità {quality === 'high' ? 'alta' : quality === 'medium' ? 'bilanciata' : 'essenziale'}</span></div>
            {activeVehicle && <button className="city-vehicle-entry" disabled={!worldReady || garageBusy} onClick={() => telemetry.driving ? worldRef.current?.exitActiveVehicle() : worldRef.current?.enterActiveVehicle()}><KeyRound size={14} />{telemetry.driving ? 'Esci dall’auto · E' : `Guida ${activeSpecs?.name ?? 'auto'} · E`}</button>}
            {(telemetry.driving || garageOpen) && telemetry.vehicleId && <div className="city-drive-hud" data-x={telemetry.x} data-z={telemetry.z} data-heading={telemetry.heading} data-speed={telemetry.speedKmh} data-gear={telemetry.gear}>
              <div className="city-speed-block"><Gauge size={17} /><strong className="city-speed-value">{speed}</strong><span>km/h</span><b>{telemetry.gear}</b></div>
              <span>{activeSpecs?.brand} {activeSpecs?.name}</span>
              <small className={cx(telemetry.collision && 'collision')}>{telemetry.collision ? COLLISION_LABELS[telemetry.collision] : telemetry.parkingLabel}</small>
            </div>}
            <div className="city-camera-controls" aria-label="Telecamere"><Camera size={15} />{cameraModes.map((mode) => <button key={mode} className={cx(cameraMode === mode && 'active')} onClick={() => changeCamera(mode)}>{CITY_CAMERA_LABELS[mode]}</button>)}</div>
            <div className="city-viewport-actions">{!telemetry.driving && <><button className="icon-button" onClick={() => worldRef.current?.zoom(0.8)} aria-label="Ingrandisci"><Plus size={17} /></button><button className="icon-button" onClick={() => worldRef.current?.zoom(1.25)} aria-label="Riduci"><Minus size={17} /></button></>}<button className="icon-button" onClick={resetWorld} aria-label={telemetry.driving ? 'Riposiziona veicolo' : 'Reimposta vista'}><RotateCcw size={16} /></button></div>
            <div className="city-viewport-help">{telemetry.driving ? 'W/S acceleratore e retromarcia · A/D sterzo · Spazio freno a mano · C telecamera · P sosta · R recupero' : 'Trascina · rotella · WASD · C telecamera · E auto · R reset'}</div>
            <div className="city-render-stats"><span>Draw call <strong>{stats?.drawCalls ?? '—'}</strong></span><span>Triangoli <strong>{stats ? stats.triangles.toLocaleString('it-IT') : '—'}</strong></span><span>Geometrie <strong>{stats?.geometries ?? '—'}</strong></span></div>
            {telemetry.driving && <div className="city-touch-controls" aria-label="Controlli dell’automobile">
              <div className="city-touch-steering"><button {...touchProps('left')} className="city-touch-left" aria-label="Sterza a sinistra"><ArrowLeft size={21} /></button><button {...touchProps('right')} className="city-touch-right" aria-label="Sterza a destra"><ArrowRight size={21} /></button></div>
              <div className="city-touch-secondary"><button className="city-touch-camera" aria-label="Cambia telecamera" onClick={() => { const next = DRIVING_CAMERA_MODES[(DRIVING_CAMERA_MODES.indexOf(cameraMode) + 1) % DRIVING_CAMERA_MODES.length]; changeCamera(next); }}><Camera size={17} /></button><button className="city-touch-horn" aria-label="Clacson" onClick={() => worldRef.current?.horn()}><Volume2 size={17} /></button><button {...touchProps('handbrake')} className="city-touch-handbrake" aria-label="Freno a mano"><Hand size={17} /><span>Freno a mano</span></button></div>
              <div className="city-touch-pedals"><button {...touchProps('reverse')} className="city-touch-reverse" aria-label="Freno e retromarcia"><ArrowDown size={22} /></button><button {...touchProps('brake')} className="city-touch-brake" aria-label="Freno"><Hand size={19} /></button><button {...touchProps('accelerator')} className="city-touch-accelerator" aria-label="Acceleratore"><ArrowUp size={24} /></button></div>
            </div>}
          </section>

          {garageOpen ? <aside className="panel city-inspector city-drive-inspector">
            <header className="city-panel-header"><div><span className="eyebrow">TELEMETRIA DI GUIDA</span><h3>{activeSpecs ? `${activeSpecs.brand} ${activeSpecs.name}` : 'Nessun veicolo attivo'}</h3></div><Car size={19} /></header>
            {activeVehicle ? <>
              <div className="city-drive-readout"><div><strong>{speed}</strong><span>km/h</span></div><b>{telemetry.gear}</b></div>
              <div className="city-position-grid"><div><span>Quartiere</span><strong>{data?.name}</strong></div><div><span>Posizione X</span><strong>{telemetry.x.toFixed(1)} m</strong></div><div><span>Posizione Z</span><strong>{telemetry.z.toFixed(1)} m</strong></div><div><span>Orientamento</span><strong>{telemetry.heading.toFixed(2)} rad</strong></div></div>
              <div className={cx('city-parking-status', telemetry.parkingAllowed && 'allowed')}><strong>{telemetry.parked ? 'Parcheggio inserito' : 'Parcheggio disponibile'}</strong><p>{telemetry.parkingLabel}</p></div>
              {telemetry.collision && <div className="city-collision-status"><strong>{COLLISION_LABELS[telemetry.collision]}</strong><p>Il veicolo è stato fermato o rallentato. Usa R per riposizionarlo in un punto stradale sicuro.</p></div>}
              <div className="city-driving-manual"><span className="eyebrow">COMANDI</span><p><kbd>W</kbd>/<kbd>↑</kbd> acceleratore · <kbd>S</kbd>/<kbd>↓</kbd> freno e retromarcia</p><p><kbd>A</kbd><kbd>D</kbd> sterzo · <kbd>Spazio</kbd> freno a mano</p><p><kbd>E</kbd> entrare/uscire · <kbd>C</kbd> telecamera · <kbd>H</kbd> clacson</p><p><kbd>P</kbd> parcheggio · <kbd>R</kbd> recupero su strada</p></div>
              <button className="button button-outline button-full" onClick={() => worldRef.current?.focusVehicle()}>Inquadra il veicolo</button>
              <p className="city-save-note">La posizione viene salvata agli eventi principali e a intervalli limitati durante la guida, senza scrivere a ogni frame.</p>
            </> : <EmptyState icon={<Car size={25} />} title="Nessuna automobile" description="Scegli un modello dal catalogo e acquistalo per generare il relativo modello 3D sulla strada." />}
          </aside> : <aside className="panel city-inspector">
            {selected ? <>
              <header className="city-panel-header"><div><span className="eyebrow">DESTINAZIONE SELEZIONATA</span><h3>{selected.name}</h3></div><button className="icon-button" onClick={() => setSelectedId(null)} aria-label="Chiudi destinazione"><X size={16} /></button></header>
              <span className={cx('city-inspector-kind', `kind-${selected.kind}`)}>{selected.kindLabel}</span>
              <p className="city-inspector-address"><MapPin size={14} /> {selected.address || `${selected.lat.toFixed(5)}, ${selected.lon.toFixed(5)}`}</p>
              <p className="city-inspector-description">{selected.description}</p>
              {selected.simulated && <div className="city-simulated-note">Indirizzo e disponibilità sono dati di gioco simulati, non un annuncio reale.</div>}
              {access && <div className="city-access-card"><span className="eyebrow">ACCESSO ALLA RETE STRADALE</span><strong>{Math.round(access.distance)} m dal nodo OSM più vicino</strong><span>Nodo {access.node.id} · {access.node.lon.toFixed(5)}, {access.node.lat.toFixed(5)}</span><small>Il grafo A* sarà collegato al navigatore della Fase 3; qui viene mostrato il punto di accesso.</small></div>}
              <button className="button button-primary button-full" onClick={exploreSelected}><Expand size={15} /> Centra la vista 3D</button>
              {selected.kind === 'property' && selected.status !== 'available' && <button className="button button-outline button-full" onClick={() => navigate('gallery')}><Building2 size={15} /> Apri la mia galleria 3D</button>}
            </> : <EmptyState icon={<MapPin size={25} />} title="Seleziona un luogo" description="Clicca un marker nella scena o una destinazione nell’elenco per vedere dettagli e accesso stradale." />}
            <div className="city-inspector-footer"><span className="eyebrow">FONTE GEOGRAFICA</span><p>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · ODbL 1.0</p><small>Estratto locale {data?.source.osmTimestamp?.slice(0, 10) ?? 'non disponibile'} · geometria procedurale originale</small></div>
          </aside>}
        </div>
      )}
      <footer className="city-attribution-footer">Dati geografici © OpenStreetMap contributors, ODbL 1.0 · Veicoli e asset 3D procedurali originali · Nessuna API commerciale · <button onClick={() => { setGarageOpen(false); setView('map'); }}>Mappa generale</button></footer>
    </div>
  );
}
