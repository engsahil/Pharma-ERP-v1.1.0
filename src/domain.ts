import type {
  AppNotification,
  AppState,
  Batch,
  Business,
  Customer,
  DashboardMetrics,
  Employee,
  FinanceEntry,
  HeldBill,
  Medicine,
  Owner,
  PaymentAllocation,
  PaymentMethod,
  Prescription,
  Purchase,
  ReturnRecord,
  Sale,
  SaleItem,
  Settings,
  StockMovement,
  Supplier,
} from './types';

export const DEFAULT_SETTINGS: Settings = {
  currency: 'PKR',
  financialYearStart: 'July',
  expiryWarningDays: 90,
  issueStrategy: 'FEFO',
  defaultTaxRate: 0,
  notificationPreferences: { lowStock: true, expiry: true, purchases: true, payments: true },
};

export const initialState: AppState = {
  business: null,
  owner: null,
  branches: [],
  medicines: [],
  batches: [],
  suppliers: [],
  customers: [],
  sales: [],
  purchases: [],
  returns: [],
  financeEntries: [],
  employees: [],
  prescriptions: [],
  stockMovements: [],
  notifications: [],
  heldBills: [],
  auditLog: [],
  settings: DEFAULT_SETTINGS,
  demoDataLoaded: false,
};

