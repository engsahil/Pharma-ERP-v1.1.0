import { chromium } from 'playwright';

export const base = process.env.PHARMA360_URL || 'http://127.0.0.1:5175';

export async function launch() {
  return chromium.launch({ headless: true });
}

export async function newPage(browser, errors, viewport = { width: 1440, height: 1000 }) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  return page;
}

export async function enterApp(page) {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Welcome to Pharma360', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Open Pharma360', exact: true }).click();
  await page.locator('.app-shell').waitFor();
}

export async function openModule(page, groupLabel, childLabel) {
  const primary = page.locator(`.sidebar-primary[aria-label="${groupLabel}"]`);
  await primary.waitFor();
  if (!childLabel) {
    await primary.click();
    return;
  }
  if (await primary.getAttribute('aria-expanded') !== 'true') await primary.click();
  const child = page.locator('.sidebar-submenu button').filter({ hasText: childLabel }).first();
  await child.waitFor();
  await child.click();
}

export async function loadDemo(page) {
  await enterApp(page);
  await openModule(page, 'System', 'Settings');
  await page.getByRole('button', { name: 'Demo Data', exact: true }).click();
  await page.getByRole('button', { name: 'Load Demo Data', exact: true }).click();
  await page.locator('.demo-stats').waitFor();
  const stats = await page.locator('.demo-stats').innerText();
  if (!/Sample records\s*[1-9]/.test(stats)) throw new Error(`Demo data did not load: ${stats}`);
}

export async function finish(browser, results, errors) {
  await browser.close();
  console.log(JSON.stringify({ results, errors }, null, 2));
  if (results.some((result) => result.status === 'failed') || errors.length) process.exitCode = 1;
}

export async function check(results, name, fn) {
  try { await fn(); results.push({ name, status: 'passed' }); }
  catch (error) { results.push({ name, status: 'failed', error: error.message }); }
}
