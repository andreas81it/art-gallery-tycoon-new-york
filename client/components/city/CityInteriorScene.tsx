import { useMemo } from 'react';
import type { CityDestination, CityInteriorType } from '../../../shared/city';
import type { Artwork } from '../../../shared/types';
import { buildProceduralInterior } from '../../lib/city/interiors';
import { GalleryScene } from '../GalleryScene';

export function CityInteriorScene({ saveId, destination, interior, artworks, quality, decorativeAllowed = false, occupantName, occupantRole }: {
  saveId: string;
  destination: CityDestination;
  interior: CityInteriorType;
  artworks: Artwork[];
  quality: 'high' | 'medium' | 'low';
  decorativeAllowed?: boolean;
  occupantName?: string;
  occupantRole?: string;
}) {
  const artworkKey = artworks.map((artwork) => artwork.id).join('|');
  const interiorView = useMemo(() => buildProceduralInterior(destination, interior, artworks, { decorative: decorativeAllowed, occupantName, occupantRole }), [destination, interior, artworkKey, decorativeAllowed, occupantName, occupantRole]);
  return <div className="city-interior-scene" data-interior={interior} data-decorative={interiorView.decorative ? 'true' : 'false'}>
    <GalleryScene plan={interiorView.plan} placements={interiorView.placements} selectedFloor={0} saveId={saveId} quality={quality} loadArtworkTextures={!interiorView.decorative} />
    <p className="city-interior-disclaimer">{interiorView.decorative
      ? 'Interno e composizioni decorative generati proceduralmente: non riproducono la planimetria o la collezione reale del luogo e non hanno valore economico.'
      : interiorView.placements.length > 0
        ? 'Le opere mostrate usano gli ID e le texture reali del salvataggio. Architettura e disposizione dell’interno restano procedurali e indicative.'
        : 'Nessuna opera reale è attualmente disponibile per questo interno. Architettura e arredi sono procedurali e indicativi.'}</p>
  </div>;
}
