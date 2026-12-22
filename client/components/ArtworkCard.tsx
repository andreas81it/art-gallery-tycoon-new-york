import { ArrowUpRight, MapPin } from 'lucide-react';
import type { Artwork } from '../../shared/types';
import { cx, formatMoney } from '../lib/format';
import { ArtworkImage } from './ArtworkImage';

export function availabilityLabel(artwork: Artwork): string {
  if (artwork.conditionStatus === 'stolen') return 'Opera rubata';
  if (artwork.conditionStatus === 'under_restoration') return 'In restauro';
  if (artwork.conditionStatus === 'damaged' && artwork.owner === 'player') return 'Danneggiata';
  if (artwork.owner === 'player' && artwork.availability === 'market') return 'Tua inserzione';
  if (artwork.owner === 'player') return 'Nel tuo inventario';
  const labels: Record<Artwork['availability'], string> = {
    market: 'Market desk',
    auction: 'In asta',
    collection: 'Collezione privata',
    gallery: 'Galleria',
    museum: 'Prestito istituzionale',
    restoration: 'In restauro',
    stolen: 'Opera rubata',
  };
  return labels[artwork.availability];
}

export function ArtworkCard({ artwork, saveId, onOpen }: { artwork: Artwork; saveId: string; onOpen: (id: string) => void }) {
  const price = artwork.availability === 'market' && artwork.askingPrice !== null ? artwork.askingPrice : artwork.currentValue;
  return (
    <article className="artwork-card">
      <button className="artwork-image-button" onClick={() => onOpen(artwork.id)} aria-label={`Apri ${artwork.title}`}>
        <ArtworkImage saveId={saveId} artworkId={artwork.id} alt={`${artwork.title} di ${artwork.artistName}`} loading="lazy" data-scene={artwork.imageScene} />
        <span className={cx('artwork-status', artwork.owner === 'player' && 'owned', ['damaged', 'under_restoration', 'stolen'].includes(artwork.conditionStatus) && 'attention')}>{availabilityLabel(artwork)}</span>
        {artwork.editionSize !== null && artwork.editionNumber !== null && <span className="artwork-edition-badge">Edizione n° {artwork.editionNumber} di {artwork.editionSize}</span>}
        <span className="artwork-open-icon"><ArrowUpRight size={17} /></span>
      </button>
      <div className="artwork-card-body"><span className="eyebrow">{artwork.category} · {artwork.year}</span><button className="artwork-title" onClick={() => onOpen(artwork.id)}>{artwork.title}</button><p>{artwork.artistName}{!artwork.artistFictional && <span className="museum-badge">MET · CC0</span>}{artwork.artistEmerging && <span className="museum-badge emerging-badge">EMERGENTE</span>}</p>{artwork.owner === 'player' && <p className="artwork-location"><MapPin size={12} /> {artwork.placementInfo ? `${artwork.placementInfo.galleryName} · ${artwork.placementInfo.floorName} · ${artwork.placementInfo.roomName}` : 'In inventario · non esposta in alcuna galleria'}</p>}<div className="artwork-themes">{artwork.themes.slice(0, 2).map((theme) => <span key={theme}>{theme}</span>)}</div>{artwork.editionSize !== null && artwork.editionNumber !== null && <div className="artwork-edition"><span>Opera non unica · tiratura numerata</span><strong>Esemplare n° {artwork.editionNumber} di {artwork.editionSize}</strong></div>}<footer><div><span>{artwork.askingPrice !== null && artwork.availability === 'market' ? 'Prezzo richiesto' : 'Valore stimato'}</span><strong>{formatMoney(price)}</strong></div>{artwork.askingPrice !== null && artwork.availability === 'market' && <small>Stima {formatMoney(artwork.currentValue, true)}</small>}</footer></div>
    </article>
  );
}
