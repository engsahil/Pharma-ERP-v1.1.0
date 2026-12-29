import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../state';
import { addCustomerPayment, customerReceivables, daysUntil, formatDate, formatMoney, makeStockMovement, purchaseBalance, purchaseRemainingQuantity, purchaseReceivedTotal, purchaseTotal, receivedQuantityForPurchaseItem, returnableQuantity, roundMoney, salePayments, saleReturnAmounts, stockForMedicine, supplierPayables, todayISO, uid } from '../domain';
import { Badge, Button, EmptyState, Field, Icon, Modal, PageHeader, SearchBox, SelectInput, StatusPill, TextArea, TextInput } from '../components';
import { branchLabel, branchOptions, downloadText, isDemoSession, toCSV } from '../moduleUtils';
import type { Batch, Customer, Medicine, ModuleKey, PaymentMethod, Prescription, Purchase, Supplier } from '../types';

/* -------------------------------------------------------------------------- */
/* Purchases                                                                  */
/* -------------------------------------------------------------------------- */

interface POItemDraft { medicineId: string; quantity: number; unitCost: number; batchNumber: string; expiryDate: string }
interface PODraft { supplierId: string; branchId: string; items: POItemDraft[] }

export function Purchases({ navigate }: { navigate: (module: ModuleKey) => void }) {
  const { state, update, showToast } = useApp();
  const options = branchOptions(state);
  const [poOpen, setPoOpen] = useState(false);
  const [poDraft, setPoDraft] = useState<PODraft>({ supplierId: '', branchId: options[0]?.id || 'business', items: [] });
  const [receiveTarget, setReceiveTarget] = useState<Purchase | null>(null);
  const [receiveDraft, setReceiveDraft] = useState<POItemDraft[]>([]);
  const [paymentTarget, setPaymentTarget] = useState<Purchase | null>(null);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [supplierPaymentMethod, setSupplierPaymentMethod] = useState<PaymentMethod>('Cash');
  const [error, setError] = useState('');
  const currency = state.settings.currency;
  const demoMode = isDemoSession(state);
  const balance = (purchase: Purchase) => purchaseBalance(purchase);

  const openPO = () => {
    const medicine = state.medicines[0];
    setPoDraft({ supplierId: state.suppliers[0]?.id || '', branchId: options[0]?.id || 'business', items: medicine ? [{ medicineId: medicine.id, quantity: 1, unitCost: medicine.purchasePrice, batchNumber: '', expiryDate: '' }] : [] });
    setError(''); setPoOpen(true);
  };
  const savePO = (event: FormEvent) => {
    event.preventDefault();
    if (!poDraft.supplierId || !poDraft.branchId || !poDraft.items.length) { setError('Select a supplier, branch and at least one item.'); return; }
    if (poDraft.items.some((item) => !item.medicineId || !Number.isFinite(item.quantity) || !Number.isFinite(item.unitCost) || item.quantity <= 0 || item.unitCost < 0)) { setError('Every item needs a medicine, positive quantity and valid cost.'); return; }
    const purchase: Purchase = { id: uid('purchase'), demo: demoMode, poNumber: `PO-${Date.now().toString().slice(-6)}`, supplierId: poDraft.supplierId, branchId: poDraft.branchId, status: 'pending', paidAmount: 0, createdAt: new Date().toISOString(), items: poDraft.items.map((item) => ({ medicineId: item.medicineId, quantity: item.quantity, unitCost: item.unitCost, batchNumber: 'PENDING', expiryDate: item.expiryDate })) };
    update((current) => ({ ...current, purchases: [...current.purchases, purchase] }));
    setPoOpen(false); showToast('Purchase order created. Receive goods to enter batch stock.');
  };
  const openReceive = (purchase: Purchase) => {
    setReceiveTarget(purchase);
    setReceiveDraft(purchase.items.map((item, index) => ({
      medicineId: item.medicineId,
      quantity: purchaseRemainingQuantity(purchase, index),
      unitCost: item.unitCost,
      batchNumber: item.batchNumber === 'PENDING' ? '' : item.batchNumber,
      expiryDate: item.expiryDate,
    })));
    setError('');
  };
  const saveReceive = (event: FormEvent) => {
    event.preventDefault();
    if (!receiveTarget) return;
    if (receiveDraft.some((item) => !Number.isFinite(item.quantity) || item.quantity < 0 || !Number.isFinite(item.unitCost) || item.unitCost < 0)) {
      setError('Enter valid non-negative quantities and costs.'); return;
    }
    const active = receiveDraft.map((item, index) => ({ item, index })).filter(({ item }) => item.quantity > 0);
    if (!active.length) { setError('Enter a positive received quantity for at least one item.'); return; }
    for (const { item, index } of active) {
      const remaining = purchaseRemainingQuantity(receiveTarget, index);
      if (item.quantity > remaining) { setError(`Received quantity cannot exceed the remaining ${remaining} units for this item.`); return; }
      if (!item.batchNumber.trim() || !item.expiryDate) { setError('Enter a batch number and expiry date for every item being received.'); return; }
    }
    const duplicate = active.some(({ item }, activeIndex) =>
      active.findIndex((other) => other.item.medicineId === item.medicineId && other.item.batchNumber.trim().toLowerCase() === item.batchNumber.trim().toLowerCase()) !== activeIndex ||
      state.batches.some((batch) => batch.medicineId === item.medicineId && batch.branchId === receiveTarget.branchId && batch.batchNumber.toLowerCase() === item.batchNumber.trim().toLowerCase()));
    if (duplicate) { setError('A batch with this number already exists for the medicine and branch. Batches are never merged.'); return; }
    const receivedAt = new Date().toISOString();
    const newBatches: Batch[] = active.map(({ item }) => ({
      id: uid('batch'), medicineId: item.medicineId, branchId: receiveTarget.branchId,
      batchNumber: item.batchNumber.trim(), expiryDate: item.expiryDate, manufacturingDate: '',
      quantity: item.quantity, purchasePrice: item.unitCost, supplierId: receiveTarget.supplierId,
      receivedDate: todayISO(), status: 'active', demo: demoMode,
    }));
    const receipts = active.map(({ item, index }, activeIndex) => ({
      id: uid('receipt'), purchaseItemIndex: index, batchId: newBatches[activeIndex].id,
      quantity: item.quantity, unitCost: item.unitCost, receivedAt,
    }));
    update((current) => ({
      ...current,
      batches: [...current.batches, ...newBatches],
      purchases: current.purchases.map((purchase) => {
        if (purchase.id !== receiveTarget.id) return purchase;
        const previousReceipts = purchase.receipts || [];
        const items = purchase.items.map((item, index) => {
          const receiptIndex = active.findIndex((entry) => entry.index === index);
          if (receiptIndex < 0) return item;
          const draft = active[receiptIndex].item;
          const previousReceived = receivedQuantityForPurchaseItem(purchase, index);
          return {
            ...item,
            receivedQuantity: roundMoney(previousReceived + draft.quantity),
            batchNumber: draft.batchNumber.trim(), expiryDate: draft.expiryDate,
            batchId: newBatches[receiptIndex].id,
          };
        });
        const fullyReceived = items.every((item) => (item.receivedQuantity ?? 0) >= item.quantity);
        return {
          ...purchase, items, receipts: [...previousReceipts, ...receipts],
          status: fullyReceived ? 'received' as const : 'partial' as const,
        };
      }),
      stockMovements: [...current.stockMovements, ...active.map(({ item }, activeIndex) => makeStockMovement({ demo: receiveTarget.demo, medicineId: item.medicineId, batchId: newBatches[activeIndex].id, branchId: receiveTarget.branchId, type: 'receipt', quantity: item.quantity, referenceId: receiveTarget.id, reason: `${receiveTarget.poNumber} receipt`, createdAt: receivedAt }))],
      auditLog: [...current.auditLog, { id: uid('audit'), demo: receiveTarget.demo, action: 'Goods received', detail: `${receiveTarget.poNumber} · ${active.reduce((sum, entry) => sum + entry.item.quantity, 0)} units`, createdAt: receivedAt }],
    }));
    setReceiveTarget(null); showToast('Receipt saved. Partial orders remain open for the remaining quantity.');
  };
  const savePayment = (event: FormEvent) => {
    event.preventDefault();
    if (!paymentTarget || !Number.isFinite(paymentAmount) || paymentAmount <= 0 || paymentAmount > balance(paymentTarget)) { setError('Enter a payment greater than zero and no more than the outstanding balance.'); return; }
    update((current) => ({
      ...current,
      purchases: current.purchases.map((purchase) => purchase.id === paymentTarget.id ? { ...purchase, paidAmount: roundMoney(purchase.paidAmount + paymentAmount) } : purchase),
      financeEntries: [...current.financeEntries, { id: uid('finance'), demo: paymentTarget.demo, type: 'expense', category: 'Supplier payment', description: `Payment for ${paymentTarget.poNumber}`, amount: paymentAmount, date: todayISO(), branchId: paymentTarget.branchId, paymentMethod: supplierPaymentMethod, nonCash: false }],
    }));
    setPaymentTarget(null); setPaymentAmount(0); showToast('Supplier payment recorded.');
  };

  return <div className="module-page"><PageHeader title="Purchases" subtitle="Purchase orders, goods receiving, batch entry and supplier balances" actions={<Button variant="accent" size="sm" icon="plus" onClick={openPO}>New purchase order</Button>}/>
    <div className="kpi-grid kpi-grid-three"><article className="kpi-card compact"><span className="kpi-label">Open orders</span><strong className="kpi-value">{state.purchases.filter((purchase) => purchase.status !== 'received').length}</strong></article><article className="kpi-card compact"><span className="kpi-label">Supplier payables</span><strong className="kpi-value">{formatMoney(supplierPayables(state.purchases), currency)}</strong></article><article className="kpi-card compact"><span className="kpi-label">Ordered purchase value</span><strong className="kpi-value">{formatMoney(state.purchases.reduce((sum, purchase) => sum + purchaseTotal(purchase), 0), currency)}</strong></article></div>
    <section className="panel table-panel">{state.purchases.length ? <div className="table-scroll"><table><thead><tr><th>Order</th><th>Supplier</th><th>Branch</th><th>Status</th><th>Total</th><th>Balance</th><th className="align-right">Actions</th></tr></thead><tbody>{[...state.purchases].reverse().map((purchase) => <tr key={purchase.id}><td><strong>{purchase.poNumber}</strong><span className="cell-sub">{formatDate(purchase.createdAt)}{purchase.demo && <Badge tone="accent">Sample</Badge>}</span></td><td>{state.suppliers.find((supplier) => supplier.id === purchase.supplierId)?.companyName || 'Unknown supplier'}</td><td>{branchLabel(state, purchase.branchId)}</td><td><StatusPill status={purchase.status}/></td><td>{formatMoney(purchaseTotal(purchase), currency)}<span className="cell-sub">Received {formatMoney(purchaseReceivedTotal(purchase), currency)}</span></td><td>{formatMoney(balance(purchase), currency)}</td><td><div className="row-actions">{purchase.status !== 'received' && <Button size="sm" variant="outline" onClick={() => openReceive(purchase)}>Receive</Button>}{balance(purchase) > 0 && <Button size="sm" variant="ghost" onClick={() => { setPaymentTarget(purchase); setPaymentAmount(balance(purchase)); setSupplierPaymentMethod('Cash'); setError(''); }}>Payment</Button>}</div></td></tr>)}</tbody></table></div> : <EmptyState icon="truck" title="No purchase orders" description="Create a purchase order, then receive goods with batch and expiry details." action={<Button size="sm" variant="accent" icon="plus" onClick={openPO}>New purchase order</Button>}/>}</section>
    <p className="module-note">Pending orders do not add stock. Each receipt creates an individual batch with its expiry, cost and remaining quantity.</p>

    <Modal open={poOpen} onClose={() => setPoOpen(false)} title="New purchase order" wide><form onSubmit={savePO} className="modal-form"><div className="form-grid"><Field label="Supplier"><SelectInput value={poDraft.supplierId} onChange={(event) => setPoDraft({ ...poDraft, supplierId: event.target.value })}><option value="">Select supplier</option>{state.suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.companyName}</option>)}</SelectInput></Field><Field label="Branch"><SelectInput value={poDraft.branchId} onChange={(event) => setPoDraft({ ...poDraft, branchId: event.target.value })}>{options.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</SelectInput></Field></div><div className="po-items">{poDraft.items.map((item, index) => <div className="po-item" key={index}><SelectInput value={item.medicineId} onChange={(event) => { const medicine = state.medicines.find((entry) => entry.id === event.target.value); const items = [...poDraft.items]; items[index] = { ...item, medicineId: event.target.value, unitCost: medicine?.purchasePrice || item.unitCost }; setPoDraft({ ...poDraft, items }); }} aria-label="Medicine"><option value="">Select medicine</option>{state.medicines.map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.name}</option>)}</SelectInput><TextInput type="number" min="1" value={item.quantity || ''} onChange={(event) => { const items = [...poDraft.items]; items[index] = { ...item, quantity: Number(event.target.value) }; setPoDraft({ ...poDraft, items }); }} placeholder="Qty" aria-label="Quantity"/><TextInput type="number" min="0" step="0.01" value={item.unitCost} onChange={(event) => { const items = [...poDraft.items]; items[index] = { ...item, unitCost: Number(event.target.value) }; setPoDraft({ ...poDraft, items }); }} placeholder="Unit cost" aria-label="Unit cost"/><button type="button" className="icon-button small" onClick={() => setPoDraft({ ...poDraft, items: poDraft.items.filter((_, itemIndex) => itemIndex !== index) })} aria-label="Remove item"><Icon name="trash" size={15}/></button></div>)}</div><Button type="button" variant="ghost" size="sm" icon="plus" onClick={() => { const medicine = state.medicines[0]; setPoDraft({ ...poDraft, items: [...poDraft.items, { medicineId: medicine?.id || '', quantity: 1, unitCost: medicine?.purchasePrice || 0, batchNumber: '', expiryDate: '' }] }); }}>Add item</Button>{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setPoOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Create order</Button></div></form></Modal>

    <Modal open={receiveTarget !== null} onClose={() => setReceiveTarget(null)} title={`Receive ${receiveTarget?.poNumber || 'purchase'}`} wide><form onSubmit={saveReceive} className="modal-form"><p className="modal-subtitle">Enter the actual supplier batch, expiry and cost for this receipt. Quantity defaults to the remaining ordered quantity; existing batches are never merged.</p>{receiveDraft.map((item, index) => { const medicine = state.medicines.find((entry) => entry.id === item.medicineId); return <div className="receive-item" key={index}><strong>{medicine?.name}</strong><div className="form-grid"><Field label="Batch number"><TextInput value={item.batchNumber} onChange={(event) => { const draft = [...receiveDraft]; draft[index] = { ...item, batchNumber: event.target.value }; setReceiveDraft(draft); }}/></Field><Field label="Expiry date"><TextInput type="date" value={item.expiryDate} onChange={(event) => { const draft = [...receiveDraft]; draft[index] = { ...item, expiryDate: event.target.value }; setReceiveDraft(draft); }}/></Field><Field label="Quantity" hint={`Remaining: ${receiveTarget ? purchaseRemainingQuantity(receiveTarget, index) : 0}`}><TextInput type="number" min="0" step="any" max={receiveTarget ? purchaseRemainingQuantity(receiveTarget, index) : 0} value={item.quantity} onChange={(event) => { const draft = [...receiveDraft]; draft[index] = { ...item, quantity: Number(event.target.value) }; setReceiveDraft(draft); }}/></Field><Field label="Unit cost"><TextInput type="number" min="0" step="0.01" value={item.unitCost} onChange={(event) => { const draft = [...receiveDraft]; draft[index] = { ...item, unitCost: Number(event.target.value) }; setReceiveDraft(draft); }}/></Field></div></div>; })}{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setReceiveTarget(null)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Save receipt</Button></div></form></Modal>

    <Modal open={paymentTarget !== null} onClose={() => setPaymentTarget(null)} title="Record supplier payment"><form onSubmit={savePayment} className="modal-form"><p className="modal-subtitle">{paymentTarget?.poNumber} · outstanding {formatMoney(paymentTarget ? balance(paymentTarget) : 0, currency)}</p><div className="form-grid"><Field label="Payment amount"><TextInput type="number" min="0.01" step="0.01" value={paymentAmount || ''} onChange={(event) => setPaymentAmount(Number(event.target.value))} autoFocus/></Field><Field label="Payment method"><SelectInput value={supplierPaymentMethod} onChange={(event) => setSupplierPaymentMethod(event.target.value as PaymentMethod)}><option>Cash</option><option>Card</option><option>Bank transfer</option></SelectInput></Field></div>{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setPaymentTarget(null)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Record payment</Button></div></form></Modal>
  </div>;
}

/* -------------------------------------------------------------------------- */
/* Suppliers and customers                                                    */
/* -------------------------------------------------------------------------- */

const blankSupplier = (): Supplier => ({ id: '', companyName: '', contactName: '', email: '', phone: '', address: '', city: '', country: '' });
const blankCustomer = (): Customer => ({ id: '', name: '', phone: '', email: '', address: '', creditLimit: 0 });

export function Suppliers() {
  const { state, update, showToast } = useApp();
  const demoMode = isDemoSession(state);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [draft, setDraft] = useState<Supplier>(blankSupplier);
  const [error, setError] = useState('');
  const filtered = state.suppliers.filter((supplier) => `${supplier.companyName} ${supplier.contactName} ${supplier.email}`.toLowerCase().includes(search.toLowerCase()));
  const showNew = () => { setDraft(blankSupplier()); setEditing(null); setError(''); setOpen(true); };
  const showEdit = (supplier: Supplier) => { setDraft({ ...supplier }); setEditing(supplier); setError(''); setOpen(true); };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.companyName.trim()) { setError('Company name is required.'); return; }
    const record = { ...draft, id: draft.id || uid('supplier'), companyName: draft.companyName.trim(), demo: editing ? editing.demo : demoMode };
    update((current) => ({ ...current, suppliers: editing ? current.suppliers.map((supplier) => supplier.id === editing.id ? record : supplier) : [...current.suppliers, record] }));
    setOpen(false); showToast(editing ? 'Supplier updated.' : 'Supplier added.');
  };
  return <div className="module-page"><PageHeader title="Suppliers" subtitle="Supplier profiles, purchase history and outstanding balances" actions={<Button variant="accent" size="sm" icon="plus" onClick={showNew}>Add supplier</Button>}/><div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search suppliers…"/></div><section className="panel table-panel">{filtered.length ? <div className="table-scroll"><table><thead><tr><th>Company</th><th>Contact</th><th>Purchase orders</th><th>Outstanding</th><th className="align-right">Actions</th></tr></thead><tbody>{filtered.map((supplier) => { const purchases = state.purchases.filter((purchase) => purchase.supplierId === supplier.id); return <tr key={supplier.id}><td><strong>{supplier.companyName}</strong><span className="cell-sub">{supplier.email || 'No e-mail'}{supplier.demo && <Badge tone="accent">Sample</Badge>}</span></td><td>{supplier.contactName || '—'}<span className="cell-sub">{supplier.phone || 'No phone'}</span></td><td>{purchases.length}</td><td>{formatMoney(supplierPayables(purchases), state.settings.currency)}</td><td><div className="row-actions"><button className="icon-button small" onClick={() => showEdit(supplier)} aria-label="Edit supplier"><Icon name="edit" size={16}/></button></div></td></tr>; })}</tbody></table></div> : <EmptyState icon="building" title={state.suppliers.length ? 'No suppliers match' : 'Add your first supplier'} description={state.suppliers.length ? 'Try another search.' : 'Supplier records are used for purchases and payable statements.'} action={!state.suppliers.length ? <Button size="sm" variant="accent" onClick={showNew}>Add supplier</Button> : undefined}/>}</section>
    <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit supplier' : 'Add supplier'} wide><form onSubmit={save} className="modal-form"><div className="form-grid"><Field label="Company name"><TextInput value={draft.companyName} onChange={(event) => setDraft({ ...draft, companyName: event.target.value })} autoFocus/></Field><Field label="Contact person"><TextInput value={draft.contactName} onChange={(event) => setDraft({ ...draft, contactName: event.target.value })}/></Field><Field label="E-mail"><TextInput type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })}/></Field><Field label="Phone"><TextInput value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })}/></Field><Field label="Address" className="full"><TextInput value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })}/></Field><Field label="City"><TextInput value={draft.city} onChange={(event) => setDraft({ ...draft, city: event.target.value })}/></Field><Field label="Country"><TextInput value={draft.country} onChange={(event) => setDraft({ ...draft, country: event.target.value })}/></Field></div>{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Save supplier</Button></div></form></Modal>
  </div>;
}

