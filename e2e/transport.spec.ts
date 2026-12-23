import { expect, test, type Page } from '@playwright/test';

async function createSave(page: Page, seed: string) {
  const response = await page.request.post('/api/saves', {
    data: {
      galleryName: 'Galleria Transport E2E',
      ownerName: 'Andrea Verdi',
      monogram: 'GT',
      accent: '#b79a67',
      philosophy: 'Ricerca',
      specialization: 'Arte contemporanea',
      startingCapital: 5000000,
      startingReputation: 50,
      startDate: '2026-01-05',
      seed,
    },
  });
  expect(response.status()).toBe(201);
  return await response.json() as { id: string };
}

async function openSave(page: Page, saveId: string) {
  await page.goto('/');
  await page.evaluate((id) => localStorage.setItem('agt-last-save', id), saveId);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
}

async function openCity(page: Page, district = 'SoHo') {
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  await page.getByRole('tab', { name: /Città 3D/ }).click();
  await page.locator('.city-district-tabs button').filter({ hasText: district }).click();
  await expect(page.locator('.city-district-detail h2')).toHaveText(district, { timeout: 30000 });
  await page.locator('.city-district-detail button').filter({ hasText: 'Esplora il quartiere in 3D' }).click();
  await expect(page.locator('.city-webgl-canvas')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
  await expect(page.locator('.city-world-error')).toHaveCount(0);
}

async function selectDestination(page: Page) {
  await page.locator('.city-destination-card').first().click();
  await expect(page.locator('.city-route-summary')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('.city-next-turn')).toBeVisible();
}

function monitor(page: Page) {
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
  return { errors, externalRequests };
}

test('phase 3 navigation, taxi, chauffeur and automatic transfer are operational in 3D', async ({ page }) => {
  test.setTimeout(300000);
  const { errors, externalRequests } = monitor(page);
  const save = await createSave(page, 'transport-e2e-modes');
  await openSave(page, save.id);
  await openCity(page);
  await selectDestination(page);
  await page.screenshot({ path: 'test-results/city-phase3-navigation.png', fullPage: false });
  const panel = page.locator('.city-transport-panel');

  const taxiResponse = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Chiama un taxi', exact: true }).click();
  expect((await taxiResponse).status()).toBe(201);
  await expect(page.locator('.city-transport-hud')).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => page.locator('.city-transport-hud').getAttribute('data-status'), { timeout: 20000 }).toBe('in_progress');
  await page.locator('.city-camera-controls button').filter({ hasText: 'Abitacolo' }).click();
  await expect(page.locator('.city-camera-controls button').filter({ hasText: 'Abitacolo' })).toHaveClass(/active/);
  await page.screenshot({ path: 'test-results/city-phase3-taxi.png', fullPage: false });
  await page.locator('.city-transport-hud').getByRole('button', { name: 'Agenda', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Agenda del direttore' })).toBeVisible();
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  await page.getByRole('tab', { name: /Città 3D/ }).click();
  await expect(page.locator('.city-map-active-trip')).toBeVisible({ timeout: 60000 });
  await page.locator('.city-map-active-trip').getByRole('button', { name: 'Riprendi', exact: true }).click();
  await expect(page.locator('.city-transport-hud')).toBeVisible({ timeout: 30000 });
  const taxiComplete = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'complete');
  await panel.getByRole('button', { name: 'Salta il trasferimento', exact: true }).click();
  expect((await taxiComplete).status()).toBe(200);
  await expect(panel).toHaveAttribute('data-trip-status', 'completed');
  expect(await (await page.request.get(`/api/saves/${save.id}/transport/active`)).json()).toBeNull();

  await page.getByRole('button', { name: 'Pianifica un altro percorso', exact: true }).click();
  await expect(page.locator('.city-route-summary')).toBeVisible({ timeout: 60000 });
  await page.locator('.city-transport-modes').getByRole('button', { name: 'Autista privato', exact: true }).click();
  const chauffeurResponse = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Prenota l’autista', exact: true }).click();
  expect((await chauffeurResponse).status()).toBe(201);
  const cancelResponse = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'cancel');
  await panel.getByRole('button', { name: 'Annulla viaggio', exact: true }).click();
  expect((await cancelResponse).status()).toBe(200);
  await expect(panel).toHaveAttribute('data-trip-status', 'cancelled');

  const purchase = await page.request.post(`/api/saves/${save.id}/garage/purchase`, { data: { catalogKey: 'electric', color: '#e7e0d2' } });
  expect(purchase.status()).toBe(201);
  const garage = await purchase.json();
  const vehicleId = garage.garage.activeVehicleId;
  const position = await page.request.patch(`/api/saves/${save.id}/garage/${vehicleId}/position`, { data: { districtId: 'soho', x: 0, z: 0, heading: 0, parked: true } });
  expect(position.status()).toBe(200);
  await openSave(page, save.id);
  await openCity(page);
  await selectDestination(page);
  await expect(page.locator('.city-vehicle-entry')).toBeVisible({ timeout: 30000 });
  await page.locator('.city-transport-modes').getByRole('button', { name: 'Trasferimento automatico', exact: true }).click();
  const automaticResponse = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Avvia trasferimento automatico', exact: true }).click();
  expect((await automaticResponse).status()).toBe(201);
  await expect(page.locator('.city-transport-hud')).toBeVisible({ timeout: 30000 });
  const automaticComplete = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'complete');
  await panel.getByRole('button', { name: 'Salta il trasferimento', exact: true }).click();
  const completedResponse = await automaticComplete;
  expect(completedResponse.status()).toBe(200);
  const completed = await completedResponse.json();
  await expect(panel).toHaveAttribute('data-trip-status', 'completed');
  const finalGarage = await (await page.request.get(`/api/saves/${save.id}/garage`)).json();
  expect(finalGarage.vehicles[0].x).toBeCloseTo(completed.trip.position.x, 1);
  expect(finalGarage.vehicles[0].z).toBeCloseTo(completed.trip.position.z, 1);
  expect(finalGarage.vehicles[0].parked).toBe(true);

  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('appointment destination flows into city navigation and arrival persists', async ({ page }) => {
  test.setTimeout(300000);
  const { errors, externalRequests } = monitor(page);
  const save = await createSave(page, 'transport-e2e-agenda');
  await openSave(page, save.id);
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Agenda', exact: true }).click();
  await page.getByRole('button', { name: 'Nuovo appuntamento', exact: true }).click();
  await page.getByLabel('Titolo', { exact: true }).fill('Visita alla galleria di SoHo');
  await page.getByLabel('Quartiere della destinazione', { exact: true }).selectOption('soho');
  const destinationSelect = page.getByLabel('Destinazione dell’appuntamento', { exact: true });
  await expect.poll(async () => destinationSelect.locator('option').count(), { timeout: 30000 }).toBeGreaterThan(1);
  const destinationId = await destinationSelect.locator('option').nth(1).getAttribute('value');
  expect(destinationId).toBeTruthy();
  await destinationSelect.selectOption(destinationId!);
  await page.getByRole('button', { name: /Salva in agenda/ }).click();
  const card = page.locator('.agenda-card').filter({ hasText: 'Visita alla galleria di SoHo' });
  await expect(card).toBeVisible({ timeout: 30000 });
  await card.click();
  await page.getByRole('button', { name: 'Pianifica il viaggio in città', exact: true }).click();
  await page.getByRole('tab', { name: /Città 3D/ }).click();
  await expect(page.locator('.city-webgl-canvas')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
  await expect(page.locator('.city-route-summary')).toBeVisible({ timeout: 60000 });

  const taxiResponse = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Chiama un taxi', exact: true }).click();
  expect((await taxiResponse).status()).toBe(201);
  const panel = page.locator('.city-transport-panel');
  await expect(page.locator('.city-transport-hud')).toBeVisible({ timeout: 30000 });
  const completeResponse = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'complete');
  await panel.getByRole('button', { name: 'Salta il trasferimento', exact: true }).click();
  expect((await completeResponse).status()).toBe(200);
  await expect(panel).toHaveAttribute('data-trip-status', 'completed');
  await panel.getByRole('button', { name: 'Apri l’appuntamento in agenda', exact: true }).click();
  const appointmentCard = page.locator('.agenda-card').filter({ hasText: 'Visita alla galleria di SoHo' });
  await expect(appointmentCard).toBeVisible({ timeout: 30000 });
  await appointmentCard.click();
  await expect(page.locator('.appointment-travel')).toContainText('Destinazione raggiunta');
  await expect(page.locator('.appointment-arrived-note')).toBeVisible();
  const appointments = await (await page.request.get(`/api/saves/${save.id}/appointments?week=0`)).json();
  expect(appointments[0].travelStatus).toBe('arrived');
  expect(appointments[0].destination.id).toBe(destinationId);

  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});