export function uid(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isoDate(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function todayISO(): string {
  return isoDate(new Date());
}

export function offsetISO(days: number, from: Date = new Date()): string {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

export function offsetDateTime(days: number, hours = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(date.getHours() + hours);
  return date.toISOString();
}

export function daysUntil(dateString: string, from: Date = new Date()): number {
  const target = Date.parse(`${dateString}T00:00:00Z`);
  const current = Date.parse(`${isoDate(from)}T00:00:00Z`);
  return Math.round((target - current) / 86_400_000);
}

export function isToday(dateTime: string): boolean {
  return isoDate(new Date(dateTime)) === todayISO();
}

export function formatDate(dateString: string): string {
  if (!dateString) return '—';
  const date = new Date(dateString.length === 10 ? `${dateString}T00:00:00` : dateString);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatMoney(value: number, currency = 'PKR'): string {
  return `${currency} ${roundMoney(value).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
}

export function saleRevenue(sale: Sale): number {
  return roundMoney(sale.subtotal - sale.discount);
}

export function saleCOGS(sale: Sale): number {
  return sale.items.reduce((sum, item) => sum + item.costPrice * item.quantity, 0);
}

export function saleGrossProfit(sale: Sale): number {
  return roundMoney(saleRevenue(sale) - saleCOGS(sale));
}

export function salePayments(sale: Sale): PaymentAllocation[] {
  if (sale.payments?.length) return sale.payments.map((payment) => ({ ...payment }));
  return [{ method: sale.paymentMethod, amount: sale.total }];
}

export function salePaymentLabel(sale: Sale, currency = 'PKR'): string {
  const payments = salePayments(sale);
  if (payments.length > 1) return `Split: ${payments.map((payment) => `${payment.method} ${formatMoney(payment.amount, currency)}`).join(' + ')}`;
  return payments[0]?.method || sale.paymentMethod;
}

export function customerReceivables(state: AppState, customerId?: string): number {
  const creditSales = state.sales
    .filter((sale) => !customerId || sale.customerId === customerId)
    .reduce((sum, sale) => sum + salePayments(sale).filter((payment) => payment.method === 'Credit').reduce((lineSum, payment) => lineSum + payment.amount, 0), 0);
  const received = state.financeEntries
    .filter((entry) => entry.category === 'Customer payment' && !entry.nonCash && (!customerId || entry.customerId === customerId))
    .reduce((sum, entry) => sum + entry.amount, 0);
  const creditRefunds = state.returns
    .filter((record) => record.type === 'sales' && record.refundMethod === 'Credit' && (!customerId || state.sales.find((sale) => sale.id === record.referenceId)?.customerId === customerId))
    .reduce((sum, record) => sum + record.refundAmount, 0);
  return roundMoney(Math.max(0, creditSales - received - creditRefunds));
}

export function availableCustomerCredit(state: AppState, customerId: string): number {
  const customer = state.customers.find((entry) => entry.id === customerId);
  if (!customer) return 0;
  const limit = customer.creditLimit ?? 0;
  if (!Number.isFinite(limit) || limit <= 0) return 0;
  return roundMoney(Math.max(0, limit - customerReceivables(state, customerId)));
}

/** Validate and normalize the exact tender split for a sale. */
export function validatePaymentAllocations(
  total: number,
  allocations: PaymentAllocation[],
  customer?: Customer,
  creditAvailable = 0,
  currency = 'PKR',
): PaymentAllocation[] {
  if (!Number.isFinite(total) || total < 0) throw new Error('Sale total must be a valid non-negative amount.');
  if (!Array.isArray(allocations)) throw new Error('Payment allocations must be a list.');
  const methods: PaymentMethod[] = ['Cash', 'Card', 'Bank transfer', 'Credit'];
  const normalized = allocations.map((allocation, index) => {
    if (!allocation || !methods.includes(allocation.method)) throw new Error(`Payment method ${index + 1} is invalid.`);
    if (!Number.isFinite(allocation.amount) || allocation.amount < 0) throw new Error(`Payment amount ${index + 1} must be non-negative.`);
    return { method: allocation.method, amount: roundMoney(allocation.amount) };
  });
  if (total === 0) {
    if (normalized.some((allocation) => allocation.amount !== 0)) throw new Error('A zero-total sale cannot have a positive payment allocation.');
    return [];
  }
  if (!normalized.length || normalized.some((allocation) => allocation.amount <= 0)) throw new Error('Every payment allocation must be greater than zero.');
  const allocated = roundMoney(normalized.reduce((sum, allocation) => sum + allocation.amount, 0));
  if (Math.abs(allocated - total) > 0.001) throw new Error(`Payment allocations must add up exactly to ${formatMoney(total, currency)}.`);
  const creditAmount = roundMoney(normalized.filter((allocation) => allocation.method === 'Credit').reduce((sum, allocation) => sum + allocation.amount, 0));
  if (creditAmount > 0) {
    if (!customer) throw new Error('Select a registered customer before using customer credit.');
    const limit = customer.creditLimit ?? 0;
    if (!Number.isFinite(limit) || limit <= 0) throw new Error('This customer has no credit limit. Set one in Customers first.');
    if (creditAmount > creditAvailable + 0.001) throw new Error(`Credit allocation exceeds the available limit of ${formatMoney(creditAvailable, currency)}.`);
  }
  return normalized;
}

/** Record an actual cash/card/bank collection against a customer's credit balance. */
export function addCustomerPayment(
  state: AppState,
  customerId: string,
  amount: number,
  branchId: string,
  paymentMethod: PaymentMethod,
): AppState {
  const customer = state.customers.find((entry) => entry.id === customerId);
  if (!customer) throw new Error('Select a registered customer.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Payment amount must be greater than zero.');
  if (!branchId) throw new Error('Select a branch for the payment.');
  if (paymentMethod === 'Credit') throw new Error('Customer credit cannot be used to collect its own receivable.');
  const receivable = customerReceivables(state, customerId);
  if (amount > receivable + 0.001) throw new Error(`Payment cannot exceed the outstanding credit of ${formatMoney(receivable, state.settings.currency)}.`);
  const entry: FinanceEntry = {
    id: uid('finance'), demo: Boolean(state.demoDataLoaded || state.business?.demo || state.owner?.demo), type: 'income', category: 'Customer payment',
    description: `Credit payment from ${customer.name}`, amount: roundMoney(amount), date: todayISO(), branchId,
    customerId, paymentMethod, nonCash: false,
  };
  return { ...state, financeEntries: [...state.financeEntries, entry] };
}

export function makeStockMovement(input: Omit<StockMovement, 'id' | 'createdAt'> & { createdAt?: string }): StockMovement {
  return { ...input, id: uid('movement'), createdAt: input.createdAt || new Date().toISOString() };
}

/**
 * Reconstruct a ledger for older imported sessions. Opening rows are explicit:
 * they are not presented as historical supplier receipts that were not recorded.
 */
export function deriveStockMovements(state: AppState): StockMovement[] {
  const movements: StockMovement[] = [];
  const add = (movement: Omit<StockMovement, 'id'>) => { movements.push({ ...movement, id: `derived-${movements.length + 1}-${movement.referenceId || movement.batchId || 'stock'}` }); };
  const salesForBatch = (batchId: string) => state.sales.flatMap((sale) => sale.items.map((item, index) => ({ sale, item, index })).filter(({ item }) => item.batchId === batchId));
  const returnsForBatch = (batchId: string) => state.returns.flatMap((record) => record.items.map((item, index) => ({ record, item, index })).filter(({ item }) => item.batchId === batchId));

  state.batches.forEach((batch) => {
    const sold = salesForBatch(batch.id).reduce((sum, entry) => sum + entry.item.quantity, 0);
    const returnedToCustomer = returnsForBatch(batch.id).filter(({ record }) => record.type === 'sales').reduce((sum, entry) => sum + entry.item.quantity, 0);
    const returnedToSupplier = returnsForBatch(batch.id).filter(({ record }) => record.type === 'purchase').reduce((sum, entry) => sum + entry.item.quantity, 0);
    const openingQuantity = roundMoney(Math.max(0, batch.quantity + sold + returnedToSupplier - returnedToCustomer));
    add({
      demo: batch.demo, medicineId: batch.medicineId, batchId: batch.id, branchId: batch.branchId,
      type: 'opening', quantity: openingQuantity, referenceId: batch.id,
      reason: 'Opening balance reconstructed from imported records', createdAt: batch.receivedDate,
    });
    salesForBatch(batch.id).forEach(({ sale, item, index }) => add({
      demo: sale.demo, medicineId: item.medicineId, batchId: batch.id, branchId: sale.branchId,
      type: 'sale', quantity: -item.quantity, referenceId: sale.id, reason: sale.invoiceNumber,
      createdAt: sale.createdAt,
    }));
    returnsForBatch(batch.id).forEach(({ record, item, index }) => add({
      demo: record.demo, medicineId: item.medicineId, batchId: batch.id, branchId: record.branchId,
      type: record.type === 'sales' ? 'sales-return' : 'purchase-return',
      quantity: record.type === 'sales' ? item.quantity : -item.quantity,
      referenceId: record.id, reason: record.reason, createdAt: record.createdAt,
    }));
    if (batch.status !== 'active') add({
      demo: batch.demo, medicineId: batch.medicineId, batchId: batch.id, branchId: batch.branchId,
      type: 'segregation', quantity: 0, referenceId: batch.id, reason: `Batch status: ${batch.status}`,
      createdAt: batch.receivedDate,
    });
  });

  // Preserve transactions whose old records did not identify a batch.
  state.sales.forEach((sale) => sale.items.forEach((item, index) => {
    if (item.batchId) return;
    add({ demo: sale.demo, medicineId: item.medicineId, branchId: sale.branchId, type: 'sale', quantity: -item.quantity, referenceId: sale.id, reason: sale.invoiceNumber, createdAt: sale.createdAt });
  }));
  state.returns.forEach((record) => record.items.forEach((item, index) => {
    if (item.batchId) return;
    add({ demo: record.demo, medicineId: item.medicineId, branchId: record.branchId, type: record.type === 'sales' ? 'sales-return' : 'purchase-return', quantity: record.type === 'sales' ? item.quantity : -item.quantity, referenceId: record.id, reason: record.reason, createdAt: record.createdAt });
  }));
  return movements.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function purchaseSubtotal(purchase: Purchase): number {
  return roundMoney(purchase.items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0));
}

export function purchaseTotal(purchase: Purchase): number {
  return purchaseSubtotal(purchase);
}

export function receivedQuantityForPurchaseItem(purchase: Purchase, itemIndex: number): number {
  const item = purchase.items[itemIndex];
  if (!item) return 0;
  if (item.receivedQuantity !== undefined) return item.receivedQuantity;
  const receipts = purchase.receipts?.filter((receipt) => receipt.purchaseItemIndex === itemIndex) || [];
  if (purchase.receipts) return receipts.reduce((sum, receipt) => sum + receipt.quantity, 0);
  // Backward compatibility for exported session records without receipt fields.
  return purchase.status === 'received' ? item.quantity : 0;
}

/** Value actually received, preserving the cost of each individual receipt. */
export function purchaseReceivedTotal(purchase: Purchase): number {
  const receivedSubtotal = purchase.items.reduce((sum, item, itemIndex) => {
    const receipts = purchase.receipts?.filter((receipt) => receipt.purchaseItemIndex === itemIndex) || [];
    if (receipts.length) {
      return sum + receipts.reduce((receiptSum, receipt) => receiptSum + receipt.quantity * receipt.unitCost, 0);
    }
    return sum + receivedQuantityForPurchaseItem(purchase, itemIndex) * item.unitCost;
  }, 0);
  return roundMoney(receivedSubtotal);
}

export function purchaseRemainingQuantity(purchase: Purchase, itemIndex: number): number {
  const item = purchase.items[itemIndex];
  if (!item) return 0;
  return roundMoney(Math.max(0, item.quantity - receivedQuantityForPurchaseItem(purchase, itemIndex)));
}

export function saleReturnAmounts(sale: Sale, item: SaleItem, quantity: number, alreadyReturned = 0): {
  revenueAdjustment: number;
  cogsAdjustment: number;
  taxAdjustment: number;
  refundAmount: number;
} {
  const remaining = item.quantity - alreadyReturned;
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(remaining) || quantity > remaining) {
    throw new Error('Return quantity must be positive and no more than the unreturned original item quantity.');
  }
  if (!Number.isFinite(item.unitPrice) || !Number.isFinite(item.costPrice) || item.unitPrice < 0 || item.costPrice < 0 || item.quantity <= 0) {
    throw new Error('The original sale item has invalid price or quantity data.');
  }
  if (![sale.subtotal, sale.discount, sale.tax].every(Number.isFinite) || sale.subtotal < 0 || sale.discount < 0 || sale.tax < 0 || sale.discount > sale.subtotal) {
    throw new Error('The original sale has invalid subtotal, discount or tax data.');
  }
  const itemGross = item.unitPrice * item.quantity;
  const discountShare = sale.subtotal > 0 ? sale.discount * itemGross / sale.subtotal : 0;
  const netItemRevenue = Math.max(0, itemGross - discountShare);
  const revenueAdjustment = roundMoney(netItemRevenue * quantity / item.quantity);
  const taxable = Math.max(0, sale.subtotal - sale.discount);
  const taxAdjustment = taxable > 0 ? roundMoney(sale.tax * revenueAdjustment / taxable) : 0;
  return {
    revenueAdjustment,
    cogsAdjustment: roundMoney(item.costPrice * quantity),
    taxAdjustment,
    refundAmount: roundMoney(revenueAdjustment + taxAdjustment),
  };
}

export function stockForMedicine(
  batches: Batch[],
  medicineId: string,
  branchId?: string,
): number {
  return batches
    .filter((batch) =>
      batch.medicineId === medicineId &&
      batch.status === 'active' &&
      daysUntil(batch.expiryDate) >= 0 &&
      (!branchId || batch.branchId === branchId))
    .reduce((sum, batch) => sum + batch.quantity, 0);
}

export function inventoryValue(batches: Batch[]): number {
  return roundMoney(batches
    .filter((batch) => batch.status === 'active' && daysUntil(batch.expiryDate) >= 0)
    .reduce((sum, batch) => sum + batch.quantity * batch.purchasePrice, 0));
}

export function supplierPayables(purchases: Purchase[]): number {
  return roundMoney(purchases
    .filter((purchase) => purchase.status !== 'pending')
    .reduce((sum, purchase) => sum + Math.max(0, purchaseReceivedTotal(purchase) - purchase.paidAmount - (purchase.creditAmount || 0)), 0));
}

export function purchaseBalance(purchase: Purchase): number {
  if (purchase.status === 'pending') return 0;
  return roundMoney(Math.max(0, purchaseReceivedTotal(purchase) - purchase.paidAmount - (purchase.creditAmount || 0)));
}

/** Quantity already returned against one original sale or purchase line. */
export function returnedQuantityForItem(
  state: AppState,
  type: 'sales' | 'purchase',
  referenceId: string,
  itemIndex: number,
): number {
  const reference = type === 'sales'
    ? state.sales.find((sale) => sale.id === referenceId)
    : state.purchases.find((purchase) => purchase.id === referenceId);
  const originalItem = reference?.items[itemIndex];
  if (!originalItem) return 0;
  const sameMedicineLines = reference.items.filter((item) => item.medicineId === originalItem.medicineId);
  let total = 0;
  state.returns
    .filter((record) => record.type === type && record.referenceId === referenceId)
    .forEach((record) => {
      record.items.forEach((item) => {
        // New records carry the exact original line index. The fallback keeps
        // older exported returns usable when that index was not present.
        const matches = item.referenceItemIndex !== undefined
          ? item.referenceItemIndex === itemIndex
          : item.medicineId === originalItem.medicineId && sameMedicineLines.length === 1 &&
            (!item.batchId || !('batchId' in originalItem) || item.batchId === originalItem.batchId);
        if (matches) total += item.quantity;
      });
    });
  return roundMoney(total);
}

/** Maximum quantity that can still be returned without repeating a prior return. */
export function returnableQuantity(
  state: AppState,
  type: 'sales' | 'purchase',
  referenceId: string,
  itemIndex: number,
): number {
  const reference = type === 'sales'
    ? state.sales.find((sale) => sale.id === referenceId)
    : state.purchases.find((purchase) => purchase.id === referenceId);
  const originalItem = reference?.items[itemIndex];
  if (!originalItem) return 0;
  const received = type === 'purchase' && reference && 'items' in reference
    ? receivedQuantityForPurchaseItem(reference as Purchase, itemIndex)
    : originalItem.quantity;
  return roundMoney(Math.max(0, Math.min(originalItem.quantity, received) - returnedQuantityForItem(state, type, referenceId, itemIndex)));
}

export function batchLabel(batch: Batch, warningDays = 90): 'Expired' | 'Near expiry' | 'In stock' {
  const days = daysUntil(batch.expiryDate);
  if (days < 0 || batch.status === 'segregated' || batch.status === 'damaged') return 'Expired';
  if (days <= warningDays) return 'Near expiry';
  return 'In stock';
}

export interface CartCalculation {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}

export function calculateCart(
  lines: { unitPrice: number; quantity: number }[],
  discountPct = 0,
  taxPct = 0,
): CartCalculation {
  if (!Array.isArray(lines) || lines.some((line) =>
    !Number.isFinite(line.unitPrice) || !Number.isFinite(line.quantity) || line.unitPrice < 0 || line.quantity < 0)) {
    throw new Error('Every cart line needs a valid non-negative price and quantity.');
  }
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));
  const safeDiscount = Number.isFinite(discountPct) ? Math.min(100, Math.max(0, discountPct)) : 0;
  const safeTax = Number.isFinite(taxPct) ? Math.min(100, Math.max(0, taxPct)) : 0;
  const discount = roundMoney(subtotal * safeDiscount / 100);
  const taxable = Math.max(0, subtotal - discount);
  const tax = roundMoney(taxable * safeTax / 100);
  return { subtotal, discount, tax, total: roundMoney(taxable + tax) };
}

export function convertQuantity(
  medicine: Medicine,
  quantity: number,
  fromUnit: string,
  toUnit: string,
): number {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than zero.');
  if (fromUnit === toUnit) return quantity;
  const baseUnits = (unit: string): number => {
    if (unit === medicine.baseUnit) return 1;
    if (unit === medicine.packUnit) return medicine.packSize;
    // A piece is a valid selling unit for tablet/capsule products.
    if (unit === 'piece' && ['tablet', 'capsule'].includes(medicine.baseUnit)) return 1;
    throw new Error(`Cannot convert ${fromUnit} to ${toUnit} for this medicine.`);
  };
  const fromFactor = baseUnits(fromUnit);
  const toFactor = baseUnits(toUnit);
  const converted = quantity * fromFactor / toFactor;
  if (!Number.isFinite(converted) || converted <= 0) throw new Error('Invalid unit conversion.');
  return roundMoney(converted);
}

export interface BatchAllocation {
  batch: Batch;
  quantity: number;
}

export function allocateBatches(
  batches: Batch[],
  medicineId: string,
  branchId: string,
  quantity: number,
  strategy: 'FEFO' | 'FIFO',
): BatchAllocation[] {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than zero.');
  const candidates = batches
    .filter((batch) =>
      batch.medicineId === medicineId &&
      batch.branchId === branchId &&
      batch.status === 'active' &&
      daysUntil(batch.expiryDate) >= 0 &&
      batch.quantity > 0)
    .sort((a, b) => strategy === 'FEFO'
      ? a.expiryDate.localeCompare(b.expiryDate) || a.receivedDate.localeCompare(b.receivedDate)
      : a.receivedDate.localeCompare(b.receivedDate) || a.expiryDate.localeCompare(b.expiryDate));
  let remaining = quantity;
  const allocations: BatchAllocation[] = [];
  for (const batch of candidates) {
    if (remaining <= 0) break;
    const allocated = Math.min(batch.quantity, remaining);
    allocations.push({ batch, quantity: allocated });
    remaining -= allocated;
  }
  if (remaining > 0) throw new Error('Insufficient unexpired stock in the selected branch.');
  return allocations;
}

export function dashboardMetrics(state: AppState): DashboardMetrics {
  const today = state.sales.filter((sale) => isToday(sale.createdAt));
  const todayPerformance = profitAndLoss({ ...state, sales: today });
  const todaySales = todayPerformance.revenue;
  const allPerformance = profitAndLoss(state);
  const totalSales = allPerformance.revenue;
  const totalPurchases = state.purchases.reduce((sum, purchase) => sum + purchaseTotal(purchase), 0);
  const grossProfit = allPerformance.grossProfit;
  // Expired stock remains visible in the review count below, but is not
  // sellable inventory and must not inflate units or valuation.
  const activeBatches = state.batches.filter((batch) => batch.status === 'active' && daysUntil(batch.expiryDate) >= 0);
  const lowStock = state.medicines.filter((medicine) =>
    stockForMedicine(state.batches, medicine.id) < medicine.minimumStock).length;
  const nearExpiry = state.batches.filter((batch) => {
    const days = daysUntil(batch.expiryDate);
    return batch.status === 'active' && days >= 0 && days <= state.settings.expiryWarningDays;
  }).length;
  const expired = state.batches.filter((batch) => daysUntil(batch.expiryDate) < 0).length;
  const pendingPurchases = state.purchases.filter((purchase) => purchase.status !== 'received').length;

  const trend = Array.from({ length: 30 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (29 - index));
    const key = isoDate(date);
    const daySales = state.sales.filter((sale) => isoDate(new Date(sale.createdAt)) === key);
    const value = profitAndLoss({ ...state, sales: daySales }).revenue;
    return { label: `${index + 1}`, value };
  });

  const purchaseTrend = Array.from({ length: 30 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (29 - index));
    const key = isoDate(date);
    const value = state.purchases
      .filter((purchase) => isoDate(new Date(purchase.createdAt)) === key)
      .reduce((sum, purchase) => sum + purchaseTotal(purchase), 0);
    return { label: `${index + 1}`, value };
  });

  const categoryTotals = new Map<string, number>();
  state.sales.forEach((sale) => sale.items.forEach((item) => {
    const medicine = state.medicines.find((entry) => entry.id === item.medicineId);
    const category = medicine?.category || 'Other';
    categoryTotals.set(category, (categoryTotals.get(category) || 0) + item.unitPrice * item.quantity);
  }));
  const colors = ['#111418', '#3f4750', '#0e7c66', '#9aa1ab', '#5b8c7f', '#c9ced6'];
  const categoryTotal = [...categoryTotals.values()].reduce((sum, value) => sum + value, 0);
  const categoryShare = categoryTotal > 0
    ? [...categoryTotals.entries()].map(([label, value], index) => ({
        label,
        value: Math.round(value / categoryTotal * 100),
        color: colors[index % colors.length],
      }))
    : [];

  return {
    todaySales,
    todayInvoices: today.length,
    totalSales,
    totalPurchases,
    grossProfit,
    totalMedicines: state.medicines.length,
    totalUnits: activeBatches.reduce((sum, batch) => sum + batch.quantity, 0),
    lowStock,
    nearExpiry,
    expired,
    pendingPurchases,
    supplierPayables: supplierPayables(state.purchases),
    inventoryValue: inventoryValue(state.batches),
    salesTrend: trend,
    purchaseTrend,
    categoryShare,
  };
}

function originalSaleItem(sale: Sale, item: ReturnRecord['items'][number]): SaleItem | undefined {
  if (item.referenceItemIndex !== undefined) return sale.items[item.referenceItemIndex];
  const candidates = sale.items.filter((candidate) => candidate.medicineId === item.medicineId);
  if (candidates.length === 1) return candidates[0];
  return candidates.find((candidate) => candidate.batchId === item.batchId);
}

/** Derive adjustments for older returns that predate the explicit fields. */
function deriveSalesReturnFinancials(sale: Sale, record: ReturnRecord) {
  return record.items.reduce((totals, item) => {
    const original = originalSaleItem(sale, item);
    if (!original) return totals;
    const amounts = saleReturnAmounts(sale, original, item.quantity);
    return {
      revenueAdjustment: roundMoney(totals.revenueAdjustment + amounts.revenueAdjustment),
      cogsAdjustment: roundMoney(totals.cogsAdjustment + amounts.cogsAdjustment),
      taxAdjustment: roundMoney(totals.taxAdjustment + amounts.taxAdjustment),
    };
  }, { revenueAdjustment: 0, cogsAdjustment: 0, taxAdjustment: 0 });
}

function salesReturnFinancials(state: AppState, record: ReturnRecord) {
  const sale = state.sales.find((entry) => entry.id === record.referenceId);
  const derived = sale ? deriveSalesReturnFinancials(sale, record) : { revenueAdjustment: 0, cogsAdjustment: 0, taxAdjustment: 0 };
  return {
    revenueAdjustment: record.revenueAdjustment ?? derived.revenueAdjustment,
    cogsAdjustment: record.cogsAdjustment ?? derived.cogsAdjustment,
    taxAdjustment: record.taxAdjustment ?? derived.taxAdjustment,
  };
}

/** Filter a session for a reporting period. Sales returns follow the original
 * sale period so revenue and COGS adjustments stay on the same rows. */
export function filterSessionByDate(state: AppState, from = '', to = ''): AppState {
  const inRange = (date: string) => (!from || date.slice(0, 10) >= from) && (!to || date.slice(0, 10) <= to);
  const sales = state.sales.filter((sale) => inRange(sale.createdAt));
  const purchases = state.purchases.filter((purchase) => inRange(purchase.createdAt));
  const includedSaleIds = new Set(sales.map((sale) => sale.id));
  const returns = state.returns.filter((record) => {
    if (record.type === 'sales') return includedSaleIds.has(record.referenceId);
    return inRange(record.createdAt);
  });
  return {
    ...state,
    sales,
    purchases,
    returns,
    financeEntries: state.financeEntries.filter((entry) => inRange(entry.date)),
  };
}

export function cashFlowEntries(entries: FinanceEntry[]): FinanceEntry[] {
  return entries.filter((entry) => !entry.nonCash);
}

export function profitAndLoss(state: AppState): {
  revenue: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  otherIncome: number;
  netProfit: number;
} {
  const saleIds = new Set(state.sales.map((sale) => sale.id));
  // A return only adjusts a sale that is present in the selected reporting
  // period; otherwise a date-filtered report could create negative revenue.
  const salesReturns = state.returns.filter((record) => record.type === 'sales' && saleIds.has(record.referenceId));
  const financials = salesReturns.map((record) => salesReturnFinancials(state, record));
  const revenueAdjustment = roundMoney(financials.reduce((sum, entry) => sum + entry.revenueAdjustment, 0));
  const cogsAdjustment = roundMoney(financials.reduce((sum, entry) => sum + entry.cogsAdjustment, 0));
  const revenue = roundMoney(state.sales.reduce((sum, sale) => sum + saleRevenue(sale), 0) - revenueAdjustment);
  const cogs = roundMoney(state.sales.reduce((sum, sale) => sum + saleCOGS(sale), 0) - cogsAdjustment);
  const gross = roundMoney(revenue - cogs);
  // Supplier payments settle payables and purchase returns credit payables;
  // neither is operating revenue/expense. Sales refunds are handled above.
  // nonCash affects the cash-flow chart, not accrual profit by itself.
  const expenses = roundMoney(state.financeEntries
    .filter((entry) => entry.type === 'expense' && !entry.returnId && !['Supplier payment', 'Sales refund'].includes(entry.category))
    .reduce((sum, entry) => sum + entry.amount, 0));
  const otherIncome = roundMoney(state.financeEntries
    .filter((entry) => entry.type === 'income' && !entry.saleId && !entry.returnId && !['Sales', 'Customer payment'].includes(entry.category))
    .reduce((sum, entry) => sum + entry.amount, 0));
  return { revenue, cogs, grossProfit: gross, expenses, otherIncome, netProfit: roundMoney(gross + otherIncome - expenses) };
}

export function syncNotifications(state: AppState): AppNotification[] {
  const generated: AppNotification[] = [];
  const now = new Date().toISOString();
  const low = state.medicines.filter((medicine) =>
    stockForMedicine(state.batches, medicine.id) < medicine.minimumStock);
  if (low.length && state.settings.notificationPreferences?.lowStock !== false) {
    generated.push({
      id: `notice-low-${low.map((medicine) => medicine.id).join('-')}`,
      type: 'low-stock',
      title: `${low.length} medicines below minimum stock`,
      message: low.slice(0, 3).map((medicine) => medicine.name).join(', ') + (low.length > 3 ? '…' : ''),
      createdAt: now,
      read: false,
      demo: low.some((medicine) => medicine.demo),
    });
  }
  const near = state.batches.filter((batch) => {
    const days = daysUntil(batch.expiryDate);
    return batch.status === 'active' && days >= 0 && days <= state.settings.expiryWarningDays;
  });
  if (near.length && state.settings.notificationPreferences?.expiry !== false) {
    generated.push({
      id: `notice-expiry-${near.map((batch) => batch.id).join('-')}`,
      type: 'expiry',
      title: `${near.length} batches expire within ${state.settings.expiryWarningDays} days`,
      message: 'Review batch-wise expiry and supplier return eligibility.',
      createdAt: now,
      read: false,
      demo: near.some((batch) => batch.demo),
    });
  }
  const expired = state.batches.filter((batch) => daysUntil(batch.expiryDate) < 0);
  if (expired.length && state.settings.notificationPreferences?.expiry !== false) {
    generated.push({
      id: `notice-expired-${expired.map((batch) => batch.id).join('-')}`,
      type: 'expired',
      title: `${expired.length} batches have expired`,
      message: 'Segregate expired stock and record the appropriate adjustment.',
      createdAt: now,
      read: false,
      demo: expired.some((batch) => batch.demo),
    });
  }
  const pending = state.purchases.filter((purchase) => purchase.status !== 'received');
  if (pending.length && state.settings.notificationPreferences?.purchases !== false) {
    generated.push({
      id: `notice-purchase-${pending.map((purchase) => purchase.id).join('-')}`,
      type: 'purchase',
      title: `${pending.length} purchase orders pending receipt`,
      message: 'Receive goods and enter batch and expiry details when stock arrives.',
      createdAt: now,
      read: false,
      demo: pending.some((purchase) => purchase.demo),
    });
  }
  const payable = supplierPayables(state.purchases);
  if (payable > 0 && state.settings.notificationPreferences?.payments !== false) {
    generated.push({
      id: `notice-payment-${payable}`,
      type: 'payment',
      title: 'Supplier payment due',
      message: `Outstanding supplier balance: ${formatMoney(payable, state.settings.currency)}.`,
      createdAt: now,
      read: false,
      demo: state.purchases.some((purchase) => purchase.demo),
    });
  }
  const previousRead = new Map(state.notifications.map((notice) => [notice.id, notice.read]));
  return generated.map((notice) => ({ ...notice, read: previousRead.get(notice.id) ?? notice.read }));
}

export function removeDemoData(state: AppState): AppState {
  const withoutDemo = <T extends { demo?: boolean }>(records: T[]): T[] => records.filter((record) => !record.demo);
  const business = state.business?.demo ? null : state.business;
  const owner = state.owner?.demo ? null : state.owner;
  return {
    ...state,
    business,
    owner,
    branches: withoutDemo(state.branches),
    medicines: withoutDemo(state.medicines),
    batches: withoutDemo(state.batches),
    suppliers: withoutDemo(state.suppliers),
    customers: withoutDemo(state.customers),
    sales: withoutDemo(state.sales),
    purchases: withoutDemo(state.purchases),
    returns: withoutDemo(state.returns),
    financeEntries: withoutDemo(state.financeEntries),
    employees: withoutDemo(state.employees),
    prescriptions: withoutDemo(state.prescriptions),
    stockMovements: withoutDemo(state.stockMovements),
    heldBills: withoutDemo(state.heldBills),
    auditLog: withoutDemo(state.auditLog),
    notifications: [],
    demoDataLoaded: false,
  };
}

export function clearBusinessRecords(state: AppState): AppState {
  return {
    ...state,
    business: null,
    owner: null,
    branches: [],
    medicines: [],
    batches: [],
    suppliers: [],
    customers: [],
    sales: [],
    purchases: [],
    returns: [],
    financeEntries: [],
    employees: [],
    prescriptions: [],
    stockMovements: [],
    notifications: [],
    heldBills: [],
    auditLog: [],
    demoDataLoaded: false,
  };
}

export function resetApplication(): AppState {
  return {
    ...initialState,
    settings: { ...DEFAULT_SETTINGS, notificationPreferences: { ...DEFAULT_SETTINGS.notificationPreferences } },
    auditLog: [],
  };
}

export function exportSession(state: AppState): string {
  return JSON.stringify({
    application: 'Pharma360 ERP',
    exportedAt: new Date().toISOString(),
    state,
  }, null, 2);
}

type ImportRecord = Record<string, unknown>;

function isPaymentMethod(value: unknown): value is PaymentMethod {
  return ['Cash', 'Card', 'Bank transfer', 'Credit'].includes(String(value));
}

function asImportRecord(value: unknown, label: string): ImportRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Invalid ${label} in import.`);
  return value as ImportRecord;
}

function importText(record: ImportRecord, key: string, label: string, allowEmpty = true): string {
  const value = record[key];
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) throw new Error(`Invalid ${label}.${key} in import.`);
  return value;
}

function importNumber(record: ImportRecord, key: string, label: string, minimum = 0): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum) throw new Error(`Invalid ${label}.${key} in import.`);
  return value;
}

