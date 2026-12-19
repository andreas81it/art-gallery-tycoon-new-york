import { useEffect, useState } from 'react';
import { Building2, Images, MapPin } from 'lucide-react';
import type { Artwork, Paginated } from '../../shared/types';
import type { GamePageProps } from '../lib/page';
import { api } from '../lib/api';
import { GalleryScene } from './GalleryScene';
import { EmptyState, LoadingBlock } from './ui';

export function GalleryPage({ dashboard, navigate, openArtwork }: GamePageProps) {
  const [inventory, setInventory] = useState<Paginated<Artwork> | null>(null);
  const [error, setError] = useState('');
  const property = dashboard.properties[0]?.property;
  const saveId = dashboard.save.id;

  useEffect(() => {
    let active = true;
    api.artworks(saveId, { owner: 'player', page: 1, pageSize: 48, sort: 'title' }).then((data) => { if (active) setInventory(data); }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [saveId, dashboard.save.updatedAt]);

  if (!property) return <EmptyState icon={<Building2 size={28} />} title="Prima serve uno spazio" description="Acquista o affitta un immobile dalla mappa. La scena 3D ne deriverà superficie, soffitti e disposizione." action={<button className="button button-primary" onClick={() => navigate('map')}>Scegli una sede</button>} />;

  return (
    <div className="gallery-page">
      <section className="gallery-heading"><div><span className="eyebrow">DIGITAL TWIN · VIEWER 3D</span><h2>{property.name}</h2><p><MapPin size={14} /> {property.address} · {property.neighborhood}</p></div><div><span>{dashboard.properties[0].tenure === 'purchase' ? 'Proprietà' : 'Sede in affitto'}</span><strong>{property.rooms} sale · {property.area} m²</strong></div></section>
      {error && <div className="form-error">{error}</div>}
      {!inventory ? <LoadingBlock label="Allestimento della scena 3D" /> : <>
        <GalleryScene property={property} artworks={inventory.items} saveId={saveId} quality={dashboard.save.settings.quality} />
        <section className="panel gallery-inventory"><header className="panel-header"><div><span className="eyebrow">INSTALLAZIONE CORRENTE</span><h3>Opere nella scena</h3></div><span>{inventory.total} nel database · max 12 nel viewer</span></header>{inventory.items.length === 0 ? <EmptyState icon={<Images size={24} />} title="La stanza è ancora vuota" description="Le opere acquistate appariranno qui automaticamente, con immagini e categorie dal database." action={<button className="button button-primary" onClick={() => navigate('market')}>Acquista la prima opera</button>} /> : <div className="gallery-artwork-strip">{inventory.items.slice(0, 12).map((artwork) => <button key={artwork.id} onClick={() => openArtwork(artwork.id)}><img src={`/api/saves/${saveId}/artworks/${artwork.id}/image.svg`} alt={artwork.title} loading="lazy" /><span>{artwork.title}</span><small>{artwork.artistName}</small></button>)}</div>}</section>
      </>}
    </div>
  );
}
