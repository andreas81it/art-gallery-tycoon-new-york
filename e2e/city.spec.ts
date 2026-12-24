import { expect, test } from '@playwright/test';

test('city is explorable offline in Chelsea, Greenwich Village, SoHo and Tribeca', async ({ page }) => {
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
      galleryName: 'Galleria City E2E',
      ownerName: 'Andrea Verdi',
      monogram: 'GC',
      accent: '#b79a67',
      philosophy: 'Ricerca',
      specialization: 'Arte contemporanea',
      startingCapital: 5000000,
      startingReputation: 50,
      startDate: '2026-01-05',
      seed: 'city-e2e-seed',
    },
  });
  expect(created.status()).toBe(201);
  const save = await created.json();
  await page.goto('/');
  await page.evaluate((id) => localStorage.setItem('agt-last-save', id), save.id);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  const overviewResponse = page.waitForResponse((response) => response.url().endsWith('/data/city/overview.geojson'));
  await page.getByRole('tab', { name: /Città 3D/ }).click();
  expect((await overviewResponse).status()).toBe(200);
  await expect(page.locator('.city-strategic-map-canvas')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.city-district-marker')).toHaveCount(4);
  await expect(page.locator('.city-map-attribution')).toContainText('OpenStreetMap');
  await page.screenshot({ path: 'test-results/city-overview.png', fullPage: false });

  for (const [district, id] of [['Chelsea', 'chelsea'], ['Greenwich Village', 'greenwich'], ['SoHo', 'soho'], ['Tribeca', 'tribeca']] as const) {
    const districtAsset = await page.request.get(`/data/city/${id}.json`);
    expect(districtAsset.status()).toBe(200);
    await page.locator('.city-district-tabs button').filter({ hasText: district }).click();
    await expect(page.locator('.city-district-detail h2')).toHaveText(district, { timeout: 30000 });
    await page.locator('.city-district-detail button').filter({ hasText: 'Esplora il quartiere in 3D' }).click();
    await expect(page.locator('.city-webgl-canvas')).toBeVisible({ timeout: 120000 });
    await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
    await expect(page.locator('.city-world-error')).toHaveCount(0);
    await expect(page.locator('.city-destination-card').first()).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.city-render-stats')).toContainText('Draw call');
    await page.locator('.city-destination-card').first().click();
    await expect(page.locator('.city-inspector h3')).toBeVisible();
    await expect(page.locator('.city-access-card')).toContainText('nodo OSM');
    await page.locator('.city-camera-controls button').filter({ hasText: 'Dall’alto' }).click();
    await expect(page.locator('.city-camera-controls button').filter({ hasText: 'Dall’alto' })).toHaveClass(/active/);
    await page.locator('.city-camera-controls button').filter({ hasText: 'Libera' }).click();
    await expect(page.locator('.city-camera-controls button').filter({ hasText: 'Libera' })).toHaveClass(/active/);
    await page.getByRole('button', { name: 'Ingrandisci', exact: true }).click();
    await page.getByRole('button', { name: 'Riduci', exact: true }).click();
    await page.screenshot({ path: `test-results/city-${id}.png`, fullPage: false });
    await page.locator('.city-view-tabs').getByRole('tab', { name: 'Mappa generale' }).click();
    await expect(page.locator('.city-strategic-map-canvas')).toBeVisible({ timeout: 30000 });
  }

  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});
