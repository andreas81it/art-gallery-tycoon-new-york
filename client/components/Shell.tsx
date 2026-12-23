import { useEffect, useState, type ReactNode } from 'react';
import {
  BarChart3, Box, CalendarClock, CalendarDays, ChevronRight, GalleryHorizontalEnd, Gavel, LayoutDashboard,
  LogOut, Map, Menu, Newspaper, Pause, Play, Presentation, Settings, Store, Users, UsersRound, Volume2, VolumeX, WalletCards, X,
} from 'lucide-react';
import type { DashboardData, PageName } from '../../shared/types';
import { cx, formatDate, formatMoney } from '../lib/format';
import { api } from '../lib/api';
import { audioEngine } from '../lib/audio';

const NAVIGATION: { id: PageName; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'agenda', label: 'Agenda', icon: CalendarClock },
  { id: 'people', label: 'Persone & relazioni', icon: Users },
  { id: 'map', label: 'Mappa di New York', icon: Map },
  { id: 'gallery', label: 'La mia galleria 3D', icon: Box },
  { id: 'operations', label: 'Operations', icon: UsersRound },
  { id: 'events', label: 'Eventi & orari', icon: CalendarDays },
  { id: 'exhibitions', label: 'Mostre curatoriali', icon: Presentation },
  { id: 'catalog', label: 'Catalogo & artisti', icon: GalleryHorizontalEnd },
  { id: 'market', label: 'Market desk', icon: Store },
  { id: 'auctions', label: 'Aste', icon: Gavel },
  { id: 'valuations', label: 'Quotazioni', icon: BarChart3 },
  { id: 'finance', label: 'Finanze', icon: WalletCards },
  { id: 'news', label: 'Il giornale', icon: Newspaper },
];

const TITLES: Record<PageName, { eyebrow: string; title: string }> = {
  dashboard: { eyebrow: 'Overview', title: 'Dashboard della galleria' },
  agenda: { eyebrow: 'Professional agenda', title: 'Agenda del direttore' },
  people: { eyebrow: 'Relationships', title: 'Persone e relazioni' },
  map: { eyebrow: 'Real estate', title: 'Mappa immobiliare di New York' },
  gallery: { eyebrow: 'Spazio espositivo', title: 'La mia galleria in 3D' },
  operations: { eyebrow: 'People & collection care', title: 'Personale, spazi e conservazione' },
  events: { eyebrow: 'Programming & hospitality', title: 'Eventi, orari e bigliettazione' },
  exhibitions: { eyebrow: 'Curatorial projects', title: 'Mostre curatoriali e allestimenti' },
  catalog: { eyebrow: 'Collezione', title: 'Catalogo opere e artisti' },
  market: { eyebrow: 'Acquisizioni', title: 'Market desk' },
  auctions: { eyebrow: 'Bidding room', title: 'Aste pubbliche' },
  valuations: { eyebrow: 'Market intelligence', title: 'Quotazioni e storico' },
  finance: { eyebrow: 'Contabilità', title: 'Finanze e flussi di cassa' },
  news: { eyebrow: 'City desk', title: 'Il giornale del mondo dell’arte' },
  settings: { eyebrow: 'Preferenze', title: 'Impostazioni della partita' },
};

