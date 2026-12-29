import { describe, expect, it } from 'vitest';
import {
  addCustomerPayment,
  allocateBatches,
  assertDemoLoadAllowed,
  availableCustomerCredit,
  calculateCart,
  cashFlowEntries,
  clearBusinessRecords,
  convertQuantity,
  createDemoState,
  customerReceivables,
  dashboardMetrics,
  deriveStockMovements,
  exportSession,
  filterSessionByDate,
  importSession,
  initialState,
  inventoryValue,
  loadDemoData,
  offsetISO,
  profitAndLoss,
  purchaseBalance,
  purchaseReceivedTotal,
  purchaseRemainingQuantity,
  purchaseTotal,
  removeDemoData,
  resetApplication,
  returnableQuantity,
  returnedQuantityForItem,
  roundMoney,
  saleCOGS,
  salePaymentLabel,
  saleReturnAmounts,
  saleRevenue,
  stockForMedicine,
  validatePaymentAllocations,
} from './domain';
import type { AppState, Batch, Customer, Medicine, Purchase, ReturnRecord, Sale } from './types';

const medicine: Medicine = {
  id: 'med-1', name: 'Test Medicine', genericName: 'Test Generic', brand: 'Test', manufacturer: 'Test', category: 'Test',
  dosageForm: 'Tablets', strength: '500mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '123', sku: 'TEST',
  purchasePrice: 10, retailPrice: 20, wholesalePrice: 15, taxRate: 0, prescriptionRequired: false,
  storageRequirements: '', minimumStock: 5, description: '',
};

function batch(id: string, expiryDate: string, receivedDate: string, quantity = 10): Batch {
  return { id, medicineId: medicine.id, branchId: 'branch-1', batchNumber: id, expiryDate, manufacturingDate: '', quantity, purchasePrice: 10, supplierId: '', receivedDate, status: 'active' };
}

function saleFixture(): Sale {
  return {
    id: 'sale-test', invoiceNumber: 'INV-TEST', branchId: 'branch-1', customerId: 'customer-test',
    items: [{ medicineId: medicine.id, batchId: 'batch-test', quantity: 2, unitPrice: 100, costPrice: 40, unit: 'strip' }],
    subtotal: 200, discount: 20, tax: 9, total: 189, paymentMethod: 'Cash', cashierId: 'owner-test',
    createdAt: new Date().toISOString(),
  };
}

function purchaseFixture(): Purchase {
  return {
    id: 'purchase-test', poNumber: 'PO-TEST', supplierId: 'demo-supplier-searle', branchId: 'demo-branch-main',
    status: 'partial', paidAmount: 100, createdAt: new Date().toISOString(),
    items: [
      { medicineId: 'demo-med-panadol', batchNumber: 'RECEIPT-A', expiryDate: offsetISO(365), quantity: 10, unitCost: 100, receivedQuantity: 4, batchId: 'batch-a' },
      { medicineId: 'demo-med-brufen', batchNumber: 'PENDING', expiryDate: offsetISO(365), quantity: 5, unitCost: 50 },
    ],
    receipts: [{ id: 'receipt-a', purchaseItemIndex: 0, batchId: 'batch-a', quantity: 4, unitCost: 100, receivedAt: new Date().toISOString() }],
  };
}

