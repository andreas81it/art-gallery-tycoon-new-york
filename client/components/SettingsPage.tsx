import { useState } from 'react';
import { Database, Download, LogOut, MonitorCog, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { cx, formatDate, formatMoney } from '../lib/format';
import { audioEngine } from '../lib/audio';

export function SettingsPage({ dashboard, onDashboard, notify, onExit }: GamePageProps & { onExit: () => void }) {
  const [busy, setBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const quality = dashboard.save.settings.quality;

  async function changeQuality(value: 'high' | 'medium' | 'low') {
    setBusy(true);
    try {
      onDashboard(await api.updateSettings(dashboard.save.id, { quality: value }));
      notify('Qualità grafica aggiornata e salvata.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Impostazione non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function changeAudio(input: { enabled?: boolean; volume?: number }) {
    const previousEnabled = dashboard.save.settings.soundtrackEnabled;
    const previousVolume = dashboard.save.settings.soundtrackVolume;
    const enabled = input.enabled ?? previousEnabled;
    const volume = input.volume ?? previousVolume;
    setBusy(true);
    try {
      if (enabled) await audioEngine.setSoundtrack(true, volume);
      const updated = await api.updateSettings(dashboard.save.id, { soundtrackEnabled: enabled, soundtrackVolume: volume });
      onDashboard(updated);
      audioEngine.configureSoundtrack(enabled, volume);
      notify('Preferenze della colonna sonora salvate.');
    } catch (reason) {
      audioEngine.configureSoundtrack(previousEnabled, previousVolume);
      notify(reason instanceof Error ? reason.message : 'Impostazione audio non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function backup() {
    setBackupBusy(true);
    try {
      await api.downloadBackup(dashboard.save.id);
      notify('Backup completo scaricato.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Backup non riuscito', 'error');
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <div className="settings-page">
      <section className="panel settings-section"><header className="settings-title"><MonitorCog size={22} /><div><span className="eyebrow">RENDERING</span><h3>Qualità grafica</h3><p>Regola il viewer Three.js. La preferenza è salvata nel database della partita.</p></div></header><div className="quality-options">{(['high', 'medium', 'low'] as const).map((value) => <button key={value} disabled={busy} className={cx('quality-option', quality === value && 'active')} onClick={() => changeQuality(value)}><strong>{value === 'high' ? 'Alta' : value === 'medium' ? 'Bilanciata' : 'Essenziale'}</strong><span>{value === 'high' ? 'Ombre e pixel ratio fino a 2×' : value === 'medium' ? 'Pixel ratio 1,5× senza ombre' : 'Pixel ratio 1× per dispositivi meno potenti'}</span></button>)}</div></section>
      <section className="panel settings-section"><header className="settings-title"><Volume2 size={22} /><div><span className="eyebrow">GAME SOUNDTRACK</span><h3>Colonna sonora</h3><p>Musica procedurale originale generata dal browser. L’audio parte solo dopo una tua interazione e la preferenza resta nel salvataggio.</p></div></header><div className="soundtrack-settings"><button className={cx('button', dashboard.save.settings.soundtrackEnabled ? 'button-outline' : 'button-primary')} disabled={busy} onClick={() => void changeAudio({ enabled: !dashboard.save.settings.soundtrackEnabled })}>{dashboard.save.settings.soundtrackEnabled ? <VolumeX size={16} /> : <Volume2 size={16} />}{dashboard.save.settings.soundtrackEnabled ? 'Disattiva colonna sonora' : 'Attiva colonna sonora'}</button><label className="field"><span>Volume · {Math.round(dashboard.save.settings.soundtrackVolume * 100)}%</span><input aria-label="Volume colonna sonora" type="range" min="0" max="1" step="0.05" value={dashboard.save.settings.soundtrackVolume} disabled={busy} onChange={(event) => void changeAudio({ volume: Number(event.target.value) })} /></label></div></section>
      <section className="panel settings-section"><header className="settings-title"><Database size={22} /><div><span className="eyebrow">PERSISTENZA</span><h3>Salvataggio e backup</h3><p>Ogni azione viene committata in SQLite. Il backup include mondo, opere, valutazioni, transazioni e seed.</p></div></header><div className="settings-data"><div><span>Galleria</span><strong>{dashboard.save.galleryName}</strong></div><div><span>Settimana / data</span><strong>#{dashboard.save.week} · {formatDate(dashboard.save.gameDate)}</strong></div><div><span>Liquidità registrata</span><strong>{formatMoney(dashboard.metrics.cash)}</strong></div><div><span>ID salvataggio</span><strong className="mono">{dashboard.save.id}</strong></div></div><button className="button button-primary" onClick={backup} disabled={backupBusy}><Download size={17} />{backupBusy ? 'Preparazione backup…' : 'Scarica backup JSON completo'}</button></section>
      <section className="panel settings-section"><header className="settings-title"><ShieldCheck size={22} /><div><span className="eyebrow">SESSIONE</span><h3>Archivio delle partite</h3><p>Uscendo, lo stato resta sul server. Puoi riaprirlo o creare un salvataggio indipendente dalla schermata iniziale.</p></div></header><button className="button button-outline" onClick={onExit}><LogOut size={17} /> Salva e torna all’archivio</button></section>
    </div>
  );
}
