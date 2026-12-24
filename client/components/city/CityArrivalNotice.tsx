import { Check, MapPin } from 'lucide-react';

export function CityArrivalNotice({ arrived, destinationName }: { arrived: boolean; destinationName: string }) {
  return <div className={arrived ? 'city-arrival-unlocked' : 'city-arrival-preview'} data-arrival-unlocked={arrived ? 'true' : 'false'}>
    {arrived ? <Check size={16} /> : <MapPin size={16} />}
    <div><strong>{arrived ? 'Arrivo verificato' : 'Anteprima da mappa'}</strong><p>{arrived
      ? `La posizione a ${destinationName} abilita le azioni della visita. Ogni operazione viene registrata dal gestionale.`
      : 'Puoi esplorare interno e dettagli e pianificare in agenda. Per registrare visite, incontri, offerte o restauri dalla città raggiungi prima la destinazione.'}</p></div>
  </div>;
}
