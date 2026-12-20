import { useState, type FormEvent } from 'react';
import { LoaderCircle, ArrowRight, ArrowLeft } from 'lucide-react';
import type { NewGameInput } from '../../shared/types';
import { Modal } from './ui';
import { cx, formatMoney } from '../lib/format';

const ACCENTS = ['#b79a67', '#6f8b72', '#7d8b9b', '#9b6c5d', '#d0c5ae'];

export function NewGameDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (input: NewGameInput) => Promise<void> }) {
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [monogramTouched, setMonogramTouched] = useState(false);
  const [form, setForm] = useState<NewGameInput>({
    galleryName: '',
    ownerName: '',
    monogram: '',
    accent: ACCENTS[0],
    philosophy: 'Contemporanea e sperimentale',
    specialization: 'Generalista',
    startingCapital: 1000000,
    startingReputation: 30,
    startDate: new Date().toISOString().slice(0, 10),
    seed: '',
  });

  function update<K extends keyof NewGameInput>(key: K, value: NewGameInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateGallery(value: string) {
    setForm((current) => ({
      ...current,
      galleryName: value,
      monogram: monogramTouched ? current.monogram : value.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase(),
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (step === 1) {
      if (form.galleryName.trim().length < 2 || form.ownerName.trim().length < 2 || !form.monogram) {
        setError('Completa nome della galleria, proprietario e monogramma.');
        return;
      }
      setError('');
      setStep(2);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreate(form);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Creazione non riuscita');
      setBusy(false);
    }
  }

  return (
    <Modal title={step === 1 ? 'Fondamenta la tua galleria' : 'Configura il mondo Sandbox'} eyebrow="Nuova partita · New York" onClose={onClose} locked={busy} wide>
      <form onSubmit={submit}>
        <div className="step-indicator"><span className={cx(step >= 1 && 'active')}>01 Identità</span><span className={cx(step >= 2 && 'active')}>02 Mondo e capitale</span></div>
        {step === 1 ? (
          <div className="form-grid">
            <label className="field field-span-2"><span>Nome della galleria</span><input autoFocus value={form.galleryName} onChange={(event) => updateGallery(event.target.value)} placeholder="Es. Mercer Contemporary" maxLength={60} required /></label>
            <label className="field"><span>Nome del proprietario</span><input value={form.ownerName} onChange={(event) => update('ownerName', event.target.value)} placeholder="Nome e cognome" maxLength={60} required /></label>
            <label className="field"><span>Monogramma / logo</span><input value={form.monogram} onChange={(event) => { setMonogramTouched(true); update('monogram', event.target.value.toUpperCase()); }} maxLength={4} required /></label>
            <div className="field field-span-2"><span>Identità cromatica</span><div className="accent-picker">{ACCENTS.map((accent) => <button type="button" key={accent} className={cx('accent-swatch', form.accent === accent && 'selected')} style={{ backgroundColor: accent }} onClick={() => update('accent', accent)} aria-label={`Seleziona colore ${accent}`} />)}<div className="identity-preview" style={{ borderColor: form.accent, color: form.accent }}>{form.monogram || 'AG'}</div></div></div>
            <label className="field field-span-2"><span>Filosofia artistica</span><select value={form.philosophy} onChange={(event) => update('philosophy', event.target.value)}><option>Contemporanea e sperimentale</option><option>Moderna e storica</option><option>Collezionismo e advisory</option><option>Programma generalista</option></select></label>
          </div>
        ) : (
          <div className="form-grid">
            <label className="field"><span>Specializzazione iniziale</span><select value={form.specialization} onChange={(event) => update('specialization', event.target.value)}><option>Generalista</option><option>Pittura</option><option>Scultura</option><option>Fotografia</option><option>Arte digitale</option><option>Grafica</option><option>Arte concettuale</option><option>Design e arti applicate</option></select></label>
            <label className="field"><span>Data di inizio</span><input type="date" value={form.startDate} onChange={(event) => update('startDate', event.target.value)} required /></label>
            <label className="field field-span-2"><span>Capitale iniziale · <strong>{formatMoney(form.startingCapital)}</strong></span><input type="range" min="50000" max="10000000" step="50000" value={form.startingCapital} onChange={(event) => update('startingCapital', Number(event.target.value))} /><div className="range-labels"><span>50 mila</span><span>10 milioni USD</span></div></label>
            <div className="field field-span-2 capital-presets">{[250000, 1000000, 5000000].map((value) => <button type="button" key={value} className={cx('chip', form.startingCapital === value && 'active')} onClick={() => update('startingCapital', value)}>{formatMoney(value, true)}</button>)}</div>
            <label className="field field-span-2"><span>Reputazione iniziale · <strong>{form.startingReputation}/100</strong></span><input type="range" min="0" max="100" value={form.startingReputation} onChange={(event) => update('startingReputation', Number(event.target.value))} /><div className="range-labels"><span>Emerging</span><span>Istituzionale</span></div></label>
            <label className="field field-span-2"><span>Seed del mondo · opzionale</span><input value={form.seed} onChange={(event) => update('seed', event.target.value)} placeholder="Lascia vuoto per un seed casuale salvato" maxLength={120} /><small>Lo stesso seed e le stesse azioni producono la stessa sequenza di simulazione.</small></label>
          </div>
        )}
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions">
          {step === 2 ? <button type="button" className="button button-ghost" onClick={() => setStep(1)} disabled={busy}><ArrowLeft size={16} /> Indietro</button> : <button type="button" className="button button-ghost" onClick={onClose} disabled={busy}>Annulla</button>}
          <button className="button button-primary" disabled={busy} type="submit">
            {busy ? <><LoaderCircle size={17} className="spin" /> Generazione di 10.000 opere e del catalogo museale…</> : step === 1 ? <>Configura il mondo <ArrowRight size={16} /></> : 'Fondamenta la galleria'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