describe('Pharma360 domain rules', () => {
  it('starts empty and does not auto-load demo data', () => {
    expect(initialState.business).toBeNull();
    expect(initialState.owner).toBeNull();
    for (const key of ['branches', 'medicines', 'batches', 'suppliers', 'customers', 'sales', 'purchases', 'returns', 'financeEntries', 'employees', 'prescriptions', 'stockMovements', 'heldBills'] as const) expect(initialState[key]).toHaveLength(0);
    expect(initialState.demoDataLoaded).toBe(false);
  });

  it('calculates subtotal, discount, tax and total', () => {
    expect(calculateCart([{ unitPrice: 100, quantity: 2 }], 10, 5)).toEqual({ subtotal: 200, discount: 20, tax: 9, total: 189 });
    expect(calculateCart([{ unitPrice: 100, quantity: 1 }], 150, -5)).toEqual({ subtotal: 100, discount: 100, tax: 0, total: 0 });
    expect(() => calculateCart([{ unitPrice: -1, quantity: 1 }])).toThrow('non-negative');
  });

  it('converts validated pack and base units', () => {
    expect(convertQuantity(medicine, 2, 'box', 'strip')).toBe(200);
    expect(convertQuantity(medicine, 200, 'strip', 'box')).toBe(2);
    expect(() => convertQuantity(medicine, 1, 'bottle', 'strip')).toThrow();
  });

  it('allocates FEFO by earliest expiry without merging batches', () => {
    const batches = [batch('later', '2099-12-01', '2026-01-01'), batch('earlier', '2098-12-01', '2026-02-01')];
    const allocations = allocateBatches(batches, medicine.id, 'branch-1', 12, 'FEFO');
    expect(allocations.map((allocation) => allocation.batch.id)).toEqual(['earlier', 'later']);
    expect(allocations.map((allocation) => allocation.quantity)).toEqual([10, 2]);
    expect(batches).toHaveLength(2);
  });

  it('allocates FIFO by received date and rejects insufficient stock', () => {
    const batches = [batch('new', '2099-01-01', '2026-03-01'), batch('old', '2099-06-01', '2026-01-01')];
    expect(allocateBatches(batches, medicine.id, 'branch-1', 1, 'FIFO')[0].batch.id).toBe('old');
    expect(() => allocateBatches(batches, medicine.id, 'branch-1', 100, 'FEFO')).toThrow('Insufficient');
  });

  it('tracks partial receipts and leaves untouched lines open', () => {
    const purchase = purchaseFixture();
    expect(purchaseRemainingQuantity(purchase, 0)).toBe(6);
    expect(purchaseRemainingQuantity(purchase, 1)).toBe(5);
    expect(purchaseReceivedTotal(purchase)).toBe(400);
    expect(purchaseBalance(purchase)).toBe(300);

    const secondReceipt: Purchase = {
      ...purchase,
      items: [{ ...purchase.items[0], receivedQuantity: 7, batchId: 'batch-b' }, purchase.items[1]],
      receipts: [...purchase.receipts!, { id: 'receipt-b', purchaseItemIndex: 0, batchId: 'batch-b', quantity: 3, unitCost: 110, receivedAt: new Date().toISOString() }],
    };
    expect(purchaseRemainingQuantity(secondReceipt, 0)).toBe(3);
    expect(purchaseReceivedTotal(secondReceipt)).toBe(730);
    expect(purchaseBalance(secondReceipt)).toBe(630);
  });

  it('calculates proportional sales-return revenue, tax and COGS', () => {
    const sale = saleFixture();
    const amounts = saleReturnAmounts(sale, sale.items[0], 1);
    expect(amounts).toEqual({ revenueAdjustment: 90, cogsAdjustment: 40, taxAdjustment: 4.5, refundAmount: 94.5 });
    expect(() => saleReturnAmounts(sale, sale.items[0], 2, 1)).toThrow('unreturned');
  });

  it('prevents returning more than the unreturned original quantity', () => {
    const sale = saleFixture();
    const returnRecord: ReturnRecord = {
      id: 'return-test', type: 'sales', referenceId: sale.id, branchId: sale.branchId,
      items: [{ medicineId: medicine.id, batchId: 'batch-test', quantity: 1, unitPrice: 100, costPrice: 40, referenceItemIndex: 0 }],
      reason: 'Test return', refundAmount: 94.5, revenueAdjustment: 90, cogsAdjustment: 40, taxAdjustment: 4.5,
      createdAt: new Date().toISOString(),
    };
    const state: AppState = { ...initialState, sales: [sale], returns: [returnRecord] };
    expect(returnedQuantityForItem(state, 'sales', sale.id, 0)).toBe(1);
    expect(returnableQuantity(state, 'sales', sale.id, 0)).toBe(1);
    const fullyReturned = { ...state, returns: [...state.returns, { ...returnRecord, id: 'return-test-2' }] };
    expect(returnableQuantity(fullyReturned, 'sales', sale.id, 0)).toBe(0);
  });

  it('computes dashboard values from actual demo records', () => {
    const state = createDemoState();
    const metrics = dashboardMetrics(state);
    expect(metrics.todayInvoices).toBeGreaterThan(0);
    expect(metrics.todaySales).toBeGreaterThan(0);
    expect(metrics.totalSales).toBe(profitAndLoss(state).revenue);
    expect(metrics.totalPurchases).toBe(state.purchases.reduce((sum, purchase) => sum + purchaseTotal(purchase), 0));
    expect(metrics.purchaseTrend).toHaveLength(30);
    expect(metrics.lowStock).toBeGreaterThan(0);
    expect(metrics.nearExpiry).toBeGreaterThan(0);
    expect(metrics.expired).toBeGreaterThan(0);
  });

  it('excludes expired batches from sellable stock and valuation but keeps review count', () => {
    const expired = batch('expired', offsetISO(-1), offsetISO(-30), 20);
    const current = batch('current', offsetISO(30), offsetISO(-2), 10);
    expect(stockForMedicine([expired, current], medicine.id)).toBe(10);
    expect(inventoryValue([expired, current])).toBe(100);
    const metrics = dashboardMetrics({ ...initialState, medicines: [medicine], batches: [expired, current] });
    expect(metrics.totalUnits).toBe(10);
    expect(metrics.inventoryValue).toBe(100);
    expect(metrics.expired).toBe(1);
  });

  it('keeps demo and genuine sessions separate and removes only demo records', () => {
    const genuine: AppState = {
      ...initialState,
      business: { ...createDemoState().business!, id: 'genuine-business', demo: false, name: 'Genuine Pharmacy' },
      owner: { ...createDemoState().owner!, id: 'genuine-owner', demo: false },
      medicines: [{ ...medicine, id: 'genuine-med', demo: false }],
      heldBills: [{ id: 'genuine-held', items: [], discountPct: 0, taxPct: 0, paymentMethod: 'Cash', createdAt: new Date().toISOString() }],
      auditLog: [{ id: 'genuine-audit', action: 'Genuine action', detail: 'Keep this entry', createdAt: new Date().toISOString() }],
    };
    expect(() => loadDemoData(genuine)).toThrow(/cannot be mixed/);
    expect(() => assertDemoLoadAllowed(genuine)).toThrow(/cannot be mixed/);
    const removedGenuine = removeDemoData(genuine);
    expect(removedGenuine.business?.name).toBe('Genuine Pharmacy');
    expect(removedGenuine.medicines.map((entry) => entry.id)).toEqual(['genuine-med']);
    expect(removedGenuine.heldBills.map((entry) => entry.id)).toEqual(['genuine-held']);
    const removedDemo = removeDemoData(createDemoState());
    expect(removedDemo.business).toBeNull();
    expect(removedDemo.medicines).toHaveLength(0);
    expect(removedDemo.sales).toHaveLength(0);
    expect(removedDemo.stockMovements).toHaveLength(0);
  });

  it('keeps supplier payments and purchase credits out of operating expenses', () => {
    const state = createDemoState();
    const pl = profitAndLoss(state);
    const withPayment: AppState = { ...state, financeEntries: [...state.financeEntries, { id: 'payment-test', type: 'expense', category: 'Supplier payment', description: 'Test', amount: 500, date: '2026-12-01', branchId: 'demo-branch-main' }] };
    expect(profitAndLoss(withPayment).expenses).toBe(pl.expenses);
    const withCredit: AppState = { ...state, financeEntries: [...state.financeEntries, { id: 'credit-test', type: 'income', category: 'Purchase return', description: 'Test credit', amount: 500, date: '2026-12-01', branchId: 'demo-branch-main', returnId: 'purchase-return-test', nonCash: true }] };
    expect(profitAndLoss(withCredit).otherIncome).toBe(pl.otherIncome);
    expect(cashFlowEntries(withCredit.financeEntries).some((entry) => entry.id === 'credit-test')).toBe(false);
  });

  it('applies demo sales-return adjustments to revenue and COGS once', () => {
    const state = createDemoState();
    const pl = profitAndLoss(state);
    const grossRevenue = state.sales.reduce((sum, sale) => sum + saleRevenue(sale), 0);
    const grossCogs = state.sales.reduce((sum, sale) => sum + saleCOGS(sale), 0);
    expect(pl.revenue).toBe(roundMoney(grossRevenue - 145));
    expect(pl.cogs).toBe(roundMoney(grossCogs - 95));
    expect(profitAndLoss({ ...state, sales: [] }).revenue).toBe(0);
  });

  it('filters returns with their original sale period', () => {
    const state = createDemoState();
    const filtered = filterSessionByDate({ ...state, sales: [] });
    expect(filtered.returns.filter((record) => record.type === 'sales')).toHaveLength(0);
    expect(profitAndLoss(filtered).revenue).toBe(0);
  });

  it('exports and imports receipts, non-cash entries and session activity', () => {
    const state = createDemoState();
    const withNewFields: AppState = {
      ...state,
      purchases: [...state.purchases, { ...purchaseFixture(), demo: true }],
      financeEntries: [...state.financeEntries, { id: 'non-cash-test', demo: true, type: 'income', category: 'Purchase return', description: 'Non-cash credit', amount: 100, date: '2026-12-01', branchId: 'demo-branch-main', returnId: 'purchase-return-test', nonCash: true }],
      heldBills: [{ id: 'held-test', demo: true, items: [], discountPct: 0, taxPct: 0, paymentMethod: 'Cash', createdAt: new Date().toISOString() }],
      auditLog: [{ id: 'audit-test', action: 'Test action', detail: 'Preserve me', createdAt: new Date().toISOString() }],
    };
    const imported = importSession(exportSession(withNewFields));
    expect(imported.business?.name).toBe(state.business?.name);
    expect(imported.medicines).toHaveLength(state.medicines.length);
    expect(imported.purchases.find((purchase) => purchase.id === 'purchase-test')?.receipts).toHaveLength(1);
    expect(imported.financeEntries.find((entry) => entry.id === 'non-cash-test')?.nonCash).toBe(true);
    expect(imported.heldBills.map((entry) => entry.id)).toContain('held-test');
    expect(imported.auditLog.map((entry) => entry.id)).toContain('audit-test');
  });

  it('rejects malformed imports and merges partial settings with defaults', () => {
    expect(() => importSession('not json')).toThrow('valid JSON');
    expect(() => importSession(JSON.stringify({ state: { sales: {} } }))).toThrow('Invalid sales');
    const payload = JSON.parse(exportSession(createDemoState()));
    payload.state.batches[0].quantity = -5;
    expect(() => importSession(JSON.stringify(payload))).toThrow('quantity');
    const partial = importSession(JSON.stringify({ state: { ...initialState, settings: { currency: 'USD' } } }));
    expect(partial.settings.currency).toBe('USD');
    expect(partial.settings.issueStrategy).toBe('FEFO');
  });

  it('clears all session data while preserving preferences until reset', () => {
    const state = { ...createDemoState(), settings: { ...createDemoState().settings, currency: 'USD' } };
    const cleared = clearBusinessRecords(state);
    expect(cleared.business).toBeNull();
    expect(cleared.owner).toBeNull();
    expect(cleared.sales).toHaveLength(0);
    expect(cleared.medicines).toHaveLength(0);
    expect(cleared.auditLog).toHaveLength(0);
    expect(cleared.settings.currency).toBe('USD');
    const reset = resetApplication();
    expect(reset.business).toBeNull();
    expect(reset.owner).toBeNull();
    expect(reset.settings.currency).toBe('PKR');
    expect(reset.demoDataLoaded).toBe(false);
  });

  it('loads demo data idempotently without duplicate records', () => {
    const once = loadDemoData(initialState);
    const twice = loadDemoData(once);
    expect(twice.medicines).toHaveLength(once.medicines.length);
    expect(twice.sales).toHaveLength(once.sales.length);
    expect(new Set(twice.medicines.map((entry) => entry.id)).size).toBe(twice.medicines.length);
    expect(new Set(twice.sales.map((entry) => entry.id)).size).toBe(twice.sales.length);
  });

  it('removes only flagged demo records when genuine records are present', () => {
    const demo = createDemoState();
    const genuineMedicine = { ...medicine, id: 'genuine-med', demo: false };
    const mixed: AppState = {
      ...demo,
      business: { ...demo.business!, id: 'genuine-business', demo: false, name: 'Genuine Pharmacy' },
      medicines: [...demo.medicines, genuineMedicine],
    };
    const result = removeDemoData(mixed);
    expect(result.business?.name).toBe('Genuine Pharmacy');
    expect(result.medicines.map((entry) => entry.id)).toEqual(['genuine-med']);
    expect(result.sales).toHaveLength(0);
  });

  it('validates exact split payments and customer credit limits', () => {
    const customer: Customer = { id: 'customer-test', name: 'Test Customer', phone: '', email: '', address: '', creditLimit: 500 };
    const split = [{ method: 'Cash' as const, amount: 100 }, { method: 'Card' as const, amount: 89 }];
    expect(validatePaymentAllocations(189, split, customer, 500)).toEqual(split);
    expect(salePaymentLabel({ ...saleFixture(), payments: split }, 'USD')).toContain('USD 100');
    expect(() => validatePaymentAllocations(189, [{ method: 'Cash', amount: 100 }], customer, 500)).toThrow(/add up exactly/);
    expect(() => validatePaymentAllocations(100, [{ method: 'Credit', amount: 100 }], customer, 50)).toThrow(/available limit/);
    expect(() => validatePaymentAllocations(100, [{ method: 'Credit', amount: 100 }], undefined, 100)).toThrow(/registered customer/);
  });

  it('tracks customer credit, collections and explicit credit refunds', () => {
    const customer: Customer = { id: 'customer-test', name: 'Test Customer', phone: '', email: '', address: '', creditLimit: 500 };
    const creditSale: Sale = { ...saleFixture(), id: 'credit-sale', paymentMethod: 'Credit', payments: [{ method: 'Credit', amount: 189 }] };
    const state: AppState = { ...initialState, customers: [customer], sales: [creditSale] };
    expect(customerReceivables(state, customer.id)).toBe(189);
    expect(availableCustomerCredit(state, customer.id)).toBe(311);
    const paid = addCustomerPayment(state, customer.id, 50, 'branch-1', 'Cash');
    expect(customerReceivables(paid, customer.id)).toBe(139);
    expect(paid.financeEntries[0]).toMatchObject({ category: 'Customer payment', paymentMethod: 'Cash', nonCash: false });
    expect(() => addCustomerPayment(paid, customer.id, 200, 'branch-1', 'Cash')).toThrow(/cannot exceed/);
    const creditRefund: ReturnRecord = {
      id: 'credit-refund', type: 'sales', referenceId: creditSale.id, branchId: creditSale.branchId,
      items: [{ medicineId: medicine.id, batchId: 'batch-test', quantity: 1, unitPrice: 100, costPrice: 40, referenceItemIndex: 0 }],
      reason: 'Credit refund', refundAmount: 39, refundMethod: 'Credit', createdAt: new Date().toISOString(),
    };
    expect(customerReceivables({ ...paid, returns: [creditRefund] }, customer.id)).toBe(100);
  });

  it('reconciles reconstructed demo stock movements to each batch quantity', () => {
    const state = createDemoState();
    expect(state.stockMovements.length).toBeGreaterThan(0);
    for (const batch of state.batches) {
      const net = state.stockMovements.filter((movement) => movement.batchId === batch.id).reduce((sum, movement) => sum + movement.quantity, 0);
      expect(roundMoney(net)).toBe(batch.quantity);
    }
    const imported = importSession(JSON.stringify({ state: { ...initialState, batches: [batch('legacy', offsetISO(30), offsetISO(-2), 7)] } }));
    expect(imported.stockMovements.some((movement) => movement.type === 'opening')).toBe(true);
    expect(deriveStockMovements(imported)).toHaveLength(imported.stockMovements.length);
  });

  it('rejects malformed payment, credit-limit and stock-movement imports', () => {
    const paymentPayload = JSON.parse(exportSession(createDemoState()));
    paymentPayload.state.sales[0].payments = [{ method: 'Cash', amount: 1 }];
    expect(() => importSession(JSON.stringify(paymentPayload))).toThrow(/payments total/);
    const creditPayload = JSON.parse(exportSession(createDemoState()));
    creditPayload.state.customers[0].creditLimit = -1;
    expect(() => importSession(JSON.stringify(creditPayload))).toThrow(/creditLimit/);
    const movementPayload = JSON.parse(exportSession(createDemoState()));
    movementPayload.state.stockMovements[0].quantity = 'invalid';
    expect(() => importSession(JSON.stringify(movementPayload))).toThrow(/quantity/);
  });
});
