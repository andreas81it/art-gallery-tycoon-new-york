import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock3, Clapperboard, Ticket, UsersRound, Wine, UtensilsCrossed } from 'lucide-react';
import type { EventConfiguration, EventQuote, GalleryEvent } from '../../shared/types';
import { defaultEventConfiguration, EVENT_CATALOG } from '../../shared/event-catalog';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { cx, formatMoney } from '../lib/format';
import { EmptyState, LoadingBlock } from './ui';
import { EventSimulationModal } from './EventSimulationModal';

const DAYS = [{ value: 1, label: 'Lun' }, { value: 2, label: 'Mar' }, { value: 3, label: 'Mer' }, { value: 4, label: 'Gio' }, { value: 5, label: 'Ven' }, { value: 6, label: 'Sab' }, { value: 0, label: 'Dom' }];

function SelectField({ label, value, options, onChange }: { label: string; value: string; options: { key: string; label: string }[]; onChange: (value: string) => void }) {
  return <label className="field"><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>;
}

function optionLabel(options: { key: string; label: string }[], key: string): string {
  return options.find((option) => option.key === key)?.label ?? key;
}

function weeklyHours(days: number[], open: string, close: string): number {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return Math.round(days.length * Math.max(0, minutes(close) - minutes(open)) / 60 * 100) / 100;
}

