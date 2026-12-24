import type { Artwork } from '../../shared/types';

export function restorationQuote(artwork: Artwork, discount: number): { cost: number; weeks: number } {
  const damage = Math.max(1, 100 - artwork.condition);
  const base = 400 + artwork.currentValue * (damage / 100) * 0.22;
  return {
    cost: Math.round(base * (1 - discount) * 100) / 100,
    weeks: Math.min(5, 1 + Math.ceil(damage / 25)),
  };
}
