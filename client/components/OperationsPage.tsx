import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle, Archive, BriefcaseBusiness, Coffee, Hammer, Lightbulb,
  Monitor, Music2, Power, ShieldCheck, UserMinus, UserPlus, UsersRound, Wrench,
} from 'lucide-react';
import type { Artwork, Employee, GalleryPlan, InstallationDefinition, InstallationResponse, StaffResponse } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api, type ConservationData } from '../lib/api';
import { cx, formatMoney } from '../lib/format';
import { ConfirmDialog, EmptyState, LoadingBlock } from './ui';

type Tab = 'staff' | 'installations' | 'conservation';
type Confirmation = {
  key: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  action: () => Promise<boolean>;
};

const CONDITION_LABELS: Record<Artwork['conditionStatus'], string> = {
  ok: 'Integra',
  damaged: 'Danneggiata',
  under_restoration: 'In restauro',
  stolen: 'Rubata',
};

const KIND_LABELS: Record<InstallationDefinition['kind'], string> = {
  area: 'Area',
  security: 'Sicurezza',
  conservation: 'Conservazione',
  lighting: 'Illuminazione',
  media: 'Multimedia',
  service: 'Servizio',
};

function installationIcon(kind: InstallationDefinition['kind'], key?: string) {
  if (key === 'filodiffusione') return <Music2 size={20} />;
  if (kind === 'area' || kind === 'service') return <Coffee size={20} />;
  if (kind === 'security') return <ShieldCheck size={20} />;
  if (kind === 'conservation') return <Archive size={20} />;
  if (kind === 'lighting') return <Lightbulb size={20} />;
  return <Monitor size={20} />;
}

function restorationQuote(artwork: Artwork, discount: number): { cost: number; weeks: number } {
  const damage = Math.max(1, 100 - artwork.condition);
  const base = 400 + artwork.currentValue * (damage / 100) * 0.22;
  return {
    cost: Math.round(base * (1 - discount) * 100) / 100,
    weeks: Math.min(5, 1 + Math.ceil(damage / 25)),
  };
}

