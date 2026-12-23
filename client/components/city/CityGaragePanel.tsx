import { useState } from 'react';
import { Car, Check, Gauge, KeyRound, RotateCcw, Warehouse } from 'lucide-react';
import {
  VEHICLE_CATALOG,
  VEHICLE_CATALOG_BY_KEY,
  VEHICLE_COLORS,
  type CityGarage,
  type CityVehicleTelemetry,
  type VehicleCatalogKey,
} from '../../../shared/vehicle';
import { cx, formatMoney } from '../../lib/format';
import { EmptyState } from '../ui';

export function CityGaragePanel({ garage, cash, busy, telemetry, districtName, onPurchase, onActivate, onEnter, onExit, onPark, onReset, onFocus }: {
  garage: CityGarage | null;
  cash: number;
  busy: boolean;
  telemetry: CityVehicleTelemetry;
  districtName: string;
  onPurchase: (key: VehicleCatalogKey, color: string) => void;
  onActivate: (vehicleId: string) => void;
  onEnter: () => void;
  onExit: () => void;
  onPark: () => void;
  onReset: () => void;
  onFocus: () => void;
}) {
  const [catalogKey, setCatalogKey] = useState<VehicleCatalogKey>('executive');
  const [color, setColor] = useState<string>(VEHICLE_COLORS[0].value);
  const active = garage?.vehicles.find((vehicle) => vehicle.id === garage.activeVehicleId) ?? null;
  const activeSpecs = active ? VEHICLE_CATALOG_BY_KEY[active.catalogKey] : null;
  const selected = VEHICLE_CATALOG_BY_KEY[catalogKey];
  const driving = telemetry.driving;

  return (
    <aside className="panel city-destination-panel city-garage-panel">
      <header className="city-panel-header"><div><span className="eyebrow">GARAGE · FASE 2</span><h3>Le tue automobili</h3></div><Warehouse size={19} /></header>
      <div className="city-garage-scroll">
        {active && activeSpecs ? <section className="city-garage-active">
          <div className="city-garage-vehicle-title"><span className="city-vehicle-swatch" style={{ background: active.color }} /><div><span className="eyebrow">VEICOLO ATTIVO</span><h4>{activeSpecs.brand} {activeSpecs.name}</h4></div></div>
          <p>{activeSpecs.bodyLabel} · {districtName}</p>
          <div className="city-garage-status"><span className={cx('status-dot', !telemetry.parked && 'pulsing')} />{driving ? telemetry.parked ? 'Guida in pausa · parcheggio inserito' : 'Guida attiva' : 'Veicolo parcheggiato e salvato'}</div>
          <div className="city-garage-actions">
            <button className="button button-primary button-small" disabled={busy} onClick={driving ? onExit : onEnter}><KeyRound size={14} />{driving ? 'Esci dall’auto · E' : 'Guida · E'}</button>
            <button className="button button-outline button-small" disabled={busy || !driving} onClick={onPark}>{telemetry.parked ? 'Riprendi guida · P' : 'Parcheggia · P'}</button>
            <button className="button button-outline button-small" disabled={busy} onClick={onReset}><RotateCcw size={13} /> Recupera su strada · R</button>
            <button className="button button-ghost button-small" disabled={busy} onClick={onFocus}><Gauge size={13} /> Inquadra il veicolo</button>
          </div>
          <div className="city-vehicle-specs">
            <div><span>Velocità max</span><strong>{activeSpecs.topSpeedKmh} km/h</strong></div>
            <div><span>Accelerazione</span><strong>{activeSpecs.acceleration.toFixed(1)} m/s²</strong></div>
            <div><span>Trazione</span><strong>{activeSpecs.drivetrain}</strong></div>
            <div><span>Massa</span><strong>{activeSpecs.mass.toLocaleString('it-IT')} kg</strong></div>
            <div><span>Consumo</span><strong>{activeSpecs.consumption}</strong></div>
            <div><span>Valore residuo</span><strong>{formatMoney(active.residualValue, true)}</strong></div>
          </div>
        </section> : <EmptyState icon={<Car size={25} />} title="Garage vuoto" description="Acquista la prima automobile dal catalogo qui sotto. Verrà attivata e posizionata su una strada di Chelsea." />}

        {garage && garage.vehicles.length > 1 && <section className="city-garage-section">
          <span className="eyebrow">I TUOI VEICOLI</span>
          <div className="city-owned-vehicles">{garage.vehicles.map((vehicle) => {
            const specs = VEHICLE_CATALOG_BY_KEY[vehicle.catalogKey];
            return <button key={vehicle.id} disabled={busy || vehicle.active} className={cx(vehicle.active && 'active')} onClick={() => onActivate(vehicle.id)}><span className="city-vehicle-swatch" style={{ background: vehicle.color }} /><span><strong>{specs.brand} {specs.name}</strong><small>{specs.bodyLabel} · {formatMoney(vehicle.residualValue, true)}</small></span>{vehicle.active && <Check size={14} />}</button>;
          })}</div>
        </section>}

        <section className="city-garage-section city-vehicle-catalog">
          <span className="eyebrow">CATALOGO PERSONALE</span>
          <label>Modello<select aria-label="Modello da acquistare" value={catalogKey} onChange={(event) => setCatalogKey(event.target.value as VehicleCatalogKey)}>{VEHICLE_CATALOG.map((item) => <option key={item.key} value={item.key}>{item.brand} {item.name} · {item.bodyLabel}</option>)}</select></label>
          <h4>{selected.brand} {selected.name}</h4>
          <p>{selected.description}</p>
          <div className="city-catalog-price"><span>Prezzo</span><strong>{formatMoney(selected.price)}</strong></div>
          <div className="city-color-picker" aria-label="Colore della vernice">{VEHICLE_COLORS.map((option) => <button key={option.value} className={cx(color === option.value && 'active')} style={{ background: option.value }} onClick={() => setColor(option.value)} aria-label={`Colore ${option.name}`} aria-pressed={color === option.value} />)}</div>
          <button className="button button-primary button-full" disabled={busy || cash < selected.price} onClick={() => onPurchase(catalogKey, color)}><Car size={15} /> Acquista e attiva · {formatMoney(selected.price, true)}</button>
          {cash < selected.price && <small className="city-garage-warning">Liquidità disponibile insufficiente.</small>}
        </section>
      </div>
      <footer className="city-garage-footer">Acquisto, veicolo attivo, quartiere, posizione e parcheggio sono salvati nel database della partita.</footer>
    </aside>
  );
}
