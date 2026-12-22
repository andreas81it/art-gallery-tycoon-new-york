import { useEffect, useState, type ImgHTMLAttributes } from 'react';

export function ArtworkImage({ saveId, artworkId, src, onError, ...props }: {
  saveId: string;
  artworkId: string;
  src?: string;
} & ImgHTMLAttributes<HTMLImageElement>) {
  const primary = src ?? `/api/saves/${saveId}/artworks/${artworkId}/image`;
  const fallback = `/api/saves/${saveId}/artworks/${artworkId}/image?format=svg`;
  const [current, setCurrent] = useState(primary);

  useEffect(() => { setCurrent(primary); }, [primary]);

  return <img {...props} src={current} onError={(event) => {
    if (current !== fallback) {
      setCurrent(fallback);
    } else if (onError) {
      onError(event);
    }
  }} />;
}
