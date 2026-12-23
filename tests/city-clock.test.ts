import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CityLifeManager } from '../client/lib/city/city-life-manager';
import { cityTimelineMinutes, cityWeekday, normalizeCityMinutes } from '../shared/city-life';

function skyTexture(): THREE.CanvasTexture {
  const gradient = { addColorStop: () => undefined };
  const context = {
    fillStyle: '',
    createLinearGradient: () => gradient,
    fillRect: () => undefined,
  };
  const canvas = { width: 32, height: 512, getContext: () => context } as unknown as HTMLCanvasElement;
  return new THREE.CanvasTexture(canvas);
}

function manager(initialMinutes: number, onClockPersist?: (delta: number) => Promise<boolean>) {
  const scene = new THREE.Scene();
  return new CityLifeManager({
    quality: 'low',
    context: { seed: 'clock-test', week: 0, gameDate: '2026-01-02', districtId: 'chelsea' },
    initialMinutes,
    scene,
    sun: new THREE.DirectionalLight(),
    hemisphere: new THREE.HemisphereLight(),
    fill: new THREE.DirectionalLight(),
    skyTexture: skyTexture(),
    onTelemetry: () => undefined,
    onClockPersist,
  });
}

describe('city clock continuity', () => {
  it('keeps an absolute day timeline while displaying normalized minutes', () => {
    const absolute = cityTimelineMinutes(1, 0);
    expect(absolute).toBe(1440);
    expect(normalizeCityMinutes(absolute)).toBe(0);
    expect(cityWeekday('2026-01-02', 0)).toBe(5);
    expect(cityWeekday('2026-01-02', absolute)).toBe(6);
  });

  it('does not reset local exploration when delayed flush responses arrive out of order', async () => {
    const resolvers: Array<(value: boolean) => void> = [];
    const deltas: number[] = [];
    const clock = manager(540, (delta) => {
      deltas.push(delta);
      return new Promise<boolean>((resolve) => resolvers.push(resolve));
    });
    for (const elapsedSeconds of [0, 31, 31.25]) {
      clock.update({ delta: 0.25, elapsedSeconds, focus: { x: 0, z: 0 } });
    }
    expect(deltas).toEqual([1]);
    const afterFlush = clock.currentMinutes;
    clock.addExternalCityMinutes(5);
    for (let index = 0; index < 3; index += 1) {
      clock.update({ delta: 0.25, elapsedSeconds: 62 + index * 0.25, focus: { x: 0, z: 0 } });
    }
    expect(deltas).toEqual([1, 1]);
    const beforeResponses = clock.currentMinutes;
    resolvers[1]?.(true);
    resolvers[0]?.(true);
    await Promise.resolve();
    expect(clock.currentMinutes).toBe(beforeResponses);
    expect(beforeResponses).toBe(afterFlush + 6.5);
    clock.dispose();
  });

  it('splits accumulated time into API-sized flushes without losing the remainder', () => {
    const deltas: number[] = [];
    const clock = manager(540, (delta) => {
      deltas.push(delta);
      return Promise.resolve(true);
    });
    for (let index = 0; index < 500; index += 1) clock.update({ delta: 0.25, elapsedSeconds: 0, focus: { x: 0, z: 0 } });
    clock.flushClock(31);
    clock.flushClock(62);
    expect(deltas).toEqual([240, 10]);
    clock.dispose();
  });

  it('requeues a failed persistence delta and rolls midnight into the next day', async () => {
    let attempts = 0;
    const clock = manager(1439.75, () => {
      attempts += 1;
      return Promise.resolve(false);
    });
    clock.update({ delta: 0.25, elapsedSeconds: 0, focus: { x: 0, z: 0 } });
    clock.update({ delta: 0.25, elapsedSeconds: 31, focus: { x: 0, z: 0 } });
    expect(clock.currentMinutes).toBeGreaterThan(1440);
    expect(normalizeCityMinutes(clock.currentMinutes)).toBeLessThan(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(attempts).toBe(1);
    clock.flushClock(62);
    expect(attempts).toBe(2);
    clock.dispose();
  });
});
