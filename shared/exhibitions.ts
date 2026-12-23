import type { ExhibitionLighting, ExhibitionPromotion } from './types.js';

export const EXHIBITION_PROMOTIONS: { key: ExhibitionPromotion; label: string; description: string; cost: number; reach: number }[] = [
  { key: 'none', label: 'Solo pubblico della galleria', description: 'Nessuna spesa extra: la mostra vive di passaggio e relazioni.', cost: 0, reach: 0.75 },
  { key: 'local', label: 'Promozione di quartiere', description: 'Inviti, social locali e stampa di quartiere.', cost: 2500, reach: 1.15 },
  { key: 'city', label: 'Campagna newyorkese', description: 'Uffici stampa, critica e collezionisti di tutta la città.', cost: 8000, reach: 1.65 },
  { key: 'international', label: 'Promozione internazionale', description: 'Press internazionale, fiere e collezionisti esteri.', cost: 20000, reach: 2.35 },
];

export const EXHIBITION_LIGHTING: { key: ExhibitionLighting; label: string; description: string; quality: number }[] = [
  { key: 'natural', label: 'Luce naturale', description: 'Atmosfera morbida, ideale per lavori su carta e fotografia.', quality: 0.96 },
  { key: 'focused', label: 'Faretti curatoriali', description: 'Luce calibrata su ogni opera e percorso di visita leggibile.', quality: 1.08 },
  { key: 'dramatic', label: 'Illuminazione scenica', description: 'Contrasti teatrali e forte identità, ma non è adatta a ogni opera.', quality: 1.02 },
];

export function exhibitionOpeningCost(artworkCount: number, promotion: ExhibitionPromotion): number {
  const promotionCost = EXHIBITION_PROMOTIONS.find((item) => item.key === promotion)?.cost ?? 0;
  return Math.max(0, artworkCount) * 600 + promotionCost;
}

export function exhibitionPromotionLabel(promotion: ExhibitionPromotion): string {
  return EXHIBITION_PROMOTIONS.find((item) => item.key === promotion)?.label ?? promotion;
}

export function exhibitionLightingLabel(lighting: ExhibitionLighting): string {
  return EXHIBITION_LIGHTING.find((item) => item.key === lighting)?.label ?? lighting;
}