function validateImportedPayments(record: ImportRecord, label: string, total?: number): void {
  if (record.paymentMethod !== undefined && !isPaymentMethod(record.paymentMethod)) throw new Error(`Invalid ${label}.paymentMethod in import.`);
  if (record.payments === undefined) return;
  if (!Array.isArray(record.payments)) throw new Error(`Invalid ${label}.payments in import.`);
  let sum = 0;
  (record.payments as unknown[]).forEach((entry, index) => {
    const paymentLabel = `${label}.payments[${index}]`;
    const payment = asImportRecord(entry, paymentLabel);
    if (!isPaymentMethod(payment.method)) throw new Error(`Invalid ${paymentLabel}.method in import.`);
    importNumber(payment, 'amount', paymentLabel);
    const amount = payment.amount as number;
    if (total !== undefined && total > 0 && amount <= 0) throw new Error(`Invalid ${paymentLabel}.amount in import.`);
    if (total === 0 && amount !== 0) throw new Error(`Invalid ${paymentLabel}.amount for a zero-total sale in import.`);
    sum += amount;
  });
  if (total !== undefined && total > 0 && Math.abs(roundMoney(sum) - total) > 0.001) throw new Error(`Invalid ${label}.payments total in import.`);
}

function validateImport(value: Partial<AppState>): void {
  const arrayKeys = [
    'branches', 'medicines', 'batches', 'suppliers', 'customers', 'sales', 'purchases',
    'returns', 'financeEntries', 'employees', 'prescriptions', 'stockMovements', 'notifications', 'heldBills', 'auditLog',
  ] as const;
  for (const key of arrayKeys) {
    if (value[key] !== undefined && !Array.isArray(value[key])) throw new Error(`Invalid ${key} in import.`);
  }
  if (value.business !== undefined && value.business !== null) asImportRecord(value.business, 'business');
  if (value.owner !== undefined && value.owner !== null) asImportRecord(value.owner, 'owner');
  if (value.settings !== undefined && value.settings !== null) {
    const settings = asImportRecord(value.settings, 'settings');
    if (settings.expiryWarningDays !== undefined) importNumber(settings, 'expiryWarningDays', 'settings');
    if (settings.defaultTaxRate !== undefined) importNumber(settings, 'defaultTaxRate', 'settings');
    if (settings.financialYearStart !== undefined && !['July', 'January', 'October'].includes(String(settings.financialYearStart))) throw new Error('Invalid settings.financialYearStart in import.');
    if (settings.issueStrategy !== undefined && !['FEFO', 'FIFO'].includes(String(settings.issueStrategy))) throw new Error('Invalid settings.issueStrategy in import.');
    if (settings.currency !== undefined && (typeof settings.currency !== 'string' || !settings.currency)) throw new Error('Invalid settings.currency in import.');
    if (settings.notificationPreferences !== undefined) {
      const preferences = asImportRecord(settings.notificationPreferences, 'settings.notificationPreferences');
      ['lowStock', 'expiry', 'purchases', 'payments'].forEach((key) => {
        if (preferences[key] !== undefined && typeof preferences[key] !== 'boolean') throw new Error(`Invalid settings.notificationPreferences.${key} in import.`);
      });
    }
  }

  const recordsFor = (key: typeof arrayKeys[number]): ImportRecord[] => ((value[key] || []) as unknown[]).map((entry, index) => {
    const record = asImportRecord(entry, `${key}[${index}]`);
    importText(record, 'id', `${key}[${index}]`, false);
    return record;
  });
  const collections = Object.fromEntries(arrayKeys.map((key) => [key, recordsFor(key)])) as Record<typeof arrayKeys[number], ImportRecord[]>;
  const separatedRecords = [
    value.business, value.owner,
    ...(['branches', 'medicines', 'batches', 'suppliers', 'customers', 'sales', 'purchases', 'returns', 'financeEntries', 'employees', 'prescriptions', 'stockMovements', 'heldBills'] as const).flatMap((key) => collections[key]),
  ].filter((record): record is ImportRecord => Boolean(record && typeof record === 'object'));
  const hasDemo = separatedRecords.some((record) => record.demo === true);
  const hasGenuine = separatedRecords.some((record) => record.demo !== true);
  if (hasDemo && hasGenuine) throw new Error('Import cannot mix demo and genuine records. Keep them in separate sessions.');
  for (const [key, records] of Object.entries(collections)) {
    const ids = new Set<string>();
    records.forEach((record, recordIndex) => {
      const id = record.id as string;
      if (record.demo !== undefined && typeof record.demo !== 'boolean') throw new Error(`Invalid ${key}[${recordIndex}].demo in import.`);
      if (ids.has(id)) throw new Error(`Duplicate ${key} id ${id} in import.`);
      ids.add(id);
    });
  }

  collections.customers.forEach((customer, index) => {
    if (customer.creditLimit !== undefined) importNumber(customer, 'creditLimit', `customers[${index}]`);
  });
  collections.medicines.forEach((medicine, index) => {
    const label = `medicines[${index}]`;
    importNumber(medicine, 'packSize', label);
    if ((medicine.packSize as number) <= 0) throw new Error(`Invalid ${label}.packSize in import.`);
    ['purchasePrice', 'retailPrice', 'wholesalePrice', 'taxRate', 'minimumStock'].forEach((key) => importNumber(medicine, key, label));
  });
  collections.batches.forEach((batch, index) => {
    const label = `batches[${index}]`;
    importNumber(batch, 'quantity', label);
    importNumber(batch, 'purchasePrice', label);
    importText(batch, 'expiryDate', label, false);
    if (!['active', 'segregated', 'damaged', 'lost'].includes(String(batch.status))) throw new Error(`Invalid ${label}.status in import.`);
  });
  collections.sales.forEach((sale, saleIndex) => {
    const label = `sales[${saleIndex}]`;
    ['subtotal', 'discount', 'tax', 'total'].forEach((key) => importNumber(sale, key, label));
    validateImportedPayments(sale, label, sale.total as number);
    if (!Array.isArray(sale.items) || !sale.items.length) throw new Error(`Invalid ${label}.items in import.`);
    (sale.items as unknown[]).forEach((entry, itemIndex) => {
      const item = asImportRecord(entry, `${label}.items[${itemIndex}]`);
      importText(item, 'medicineId', `${label}.items[${itemIndex}]`, false);
      importText(item, 'batchId', `${label}.items[${itemIndex}]`, false);
      importNumber(item, 'quantity', `${label}.items[${itemIndex}]`);
      if ((item.quantity as number) <= 0) throw new Error(`Invalid ${label}.items[${itemIndex}].quantity in import.`);
      importNumber(item, 'unitPrice', `${label}.items[${itemIndex}]`);
      importNumber(item, 'costPrice', `${label}.items[${itemIndex}]`);
    });
  });
  collections.purchases.forEach((purchase, purchaseIndex) => {
    const label = `purchases[${purchaseIndex}]`;
    importNumber(purchase, 'paidAmount', label);
    if (purchase.creditAmount !== undefined) importNumber(purchase, 'creditAmount', label);
    if (!['pending', 'partial', 'received'].includes(String(purchase.status))) throw new Error(`Invalid ${label}.status in import.`);
    if (!Array.isArray(purchase.items) || !purchase.items.length) throw new Error(`Invalid ${label}.items in import.`);
    const items = purchase.items as unknown[];
    items.forEach((entry, itemIndex) => {
      const item = asImportRecord(entry, `${label}.items[${itemIndex}]`);
      importText(item, 'medicineId', `${label}.items[${itemIndex}]`, false);
      importNumber(item, 'quantity', `${label}.items[${itemIndex}]`);
      if ((item.quantity as number) <= 0) throw new Error(`Invalid ${label}.items[${itemIndex}].quantity in import.`);
      importNumber(item, 'unitCost', `${label}.items[${itemIndex}]`);
      if (item.receivedQuantity !== undefined) {
        importNumber(item, 'receivedQuantity', `${label}.items[${itemIndex}]`);
        if ((item.receivedQuantity as number) > (item.quantity as number)) throw new Error(`Received quantity exceeds ordered quantity in ${label}.`);
      }
    });
    if (purchase.receipts !== undefined) {
      if (!Array.isArray(purchase.receipts)) throw new Error(`Invalid ${label}.receipts in import.`);
      (purchase.receipts as unknown[]).forEach((entry, receiptIndex) => {
        const receiptLabel = `${label}.receipts[${receiptIndex}]`;
        const receipt = asImportRecord(entry, receiptLabel);
        importText(receipt, 'batchId', receiptLabel, false);
        importNumber(receipt, 'quantity', receiptLabel);
        if ((receipt.quantity as number) <= 0) throw new Error(`Invalid ${receiptLabel}.quantity in import.`);
        importNumber(receipt, 'unitCost', receiptLabel);
        if (!Number.isInteger(receipt.purchaseItemIndex) || (receipt.purchaseItemIndex as number) < 0 || (receipt.purchaseItemIndex as number) >= items.length) {
          throw new Error(`Invalid ${receiptLabel}.purchaseItemIndex in import.`);
        }
      });
    }
  });
  collections.returns.forEach((record, returnIndex) => {
    const label = `returns[${returnIndex}]`;
    if (!['sales', 'purchase'].includes(String(record.type))) throw new Error(`Invalid ${label}.type in import.`);
    if (record.refundMethod !== undefined && !isPaymentMethod(record.refundMethod)) throw new Error(`Invalid ${label}.refundMethod in import.`);
    importNumber(record, 'refundAmount', label);
    ['revenueAdjustment', 'cogsAdjustment', 'taxAdjustment'].forEach((key) => {
      if (record[key] !== undefined) importNumber(record, key, label);
    });
    if (!Array.isArray(record.items) || !record.items.length) throw new Error(`Invalid ${label}.items in import.`);
    (record.items as unknown[]).forEach((entry, itemIndex) => {
      const item = asImportRecord(entry, `${label}.items[${itemIndex}]`);
      importText(item, 'medicineId', `${label}.items[${itemIndex}]`, false);
      importNumber(item, 'quantity', `${label}.items[${itemIndex}]`);
      if ((item.quantity as number) <= 0) throw new Error(`Invalid ${label}.items[${itemIndex}].quantity in import.`);
      importNumber(item, 'unitPrice', `${label}.items[${itemIndex}]`);
      if (item.referenceItemIndex !== undefined && (!Number.isInteger(item.referenceItemIndex) || (item.referenceItemIndex as number) < 0)) {
        throw new Error(`Invalid ${label}.items[${itemIndex}].referenceItemIndex in import.`);
      }
    });
  });
  collections.financeEntries.forEach((entry, index) => {
    const label = `financeEntries[${index}]`;
    if (!['income', 'expense'].includes(String(entry.type))) throw new Error(`Invalid ${label}.type in import.`);
    importNumber(entry, 'amount', label);
    importText(entry, 'date', label, false);
    if (entry.nonCash !== undefined && typeof entry.nonCash !== 'boolean') throw new Error(`Invalid ${label}.nonCash in import.`);
    if (entry.paymentMethod !== undefined && !isPaymentMethod(entry.paymentMethod)) throw new Error(`Invalid ${label}.paymentMethod in import.`);
  });
  collections.prescriptions.forEach((prescription, index) => {
    if (!['recorded', 'reviewed', 'dispensed'].includes(String(prescription.status))) throw new Error(`Invalid prescriptions[${index}].status in import.`);
  });
  collections.heldBills.forEach((held, index) => validateImportedPayments(held, `heldBills[${index}]`));
  collections.stockMovements.forEach((movement, index) => {
    const label = `stockMovements[${index}]`;
    if (!['opening', 'receipt', 'sale', 'sales-return', 'purchase-return', 'adjustment', 'transfer-out', 'transfer-in', 'segregation'].includes(String(movement.type))) throw new Error(`Invalid ${label}.type in import.`);
    if (typeof movement.quantity !== 'number' || !Number.isFinite(movement.quantity)) throw new Error(`Invalid ${label}.quantity in import.`);
    importText(movement, 'medicineId', label, false);
    importText(movement, 'branchId', label, false);
    importText(movement, 'createdAt', label, false);
    if (movement.batchId !== undefined) importText(movement, 'batchId', label);
  });
}

