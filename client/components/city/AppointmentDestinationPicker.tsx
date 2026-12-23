import { useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { CityDestination, CityDistrictData, CityDistrictId, CityIndex } from '../../../shared/city';
import type { Property } from '../../../shared/types';
import { api } from '../../lib/api';
import { loadCityDistrict, loadCityIndex } from '../../lib/city/data';
import { destinationsForDistrict } from '../../lib/city/destinations';
import { useCityProfessionalDirectory } from '../../lib/city/use-professional-directory';

export function AppointmentDestinationPicker({ saveId, value, disabled, onChange }: {
  saveId: string;
  value: CityDestination | null;
  disabled?: boolean;
  onChange: (destination: CityDestination | null) => void;
}) {
  const [index, setIndex] = useState<CityIndex | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [districtId, setDistrictId] = useState<CityDistrictId>(value?.districtId ?? 'chelsea');
  const [data, setData] = useState<CityDistrictData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { directory, error: directoryError } = useCityProfessionalDirectory(saveId);

  useEffect(() => {
    let active = true;
    Promise.all([loadCityIndex(), api.properties(saveId)]).then(([cityIndex, items]) => {
      if (!active) return;
      setIndex(cityIndex);
      setProperties(items);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Destinazioni non disponibili');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [saveId]);

  useEffect(() => {
    if (value?.districtId) setDistrictId(value.districtId);
  }, [value?.districtId]);

  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    loadCityDistrict(districtId).then((result) => {
      if (active) setData(result);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Quartiere non disponibile');
    });
    return () => { active = false; };
  }, [districtId]);

  const destinations = useMemo(() => data ? destinationsForDistrict(data, properties, directory) : [], [data, properties, directory]);
  const selectedId = value?.districtId === districtId ? value.id : '';

  return (
    <div className="appointment-destination-picker">
      <label>Quartiere della destinazione<select aria-label="Quartiere della destinazione" value={districtId} disabled={disabled || loading || !index} onChange={(event) => { onChange(null); setDistrictId(event.target.value as CityDistrictId); }}>{index?.districts.map((district) => <option key={district.id} value={district.id}>{district.name}</option>)}</select></label>
      <label>Luogo<select aria-label="Destinazione dell’appuntamento" value={selectedId} disabled={disabled || !data} onChange={(event) => onChange(destinations.find((item) => item.id === event.target.value) ?? null)}><option value="">Nessuna destinazione cittadina</option>{destinations.map((destination) => <option key={destination.id} value={destination.id}>{destination.name} · {destination.kindLabel}</option>)}</select></label>
      {value && value.districtId === districtId && <p className="appointment-destination-selected"><MapPin size={13} /><span><strong>{value.name}</strong><small>{value.address || `${value.lat.toFixed(5)}, ${value.lon.toFixed(5)}`}</small></span></p>}
      {loading && <small>Caricamento della geografia locale…</small>}
      {!loading && !data && !error && <small>Caricamento delle destinazioni del quartiere…</small>}
      {(error || directoryError) && <small className="form-error">{error || directoryError}</small>}
    </div>
  );
}
