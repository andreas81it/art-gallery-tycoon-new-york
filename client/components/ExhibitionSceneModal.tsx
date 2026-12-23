import { useEffect, useMemo, useState } from 'react';
import { Box, ExternalLink, Images } from 'lucide-react';
import type { Exhibition, GalleryPlan } from '../../shared/types';
import { api } from '../lib/api';
import type { FloorSelection } from '../lib/gallery-placement';
import { cx, formatMoney } from '../lib/format';
import { GalleryScene } from './GalleryScene';
import { LoadingBlock, Modal } from './ui';

export function ExhibitionSceneModal({ saveId, exhibition, quality, onClose, onOpenGallery }: {
  saveId: string;
  exhibition: Exhibition;
  quality: 'high' | 'medium' | 'low';
  onClose: () => void;
  onOpenGallery: () => void;
}) {
  const [plan, setPlan] = useState<GalleryPlan | null>(null);
  const [selectedFloor, setSelectedFloor] = useState<FloorSelection>(exhibition.floorLevel);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.galleryPlan(saveId, exhibition.playerPropertyId)
      .then((data) => { if (active) setPlan(data); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Planimetria non disponibile'); });
    return () => { active = false; };
  }, [saveId, exhibition.playerPropertyId]);

  const artworkIds = useMemo(() => new Set(exhibition.artworks.map((artwork) => artwork.id)), [exhibition.artworks]);
  const placements = useMemo(() => plan?.placements.filter((placement) => artworkIds.has(placement.artwork.id)) ?? [], [plan, artworkIds]);
  const visiblePlacements = placements.filter((placement) => selectedFloor === 'all' || placement.floor.level === selectedFloor);

  return (
    <Modal title={exhibition.title} eyebrow="VISITA CURATORIALE 3D" onClose={onClose} extraWide>
      <div className="exhibition-3d">
        <div className="exhibition-3d-intro">
          <div><span className="eyebrow">{exhibition.galleryName} · {exhibition.theme}</span><p>{exhibition.curatorialText}</p></div>
          <div className="exhibition-3d-metrics"><span><strong>{exhibition.artworks.length}</strong> opere nel progetto</span><span><strong>{placements.length}</strong> attualmente allestite</span><span><strong>{exhibition.totalVisitors}</strong> visite</span><span><strong>{formatMoney(exhibition.totalRevenue, true)}</strong> ricavi</span></div>
        </div>
        {plan && <div className="exhibition-floor-picker"><button className={cx('chip', selectedFloor === 'all' && 'active')} onClick={() => setSelectedFloor('all')}>Tutti i piani</button>{plan.floors.map((floor) => <button key={floor.id} className={cx('chip', selectedFloor === floor.level && 'active')} onClick={() => setSelectedFloor(floor.level)}>{floor.name}</button>)}<span><Images size={14} /> {visiblePlacements.length} opere nella vista</span></div>}
        {error && <div className="form-error">{error}</div>}
        {!plan && !error && <LoadingBlock label="Allestimento della mostra nel digital twin" />}
        {plan && <GalleryScene plan={plan} placements={visiblePlacements} selectedFloor={selectedFloor} saveId={saveId} quality={quality} />}
        <footer className="exhibition-3d-footer"><p><Box size={14} /> Il render mostra le opere del progetto effettivamente collocate: vendite e spostamenti nella galleria si riflettono qui. Trascina per esplorarlo.</p><button className="button button-outline" onClick={onOpenGallery}>Modifica allestimento <ExternalLink size={14} /></button></footer>
      </div>
    </Modal>
  );
}
