import { expect, test } from '@playwright/test';

test('phase 2 personal vehicle is drivable and persistent', async ({ page }) => {
  test.setTimeout(240000);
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
      galleryName: 'Galleria Vehicle E2E',
      ownerName: 'Andrea Verdi',
      monogram: 'GV',
      accent: '#b79a67',
      philosophy: 'Ricerca',
      specialization: 'Arte contemporanea',
      startingCapital: 5000000,
      startingReputation: 50,
      startDate: '2026-01-05',
      seed: 'vehicle-e2e-seed',
    },
  });
  expect(created.status()).toBe(201);
  const save = await created.json();
  await page.goto('/');
  await page.evaluate((id) => localStorage.setItem('agt-last-save', id), save.id);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  await page.getByRole('tab', { name: /Città 3D/ }).click();
  await page.locator('.city-view-tabs').getByRole('tab', { name: 'Garage', exact: true }).click();
  await expect(page.locator('.city-webgl-canvas')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
  await expect(page.locator('.city-garage-panel')).toBeVisible();

  const purchaseResponse = page.waitForResponse((response) => response.url().endsWith('/garage/purchase'));
  await page.getByRole('button', { name: /Acquista e attiva/ }).click();
  expect((await purchaseResponse).status()).toBe(201);
  await expect(page.locator('.city-garage-active')).toContainText('Mercer Executive 500');
  await expect(page.locator('.city-drive-hud')).toBeVisible({ timeout: 30000 });
  const initialX = Number(await page.locator('.city-drive-hud').getAttribute('data-x'));
  const initialZ = Number(await page.locator('.city-drive-hud').getAttribute('data-z'));
  expect(Number.isFinite(initialX)).toBe(true);
  expect(Number.isFinite(initialZ)).toBe(true);

  await page.locator('.city-garage-actions').getByRole('button', { name: 'Guida · E', exact: true }).click();
  await expect(page.locator('.city-viewport.driving')).toBeVisible();
  await expect(page.locator('.city-camera-controls button').filter({ hasText: 'Terza persona' })).toHaveClass(/active/);
  await expect(page.getByRole('button', { name: 'Acceleratore', exact: true })).toBeVisible();

  const accelerator = page.getByRole('button', { name: 'Acceleratore', exact: true });
  await accelerator.hover();
  await page.mouse.down();
  try {
    await expect.poll(async () => Number(await page.locator('.city-drive-hud').getAttribute('data-speed')), { timeout: 15000 }).toBeGreaterThan(2);
  } finally {
    await page.mouse.up();
  }

  const headingBefore = Number(await page.locator('.city-drive-hud').getAttribute('data-heading'));
  await page.keyboard.down('w');
  await page.keyboard.down('a');
  try {
    await expect.poll(async () => Math.abs(Number(await page.locator('.city-drive-hud').getAttribute('data-heading')) - headingBefore), { timeout: 15000 }).toBeGreaterThan(0.001);
  } finally {
    await page.keyboard.up('a');
    await page.keyboard.up('w');
  }

  await page.locator('.city-camera-controls button').filter({ hasText: 'Abitacolo' }).click();
  await expect(page.locator('.city-camera-controls button').filter({ hasText: 'Abitacolo' })).toHaveClass(/active/);
  await page.keyboard.down(' ');
  try {
    await expect.poll(async () => Math.abs(Number(await page.locator('.city-drive-hud').getAttribute('data-speed'))), { timeout: 15000 }).toBeLessThan(1);
  } finally {
    await page.keyboard.up(' ');
  }
  await page.keyboard.down('s');
  try {
    await expect.poll(async () => Number(await page.locator('.city-drive-hud').getAttribute('data-speed')), { timeout: 15000 }).toBeLessThan(0);
  } finally {
    await page.keyboard.up('s');
  }
  await expect(page.locator('.city-drive-hud')).toHaveAttribute('data-gear', 'R');

  await page.keyboard.press('r');
  await page.waitForTimeout(300);
  const parkResponse = page.waitForResponse((response) => response.url().includes('/garage/') && response.url().endsWith('/position') && response.request().method() === 'PATCH');
  await page.keyboard.press('p');
  expect((await parkResponse).status()).toBe(200);
  await expect(page.locator('.city-drive-hud')).toHaveAttribute('data-gear', 'P');
  const savedX = Number(await page.locator('.city-drive-hud').getAttribute('data-x'));
  const savedZ = Number(await page.locator('.city-drive-hud').getAttribute('data-z'));
  const exitResponse = page.waitForResponse((response) => response.url().includes('/garage/') && response.url().endsWith('/position') && response.request().method() === 'PATCH');
  await page.keyboard.press('e');
  expect((await exitResponse).status()).toBe(200);
  await expect(page.locator('.city-viewport.driving')).toHaveCount(0);
  await page.waitForTimeout(1100);
  await page.screenshot({ path: 'test-results/city-vehicle-garage.png', fullPage: false });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  await page.getByRole('tab', { name: /Città 3D/ }).click();
  await page.locator('.city-view-tabs').getByRole('tab', { name: 'Garage', exact: true }).click();
  await expect(page.locator('.city-drive-hud')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
  const restoredX = Number(await page.locator('.city-drive-hud').getAttribute('data-x'));
  const restoredZ = Number(await page.locator('.city-drive-hud').getAttribute('data-z'));
  expect(Math.abs(restoredX - savedX)).toBeLessThan(0.2);
  expect(Math.abs(restoredZ - savedZ)).toBeLessThan(0.2);
  const garageResponse = await page.request.get(`/api/saves/${save.id}/garage`);
  const garage = await garageResponse.json();
  expect(garage.vehicles).toHaveLength(1);
  expect(garage.vehicles[0].positionInitialized).toBe(true);
  expect(garage.vehicles[0].parked).toBe(true);
  expect(garage.vehicles[0].x).toBeCloseTo(savedX, 1);
  expect(garage.vehicles[0].z).toBeCloseTo(savedZ, 1);

  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});
