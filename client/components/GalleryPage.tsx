import { useEffect, useMemo, useState } from 'react';
import { Building2, Images, MapPin } from 'lucide-react';
import type { Artwork, ArtworkPlacement, GalleryPlan, Paginated } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { buildArtworkPlacements, planExhibitionCapacity, type FloorSelection } from '../lib/gallery-placement';
import { GalleryScene } from './GalleryScene';
import { FloorPlanPanel } from './FloorPlan';
import { EmptyState, LoadingBlock } from './ui';

export function GalleryPage({ dashboard, navigate, openArtwork }: GamePageProps) {
  const [inventory, setInventory] = useState<Paginated<Artwork> | null>(null);
  const [plan, setPlan] = useState<GalleryPlan | null>(null);
  const [selectedFloor, setSelectedFloor] = useState<FloorSelection>('all');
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

  const placements = useMemo<ArtworkPlacement[]>(() => plan && inventory
    ? buildArtworkPlacements(plan, inventory.items, selectedFloor)
    : [], [plan, inventory, selectedFloor]);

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
        <section className="panel gallery-inventory"><header className="panel-header"><div><span className="eyebrow">INSTALLAZIONE CORRENTE</span><h3>Opere collocate</h3></div><span>{placements.length} nella vista · {inventory.total} in inventario · capienza totale {planExhibitionCapacity(plan)}</span></header>{inventory.items.length === 0 ? <EmptyState icon={<Images size={24} />} title="Le sale sono ancora vuote" description="Le opere acquistate saranno distribuite nelle sale espositive secondo la capienza della planimetria." action={<button className="button button-primary" onClick={() => navigate('market')}>Acquista la prima opera</button>} /> : <>
          <div className="gallery-artwork-strip">{placements.map((placement) => <button key={placement.artwork.id} onClick={() => openArtwork(placement.artwork.id)}><img src={`/api/saves/${saveId}/artworks/${placement.artwork.id}/image.svg`} alt={placement.artwork.title} loading="lazy" /><span>{placement.artwork.title}</span><small>{placement.floor.name} · {placement.room.name}</small></button>)}</div>
          {placements.length < inventory.items.length && <p className="panel-note">Le opere oltre la capienza della vista corrente restano in inventario. Seleziona un altro piano o amplia gli spazi espositivi.</p>}
        </>}</section>
      </>}
    </div>
  );
}
