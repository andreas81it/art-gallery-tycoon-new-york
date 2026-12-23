import { expect, test } from '@playwright/test';

test('phase 4 city life simulates NPCs, signals, pedestrians, weather and persistent time offline', async ({ page }) => {
  test.setTimeout(300000);
  const errors: string[] = [];
  const externalRequests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('http://127.0.0.1:5173') && !url.startsWith('data:') && !url.startsWith('blob:')) externalRequests.push(url);
  });

  const created = await page.request.post('/api/saves', {
    data: {
      galleryName: 'Galleria City Life E2E',
      ownerName: 'Andrea Verdi',
      monogram: 'CL',
      accent: '#b79a67',
      philosophy: 'Ricerca',
      specialization: 'Arte contemporanea',
      startingCapital: 5000000,
      startingReputation: 50,
      startDate: '2026-01-05',
      seed: 'city-life-e2e-seed',
    },
  });
  expect(created.status()).toBe(201);
  const save = await created.json();
  expect(save.seed).toBe('city-life-e2e-seed');

  const invalidClock = await page.request.patch(`/api/saves/${save.id}/city-time`, { data: { deltaMinutes: 0 } });
  expect(invalidClock.status()).toBe(400);
  const initialDashboard = await (await page.request.get(`/api/saves/${save.id}`)).json();
  const advanced = await page.request.patch(`/api/saves/${save.id}/city-time`, { data: { deltaMinutes: 240 } });
  expect(advanced.status()).toBe(200);
  const advancedDashboard = await advanced.json();
  expect(advancedDashboard.save.cityTimeMinutes).toBe((initialDashboard.save.cityTimeMinutes + 240) % 1440);

  await page.goto('/');
  await page.evaluate((id) => localStorage.setItem('agt-last-save', id), save.id);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  await page.getByRole('tab', { name: /Città 3D/ }).click();
  await page.locator('.city-district-tabs button').filter({ hasText: 'Chelsea' }).click();
  await page.locator('.city-district-detail button').filter({ hasText: 'Esplora il quartiere in 3D' }).click();
  await expect(page.locator('.city-webgl-canvas')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
  const hud = page.locator('.city-life-hud');
  await expect(hud).toBeVisible({ timeout: 30000 });
  await expect(hud).toHaveAttribute('data-vehicle-cap', '24');
  await expect(hud).toHaveAttribute('data-pedestrian-cap', '36');
  await expect.poll(async () => Number(await hud.getAttribute('data-active-vehicles')), { timeout: 30000 }).toBeGreaterThan(0);
  await expect.poll(async () => Number(await hud.getAttribute('data-active-pedestrians')), { timeout: 30000 }).toBeGreaterThan(0);
  expect(Number(await hud.getAttribute('data-active-vehicles'))).toBeLessThanOrEqual(24);
  expect(Number(await hud.getAttribute('data-active-pedestrians'))).toBeLessThanOrEqual(36);
  await expect.poll(async () => Number(await hud.getAttribute('data-nearby-vehicles')), { timeout: 30000 }).toBeGreaterThan(0);
  await expect.poll(async () => Number(await hud.getAttribute('data-nearby-pedestrians')), { timeout: 30000 }).toBeGreaterThan(0);

  const firstTraffic = { x: Number(await hud.getAttribute('data-traffic-x')), z: Number(await hud.getAttribute('data-traffic-z')) };
  const firstPedestrian = { x: Number(await hud.getAttribute('data-pedestrian-x')), z: Number(await hud.getAttribute('data-pedestrian-z')) };
  const firstMinutes = Number(await hud.getAttribute('data-day-offset')) * 1440 + Number(await hud.getAttribute('data-time-minutes'));
  await page.waitForTimeout(2500);
  const secondTraffic = { x: Number(await hud.getAttribute('data-traffic-x')), z: Number(await hud.getAttribute('data-traffic-z')) };
  const secondPedestrian = { x: Number(await hud.getAttribute('data-pedestrian-x')), z: Number(await hud.getAttribute('data-pedestrian-z')) };
  expect(Math.hypot(secondTraffic.x - firstTraffic.x, secondTraffic.z - firstTraffic.z)).toBeGreaterThan(0.01);
  expect(Math.hypot(secondPedestrian.x - firstPedestrian.x, secondPedestrian.z - firstPedestrian.z)).toBeGreaterThan(0.01);
  const secondMinutes = Number(await hud.getAttribute('data-day-offset')) * 1440 + Number(await hud.getAttribute('data-time-minutes'));
  expect(secondMinutes).toBeGreaterThan(firstMinutes);
  expect(['green', 'yellow', 'red', 'unknown']).toContain(await hud.getAttribute('data-signal'));
  expect(['clear', 'cloudy', 'rain', 'heavy-rain', 'fog', 'snow']).toContain(await hud.getAttribute('data-weather'));
  await page.screenshot({ path: 'test-results/city-phase4-life.png', fullPage: false });
  await page.locator('.city-webgl-canvas').evaluate((canvas) => canvas.setAttribute('data-phase4-identity', 'stable'));
  await page.locator('.city-camera-controls button').filter({ hasText: 'Dall’alto' }).click();
  for (let index = 0; index < 5; index += 1) await page.getByRole('button', { name: 'Ingrandisci', exact: true }).click();
  await page.waitForTimeout(700);
  await page.locator('.city-viewport').screenshot({ path: 'test-results/city-phase4-close.png' });
  const hudBounds = await hud.boundingBox();
  const cameraBounds = await page.locator('.city-camera-controls').boundingBox();
  expect(hudBounds).not.toBeNull();
  expect(cameraBounds).not.toBeNull();
  expect(hudBounds!.y + hudBounds!.height).toBeLessThanOrEqual(cameraBounds!.y + 1);
  const beforeDelayedFlush = Number(await hud.getAttribute('data-day-offset')) * 1440 + Number(await hud.getAttribute('data-time-minutes'));
  await page.route('**/api/saves/*/city-time', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.continue();
  });
  await page.waitForTimeout(32000);
  const afterDelayedFlush = Number(await hud.getAttribute('data-day-offset')) * 1440 + Number(await hud.getAttribute('data-time-minutes'));
  expect(afterDelayedFlush).toBeGreaterThanOrEqual(beforeDelayedFlush);
  await expect(page.locator('.city-webgl-canvas')).toHaveAttribute('data-phase4-identity', 'stable');

  const beforeReload = await (await page.request.get(`/api/saves/${save.id}`)).json();
  await page.waitForTimeout(32000);
  const afterWait = await (await page.request.get(`/api/saves/${save.id}`)).json();
  const beforeReloadAbsolute = beforeReload.save.cityDayOffset * 1440 + beforeReload.save.cityTimeMinutes;
  const afterWaitAbsolute = afterWait.save.cityDayOffset * 1440 + afterWait.save.cityTimeMinutes;
  expect(afterWaitAbsolute).toBeGreaterThanOrEqual(beforeReloadAbsolute);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => {
    const restored = await (await page.request.get(`/api/saves/${save.id}`)).json();
    return restored.save.cityDayOffset * 1440 + restored.save.cityTimeMinutes;
  }, { timeout: 10000 }).toBeGreaterThanOrEqual(afterWaitAbsolute);
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});
