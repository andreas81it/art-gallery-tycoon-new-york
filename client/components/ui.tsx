import type { ReactNode } from 'react';
import { X, AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import { cx } from '../lib/format';

export function Modal({ title, eyebrow, children, onClose, wide = false, extraWide = false, locked = false }: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  extraWide?: boolean;
  locked?: boolean;
}) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !locked) onClose();
    }}>
      <section className={cx('modal', wide && 'modal-wide', extraWide && 'modal-extra-wide')} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header">
          <div>
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2>{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} disabled={locked} aria-label="Chiudi"><X size={19} /></button>
        </header>
        <div className="modal-content">{children}</div>
      </section>
    </div>
  );
}

export function ConfirmDialog({ title, description, confirmLabel, onConfirm, onClose, busy = false, destructive = false }: {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
  destructive?: boolean;
}) {
  return (
    <Modal title={title} onClose={onClose} locked={busy}>
      <div className="confirm-body">{description}</div>
      <div className="modal-actions">
        <button className="button button-ghost" onClick={onClose} disabled={busy}>Annulla</button>
        <button className={cx('button', destructive ? 'button-danger' : 'button-primary')} onClick={onConfirm} disabled={busy}>
          {busy && <LoaderCircle size={16} className="spin" />}{confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Pagination({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="pagination">
      <button className="button button-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} /> Precedenti</button>
      <span>Pagina <strong>{page}</strong> di {totalPages}</span>
      <button className="button button-ghost" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Successive <ChevronRight size={16} /></button>
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function LoadingBlock({ label = 'Caricamento del mondo' }: { label?: string }) {
  return <div className="loading-block"><LoaderCircle className="spin" size={22} /><span>{label}</span></div>;
}

export function Toast({ message, tone, onClose }: { message: string; tone: 'success' | 'error'; onClose: () => void }) {
  return (
    <div className={cx('toast', `toast-${tone}`)} role="status">
      {tone === 'success' ? <CheckCircle2 size={19} /> : <AlertCircle size={19} />}
      <span>{message}</span>
      <button onClick={onClose} aria-label="Chiudi notifica"><X size={16} /></button>
    </div>
  );
}

export function Sparkline({ values, positive = true }: { values: number[]; positive?: boolean }) {
  if (values.length < 2) return <div className="sparkline-empty">Storico in formazione</div>;
  const width = 240;
  const height = 64;
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const range = maximum - minimum || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * width},${height - ((value - minimum) / range) * (height - 8) - 4}`).join(' ');
  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-label="Andamento storico">
      <polyline points={points} fill="none" stroke={positive ? '#6f8b72' : '#a56455'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function ValueChart({ points }: { points: { week: number; value: number }[] }) {
  if (points.length < 2) return <EmptyState title="Storico all’inizio" description="Avanzamento di almeno una settimana per formare la prima serie storica." />;
  const width = 760;
  const height = 260;
  const padding = 24;
  const values = points.map((point) => point.value);
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const range = maximum - minimum || 1;
  const coordinates = points.map((point, index) => ({
    x: padding + (index / (points.length - 1)) * (width - padding * 2),
    y: height - padding - ((point.value - minimum) / range) * (height - padding * 2),
    ...point,
  }));
  const path = coordinates.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ');
  return (
    <svg className="value-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Grafico delle quotazioni settimanali">
      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => <line key={ratio} x1={padding} x2={width - padding} y1={padding + ratio * (height - padding * 2)} y2={padding + ratio * (height - padding * 2)} stroke="#ddd8cc" strokeWidth="1" />)}
      <path d={path} fill="none" stroke="#a8874f" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      {coordinates.map((point) => <circle key={point.week} cx={point.x} cy={point.y} r="4" fill="#f7f3ea" stroke="#a8874f" strokeWidth="2"><title>Settimana {point.week}: ${point.value.toLocaleString('en-US')}</title></circle>)}
    </svg>
  );
}
