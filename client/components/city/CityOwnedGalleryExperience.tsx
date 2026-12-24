import { useEffect, useMemo, useState } from 'react';
import { Box, ExternalLink, Images } from 'lucide-react';
import type { GalleryPlan } from '../../../shared/types';
import { api } from '../../lib/api';
import type { FloorSelection } from '../../lib/gallery-placement';
import { cx } from '../../lib/format';
import { GalleryScene } from '../GalleryScene';
import { LoadingBlock, Modal } from '../ui';
import { CityAppointmentForm } from './CityAppointmentForm';
import { CityArrivalNotice } from './CityArrivalNotice';
import type { CityDestinationExperienceProps } from './experience-shared';

export function CityOwnedGalleryExperience(props: CityDestinationExperienceProps) {
  const { saveId, destination, quality, onClose, navigate } = props;
  const playerPropertyId = destination.experience?.playerPropertyId ?? '';
  const [plan, setPlan] = useState<GalleryPlan | null>(null);
  const [selectedFloor, setSelectedFloor] = useState<FloorSelection>(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!playerPropertyId) {
      setError('Sede non collegata a una proprietà del salvataggio.');
      return () => { active = false; };
    }
    api.galleryPlan(saveId, playerPropertyId).then((data) => {
      if (!active) return;
      setPlan(data);
      setSelectedFloor(data.floors[0]?.level ?? 0);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Planimetria non disponibile');
    });
    return () => { active = false; };
  }, [saveId, playerPropertyId]);

  const placements = useMemo(() => plan?.placements.filter((placement) => selectedFloor === 'all' || placement.floor.level === selectedFloor) ?? [], [plan, selectedFloor]);
  return <Modal title={destination.name} eyebrow="LA TUA GALLERIA · DIGITAL TWIN PERSISTENTE" onClose={onClose} extraWide>
    <div className="city-owned-gallery-experience">
      <CityArrivalNotice arrived destinationName={destination.name} />
      {error && <div className="form-error">{error}</div>}
      {!plan && !error && <LoadingBlock label="Apertura della planimetria persistente della galleria" />}
      {plan && <>
        <div className="exhibition-floor-picker"><button className={cx('chip', selectedFloor === 'all' && 'active')} onClick={() => setSelectedFloor('all')}>Tutti i piani</button>{plan.floors.map((floor) => <button key={floor.id} className={cx('chip', selectedFloor === floor.level && 'active')} onClick={() => setSelectedFloor(floor.level)}>{floor.name}</button>)}<span><Images size={14} /> {placements.length} opere nella vista</span></div>
        <GalleryScene plan={plan} placements={placements} selectedFloor={selectedFloor} saveId={saveId} quality={quality} />
        <div className="city-owned-gallery-metrics"><span><strong>{plan.floors.length}</strong> piani reali</span><span><strong>{plan.placements.length}</strong> collocamenti persistenti</span><span><strong>{plan.installations.length}</strong> installazioni</span><span><strong>{plan.staff?.length ?? 0}</strong> membri del team</span></div>
        <footer className="exhibition-3d-footer"><p><Box size={14} /> Opere, sale, installazioni e personale provengono dal piano reale del salvataggio. Modifiche e vendite si riflettono in questa vista.</p><button className="button button-outline" onClick={() => { onClose(); navigate('gallery'); }}>Modifica allestimento <ExternalLink size={14} /></button></footer>
        <CityAppointmentForm {...props} npcName="Visita privata in galleria" />
      </>}
    </div>
  </Modal>;
}
