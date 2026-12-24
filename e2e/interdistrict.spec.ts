import { expect, test, type Page } from '@playwright/test';
import type { CityTransportTrip } from '../shared/transport';
import type { CityGarage } from '../shared/vehicle';

async function createSave(page: Page, seed: string) {
  const response = await page.request.post('/api/saves', {
    data: {
      galleryName: 'Galleria Interdistrict E2E',
      ownerName: 'Andrea Verdi',
      monogram: 'GI',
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

async function openCityTab(page: Page) {
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  await page.getByRole('tab', { name: /Città 3D/ }).click();
}

async function openCity(page: Page, district = 'SoHo') {
  await openCityTab(page);
  await page.locator('.city-district-tabs button').filter({ hasText: district }).click();
  await expect(page.locator('.city-district-detail h2')).toHaveText(district, { timeout: 30000 });
  await page.locator('.city-district-detail button').filter({ hasText: 'Esplora il quartiere in 3D' }).click();
  await expect(page.locator('.city-webgl-canvas')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
  await expect(page.locator('.city-world-error')).toHaveCount(0);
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

test('SoHo–Tribeca taxi and return chauffeur use the real graph, survive reload and arrive', async ({ page }) => {
  test.setTimeout(300000);
  const { errors, externalRequests } = monitor(page);
  const save = await createSave(page, 'interdistrict-taxi-e2e');
  await openSave(page, save.id);
  await openCity(page);
  const destination = page.locator('.city-destination-card[data-district-id="tribeca"]').first();
  await expect(destination).toBeVisible({ timeout: 60000 });
  await destination.click();
  await expect(page.locator('.city-interdistrict-note')).toBeVisible();
  await expect(page.locator('.city-route-summary')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('.city-transport-modes').getByRole('button', { name: 'Trasferimento automatico', exact: true })).toBeDisabled();

  const createResponse = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Chiama un taxi', exact: true }).click();
  expect((await createResponse).status()).toBe(201);
  const hud = page.locator('.city-transport-hud');
  await expect(hud).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => hud.getAttribute('data-status'), { timeout: 30000 }).toBe('in_progress');
  await expect.poll(async () => hud.getAttribute('data-district-id'), { timeout: 120000, intervals: [500] }).toBe('tribeca');
  await expect(page.locator('.city-live-badge')).toContainText('Tribeca');

  const active = await (await page.request.get(`/api/saves/${save.id}/transport/active`)).json() as CityTransportTrip;
  expect(active.districtIds).toEqual(['soho', 'tribeca']);
  expect(active.position?.districtId).toBe('tribeca');
  expect(active.progress).toBeGreaterThan(0);
  expect(active.progress).toBeLessThan(1);
  expect(active.route.every((point) => Number.isInteger(point.nodeId) && Boolean(point.districtId))).toBe(true);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await openCityTab(page);
  const activeCard = page.locator('.city-map-active-trip');
  await expect(activeCard).toBeVisible({ timeout: 60000 });
  await expect(activeCard).toContainText(active.destination.name);
  await activeCard.getByRole('button', { name: 'Riprendi', exact: true }).click();
  await expect(hud).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => hud.getAttribute('data-district-id'), { timeout: 30000 }).toBe('tribeca');

  const panel = page.locator('.city-transport-panel');
  const completeResponse = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'complete');
  await panel.getByRole('button', { name: 'Salta il trasferimento', exact: true }).click();
  expect((await completeResponse).status()).toBe(200);
  await expect(panel).toHaveAttribute('data-trip-status', 'completed');
  expect(await (await page.request.get(`/api/saves/${save.id}/transport/active`)).json()).toBeNull();
  const arrival = await (await page.request.get(`/api/saves/${save.id}/transport/last-arrival`)).json() as CityTransportTrip;
  expect(arrival.position?.districtId).toBe('tribeca');
  expect(arrival.destination.districtId).toBe('tribeca');

  await panel.getByRole('button', { name: 'Pianifica un altro percorso', exact: true }).click();
  const returnDestination = page.locator('.city-destination-card[data-district-id="soho"]').first();
  await expect(returnDestination).toBeVisible({ timeout: 30000 });
  await returnDestination.click();
  await expect(page.locator('.city-route-summary')).toBeVisible({ timeout: 60000 });
  await page.locator('.city-transport-modes').getByRole('button', { name: 'Autista privato', exact: true }).click();
  const chauffeurCreate = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Prenota l’autista', exact: true }).click();
  expect((await chauffeurCreate).status()).toBe(201);
  await expect(hud).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => hud.getAttribute('data-status'), { timeout: 30000 }).toBe('in_progress');
  await expect.poll(async () => hud.getAttribute('data-district-id'), { timeout: 120000, intervals: [500] }).toBe('soho');
  const chauffeurComplete = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'complete');
  await panel.getByRole('button', { name: 'Salta il trasferimento', exact: true }).click();
  expect((await chauffeurComplete).status()).toBe(200);
  await expect(panel).toHaveAttribute('data-trip-status', 'completed');
  const chauffeurArrival = await (await page.request.get(`/api/saves/${save.id}/transport/last-arrival`)).json() as CityTransportTrip;
  expect(chauffeurArrival.mode).toBe('chauffeur');
  expect(chauffeurArrival.destination.districtId).toBe('soho');
  expect(chauffeurArrival.position?.districtId).toBe('soho');

  const automatic = await page.request.post(`/api/saves/${save.id}/transport/trips`, {
    data: { mode: 'automatic', origin: arrival.origin, destination: arrival.destination, route: arrival.route, appointmentId: null },
  });
  expect(automatic.status()).toBe(409);
  const unsupported = await page.request.post(`/api/saves/${save.id}/transport/trips`, {
    data: {
      mode: 'taxi',
      origin: { ...arrival.origin, districtId: 'brooklyn' },
      destination: arrival.destination,
      route: arrival.route.map((point, index) => index === 0 ? { ...point, districtId: 'brooklyn' } : point),
      appointmentId: null,
    },
  });
  expect(unsupported.status()).toBe(400);
  expect(await unsupported.text()).toContain('quartiere non valido');
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('personal driving crosses the shared OSM boundary without losing the garage position', async ({ page }) => {
  test.setTimeout(240000);
  const { errors, externalRequests } = monitor(page);
  const save = await createSave(page, 'interdistrict-personal-e2e');
  const purchase = await page.request.post(`/api/saves/${save.id}/garage/purchase`, { data: { catalogKey: 'electric', color: '#e7e0d2' } });
  expect(purchase.status()).toBe(201);
  const purchased = await purchase.json() as { garage: CityGarage };
  const vehicleId = purchased.garage.activeVehicleId!;
  const position = await page.request.patch(`/api/saves/${save.id}/garage/${vehicleId}/position`, {
    data: { districtId: 'soho', x: -343.2, z: 529.5, heading: -0.13, parked: true },
  });
  expect(position.status()).toBe(200);
  await openSave(page, save.id);
  await openCity(page);
  await page.locator('.city-vehicle-entry').click();
  await page.keyboard.down('w');
  await expect(page.locator('.city-drive-hud[data-district-id="tribeca"]')).toBeVisible({ timeout: 60000 });
  await page.keyboard.up('w');
  await expect(page.locator('.city-live-badge')).toContainText('Tribeca');
  await expect.poll(async () => {
    const garage = await (await page.request.get(`/api/saves/${save.id}/garage`)).json() as CityGarage;
    return garage.vehicles[0].districtId;
  }, { timeout: 30000 }).toBe('tribeca');
  const garage = await (await page.request.get(`/api/saves/${save.id}/garage`)).json() as CityGarage;
  expect(Number.isFinite(garage.vehicles[0].x)).toBe(true);
  expect(Number.isFinite(garage.vehicles[0].z)).toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  const reloaded = await (await page.request.get(`/api/saves/${save.id}/garage`)).json() as CityGarage;
  expect(reloaded.vehicles[0].districtId).toBe('tribeca');
  expect(reloaded.vehicles[0].x).toBeCloseTo(garage.vehicles[0].x, 1);
  expect(reloaded.vehicles[0].z).toBeCloseTo(garage.vehicles[0].z, 1);
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('Chelsea–Greenwich–SoHo taxi and return chauffeur use the real corridor and survive reload', async ({ page }) => {
  test.setTimeout(420000);
  const { errors, externalRequests } = monitor(page);
  const save = await createSave(page, 'greenwich-corridor-e2e');
  await openSave(page, save.id);
  await openCity(page, 'Chelsea');
  const destination = page.locator('.city-destination-card[data-district-id="soho"]').first();
  await expect(destination).toBeVisible({ timeout: 60000 });
  await destination.click();
  await expect(page.locator('.city-interdistrict-note[data-interdistrict="chelsea-soho"]')).toBeVisible();
  await expect(page.locator('.city-route-summary')).toBeVisible({ timeout: 60000 });
  const createResponse = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Chiama un taxi', exact: true }).click();
  expect((await createResponse).status()).toBe(201);
  const hud = page.locator('.city-transport-hud');
  await expect(hud).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => hud.getAttribute('data-status'), { timeout: 30000 }).toBe('in_progress');
  await expect.poll(async () => hud.getAttribute('data-district-id'), { timeout: 120000, intervals: [500] }).toBe('greenwich');
  const active = await (await page.request.get(`/api/saves/${save.id}/transport/active`)).json() as CityTransportTrip;
  expect(active.districtIds).toEqual(['chelsea', 'greenwich', 'soho']);
  expect(active.route.every((point) => Number.isInteger(point.nodeId) && Boolean(point.districtId))).toBe(true);
  expect(active.progress).toBeGreaterThan(0);
  expect(active.progress).toBeLessThan(1);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await openCityTab(page);
  const activeCard = page.locator('.city-map-active-trip');
  await expect(activeCard).toBeVisible({ timeout: 60000 });
  await activeCard.getByRole('button', { name: 'Riprendi', exact: true }).click();
  await expect(hud).toBeVisible({ timeout: 60000 });
  await expect.poll(async () => hud.getAttribute('data-district-id'), { timeout: 30000 }).toBe('greenwich');
  const panel = page.locator('.city-transport-panel');
  const completeResponse = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'complete');
  await panel.getByRole('button', { name: 'Salta il trasferimento', exact: true }).click();
  expect((await completeResponse).status()).toBe(200);
  await expect(panel).toHaveAttribute('data-trip-status', 'completed');
  const arrival = await (await page.request.get(`/api/saves/${save.id}/transport/last-arrival`)).json() as CityTransportTrip;
  expect(arrival.position?.districtId).toBe('soho');
  expect(arrival.destination.districtId).toBe('soho');

  await panel.getByRole('button', { name: 'Pianifica un altro percorso', exact: true }).click();
  const returnDestination = page.locator('.city-destination-card[data-district-id="chelsea"]').first();
  await expect(returnDestination).toBeVisible({ timeout: 30000 });
  await returnDestination.click();
  await expect(page.locator('.city-route-summary')).toBeVisible({ timeout: 60000 });
  await page.locator('.city-transport-modes').getByRole('button', { name: 'Autista privato', exact: true }).click();
  const chauffeurCreate = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Prenota l’autista', exact: true }).click();
  expect((await chauffeurCreate).status()).toBe(201);
  await expect(hud).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => hud.getAttribute('data-status'), { timeout: 30000 }).toBe('in_progress');
  await expect.poll(async () => hud.getAttribute('data-district-id'), { timeout: 120000, intervals: [500] }).toBe('greenwich');
  const chauffeurComplete = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'complete');
  await panel.getByRole('button', { name: 'Salta il trasferimento', exact: true }).click();
  expect((await chauffeurComplete).status()).toBe(200);
  const chauffeurArrival = await (await page.request.get(`/api/saves/${save.id}/transport/last-arrival`)).json() as CityTransportTrip;
  expect(chauffeurArrival.mode).toBe('chauffeur');
  expect(chauffeurArrival.position?.districtId).toBe('chelsea');
  expect(chauffeurArrival.districtIds).toEqual(['soho', 'greenwich', 'chelsea']);

  const automatic = await page.request.post(`/api/saves/${save.id}/transport/trips`, {
    data: { mode: 'automatic', origin: arrival.origin, destination: arrival.destination, route: arrival.route, appointmentId: null },
  });
  expect(automatic.status()).toBe(409);
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});
