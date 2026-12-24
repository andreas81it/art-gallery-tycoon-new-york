import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import type { CityProfessionalDirectory } from './destinations';

export function useCityProfessionalDirectory(saveId: string): {
  directory: CityProfessionalDirectory | undefined;
  error: string;
  reload: () => void;
} {
  const [directory, setDirectory] = useState<CityProfessionalDirectory>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((current) => current + 1), []);

  useEffect(() => {
    let active = true;
    setError('');
    Promise.all([
      api.artists(saveId, { page: 1, pageSize: 48 }),
      api.relationships(saveId),
      api.auctions(saveId, 'active'),
      api.events(saveId),
      api.dashboard(saveId),
    ]).then(([artists, relationships, auctions, events, dashboard]) => {
      if (!active) return;
      setDirectory({ artists: artists.items, relationships, auctions, events, playerProperties: dashboard.properties });
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Directory professionale non disponibile');
    });
    return () => { active = false; };
  }, [saveId, revision]);

  return { directory, error, reload };
}