export function importSession(text: string): AppState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('The import does not contain a session.');
  const candidate = (parsed as { state?: unknown }).state ?? parsed;
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw new Error('The import does not contain a session state.');
  const value = candidate as Partial<AppState>;
  validateImport(value);
  const cleanValue = Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<AppState>;
  const settings = {
    ...DEFAULT_SETTINGS,
    ...(value.settings || {}),
    notificationPreferences: { ...DEFAULT_SETTINGS.notificationPreferences, ...(value.settings?.notificationPreferences || {}) },
  };
  const base = { ...initialState, ...cleanValue, settings } as AppState;
  const purchases = base.purchases.map((purchase) => {
    const receipts = purchase.receipts?.map((receipt) => ({ ...receipt }));
    const items = purchase.items.map((item, itemIndex) => {
      const receiptQuantity = receipts?.filter((receipt) => receipt.purchaseItemIndex === itemIndex).reduce((sum, receipt) => sum + receipt.quantity, 0) || 0;
      if (item.receivedQuantity !== undefined && receipts && Math.abs(item.receivedQuantity - receiptQuantity) > 0.001) {
        throw new Error(`Purchase ${purchase.id} has inconsistent received quantity and receipt totals.`);
      }
      const receivedQuantity = item.receivedQuantity ?? (receipts ? receiptQuantity : purchase.status === 'received' ? item.quantity : 0);
      if (receivedQuantity > item.quantity) throw new Error(`Purchase ${purchase.id} has received quantity above the ordered quantity.`);
      return { ...item, receivedQuantity };
    });
    return { ...purchase, items, receipts };
  });
  const returns = base.returns.map((record) => {
    const reference = record.type === 'sales'
      ? base.sales.find((sale) => sale.id === record.referenceId)
      : purchases.find((purchase) => purchase.id === record.referenceId);
    if (!reference) throw new Error(`Return ${record.id} references a missing ${record.type} record.`);
    const items = record.items.map((item) => {
      let referenceItemIndex = item.referenceItemIndex;
      if (referenceItemIndex === undefined) {
        const matches = reference.items.map((candidateItem, index) => ({ candidateItem, index })).filter(({ candidateItem }) =>
          candidateItem.medicineId === item.medicineId &&
          (item.batchId ? 'batchId' in candidateItem && candidateItem.batchId === item.batchId : true));
        referenceItemIndex = matches.length === 1 ? matches[0].index : undefined;
      }
      if (referenceItemIndex === undefined || referenceItemIndex >= reference.items.length) throw new Error(`Return ${record.id} could not be matched to an original item.`);
      const batch = base.batches.find((entry) => entry.id === item.batchId);
      const original = reference.items[referenceItemIndex ?? -1];
      return {
        ...item, referenceItemIndex,
        costPrice: item.costPrice ?? (record.type === 'sales' && original && 'costPrice' in original ? original.costPrice : batch?.purchasePrice),
      };
    });
    const draft = { ...record, items } as ReturnRecord;
    const sale = record.type === 'sales' ? base.sales.find((entry) => entry.id === record.referenceId) : undefined;
    const derived = sale ? deriveSalesReturnFinancials(sale, draft) : { revenueAdjustment: 0, cogsAdjustment: 0, taxAdjustment: 0 };
    return {
      ...draft,
      revenueAdjustment: record.revenueAdjustment ?? derived.revenueAdjustment,
      cogsAdjustment: record.cogsAdjustment ?? derived.cogsAdjustment,
      taxAdjustment: record.taxAdjustment ?? derived.taxAdjustment,
    };
  });
  const normalized: AppState = { ...base, purchases, returns };
  if ((!value.stockMovements || value.stockMovements.length === 0) && (normalized.batches.length || normalized.sales.length || normalized.returns.length)) {
    normalized.stockMovements = deriveStockMovements(normalized);
  }
  for (const sale of normalized.sales) {
    sale.items.forEach((item, itemIndex) => {
      const returned = returnedQuantityForItem(normalized, 'sales', sale.id, itemIndex);
      if (returned > item.quantity + 0.001) throw new Error(`Sale ${sale.id} has returns above the original item quantity.`);
    });
  }
  for (const purchase of normalized.purchases) {
    purchase.items.forEach((item, itemIndex) => {
      const returned = returnedQuantityForItem(normalized, 'purchase', purchase.id, itemIndex);
      const received = receivedQuantityForPurchaseItem(purchase, itemIndex);
      if (returned > Math.min(item.quantity, received) + 0.001) throw new Error(`Purchase ${purchase.id} has returns above the received item quantity.`);
    });
  }
  normalized.notifications = syncNotifications(normalized);
  return normalized;
}