export function Customers() {
  const { state, update, showToast } = useApp();
  const demoMode = isDemoSession(state);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [draft, setDraft] = useState<Customer>(blankCustomer);
  const [history, setHistory] = useState<Customer | null>(null);
  const [collectTarget, setCollectTarget] = useState<Customer | null>(null);
  const [collectionAmount, setCollectionAmount] = useState(0);
  const [collectionMethod, setCollectionMethod] = useState<PaymentMethod>('Cash');
  const [collectionBranch, setCollectionBranch] = useState('');
  const [collectionError, setCollectionError] = useState('');
  const [error, setError] = useState('');
  const filtered = state.customers.filter((customer) => `${customer.name} ${customer.phone} ${customer.email}`.toLowerCase().includes(search.toLowerCase()));
  const showNew = () => { setDraft(blankCustomer()); setEditing(null); setError(''); setOpen(true); };
  const showEdit = (customer: Customer) => { setDraft({ ...customer, creditLimit: customer.creditLimit ?? 0 }); setEditing(customer); setError(''); setOpen(true); };
  const save = (event: FormEvent) => {
    event.preventDefault(); if (!draft.name.trim()) { setError('Customer name is required.'); return; }
    if (!Number.isFinite(Number(draft.creditLimit)) || Number(draft.creditLimit) < 0) { setError('Credit limit must be zero or a positive number.'); return; }
    const record = { ...draft, id: draft.id || uid('customer'), name: draft.name.trim(), creditLimit: Math.max(0, Number(draft.creditLimit) || 0), demo: editing ? editing.demo : demoMode };
    update((current) => ({ ...current, customers: editing ? current.customers.map((customer) => customer.id === editing.id ? record : customer) : [...current.customers, record] }));
    setOpen(false); showToast(editing ? 'Customer updated.' : 'Customer added.');
  };
  const openCollection = (customer: Customer) => {
    setCollectTarget(customer); setCollectionAmount(customerReceivables(state, customer.id));
    setCollectionMethod('Cash'); setCollectionBranch(branchOptions(state)[0]?.id || 'business'); setCollectionError('');
  };
  const saveCollection = (event: FormEvent) => {
    event.preventDefault();
    if (!collectTarget) return;
    try {
      const next = addCustomerPayment(state, collectTarget.id, collectionAmount, collectionBranch, collectionMethod);
      update(() => next); setCollectTarget(null); showToast('Customer credit payment recorded in the cashbook.');
    } catch (reason) { setCollectionError(reason instanceof Error ? reason.message : 'Payment could not be recorded.'); }
  };
  return <div className="module-page"><PageHeader title="Customers" subtitle="Customer records, purchase history, prescription references and credit balances" actions={<Button variant="accent" size="sm" icon="plus" onClick={showNew}>Add customer</Button>}/><div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search customers…"/></div><section className="panel table-panel">{filtered.length ? <div className="table-scroll"><table><thead><tr><th>Customer</th><th>Contact</th><th>Sales</th><th>Total purchases</th><th>Credit due</th><th className="align-right">Actions</th></tr></thead><tbody>{filtered.map((customer) => { const sales = state.sales.filter((sale) => sale.customerId === customer.id); const creditDue = customerReceivables(state, customer.id); return <tr key={customer.id}><td><strong>{customer.name}</strong><span className="cell-sub">{customer.email || 'No e-mail'}{customer.demo && <Badge tone="accent">Sample</Badge>}</span></td><td>{customer.phone || '—'}<span className="cell-sub">{customer.address || 'No address'}</span></td><td>{sales.length}</td><td>{formatMoney(sales.reduce((sum, sale) => sum + sale.total, 0), state.settings.currency)}</td><td><strong className={creditDue > 0 ? 'text-warning' : ''}>{formatMoney(creditDue, state.settings.currency)}</strong><span className="cell-sub">Limit {formatMoney(customer.creditLimit || 0, state.settings.currency)}</span></td><td><div className="row-actions"><Button size="sm" variant="ghost" onClick={() => setHistory(customer)}>History</Button>{creditDue > 0 && <Button size="sm" variant="outline" onClick={() => openCollection(customer)}>Collect payment</Button>}<button className="icon-button small" onClick={() => showEdit(customer)} aria-label="Edit customer"><Icon name="edit" size={16}/></button></div></td></tr>; })}</tbody></table></div> : <EmptyState icon="users" title={state.customers.length ? 'No customers match' : 'Add your first customer'} description={state.customers.length ? 'Try another search.' : 'Customer history and credit balances are calculated from recorded sales.'} action={!state.customers.length ? <Button size="sm" variant="accent" onClick={showNew}>Add customer</Button> : undefined}/>}</section>
    <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit customer' : 'Add customer'}><form onSubmit={save} className="modal-form"><Field label="Customer name"><TextInput value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} autoFocus/></Field><Field label="Phone"><TextInput value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })}/></Field><Field label="E-mail"><TextInput type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })}/></Field><Field label="Address"><TextInput value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })}/></Field><Field label="Credit limit" hint="Zero disables credit sales. Credit requires a registered customer."><TextInput type="number" min="0" step="0.01" value={draft.creditLimit ?? 0} onChange={(event) => setDraft({ ...draft, creditLimit: Number(event.target.value) })}/></Field>{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Save customer</Button></div></form></Modal>
    <Modal open={history !== null} onClose={() => setHistory(null)} title={`${history?.name || 'Customer'} history`} wide>{history ? <div className="customer-history"><p><strong>Outstanding credit:</strong> {formatMoney(customerReceivables(state, history.id), state.settings.currency)} · <strong>Credit limit:</strong> {formatMoney(history.creditLimit || 0, state.settings.currency)}</p>{customerReceivables(state, history.id) > 0 && <Button size="sm" variant="outline" onClick={() => { setHistory(null); openCollection(history); }}>Collect payment</Button>}<h3>Sales</h3>{state.sales.filter((sale) => sale.customerId === history.id).length ? <div className="table-scroll"><table><thead><tr><th>Invoice</th><th>Date</th><th>Total</th></tr></thead><tbody>{state.sales.filter((sale) => sale.customerId === history.id).map((sale) => <tr key={sale.id}><td>{sale.invoiceNumber}</td><td>{formatDate(sale.createdAt)}</td><td>{formatMoney(sale.total, state.settings.currency)}</td></tr>)}</tbody></table></div> : <p className="muted">No sales recorded for this customer.</p>}<h3>Prescription references</h3>{state.prescriptions.filter((prescription) => prescription.patientName === history.name).length ? state.prescriptions.filter((prescription) => prescription.patientName === history.name).map((prescription) => <div className="history-row" key={prescription.id}><strong>{prescription.prescriptionNumber}</strong><span>{prescription.prescriberName} · {prescription.status}</span></div>) : <p className="muted">No prescription references recorded.</p>}</div> : null}</Modal>
    <Modal open={collectTarget !== null} onClose={() => setCollectTarget(null)} title={`Collect payment — ${collectTarget?.name || 'customer'}`}><form onSubmit={saveCollection} className="modal-form"><p className="modal-subtitle">Outstanding credit: <strong>{formatMoney(collectTarget ? customerReceivables(state, collectTarget.id) : 0, state.settings.currency)}</strong>. Record a cash, card or bank-transfer payment against this balance.</p><div className="form-grid"><Field label="Payment amount"><TextInput type="number" min="0.01" step="0.01" value={collectionAmount || ''} onChange={(event) => setCollectionAmount(Number(event.target.value))} autoFocus/></Field><Field label="Payment method"><SelectInput value={collectionMethod} onChange={(event) => setCollectionMethod(event.target.value as PaymentMethod)}><option>Cash</option><option>Card</option><option>Bank transfer</option></SelectInput></Field><Field label="Branch" className="full"><SelectInput value={collectionBranch} onChange={(event) => setCollectionBranch(event.target.value)}>{branchOptions(state).map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</SelectInput></Field></div>{collectionError && <p className="form-error">{collectionError}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setCollectTarget(null)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Record payment</Button></div></form></Modal>
  </div>;
}

/* -------------------------------------------------------------------------- */
/* Prescriptions                                                              */
/* -------------------------------------------------------------------------- */

export function Prescriptions() {
  const { state, update, showToast } = useApp();
  const demoMode = isDemoSession(state);
  const [open, setOpen] = useState(false);
  const blankDraft = () => ({ patientName: '', patientReference: '', prescriberName: '', prescriptionDate: todayISO(), medicineIds: [] as string[], notes: '' });
  const [draft, setDraft] = useState(blankDraft);
  const [statusFilter, setStatusFilter] = useState('All');
  const [view, setView] = useState<Prescription | null>(null);
  const [error, setError] = useState('');
  const filtered = state.prescriptions.filter((prescription) => statusFilter === 'All' || prescription.status === statusFilter);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.patientName.trim() || !draft.prescriberName.trim() || !draft.prescriptionDate || !draft.medicineIds.length) { setError('Enter patient, prescriber, date and at least one medicine reference.'); return; }
    const prescription: Prescription = { id: uid('prescription'), demo: demoMode, prescriptionNumber: `RX-${Date.now().toString().slice(-6)}`, patientName: draft.patientName.trim(), patientReference: draft.patientReference.trim(), prescriberName: draft.prescriberName.trim(), prescriptionDate: draft.prescriptionDate, medicineIds: draft.medicineIds, notes: draft.notes.trim(), status: 'recorded' };
    update((current) => ({ ...current, prescriptions: [...current.prescriptions, prescription] }));
    setOpen(false); showToast('Prescription reference added to this session.');
  };
  return <div className="module-page">
    <PageHeader title="Prescription References" subtitle="Patient, prescriber and medicine references for the current session" actions={<Button variant="accent" size="sm" icon="plus" onClick={() => { setDraft(blankDraft()); setError(''); setOpen(true); }}>Add prescription</Button>}/>
    <div className="toolbar"><SelectInput value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter prescriptions"><option>All</option><option value="recorded">Recorded</option><option value="reviewed">Reviewed</option><option value="dispensed">Dispensed</option></SelectInput><span className="toolbar-count">{filtered.length} records</span></div>
    <section className="panel table-panel">{filtered.length ? <div className="table-scroll"><table><thead><tr><th>Prescription</th><th>Patient</th><th>Prescriber</th><th>Medicines</th><th>Status</th><th className="align-right">Actions</th></tr></thead><tbody>{filtered.map((prescription) => <tr key={prescription.id}><td><strong>{prescription.prescriptionNumber}</strong><span className="cell-sub">{formatDate(prescription.prescriptionDate)}{prescription.demo && <Badge tone="accent">Sample</Badge>}</span></td><td>{prescription.patientName}<span className="cell-sub">{prescription.patientReference || 'No patient reference'}</span></td><td>{prescription.prescriberName}</td><td>{prescription.medicineIds.length} reference{prescription.medicineIds.length === 1 ? '' : 's'}</td><td><StatusPill status={prescription.status}/></td><td><div className="row-actions">{prescription.status === 'recorded' && <Button size="sm" variant="outline" onClick={() => { update((current) => ({ ...current, prescriptions: current.prescriptions.map((entry) => entry.id === prescription.id ? { ...entry, status: 'reviewed' } : entry) })); showToast('Prescription reference marked reviewed.', 'info'); }}>Mark reviewed</Button>}<Button size="sm" variant="ghost" onClick={() => setView(prescription)}>View</Button></div></td></tr>)}</tbody></table></div> : <EmptyState icon="file" title="No prescriptions found" description={state.prescriptions.length ? 'Change the status filter to see other references.' : 'Add a prescription reference to link patient and medicine details.'}/>}</section>
    <Modal open={open} onClose={() => setOpen(false)} title="Add prescription reference" wide><form onSubmit={save} className="modal-form"><div className="form-grid"><Field label="Patient name"><TextInput value={draft.patientName} onChange={(event) => setDraft({ ...draft, patientName: event.target.value })} autoFocus/></Field><Field label="Patient reference"><TextInput value={draft.patientReference} onChange={(event) => setDraft({ ...draft, patientReference: event.target.value })}/></Field><Field label="Prescribing professional"><TextInput value={draft.prescriberName} onChange={(event) => setDraft({ ...draft, prescriberName: event.target.value })}/></Field><Field label="Prescription date"><TextInput type="date" value={draft.prescriptionDate} onChange={(event) => setDraft({ ...draft, prescriptionDate: event.target.value })}/></Field></div><Field label="Medicine references"><div className="checkbox-grid">{state.medicines.map((medicine) => <label key={medicine.id} className="checkbox-row"><input type="checkbox" checked={draft.medicineIds.includes(medicine.id)} onChange={(event) => setDraft({ ...draft, medicineIds: event.target.checked ? [...draft.medicineIds, medicine.id] : draft.medicineIds.filter((id) => id !== medicine.id) })}/><span>{medicine.name}</span></label>)}</div></Field><Field label="Notes"><TextArea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="Session notes only"/></Field>{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Add prescription</Button></div></form></Modal>
    <Modal open={view !== null} onClose={() => setView(null)} title={view?.prescriptionNumber || 'Prescription'}>{view && <div className="prescription-detail"><p><strong>Patient:</strong> {view.patientName} ({view.patientReference || 'no reference'})</p><p><strong>Prescriber:</strong> {view.prescriberName}</p><p><strong>Date:</strong> {formatDate(view.prescriptionDate)}</p><p><strong>Status:</strong> <StatusPill status={view.status}/></p><h3>Medicine references</h3><ul>{view.medicineIds.map((id) => <li key={id}>{state.medicines.find((medicine) => medicine.id === id)?.name || 'Unknown medicine'}</li>)}</ul><p><strong>Notes:</strong> {view.notes || 'No notes recorded.'}</p></div>}</Modal>
  </div>;
}

/* -------------------------------------------------------------------------- */
/* Expiry                                                                     */
/* -------------------------------------------------------------------------- */

export function Expiry({ navigate }: { navigate: (module: ModuleKey) => void }) {
  const { state, update, showToast } = useApp();
  const [filter, setFilter] = useState('Near expiry');
  const rows = useMemo(() => [...state.batches].filter((batch) => {
    const days = daysUntil(batch.expiryDate);
    return filter === 'All' || (filter === 'Expired' ? days < 0 : filter === 'Near expiry' ? batch.status === 'active' && days >= 0 && days <= state.settings.expiryWarningDays : batch.status !== 'active');
  }).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)), [state.batches, filter, state.settings.expiryWarningDays]);
  const segregate = (batch: Batch) => {
    update((current) => ({
      ...current,
      batches: current.batches.map((entry) => entry.id === batch.id ? { ...entry, status: 'segregated' as const } : entry),
      stockMovements: [...current.stockMovements, makeStockMovement({ demo: batch.demo, medicineId: batch.medicineId, batchId: batch.id, branchId: batch.branchId, type: 'segregation', quantity: 0, referenceId: batch.id, reason: 'Batch segregated from expiry review' })],
    }));
    showToast('Batch segregated; stock history preserved.', 'info');
  };
  const exportRows = () => {
    downloadText('pharma360-expiry-report.csv', toCSV([['Medicine', 'Batch', 'Branch', 'Expiry', 'Quantity', 'Status'], ...rows.map((batch) => [state.medicines.find((medicine) => medicine.id === batch.medicineId)?.name || '', batch.batchNumber, branchLabel(state, batch.branchId), batch.expiryDate, batch.quantity, batch.status])]), 'text/csv;charset=utf-8');
    showToast('Expiry report downloaded as CSV.', 'info');
  };
  return <div className="module-page"><PageHeader title="Expiry Management" subtitle="Batch-wise expiry tracking and segregation" actions={<><SelectInput value={String(state.settings.expiryWarningDays)} onChange={(event) => update((current) => ({ ...current, settings: { ...current.settings, expiryWarningDays: Number(event.target.value) } }))} aria-label="Expiry warning period"><option value="30">30 days</option><option value="90">90 days</option><option value="180">180 days</option></SelectInput><Button variant="ghost" size="sm" icon="download" onClick={exportRows}>Export CSV</Button></>}/><div className="filter-chips page-filters">{['Near expiry', 'Expired', 'Segregated', 'All'].map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div><section className="panel table-panel">{rows.length ? <div className="table-scroll"><table><thead><tr><th>Medicine</th><th>Batch</th><th>Branch</th><th>Expiry</th><th>Quantity</th><th>Return review</th><th className="align-right">Action</th></tr></thead><tbody>{rows.map((batch) => { const medicine = state.medicines.find((entry) => entry.id === batch.medicineId); const days = daysUntil(batch.expiryDate); return <tr key={batch.id}><td><strong>{medicine?.name}</strong><span className="cell-sub">{medicine?.genericName}</span></td><td className="mono">{batch.batchNumber}</td><td>{branchLabel(state, batch.branchId)}</td><td>{formatDate(batch.expiryDate)}<span className="cell-sub">{days < 0 ? `${Math.abs(days)} days ago` : `${days} days left`}</span></td><td>{batch.quantity} {medicine?.baseUnit}</td><td>{days < 0 ? 'Not eligible — expired' : 'Review supplier policy'}</td><td className="align-right">{batch.status === 'active' ? <Button size="sm" variant="ghost" onClick={() => segregate(batch)}>Segregate</Button> : <StatusPill status={batch.status}/>}</td></tr>; })}</tbody></table></div> : <EmptyState icon="clock" title="No batches in this view" description="Change the filter or receive stock with an expiry date." action={<Button size="sm" variant="ghost" onClick={() => navigate('inventory')}>Open inventory</Button>}/>}</section></div>;
}