export function OperationsPage({ dashboard, onDashboard, notify, openArtwork, navigate }: GamePageProps) {
  const saveId = dashboard.save.id;
  const [tab, setTab] = useState<Tab>('staff');
  const [staff, setStaff] = useState<StaffResponse | null>(null);
  const [installations, setInstallations] = useState<InstallationResponse | null>(null);
  const [conservation, setConservation] = useState<ConservationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('attention');
  const [propertyId, setPropertyId] = useState(dashboard.properties[0]?.id ?? '');
  const [installationFloor, setInstallationFloor] = useState(0);
  const [propertyPlan, setPropertyPlan] = useState<GalleryPlan | null>(null);
  const [busyId, setBusyId] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const selectedPropertyId = dashboard.properties.some((property) => property.id === propertyId)
    ? propertyId
    : dashboard.properties[0]?.id ?? '';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([api.staff(saveId), api.installations(saveId), api.conservation(saveId)])
      .then(([staffData, installationData, conservationData]) => {
        if (!active) return;
        setStaff(staffData);
        setInstallations(installationData);
        setConservation(conservationData);
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Caricamento non riuscito'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [saveId, dashboard.save.updatedAt]);

  useEffect(() => {
    if (!dashboard.properties.some((property) => property.id === propertyId)) {
      setPropertyId(dashboard.properties[0]?.id ?? '');
    }
  }, [dashboard.properties, propertyId]);

  useEffect(() => {
    let active = true;
    setPropertyPlan(null);
    if (!selectedPropertyId) return;
    api.galleryPlan(saveId, selectedPropertyId)
      .then((plan) => { if (active) setPropertyPlan(plan); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Caricamento dei piani non riuscito'); });
    return () => { active = false; };
  }, [saveId, selectedPropertyId, dashboard.save.updatedAt]);

  useEffect(() => {
    const floors = propertyPlan?.floors ?? [];
    if (floors.length > 0 && !floors.some((floor) => floor.level === installationFloor)) {
      setInstallationFloor(floors[0].level);
    }
  }, [propertyPlan, installationFloor]);

  const roles = useMemo(() => {
    if (!staff) return [];
    return [...new Set([...staff.candidates, ...staff.employees].map((employee) => employee.role))].sort();
  }, [staff]);

  async function perform(key: string, action: () => Promise<void>, success: string): Promise<boolean> {
    setBusyId(key);
    try {
      await action();
      notify(success);
      return true;
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Operazione non riuscita', 'error');
      return false;
    } finally {
      setBusyId('');
    }
  }

  function hire(employee: Employee): Promise<boolean> {
    return perform(`hire-${employee.id}`, async () => {
      const result = await api.hireEmployee(saveId, employee.id);
      setStaff(result.staff);
      onDashboard(result.dashboard);
    }, `${employee.name} è stato assunto come ${employee.role}.`);
  }

  function askDismiss(employee: Employee) {
    setConfirmation({
      key: `dismiss-${employee.id}`,
      title: `Licenziare ${employee.name}?`,
      description: <p>Il ruolo di <strong>{employee.role}</strong> cesserà immediatamente. Verrai addebitata una mensilità di preavviso di <strong>{formatMoney(employee.salary)}</strong>; il salario ricorrente sarà rimosso.</p>,
      confirmLabel: 'Conferma licenziamento',
      destructive: true,
      action: () => perform(`dismiss-${employee.id}`, async () => {
        const result = await api.dismissEmployee(saveId, employee.id);
        setStaff(result.staff);
        onDashboard(result.dashboard);
      }, 'Dipendente licenziato e costi ricorrenti aggiornati.'),
    });
  }

  function askInstall(definition: InstallationDefinition) {
    const property = dashboard.properties.find((item) => item.id === selectedPropertyId);
    const floor = propertyPlan?.floors.find((item) => item.level === installationFloor);
    if (!property || !floor) {
      notify('Seleziona una sede e un piano valido', 'error');
      return;
    }
    setConfirmation({
      key: `install-${definition.key}`,
      title: `Installare ${definition.name}?`,
      description: <div><p>{definition.description}</p><p>Sede: <strong>{property.property.name}</strong> · Piano <strong>{floor.name}</strong></p><p>Costo iniziale <strong>{formatMoney(definition.cost)}</strong>, poi {formatMoney(definition.monthlyCost)} ogni quattro settimane.</p><small>{definition.effectLabel}</small></div>,
      confirmLabel: 'Conferma installazione',
      action: () => perform(`install-${definition.key}`, async () => {
        const result = await api.install(saveId, property.id, definition.key, floor.level);
        setInstallations(result.installations);
        onDashboard(result.dashboard);
      }, `Installazione completata: ${definition.name}.`),
    });
  }

  function toggleInstallation(installation: InstallationResponse['installed'][number]) {
    void perform(`toggle-${installation.id}`, async () => {
      const result = await api.setInstallationActive(saveId, installation.id, !installation.active);
      setInstallations(result.installations);
      onDashboard(result.dashboard);
    }, installation.active ? 'Installazione disattivata: effetti e costi ricorrenti sospesi.' : 'Installazione riattivata.');
  }

  function locateInstallation(installation: InstallationResponse['installed'][number]) {
    const floor = propertyPlan?.floors.find((item) => item.level === installationFloor);
    if (!floor) {
      notify('Seleziona un piano valido', 'error');
      return;
    }
    void perform(`locate-${installation.id}`, async () => {
      const result = await api.setInstallationFloor(saveId, installation.id, floor.level);
      setInstallations(result.installations);
      onDashboard(result.dashboard);
    }, `${installation.name} collocata al ${floor.name.toLowerCase()}.`);
  }

  function askRestore(artwork: Artwork) {
    if (!conservation) return;
    const quote = restorationQuote(artwork, conservation.restorationDiscount);
    setConfirmation({
      key: `restore-${artwork.id}`,
      title: `Avviare il restauro di ${artwork.title}?`,
      description: <div><p>Condizione attuale: <strong>{artwork.condition}/100</strong>.</p><p>Costo <strong>{formatMoney(quote.cost)}</strong> e durata stimata di <strong>{quote.weeks} settimane</strong>.</p><p>L’opera sarà temporaneamente indisponibile per vendita e prestito. Il laboratorio e i restauratori attivi riducono il costo.</p></div>,
      confirmLabel: 'Avvia restauro',
      action: () => perform(`restore-${artwork.id}`, async () => {
        const result = await api.restoreArtwork(saveId, artwork.id);
        onDashboard(result.dashboard);
        setConservation(await api.conservation(saveId));
      }, 'Restauro avviato e costo registrato.'),
    });
  }

  function askRecovery(artwork: Artwork) {
    if (!conservation) return;
    const cost = Math.round((1000 + artwork.currentValue * 0.025) * 100) / 100;
    const chance = Math.min(88, 28 + conservation.securityScore / 1.6);
    setConfirmation({
      key: `recover-${artwork.id}`,
      title: `Finanziare il recupero di ${artwork.title}?`,
      description: <div><p>Costo dell’operazione: <strong>{formatMoney(cost)}</strong>, addebitato anche in caso di esito negativo.</p><p>Probabilità stimata di recupero: <strong>{chance.toFixed(0)}%</strong>, basata sul punteggio di sicurezza {conservation.securityScore}/100.</p><p>Potrai tentare nuovamente nella settimana successiva. Un’opera recuperata sarà danneggiata e dovrà essere restaurata.</p></div>,
      confirmLabel: 'Finanzia recupero',
      action: () => perform(`recover-${artwork.id}`, async () => {
        const result = await api.recoverArtwork(saveId, artwork.id);
        onDashboard(result.dashboard);
        setConservation(await api.conservation(saveId));
      }, 'Esito del recupero registrato: controlla il nuovo stato dell’opera.'),
    });
  }

  const filteredCandidates = staff?.candidates.filter((employee) => !roleFilter || employee.role === roleFilter) ?? [];
  const installedHere = installations?.installed.filter((installation) => installation.playerPropertyId === selectedPropertyId) ?? [];
  const installedKeys = new Set(installedHere.map((installation) => installation.key));
  const visibleArtworks = conservation?.artworks.filter((artwork) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'attention') return artwork.conditionStatus !== 'ok' || artwork.condition < 100;
    return artwork.conditionStatus === statusFilter;
  }) ?? [];
  const payroll = staff?.employees.reduce((total, employee) => total + employee.salary, 0) ?? 0;

  return (
    <div className="operations-page">
      <section className="metric-grid metric-grid-4">
        <article className="metric-card"><UsersRound size={19} /><span>Organico attivo</span><strong>{dashboard.metrics.staffCount}</strong><small>Salari base {formatMoney(payroll, true)} · orario in Eventi</small></article>
        <article className="metric-card"><BriefcaseBusiness size={19} /><span>Installazioni attive</span><strong>{dashboard.metrics.activeInstallations}</strong><small>Aree, sicurezza e conservazione</small></article>
        <article className="metric-card"><ShieldCheck size={19} /><span>Punteggio sicurezza</span><strong>{dashboard.metrics.securityScore}/100</strong><small>Riduce furti e migliora i recuperi</small></article>
        <article className="metric-card"><AlertTriangle size={19} /><span>Opere da attenzionare</span><strong>{dashboard.metrics.damagedArtworks + dashboard.metrics.stolenArtworks}</strong><small>{dashboard.metrics.damagedArtworks} {dashboard.metrics.damagedArtworks === 1 ? 'danneggiata' : 'danneggiate'} · {dashboard.metrics.stolenArtworks} {dashboard.metrics.stolenArtworks === 1 ? 'rubata' : 'rubate'}</small></article>
      </section>

      <div className="operations-tabs" role="tablist" aria-label="Operazioni della galleria">
        <button role="tab" aria-selected={tab === 'staff'} className={cx(tab === 'staff' && 'active')} onClick={() => setTab('staff')}><UsersRound size={17} /> Personale <span>{dashboard.metrics.staffCount}</span></button>
        <button role="tab" aria-selected={tab === 'installations'} className={cx(tab === 'installations' && 'active')} onClick={() => setTab('installations')}><Wrench size={17} /> Aree & strumenti <span>{dashboard.metrics.activeInstallations}</span></button>
        <button role="tab" aria-selected={tab === 'conservation'} className={cx(tab === 'conservation' && 'active')} onClick={() => setTab('conservation')}><Hammer size={17} /> Conservazione <span>{dashboard.metrics.damagedArtworks + dashboard.metrics.stolenArtworks}</span></button>
      </div>

      {error && <div className="form-error">{error}</div>}
      {loading && !staff ? <LoadingBlock label="Caricamento delle operazioni" /> : <>
        {tab === 'staff' && staff && <div className="operations-section">
          <section className="panel"><header className="panel-header"><div><span className="eyebrow">ORGANIZATION</span><h3>Il tuo team</h3></div><span>{formatMoney(payroll)} / mese</span></header>{staff.employees.length === 0 ? <EmptyState icon={<UsersRound size={25} />} title="Nessun dipendente attivo" description="Assumi un profilo specifico: competenze e affidabilità modificano vendite, conservazione, sicurezza e restauri." /> : <div className="staff-grid">{staff.employees.map((employee) => <EmployeeCard key={employee.id} employee={employee} action={<button className="button button-ghost button-small" disabled={busyId === `dismiss-${employee.id}`} onClick={() => askDismiss(employee)}><UserMinus size={15} /> Licenzia</button>} />)}</div>}</section>
          <section className="panel"><header className="panel-header"><div><span className="eyebrow">TALENT SCOUTING</span><h3>Candidati per professione</h3></div><label className="compact-filter">Ruolo<select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="">Tutti i ruoli</option>{roles.map((role) => <option key={role}>{role}</option>)}</select></label></header><div className="staff-grid">{filteredCandidates.map((employee) => <EmployeeCard key={employee.id} employee={employee} action={<button className="button button-primary button-small" disabled={busyId === `hire-${employee.id}` || dashboard.metrics.cash < employee.hiringCost} onClick={() => void hire(employee)}><UserPlus size={15} /> Assumi · {formatMoney(employee.hiringCost, true)}</button>} />)}</div>{filteredCandidates.length === 0 && <EmptyState title="Nessun candidato per questo ruolo" description="Seleziona un’altra professione." />}</section>
        </div>}

        {tab === 'installations' && installations && <div className="operations-section">
          <section className="panel installation-toolbar"><div><span className="eyebrow">SEDE E PIANO DI INSTALLAZIONE</span><h3>Configura gli spazi operativi</h3></div>{dashboard.properties.length > 0 ? <><label className="compact-filter">Sede<select value={selectedPropertyId} onChange={(event) => setPropertyId(event.target.value)}>{dashboard.properties.map((property) => <option key={property.id} value={property.id}>{property.property.name} · {property.property.neighborhood}</option>)}</select></label><label className="compact-filter">Piano<select aria-label="Piano di installazione" value={installationFloor} disabled={!propertyPlan} onChange={(event) => setInstallationFloor(Number(event.target.value))}>{propertyPlan?.floors.map((floor) => <option key={floor.id} value={floor.level}>{floor.name} · {floor.rooms.length} sale</option>)}</select></label></> : <button className="button button-primary" onClick={() => navigate('map')}>Scegli una sede</button>}</section>
          {dashboard.properties.length === 0 ? <EmptyState title="Prima serve una galleria" description="Acquista o affitta un immobile dalla mappa per installare aree e strumenti." /> : <>
            {installedHere.length > 0 && <section className="panel"><header className="panel-header"><div><span className="eyebrow">ACTIVE SYSTEMS</span><h3>Installazioni nella sede</h3></div></header><div className="installed-list">{installedHere.map((installation) => <div key={installation.id} className={cx(!installation.active && 'inactive')}><span className="installation-icon">{installationIcon(installation.kind, installation.key)}</span><div><strong>{installation.name}</strong><small>{installation.effectLabel}</small><small>{installation.floorLevel === null ? 'Da collocare · occupa spazio solo dopo l’assegnazione' : `Piano ${installation.floorLevel} · ${installation.roomName} · ${installation.width} × ${installation.depth} m · −${installation.capacityCost} slot`}</small></div><span>{installation.active ? 'Attiva' : 'Sospesa'}</span><div className="installed-actions">{installation.floorLevel === null && <button className="button button-primary button-small" disabled={busyId === `locate-${installation.id}`} onClick={() => locateInstallation(installation)}>Colloca al piano {installationFloor}</button>}<button className="button button-outline button-small" disabled={busyId === `toggle-${installation.id}`} onClick={() => toggleInstallation(installation)}><Power size={14} />{installation.active ? 'Disattiva' : 'Attiva'}</button></div></div>)}</div></section>}
            <div className="installation-grid">{installations.catalog.map((definition) => {
              const installed = installedKeys.has(definition.key);
              return <article className="installation-card" key={definition.key}><div className="installation-card-head"><span className="installation-icon">{installationIcon(definition.kind, definition.key)}</span><span className="eyebrow">{KIND_LABELS[definition.kind]}</span></div><h3>{definition.name}</h3><p>{definition.description}</p><div className="installation-effect">{definition.effectLabel}<small>Ingombro {definition.width} × {definition.depth} m · −{definition.capacityCost} slot espositivi</small></div><footer><div><strong>{formatMoney(definition.cost)}</strong><small>+ {formatMoney(definition.monthlyCost, true)} / mese</small></div><button className="button button-primary button-small" disabled={installed || !propertyPlan || dashboard.metrics.cash < definition.cost || busyId === `install-${definition.key}`} onClick={() => askInstall(definition)}>{installed ? 'Installata' : 'Installa'}</button></footer></article>;
            })}</div>
          </>}
        </div>}

        {tab === 'conservation' && conservation && <div className="operations-section">
          <section className="panel conservation-summary"><div><ShieldCheck size={22} /><span><strong>Sicurezza {conservation.securityScore}/100</strong><small>Antifurto, videosorveglianza e personale riducono il rischio e migliorano i recuperi.</small></span></div><div><Hammer size={22} /><span><strong>Sconto restauro {(conservation.restorationDiscount * 100).toFixed(0)}%</strong><small>Laboratorio e restauratori attivi riducono il costo di ogni intervento.</small></span></div><label className="compact-filter">Mostra<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="attention">Da attenzionare</option><option value="all">Tutte le opere possedute</option><option value="damaged">Danneggiate</option><option value="under_restoration">In restauro</option><option value="stolen">Rubate</option><option value="ok">Integre</option></select></label></section>
          <section className="panel"><header className="panel-header"><div><span className="eyebrow">COLLECTION CARE</span><h3>Stato delle opere possedute</h3></div><span>{visibleArtworks.length} risultati</span></header>{visibleArtworks.length === 0 ? <EmptyState icon={<ShieldCheck size={25} />} title="Nessuna opera in questo stato" description="Gli incidenti vengono generati dalla simulazione settimanale in base a valore, conservazione e sicurezza." action={<button className="button button-outline" onClick={() => setStatusFilter('all')}>Mostra tutto l’inventario</button>} /> : <div className="conservation-list">{visibleArtworks.map((artwork) => <article key={artwork.id} className={cx('conservation-item', `status-${artwork.conditionStatus}`)}><button className="conservation-thumb" onClick={() => openArtwork(artwork.id)}><img src={api.artworkImage(saveId, artwork.id)} alt="" loading="lazy" /></button><div className="conservation-copy"><span className="eyebrow">{artwork.category} · {artwork.artistName}</span><button onClick={() => openArtwork(artwork.id)}>{artwork.title}</button><div className="condition-track"><i style={{ width: `${artwork.condition}%` }} /></div><small>Condizione {artwork.condition}/100 · {CONDITION_LABELS[artwork.conditionStatus]}{artwork.restorationWeek !== null ? ` · rientro settimana ${artwork.restorationWeek}` : ''}</small>{artwork.damageNotes && <p>{artwork.damageNotes}</p>}</div><div className="conservation-value"><strong>{formatMoney(artwork.currentValue, true)}</strong><small>Valore simulato</small></div><div className="conservation-actions">{artwork.conditionStatus === 'stolen' ? <button className="button button-primary button-small" disabled={busyId === `recover-${artwork.id}`} onClick={() => askRecovery(artwork)}><ShieldCheck size={15} /> Recupera</button> : ['damaged', 'ok'].includes(artwork.conditionStatus) && artwork.condition < 100 ? <button className="button button-primary button-small" disabled={busyId === `restore-${artwork.id}`} onClick={() => askRestore(artwork)}><Hammer size={15} /> Restaura</button> : artwork.conditionStatus === 'under_restoration' ? <span className="chip">In laboratorio</span> : <span className="chip">Nessun intervento</span>}</div></article>)}</div>}</section>
        </div>}
      </>}

      {confirmation && <ConfirmDialog title={confirmation.title} description={confirmation.description} confirmLabel={confirmation.confirmLabel} destructive={confirmation.destructive} busy={busyId === confirmation.key} onClose={() => { if (busyId !== confirmation.key) setConfirmation(null); }} onConfirm={() => void confirmation.action().then((success) => { if (success) setConfirmation(null); })} />}
    </div>
  );
}

function EmployeeCard({ employee, action }: { employee: Employee; action: ReactNode }) {
  const initials = employee.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('');
  return <article className="employee-card"><header><span className="employee-avatar">{initials}</span><div><strong>{employee.name}</strong><span>{employee.role}</span></div><span className={cx('employee-status', employee.status)}>{employee.status === 'active' ? 'Attivo' : 'Candidato'}</span></header><p>{employee.biography}</p><div className="employee-skills"><span>Competenza <strong>{employee.skill}</strong></span><span>Affidabilità <strong>{employee.reliability}</strong></span><span>Motivazione <strong>{employee.morale}</strong></span><span>Esperienza <strong>{employee.experience} anni</strong></span></div><footer><div><strong>{formatMoney(employee.salary)}</strong><small>salario / mese</small></div>{action}</footer></article>;
}
