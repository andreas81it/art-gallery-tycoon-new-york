import { useState } from 'react';
import { ArrowUpRight, Building2, CalendarDays, Plus, Trash2, WalletCards } from 'lucide-react';
import type { NewGameInput, SaveSummary } from '../../shared/types';
import { formatDate, formatMoney } from '../lib/format';
import { NewGameDialog } from './NewGameDialog';
import { ConfirmDialog, LoadingBlock } from './ui';

export function StartScreen({ saves, loading, onLoad, onDelete, onCreate }: {
  saves: SaveSummary[];
  loading: boolean;
  onLoad: (saveId: string) => Promise<void>;
  onDelete: (saveId: string) => Promise<void>;
  onCreate: (input: NewGameInput) => Promise<void>;
}) {
  const [newGameOpen, setNewGameOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SaveSummary | null>(null);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  async function load(saveId: string) {
    setBusyId(saveId);
    setError('');
    try {
      await onLoad(saveId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Apertura non riuscita');
      setBusyId('');
    }
  }

  async function remove() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Eliminazione non riuscita');
    } finally {
      setBusyId('');
    }
  }

  return (
    <main className="start-screen">
      <div className="start-background" />
      <div className="start-vignette" />
      <header className="start-header">
        <div className="brand brand-light"><span className="brand-mark">AG</span><span>ART GALLERY TYCOON<small>NEW YORK</small></span></div>
        <span className="start-edition">SANDBOX · PERSISTENT WORLD</span>
      </header>
      <div className="start-layout">
        <section className="hero-copy">
          <span className="eyebrow light">A living art market simulation</span>
          <h1>New York è il tuo<br /><em>prossimo capolavoro.</em></h1>
          <p>Fondamenta una galleria, scegli il tuo quartier generale e costruisci una posizione nel mercato dell’arte. Ogni opera, relazione e quotazione lasciano un segno nel mondo persistente.</p>
          <button className="button button-gold button-large" onClick={() => setNewGameOpen(true)}><Plus size={19} /> Fondamenta una nuova galleria <ArrowUpRight size={18} /></button>
          <div className="hero-features"><span><Building2 size={15} /> 15 quartieri</span><span><WalletCards size={15} /> Economia simulata</span><span><CalendarDays size={15} /> Settimane persistenti</span></div>
        </section>
        <aside className="save-panel">
          <div className="save-panel-header"><div><span className="eyebrow">Il tuo archivio</span><h2>Partite salvate</h2></div><span className="save-count">{saves.length.toString().padStart(2, '0')}</span></div>
          {loading ? <LoadingBlock label="Apertura dell’archivio" /> : saves.length === 0 ? (
            <div className="save-empty"><span className="save-empty-mark">AG</span><h3>La tua storia inizia qui</h3><p>Nessun salvataggio presente. Crea la prima galleria e il mondo Sandbox sarà generato sul server.</p><button className="button button-outline" onClick={() => setNewGameOpen(true)}>Crea il primo salvataggio</button></div>
          ) : (
            <div className="save-list">{saves.map((save) => (
              <article className="save-card" key={save.id}>
                <div className="save-monogram" style={{ borderColor: save.accent, color: save.accent }}>{save.monogram}</div>
                <div className="save-card-copy"><h3>{save.galleryName}</h3><p>{save.ownerName} · {save.specialization}</p><div className="save-card-meta"><span>Settimana {save.week}</span><span>{formatDate(save.gameDate)}</span><strong>{formatMoney(save.cash, true)}</strong></div></div>
                <div className="save-card-actions"><button className="button button-small button-primary" onClick={() => load(save.id)} disabled={busyId === save.id}>{busyId === save.id ? 'Apertura…' : 'Apri'}</button><button className="icon-button danger" onClick={() => setDeleteTarget(save)} aria-label={`Elimina ${save.galleryName}`}><Trash2 size={16} /></button></div>
              </article>
            ))}</div>
          )}
          {error && <div className="form-error">{error}</div>}
          <div className="save-panel-footer"><span className="status-dot" /> Database relazionale connesso · salvataggio automatico</div>
        </aside>
      </div>
      <footer className="start-footer"><span>Geografia reale OpenStreetMap</span><span>Annunci, artisti immaginari ed economy generati dalla simulazione</span><span>v0.1 · Foundation</span></footer>
      {newGameOpen && <NewGameDialog onClose={() => setNewGameOpen(false)} onCreate={onCreate} />}
      {deleteTarget && <ConfirmDialog title="Eliminare questo salvataggio?" description={<>Verranno eliminati definitivamente <strong>{deleteTarget.galleryName}</strong>, il suo mondo, le opere e tutte le transazioni. L’azione non può essere annullata.</>} confirmLabel="Elimina definitivamente" destructive busy={busyId === deleteTarget.id} onClose={() => setDeleteTarget(null)} onConfirm={remove} />}
    </main>
  );
}
