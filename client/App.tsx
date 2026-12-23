import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { DashboardData, NewGameInput, PageName, SaveSummary, WeeklyReport } from '../shared/types';
import { api } from './lib/api';
import type { GamePageProps } from './lib/page';
import { StartScreen } from './components/StartScreen';
import { Shell } from './components/Shell';
import { LoadingBlock, Toast } from './components/ui';
import { ReportModal } from './components/ReportModal';
import { ArtworkDetailModal } from './components/ArtworkDetailModal';
import { audioEngine } from './lib/audio';

const DashboardPage = lazy(() => import('./components/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const AgendaPage = lazy(() => import('./components/AgendaPage').then((module) => ({ default: module.AgendaPage })));
const PeoplePage = lazy(() => import('./components/PeoplePage').then((module) => ({ default: module.PeoplePage })));
const MapPage = lazy(() => import('./components/MapPage').then((module) => ({ default: module.MapPage })));
const GalleryPage = lazy(() => import('./components/GalleryPage').then((module) => ({ default: module.GalleryPage })));
const CatalogPage = lazy(() => import('./components/CatalogPage').then((module) => ({ default: module.CatalogPage })));
const MarketPage = lazy(() => import('./components/MarketPage').then((module) => ({ default: module.MarketPage })));
const AuctionsPage = lazy(() => import('./components/AuctionsPage').then((module) => ({ default: module.AuctionsPage })));
const ValuationsPage = lazy(() => import('./components/ValuationsPage').then((module) => ({ default: module.ValuationsPage })));
const OperationsPage = lazy(() => import('./components/OperationsPage').then((module) => ({ default: module.OperationsPage })));
const EventsPage = lazy(() => import('./components/EventsPage').then((module) => ({ default: module.EventsPage })));
const ExhibitionsPage = lazy(() => import('./components/ExhibitionsPage').then((module) => ({ default: module.ExhibitionsPage })));
const FinancePage = lazy(() => import('./components/FinancePage').then((module) => ({ default: module.FinancePage })));
const NewsPage = lazy(() => import('./components/NewsPage').then((module) => ({ default: module.NewsPage })));
const SettingsPage = lazy(() => import('./components/SettingsPage').then((module) => ({ default: module.SettingsPage })));

export default function App() {
  const [saves, setSaves] = useState<SaveSummary[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [page, setPage] = useState<PageName>('dashboard');
  const [initializing, setInitializing] = useState(true);
  const [startupError, setStartupError] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [reports, setReports] = useState<WeeklyReport[] | null>(null);
  const [selectedArtwork, setSelectedArtwork] = useState<string | null>(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [detailVersion, setDetailVersion] = useState(0);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    window.clearTimeout(toastTimer.current);
    setToast({ message, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const load = useCallback(async (saveId: string) => {
    const data = await api.dashboard(saveId);
    setDashboard(data);
    setPage('dashboard');
    localStorage.setItem('agt-last-save', saveId);
  }, []);

  const refreshSaves = useCallback(async () => {
    setSaves(await api.listSaves());
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const available = await api.listSaves();
        if (!active) return;
        setSaves(available);
        const lastSave = localStorage.getItem('agt-last-save');
        if (lastSave && available.some((save) => save.id === lastSave)) {
          await load(lastSave);
        }
      } catch (reason) {
        if (active) setStartupError(reason instanceof Error ? reason.message : 'Server non raggiungibile');
      } finally {
        if (active) setInitializing(false);
      }
    }
    initialize();
    return () => { active = false; };
  }, [load]);

  useEffect(() => {
    const settings = dashboard?.save.settings;
    audioEngine.configureSoundtrack(Boolean(dashboard && settings?.soundtrackEnabled), settings?.soundtrackVolume ?? 0.35);
    if (!dashboard) audioEngine.configureGallery(false, 'classical');
  }, [dashboard?.save.id, dashboard?.save.settings.soundtrackEnabled, dashboard?.save.settings.soundtrackVolume]);

  useEffect(() => {
    const unlock = () => { void audioEngine.unlock().catch(() => undefined); };
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const refresh = useCallback(async () => {
    if (!dashboard) return;
    setDashboard(await api.dashboard(dashboard.save.id));
  }, [dashboard]);

  async function create(input: NewGameInput) {
    const save = await api.createSave(input);
    await load(save.id);
    await refreshSaves();
    notify('Galleria fondata. Il mondo Sandbox è pronto.');
  }

  async function remove(saveId: string) {
    await api.deleteSave(saveId);
    if (dashboard?.save.id === saveId) {
      setDashboard(null);
      localStorage.removeItem('agt-last-save');
    }
    await refreshSaves();
    notify('Salvataggio eliminato.');
  }

  const simulate = useCallback(async (weeks: number): Promise<boolean> => {
    if (!dashboard) return false;
    setSimulating(true);
    try {
      const result = await api.simulate(dashboard.save.id, weeks);
      setDashboard(result.dashboard);
      setReports(result.reports);
      notify(`Mondo aggiornato alla settimana ${result.dashboard.save.week}.`);
      return true;
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Simulazione non riuscita', 'error');
      return false;
    } finally {
      setSimulating(false);
    }
  }, [dashboard, notify]);

  function exitToMenu() {
    setDashboard(null);
    setSelectedArtwork(null);
    setSelectedPropertyId('');
    localStorage.removeItem('agt-last-save');
    refreshSaves().catch((reason) => notify(reason.message, 'error'));
  }

  if (initializing) return <div className="app-loading"><span className="brand-mark">AG</span><strong>ART GALLERY TYCOON</strong><span>Apertura dell’archivio persistente…</span></div>;
  if (startupError) return <div className="app-loading"><span className="brand-mark">AG</span><strong>Server non raggiungibile</strong><span>{startupError}</span><button className="button button-primary" onClick={() => window.location.reload()}>Riprova</button></div>;
  if (!dashboard) return <><StartScreen saves={saves} loading={false} onLoad={load} onDelete={remove} onCreate={create} />{toast && <Toast {...toast} onClose={() => setToast(null)} />}</>;

  const activePropertyId = dashboard.properties.some((property) => property.id === selectedPropertyId)
    ? selectedPropertyId
    : dashboard.properties[0]?.id ?? '';
  const pageProps: GamePageProps = {
    dashboard,
    onDashboard: setDashboard,
    refresh,
    notify,
    openArtwork: setSelectedArtwork,
    navigate: setPage,
    selectedPropertyId: activePropertyId,
    onSelectProperty: setSelectedPropertyId,
  };

  function renderPage() {
    switch (page) {
      case 'dashboard': return <DashboardPage {...pageProps} />;
      case 'agenda': return <AgendaPage {...pageProps} />;
      case 'people': return <PeoplePage {...pageProps} />;
      case 'map': return <MapPage {...pageProps} />;
      case 'gallery': return <GalleryPage {...pageProps} />;
      case 'catalog': return <CatalogPage {...pageProps} />;
      case 'market': return <MarketPage {...pageProps} />;
      case 'auctions': return <AuctionsPage {...pageProps} />;
      case 'valuations': return <ValuationsPage {...pageProps} />;
      case 'operations': return <OperationsPage {...pageProps} />;
      case 'events': return <EventsPage {...pageProps} />;
      case 'exhibitions': return <ExhibitionsPage {...pageProps} />;
      case 'finance': return <FinancePage {...pageProps} />;
      case 'news': return <NewsPage {...pageProps} />;
      case 'settings': return <SettingsPage {...pageProps} onExit={exitToMenu} />;
    }
  }

  return (
    <>
      <Shell dashboard={dashboard} page={page} onNavigate={setPage} onExit={exitToMenu} onSimulate={simulate} onDashboard={setDashboard} notify={notify} simulating={simulating}><Suspense fallback={<LoadingBlock label="Caricamento del modulo" />}>{renderPage()}</Suspense></Shell>
      {selectedArtwork && <ArtworkDetailModal key={`${selectedArtwork}-${detailVersion}`} saveId={dashboard.save.id} artworkId={selectedArtwork} cash={dashboard.metrics.cash} notify={notify} onClose={() => setSelectedArtwork(null)} onUpdated={async () => { await refresh(); setDetailVersion((version) => version + 1); }} />}
      {reports && <ReportModal reports={reports} onClose={() => setReports(null)} />}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </>
  );
}
