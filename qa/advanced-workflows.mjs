import assert from 'node:assert/strict';
import { check, enterApp, finish, launch, loadDemo, newPage, openModule } from './helpers.mjs';

const browser = await launch();
const results = [];
const errors = [];

await check(results, 'split payments reject incomplete totals and create a stock sale movement', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'Sales', 'Point of Sale');
  await page.locator('.product-card').first().click();
  await page.getByRole('button', { name: 'Split payment', exact: true }).click();
  await page.getByLabel('Payment amount 1', { exact: true }).fill('1');
  await page.getByRole('button', { name: /Charge/ }).click();
  await page.getByText(/Payment allocations must add up exactly/).waitFor();
  assert.equal(await page.locator('#print-receipt').count(), 0);
  await page.getByLabel('Payment amount 1', { exact: true }).fill('72.5');
  await page.getByRole('button', { name: /Charge/ }).click();
  await page.getByRole('heading', { name: 'Sale receipt', exact: true }).waitFor();
  assert.match(await page.locator('#print-receipt').innerText(), /Split:/);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await openModule(page, 'Catalog & Stock', 'Inventory & Batches');
  await page.getByText('Stock movement history', { exact: true }).waitFor();
  assert.match(await page.locator('.movement-ledger').innerText(), /sale/);
  await page.close();
});

await check(results, 'customer credit is non-cash and can be collected', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'Sales', 'Point of Sale');
  await page.locator('.cart-selects select').first().selectOption({ label: 'Al-Noor Clinic (sample)' });
  await page.locator('.product-card').first().click();
  await page.getByRole('button', { name: 'Credit', exact: true }).click();
  await page.getByRole('button', { name: /Charge/ }).click();
  await page.getByRole('heading', { name: 'Sale receipt', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await openModule(page, 'Customers', 'Customer Directory');
  let row = page.locator('tr').filter({ hasText: 'Al-Noor Clinic (sample)' });
  assert.match(await row.innerText(), /PKR 145/);
  await row.getByRole('button', { name: 'Collect payment', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Payment amount', { exact: true }).fill('50');
  await dialog.getByRole('button', { name: 'Record payment', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  row = page.locator('tr').filter({ hasText: 'Al-Noor Clinic (sample)' });
  assert.match(await row.innerText(), /PKR 95/);
  await openModule(page, 'Finance', 'Finance & Accounting');
  assert.equal(await page.getByText('Non-cash credit', { exact: true }).count() > 0, true);
  await page.close();
});

await check(results, 'genuine business records cannot silently load demo records', async () => {
  const page = await newPage(browser, errors);
  await enterApp(page);
  await openModule(page, 'System', 'Business Profile');
  await page.getByLabel('Business name', { exact: true }).fill('Genuine Pharmacy');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await openModule(page, 'System', 'Settings');
  await page.getByRole('button', { name: 'Demo Data', exact: true }).click();
  await page.getByRole('button', { name: 'Load Demo Data', exact: true }).click();
  await page.locator('.form-error').filter({ hasText: /cannot be mixed/ }).waitFor();
  assert.match(await page.locator('.topbar-brand').innerText(), /Genuine Pharmacy/);
  await page.close();
});

await check(results, 'demo operations remain available only in Settings', async () => {
  const page = await newPage(browser, errors);
  await enterApp(page);
  assert.equal(await page.getByRole('button', { name: /Load Demo Data|Remove Demo Data|Clear All Data|Reset All Data/ }).count(), 0);
  await openModule(page, 'Dashboard');
  assert.equal(await page.getByRole('button', { name: /Load Demo Data|Remove Demo Data|Clear All Data|Reset All Data/ }).count(), 0);
  await openModule(page, 'System', 'Settings');
  await page.getByRole('button', { name: 'Demo Data', exact: true }).click();
  await page.getByRole('button', { name: 'Load Demo Data', exact: true }).waitFor();
  await page.close();
});

await finish(browser, results, errors);
