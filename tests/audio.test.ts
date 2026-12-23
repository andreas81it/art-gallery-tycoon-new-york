import { describe, expect, it } from 'vitest';
import { GameAudioEngine, MUSIC_CONFIGS } from '../client/lib/audio';
import { MUSIC_GENRES, MUSIC_GENRE_LABELS } from '../shared/types';

describe('procedural game audio', () => {
  it('provides a distinct valid composition for every gallery genre', () => {
    const signatures = new Set<string>();
    for (const genre of MUSIC_GENRES) {
      const config = MUSIC_CONFIGS[genre];
      expect(MUSIC_GENRE_LABELS[genre]).toBeTruthy();
      expect(config.bpm).toBeGreaterThan(40);
      expect(config.root).toBeGreaterThan(0);
      expect(config.scale.length).toBeGreaterThan(3);
      expect(config.pattern.length).toBeGreaterThan(3);
      signatures.add(`${config.bpm}:${config.root}:${config.wave}:${config.percussion}`);
    }
    expect(signatures.size).toBe(MUSIC_GENRES.length);
  });

  it('does not initialize audio before a user unlock', () => {
    const engine = new GameAudioEngine();
    engine.configureSoundtrack(true, 0.4);
    engine.configureGallery(true, 'techno');
    expect(engine.contextState).toBe('not-initialized');
    engine.configureSoundtrack(false, 0.4);
    engine.configureGallery(false, 'techno');
  });
});