/* -------------------------------------------------------------------------- */
/* Explicitly loaded sample session. Every sample record is flagged.         */
/* -------------------------------------------------------------------------- */

const demoBusiness: Business = {
  id: 'demo-business', demo: true, name: 'City Care Pharmacy', type: 'retail-pharmacy',
  email: 'info@citycare.pk', phone: '+92 300 000 0000',
  address: 'Sample address — replace in Business Profile', city: '', country: '',
  taxRegistration: 'DEMO-NTN', website: '', description: 'Explicitly loaded sample pharmacy session.',
};

const demoOwner: Owner = {
  id: 'demo-owner', demo: true, fullName: 'Ahmed Khan', username: 'ahmed.khan',
  email: 'ahmed@citycare.pk', phone: '+92 300 000 0000', designation: 'Owner / Pharmacist', role: 'Owner',
};

const demoBranches = [
  { id: 'demo-branch-main', demo: true, name: 'Main Branch', address: '', city: '', country: '', phone: '' },
  { id: 'demo-branch-north', demo: true, name: 'North Branch', address: '', city: '', country: '', phone: '' },
];

const medicineRows: Array<Omit<Medicine, 'demo'>> = [
  { id: 'demo-med-panadol', name: 'Panadol Extra 500mg', genericName: 'Paracetamol', brand: 'Panadol', manufacturer: 'Sample Manufacturer', category: 'Analgesics', dosageForm: 'Tablets', strength: '500mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '8901000100001', sku: 'PAN-500', purchasePrice: 95, retailPrice: 145, wholesalePrice: 120, taxRate: 0, prescriptionRequired: false, storageRequirements: 'Store below 25°C', minimumStock: 100, description: 'Sample medicine record.' },
  { id: 'demo-med-augmentin', name: 'Augmentin 625mg', genericName: 'Amoxicillin + Clavulanate', brand: 'Augmentin', manufacturer: 'Sample Manufacturer', category: 'Antibiotics', dosageForm: 'Tablets', strength: '625mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '8901000100002', sku: 'AUG-625', purchasePrice: 620, retailPrice: 890, wholesalePrice: 760, taxRate: 0, prescriptionRequired: true, storageRequirements: 'Store below 25°C', minimumStock: 100, description: 'Prescription reference required for the sample sale workflow.' },
  { id: 'demo-med-brufen', name: 'Brufen 400mg', genericName: 'Ibuprofen', brand: 'Brufen', manufacturer: 'Sample Manufacturer', category: 'Analgesics', dosageForm: 'Tablets', strength: '400mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '8901000100003', sku: 'BRU-400', purchasePrice: 140, retailPrice: 210, wholesalePrice: 180, taxRate: 0, prescriptionRequired: false, storageRequirements: 'Store below 25°C', minimumStock: 200, description: 'Sample medicine record.' },
  { id: 'demo-med-risek', name: 'Risek 20mg', genericName: 'Omeprazole', brand: 'Risek', manufacturer: 'Sample Manufacturer', category: 'Gastrointestinal', dosageForm: 'Capsules', strength: '20mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '8901000100004', sku: 'RIS-20', purchasePrice: 220, retailPrice: 320, wholesalePrice: 270, taxRate: 0, prescriptionRequired: true, storageRequirements: 'Store below 25°C', minimumStock: 150, description: 'Prescription reference required for the sample sale workflow.' },
  { id: 'demo-med-zyrtec', name: 'Zyrtec 10mg', genericName: 'Cetirizine', brand: 'Zyrtec', manufacturer: 'Sample Manufacturer', category: 'Allergy', dosageForm: 'Tablets', strength: '10mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '8901000100005', sku: 'ZYR-10', purchasePrice: 120, retailPrice: 180, wholesalePrice: 150, taxRate: 0, prescriptionRequired: false, storageRequirements: 'Store below 25°C', minimumStock: 100, description: 'Sample medicine record.' },
  { id: 'demo-med-flagyl', name: 'Flagyl 400mg', genericName: 'Metronidazole', brand: 'Flagyl', manufacturer: 'Sample Manufacturer', category: 'Antibiotics', dosageForm: 'Tablets', strength: '400mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '8901000100006', sku: 'FLA-400', purchasePrice: 165, retailPrice: 240, wholesalePrice: 205, taxRate: 0, prescriptionRequired: true, storageRequirements: 'Store below 25°C', minimumStock: 100, description: 'Prescription reference required for the sample sale workflow.' },
  { id: 'demo-med-amoxil', name: 'Amoxil Suspension', genericName: 'Amoxicillin 250mg/5ml', brand: 'Amoxil', manufacturer: 'Sample Manufacturer', category: 'Antibiotics', dosageForm: 'Syrups', strength: '250mg/5ml', packSize: 12, packUnit: 'case', baseUnit: 'bottle', barcode: '8901000100007', sku: 'AMO-SUS', purchasePrice: 230, retailPrice: 310, wholesalePrice: 270, taxRate: 0, prescriptionRequired: true, storageRequirements: 'Store below 25°C', minimumStock: 50, description: 'Prescription reference required for the sample sale workflow.' },
  { id: 'demo-med-cataflam', name: 'Cataflam 50mg', genericName: 'Diclofenac Potassium', brand: 'Cataflam', manufacturer: 'Sample Manufacturer', category: 'Analgesics', dosageForm: 'Tablets', strength: '50mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '8901000100008', sku: 'CAT-50', purchasePrice: 180, retailPrice: 260, wholesalePrice: 220, taxRate: 0, prescriptionRequired: false, storageRequirements: 'Store below 25°C', minimumStock: 100, description: 'Sample medicine record.' },
  { id: 'demo-med-lasix', name: 'Lasix 40mg', genericName: 'Furosemide', brand: 'Lasix', manufacturer: 'Sample Manufacturer', category: 'Cardiovascular', dosageForm: 'Tablets', strength: '40mg', packSize: 100, packUnit: 'box', baseUnit: 'strip', barcode: '8901000100009', sku: 'LAS-40', purchasePrice: 100, retailPrice: 150, wholesalePrice: 125, taxRate: 0, prescriptionRequired: true, storageRequirements: 'Store below 25°C', minimumStock: 100, description: 'Prescription reference required for the sample sale workflow.' },
  { id: 'demo-med-ventolin', name: 'Ventolin Inhaler', genericName: 'Salbutamol 100mcg', brand: 'Ventolin', manufacturer: 'Sample Manufacturer', category: 'Respiratory', dosageForm: 'Devices', strength: '100mcg', packSize: 1, packUnit: 'pack', baseUnit: 'piece', barcode: '8901000100010', sku: 'VEN-INH', purchasePrice: 480, retailPrice: 650, wholesalePrice: 560, taxRate: 0, prescriptionRequired: true, storageRequirements: 'Store below 30°C', minimumStock: 30, description: 'Prescription reference required for the sample sale workflow.' },
  { id: 'demo-med-betnovate', name: 'Betnovate Cream', genericName: 'Betamethasone 0.1%', brand: 'Betnovate', manufacturer: 'Sample Manufacturer', category: 'Dermatology', dosageForm: 'Creams', strength: '0.1%', packSize: 1, packUnit: 'pack', baseUnit: 'tube', barcode: '8901000100011', sku: 'BET-CRM', purchasePrice: 130, retailPrice: 190, wholesalePrice: 160, taxRate: 0, prescriptionRequired: false, storageRequirements: 'Store below 25°C', minimumStock: 50, description: 'Sample medicine record.' },
  { id: 'demo-med-dettol', name: 'Dettol Liquid 250ml', genericName: 'Chloroxylenol', brand: 'Dettol', manufacturer: 'Sample Manufacturer', category: 'Antiseptics', dosageForm: 'Syrups', strength: '250ml', packSize: 12, packUnit: 'case', baseUnit: 'bottle', barcode: '8901000100012', sku: 'DET-250', purchasePrice: 200, retailPrice: 285, wholesalePrice: 245, taxRate: 0, prescriptionRequired: false, storageRequirements: 'Store below 25°C', minimumStock: 100, description: 'Sample general medical product.' },
];

const demoMedicines: Medicine[] = medicineRows.map((medicine) => ({ ...medicine, demo: true }));

type DemoBatchRow = Omit<Batch, 'demo' | 'status'> & { status?: Batch['status'] };

const batchRows: DemoBatchRow[] = [
  { id: 'demo-batch-panadol', medicineId: 'demo-med-panadol', branchId: 'demo-branch-main', batchNumber: 'B-2214', expiryDate: offsetISO(420), manufacturingDate: offsetISO(-120), quantity: 240, purchasePrice: 95, supplierId: 'demo-supplier-searle', receivedDate: offsetISO(-100) },
  { id: 'demo-batch-augmentin', medicineId: 'demo-med-augmentin', branchId: 'demo-branch-main', batchNumber: 'B-1987', expiryDate: offsetISO(300), manufacturingDate: offsetISO(-180), quantity: 86, purchasePrice: 620, supplierId: 'demo-supplier-glaxo', receivedDate: offsetISO(-90) },
  { id: 'demo-batch-brufen', medicineId: 'demo-med-brufen', branchId: 'demo-branch-main', batchNumber: 'B-2201', expiryDate: offsetISO(390), manufacturingDate: offsetISO(-90), quantity: 512, purchasePrice: 140, supplierId: 'demo-supplier-searle', receivedDate: offsetISO(-80) },
  { id: 'demo-batch-risek', medicineId: 'demo-med-risek', branchId: 'demo-branch-main', batchNumber: 'B-2109', expiryDate: offsetISO(45), manufacturingDate: offsetISO(-200), quantity: 134, purchasePrice: 220, supplierId: 'demo-supplier-glaxo', receivedDate: offsetISO(-160) },
  { id: 'demo-batch-zyrtec', medicineId: 'demo-med-zyrtec', branchId: 'demo-branch-main', batchNumber: 'B-2055', expiryDate: offsetISO(330), manufacturingDate: offsetISO(-140), quantity: 98, purchasePrice: 120, supplierId: 'demo-supplier-searle', receivedDate: offsetISO(-120) },
  { id: 'demo-batch-flagyl', medicineId: 'demo-med-flagyl', branchId: 'demo-branch-main', batchNumber: 'B-1930', expiryDate: offsetISO(12), manufacturingDate: offsetISO(-240), quantity: 76, purchasePrice: 165, supplierId: 'demo-supplier-glaxo', receivedDate: offsetISO(-200) },
  { id: 'demo-batch-amoxil', medicineId: 'demo-med-amoxil', branchId: 'demo-branch-main', batchNumber: 'B-1876', expiryDate: offsetISO(250), manufacturingDate: offsetISO(-150), quantity: 45, purchasePrice: 230, supplierId: 'demo-supplier-glaxo', receivedDate: offsetISO(-130) },
  { id: 'demo-batch-cataflam', medicineId: 'demo-med-cataflam', branchId: 'demo-branch-main', batchNumber: 'B-2011', expiryDate: offsetISO(600), manufacturingDate: offsetISO(-60), quantity: 188, purchasePrice: 180, supplierId: 'demo-supplier-searle', receivedDate: offsetISO(-50) },
  { id: 'demo-batch-lasix', medicineId: 'demo-med-lasix', branchId: 'demo-branch-main', batchNumber: 'B-1765', expiryDate: offsetISO(25), manufacturingDate: offsetISO(-220), quantity: 64, purchasePrice: 100, supplierId: 'demo-supplier-glaxo', receivedDate: offsetISO(-180) },
  { id: 'demo-batch-ventolin', medicineId: 'demo-med-ventolin', branchId: 'demo-branch-main', batchNumber: 'B-1690', expiryDate: offsetISO(75), manufacturingDate: offsetISO(-180), quantity: 22, purchasePrice: 480, supplierId: 'demo-supplier-glaxo', receivedDate: offsetISO(-140) },
  { id: 'demo-batch-betnovate', medicineId: 'demo-med-betnovate', branchId: 'demo-branch-main', batchNumber: 'B-1502', expiryDate: offsetISO(-30), manufacturingDate: offsetISO(-400), quantity: 57, purchasePrice: 130, supplierId: 'demo-supplier-glaxo', receivedDate: offsetISO(-350), status: 'segregated' },
  { id: 'demo-batch-dettol', medicineId: 'demo-med-dettol', branchId: 'demo-branch-main', batchNumber: 'B-2240', expiryDate: offsetISO(480), manufacturingDate: offsetISO(-100), quantity: 110, purchasePrice: 200, supplierId: 'demo-supplier-searle', receivedDate: offsetISO(-70) },
  { id: 'demo-batch-north', medicineId: 'demo-med-panadol', branchId: 'demo-branch-north', batchNumber: 'B-N-101', expiryDate: offsetISO(500), manufacturingDate: offsetISO(-60), quantity: 80, purchasePrice: 95, supplierId: 'demo-supplier-searle', receivedDate: offsetISO(-40) },
];

const demoBatches: Batch[] = batchRows.map((batch) => ({ ...batch, status: batch.status ?? 'active', demo: true }));

const demoSuppliers: Supplier[] = [
  { id: 'demo-supplier-searle', demo: true, companyName: 'Searle Sample Distribution', contactName: 'Sample Contact', email: 'supplier@example.pk', phone: '+92 300 000 0001', address: '', city: '', country: '' },
  { id: 'demo-supplier-glaxo', demo: true, companyName: 'Glaxo Sample Distribution', contactName: 'Sample Contact', email: 'supplier2@example.pk', phone: '+92 300 000 0002', address: '', city: '', country: '' },
  { id: 'demo-supplier-health', demo: true, companyName: 'Health Supply Sample Co.', contactName: 'Sample Contact', email: 'supplier3@example.pk', phone: '+92 300 000 0003', address: '', city: '', country: '' },
];

const demoCustomers: Customer[] = [
  { id: 'demo-customer-walkin', demo: true, name: 'Walk-in Customer', phone: '', email: '', address: '', creditLimit: 0 },
  { id: 'demo-customer-alnoor', demo: true, name: 'Al-Noor Clinic (sample)', phone: '+92 300 000 0010', email: '', address: '', creditLimit: 5000 },
  { id: 'demo-customer-city', demo: true, name: 'City Hospital Pharmacy (sample)', phone: '+92 300 000 0011', email: '', address: '', creditLimit: 10000 },
  { id: 'demo-customer-individual', demo: true, name: 'Sample Customer', phone: '+92 300 000 0012', email: '', address: '', creditLimit: 1000 },
];

const demoEmployees: Employee[] = [
  { id: 'demo-employee-owner', demo: true, fullName: 'Ahmed Khan', username: 'ahmed.khan', role: 'Owner', active: true },
  { id: 'demo-employee-cashier', demo: true, fullName: 'Sample Cashier', username: 'cashier.sample', role: 'Cashier', active: true },
  { id: 'demo-employee-pharmacist', demo: true, fullName: 'Sample Pharmacist', username: 'pharmacist.sample', role: 'Pharmacist', active: true },
];

function demoSale(
  id: string,
  invoiceNumber: string,
  daysAgo: number,
  customerId: string,
  paymentMethod: PaymentMethod,
  lines: Array<{ medicineId: string; batchId: string; quantity: number; unitPrice: number; costPrice: number }>,
): Sale {
  const items: SaleItem[] = lines.map((line) => {
    const medicine = demoMedicines.find((entry) => entry.id === line.medicineId)!;
    return { ...line, unit: medicine.baseUnit };
  });
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
  return {
    id, demo: true, invoiceNumber, branchId: 'demo-branch-main', customerId, items,
    subtotal, discount: 0, tax: 0, total: subtotal, paymentMethod,
    cashierId: 'demo-owner', createdAt: offsetDateTime(-daysAgo, 2),
  };
}

const demoSales: Sale[] = [
  demoSale('demo-sale-1', 'INV-D-2481', 0, 'demo-customer-walkin', 'Cash', [
    { medicineId: 'demo-med-panadol', batchId: 'demo-batch-panadol', quantity: 2, unitPrice: 145, costPrice: 95 },
    { medicineId: 'demo-med-brufen', batchId: 'demo-batch-brufen', quantity: 1, unitPrice: 210, costPrice: 140 },
  ]),
  demoSale('demo-sale-2', 'INV-D-2480', 0, 'demo-customer-alnoor', 'Bank transfer', [
    { medicineId: 'demo-med-augmentin', batchId: 'demo-batch-augmentin', quantity: 4, unitPrice: 890, costPrice: 620 },
    { medicineId: 'demo-med-risek', batchId: 'demo-batch-risek', quantity: 2, unitPrice: 320, costPrice: 220 },
  ]),
  demoSale('demo-sale-3', 'INV-D-2479', 1, 'demo-customer-walkin', 'Card', [
    { medicineId: 'demo-med-zyrtec', batchId: 'demo-batch-zyrtec', quantity: 1, unitPrice: 180, costPrice: 120 },
  ]),
  demoSale('demo-sale-4', 'INV-D-2478', 2, 'demo-customer-city', 'Bank transfer', [
    { medicineId: 'demo-med-cataflam', batchId: 'demo-batch-cataflam', quantity: 5, unitPrice: 260, costPrice: 180 },
    { medicineId: 'demo-med-dettol', batchId: 'demo-batch-dettol', quantity: 2, unitPrice: 285, costPrice: 200 },
  ]),
  demoSale('demo-sale-5', 'INV-D-2477', 4, 'demo-customer-individual', 'Cash', [
    { medicineId: 'demo-med-flagyl', batchId: 'demo-batch-flagyl', quantity: 2, unitPrice: 240, costPrice: 165 },
  ]),
  demoSale('demo-sale-6', 'INV-D-2476', 7, 'demo-customer-walkin', 'Cash', [
    { medicineId: 'demo-med-panadol', batchId: 'demo-batch-panadol', quantity: 3, unitPrice: 145, costPrice: 95 },
  ]),
  demoSale('demo-sale-7', 'INV-D-2475', 12, 'demo-customer-alnoor', 'Bank transfer', [
    { medicineId: 'demo-med-amoxil', batchId: 'demo-batch-amoxil', quantity: 2, unitPrice: 310, costPrice: 230 },
  ]),
  demoSale('demo-sale-8', 'INV-D-2474', 18, 'demo-customer-walkin', 'Card', [
    { medicineId: 'demo-med-ventolin', batchId: 'demo-batch-ventolin', quantity: 1, unitPrice: 650, costPrice: 480 },
  ]),
  demoSale('demo-sale-9', 'INV-D-2473', 24, 'demo-customer-city', 'Bank transfer', [
    { medicineId: 'demo-med-lasix', batchId: 'demo-batch-lasix', quantity: 3, unitPrice: 150, costPrice: 100 },
  ]),
];

const demoPurchases: Purchase[] = [
  {
    id: 'demo-po-1042', demo: true, poNumber: 'PO-D-1042', supplierId: 'demo-supplier-glaxo', branchId: 'demo-branch-main', status: 'pending', paidAmount: 0, createdAt: offsetDateTime(-2),
    items: [{ medicineId: 'demo-med-augmentin', batchNumber: 'PENDING', expiryDate: offsetISO(365), quantity: 20, unitCost: 620 }],
  },
  {
    id: 'demo-po-1041', demo: true, poNumber: 'PO-D-1041', supplierId: 'demo-supplier-searle', branchId: 'demo-branch-main', status: 'received', paidAmount: 5000, createdAt: offsetDateTime(-12),
    items: [{ medicineId: 'demo-med-panadol', batchNumber: 'B-2214', expiryDate: offsetISO(420), quantity: 40, unitCost: 95, batchId: 'demo-batch-panadol' }],
  },
  {
    id: 'demo-po-1040', demo: true, poNumber: 'PO-D-1040', supplierId: 'demo-supplier-glaxo', branchId: 'demo-branch-main', status: 'received', paidAmount: 0, createdAt: offsetDateTime(-20),
    items: [{ medicineId: 'demo-med-risek', batchNumber: 'B-2109', expiryDate: offsetISO(45), quantity: 10, unitCost: 220, batchId: 'demo-batch-risek' }],
  },
];

const demoFinanceEntries: FinanceEntry[] = [
  ...demoSales.map((sale): FinanceEntry => ({
    id: `demo-finance-${sale.id}`, demo: true, type: 'income', category: 'Sales',
    // Cashbook receipts include tax; P&L separately uses saleRevenue before tax.
    description: `Sale ${sale.invoiceNumber}`, amount: sale.total, date: isoDate(new Date(sale.createdAt)),
    branchId: sale.branchId, saleId: sale.id,
  })),
  { id: 'demo-finance-rent', demo: true, type: 'expense', category: 'Rent', description: 'Sample monthly rent', amount: 45000, date: offsetISO(-5), branchId: 'demo-branch-main' },
  { id: 'demo-finance-salary', demo: true, type: 'expense', category: 'Salaries', description: 'Sample staff salary', amount: 30000, date: offsetISO(-8), branchId: 'demo-branch-main' },
  { id: 'demo-finance-return-1', demo: true, type: 'expense', category: 'Sales refund', description: 'Return for demo-sale-6', amount: 145, date: offsetISO(-3), branchId: 'demo-branch-main', returnId: 'demo-return-1' },
];

const demoPrescriptions: Prescription[] = [
  { id: 'demo-rx-1', demo: true, prescriptionNumber: 'RX-D-1001', patientName: 'Sample Patient', patientReference: 'PAT-D-01', prescriberName: 'Sample Prescriber', prescriptionDate: offsetISO(-1), medicineIds: ['demo-med-augmentin'], notes: 'Sample prescription reference for session workflow.', status: 'recorded' },
  { id: 'demo-rx-2', demo: true, prescriptionNumber: 'RX-D-1002', patientName: 'Sample Patient Two', patientReference: 'PAT-D-02', prescriberName: 'Sample Prescriber', prescriptionDate: offsetISO(-3), medicineIds: ['demo-med-risek'], notes: 'Sample reviewed prescription reference.', status: 'reviewed' },
];

export function createDemoState(): AppState {
  const state: AppState = {
    ...initialState,
    business: { ...demoBusiness },
    owner: { ...demoOwner },
    branches: demoBranches.map((branch) => ({ ...branch })),
    medicines: demoMedicines.map((medicine) => ({ ...medicine })),
    batches: demoBatches.map((batch) => ({ ...batch })),
    suppliers: demoSuppliers.map((supplier) => ({ ...supplier })),
    customers: demoCustomers.map((customer) => ({ ...customer })),
    sales: demoSales.map((sale) => ({ ...sale, items: sale.items.map((item) => ({ ...item })) })),
    purchases: demoPurchases.map((purchase) => ({ ...purchase, items: purchase.items.map((item) => ({ ...item })) })),
    returns: [{
      id: 'demo-return-1', demo: true, type: 'sales', referenceId: 'demo-sale-6', branchId: 'demo-branch-main',
      items: [{ medicineId: 'demo-med-panadol', batchId: 'demo-batch-panadol', quantity: 1, unitPrice: 145, costPrice: 95, referenceItemIndex: 0 }],
      reason: 'Sample return reason', refundAmount: 145, revenueAdjustment: 145, cogsAdjustment: 95, taxAdjustment: 0, createdAt: offsetDateTime(-3),
    }],
    financeEntries: demoFinanceEntries.map((entry) => ({ ...entry })),
    employees: demoEmployees.map((employee) => ({ ...employee })),
    prescriptions: demoPrescriptions.map((prescription) => ({ ...prescription, medicineIds: [...prescription.medicineIds] })),
    heldBills: [], auditLog: [], settings: { ...DEFAULT_SETTINGS }, demoDataLoaded: true,
  };
  state.stockMovements = deriveStockMovements(state);
  return { ...state, notifications: syncNotifications(state) };
}

export function assertDemoLoadAllowed(state: AppState): void {
  const genuineIdentity = Boolean((state.business && !state.business.demo) || (state.owner && !state.owner.demo));
  const genuineRecords = [
    state.branches, state.medicines, state.batches, state.suppliers, state.customers,
    state.sales, state.purchases, state.returns, state.financeEntries, state.employees,
    state.prescriptions, state.stockMovements, state.heldBills,
  ].some((records) => records.some((record) => !record.demo));
  if (genuineIdentity || genuineRecords) {
    throw new Error('Demo data cannot be mixed with session-created records. Clear or reset the session first.');
  }
}

export function loadDemoData(state: AppState): AppState {
  assertDemoLoadAllowed(state);
  if (!state.business) return createDemoState();
  const demo = createDemoState();
  const merge = <T extends { id: string }>(current: T[], sample: T[]): T[] => {
    const ids = new Set(current.map((record) => record.id));
    return [...current, ...sample.filter((record) => !ids.has(record.id))];
  };
  const merged: AppState = {
    ...state,
    owner: state.owner || demo.owner,
    branches: merge(state.branches, demo.branches),
    medicines: merge(state.medicines, demo.medicines),
    batches: merge(state.batches, demo.batches),
    suppliers: merge(state.suppliers, demo.suppliers),
    customers: merge(state.customers, demo.customers),
    sales: merge(state.sales, demo.sales),
    purchases: merge(state.purchases, demo.purchases),
    returns: merge(state.returns, demo.returns),
    financeEntries: merge(state.financeEntries, demo.financeEntries),
    employees: merge(state.employees, demo.employees),
    prescriptions: merge(state.prescriptions, demo.prescriptions),
    stockMovements: merge(state.stockMovements.length ? state.stockMovements : deriveStockMovements(state), demo.stockMovements),
    demoDataLoaded: true,
  };
  return { ...merged, notifications: syncNotifications(merged) };
}

export function makeHeldBill(items: SaleItem[], discountPct: number, taxPct: number, paymentMethod: PaymentMethod): HeldBill {
  return { id: uid('held'), items, discountPct, taxPct, paymentMethod, createdAt: new Date().toISOString() };
}