export function EventsPage({ dashboard, onDashboard, notify }: GamePageProps) {
  const saveId = dashboard.save.id;
  const [playerPropertyId, setPlayerPropertyId] = useState(dashboard.properties[0]?.id ?? '');
  const property = dashboard.properties.find((item) => item.id === playerPropertyId) ?? dashboard.properties[0];
  const [openDays, setOpenDays] = useState<number[]>(property?.openDays ?? [1, 2, 3, 4, 5]);
  const [openTime, setOpenTime] = useState(property?.openTime ?? '10:00');
  const [closeTime, setCloseTime] = useState(property?.closeTime ?? '18:00');
  const [ticketPrice, setTicketPrice] = useState(property?.ticketPrice ?? 0);
  const [configuration, setConfiguration] = useState<EventConfiguration>(() => defaultEventConfiguration(dashboard.save.week));
  const [quote, setQuote] = useState<EventQuote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [events, setEvents] = useState<GalleryEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  useEffect(() => {
    if (!property) return;
    setOpenDays(property.openDays);
    setOpenTime(property.openTime);
    setCloseTime(property.closeTime);
    setTicketPrice(property.ticketPrice);
    setConfiguration((current) => ({ ...current, floorLevel: 0 }));
  }, [playerPropertyId]);

  useEffect(() => {
    let active = true;
    api.events(saveId).then((data) => { if (active) setEvents(data); }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [saveId, dashboard.save.updatedAt]);

  useEffect(() => {
    if (!property || configuration.title.trim().length < 2) {
      setQuote(null);
      setQuoteError('');
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      api.quoteEvent(saveId, property.id, configuration)
        .then((data) => { if (active) { setQuote(data); setQuoteError(''); } })
        .catch((reason) => { if (active) { setQuote(null); setQuoteError(reason.message); } });
    }, 280);
    return () => { active = false; window.clearTimeout(timer); };
  }, [saveId, property, configuration]);

  const hours = useMemo(() => weeklyHours(openDays, openTime, closeTime), [openDays, openTime, closeTime]);
  const plannedCount = events?.filter((event) => event.status === 'planned').length ?? 0;

  function update<K extends keyof EventConfiguration>(key: K, value: EventConfiguration[K]) {
    setQuote(null);
    setConfiguration((current) => ({ ...current, [key]: value }));
  }

  async function saveSchedule() {
    if (!property) return;
    setBusy(true);
    try {
      await api.updateSchedule(saveId, property.id, { openDays, openTime, closeTime, ticketPrice });
      onDashboard(await api.dashboard(saveId));
      notify('Orari, giorni e biglietto aggiornati: costi e visitatori ricalcolati.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Salvataggio non riuscito', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function createEvent() {
    if (!property || !quote) return;
    setBusy(true);
    try {
      const result = await api.createEvent(saveId, property.id, configuration);
      setEvents(result.events);
      onDashboard(result.dashboard);
      notify(`Evento programmato: ${configuration.title}. Costo ${formatMoney(quote.totalCost)} addebitato.`);
      setConfiguration(defaultEventConfiguration(dashboard.save.week));
      setQuote(null);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Creazione evento non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!property) return <EmptyState title="Prima serve una sede" description="Acquista o affitta una galleria per configurare orari, biglietti ed eventi." />;

  return (
    <div className="events-page">
      <section className="metric-grid metric-grid-4">
        <article className="metric-card"><Clock3 size={19} /><span>Apertura settimanale</span><strong>{hours} h</strong><small>{openDays.length} giorni · utenze ×{(Math.min(2.5, Math.max(0.25, hours / 40))).toFixed(2)}</small></article>
        <article className="metric-card"><Ticket size={19} /><span>Biglietto ordinario</span><strong>{formatMoney(ticketPrice)}</strong><small>Visitatori e ricavi simulati ogni settimana</small></article>
        <article className="metric-card"><CalendarDays size={19} /><span>Eventi programmati</span><strong>{plannedCount}</strong><small>{events?.filter((event) => event.status === 'completed').length ?? 0} già completati</small></article>
        <article className="metric-card"><UsersRound size={19} /><span>Ultimo report</span><strong>{dashboard.reports[0]?.visitorsCount ?? 0}</strong><small>Visitatori · {formatMoney(dashboard.reports[0]?.ticketRevenue ?? 0, true)} biglietti</small></article>
      </section>

      <section className="panel schedule-panel"><header className="panel-header"><div><span className="eyebrow">APERTURA ORDINARIA</span><h3>Orari, giorni e bigliettazione</h3></div><label className="compact-filter">Sede<select value={property.id} onChange={(event) => setPlayerPropertyId(event.target.value)}>{dashboard.properties.map((item) => <option key={item.id} value={item.id}>{item.property.name}</option>)}</select></label></header>
        <div className="schedule-form"><div className="day-picker"><span className="eyebrow">GIORNI DI APERTURA</span><div>{DAYS.map((day) => <button type="button" key={day.value} className={cx('chip', openDays.includes(day.value) && 'active')} onClick={() => setOpenDays((current) => current.includes(day.value) ? current.filter((value) => value !== day.value) : [...current, day.value])}>{day.label}</button>)}</div></div><label className="field"><span>Apertura</span><input type="time" value={openTime} onChange={(event) => setOpenTime(event.target.value)} /></label><label className="field"><span>Chiusura</span><input type="time" value={closeTime} onChange={(event) => setCloseTime(event.target.value)} /></label><label className="field"><span>Biglietto · USD</span><input type="number" min="0" max="1000" step="1" value={ticketPrice} onChange={(event) => setTicketPrice(Number(event.target.value))} /></label><button className="button button-primary" disabled={busy || openDays.length === 0} onClick={() => void saveSchedule()}>Salva programmazione</button></div>
        <p className="panel-note">Le utenze variano con le ore aperte; il personale ha un moltiplicatore da 0,55 a 1,80. Più orario aumenta anche i visitatori potenziali, mentre un biglietto troppo alto ne riduce la conversione.</p>
      </section>

      <div className="event-builder-grid">
        <section className="panel event-form-panel"><header className="panel-header"><div><span className="eyebrow">PROGRAMMAZIONE EXTRA</span><h3>Nuovo evento</h3></div></header><div className="event-form">
          <SelectField label="Tipologia" value={configuration.eventType} options={EVENT_CATALOG.types} onChange={(value) => update('eventType', value)} />
          <label className="field event-title-field"><span>Titolo</span><input value={configuration.title} maxLength={100} placeholder="Es. Notte dei collezionisti" onChange={(event) => update('title', event.target.value)} /></label>
          <label className="field"><span>Settimana</span><input type="number" min={dashboard.save.week + 1} max={dashboard.save.week + 12} value={configuration.eventWeek} onChange={(event) => update('eventWeek', Number(event.target.value))} /></label>
          <label className="field"><span>Piano</span><select value={configuration.floorLevel} onChange={(event) => update('floorLevel', Number(event.target.value))}>{Array.from({ length: property.property.floors }, (_, level) => <option key={level} value={level}>{level === 0 ? 'Piano terra' : `Piano ${level}`}</option>)}</select></label>
          <label className="field"><span>Biglietto evento · USD</span><input type="number" min="0" max="1000" value={configuration.ticketPrice} onChange={(event) => update('ticketPrice', Number(event.target.value))} /></label>
        </div>
        <div className="catering-grid">
          <fieldset><legend>Cibo</legend><SelectField label="Tipologia" value={configuration.foodType} options={EVENT_CATALOG.foods} onChange={(value) => update('foodType', value)} /><SelectField label="Qualità" value={configuration.foodQuality} options={EVENT_CATALOG.foodQualities} onChange={(value) => update('foodQuality', value)} /></fieldset>
          <fieldset><legend>Vino</legend><SelectField label="Selezione" value={configuration.wineType} options={EVENT_CATALOG.wineTypes} onChange={(value) => update('wineType', value)} />{['bianco', 'entrambi'].includes(configuration.wineType) && <SelectField label="Bianco" value={configuration.whiteWine} options={EVENT_CATALOG.whiteWines} onChange={(value) => update('whiteWine', value)} />}{['rosso', 'entrambi'].includes(configuration.wineType) && <SelectField label="Rosso" value={configuration.redWine} options={EVENT_CATALOG.redWines} onChange={(value) => update('redWine', value)} />}<SelectField label="Qualità" value={configuration.wineQuality} options={EVENT_CATALOG.beverageQualities} onChange={(value) => update('wineQuality', value)} /></fieldset>
          <fieldset><legend>Cocktail</legend><SelectField label="Tipologia" value={configuration.cocktailType} options={EVENT_CATALOG.cocktails} onChange={(value) => update('cocktailType', value)} /><SelectField label="Qualità" value={configuration.cocktailQuality} options={EVENT_CATALOG.beverageQualities} onChange={(value) => update('cocktailQuality', value)} /></fieldset>
          <fieldset><legend>Champagne</legend><SelectField label="Tipologia" value={configuration.champagneType} options={EVENT_CATALOG.champagne} onChange={(value) => update('champagneType', value)} /><SelectField label="Qualità" value={configuration.champagneQuality} options={EVENT_CATALOG.beverageQualities} onChange={(value) => update('champagneQuality', value)} /></fieldset>
          <fieldset><legend>Succhi e analcolici</legend><SelectField label="Tipologia" value={configuration.softDrinkType} options={EVENT_CATALOG.softDrinks} onChange={(value) => update('softDrinkType', value)} /><SelectField label="Qualità" value={configuration.softDrinkQuality} options={EVENT_CATALOG.beverageQualities} onChange={(value) => update('softDrinkQuality', value)} /></fieldset>
        </div>
        </section>

        <aside className="panel event-quote-panel"><span className="eyebrow">PREVENTIVO LIVE</span><h3>{configuration.title || 'Configura il tuo evento'}</h3>{configuration.title.trim().length < 2 ? <p className="panel-note">Inserisci un titolo per calcolare costi ed effetti.</p> : !quote ? <LoadingBlock label={quoteError || 'Calcolo del preventivo'} /> : <><div className="quote-total"><span>Costo autorizzato</span><strong>{formatMoney(quote.totalCost)}</strong><small>Liquidità disponibile {formatMoney(dashboard.metrics.cash)}</small></div><dl className="quote-breakdown"><div><dt>Location e produzione</dt><dd>{formatMoney(quote.baseCost)}</dd></div><div><dt>Cibo</dt><dd>{formatMoney(quote.foodCost)}</dd></div><div><dt>Bevande</dt><dd>{formatMoney(quote.beverageCost)}</dd></div><div><dt>Personale evento</dt><dd>{formatMoney(quote.staffCost)}</dd></div></dl><div className="quote-effects"><span>Ospiti attesi <strong>{quote.expectedVisitors}</strong></span><span>Ricavo potenziale <strong>{formatMoney(quote.potentialRevenue)}</strong></span><span>Qualità <strong>{quote.qualityScore}/100</strong></span><span>Reputazione <strong>+{quote.reputationEffect}</strong></span><span>Popolarità <strong>+{quote.popularityEffect}</strong></span><span>Bonus vendite <strong>+{Math.round(quote.salesEffect * 100)}%</strong></span></div><button className="button button-primary button-large button-full" disabled={busy || dashboard.metrics.cash < quote.totalCost} onClick={() => void createEvent()}>Programma e addebita {formatMoney(quote.totalCost)}</button></>}{quoteError && <div className="form-error">{quoteError}</div>}</aside>
      </div>

      <section className="panel events-list-panel"><header className="panel-header"><div><span className="eyebrow">PROGRAMMAZIONE</span><h3>Eventi della galleria</h3></div><span>{events?.length ?? 0} totali</span></header>{error && <div className="form-error">{error}</div>}{!events ? <LoadingBlock label="Caricamento eventi" /> : events.length === 0 ? <EmptyState title="Nessun evento programmato" description="Configura catering e bevande per creare il primo evento straordinario." /> : <div className="event-card-grid">{events.map((event) => {
        const weeksToGo = event.eventWeek - dashboard.save.week;
        const catering = [event.configuration.foodType, event.configuration.wineType, event.configuration.cocktailType, event.configuration.champagneType, event.configuration.softDrinkType].filter((key) => key && key !== 'none');
        return <article key={event.id} className={cx('event-card', event.status)}>
          <header><span className={cx('event-status', event.status)}>{event.status === 'planned' ? 'Programmato' : event.status === 'completed' ? 'Completato' : 'Annullato'}</span><span className="eyebrow">{optionLabel(EVENT_CATALOG.types, event.eventType)}</span></header>
          <h3>{event.title}</h3>
          <p className="event-card-meta">Settimana {event.eventWeek} · Piano {event.floorLevel === 0 ? 'terra' : event.floorLevel} · {event.status === 'planned' ? (weeksToGo > 0 ? `tra ${weeksToGo} settimane` : 'in corso') : `${event.actualVisitors ?? 0} partecipanti`}</p>
          <div className="event-card-catering"><span><UtensilsCrossed size={13} /> {optionLabel(EVENT_CATALOG.foods, event.configuration.foodType)}</span><span><Wine size={13} /> {catering.length - 1 > 0 ? `${catering.length - 1} bevande` : optionLabel(EVENT_CATALOG.wineTypes, event.configuration.wineType)}</span></div>
          <div className="event-card-numbers"><div><span>{event.status === 'completed' ? 'Partecipanti' : 'Ospiti attesi'}</span><strong>{event.actualVisitors ?? event.expectedVisitors}</strong></div><div><span>{event.status === 'completed' ? 'Ricavo' : 'Biglietto'}</span><strong>{formatMoney(event.status === 'completed' ? event.revenue : event.ticketPrice)}</strong></div><div><span>Costo</span><strong>{formatMoney(event.totalCost)}</strong></div></div>
          <button className="button button-primary button-full" onClick={() => setSelectedEventId(event.id)}><Clapperboard size={15} /> {event.status === 'completed' ? 'Rivivi la simulazione 3D e il report' : 'Anteprima simulazione 3D'}</button>
        </article>;
      })}</div>}</section>
      {selectedEventId && <EventSimulationModal saveId={saveId} eventId={selectedEventId} onClose={() => setSelectedEventId(null)} />}
    </div>
  );
}
