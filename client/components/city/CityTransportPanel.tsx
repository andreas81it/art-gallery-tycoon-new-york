import { useEffect, useMemo, useState } from 'react';
import { Ban, Car, Check, Clock, DoorOpen, MapPin, Navigation, Route, SkipForward, UserRound } from 'lucide-react';
import { CITY_DISTRICT_NAMES, type CityDestination, type CityPoint } from '../../../shared/city';
import {
  quoteTransport,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_STATUS_LABELS,
  TRANSPORT_TIME_SCALE,
  type CityTransportTelemetry,
  type CityTransportTrip,
  type TransportMode,
} from '../../../shared/transport';
import { navigationProgress } from '../../lib/city/navigation';
import type { CityNavigation } from '../../lib/city/navigation';
import { cx, formatMoney } from '../../lib/format';
import { EmptyState } from '../ui';

function distanceLabel(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(1)} km` : `${Math.round(value)} m`;
}

function durationLabel(seconds: number): string {
  const minutes = Math.max(0, Math.round(seconds / 60));
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${Math.max(1, minutes)} min`;
}

export function CityTransportPanel({ navigation, origin, destination, position, activeTrip, telemetry, running, busy, hasPersonalVehicle, error, appointmentId, interdistrict = false, onNavigate, onBook, onResume, onSkip, onCancel, onDismiss, onOpenAppointment, onEnter }: {
  navigation: CityNavigation | null;
  origin: CityDestination | null;
  destination: CityDestination;
  position: CityPoint | null;
  activeTrip: CityTransportTrip | null;
  telemetry: CityTransportTelemetry;
  running: boolean;
  busy: boolean;
  hasPersonalVehicle: boolean;
  error: string;
  appointmentId: string | null;
  interdistrict?: boolean;
  onNavigate: () => void;
  onBook: (mode: TransportMode) => void;
  onResume: () => void;
  onSkip: () => void;
  onCancel: () => void;
  onDismiss: () => void;
  onOpenAppointment: () => void;
  onEnter?: () => void;
}) {
  const [mode, setMode] = useState<TransportMode>('taxi');
  useEffect(() => {
    if (interdistrict && mode === 'automatic') setMode('taxi');
  }, [interdistrict, mode]);
  const active = activeTrip && (activeTrip.status === 'waiting' || activeTrip.status === 'in_progress') ? activeTrip : null;
  const routeOrigin = activeTrip?.origin ?? origin;
  const routeDestination = activeTrip?.destination ?? destination;
  const interdistrictKey = `${routeOrigin?.districtId ?? 'unknown'}-${routeDestination.districtId}`;
  const interdistrictLabel = routeOrigin ? `${CITY_DISTRICT_NAMES[routeOrigin.districtId]}–${CITY_DISTRICT_NAMES[routeDestination.districtId]}` : 'Percorso interquartiere';
  const quote = useMemo(() => navigation ? quoteTransport(mode, navigation.distance, navigation.durationSeconds) : null, [mode, navigation]);
  const progress = useMemo(() => navigation && position ? navigationProgress(navigation, position, running ? telemetry.progress * navigation.distance : undefined) : null, [navigation, position, running, telemetry.progress]);

  if (activeTrip) {
    const currentProgress = running ? telemetry.progress : activeTrip.progress;
    const remaining = running
      ? telemetry.remainingSeconds
      : activeTrip.status === 'waiting'
        ? activeTrip.waitSeconds
        : activeTrip.durationSeconds * (1 - currentProgress) / TRANSPORT_TIME_SCALE;
    return (
      <div className="city-transport-panel" data-trip-id={activeTrip.id} data-trip-status={activeTrip.status}>
        <header className="city-panel-header"><div><span className="eyebrow">CITY TRANSPORT · FASI 3–7</span><h4>{TRANSPORT_MODE_LABELS[activeTrip.mode]}</h4></div><Route size={19} /></header>
        <div className="city-transport-destination"><MapPin size={15} /><div><strong>{activeTrip.destination.name}</strong><span>{activeTrip.destination.address || activeTrip.destination.kindLabel}</span></div></div>
        {interdistrict && <div className="city-interdistrict-note" data-interdistrict={interdistrictKey}><Route size={14} /><span>Percorso {interdistrictLabel} · taxi o autista; il trasferimento automatico resta locale.</span></div>}
        <div className={cx('city-transport-status', `status-${activeTrip.status}`)}><strong>{TRANSPORT_STATUS_LABELS[activeTrip.status]}</strong><span>{activeTrip.status === 'waiting' ? 'Il veicolo sta raggiungendo il punto di partenza.' : activeTrip.status === 'in_progress' ? 'Puoi cambiare telecamera o consultare il percorso.' : activeTrip.status === 'completed' ? 'Arrivo registrato nel salvataggio e nell’agenda.' : 'Il viaggio è stato annullato.'}</span></div>
        {activeTrip.status === 'in_progress' && progress?.instruction && <div className="city-next-turn" data-instruction={progress.instruction.kind}><Navigation size={17} /><div><span>Prossima indicazione · tra {distanceLabel(progress.distanceToInstruction)}</span><strong>{progress.instruction.text}</strong></div></div>}
        {(activeTrip.status === 'waiting' || activeTrip.status === 'in_progress') && <>
          <div className="city-transport-progress"><div><span>Avanzamento</span><strong>{Math.round(currentProgress * 100)}%</strong></div><i><b style={{ width: `${currentProgress * 100}%` }} /></i></div>
          <div className="city-transport-metrics"><div><Clock size={14} /><span>Tempo stimato</span><strong>{activeTrip.status === 'waiting' ? `${Math.ceil(remaining)} s` : durationLabel(remaining * TRANSPORT_TIME_SCALE)}</strong></div><div><Route size={14} /><span>Distanza</span><strong>{distanceLabel(activeTrip.distance * (1 - currentProgress))}</strong></div><div><Car size={14} /><span>Costo</span><strong>{formatMoney(activeTrip.cost)}</strong></div></div>
        </>}
        {activeTrip.status === 'completed' && <div className="city-arrival-card"><Check size={18} /><div><strong>Sei arrivato a destinazione</strong><p>{appointmentId || activeTrip.appointmentId ? 'L’appuntamento risulta arrivato e pronto per essere gestito dall’agenda.' : 'La posizione e l’orario cittadino sono stati salvati.'}</p></div></div>}
        <div className="city-transport-actions">
          {active && !running && <button className="button button-primary button-full" disabled={busy} onClick={onResume}><Navigation size={15} /> Riprendi il viaggio</button>}
          {active && running && <button className="button button-primary button-full" disabled={busy} onClick={onSkip}><SkipForward size={15} /> Salta il trasferimento</button>}
          {active && <button className="button button-ghost button-full" disabled={busy} onClick={onCancel}><Ban size={15} /> Annulla viaggio</button>}
          {!active && <button className="button button-outline button-full" onClick={onDismiss}>Pianifica un altro percorso</button>}
          {activeTrip.status === 'completed' && destination.experience && onEnter && <button className="button button-primary button-full" data-arrival-enter={destination.experience.type} onClick={onEnter}><DoorOpen size={15} /> {destination.experience.entryLabel}</button>}
          {(appointmentId || activeTrip.appointmentId) && activeTrip.status === 'completed' && <button className="button button-outline button-full" onClick={onOpenAppointment}>Apri l’appuntamento in agenda</button>}
        </div>
        <p className="city-transport-note">Il costo è già registrato nel ledger. L’annullamento prima della partenza prevede il rimborso; il tempo di gioco avanza all’attesa e all’arrivo.</p>
      </div>
    );
  }

  return (
    <div className="city-transport-panel">
      <header className="city-panel-header"><div><span className="eyebrow">NAVIGATORE · FASE 7</span><h4>Pianifica lo spostamento</h4></div><Navigation size={19} /></header>
      <div className="city-route-endpoints"><div><span>Partenza</span><strong>{origin?.name ?? 'Posizione non disponibile'}</strong></div><i /><div><span>Destinazione</span><strong>{destination.name}</strong></div></div>
      {interdistrict && <div className="city-interdistrict-note" data-interdistrict={interdistrictKey}><Route size={14} /><span>Percorso {interdistrictLabel} · taxi o autista; il trasferimento automatico resta locale.</span></div>}
      {error && <div className="city-route-error">{error}</div>}
      {navigation ? <>
        <div className="city-route-summary"><div><Route size={16} /><strong>{distanceLabel(navigation.distance)}</strong><span>percorso stradale</span></div><div><Clock size={16} /><strong>{durationLabel(navigation.durationSeconds)}</strong><span>stima A*</span></div></div>
        {progress?.instruction && <div className="city-next-turn" data-instruction={progress.instruction.kind}><Navigation size={17} /><div><span>Prossima indicazione · tra {distanceLabel(progress.distanceToInstruction)}</span><strong>{progress.instruction.text}</strong></div></div>}
        <div className="city-route-instructions">{navigation.instructions.slice(0, 5).map((instruction, index) => <div key={`${instruction.atDistance}-${index}`}><span>{instruction.atDistance === 0 ? 'Partenza' : distanceLabel(instruction.atDistance)}</span><p>{instruction.text}</p></div>)}</div>
        <button className="button button-outline button-full" disabled={busy || !hasPersonalVehicle} onClick={onNavigate}><Car size={15} /> Guida con il navigatore</button>
        {!hasPersonalVehicle && <p className="city-transport-note">Acquista e attiva un’auto nel garage per usare il navigatore durante la guida o il trasferimento automatico.</p>}
        <div className="city-transport-modes" role="group" aria-label="Modalità di trasporto">
          {(Object.keys(TRANSPORT_MODE_LABELS) as TransportMode[]).map((item) => <button key={item} className={cx(mode === item && 'active')} disabled={busy || (item === 'automatic' && (!hasPersonalVehicle || interdistrict))} onClick={() => setMode(item)}>{item === 'taxi' ? <Car size={16} /> : item === 'chauffeur' ? <UserRound size={16} /> : <Navigation size={16} />}<span>{TRANSPORT_MODE_LABELS[item]}</span></button>)}
        </div>
        {quote && <div className="city-transport-quote"><div><span>{mode === 'automatic' ? 'Nessun costo di servizio' : 'Preventivo registrato al momento della prenotazione'}</span><strong>{formatMoney(quote.cost)}</strong></div><p>{quote.waitSeconds > 0 ? `Attesa simulata ${quote.waitSeconds} s · ` : ''}Tempo di gioco stimato: {quote.waitGameMinutes + quote.travelGameMinutes} min</p><button className="button button-primary button-full" disabled={busy || (mode === 'automatic' && (!hasPersonalVehicle || interdistrict))} onClick={() => onBook(mode)}>{mode === 'taxi' ? 'Chiama un taxi' : mode === 'chauffeur' ? 'Prenota l’autista' : 'Avvia trasferimento automatico'}</button></div>}
      </> : !error && <EmptyState icon={<Route size={24} />} title="Calcolo del percorso" description="Stiamo collegando origine e destinazione alla rete stradale OSM." />}
      {appointmentId && <p className="city-transport-note">Il viaggio sarà collegato all’appuntamento selezionato in agenda.</p>}
    </div>
  );
}
