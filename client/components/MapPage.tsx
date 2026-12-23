import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Check, Info, MapPin, Ruler, Sun, Warehouse } from 'lucide-react';
import type { Property } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { cx, formatMoney } from '../lib/format';
import { NewYorkMap } from './NewYorkMap';
import { ConfirmDialog, EmptyState, LoadingBlock } from './ui';

const CityExperience = lazy(() => import('./city/CityExperience').then((module) => ({ default: module.CityExperience })));

export function MapPage({ dashboard, onDashboard, notify, navigate }: GamePageProps) {
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [borough, setBorough] = useState('all');
  const [neighborhood, setNeighborhood] = useState('all');
  const [status, setStatus] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingMode, setPendingMode] = useState<'purchase' | 'rent' | null>(null);
  const [busy, setBusy] = useState(false);
  const saveId = dashboard.save.id;
  const [mode, setMode] = useState<'properties' | 'city'>('properties');

  const loadProperties = useCallback(async () => {
    setError('');
    try {
      const data = await api.properties(saveId);
      setProperties(data);
      setSelectedId((current) => current ?? data[0]?.id ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Caricamento immobili non riuscito');
    } finally {
      setLoading(false);
    }
  }, [saveId]);

  useEffect(() => { loadProperties(); }, [loadProperties, dashboard.save.week, dashboard.save.gameDate]);

  const neighborhoods = useMemo(() => [...new Set(properties.filter((property) => borough === 'all' || property.borough === borough).map((property) => property.neighborhood))].sort(), [properties, borough]);
  const filtered = useMemo(() => properties.filter((property) =>
    (borough === 'all' || property.borough === borough)
    && (neighborhood === 'all' || property.neighborhood === neighborhood)
    && (status === 'all' || property.status === status),
  ), [properties, borough, neighborhood, status]);
  const selected = properties.find((property) => property.id === selectedId) ?? null;

  const selectProperty = useCallback((property: Property) => {
    setSelectedId(property.id);
  }, []);

  async function acquire() {
    if (!selected || !pendingMode) return;
    setBusy(true);
    try {
      const result = await api.acquireProperty(saveId, selected.id, pendingMode);
      onDashboard(result);
      setProperties((current) => current.map((property) => property.id === selected.id ? { ...property, status: pendingMode === 'purchase' ? 'owned' : 'rented' } : property));
      notify(pendingMode === 'purchase' ? 'Immobile acquistato e registrato nel patrimonio.' : 'Affitto firmato: deposito e primo canone addebitati.');
      setPendingMode(null);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Operazione non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  const acquisitionCost = selected && pendingMode ? pendingMode === 'purchase' ? selected.price : selected.deposit + selected.monthlyRent : 0;

  return (
    <div className="map-page">
      <div className="map-mode-tabs" role="tablist" aria-label="Sezioni della mappa">
        <button role="tab" aria-selected={mode === 'properties'} className={cx(mode === 'properties' && 'active')} onClick={() => setMode('properties')}><Building2 size={16} /> Immobili</button>
        <button role="tab" aria-selected={mode === 'city'} className={cx(mode === 'city' && 'active')} onClick={() => setMode('city')}><MapPin size={16} /> Città 3D · Fase 4</button>
      </div>
      {mode === 'properties' ? <>
      <div className="info-banner"><Info size={17} /><p><strong>Geografia reale, mercato simulato.</strong> Coordinate e cartografia provengono da OpenStreetMap; indirizzi civici, annunci, prezzi e disponibilità sono generati dal mondo di gioco.</p></div>
      <div className="map-filters"><div><label>Borough<select value={borough} onChange={(event) => { setBorough(event.target.value); setNeighborhood('all'); }}><option value="all">Tutti</option><option>Manhattan</option><option>Brooklyn</option><option>Queens</option></select></label><label>Quartiere<select value={neighborhood} onChange={(event) => setNeighborhood(event.target.value)}><option value="all">Tutti i quartieri</option>{neighborhoods.map((name) => <option key={name}>{name}</option>)}</select></label><label>Disponibilità<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Tutti gli annunci</option><option value="available">Disponibili</option><option value="owned">Acquistati</option><option value="rented">Affittati</option></select></label></div><span>{filtered.length} immobili</span></div>
      {error && <div className="form-error">{error}</div>}
      <div className="map-layout">
        <aside className="property-list-panel"><header><span className="eyebrow">AVAILABLE STOCK</span><h3>Immobili nel mondo</h3></header>{loading ? <LoadingBlock label="Ricerca degli annunci" /> : <div className="property-list">{filtered.map((property) => <button key={property.id} className={cx('property-list-card', selectedId === property.id && 'active')} data-floors={property.floors} data-rooms={property.rooms} onClick={() => selectProperty(property)}><div><span className={cx('property-status', property.status)}>{property.status === 'available' ? 'Disponibile' : property.status === 'owned' ? 'Proprietà' : 'Affitto'}</span><span>{property.borough}</span></div><h4>{property.name}</h4><p><MapPin size={12} /> {property.neighborhood}</p><footer><strong>{formatMoney(property.price, true)}</strong><span>{property.area} m²</span></footer></button>)}{filtered.length === 0 && <EmptyState title="Nessun immobile" description="Modifica i filtri per vedere altri annunci." />}</div>}</aside>
        <NewYorkMap properties={filtered} selectedId={selectedId} onSelect={selectProperty} />
        <aside className="property-detail-panel">{selected ? <>
          <div className="property-detail-hero"><Building2 size={30} /><span className={cx('property-status', selected.status)}>{selected.status === 'available' ? 'Disponibile' : selected.status === 'owned' ? 'Tua proprietà' : 'Tua sede in affitto'}</span><h2>{selected.name}</h2><p><MapPin size={14} /> {selected.address}<br />{selected.neighborhood}, {selected.borough}</p></div>
          <div className="property-price"><span>Prezzo di vendita</span><strong>{formatMoney(selected.price)}</strong><small>oppure {formatMoney(selected.monthlyRent)} / mese</small></div>
          <div className="property-specs"><div><Ruler size={15} /><span>Superficie</span><strong>{selected.area} m²</strong></div><div><Warehouse size={15} /><span>Sale / piani</span><strong>{selected.rooms} / {selected.floors}</strong></div><div><Sun size={15} /><span>Luminosità</span><strong>{selected.luminosity}%</strong></div><div><Building2 size={15} /><span>Soffitti</span><strong>{selected.ceilingHeight} m</strong></div></div>
          <div className="property-detail-copy"><div><span>Condizione</span><strong>{selected.condition}</strong></div><div><span>Vetrine</span><strong>{selected.storefront ? 'Presenti' : 'Assenti'}</strong></div><div><span>Costi di gestione</span><strong>{formatMoney(selected.monthlyCost)} / mese</strong></div><div><span>Ristrutturazione stimata</span><strong>{formatMoney(selected.renovationCost)}</strong></div></div>
          <div className="potential-block"><span>Potenziale espositivo <strong>{selected.exhibitionPotential}/100</strong></span><div><i style={{ width: `${selected.exhibitionPotential}%` }} /></div></div>
          {selected.status === 'available' ? <div className="acquire-actions"><button className="button button-primary button-full" disabled={dashboard.metrics.cash < selected.price} onClick={() => setPendingMode('purchase')}>Acquista immobile</button><button className="button button-outline button-full" disabled={dashboard.metrics.cash < selected.deposit + selected.monthlyRent} onClick={() => setPendingMode('rent')}>Affitta · deposito + 1° canone</button>{dashboard.metrics.cash < selected.price && <small>Liquidità attuale insufficiente per questa soluzione.</small>}</div> : <div className="owned-banner"><Check size={17} /> Immobile già associato alla tua galleria.</div>}
        </> : <EmptyState icon={<MapPin size={25} />} title="Seleziona un marker" description="Scegli un immobile dalla mappa o dall’elenco per vedere la scheda completa." />}</aside>
      </div>
      {selected && pendingMode && <ConfirmDialog title={pendingMode === 'purchase' ? 'Confermare l’acquisto?' : 'Firmare il contratto di affitto?'} description={<div className="acquisition-confirm"><strong>{selected.name}</strong><p>{selected.address}, {selected.neighborhood}</p><div><span>{pendingMode === 'purchase' ? 'Prezzo immobile' : 'Deposito cauzionale'}</span><strong>{formatMoney(pendingMode === 'purchase' ? selected.price : selected.deposit)}</strong></div>{pendingMode === 'rent' && <div><span>Primo canone</span><strong>{formatMoney(selected.monthlyRent)}</strong></div>}<div className="total"><span>Totale immediato</span><strong>{formatMoney(acquisitionCost)}</strong></div><div><span>Liquidità residua</span><strong>{formatMoney(dashboard.metrics.cash - acquisitionCost)}</strong></div><p>Gli oneri di gestione di {formatMoney(selected.monthlyCost)} mensili saranno addebitati ogni quattro settimane.</p></div>} confirmLabel={pendingMode === 'purchase' ? 'Conferma acquisto' : 'Conferma affitto'} busy={busy} onClose={() => setPendingMode(null)} onConfirm={acquire} />}
      </> : <Suspense fallback={<LoadingBlock label="Caricamento del modulo città 3D" />}><CityExperience dashboard={dashboard} properties={properties} navigate={navigate} notify={notify} onDashboard={onDashboard} /></Suspense>}
    </div>
  );
}
