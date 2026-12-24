import { Modal } from '../ui';
import { EventSimulationModal } from '../EventSimulationModal';
import { CityAuctionExperience } from './CityAuctionExperience';
import { CityCollectorExperience } from './CityCollectorExperience';
import { CityGenericInteriorExperience } from './CityGenericInteriorExperience';
import { CityOwnedGalleryExperience } from './CityOwnedGalleryExperience';
import { CityRestorationExperience } from './CityRestorationExperience';
import { CityStudioExperience } from './CityStudioExperience';
import type { CityDestinationExperienceProps } from './experience-shared';

export function CityDestinationExperience(props: CityDestinationExperienceProps) {
  const { destination, saveId, onClose } = props;
  const experience = destination.experience;
  if (!experience) return null;
  if (experience.type === 'event' && destination.entityId) {
    return <EventSimulationModal saveId={saveId} eventId={destination.entityId} onClose={onClose} />;
  }
  if (experience.type === 'owned_gallery') return <CityOwnedGalleryExperience {...props} />;

  let content;
  switch (experience.type) {
    case 'artist_studio':
      content = <CityStudioExperience {...props} />;
      break;
    case 'collector':
      content = <CityCollectorExperience {...props} />;
      break;
    case 'auction':
      content = <CityAuctionExperience {...props} />;
      break;
    case 'restoration':
      content = <CityRestorationExperience {...props} />;
      break;
    default:
      content = <CityGenericInteriorExperience {...props} />;
  }

  return <Modal title={destination.name} eyebrow={`${destination.kindLabel} · DESTINAZIONE FASE 5`} onClose={onClose} extraWide>
    <div className="city-destination-experience" data-experience={experience.type} data-entity-id={destination.entityId ?? ''}>{content}</div>
  </Modal>;
}
