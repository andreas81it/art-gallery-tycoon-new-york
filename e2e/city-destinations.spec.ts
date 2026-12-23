import { expect, test, type Page } from '@playwright/test';
import { defaultEventConfiguration } from '../shared/event-catalog';
import type { Appointment, ArtistDetail, Auction, DashboardData, GalleryEvent, Property, Relationship, SaveSummary } from '../shared/types';

const DISTRICTS = ['SoHo', 'Chelsea', 'Tribeca'];

async function createSave(page: Page, seed: string): Promise<SaveSummary> {
  const response = await page.request.post('/api/saves', {
    data: {
      galleryName: 'Galleria Fase 5 E2E', ownerName: 'Andrea Verdi', monogram: 'G5', accent: '#b79a67',
      philosophy: 'Ricerca', specialization: 'Arte contemporanea', startingCapital: 5000000,
      startingReputation: 50, startDate: '2026-01-05', seed,
    },
  });
  expect(response.status()).toBe(201);
  return await response.json() as SaveSummary;
}

async function openSave(page: Page, saveId: string) {
  await page.goto('/');
  await page.evaluate((id) => localStorage.setItem('agt-last-save', id), saveId);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
}

async function openCity(page: Page) {
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  await page.getByRole('tab', { name: /Città 3D/ }).click();
  await page.locator('.city-district-tabs button').filter({ hasText: 'SoHo' }).click();
  await expect(page.locator('.city-district-detail h2')).toHaveText('SoHo', { timeout: 30000 });
  await page.locator('.city-district-detail button').filter({ hasText: 'Esplora il quartiere in 3D' }).click();
  await expect(page.locator('.city-webgl-canvas')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
  await expect(page.locator('.city-world-error')).toHaveCount(0);
}

async function findDestination(page: Page, type: string) {
  for (const district of DISTRICTS) {
    const tab = page.locator('.city-district-tabs button').filter({ hasText: district });
    if (!(await tab.getAttribute('class'))?.includes('active')) await tab.click();
    await expect(page.locator('.city-live-badge')).toContainText(district, { timeout: 60000 });
    await expect(page.locator('.city-world-loading')).toBeHidden({ timeout: 120000 });
    await expect(page.locator('.city-destination-card[data-experience-type="restoration"]').first()).toBeVisible({ timeout: 30000 });
    const card = page.locator(`.city-destination-card[data-experience-type="${type}"]`).first();
    if (await card.count()) return card;
  }
  throw new Error(`Destinazione ${type} non trovata nei quartieri locali`);
}

async function selectCard(page: Page, card: ReturnType<Page['locator']>) {
  const name = await card.locator('strong').innerText();
  await card.click();
  await expect(page.locator('.city-inspector .city-panel-header h3')).toHaveText(name, { timeout: 30000 });
}

async function completeTaxi(page: Page) {
  const panel = page.locator('.city-transport-panel');
  await expect(page.locator('.city-route-summary')).toBeVisible({ timeout: 60000 });
  const created = page.waitForResponse((response) => response.url().endsWith('/transport/trips') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Chiama un taxi', exact: true }).click();
  expect((await created).status()).toBe(201);
  await expect(page.locator('.city-transport-hud')).toBeVisible({ timeout: 30000 });
  const completed = page.waitForResponse((response) => response.url().includes('/transport/trips/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.action === 'complete');
  await panel.getByRole('button', { name: 'Salta il trasferimento', exact: true }).click();
  expect((await completed).status()).toBe(200);
  await expect(panel).toHaveAttribute('data-trip-status', 'completed', { timeout: 30000 });
  return panel;
}

async function closeDialog(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Chiudi', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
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

test('fase 5: persistent gallery, real event, arrived studio visit, purchase and agenda', async ({ page }) => {
  test.setTimeout(420000);
  const { errors, externalRequests } = monitor(page);
  const save = await createSave(page, 'city-phase5-studio-e2e');
  const properties = await (await page.request.get(`/api/saves/${save.id}/properties`)).json() as Property[];
  const property = properties.find((item) => item.neighborhood === 'SoHo' && item.status === 'available')!;
  expect(property).toBeTruthy();
  const acquiredResponse = await page.request.post(`/api/saves/${save.id}/properties/${property.id}/acquire`, { data: { mode: 'rent' } });
  expect(acquiredResponse.status()).toBe(200);
  const acquired = await acquiredResponse.json() as DashboardData;
  const playerProperty = acquired.properties.find((item) => item.propertyId === property.id)!;
  const configuration = { ...defaultEventConfiguration(save.week), title: 'Vernissage Fase 5 E2E' };
  const eventResponse = await page.request.post(`/api/saves/${save.id}/events`, { data: { playerPropertyId: playerProperty.id, configuration } });
  expect(eventResponse.status()).toBe(201);
  const event = (await eventResponse.json() as { event: GalleryEvent }).event;
  await openSave(page, save.id);
  await openCity(page);

  const ownedCard = page.locator(`.city-destination-card[data-destination-id="property:${property.id}"]`);
  await expect(ownedCard).toBeVisible({ timeout: 30000 });
  await selectCard(page, ownedCard);
  await page.locator('.city-inspector [data-destination-experience="owned_gallery"]').click();
  await expect(page.getByRole('dialog')).toContainText('DIGITAL TWIN PERSISTENTE');
  await expect(page.locator('.city-owned-gallery-experience .gallery-canvas canvas')).toBeVisible({ timeout: 60000 });
  const plan = await (await page.request.get(`/api/saves/${save.id}/properties/${playerProperty.id}/plan`)).json();
  expect(plan.playerProperty.id).toBe(playerProperty.id);
  await page.waitForTimeout(250);
  const pausedMinutes = await page.locator('.city-life-hud').getAttribute('data-time-minutes');
  await page.waitForTimeout(1200);
  expect(await page.locator('.city-life-hud').getAttribute('data-time-minutes')).toBe(pausedMinutes);
  await closeDialog(page);

  const eventCard = page.locator(`.city-destination-card[data-destination-id="event:${event.id}"]`);
  await expect(eventCard).toBeVisible({ timeout: 30000 });
  await selectCard(page, eventCard);
  await page.locator('.city-inspector [data-destination-experience="event"]').click();
  await expect(page.locator('.event-experience')).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('dialog')).toContainText(configuration.title);
  await closeDialog(page);

  const artistCard = await findDestination(page, 'artist_studio');
  const artistDestinationId = await artistCard.getAttribute('data-destination-id')!;
  const artistId = await artistCard.getAttribute('data-entity-id')!;
  await selectCard(page, artistCard);
  await page.locator('.city-inspector [data-destination-experience="artist_studio"]').click();
  await expect(page.locator('.city-studio-experience [data-arrival-unlocked="false"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Raggiungi lo studio per registrare la visita' })).toBeDisabled();
  await closeDialog(page);

  const panel = await completeTaxi(page);
  await panel.locator('[data-arrival-enter="artist_studio"]').click();
  await expect(page.locator('.city-studio-experience [data-arrival-unlocked="true"]')).toBeVisible();
  const visitResponse = page.waitForResponse((response) => response.url().endsWith(`/artists/${artistId}/studio-visit`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Visita lo studio e aggiorna la relazione' }).click();
  expect((await visitResponse).status()).toBe(200);
  await expect(page.locator('.city-portfolio-card').first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole('button', { name: 'Studio già visitato questa settimana' })).toBeDisabled();
  const detail = await (await page.request.get(`/api/saves/${save.id}/artists/${artistId}`)).json() as ArtistDetail;
  expect(detail.studio.visits).toBe(1);
  expect(detail.studio.portfolio.length).toBeGreaterThan(0);
  const relationships = await (await page.request.get(`/api/saves/${save.id}/relationships`)).json() as Relationship[];
  expect(relationships.find((item) => item.npcKey === `artist:${artistId}`)?.meetings).toBe(1);

  const beforePurchase = await (await page.request.get(`/api/saves/${save.id}`)).json() as DashboardData;
  const artworkId = await page.locator('.city-portfolio-card').first().getAttribute('data-artwork-id')!;
  const purchaseResponse = page.waitForResponse((response) => response.url().includes(`/artists/${artistId}/portfolio/${artworkId}/buy`) && response.request().method() === 'POST');
  await page.locator('.city-portfolio-card').first().getByRole('button', { name: 'Acquista dal portfolio' }).click();
  const purchase = await (await purchaseResponse).json() as { price: number; artwork: { owner: string }; dashboard: DashboardData };
  expect((await purchaseResponse).status()).toBe(200);
  expect(purchase.artwork.owner).toBe('player');
  expect(beforePurchase.metrics.cash - purchase.dashboard.metrics.cash).toBeCloseTo(purchase.price, 2);

  await page.getByRole('button', { name: 'Pianifica in agenda' }).click();
  const appointmentResponse = page.waitForResponse((response) => response.url().endsWith('/appointments') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Conferma appuntamento' }).click();
  expect((await appointmentResponse).status()).toBe(201);
  const appointment = await (await appointmentResponse).json() as Appointment;
  expect(appointment.destination?.id).toBe(artistDestinationId);
  expect(appointment.destination?.experience).toMatchObject({ type: 'artist_studio', npcKey: `artist:${artistId}` });
  await page.screenshot({ path: 'test-results/city-phase5-studio.png', fullPage: false });
  await closeDialog(page);

  await openSave(page, save.id);
  await openCity(page);
  const persistedCard = page.locator(`.city-destination-card[data-destination-id="${artistDestinationId}"]`);
  await expect(persistedCard).toBeVisible({ timeout: 30000 });
  await selectCard(page, persistedCard);
  const persistedEntrance = page.locator('.city-inspector [data-destination-experience="artist_studio"]');
  await expect(persistedEntrance).toContainText('Visita lo studio', { timeout: 30000 });
  await persistedEntrance.click();
  await expect(page.locator('.city-studio-experience [data-arrival-unlocked="true"]')).toBeVisible();
  const lastArrival = await (await page.request.get(`/api/saves/${save.id}/transport/last-arrival`)).json();
  expect(lastArrival.destination.id).toBe(artistDestinationId);
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('fase 5: collector memory, real auction bid and indicative museum interior', async ({ page }) => {
  test.setTimeout(420000);
  const { errors, externalRequests } = monitor(page);
  const save = await createSave(page, 'city-phase5-npc-auction-e2e');
  await openSave(page, save.id);
  await openCity(page);

  const collectorCard = await findDestination(page, 'collector');
  const collectorId = await collectorCard.getAttribute('data-entity-id')!;
  await selectCard(page, collectorCard);
  let panel = await completeTaxi(page);
  await panel.locator('[data-arrival-enter="collector"]').click();
  await expect(page.locator('.city-collector-experience [data-arrival-unlocked="true"]')).toBeVisible();
  const conversationResponse = page.waitForResponse((response) => response.url().includes('/conversation?') && response.request().method() === 'GET');
  await page.getByRole('button', { name: 'Avvia una conversazione reale' }).click();
  expect((await conversationResponse).status()).toBe(200);
  const replyResponse = page.waitForResponse((response) => response.url().endsWith('/conversation/reply') && response.request().method() === 'POST');
  await page.locator('.city-collector-conversation .conversation-option').first().click();
  expect((await replyResponse).status()).toBe(200);
  const reply = await (await replyResponse).json() as { relationship: Relationship; message: string };
  expect(reply.relationship.npcKey).toBe(`collector:${collectorId}`);
  expect(reply.relationship.notes.length).toBeGreaterThan(0);
  await expect(page.locator('.city-collector-experience .conversation-bubble.reply')).toBeVisible();
  await closeDialog(page);

  const auctionCard = await findDestination(page, 'auction');
  const auctionId = await auctionCard.getAttribute('data-entity-id')!;
  await selectCard(page, auctionCard);
  panel = await completeTaxi(page);
  await panel.locator('[data-arrival-enter="auction"]').click();
  await expect(page.locator('.city-auction-experience [data-arrival-unlocked="true"]')).toBeVisible();
  const beforeBid = await (await page.request.get(`/api/saves/${save.id}`)).json() as DashboardData;
  const bidResponse = page.waitForResponse((response) => response.url().endsWith(`/auctions/${auctionId}/bid`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Fai un’offerta reale' }).click();
  expect((await bidResponse).status()).toBe(200);
  const bid = await (await bidResponse).json() as { auction: Auction; outbid: boolean };
  expect(bid.auction.currentBid).toBeGreaterThan(0);
  const afterBid = await (await page.request.get(`/api/saves/${save.id}`)).json() as DashboardData;
  expect(afterBid.metrics.cash).toBeCloseTo(beforeBid.metrics.cash, 2);
  await closeDialog(page);

  const museumCard = await findDestination(page, 'museum');
  await selectCard(page, museumCard);
  await page.locator('.city-inspector [data-destination-experience="museum"]').click();
  await expect(page.locator('.city-generic-interior-experience [data-arrival-unlocked="false"]')).toBeVisible();
  await expect(page.locator('.city-interior-scene[data-decorative="true"]')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('non produce vendite, prestiti, report o altri effetti economici');
  await page.screenshot({ path: 'test-results/city-phase5-museum.png', fullPage: false });
  await closeDialog(page);
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});
