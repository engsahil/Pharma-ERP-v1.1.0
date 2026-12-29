import assert from 'node:assert/strict';
import { check, enterApp, finish, launch, loadDemo, newPage, openModule } from './helpers.mjs';

const browser = await launch();
const results = [];
const errors = [];
const modules = [
  ['Dashboard', 'Dashboard', null, 'Dashboard'],
  ['Point of Sale', 'Sales', 'Point of Sale', 'Point of Sale'],
  ['Medicines', 'Catalog & Stock', 'Medicines', 'Medicines'],
  ['Inventory', 'Catalog & Stock', 'Inventory & Batches', 'Inventory'],
  ['Purchases', 'Purchasing', 'Purchase Orders', 'Purchases'],
  ['Suppliers', 'Purchasing', 'Suppliers', 'Suppliers'],
  ['Customers', 'Customers', 'Customer Directory', 'Customers'],
  ['Prescriptions', 'Customers', 'Prescription References', 'Prescription References'],
  ['Expiry', 'Catalog & Stock', 'Expiry Management', 'Expiry Management'],
  ['Returns', 'Sales', 'Returns', 'Returns'],
  ['Finance', 'Finance', 'Finance & Accounting', 'Finance & Accounting'],
  ['Reports', 'Finance', 'Reports', 'Reports'],
  ['Team', 'Organization', 'Team', 'Team'],
  ['Branches', 'Organization', 'Branches', 'Multi-Branch Management'],
  ['Notifications', 'System', 'Notifications', 'Notifications'],
  ['Settings', 'System', 'Settings', 'Settings'],
  ['My Profile', 'System', 'My Profile', 'My Profile'],
  ['Business Profile', 'System', 'Business Profile', 'Business Profile'],
];

await check(results, 'entry and every module fit a 390px phone without page overflow', async () => {
  const entry = await newPage(browser, errors, { width: 390, height: 844 });
  await entry.goto(process.env.PHARMA360_URL || 'http://127.0.0.1:5175', { waitUntil: 'networkidle' });
  await entry.screenshot({ path: 'qa/entry-mobile.png', fullPage: true });
  await entry.close();

  const page = await newPage(browser, errors);
  await loadDemo(page);
  await page.locator('.toast-region').waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [name, group, child, heading] of modules) {
    await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
    if (child) await openModule(page, group, child);
    else await openModule(page, group);
    if (name === 'Dashboard') await page.locator('.dashboard-page').waitFor();
    else await page.getByRole('heading', { name: heading, exact: true }).first().waitFor();
    await page.waitForTimeout(250);
    const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, body: document.documentElement.scrollWidth }));
    assert.ok(dimensions.body <= dimensions.viewport + 1, `${name} overflowed: ${JSON.stringify(dimensions)}`);
    results.push({ name: `${name} mobile layout`, status: 'passed', width: dimensions.body });
    if (name === 'Dashboard') await page.screenshot({ path: 'qa/dashboard-mobile.png', fullPage: true });
    if (name === 'Purchases') await page.screenshot({ path: 'qa/purchases-mobile.png', fullPage: true });
    if (name === 'Returns') await page.screenshot({ path: 'qa/returns-mobile.png', fullPage: true });
  }
  await page.close();
});

await check(results, 'dashboard and navigation fit tablet and large monitor widths', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await page.locator('.toast-region').waitFor({ state: 'detached' });
  for (const width of [820, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    if (width <= 820) await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
    await openModule(page, 'Dashboard');
    await page.locator('.dashboard-page').waitFor();
    const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, body: document.documentElement.scrollWidth }));
    assert.ok(dimensions.body <= dimensions.viewport + 1, `dashboard overflow at ${width}: ${JSON.stringify(dimensions)}`);
    results.push({ name: `Dashboard ${width}px`, status: 'passed', width: dimensions.body });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'qa/dashboard-desktop-final.png', fullPage: true });
  await page.close();
});

await check(results, 'mobile drawer closes after navigation and supports Escape', async () => {
  const page = await newPage(browser, errors, { width: 390, height: 844 });
  await enterApp(page);
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await page.locator('.sidebar.is-mobile-open').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.sidebar.is-mobile-open').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await openModule(page, 'Sales', 'Point of Sale');
  await page.getByRole('heading', { name: 'Point of Sale', exact: true }).waitFor();
  assert.equal(await page.locator('.sidebar.is-mobile-open').count(), 0);
  await page.close();
});

await finish(browser, results, errors);
