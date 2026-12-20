import { expect, test } from '@playwright/test';

test('foundation loop is playable and persistent in a real browser', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'error' && !text.includes('net::ERR') && !text.includes('Failed to load resource')) errors.push(text);
  });

  const heroImage = page.waitForResponse((response) => response.url().endsWith('/images/nyc-start.jpg'));
  await page.goto('/');
  expect((await heroImage).status()).toBe(200);
  await expect(page.getByRole('heading', { name: /New York è il tuo/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('16px Italiana'))).toBe(true);
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/start.png', fullPage: true });
  await page.getByRole('button', { name: /Fondamenta una nuova galleria/ }).click();
  await page.getByLabel('Nome della galleria', { exact: true }).fill('Galleria Browser QA');
  await page.getByLabel('Nome del proprietario', { exact: true }).fill('Andrea Verdi');
  await expect(page.getByLabel('Monogramma / logo', { exact: true })).toHaveValue('GB');
  await page.getByRole('button', { name: /Configura il mondo/ }).click();
  await page.getByRole('button', { name: '$5M', exact: true }).click();
  await page.getByLabel('Seed del mondo · opzionale', { exact: false }).fill('browser-e2e-seed');
  await page.getByRole('button', { name: 'Fondamenta la galleria', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.sidebar-brand')).toContainText('Galleria Browser QA');
  await expect(page.locator('.dashboard-page .metric-card').first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/dashboard.png', fullPage: true });

  const geoJson = page.waitForResponse((response) => response.url().endsWith('/data/nyc-osm-base.geojson'));
  await page.locator('.sidebar-nav').getByRole('button', { name: 'Mappa di New York', exact: true }).click();
  expect((await geoJson).status()).toBe(200);
  await expect(page.locator('.property-list-card').first()).toBeVisible();
  await expect(page.locator('.property-marker')).toHaveCount(30);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'test-results/map.png', fullPage: false });
  const firstMarker = page.locator('.property-marker').first();
  const markerBox = await firstMarker.boundingBox();
  await firstMarker.hover();
  await page.waitForTimeout(250);
  expect(await firstMarker.boundingBox()).toEqual(markerBox);
  await expect(firstMarker.locator('.property-marker-label')).toHaveCSS('opacity', '1');
  const expectedPropertyName = await page.locator('.property-list-card h4').first().textContent();
  await firstMarker.click();
  await expect(page.locator('.property-detail-hero h2')).toHaveText(expectedPropertyName ?? '');
  const multiFloorCard = page.locator('.property-list-card[data-floors="2"][data-rooms="5"]').first();
  await expect(multiFloorCard).toBeVisible();
  const expectedRoomCount = Math.max(2, Number(await multiFloorCard.getAttribute('data-rooms')));
  await multiFloorCard.click();
  await page.getByRole('button', { name: /Affitta · deposito/ }).click();
  await page.getByRole('button', { name: 'Conferma affitto', exact: true }).click();
  await expect(page.locator('.owned-banner')).toBeVisible();

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Market desk', exact: true }).click();
  await expect(page.locator('.artwork-card').first()).toBeVisible();
  await page.getByLabel('Ordina', { exact: true }).selectOption('value_asc');
  await page.locator('.artwork-title').first().click();
  await expect(page.locator('.artwork-detail-modal')).toBeVisible();
  const artworkTitle = await page.locator('.artwork-detail-copy h2').textContent();
  await page.getByRole('button', { name: /Acquista per/ }).click();
  await page.getByRole('button', { name: 'Conferma acquisto', exact: true }).click();
  await expect(page.locator('.artwork-owner')).toContainText('Nel tuo inventario');
  await page.locator('.artwork-detail-topbar').getByRole('button', { name: 'Chiudi' }).click();
  const saveId = await page.evaluate(() => localStorage.getItem('agt-last-save') ?? '');
  for (const category of ['Fotografia', 'Scultura']) {
    const response = await page.request.get(`/api/saves/${saveId}/artworks?category=${category}&owner=market&pageSize=1`);
    const data = await response.json();
    expect(data.items.length).toBe(1);
    const bought = await page.request.post(`/api/saves/${saveId}/artworks/${data.items[0].id}/buy`);
    expect(bought.status()).toBe(200);
  }

  await page.getByRole('button', { name: '+1 settimana', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Report · settimana 1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Continua a giocare' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.topbar-status > div').first()).toContainText('1');

  await page.locator('.sidebar-nav').getByRole('button', { name: 'La mia galleria 3D', exact: true }).click();
  await expect(page.locator('.gallery-canvas canvas')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.floor-tab')).toHaveCount(3);
  await expect(page.locator('.floor-plan-card')).toHaveCount(2);
  await expect(page.locator('.floor-plan-room')).toHaveCount(expectedRoomCount);
  await page.locator('.floor-tab[data-floor="1"]').click();
  await expect(page.locator('.floor-tab[data-floor="1"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.floor-plan-card')).toHaveCount(1);
  await expect(page.locator('.gallery-canvas canvas')).toBeVisible();
  await page.locator('.floor-tab[data-floor="all"]').click();
  await expect(page.locator('.floor-plan-card')).toHaveCount(2);
  await expect(page.locator('.gallery-inventory')).toContainText(artworkTitle ?? '');
  const firstMove = page.locator('.gallery-artwork-item').first();
  await firstMove.locator('select').selectOption('1');
  await firstMove.getByRole('button', { name: 'Sposta', exact: true }).click();
  await expect(firstMove).toContainText('Piano 1');
  await expect(page.locator('.gallery-texture-error')).toHaveCount(0);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/gallery-3d.png', fullPage: true });

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Operations', exact: true }).click();
  await expect(page.getByRole('tab', { name: /Personale/ })).toBeVisible();
  await page.getByRole('combobox', { name: 'Ruolo', exact: true }).selectOption({ label: 'Responsabile sicurezza' });
  await page.locator('.employee-card').filter({ hasText: 'Responsabile sicurezza' }).first().getByRole('button', { name: /Assumi/ }).click();
  await expect(page.locator('.operations-section .panel').first()).toContainText('Responsabile sicurezza');
  await page.getByRole('tab', { name: /Aree & strumenti/ }).click();
  const alarmCard = page.locator('.installation-card').filter({ hasText: 'Antifurto e controllo accessi' });
  await alarmCard.getByRole('button', { name: 'Installa', exact: true }).click();
  await page.getByRole('button', { name: 'Conferma installazione', exact: true }).click();
  await expect(page.locator('.installed-list')).toContainText('Antifurto e controllo accessi');
  const cafeCard = page.locator('.installation-card').filter({ hasText: 'Caffè letterario' });
  await cafeCard.getByRole('button', { name: 'Installa', exact: true }).click();
  await page.getByRole('button', { name: 'Conferma installazione', exact: true }).click();
  await expect(page.locator('.installed-list')).toContainText('Caffè letterario');
  await page.getByRole('tab', { name: /Conservazione/ }).click();
  await page.getByRole('combobox', { name: 'Mostra', exact: true }).selectOption('all');
  await expect(page.locator('.conservation-list')).toContainText(artworkTitle ?? '');
  await page.screenshot({ path: 'test-results/operations.png', fullPage: true });

  await page.locator('.sidebar-nav').getByRole('button', { name: 'La mia galleria 3D', exact: true }).click();
  await expect(page.locator('.gallery-installation-list')).toContainText('Caffè letterario');
  await expect(page.locator('.gallery-installation-list')).toContainText('Antifurto e controllo accessi');
  await expect(page.locator('.floor-plan-installation')).toHaveCount(2);
  await expect(page.locator('.gallery-texture-error')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/gallery-installations-v5.png', fullPage: true });

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Eventi & orari', exact: true }).click();
  await expect(page.locator('.schedule-panel')).toBeVisible();
  await page.locator('.schedule-form input[type="time"]').first().fill('10:00');
  await page.locator('.schedule-form input[type="time"]').nth(1).fill('12:00');
  await page.locator('.schedule-form input[type="number"]').fill('25');
  await page.getByRole('button', { name: 'Salva programmazione', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Orari, giorni e biglietto aggiornati');
  const wineField = page.locator('.catering-grid fieldset').filter({ hasText: 'Vino' }).first();
  await wineField.getByRole('combobox', { name: 'Selezione', exact: true }).selectOption('entrambi');
  await wineField.getByRole('combobox', { name: 'Rosso', exact: true }).selectOption('nebbiolo');
  await wineField.getByRole('combobox', { name: 'Qualità', exact: true }).selectOption('grand-cru');
  const champagneField = page.locator('.catering-grid fieldset').filter({ hasText: 'Champagne' }).first();
  await champagneField.getByRole('combobox', { name: 'Tipologia', exact: true }).selectOption('blanc');
  await champagneField.getByRole('combobox', { name: 'Qualità', exact: true }).selectOption('grand-cru');
  await page.getByLabel('Titolo', { exact: true }).fill('Serata dei collezionisti');
  await expect(page.locator('.quote-total')).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: /Programma e addebita/ }).click();
  await expect(page.locator('.event-list')).toContainText('Serata dei collezionisti');
  await expect(page.locator('.event-list')).toContainText('Programmato');
  await page.getByRole('button', { name: '+1 settimana', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Report · settimana 2/ })).toBeVisible();
  await expect(page.locator('.report-incident-summary')).toContainText('Eventi: 1');
  await page.getByRole('button', { name: 'Continua a giocare' }).click();
  await expect(page.locator('.event-list')).toContainText('Completato');
  await page.screenshot({ path: 'test-results/events-v5.png', fullPage: true });

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Catalogo & artisti', exact: true }).click();
  await expect(page.locator('.catalog-page .artwork-card').first()).toBeVisible();
  const catalogTitles = await page.locator('.catalog-page .artwork-title').allTextContents();
  expect(new Set(catalogTitles).size).toBe(catalogTitles.length);
  const catalogImages = page.locator('.catalog-page .artwork-card img');
  const imageSources = await catalogImages.evaluateAll((images) => images.map((image) => image.getAttribute('src')));
  expect(new Set(imageSources).size).toBe(imageSources.length);
  const imageScenes = await catalogImages.evaluateAll((images) => images.map((image) => image.getAttribute('data-scene')));
  expect(new Set(imageScenes).size).toBeGreaterThan(3);
  await expect.poll(() => catalogImages.evaluateAll((images) => images.filter((image) => {
    const bounds = image.getBoundingClientRect();
    return bounds.top < window.innerHeight && bounds.bottom > 0;
  }).every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await page.screenshot({ path: 'test-results/catalog.png', fullPage: false });
  await page.getByRole('combobox', { name: 'Categoria', exact: true }).selectOption({ label: 'Fotografia' });
  await expect(page.locator('.filter-row')).toContainText('60 risultati');
  await expect(page.locator('.catalog-page .museum-badge')).toHaveCount(24);
  await page.locator('.catalog-page .artwork-title').first().click();
  await expect(page.locator('.artwork-detail-image')).toContainText('Metropolitan Museum of Art');
  await expect(page.locator('.museum-provenance')).toContainText('Record museale reale');
  await page.locator('.artwork-detail-topbar').getByRole('button', { name: 'Chiudi' }).click();
  await page.getByRole('combobox', { name: 'Categoria', exact: true }).selectOption({ label: 'Scultura' });
  await expect(page.locator('.filter-row')).toContainText('60 risultati');
  await expect(page.locator('.catalog-page .museum-badge')).toHaveCount(24);
  await page.getByRole('combobox', { name: 'Categoria', exact: true }).selectOption('');
  await page.locator('.segmented-control').getByRole('button', { name: 'Artisti', exact: true }).click();
  await expect(page.locator('.artist-card').first()).toBeVisible();

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Aste', exact: true }).click();
  await expect(page.locator('.auction-card').first()).toBeVisible();
  await page.getByRole('button', { name: /Fai un’offerta/ }).first().click();
  await expect(page.locator('.toast')).toBeVisible();

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Quotazioni', exact: true }).click();
  await expect(page.locator('.valuation-detail-header')).toBeVisible();
  await expect(page.locator('.valuation-detail .value-chart')).toBeVisible();

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Finanze', exact: true }).click();
  await expect(page.locator('.ledger-panel tbody tr').first()).toBeVisible();

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Il giornale', exact: true }).click();
  await expect(page.locator('.lead-story')).toBeVisible();

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Impostazioni', exact: true }).click();
  await expect(page.locator('.settings-page')).toBeVisible();
  await page.locator('.quality-option').last().click();
  await expect(page.locator('.quality-option').last()).toHaveClass(/active/);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: /Scarica backup JSON completo/ }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/^art-gallery-backup-.*\.json$/);
  expect(errors).toEqual([]);
});
