import assert from 'node:assert/strict';
import { base, check, enterApp, finish, launch, loadDemo, newPage, openModule } from './helpers.mjs';

const browser = await launch();
const results = [];
const errors = [];

await check(results, 'welcome screen has pharmacy artwork and the exact entry heading', async () => {
  const page = await newPage(browser, errors);
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Welcome to Pharma360', exact: true }).waitFor();
  assert.equal(await page.locator('.entry-artwork img').getAttribute('src'), '/images/pharmacy-entry.jpg');
  assert.equal(await page.getByRole('button', { name: /Sign In|Create Account|Forgot Password/ }).count(), 0);
  await page.close();
});

await check(results, 'entry opens an empty usable session without automatic demo data', async () => {
  const page = await newPage(browser, errors);
  await enterApp(page);
  await page.locator('.dashboard-page').waitFor();
  assert.equal(await page.locator('.dashboard-kpi').count(), 8);
  assert.match(await page.locator('.dashboard-kpis').innerText(), /Total Sales/);
  assert.match(await page.locator('.dashboard-kpis').innerText(), /PKR 0/);
  await page.getByText('No sales yet', { exact: true }).waitFor();
  assert.equal(await page.getByText('City Care Pharmacy', { exact: true }).count(), 0);
  await page.close();
});

await check(results, 'one black sidebar expands, navigates and supports keyboard controls', async () => {
  const page = await newPage(browser, errors);
  await enterApp(page);
  assert.equal(await page.locator('aside.sidebar').count(), 1);
  assert.equal(await page.locator('.icon-rail, .subnav').count(), 0);
  const sales = page.locator('.sidebar-primary[aria-label="Sales"]');
  await sales.focus();
  await page.keyboard.press('Enter');
  await page.locator('.sidebar-submenu button').filter({ hasText: 'Point of Sale' }).waitFor();
  await page.keyboard.press('ArrowDown');
  await page.getByRole('button', { name: 'Point of Sale', exact: true }).click();
  await page.getByRole('heading', { name: 'Point of Sale', exact: true }).waitFor();
  await page.locator('.sidebar-collapse').click();
  assert.equal(await page.locator('.sidebar.is-expanded').count(), 0);
  await page.close();
});

await check(results, 'explicit demo load renders real dashboard KPIs and analytics', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'Dashboard');
  await page.locator('.dashboard-page').waitFor();
  assert.match(await page.locator('.dashboard-hero').innerText(), /City Care Pharmacy/);
  assert.equal(await page.locator('.dashboard-kpi').count(), 8);
  assert.match(await page.locator('.dashboard-kpis').innerText(), /Total Purchases/);
  assert.match(await page.locator('.dashboard-kpis').innerText(), /Supplier Payables/);
  assert.equal(await page.locator('.dashboard-analytics .chart-panel').count(), 4);
  assert.equal(await page.locator('.activity-list > button').count() > 0, true);
  await page.close();
});

await check(results, 'search, notifications and profile menus use session data', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'Dashboard');
  await page.getByLabel('Global search').fill('Panadol');
  await page.locator('.search-results').getByText('Panadol Extra 500mg', { exact: true }).waitFor();
  await page.locator('.search-results button').first().click();
  await page.getByRole('heading', { name: 'Medicines', exact: true }).waitFor();
  await page.locator('.topbar-actions button[aria-label="Notifications"]').click();
  await page.locator('#notifications-popover').waitFor();
  assert.equal(await page.locator('#notifications-popover .notification-list > button').count() > 0, true);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Profile menu', exact: true }).click();
  await page.locator('#account-popover').getByText('Business Profile', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Sign Out/ }).count(), 0);
  await page.close();
});

await check(results, 'demo data can be removed only after explicit confirmation', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'System', 'Settings');
  await page.getByRole('button', { name: 'Demo Data', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Demo Data', exact: true }).click();
  const dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByRole('button', { name: 'Remove demo records', exact: true }).isDisabled(), true);
  await dialog.getByLabel('Type REMOVE to confirm').fill('REMOVE');
  await dialog.getByRole('button', { name: 'Remove demo records', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await openModule(page, 'Dashboard');
  await page.getByText('No sales yet', { exact: true }).waitFor();
  assert.equal(await page.getByText('City Care Pharmacy', { exact: true }).count(), 0);
  await page.close();
});

await check(results, 'clear and reset require their distinct confirmation phrases', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'System', 'Settings');
  await page.getByRole('button', { name: 'Data Management', exact: true }).click();
  await page.getByRole('button', { name: 'Clear All Data', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Type CLEAR to confirm').fill('CLEAR');
  await dialog.getByRole('button', { name: 'Clear all business records', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Reset All Data', exact: true }).click();
  dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByRole('button', { name: 'Reset everything', exact: true }).isDisabled(), true);
  await dialog.getByLabel('Type RESET to confirm').fill('RESET');
  await dialog.getByRole('button', { name: 'Reset everything', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await openModule(page, 'Dashboard');
  await page.getByText('No sales yet', { exact: true }).waitFor();
  await page.close();
});

await check(results, 'refresh clears the in-memory session and uses no browser persistence', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'Dashboard');
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.dashboard-page').waitFor();
  await page.getByText('No sales yet', { exact: true }).waitFor();
  const storage = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookies: document.cookie }));
  assert.deepEqual(storage, { local: 0, session: 0, cookies: '' });
  await page.close();
});

await finish(browser, results, errors);
