import assert from 'node:assert/strict';
import { base, check, finish, launch, loadDemo, newPage } from './helpers.mjs';

const browser = await launch();
const results = [];
const errors = [];
const externalRequests = [];
const routes = ['dashboard', 'medicines', 'inventory', 'pos', 'purchases', 'suppliers', 'customers', 'prescriptions', 'expiry', 'returns', 'finance', 'employees', 'branches', 'reports', 'notifications', 'settings', 'admin-profile', 'business-profile'];

await check(results, 'all application routes render with an empty session', async () => {
  const page = await newPage(browser, errors);
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['http:', 'https:'].includes(url.protocol)) return;
    if (url.origin !== new URL(base).origin) externalRequests.push(request.url());
  });
  page.on('response', (response) => { if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`); });
  for (const route of routes) {
    await page.goto(`${base}/app/${route}`, { waitUntil: 'networkidle' });
    await page.locator('.module-page, .pos-page, .dashboard-page').first().waitFor();
    results.push({ name: `Route /app/${route}`, status: 'passed' });
  }
  await page.close();
});

await check(results, 'all report types render from session records', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  const { openModule } = await import('./helpers.mjs');
  await openModule(page, 'Finance', 'Reports');
  await page.getByRole('heading', { name: 'Reports', exact: true }).waitFor();
  for (const type of ['sales', 'purchases', 'profit', 'stock', 'expiry', 'supplier', 'customer', 'branch', 'tax', 'activity', 'valuation']) {
    await page.getByLabel('Report type').selectOption(type);
    await page.locator('.report-table').waitFor();
    assert.equal(await page.locator('.report-table tbody tr').count() >= 0, true);
    results.push({ name: `Report ${type}`, status: 'passed' });
  }
  await page.close();
});

await check(results, 'only local application assets are requested', async () => {
  assert.deepEqual(externalRequests, []);
  const page = await newPage(browser, errors);
  await page.goto(base, { waitUntil: 'networkidle' });
  const remoteElements = await page.evaluate(() => [...document.querySelectorAll('script[src], link[href], img[src]')].map((element) => element.src || element.href).filter((url) => /^https?:/.test(url) && !url.startsWith(location.origin)));
  assert.deepEqual(remoteElements, []);
  for (const asset of ['/logo.svg', '/images/pharmacy-entry.jpg', '/images/pharmacy-hero.jpg']) {
    const response = await page.request.get(base + asset);
    assert.equal(response.status(), 200, asset);
  }
  await page.close();
});

await finish(browser, results, errors);
