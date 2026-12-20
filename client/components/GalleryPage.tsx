import { useEffect, useMemo, useState } from 'react';
import { Building2, Images, MapPin, Move } from 'lucide-react';
import type { Artwork, GalleryPlan, Paginated } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { planExhibitionCapacity, type FloorSelection } from '../lib/gallery-placement';
import { GalleryScene } from './GalleryScene';
import { FloorPlanPanel } from './FloorPlan';
import { EmptyState, LoadingBlock } from './ui';

export function GalleryPage({ dashboard, navigate, openArtwork, notify }: GamePageProps) {
  const [inventory, setInventory] = useState<Paginated<Artwork> | null>(null);
  const [plan, setPlan] = useState<GalleryPlan | null>(null);
  const [selectedFloor, setSelectedFloor] = useState<FloorSelection>('all');
  const [destinations, setDestinations] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const playerProperty = dashboard.properties[0];
  const saveId = dashboard.save.id;
  const playerPropertyId = playerProperty?.id;

  useEffect(() => {
    if (!playerPropertyId) return;
    let active = true;
    setPlan(null);
    setInventory(null);
    setSelectedFloor('all');
    setError('');
    Promise.all([
      api.galleryPlan(saveId, playerPropertyId),
      api.artworks(saveId, { owner: 'player', page: 1, pageSize: 48, sort: 'title' }),
    ]).then(([planData, inventoryData]) => {
      if (!active) return;
      setPlan(planData);
      setInventory(inventoryData);
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Caricamento della galleria non riuscito'); });
    return () => { active = false; };
  }, [saveId, playerPropertyId, dashboard.save.updatedAt]);

  const placements = useMemo(() => plan?.placements
    .filter((placement) => selectedFloor === 'all' || placement.floor.level === selectedFloor) ?? [], [plan, selectedFloor]);

  async function move(artwork: Artwork) {
    if (!playerPropertyId || !plan) return;
    const current = plan.placements.find((placement) => placement.artwork.id === artwork.id);
    const floorLevel = destinations[artwork.id] ?? current?.floor.level ?? 0;
    setBusyId(artwork.id);
    try {
      const updated = await api.moveArtwork(saveId, playerPropertyId, artwork.id, floorLevel);
      setPlan(updated);
      notify(`«${artwork.title}» spostata al piano ${floorLevel}.`);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : 'Spostamento non riuscito', 'error');
    } finally {
      setBusyId('');
    }
  }

  if (!playerProperty) return <EmptyState icon={<Building2 size={28} />} title="Prima serve uno spazio" description="Acquista o affitta un immobile dalla mappa. Una planimetria dedicata sarà creata per la nuova sede." action={<button className="button button-primary" onClick={() => navigate('map')}>Scegli una sede</button>} />;
  const property = playerProperty.property;

  return (
    <div className="gallery-page">
      <section className="gallery-heading"><div><span className="eyebrow">DIGITAL TWIN · PLANIMETRIA PERSISTENTE</span><h2>{property.name}</h2><p><MapPin size={14} /> {property.address} · {property.neighborhood}</p></div><div><span>{playerProperty.tenure === 'purchase' ? 'Proprietà' : 'Sede in affitto'}</span><strong>{plan?.floors.length ?? property.floors} piani · {plan?.floors.flatMap((floor) => floor.rooms).length ?? property.rooms} sale · {property.area} m²</strong></div></section>
      {error && <div className="form-error">{error}</div>}
      {!plan || !inventory ? <LoadingBlock label="Lettura della planimetria e allestimento della scena 3D" /> : <>
        <div className="gallery-workspace">
          <GalleryScene plan={plan} placements={placements} selectedFloor={selectedFloor} saveId={saveId} quality={dashboard.save.settings.quality} />
          <FloorPlanPanel plan={plan} placements={placements} selectedFloor={selectedFloor} onSelect={setSelectedFloor} />
        </div>
        {plan.installations.length > 0 && <section className="panel gallery-installation-list"><header className="panel-header"><div><span className="eyebrow">INGOMBRI REALI</span><h3>Strutture collocate</h3></div><span>{plan.installations.length} installazioni</span></header><div>{plan.installations.map((installation) => <article key={installation.id}><strong>{installation.name}</strong><span>{installation.floorLevel === null ? 'Da collocare' : `Piano ${installation.floorLevel} · ${installation.roomName}`}</span><small>{installation.width} × {installation.depth} m · −{installation.capacityCost} slot</small></article>)}</div></section>}
        <section className="panel gallery-inventory"><header className="panel-header"><div><span className="eyebrow">INSTALLAZIONE CORRENTE</span><h3>Opere e assegnazioni</h3></div><span>{placements.length} nella vista · {inventory.total} in inventario · capienza libera totale {Math.max(0, planExhibitionCapacity(plan) - plan.placements.length)}</span></header>{inventory.items.length === 0 ? <EmptyState icon={<Images size={24} />} title="Le sale sono ancora vuote" description="Le opere acquistate saranno distribuite nelle sale espositive secondo la capienza della planimetria." action={<button className="button button-primary" onClick={() => navigate('market')}>Acquista la prima opera</button>} /> : <>
          <div className="gallery-artwork-strip">{inventory.items.map((artwork) => {
            const placement = plan.placements.find((item) => item.artwork.id === artwork.id);
            const destination = destinations[artwork.id] ?? placement?.floor.level ?? 0;
            const unavailable = artwork.availability !== 'gallery' || !['ok', 'damaged'].includes(artwork.conditionStatus);
            return <article className="gallery-artwork-item" key={artwork.id}>
              <button className="gallery-artwork-open" onClick={() => openArtwork(artwork.id)}><img src={api.artworkAsset(saveId, artwork)} alt={artwork.title} loading="lazy" /><span>{artwork.title}</span></button>
              <small>{placement ? `${placement.floor.name} · ${placement.room.name} · slot ${placement.slot + 1}` : unavailable ? 'Non disponibile per l’esposizione' : 'Non collocata'}</small>
              <div className="artwork-move-controls"><select aria-label={`Piano per ${artwork.title}`} value={destination} disabled={unavailable} onChange={(event) => setDestinations((current) => ({ ...current, [artwork.id]: Number(event.target.value) }))}>{plan.floors.map((floor) => <option key={floor.id} value={floor.level}>{floor.name}</option>)}</select><button className="button button-outline button-small" disabled={unavailable || busyId === artwork.id} onClick={() => void move(artwork)}><Move size={13} /> Sposta</button></div>
            </article>;
          })}</div>
          {placements.length < inventory.items.length && <p className="panel-note">Le opere senza slot restano in inventario. Libera spazio spostandole o scegliendo un altro piano; vendita, restauro e furto liberano automaticamente l’assegnazione.</p>}
        </>}</section>
      </>}
    </div>
  );
}
