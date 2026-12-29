import assert from 'node:assert/strict';
import { AxeBuilder } from '@axe-core/playwright';
import { check, finish, launch, loadDemo, newPage, openModule } from './helpers.mjs';

const browser = await launch();
const results = [];
const errors = [];
const violations = [];
const axeContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });

async function axePage(viewport = { width: 1440, height: 1000 }) {
  const page = await axeContext.newPage();
  await page.setViewportSize(viewport);
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  page.on('requestfailed', (request) => errors.push(`requestfailed: ${request.url()} ${request.failure()?.errorText || ''}`));
  return page;
}

async function audit(page, label) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  for (const violation of result.violations) {
    violations.push({ label, id: violation.id, impact: violation.impact, help: violation.help, nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })) });
  }
  results.push({ name: `Accessibility: ${label}`, status: result.violations.length ? 'failed' : 'passed', violations: result.violations.length });
}

await check(results, 'entry screen accessibility', async () => {
  const page = await axePage();
  await page.goto(process.env.PHARMA360_URL || 'http://127.0.0.1:5175', { waitUntil: 'networkidle' });
  await audit(page, 'entry');
  await page.close();
});

await check(results, 'main application accessibility', async () => {
  const page = await axePage();
  await loadDemo(page);
  await page.locator('.toast-region').waitFor({ state: 'detached' });
  const modules = [
    ['Dashboard', null], ['Sales', 'Point of Sale'], ['Catalog & Stock', 'Medicines'],
    ['Catalog & Stock', 'Inventory & Batches'], ['Purchasing', 'Purchase Orders'],
    ['Customers', 'Customer Directory'], ['Customers', 'Prescription References'],
    ['Sales', 'Returns'], ['Finance', 'Finance & Accounting'], ['Finance', 'Reports'],
    ['System', 'Settings'], ['System', 'My Profile'], ['System', 'Business Profile'],
  ];
  for (const [group, child] of modules) {
    await openModule(page, group, child || undefined);
    await page.waitForTimeout(150);
    await audit(page, child || group);
  }
  await openModule(page, 'Purchasing', 'Purchase Orders');
  await page.getByRole('button', { name: 'New purchase order', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(350);
  await audit(page, 'purchase order dialog');
  await page.keyboard.press('Escape');
  await openModule(page, 'System', 'Settings');
  await page.getByRole('button', { name: 'Demo Data', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Demo Data', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(350);
  await audit(page, 'confirmation dialog');
  await page.close();
});

await check(results, 'keyboard focus is contained and restored', async () => {
  const page = await axePage();
  await loadDemo(page);
  await openModule(page, 'Purchasing', 'Purchase Orders');
  const opener = page.getByRole('button', { name: 'New purchase order', exact: true });
  await opener.focus();
  await opener.click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await page.waitForTimeout(100);
  assert.equal(await dialog.evaluate((element) => element.contains(document.activeElement)), true);
  for (let index = 0; index < 35; index += 1) await page.keyboard.press('Tab');
  assert.equal(await dialog.evaluate((element) => element.contains(document.activeElement)), true, 'Tab escaped the dialog');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await opener.evaluate((element) => element === document.activeElement), true, 'Focus was not restored to the opener');

  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
  await menu.click();
  await page.locator('.sidebar.is-mobile-open').waitFor();
  for (let index = 0; index < 25; index += 1) await page.keyboard.press('Tab');
  assert.equal(await page.locator('.sidebar').evaluate((element) => element.contains(document.activeElement)), true, 'Tab escaped the mobile drawer');
  await page.keyboard.press('Escape');
  await page.locator('.sidebar.is-mobile-open').waitFor({ state: 'detached' });
  assert.equal(await menu.evaluate((element) => element === document.activeElement), true);
  await page.close();
});

await check(results, 'skip link reaches main content', async () => {
  const page = await axePage();
  await page.goto(`${process.env.PHARMA360_URL || 'http://127.0.0.1:5175'}/app/dashboard`, { waitUntil: 'networkidle' });
  await page.locator('.skip-link').waitFor({ state: 'attached' });
  await page.waitForTimeout(150);
  await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('link', { name: 'Skip to content', exact: true }).evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#main-content').evaluate((element) => element === document.activeElement), true);
  await page.close();
});

await finish(browser, results, [...errors, ...violations.map((violation) => `${violation.label}: ${violation.id} (${violation.impact}) — ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)]);
if (violations.length) console.log(JSON.stringify({ violations }, null, 2));
