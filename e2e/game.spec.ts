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
  await page.locator('.property-list-card').first().click();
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

  await page.getByRole('button', { name: '+1 settimana', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Report · settimana 1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Continua a giocare' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Dashboard della galleria' })).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.topbar-status > div').first()).toContainText('1');

  await page.locator('.sidebar-nav').getByRole('button', { name: 'La mia galleria 3D', exact: true }).click();
  await expect(page.locator('.gallery-canvas canvas')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('.gallery-inventory')).toContainText(artworkTitle ?? '');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/gallery-3d.png', fullPage: true });

  await page.locator('.sidebar-nav').getByRole('button', { name: 'Catalogo & artisti', exact: true }).click();
  await expect(page.locator('.catalog-page .artwork-card').first()).toBeVisible();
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
