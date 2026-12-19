import type { NewGameInput } from '../shared/types';

export function gameInput(seed: string, startingCapital = 10000000): NewGameInput {
  return {
    galleryName: 'Mercer Test Gallery',
    ownerName: 'Ada Test',
    monogram: 'MT',
    accent: '#b79a67',
    philosophy: 'Contemporanea e sperimentale',
    specialization: 'Pittura',
    startingCapital,
    startingReputation: 40,
    startDate: '2025-01-06',
    seed,
  };
}
