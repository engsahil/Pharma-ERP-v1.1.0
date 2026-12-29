import assert from 'node:assert/strict';
import { check, finish, launch, loadDemo, newPage, openModule } from './helpers.mjs';

const browser = await launch();
const results = [];
const errors = [];

await check(results, 'partial purchase receipts preserve remaining quantity', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'Purchasing', 'Purchase Orders');
  await page.getByRole('heading', { name: 'Purchases', exact: true }).waitFor();
  let row = page.locator('tr').filter({ hasText: 'PO-D-1042' });
  await row.getByRole('button', { name: 'Receive', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Batch number/).fill('QA-PARTIAL-1');
  await dialog.getByLabel(/Expiry date/).fill('2099-12-31');
  await dialog.getByLabel(/Quantity/).fill('5');
  await dialog.getByRole('button', { name: 'Save receipt' }).click();
  await dialog.waitFor({ state: 'hidden' });
  row = page.locator('tr').filter({ hasText: 'PO-D-1042' });
  assert.match(await row.innerText(), /partial/i);
  assert.match(await row.innerText(), /Received PKR 3,100/);
  await row.getByRole('button', { name: 'Receive', exact: true }).click();
  dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByLabel(/Quantity/).inputValue(), '15');
  await dialog.getByLabel(/Batch number/).fill('QA-PARTIAL-2');
  await dialog.getByLabel(/Expiry date/).fill('2099-12-31');
  await dialog.getByLabel(/Quantity/).fill('15');
  await dialog.getByRole('button', { name: 'Save receipt' }).click();
  await dialog.waitFor({ state: 'hidden' });
  row = page.locator('tr').filter({ hasText: 'PO-D-1042' });
  assert.match(await row.innerText(), /received/i);
  assert.match(await row.innerText(), /Received PKR 12,400/);
  await page.close();
});

await check(results, 'sales returns enforce cumulative limits and purchase credits are non-cash', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'Sales', 'Returns');
  await page.getByRole('heading', { name: 'Returns', exact: true }).waitFor();
  await page.getByRole('button', { name: 'New return', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Reference/).selectOption({ label: 'INV-D-2476' });
  await dialog.getByLabel(/Return quantity/).fill('2');
  await dialog.getByLabel('Reason', { exact: true }).fill('QA sales return');
  await dialog.getByRole('button', { name: 'Record return' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.getByText('QA sales return', { exact: true }).count(), 1);

  await page.getByRole('button', { name: 'New return', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Reference/).selectOption({ label: 'INV-D-2476' });
  assert.match(await dialog.getByLabel(/Original item/).locator('option').first().innerText(), /0 returnable/);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();

  await page.getByRole('button', { name: 'New return', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Return type/).selectOption('purchase');
  await dialog.getByLabel(/Reference/).selectOption({ label: 'PO-D-1041' });
  await dialog.getByLabel(/Return quantity/).fill('1');
  await dialog.getByLabel('Reason', { exact: true }).fill('QA supplier credit');
  await dialog.getByRole('button', { name: 'Record return' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.getByText('QA supplier credit', { exact: true }).count(), 1);
  assert.equal(await page.getByText('Supplier credit · non-cash', { exact: true }).count() > 0, true);
  await openModule(page, 'Finance', 'Finance & Accounting');
  await page.getByRole('heading', { name: 'Finance & Accounting', exact: true }).waitFor();
  assert.equal(await page.getByText('Non-cash credit', { exact: true }).count() > 0, true);
  await page.close();
});

await check(results, 'profile saves update personal and business identity', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'System', 'My Profile');
  await page.getByRole('heading', { name: 'My Profile', exact: true }).waitFor();
  await page.getByLabel('Full name', { exact: true }).fill('Ahmed Khan QA');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  assert.match(await page.locator('.account-button').innerText(), /Ahmed Khan QA/);
  await openModule(page, 'System', 'Business Profile');
  await page.getByRole('heading', { name: 'Business Profile', exact: true }).waitFor();
  await page.getByLabel('Business name', { exact: true }).fill('City Care Pharmacy QA');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  assert.match(await page.locator('.topbar-brand').innerText(), /City Care Pharmacy QA/);
  await page.close();
});

await check(results, 'prescription references no longer require pharmacist verification', async () => {
  const page = await newPage(browser, errors);
  await loadDemo(page);
  await openModule(page, 'Customers', 'Prescription References');
  await page.getByRole('heading', { name: 'Prescription References', exact: true }).waitFor();
  assert.equal(await page.getByText(/verified by a pharmacist/i).count(), 0);
  await page.getByRole('button', { name: 'Mark reviewed', exact: true }).first().click();
  await page.getByText('Prescription reference marked reviewed.', { exact: true }).waitFor();
  await page.close();
});

await finish(browser, results, errors);
