import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../state';
import { allocateBatches, availableCustomerCredit, calculateCart, convertQuantity, formatDate, formatMoney, makeStockMovement, roundMoney, salePaymentLabel, salePayments, stockForMedicine, uid, validatePaymentAllocations } from '../domain';
import { Badge, BusinessLogo, Button, EmptyState, Field, Icon, Modal, PageHeader, SearchBox, SelectInput, TextInput } from '../components';
import { branchLabel, branchOptions, BUSINESS_BRANCH_ID, isDemoSession } from '../moduleUtils';
import type { HeldBill, Medicine, ModuleKey, PaymentAllocation, PaymentMethod, Sale, SaleItem } from '../types';

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Card', 'Bank transfer', 'Credit'];

interface CartEntry {
  medicine: Medicine;
  baseQuantity: number;
  displayUnit: string;
}

function unitOptions(medicine: Medicine): string[] {
  return [...new Set([medicine.baseUnit, medicine.packUnit, ...(['tablet', 'capsule'].includes(medicine.baseUnit) ? ['piece'] : [])])];
}

function factorFor(medicine: Medicine, unit: string): number {
  return convertQuantity(medicine, 1, unit, medicine.baseUnit);
}

export function POS({ navigate }: { navigate: (module: ModuleKey) => void }) {
  const { state, update, showToast } = useApp();
  const options = branchOptions(state);
  const [branchId, setBranchId] = useState(options[0]?.id || BUSINESS_BRANCH_ID);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [discountPct, setDiscountPct] = useState(0);
  const [taxPct, setTaxPct] = useState(state.settings.defaultTaxRate);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [splitPayments, setSplitPayments] = useState(false);
  const [paymentLines, setPaymentLines] = useState<PaymentAllocation[]>([{ method: 'Cash', amount: 0 }]);
  const [customerId, setCustomerId] = useState('');
  const [prescriptionId, setPrescriptionId] = useState('');
  const [error, setError] = useState('');
  const [heldOpen, setHeldOpen] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const currency = state.settings.currency;
  const demoMode = isDemoSession(state);
  const categories = useMemo(() => ['All', ...new Set(state.medicines.map((medicine) => medicine.dosageForm))], [state.medicines]);
  const filteredMedicines = useMemo(() => state.medicines.filter((medicine) => {
    const query = search.trim().toLowerCase();
    return (category === 'All' || medicine.dosageForm === category) && (!query || `${medicine.name} ${medicine.genericName} ${medicine.brand} ${medicine.barcode} ${medicine.sku}`.toLowerCase().includes(query));
  }), [state.medicines, search, category]);
  const calculation = calculateCart(cart.map((entry) => ({ unitPrice: entry.medicine.retailPrice, quantity: entry.baseQuantity })), discountPct, taxPct);
  const itemCount = cart.reduce((sum, entry) => sum + entry.baseQuantity, 0);
  const selectedCustomer = state.customers.find((customer) => customer.id === customerId);
  const creditAvailable = customerId ? availableCustomerCredit(state, customerId) : 0;
  const allocatedTotal = roundMoney((splitPayments ? paymentLines : [{ method: paymentMethod, amount: calculation.total }]).reduce((sum, payment) => sum + (Number.isFinite(payment.amount) ? payment.amount : 0), 0));
  const remainingPayment = roundMoney(calculation.total - allocatedTotal);

  const toggleSplit = () => {
    if (!splitPayments) {
      const first = roundMoney(calculation.total / 2);
      setPaymentLines([{ method: 'Cash', amount: first }, { method: 'Card', amount: roundMoney(calculation.total - first) }]);
    }
    setSplitPayments((value) => !value);
    setError('');
  };
  const updatePaymentLine = (index: number, patch: Partial<PaymentAllocation>) => {
    setPaymentLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
    setError('');
  };

  const addToCart = (medicine: Medicine, unit = medicine.baseUnit) => {
    setError('');
    const addition = factorFor(medicine, unit);
    setCart((current) => {
      const existing = current.find((entry) => entry.medicine.id === medicine.id);
      if (existing) return current.map((entry) => entry.medicine.id === medicine.id ? { ...entry, baseQuantity: entry.baseQuantity + addition, displayUnit: unit } : entry);
      return [...current, { medicine, baseQuantity: addition, displayUnit: unit }];
    });
  };

  const setDisplayQuantity = (entry: CartEntry, value: number) => {
    if (value <= 0) { setCart((current) => current.filter((line) => line.medicine.id !== entry.medicine.id)); return; }
    try {
      const baseQuantity = convertQuantity(entry.medicine, value, entry.displayUnit, entry.medicine.baseUnit);
      setCart((current) => current.map((line) => line.medicine.id === entry.medicine.id ? { ...line, baseQuantity } : line));
      setError('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Invalid quantity.'); }
  };

  const changeDisplayUnit = (entry: CartEntry, unit: string) => {
    setCart((current) => current.map((line) => line.medicine.id === entry.medicine.id ? { ...line, displayUnit: unit } : line));
  };

  const changeQuantity = (entry: CartEntry, direction: number) => {
    const currentDisplay = convertQuantity(entry.medicine, entry.baseQuantity, entry.medicine.baseUnit, entry.displayUnit);
    setDisplayQuantity(entry, Math.max(0, currentDisplay + direction));
  };

  const holdBill = () => {
    if (!cart.length) { setError('Add at least one medicine before holding a bill.'); return; }
    const items: SaleItem[] = cart.map((entry) => ({ medicineId: entry.medicine.id, batchId: '', quantity: entry.baseQuantity, unitPrice: entry.medicine.retailPrice, costPrice: entry.medicine.purchasePrice, unit: entry.medicine.baseUnit }));
    const held: HeldBill = { id: uid('held'), demo: demoMode, items, discountPct, taxPct, paymentMethod, payments: splitPayments ? paymentLines.map((payment) => ({ ...payment })) : [{ method: paymentMethod, amount: calculation.total }], branchId, customerId: customerId || undefined, prescriptionId: prescriptionId || undefined, createdAt: new Date().toISOString() };
    update((current) => ({ ...current, heldBills: [...current.heldBills, held] }));
    setCart([]); setError(''); showToast('Bill held in this session.', 'info');
  };

  const resumeBill = (held: HeldBill) => {
    const entries: CartEntry[] = [];
    held.items.forEach((item) => {
      const medicine = state.medicines.find((entry) => entry.id === item.medicineId);
      if (!medicine) return;
      const existing = entries.find((entry) => entry.medicine.id === medicine.id);
      if (existing) existing.baseQuantity += item.quantity;
      else entries.push({ medicine, baseQuantity: item.quantity, displayUnit: medicine.baseUnit });
    });
    setCart(entries); setDiscountPct(held.discountPct); setTaxPct(held.taxPct); setPaymentMethod(held.paymentMethod);
    const heldTotal = calculateCart(held.items.map((item) => ({ unitPrice: item.unitPrice, quantity: item.quantity })), held.discountPct, held.taxPct).total;
    const resumedPayments = held.payments?.length ? held.payments.map((payment) => ({ ...payment })) : [{ method: held.paymentMethod, amount: heldTotal }];
    setPaymentLines(resumedPayments); setSplitPayments(resumedPayments.length > 1);
    if (held.branchId) setBranchId(held.branchId);
    setCustomerId(held.customerId || ''); setPrescriptionId(held.prescriptionId || '');
    update((current) => ({ ...current, heldBills: current.heldBills.filter((bill) => bill.id !== held.id) }));
    setHeldOpen(false); showToast('Held bill resumed.', 'info');
  };

  const checkout = () => {
    setError('');
    if (!cart.length) { setError('Add at least one medicine to the bill.'); return; }
    if (!branchId) { setError('Select a branch or business stock location.'); return; }
    const requiresPrescription = cart.some((entry) => entry.medicine.prescriptionRequired);
    const prescription = state.prescriptions.find((entry) => entry.id === prescriptionId);
    if (requiresPrescription && !prescription) { setError('Select a prescription reference for prescription-required medicines.'); return; }
    if (requiresPrescription && prescription?.status === 'dispensed') { setError('Select an active prescription reference.'); return; }
    const saleItems: SaleItem[] = [];
    const allocations: { batchId: string; quantity: number }[] = [];
    try {
      cart.forEach((entry) => {
        const allocated = allocateBatches(state.batches, entry.medicine.id, branchId, entry.baseQuantity, state.settings.issueStrategy);
        allocated.forEach(({ batch, quantity }) => {
          saleItems.push({ medicineId: entry.medicine.id, batchId: batch.id, quantity, unitPrice: entry.medicine.retailPrice, costPrice: batch.purchasePrice, unit: entry.medicine.baseUnit });
          allocations.push({ batchId: batch.id, quantity });
        });
      });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Stock allocation failed.'); return; }
    const maxInvoice = state.sales.reduce((max, sale) => {
      const match = sale.invoiceNumber.match(/^INV-(\d+)$/);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 2481);
    let paymentAllocations: PaymentAllocation[];
    try {
      paymentAllocations = validatePaymentAllocations(
        calculation.total,
        splitPayments ? paymentLines : [{ method: paymentMethod, amount: calculation.total }],
        selectedCustomer,
        creditAvailable,
        currency,
      );
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Payment allocation is invalid.'); return; }
    const sale: Sale = {
      id: uid('sale'), demo: demoMode, invoiceNumber: `INV-${maxInvoice + 1}`, branchId, customerId: customerId || undefined,
      items: saleItems, subtotal: calculation.subtotal, discount: calculation.discount, tax: calculation.tax,
      total: calculation.total, paymentMethod: paymentAllocations[0]?.method || paymentMethod, payments: paymentAllocations, cashierId: state.owner?.id || 'local-owner', prescriptionId: prescriptionId || undefined,
      createdAt: new Date().toISOString(),
    };
    update((current) => ({
      ...current,
      sales: [...current.sales, sale],
      batches: current.batches.map((batch) => {
        const allocated = allocations.filter((entry) => entry.batchId === batch.id).reduce((sum, entry) => sum + entry.quantity, 0);
        return allocated ? { ...batch, quantity: batch.quantity - allocated } : batch;
      }),
      financeEntries: [...current.financeEntries, ...paymentAllocations.map((allocation, index) => ({
        id: uid('finance'), demo: demoMode, type: 'income' as const, category: 'Sales',
        description: `Sale ${sale.invoiceNumber} · ${allocation.method}`, amount: allocation.amount,
        date: new Date().toISOString().slice(0, 10), branchId, saleId: sale.id,
        customerId: sale.customerId, paymentMethod: allocation.method, nonCash: allocation.method === 'Credit',
      }))],
      stockMovements: [...current.stockMovements, ...saleItems.map((item) => makeStockMovement({
        demo: demoMode, medicineId: item.medicineId, batchId: item.batchId, branchId,
        type: 'sale', quantity: -item.quantity, referenceId: sale.id, reason: sale.invoiceNumber,
      }))],
      prescriptions: current.prescriptions.map((entry) => entry.id === prescriptionId ? { ...entry, status: 'dispensed' as const } : entry),
    }));
    setReceiptSale(sale); setCart([]); setDiscountPct(0); setTaxPct(state.settings.defaultTaxRate); setPrescriptionId(''); setSplitPayments(false); setPaymentMethod('Cash'); setPaymentLines([{ method: 'Cash', amount: 0 }]);
    showToast(`Sale ${sale.invoiceNumber} completed.`);
  };

  const todayRegister = state.sales.filter((sale) => sale.branchId === branchId && formatDate(sale.createdAt) === formatDate(new Date().toISOString()));
  const registerTotals = PAYMENT_METHODS.map((method) => ({ method, total: todayRegister.flatMap((sale) => salePayments(sale)).filter((payment) => payment.method === method).reduce((sum, payment) => sum + payment.amount, 0) }));

  return <div className="pos-page">
    <PageHeader title="Point of Sale" subtitle={`${branchLabel(state, branchId)} · ${state.owner?.fullName || 'Pharmacy user'} · ${state.settings.issueStrategy} stock issue`} actions={<><Button variant="ghost" size="sm" icon="pause" onClick={() => setHeldOpen(true)}>Held bills ({state.heldBills.length})</Button><Button variant="ghost" size="sm" icon="cash" onClick={() => setRegisterOpen(true)}>Register</Button><Button variant="ghost" size="sm" icon="rotate" onClick={() => navigate('returns')}>Returns</Button></>}/>
    <div className="pos-layout">
      <section className="pos-catalog panel">
        <div className="pos-filters"><SearchBox value={search} onChange={setSearch} placeholder="Search brand, generic or scan barcode…"/><SelectInput value={branchId} onChange={(event) => setBranchId(event.target.value)} aria-label="Sales branch">{options.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</SelectInput></div>
        <div className="category-tabs">{categories.map((item) => <button key={item} className={category === item ? 'active' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
        {filteredMedicines.length ? <div className="product-grid">{filteredMedicines.map((medicine) => {
          const stock = stockForMedicine(state.batches, medicine.id, branchId);
          return <button className="product-card" key={medicine.id} onClick={() => addToCart(medicine)}><span className="product-form">{medicine.dosageForm}</span><strong>{medicine.name}</strong><span className="product-generic">{medicine.genericName}</span><span className="product-bottom"><b>{formatMoney(medicine.retailPrice, currency)}</b><small className={stock < medicine.minimumStock ? 'text-warning' : ''}>{stock} {medicine.baseUnit}{stock === 1 ? '' : 's'} left</small></span></button>;
        })}</div> : <EmptyState icon="search" title="No medicines found" description={state.medicines.length ? 'Try another search or category.' : 'Add a medicine before starting a sale.'} action={!state.medicines.length ? <Button size="sm" variant="accent" onClick={() => navigate('medicines')}>Add medicine</Button> : undefined}/>} 
      </section>
      <aside className="cart-panel panel">
        <div className="cart-head"><div><h2>Current bill</h2><span>{itemCount} base unit{itemCount === 1 ? '' : 's'}</span></div><Button size="sm" variant="ghost" onClick={() => { setCart([]); setError(''); }}>Clear</Button></div>
        <div className="cart-selects"><Field label="Customer"><SelectInput aria-label="Customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">Walk-in Customer</option>{state.customers.filter((customer) => customer.id !== 'demo-customer-walkin').map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</SelectInput></Field><Field label="Prescription reference (when required)"><SelectInput aria-label="Prescription reference" value={prescriptionId} onChange={(event) => setPrescriptionId(event.target.value)}><option value="">No prescription linked</option>{state.prescriptions.filter((prescription) => prescription.status !== 'dispensed').map((prescription) => <option key={prescription.id} value={prescription.id}>{prescription.prescriptionNumber} · {prescription.patientName} · {prescription.status}</option>)}</SelectInput></Field></div>
        <div className="cart-lines">{cart.length ? cart.map((entry) => {
          const displayQuantity = convertQuantity(entry.medicine, entry.baseQuantity, entry.medicine.baseUnit, entry.displayUnit);
          const unitPrice = entry.medicine.retailPrice * factorFor(entry.medicine, entry.displayUnit);
          return <div className="cart-line" key={entry.medicine.id}><div className="cart-line-title"><div><strong>{entry.medicine.name}</strong><span>{entry.medicine.genericName}</span></div><button onClick={() => setCart((current) => current.filter((line) => line.medicine.id !== entry.medicine.id))} aria-label={`Remove ${entry.medicine.name}`}><Icon name="x" size={15}/></button></div><div className="cart-line-controls"><SelectInput value={entry.displayUnit} onChange={(event) => changeDisplayUnit(entry, event.target.value)} aria-label="Selling unit">{unitOptions(entry.medicine).map((unit) => <option key={unit} value={unit}>{unit}</option>)}</SelectInput><div className="quantity-control"><button onClick={() => changeQuantity(entry, -1)} aria-label="Decrease quantity"><Icon name="minus" size={14}/></button><input type="number" min="0" step="any" value={displayQuantity} onChange={(event) => setDisplayQuantity(entry, Number(event.target.value))} aria-label="Quantity"/><button onClick={() => changeQuantity(entry, 1)} aria-label="Increase quantity"><Icon name="plus" size={14}/></button></div><strong>{formatMoney(entry.medicine.retailPrice * entry.baseQuantity, currency)}</strong></div><span className="cart-line-price">{formatMoney(unitPrice, currency)} / {entry.displayUnit} · pack conversion validated</span></div>;
        }) : <EmptyState icon="cart" title="Cart is empty" description="Tap a medicine to add it. Use the unit selector for validated pack conversion."/>}</div>
        <div className="cart-totals"><div className="cart-adjustments"><Field label="Discount %"><TextInput type="number" min="0" max="100" value={discountPct} onChange={(event) => setDiscountPct(Math.min(100, Math.max(0, Number(event.target.value) || 0)))}/></Field><Field label="Tax %"><TextInput type="number" min="0" max="100" value={taxPct} onChange={(event) => setTaxPct(Math.min(100, Math.max(0, Number(event.target.value) || 0)))}/></Field></div><div className="total-row"><span>Subtotal</span><strong>{formatMoney(calculation.subtotal, currency)}</strong></div><div className="total-row"><span>Discount</span><strong>− {formatMoney(calculation.discount, currency)}</strong></div><div className="total-row"><span>Tax</span><strong>{formatMoney(calculation.tax, currency)}</strong></div><div className="total-row grand"><span>Total</span><strong>{formatMoney(calculation.total, currency)}</strong></div>
          <div className="payment-methods-head"><span>Payment</span><Button type="button" size="sm" variant="ghost" onClick={toggleSplit}>{splitPayments ? 'Use single payment' : 'Split payment'}</Button></div>
          {splitPayments ? <div className="split-payments">{paymentLines.map((line, index) => <div className="split-payment-row" key={index}><SelectInput value={line.method} onChange={(event) => updatePaymentLine(index, { method: event.target.value as PaymentMethod })} aria-label={`Payment method ${index + 1}`}>{PAYMENT_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}</SelectInput><TextInput type="number" min="0.01" step="0.01" value={line.amount || ''} onChange={(event) => updatePaymentLine(index, { amount: Number(event.target.value) })} aria-label={`Payment amount ${index + 1}`}/><button type="button" className="icon-button small" onClick={() => setPaymentLines((current) => current.filter((_, lineIndex) => lineIndex !== index))} aria-label={`Remove payment ${index + 1}`} disabled={paymentLines.length === 1}><Icon name="x" size={15}/></button></div>)}<Button type="button" size="sm" variant="ghost" icon="plus" onClick={() => { const method = PAYMENT_METHODS.find((candidate) => !paymentLines.some((line) => line.method === candidate)) || 'Cash'; setPaymentLines((current) => [...current, { method, amount: 0 }]); }}>Add payment method</Button><p className="fine-print">Allocated {formatMoney(allocatedTotal, currency)} · {remainingPayment >= 0 ? 'remaining' : 'overallocated'} {formatMoney(Math.abs(remainingPayment), currency)}</p></div> : <div className="payment-methods">{PAYMENT_METHODS.map((method) => <button key={method} className={paymentMethod === method ? 'active' : ''} onClick={() => { setPaymentMethod(method); setError(''); }}><Icon name={method === 'Cash' ? 'cash' : method === 'Card' ? 'card' : method === 'Credit' ? 'wallet' : 'bank'} size={17}/><span>{method}</span></button>)}</div>}
          {customerId && <p className="fine-print">Available customer credit: {formatMoney(creditAvailable, currency)}</p>}
          {error && <p className="form-error">{error}</p>}
          <div className="cart-actions"><Button variant="accent" icon="check" onClick={checkout}>Charge {formatMoney(calculation.total, currency)}</Button><Button variant="outline" icon="pause" onClick={holdBill}>Hold bill</Button></div>
        </div>
      </aside>
    </div>

    <Modal open={heldOpen} onClose={() => setHeldOpen(false)} title="Held bills" wide>
      {state.heldBills.length ? <div className="held-list">{[...state.heldBills].reverse().map((held) => <div className="held-item" key={held.id}><div><strong>{held.items.reduce((sum, item) => sum + item.quantity, 0)} base units · {held.payments && held.payments.length > 1 ? 'Split payment' : held.paymentMethod}</strong><span>{branchLabel(state, held.branchId || BUSINESS_BRANCH_ID)} · {formatDate(held.createdAt)}</span></div><div><Button size="sm" variant="accent" onClick={() => resumeBill(held)}>Resume</Button><Button size="sm" variant="ghost" onClick={() => { update((current) => ({ ...current, heldBills: current.heldBills.filter((bill) => bill.id !== held.id) })); showToast('Held bill removed.', 'info'); }}>Remove</Button></div></div>)}</div> : <EmptyState icon="pause" title="No held bills" description="Hold a bill from POS to resume it later in this session."/>}
    </Modal>

    <Modal open={receiptSale !== null} onClose={() => setReceiptSale(null)} title="Sale receipt" wide>
      {receiptSale && <div className="receipt" id="print-receipt"><div className="receipt-brand"><BusinessLogo name={state.business?.name || 'Business'} src={state.business?.logoDataUrl} size={30}/><div><strong>{state.business?.name}</strong><span>Pharma360 ERP</span></div></div><h2>{receiptSale.invoiceNumber}</h2><p>{formatDate(receiptSale.createdAt)} · {branchLabel(state, receiptSale.branchId)}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>{receiptSale.items.map((item, index) => { const medicine = state.medicines.find((entry) => entry.id === item.medicineId); return <tr key={`${item.batchId}-${index}`}><td>{medicine?.name || 'Medicine'}<span className="cell-sub">Batch {state.batches.find((batch) => batch.id === item.batchId)?.batchNumber || 'held'}</span></td><td>{item.quantity} {item.unit}</td><td>{formatMoney(item.unitPrice, currency)}</td><td>{formatMoney(item.unitPrice * item.quantity, currency)}</td></tr>; })}</tbody></table><div className="receipt-totals"><span>Subtotal <strong>{formatMoney(receiptSale.subtotal, currency)}</strong></span><span>Discount <strong>{formatMoney(receiptSale.discount, currency)}</strong></span><span>Tax <strong>{formatMoney(receiptSale.tax, currency)}</strong></span><span className="receipt-grand">Total <strong>{formatMoney(receiptSale.total, currency)}</strong></span></div><p className="receipt-note">Payment: {salePaymentLabel(receiptSale, currency)}. Thank you for your purchase.</p><div className="modal-actions no-print"><Button variant="ghost" onClick={() => setReceiptSale(null)}>Close</Button><Button variant="accent" icon="printer" onClick={() => window.print()}>Print receipt</Button></div></div>}
    </Modal>

    <Modal open={registerOpen} onClose={() => setRegisterOpen(false)} title="Cash register reconciliation">
      <p className="modal-subtitle">Today’s recorded sales for {branchLabel(state, branchId)}. Amounts include tax; credit is shown separately and calculated from current session sales.</p><div className="register-totals">{registerTotals.map((entry) => <div key={entry.method}><span>{entry.method}</span><strong>{formatMoney(entry.total, currency)}</strong></div>)}<div className="register-grand"><span>Total allocations (incl. credit)</span><strong>{formatMoney(registerTotals.reduce((sum, entry) => sum + entry.total, 0), currency)}</strong></div></div><div className="modal-actions"><Button variant="ghost" onClick={() => setRegisterOpen(false)}>Close</Button><Button variant="outline" icon="printer" onClick={() => window.print()}>Print summary</Button></div>
    </Modal>
  </div>;
}