export function Shell({ dashboard, page, onNavigate, onExit, onSimulate, onDashboard, notify, simulating, children }: {
  dashboard: DashboardData;
  page: PageName;
  onNavigate: (page: PageName) => void;
  onExit: () => void;
  onSimulate: (weeks: number) => Promise<boolean>;
  onDashboard: (dashboard: DashboardData) => void;
  notify: (message: string, tone?: 'success' | 'error') => void;
  simulating: boolean;
  children: ReactNode;
}) {
  const [auto, setAuto] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const title = TITLES[page];

  useEffect(() => {
    if (!auto || simulating) return;
    const timer = window.setTimeout(async () => {
      const success = await onSimulate(1);
      if (!success) setAuto(false);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [auto, simulating, dashboard.save.week, onSimulate]);

  async function advance(weeks: number) {
    setAuto(false);
    await onSimulate(weeks);
  }

  async function toggleSoundtrack() {
    const enabled = !dashboard.save.settings.soundtrackEnabled;
    const volume = dashboard.save.settings.soundtrackVolume;
    setAudioBusy(true);
    try {
      if (enabled) await audioEngine.setSoundtrack(true, volume);
      const updated = await api.updateSettings(dashboard.save.id, { soundtrackEnabled: enabled });
      onDashboard(updated);
      audioEngine.configureSoundtrack(enabled, volume);
      notify(enabled ? 'Colonna sonora attivata.' : 'Colonna sonora disattivata.');
    } catch (reason) {
      audioEngine.configureSoundtrack(!enabled, volume);
      notify(reason instanceof Error ? reason.message : 'Impostazione audio non riuscita', 'error');
    } finally {
      setAudioBusy(false);
    }
  }

  return (
    <div className="game-shell" style={{ '--gallery-accent': dashboard.save.accent } as React.CSSProperties}>
      {mobileOpen && <button className="sidebar-scrim" onClick={() => setMobileOpen(false)} aria-label="Chiudi menu" />}
      <aside className={cx('sidebar', mobileOpen && 'sidebar-open')}>
        <div className="sidebar-brand"><span className="brand-mark" style={{ borderColor: dashboard.save.accent, color: dashboard.save.accent }}>{dashboard.save.monogram}</span><div><strong>{dashboard.save.galleryName}</strong><span>NEW YORK · SANDBOX</span></div><button className="icon-button mobile-close" onClick={() => setMobileOpen(false)}><X size={18} /></button></div>
        <nav className="sidebar-nav" aria-label="Moduli di gioco">
          <span className="nav-label">GAME MODULES</span>
          {NAVIGATION.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} className={cx('nav-item', page === item.id && 'active')} onClick={() => { onNavigate(item.id); setMobileOpen(false); }}><Icon size={18} /><span>{item.label}</span>{page === item.id && <ChevronRight size={14} />}</button>;
          })}
          <span className="nav-label nav-label-second">SISTEMA</span>
          <button className={cx('nav-item', page === 'settings' && 'active')} onClick={() => { onNavigate('settings'); setMobileOpen(false); }}><Settings size={18} /><span>Impostazioni</span></button>
        </nav>
        <div className="sidebar-footer"><div className="owner-block"><span>{dashboard.save.ownerName.split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}</span><div><strong>{dashboard.save.ownerName}</strong><small>Proprietario & direttore</small></div></div><button className="nav-item" onClick={onExit}><LogOut size={17} /><span>Salva ed esci</span></button><div className="autosave-label"><span className="status-dot" /> Salvataggio automatico attivo</div></div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-title"><button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)}><Menu size={20} /></button><div><span className="eyebrow">{title.eyebrow}</span><h1>{title.title}</h1></div></div>
          <div className="topbar-actions">
            <button className={cx('soundtrack-toggle', dashboard.save.settings.soundtrackEnabled && 'active')} aria-label={dashboard.save.settings.soundtrackEnabled ? 'Disattiva colonna sonora' : 'Attiva colonna sonora'} aria-pressed={dashboard.save.settings.soundtrackEnabled} data-audio-context={audioEngine.contextState} disabled={audioBusy} onClick={() => void toggleSoundtrack()}>{dashboard.save.settings.soundtrackEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}<span>{dashboard.save.settings.soundtrackEnabled ? 'Audio attivo' : 'Colonna sonora'}</span></button>
            <div className="topbar-status"><div><span>SETTIMANA</span><strong>{dashboard.save.week}</strong></div><div><span>DATA</span><strong>{formatDate(dashboard.save.gameDate)}</strong></div><div><span>LIQUIDITÀ</span><strong className={dashboard.metrics.cash < 0 ? 'negative' : ''}>{formatMoney(dashboard.metrics.cash)}</strong></div></div>
          </div>
        </header>
        <div className="time-bar">
          <div><span className={cx('status-dot', auto && 'pulsing')} /><strong>{auto ? 'Simulazione automatica in corso' : simulating ? 'Aggiornamento del mondo…' : 'Mondo in pausa'}</strong><span>Le azioni vengono salvate subito</span></div>
          <div className="time-controls"><button className="button button-ghost" disabled={simulating} onClick={() => advance(1)}>+1 settimana</button><button className="button button-ghost" disabled={simulating} onClick={() => advance(4)}>+4</button><button className="button button-ghost" disabled={simulating} onClick={() => advance(12)}>+12</button><button className={cx('button', auto ? 'button-outline' : 'button-primary')} disabled={simulating} onClick={() => setAuto((current) => !current)}>{auto ? <Pause size={15} /> : <Play size={15} />}{auto ? 'Pausa' : 'Auto'}</button></div>
        </div>
        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
