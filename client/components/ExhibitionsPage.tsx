import { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, CalendarRange, DoorOpen, Images, MapPin, Pencil, Plus, Trash2, TrendingUp } from 'lucide-react';
import type { Artwork, Exhibition, ExhibitionInput } from '../../shared/types';
import { EXHIBITION_LIGHTING, EXHIBITION_PROMOTIONS, exhibitionLightingLabel, exhibitionOpeningCost, exhibitionPromotionLabel } from '../../shared/exhibitions';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { cx, formatMoney } from '../lib/format';
import { ArtworkImage } from './ArtworkImage';
import { ExhibitionSceneModal } from './ExhibitionSceneModal';
import { ConfirmDialog, EmptyState, LoadingBlock } from './ui';

const STATUS_LABELS = { draft: 'Bozza curatoriale', open: 'Mostra aperta', closed: 'Mostra conclusa' };

function blankForm(playerPropertyId: string): ExhibitionInput {
  return {
    playerPropertyId,
    floorLevel: 0,
    title: '',
    theme: '',
    curatorialText: '',
    durationWeeks: 4,
    promotion: 'none',
    lighting: 'focused',
    artworkIds: [],
  };
}

function exhibitionForm(exhibition: Exhibition): ExhibitionInput {
  return {
    playerPropertyId: exhibition.playerPropertyId,
    floorLevel: exhibition.floorLevel,
    title: exhibition.title,
    theme: exhibition.theme,
    curatorialText: exhibition.curatorialText,
    durationWeeks: exhibition.durationWeeks,
    promotion: exhibition.promotion,
    lighting: exhibition.lighting,
    artworkIds: exhibition.artworks.map((artwork) => artwork.id),
  };
}

