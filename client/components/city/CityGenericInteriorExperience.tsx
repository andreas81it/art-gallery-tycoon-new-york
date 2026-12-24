import { Building2, Info } from 'lucide-react';
import type { CityInteriorType } from '../../../shared/city';
import { CityAppointmentForm } from './CityAppointmentForm';
import { CityArrivalNotice } from './CityArrivalNotice';
import { CityInteriorScene } from './CityInteriorScene';
import type { CityDestinationExperienceProps } from './experience-shared';

export function CityGenericInteriorExperience(props: CityDestinationExperienceProps) {
  const { saveId, destination, quality, arrived, navigate } = props;
  const experience = destination.experience;
  const interior: CityInteriorType = experience?.interior && ['gallery', 'museum', 'event', 'meeting'].includes(experience.interior) ? experience.interior : 'meeting';
  const cultural = experience?.type === 'museum' || experience?.type === 'gallery';
  return <div className="city-generic-interior-experience">
    <CityArrivalNotice arrived={arrived} destinationName={destination.name} />
    <CityInteriorScene saveId={saveId} destination={destination} interior={interior} artworks={[]} quality={quality} decorativeAllowed />
    <section className="city-generic-destination-copy">
      <Building2 size={23} />
      <div><span className="eyebrow">{destination.simulated ? 'POSIZIONE DI GIOCO SIMULATA' : 'VENUE OPENSTREETMAP'}</span><h3>{destination.name}</h3><p>{destination.description}</p></div>
    </section>
    <div className="city-generic-limit"><Info size={16} /><p>Questo interno è un ambiente procedurale indicativo. Non registra una visita museale, non importa una collezione esterna e non produce vendite, prestiti, report o altri effetti economici. L’unica azione amministrativa aggiunta qui è l’appuntamento reale in agenda.</p></div>
    <div className="city-experience-inline-actions">{cultural && <button className="button button-outline" onClick={() => { props.onClose(); navigate('catalog'); }}>Esplora il catalogo del gioco</button>}<button className="button button-ghost" onClick={() => { props.onClose(); navigate('agenda'); }}>Apri l’agenda</button></div>
    <CityAppointmentForm {...props} />
  </div>;
}