/* -------------------------------------------------------------------------- */
/* Returns                                                                    */
/* -------------------------------------------------------------------------- */

export function Returns() {
  const { state, update, showToast } = useApp();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ type: 'sales' as 'sales' | 'purchase', referenceId: '', itemIndex: 0, batchId: '', quantity: 1, reason: '' });
  const [error, setError] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('Cash');
  const currency = state.settings.currency;
  const references = draft.type === 'sales'
    ? state.sales
    : state.purchases.filter((purchase) => purchase.status !== 'pending');
  const reference = references.find((entry) => entry.id === draft.referenceId);
  const items = reference ? reference.items : [];
  const selectedItem = items[draft.itemIndex];
  const returnable = reference ? returnableQuantity(state, draft.type, reference.id, draft.itemIndex) : 0;

  const batchCandidates = reference && selectedItem ? state.batches.filter((batch) => {
    if (batch.medicineId !== selectedItem.medicineId || batch.branchId !== reference.branchId) return false;
    if (draft.type === 'sales') return 'batchId' in selectedItem && batch.id === selectedItem.batchId;
    const purchase = reference as Purchase;
    const receiptBatchIds = purchase.receipts?.filter((receipt) => receipt.purchaseItemIndex === draft.itemIndex).map((receipt) => receipt.batchId) || [];
    if (receiptBatchIds.length) return receiptBatchIds.includes(batch.id);
    return batch.id === selectedItem.batchId || ('batchNumber' in selectedItem && batch.batchNumber === selectedItem.batchNumber);
  }) : [];
  const selectedBatch = batchCandidates.find((batch) => batch.id === draft.batchId) || batchCandidates[0];

  const firstReturnableReference = (type: 'sales' | 'purchase') => {
    if (type === 'sales') return state.sales.find((sale) => sale.items.some((_, index) => returnableQuantity(state, type, sale.id, index) > 0));
    return state.purchases.find((purchase) => purchase.status !== 'pending' && purchase.items.some((_, index) => returnableQuantity(state, type, purchase.id, index) > 0));
  };
  const openReturn = () => {
    const first = firstReturnableReference(draft.type);
    if (!first) { showToast(`No ${draft.type === 'sales' ? 'sales' : 'received purchases'} available for a return.`, 'error'); return; }
    setDraft({ ...draft, referenceId: first.id, itemIndex: 0, batchId: '', quantity: 1, reason: '' });
    setError(''); setRefundMethod('Cash'); setOpen(true);
  };

  let previewAmount = 0;
  if (reference && selectedItem && draft.quantity > 0 && draft.quantity <= returnable) {
    try {
      if (draft.type === 'sales' && 'unitPrice' in selectedItem) {
        previewAmount = saleReturnAmounts(reference as typeof state.sales[number], selectedItem, draft.quantity, selectedItem.quantity - returnable).refundAmount;
      } else if ('unitCost' in selectedItem) {
        previewAmount = roundMoney(draft.quantity * (selectedBatch?.purchasePrice ?? selectedItem.unitCost));
      }
    } catch { previewAmount = 0; }
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!reference || !selectedItem) { setError('Select a reference and item.'); return; }
    if (!Number.isFinite(draft.quantity) || draft.quantity <= 0 || draft.quantity > returnable) {
      setError(`Return quantity must be positive and no more than the ${returnable} unreturned units.`); return;
    }
    if (!draft.reason.trim()) { setError('Enter a return reason.'); return; }
    if (!selectedBatch) { setError('The original batch could not be found. Stock adjustment was not recorded.'); return; }
    const isSale = draft.type === 'sales';
    if (!isSale && (selectedBatch.status !== 'active' || daysUntil(selectedBatch.expiryDate) < 0)) {
      setError('Only active, unexpired batch stock can be returned to a supplier.'); return;
    }
    if (!isSale && selectedBatch.quantity < draft.quantity) { setError('Return quantity exceeds available stock in the selected batch.'); return; }

    const returnId = uid('return');
    const isSaleItem = 'unitPrice' in selectedItem;
    let refundAmount = 0;
    let revenueAdjustment: number | undefined;
    let cogsAdjustment: number | undefined;
    let taxAdjustment: number | undefined;
    let costPrice = selectedBatch.purchasePrice;
    if (isSale && isSaleItem) {
      const amounts = saleReturnAmounts(reference as typeof state.sales[number], selectedItem, draft.quantity, selectedItem.quantity - returnable);
      refundAmount = amounts.refundAmount;
      revenueAdjustment = amounts.revenueAdjustment;
      cogsAdjustment = amounts.cogsAdjustment;
      taxAdjustment = amounts.taxAdjustment;
      costPrice = selectedItem.costPrice;
    } else if (!isSale && 'unitCost' in selectedItem) {
      refundAmount = roundMoney(draft.quantity * selectedBatch.purchasePrice);
    } else {
      setError('The selected original item has invalid return data.'); return;
    }
    if (isSale && refundMethod === 'Credit') {
      const originalSale = reference as typeof state.sales[number];
      if (!originalSale.customerId || !salePayments(originalSale).some((payment) => payment.method === 'Credit')) {
        setError('Credit refunds require an original sale with a credit allocation and registered customer.'); return;
      }
      const creditAllocated = roundMoney(salePayments(originalSale).filter((payment) => payment.method === 'Credit').reduce((sum, payment) => sum + payment.amount, 0));
      const alreadyCredited = roundMoney(state.returns.filter((record) => record.type === 'sales' && record.referenceId === originalSale.id && record.refundMethod === 'Credit').reduce((sum, record) => sum + record.refundAmount, 0));
      const creditRefundAvailable = roundMoney(Math.max(0, creditAllocated - alreadyCredited));
      if (refundAmount > creditRefundAvailable + 0.001) { setError(`Credit refund cannot exceed the original sale's credit allocation of ${formatMoney(creditRefundAvailable, currency)}.`); return; }
      const outstanding = customerReceivables(state, originalSale.customerId);
      if (refundAmount > outstanding + 0.001) { setError(`Credit refund cannot exceed the customer's outstanding credit of ${formatMoney(outstanding, currency)}.`); return; }
    }
    const returnRecord = {
      id: returnId, demo: reference.demo, type: draft.type, referenceId: reference.id, branchId: reference.branchId,
      items: [{
        medicineId: selectedItem.medicineId, batchId: selectedBatch.id, quantity: draft.quantity,
        unitPrice: isSaleItem ? selectedItem.unitPrice : selectedItem.unitCost,
        costPrice, referenceItemIndex: draft.itemIndex,
      }],
      reason: draft.reason.trim(), refundAmount, revenueAdjustment, cogsAdjustment, taxAdjustment,
      refundMethod: isSale ? refundMethod : undefined, createdAt: new Date().toISOString(),
    };
    update((current) => ({
      ...current,
      returns: [...current.returns, returnRecord],
      batches: current.batches.map((entry) => entry.id === selectedBatch.id ? {
        ...entry,
        quantity: isSale ? roundMoney(entry.quantity + draft.quantity) : roundMoney(entry.quantity - draft.quantity),
        status: isSale && (daysUntil(entry.expiryDate) < 0 || entry.status !== 'active') ? 'segregated' as const : entry.status,
      } : entry),
      purchases: !isSale ? current.purchases.map((entry) => entry.id === reference.id ? {
        ...entry, creditAmount: roundMoney((entry.creditAmount || 0) + refundAmount),
      } : entry) : current.purchases,
      stockMovements: [...current.stockMovements, ...returnRecord.items.map((item) => makeStockMovement({ demo: returnRecord.demo, medicineId: item.medicineId, batchId: item.batchId, branchId: returnRecord.branchId, type: isSale ? 'sales-return' as const : 'purchase-return' as const, quantity: isSale ? item.quantity : -item.quantity, referenceId: returnId, reason: returnRecord.reason, createdAt: returnRecord.createdAt }))],
      financeEntries: [...current.financeEntries, {
        id: uid('finance'), demo: reference.demo, type: isSale ? 'expense' as const : 'income' as const,
        category: isSale ? 'Sales refund' : 'Purchase return',
        description: `Return for ${reference.id}`, amount: refundAmount, date: todayISO(),
        branchId: reference.branchId, returnId, paymentMethod: isSale ? refundMethod : undefined,
        customerId: isSale ? (reference as typeof state.sales[number]).customerId : undefined, nonCash: !isSale || refundMethod === 'Credit',
      }],
      auditLog: [...current.auditLog, {
        id: uid('audit'), demo: reference.demo, action: isSale ? 'Sales return recorded' : 'Purchase return recorded',
        detail: `${reference.id} · ${draft.quantity} units · ${formatMoney(refundAmount, currency)}`, createdAt: new Date().toISOString(),
      }],
    }));
    setOpen(false); setError('');
    showToast(`${isSale ? 'Sales refund' : 'Supplier credit'} recorded with stock and financial adjustment.`);
  };

  return <div className="module-page">
    <PageHeader title="Returns" subtitle="Sales returns, purchase returns, refunds and batch references" actions={<Button variant="accent" size="sm" icon="rotate" onClick={openReturn}>New return</Button>}/>
    <section className="panel table-panel">{state.returns.length ? <div className="table-scroll"><table><thead><tr><th>Type / reference</th><th>Reason</th><th>Items</th><th>Adjustment</th><th>Date</th></tr></thead><tbody>{[...state.returns].reverse().map((record) => <tr key={record.id}><td><strong>{record.type === 'sales' ? 'Sales return' : 'Purchase return'}</strong><span className="cell-sub">{record.referenceId}{record.demo && <Badge tone="accent">Sample</Badge>}</span></td><td>{record.reason}</td><td>{record.items.reduce((sum, item) => sum + item.quantity, 0)} units</td><td>{formatMoney(record.refundAmount, currency)}{record.type === 'purchase' && <span className="cell-sub">Supplier credit · non-cash</span>}</td><td>{formatDate(record.createdAt)}</td></tr>)}</tbody></table></div> : <EmptyState icon="rotate" title="No returns recorded" description="Create a return to adjust stock and record the financial adjustment."/>}</section>
    <Modal open={open} onClose={() => setOpen(false)} title="New return"><form onSubmit={save} className="modal-form">
      <div className="form-grid">
        <Field label="Return type"><SelectInput value={draft.type} onChange={(event) => {
          const type = event.target.value as 'sales' | 'purchase';
          const first = firstReturnableReference(type);
          setDraft({ ...draft, type, referenceId: first?.id || '', itemIndex: 0, batchId: '', quantity: 1 });
        }}><option value="sales">Sales return</option><option value="purchase">Purchase return</option></SelectInput></Field>
        <Field label="Reference"><SelectInput value={draft.referenceId} onChange={(event) => setDraft({ ...draft, referenceId: event.target.value, itemIndex: 0, batchId: '', quantity: 1 })}>{references.map((entry) => <option key={entry.id} value={entry.id}>{'invoiceNumber' in entry ? entry.invoiceNumber : entry.poNumber}</option>)}</SelectInput></Field>
        <Field label="Original item"><SelectInput value={draft.itemIndex} onChange={(event) => setDraft({ ...draft, itemIndex: Number(event.target.value), batchId: '', quantity: 1 })}>{items.map((item, index) => <option key={index} value={index}>{state.medicines.find((medicine) => medicine.id === item.medicineId)?.name || 'Medicine'} · qty {item.quantity} · {returnableQuantity(state, draft.type, reference?.id || '', index)} returnable</option>)}</SelectInput></Field>
        <Field label="Return quantity"><TextInput type="number" min="0.01" step="any" max={returnable} value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: Number(event.target.value) })}/></Field>
        {batchCandidates.length > 0 && <Field label="Original batch"><SelectInput value={selectedBatch?.id || ''} onChange={(event) => setDraft({ ...draft, batchId: event.target.value })}>{batchCandidates.map((batch) => <option key={batch.id} value={batch.id}>{batch.batchNumber} · {batch.quantity} in stock · expires {formatDate(batch.expiryDate)}</option>)}</SelectInput></Field>}
      </div>
      {draft.type === 'sales' && <Field label="Refund settlement" hint="Credit refunds reduce the customer receivable; other methods are cashbook refunds."><SelectInput value={refundMethod} onChange={(event) => setRefundMethod(event.target.value as PaymentMethod)}><option>Cash</option><option>Card</option><option>Bank transfer</option><option>Credit</option></SelectInput></Field>}
      <Field label="Reason"><TextArea value={draft.reason} onChange={(event) => setDraft({ ...draft, reason: event.target.value })} placeholder="Enter the actual return reason"/></Field>
      {selectedItem && <p className="modal-subtitle">Refund / supplier credit preview: <strong>{formatMoney(previewAmount, currency)}</strong>{draft.type === 'sales' && <span className="cell-sub"> Net revenue and tax are adjusted separately; cost of goods sold is reversed.</span>}</p>}
      {error && <p className="form-error">{error}</p>}
      <div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Record return</Button></div>
    </form></Modal>
  </div>;
}