export function ExhibitionsPage({ dashboard, onDashboard, refresh, notify, navigate }: GamePageProps) {
  const saveId = dashboard.save.id;
  const [exhibitions, setExhibitions] = useState<Exhibition[] | null>(null);
  const [inventory, setInventory] = useState<Artwork[] | null>(null);
  const [form, setForm] = useState<ExhibitionInput>(() => blankForm(dashboard.properties[0]?.id ?? ''));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<Exhibition | null>(null);
  const [deleting, setDeleting] = useState<Exhibition | null>(null);
  const [scene, setScene] = useState<Exhibition | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [exhibitionData, artworkData] = await Promise.all([
      api.exhibitions(saveId),
      api.artworks(saveId, { owner: 'player', page: 1, pageSize: 48, sort: 'title' }),
    ]);
    setExhibitions(exhibitionData);
    setInventory(artworkData.items);
  }, [saveId]);

  useEffect(() => {
    load().catch((reason) => setError(reason instanceof Error ? reason.message : 'Mostre non disponibili'));
  }, [load, dashboard.save.updatedAt]);

  const property = dashboard.properties.find((item) => item.id === form.playerPropertyId) ?? dashboard.properties[0];
  const estimatedCost = exhibitionOpeningCost(form.artworkIds.length, form.promotion);
  const selectedPromotion = EXHIBITION_PROMOTIONS.find((item) => item.key === form.promotion);
  const selectedLighting = EXHIBITION_LIGHTING.find((item) => item.key === form.lighting);
  const totals = useMemo(() => ({
    drafts: exhibitions?.filter((item) => item.status === 'draft').length ?? 0,
    open: exhibitions?.filter((item) => item.status === 'open').length ?? 0,
    visitors: exhibitions?.reduce((sum, item) => sum + item.totalVisitors, 0) ?? 0,
    revenue: exhibitions?.reduce((sum, item) => sum + item.totalRevenue, 0) ?? 0,
  }), [exhibitions]);

  function update<K extends keyof ExhibitionInput>(key: K, value: ExhibitionInput[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function startCreate() {
    setEditingId(null);
    setForm(blankForm(property?.id ?? ''));
    setShowForm(true);
  }

  function startEdit(exhibition: Exhibition) {
    setEditingId(exhibition.id);
    setForm(exhibitionForm(exhibition));
    setShowForm(true);
  }

  function toggleArtwork(artwork: Artwork) {
    const eligible = artwork.availability === 'gallery' && ['ok', 'damaged'].includes(artwork.conditionStatus);
    if (!eligible) return;
    update('artworkIds', form.artworkIds.includes(artwork.id) ? form.artworkIds.filter((id) => id !== artwork.id) : [...form.artworkIds, artwork.id]);
  }

  async function saveExhibition() {
    setBusy(true);
    setError('');
    try {
      if (editingId) {
        await api.updateExhibition(saveId, editingId, form);
        notify('Bozza curatoriale aggiornata.');
      } else {
        await api.createExhibition(saveId, form);
        notify('Bozza creata: ora puoi aprire la mostra quando il progetto è pronto.');
      }
      setShowForm(false);
      setEditingId(null);
      await Promise.all([load(), refresh()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Salvataggio della mostra non riuscito');
    } finally {
      setBusy(false);
    }
  }

  async function confirmOpen() {
    if (!opening) return;
    setBusy(true);
    try {
      const result = await api.openExhibition(saveId, opening.id);
      onDashboard(result.dashboard);
      setOpening(null);
      await load();
      notify(`«${opening.title}» è aperta: opere allestite e promozione avviata.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Apertura non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.deleteExhibition(saveId, deleting.id);
      setDeleting(null);
      await load();
      notify('Bozza eliminata: le opere restano nella tua collezione.');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Eliminazione non riuscita', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!property) return <EmptyState icon={<MapPin size={26} />} title="Prima serve una sede" description="Acquista o affitta una galleria per curare e allestire le tue mostre." action={<button className="button button-primary" onClick={() => navigate('map')}>Scegli una sede</button>} />;

  const formValid = form.title.trim().length >= 3 && form.theme.trim().length >= 3 && form.curatorialText.trim().length >= 20 && form.artworkIds.length > 0 && form.artworkIds.length <= 12;

  return (
    <div className="exhibitions-page">
      <section className="metric-grid metric-grid-4">
        <article className="metric-card"><Pencil size={19} /><span>Bozze in lavorazione</span><strong>{totals.drafts}</strong><small>Progetti non ancora aperti al pubblico</small></article>
        <article className="metric-card"><DoorOpen size={19} /><span>Mostre aperte</span><strong>{totals.open}</strong><small>Visite ed effetti simulati ogni settimana</small></article>
        <article className="metric-card"><Images size={19} /><span>Visite cumulate</span><strong>{totals.visitors}</strong><small>Pubblico generato dai progetti espositivi</small></article>
        <article className="metric-card"><TrendingUp size={19} /><span>Ricavi dalle mostre</span><strong>{formatMoney(totals.revenue, true)}</strong><small>Vendite nate durante le esposizioni</small></article>
      </section>

      <section className="panel exhibitions-toolbar"><div><span className="eyebrow">CURATELA PERSONALE</span><h3>Progetta una mostra, non solo un evento</h3><p>Scegli opere, tema, testo, durata, illuminazione e promozione. All’apertura il costo viene addebitato e le opere vengono collocate nel digital twin.</p></div><button className="button button-primary" onClick={startCreate}><Plus size={16} /> Nuova mostra</button></section>

      {showForm && <section className="panel exhibition-form-panel">
        <header className="panel-header"><div><span className="eyebrow">{editingId ? 'MODIFICA BOZZA' : 'NUOVO PROGETTO'}</span><h3>{editingId ? 'Rivedi il progetto curatoriale' : 'Curare la prossima mostra'}</h3></div><span>Costo stimato {formatMoney(estimatedCost)}</span></header>
        <div className="exhibition-form-grid">
          <label className="field"><span>Titolo</span><input value={form.title} maxLength={120} onChange={(event) => update('title', event.target.value)} placeholder="Es. Materie della città" /></label>
          <label className="field"><span>Tema</span><input value={form.theme} maxLength={160} onChange={(event) => update('theme', event.target.value)} placeholder="Es. Memoria e trasformazione urbana" /></label>
          <label className="field"><span>Sede</span><select value={form.playerPropertyId} onChange={(event) => { update('playerPropertyId', event.target.value); update('floorLevel', 0); }}>{dashboard.properties.map((item) => <option key={item.id} value={item.id}>{item.property.name}</option>)}</select></label>
          <label className="field"><span>Piano espositivo</span><select value={form.floorLevel} onChange={(event) => update('floorLevel', Number(event.target.value))}>{Array.from({ length: property.property.floors }, (_, level) => <option key={level} value={level}>{level === 0 ? 'Piano terra' : `Piano ${level}`}</option>)}</select></label>
          <label className="field"><span>Durata · settimane</span><input type="number" min={1} max={12} value={form.durationWeeks} onChange={(event) => update('durationWeeks', Number(event.target.value))} /></label>
          <label className="field"><span>Promozione</span><select value={form.promotion} onChange={(event) => update('promotion', event.target.value as ExhibitionInput['promotion'])}>{EXHIBITION_PROMOTIONS.map((item) => <option key={item.key} value={item.key}>{item.label} · {formatMoney(item.cost)}</option>)}</select></label>
          <label className="field"><span>Illuminazione</span><select value={form.lighting} onChange={(event) => update('lighting', event.target.value as ExhibitionInput['lighting'])}>{EXHIBITION_LIGHTING.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
          <label className="field exhibition-curatorial-field"><span>Testo curatoriale</span><textarea value={form.curatorialText} maxLength={5000} onChange={(event) => update('curatorialText', event.target.value)} placeholder="Racconta il perché del progetto, il dialogo tra le opere e l’esperienza che vuoi offrire al pubblico…" /></label>
        </div>
        <div className="exhibition-choice-notes"><p><strong>Promozione:</strong> {selectedPromotion?.description}</p><p><strong>Luce:</strong> {selectedLighting?.description}</p></div>
        <div className="exhibition-artwork-picker"><header><div><span className="eyebrow">SELEZIONE DELLE OPERE</span><h4>{form.artworkIds.length} / 12 opere selezionate · allestimento {formatMoney(form.artworkIds.length * 600)}</h4></div><span>Solo opere disponibili e ritirate dal market</span></header>
          {!inventory ? <LoadingBlock label="Caricamento collezione" /> : inventory.length === 0 ? <EmptyState title="Collezione vuota" description="Acquista prima alcune opere dal market o dal portfolio degli artisti." /> : <div className="exhibition-artwork-options">{inventory.map((artwork) => {
            const eligible = artwork.availability === 'gallery' && ['ok', 'damaged'].includes(artwork.conditionStatus);
            const selected = form.artworkIds.includes(artwork.id);
            const reason = artwork.availability === 'market' ? 'Ritira l’inserzione dal market' : !['ok', 'damaged'].includes(artwork.conditionStatus) ? 'Non disponibile' : artwork.availability !== 'gallery' ? 'Non in galleria' : '';
            return <button type="button" key={artwork.id} className={cx('exhibition-artwork-option', selected && 'selected')} disabled={!eligible || busy} onClick={() => toggleArtwork(artwork)}><ArtworkImage saveId={saveId} artworkId={artwork.id} alt={artwork.title} loading="lazy" /><span><strong>{artwork.title}</strong><small>{artwork.artistName}</small><em>{selected ? 'Selezionata' : eligible ? 'Clicca per selezionare' : reason}</em></span></button>;
          })}</div>}
        </div>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions"><button className="button button-ghost" disabled={busy} onClick={() => { setShowForm(false); setEditingId(null); }}>Annulla</button><button className="button button-primary" disabled={busy || !formValid} onClick={() => void saveExhibition()}>{editingId ? 'Salva modifiche' : 'Crea bozza curatoriale'}</button></div>
      </section>}

      {error && !showForm && <div className="form-error">{error}</div>}
      {!exhibitions ? <LoadingBlock label="Caricamento dei progetti espositivi" /> : exhibitions.length === 0 ? <section className="panel"><EmptyState icon={<CalendarRange size={25} />} title="Nessuna mostra curata" description="Crea una bozza, seleziona le opere e scrivi il testo curatoriale. Potrai aprirla quando vuoi e visitarla nel 3D." action={<button className="button button-primary" onClick={startCreate}>Curare la prima mostra</button>} /></section> : <div className="exhibition-card-grid">{exhibitions.map((exhibition) => <article key={exhibition.id} className={cx('panel', 'exhibition-card', exhibition.status)}>
        <header><span className={cx('status-badge', exhibition.status)}>{STATUS_LABELS[exhibition.status]}</span><span className="eyebrow">{exhibition.galleryName} · piano {exhibition.floorLevel}</span></header>
        <h3>{exhibition.title}</h3><strong className="exhibition-theme">{exhibition.theme}</strong><p className="exhibition-curatorial">{exhibition.curatorialText}</p>
        <div className="exhibition-card-artworks">{exhibition.artworks.slice(0, 5).map((artwork) => <div key={artwork.id} title={artwork.title}><ArtworkImage saveId={saveId} artworkId={artwork.id} alt={artwork.title} loading="lazy" /></div>)}{exhibition.artworks.length > 5 && <span>+{exhibition.artworks.length - 5}</span>}</div>
        <div className="exhibition-card-details"><span>{exhibitionPromotionLabel(exhibition.promotion)}</span><span>{exhibitionLightingLabel(exhibition.lighting)}</span><span>{exhibition.durationWeeks} settimane</span></div>
        <div className="exhibition-card-metrics"><div><span>Visite</span><strong>{exhibition.totalVisitors}</strong></div><div><span>Vendite</span><strong>{exhibition.totalSales}</strong></div><div><span>Ricavi</span><strong>{formatMoney(exhibition.totalRevenue, true)}</strong></div><div><span>Reputazione</span><strong>+{exhibition.reputationEffect.toFixed(1)}</strong></div></div>
        <p className="exhibition-card-week">{exhibition.status === 'draft' ? `Costo di apertura ${formatMoney(exhibition.openingCost)} · bozza creata in settimana ${exhibition.createdWeek}` : exhibition.status === 'open' ? `Settimane ${exhibition.startWeek}–${exhibition.endWeek} · ${Math.max(0, exhibition.endWeek - dashboard.save.week)} settimane rimanenti` : `Progetto svolto nelle settimane ${exhibition.startWeek}–${exhibition.endWeek}`}</p>
        <footer>{exhibition.status === 'draft' ? <><button className="button button-ghost" disabled={busy} onClick={() => startEdit(exhibition)}><Pencil size={14} /> Modifica</button><button className="button button-ghost" disabled={busy} onClick={() => setDeleting(exhibition)}><Trash2 size={14} /> Elimina</button><button className="button button-primary" disabled={busy || dashboard.metrics.cash < exhibition.openingCost} onClick={() => setOpening(exhibition)}><DoorOpen size={14} /> Apri mostra</button></> : <button className="button button-primary button-full" onClick={() => setScene(exhibition)}><Box size={15} /> Visita la mostra in 3D</button>}</footer>
      </article>)}</div>}

      {opening && <ConfirmDialog title={`Aprire «${opening.title}»?`} description={<p>Verranno addebitati <strong>{formatMoney(opening.openingCost)}</strong> per allestimento e promozione. Le {opening.artworks.length} opere saranno collocate al piano {opening.floorLevel}; se lo spazio non basta, l’operazione verrà annullata senza addebiti.</p>} confirmLabel="Apri e allestisci" busy={busy} onClose={() => { if (!busy) setOpening(null); }} onConfirm={() => void confirmOpen()} />}
      {deleting && <ConfirmDialog title={`Eliminare la bozza «${deleting.title}»?`} description={<p>Il progetto e il testo curatoriale verranno eliminati. Le opere non saranno spostate né vendute.</p>} confirmLabel="Elimina bozza" busy={busy} destructive onClose={() => { if (!busy) setDeleting(null); }} onConfirm={() => void confirmDelete()} />}
      {scene && <ExhibitionSceneModal saveId={saveId} exhibition={scene} quality={dashboard.save.settings.quality} onClose={() => setScene(null)} onOpenGallery={() => { setScene(null); navigate('gallery'); }} />}
    </div>
  );
}
