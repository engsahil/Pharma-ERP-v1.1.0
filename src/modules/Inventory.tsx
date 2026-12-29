import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../state';
import { allocateBatches, batchLabel, daysUntil, formatDate, formatMoney, inventoryValue, makeStockMovement, stockForMedicine, todayISO, uid } from '../domain';
import { Badge, Button, EmptyState, Field, Icon, Modal, PageHeader, SearchBox, SelectInput, StatusPill, TextInput } from '../components';
import { branchLabel, branchOptions, BUSINESS_BRANCH_ID, downloadText, isDemoSession, toCSV } from '../moduleUtils';
import type { Batch, ModuleKey } from '../types';

interface BatchDraft {
  medicineId: string;
  branchId: string;
  batchNumber: string;
  expiryDate: string;
  manufacturingDate: string;
  quantity: number;
  purchasePrice: number;
  supplierId: string;
}

export function Inventory({ navigate }: { navigate: (module: ModuleKey) => void }) {
  const { state, update, showToast } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState('All');
  const [batchOpen, setBatchOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<Batch | null>(null);
  const [adjustment, setAdjustment] = useState(0);
  const [adjustReason, setAdjustReason] = useState('Reconciliation');
  const [formError, setFormError] = useState('');
  const options = branchOptions(state);
  const currency = state.settings.currency;
  const demoMode = isDemoSession(state);
  const [batchDraft, setBatchDraft] = useState<BatchDraft>({ medicineId: '', branchId: options[0]?.id || BUSINESS_BRANCH_ID, batchNumber: '', expiryDate: '', manufacturingDate: '', quantity: 0, purchasePrice: 0, supplierId: '' });
  const [transferDraft, setTransferDraft] = useState({ medicineId: '', sourceId: options[0]?.id || BUSINESS_BRANCH_ID, destinationId: '', quantity: 1 });

  const filtered = useMemo(() => state.batches.filter((batch) => {
    const medicine = state.medicines.find((entry) => entry.id === batch.medicineId);
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${medicine?.name || ''} ${medicine?.genericName || ''} ${batch.batchNumber}`.toLowerCase().includes(query);
    const matchesBranch = branchFilter === 'All' || batch.branchId === branchFilter;
    const days = daysUntil(batch.expiryDate);
    const matchesFilter = filter === 'All' ||
      (filter === 'Low stock' && stockForMedicine(state.batches, batch.medicineId) < (medicine?.minimumStock || 0)) ||
      (filter === 'Near expiry' && batch.status === 'active' && days >= 0 && days <= state.settings.expiryWarningDays) ||
      (filter === 'Expired' && days < 0) ||
      (filter === 'Segregated' && batch.status !== 'active');
    return matchesSearch && matchesBranch && matchesFilter;
  }), [state.batches, state.medicines, search, filter, branchFilter, state.settings.expiryWarningDays]);

  const openBatch = () => {
    const firstMedicine = state.medicines[0];
    setBatchDraft({ medicineId: firstMedicine?.id || '', branchId: options[0]?.id || BUSINESS_BRANCH_ID, batchNumber: '', expiryDate: '', manufacturingDate: '', quantity: 0, purchasePrice: firstMedicine?.purchasePrice || 0, supplierId: state.suppliers[0]?.id || '' });
    setFormError(''); setBatchOpen(true);
  };
  const openTransfer = () => {
    const firstMedicine = state.medicines[0];
    setTransferDraft({ medicineId: firstMedicine?.id || '', sourceId: options[0]?.id || BUSINESS_BRANCH_ID, destinationId: options[1]?.id || '', quantity: 1 });
    setFormError(''); setTransferOpen(true);
  };

  const saveBatch = (event: FormEvent) => {
    event.preventDefault();
    if (!batchDraft.medicineId || !batchDraft.branchId || !batchDraft.batchNumber.trim() || !batchDraft.expiryDate) {
      setFormError('Select a medicine and branch, and enter batch number and expiry date.'); return;
    }
    if (!Number.isFinite(batchDraft.quantity) || !Number.isFinite(batchDraft.purchasePrice) || batchDraft.quantity <= 0 || batchDraft.purchasePrice < 0) { setFormError('Quantity must be positive and purchase price cannot be negative.'); return; }
    if (state.batches.some((batch) => batch.medicineId === batchDraft.medicineId && batch.branchId === batchDraft.branchId && batch.batchNumber.toLowerCase() === batchDraft.batchNumber.trim().toLowerCase())) {
      setFormError('This batch already exists for the medicine and branch. Batches are never merged; enter a distinct batch or edit the existing record.'); return;
    }
    const medicine = state.medicines.find((entry) => entry.id === batchDraft.medicineId);
    const batch: Batch = {
      id: uid('batch'), demo: demoMode, medicineId: batchDraft.medicineId, branchId: batchDraft.branchId,
      batchNumber: batchDraft.batchNumber.trim(), expiryDate: batchDraft.expiryDate, manufacturingDate: batchDraft.manufacturingDate,
      quantity: batchDraft.quantity, purchasePrice: batchDraft.purchasePrice, supplierId: batchDraft.supplierId,
      receivedDate: todayISO(), status: 'active',
    };
    update((current) => ({ ...current, batches: [...current.batches, batch], stockMovements: [...current.stockMovements, makeStockMovement({ demo: demoMode, medicineId: batch.medicineId, batchId: batch.id, branchId: batch.branchId, type: 'receipt', quantity: batch.quantity, referenceId: batch.id, reason: 'Manual batch receipt' })] }));
    showToast(`Batch ${batch.batchNumber} received for ${medicine?.name || 'medicine'}.`); setBatchOpen(false);
  };

  const saveAdjustment = (event: FormEvent) => {
    event.preventDefault();
    if (!adjustTarget) return;
    if (!Number.isFinite(adjustment) || adjustment === 0) { setFormError('Enter a non-zero adjustment quantity.'); return; }
    if (adjustTarget.quantity + adjustment < 0) { setFormError('Adjustment cannot make batch quantity negative.'); return; }
    const nextStatus = adjustReason === 'Damaged' ? 'damaged' as const : adjustReason === 'Lost' ? 'lost' as const : adjustTarget.status;
    update((current) => ({
      ...current,
      batches: current.batches.map((batch) => batch.id === adjustTarget.id ? { ...batch, quantity: batch.quantity + adjustment, status: nextStatus } : batch),
      stockMovements: [...current.stockMovements, makeStockMovement({ demo: adjustTarget.demo, medicineId: adjustTarget.medicineId, batchId: adjustTarget.id, branchId: adjustTarget.branchId, type: 'adjustment', quantity: adjustment, referenceId: adjustTarget.id, reason: adjustReason })],
      auditLog: [...current.auditLog, { id: uid('audit'), demo: demoMode, action: 'Stock adjustment', detail: `${adjustTarget.batchNumber}: ${adjustment > 0 ? '+' : ''}${adjustment} · ${adjustReason}`, createdAt: new Date().toISOString() }],
    }));
    showToast('Stock adjustment recorded for the individual batch.'); setAdjustTarget(null); setFormError('');
  };

  const segregateBatch = (batch: Batch) => {
    update((current) => ({
      ...current,
      batches: current.batches.map((entry) => entry.id === batch.id ? { ...entry, status: 'segregated' as const } : entry),
      stockMovements: [...current.stockMovements, makeStockMovement({ demo: batch.demo, medicineId: batch.medicineId, batchId: batch.id, branchId: batch.branchId, type: 'segregation', quantity: 0, referenceId: batch.id, reason: 'Batch segregated' })],
    }));
    showToast('Batch segregated; its quantity and movement history are preserved.', 'info');
  };

  const saveTransfer = (event: FormEvent) => {
    event.preventDefault();
    if (!transferDraft.medicineId || !transferDraft.sourceId || !transferDraft.destinationId) { setFormError('Select medicine, source and destination.'); return; }
    if (transferDraft.sourceId === transferDraft.destinationId) { setFormError('Source and destination must be different.'); return; }
    try {
      const allocations = allocateBatches(state.batches, transferDraft.medicineId, transferDraft.sourceId, transferDraft.quantity, state.settings.issueStrategy);
      const transferId = uid('transfer');
      const transferredAt = new Date().toISOString();
      const destinationBatches: Batch[] = allocations.map(({ batch, quantity }) => ({
        ...batch, id: uid('batch'), branchId: transferDraft.destinationId, quantity,
        receivedDate: batch.receivedDate, demo: batch.demo,
      }));
      const transferMovements = allocations.flatMap(({ batch, quantity }, index) => {
        const destination = destinationBatches[index];
        return [
          makeStockMovement({ demo: batch.demo, medicineId: batch.medicineId, batchId: batch.id, branchId: transferDraft.sourceId, type: 'transfer-out', quantity: -quantity, referenceId: transferId, reason: `Transfer to ${branchLabel(state, transferDraft.destinationId)}`, createdAt: transferredAt }),
          makeStockMovement({ demo: batch.demo, medicineId: batch.medicineId, batchId: destination.id, branchId: transferDraft.destinationId, type: 'transfer-in', quantity, referenceId: transferId, reason: `Transfer from ${branchLabel(state, transferDraft.sourceId)}`, createdAt: transferredAt }),
        ];
      });
      update((current) => ({
        ...current,
        batches: current.batches.map((batch) => {
          const allocation = allocations.find((entry) => entry.batch.id === batch.id);
          return allocation ? { ...batch, quantity: batch.quantity - allocation.quantity } : batch;
        }).concat(destinationBatches),
        stockMovements: [...current.stockMovements, ...transferMovements],
        auditLog: [...current.auditLog, { id: uid('audit'), demo: demoMode, action: 'Stock transfer', detail: `${transferDraft.quantity} units of ${transferDraft.medicineId} from ${branchLabel(state, transferDraft.sourceId)} to ${branchLabel(state, transferDraft.destinationId)}`, createdAt: new Date().toISOString() }],
      }));
      showToast('Transfer completed using the configured FEFO/FIFO strategy.'); setTransferOpen(false);
    } catch (error) { setFormError(error instanceof Error ? error.message : 'Transfer could not be completed.'); }
  };

  const movementRows = useMemo(() => [...state.stockMovements]
    .filter((movement) => {
      const medicine = state.medicines.find((entry) => entry.id === movement.medicineId);
      const batch = state.batches.find((entry) => entry.id === movement.batchId);
      const query = search.trim().toLowerCase();
      const matchesBranch = branchFilter === 'All' || movement.branchId === branchFilter;
      const matchesSearch = !query || `${medicine?.name || ''} ${batch?.batchNumber || ''} ${movement.referenceId || ''} ${movement.reason || ''}`.toLowerCase().includes(query);
      return matchesBranch && matchesSearch;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [state.stockMovements, state.medicines, state.batches, search, branchFilter]);
  const exportMovements = () => {
    downloadText('pharma360-stock-movements.csv', toCSV([
      ['Date', 'Medicine', 'Batch', 'Branch', 'Type', 'Quantity', 'Reference', 'Reason'],
      ...movementRows.map((movement) => [formatDate(movement.createdAt), state.medicines.find((entry) => entry.id === movement.medicineId)?.name || '', state.batches.find((entry) => entry.id === movement.batchId)?.batchNumber || movement.batchId || '', branchLabel(state, movement.branchId), movement.type, movement.quantity, movement.referenceId || '', movement.reason || '']),
    ]), 'text/csv;charset=utf-8');
    showToast('Stock movement ledger downloaded as CSV.', 'info');
  };

  const kpis = [
    { label: 'Sellable units', value: state.batches.filter((batch) => batch.status === 'active' && daysUntil(batch.expiryDate) >= 0).reduce((sum, batch) => sum + batch.quantity, 0).toLocaleString(), icon: 'box' as const },
    { label: 'Inventory value', value: formatMoney(inventoryValue(state.batches), currency), icon: 'wallet' as const },
    { label: 'Low-stock medicines', value: state.medicines.filter((medicine) => stockForMedicine(state.batches, medicine.id) < medicine.minimumStock).length.toString(), icon: 'alert' as const },
    { label: 'Batches tracked', value: state.batches.length.toString(), icon: 'layers' as const },
  ];

  return <div className="module-page">
    <PageHeader title="Inventory" subtitle={`Batch-wise stock · ${state.settings.issueStrategy} issue strategy · individual expiry and purchase details preserved`} actions={<><Button variant="ghost" size="sm" icon="branch" onClick={openTransfer}>Transfer stock</Button><Button variant="accent" size="sm" icon="plus" onClick={openBatch}>Receive batch</Button></>}/>
    <div className="kpi-grid kpi-grid-four">{kpis.map((kpi) => <article className="kpi-card compact" key={kpi.label}><span className="kpi-icon"><Icon name={kpi.icon}/></span><span className="kpi-label">{kpi.label}</span><strong className="kpi-value">{kpi.value}</strong></article>)}</div>
    <div className="toolbar inventory-toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search medicine or batch…"/><SelectInput value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)} aria-label="Filter by branch"><option value="All">All branches</option>{options.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</SelectInput><div className="filter-chips">{['All', 'Low stock', 'Near expiry', 'Expired', 'Segregated'].map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div></div>
    <section className="panel table-panel">
      {filtered.length ? <div className="table-scroll"><table><thead><tr><th>Medicine</th><th>Branch</th><th>Batch</th><th>Expiry</th><th>Quantity</th><th>Purchase price</th><th>Status</th><th className="align-right">Actions</th></tr></thead><tbody>{filtered.map((batch) => {
        const medicine = state.medicines.find((entry) => entry.id === batch.medicineId);
        const label = batchLabel(batch, state.settings.expiryWarningDays);
        const low = stockForMedicine(state.batches, batch.medicineId) < (medicine?.minimumStock || 0);
        return <tr key={batch.id}><td><strong>{medicine?.name || 'Unknown medicine'}</strong><span className="cell-sub">{medicine?.genericName}{batch.demo && <Badge tone="accent">Sample</Badge>}</span></td><td>{branchLabel(state, batch.branchId)}</td><td className="mono">{batch.batchNumber}</td><td>{formatDate(batch.expiryDate)}<span className="cell-sub">{daysUntil(batch.expiryDate) < 0 ? `${Math.abs(daysUntil(batch.expiryDate))} days ago` : `${daysUntil(batch.expiryDate)} days left`}</span></td><td><strong>{batch.quantity}</strong> <span className="muted">{medicine?.baseUnit || 'units'}</span>{low && <span className="cell-sub text-warning">Below minimum</span>}</td><td>{formatMoney(batch.purchasePrice, currency)}</td><td><StatusPill status={batch.status !== 'active' ? batch.status : label}/></td><td><div className="row-actions"><Button size="sm" variant="ghost" onClick={() => { setAdjustTarget(batch); setAdjustment(0); setAdjustReason('Reconciliation'); setFormError(''); }}>Adjust</Button>{batch.status === 'active' && <button className="icon-button small" title="Segregate batch" onClick={() => segregateBatch(batch)}><Icon name="lock" size={15}/></button>}</div></td></tr>;
      })}</tbody></table></div> : <EmptyState icon="box" title={state.batches.length ? 'No batches match' : 'No batch stock yet'} description={state.batches.length ? 'Change your search, branch or filter.' : 'Receive a batch to track quantity, expiry and purchase price individually.'} action={!state.batches.length ? <Button size="sm" variant="accent" icon="plus" onClick={openBatch}>Receive batch</Button> : undefined}/>} 
    </section>
    <div className="module-note-row"><p className="module-note">Batches are never merged. Transfers create separate destination batches with the original expiry and purchase details.</p><Button size="sm" variant="ghost" onClick={() => navigate('expiry')}>Open expiry report</Button></div>
    <section className="panel table-panel movement-ledger">
      <div className="panel-head"><div><h2>Stock movement history</h2><p>Signed quantity changes and status events · {movementRows.length} shown</p></div><Button size="sm" variant="ghost" icon="download" onClick={exportMovements}>Export ledger</Button></div>
      {movementRows.length ? <div className="table-scroll"><table><thead><tr><th>Date</th><th>Medicine / batch</th><th>Branch</th><th>Event</th><th className="align-right">Quantity</th><th>Reference / reason</th></tr></thead><tbody>{movementRows.map((movement) => { const medicine = state.medicines.find((entry) => entry.id === movement.medicineId); const batch = state.batches.find((entry) => entry.id === movement.batchId); return <tr key={movement.id}><td>{formatDate(movement.createdAt)}{movement.demo && <Badge tone="accent">Sample</Badge>}</td><td><strong>{medicine?.name || 'Unknown medicine'}</strong><span className="cell-sub">{batch?.batchNumber || movement.batchId || 'No batch reference'}</span></td><td>{branchLabel(state, movement.branchId)}</td><td>{movement.type.replaceAll('-', ' ')}</td><td className={`align-right ${movement.quantity > 0 ? 'text-success' : movement.quantity < 0 ? 'text-danger' : ''}`}>{movement.quantity > 0 ? '+' : ''}{movement.quantity}</td><td><span>{movement.referenceId || '—'}</span><span className="cell-sub">{movement.reason || 'No reason recorded'}</span></td></tr>; })}</tbody></table></div> : <EmptyState icon="activity" title={state.stockMovements.length ? 'No movements match' : 'No stock movements yet'} description={state.stockMovements.length ? 'Change the search or branch filter.' : 'Receive, sell, return, adjust, transfer or segregate stock to build the ledger.'}/>} 
    </section>

    <Modal open={batchOpen} onClose={() => setBatchOpen(false)} title="Receive a batch" wide>
      <form onSubmit={saveBatch} className="modal-form"><div className="form-grid">
        <Field label="Medicine"><SelectInput value={batchDraft.medicineId} onChange={(event) => { const medicine = state.medicines.find((entry) => entry.id === event.target.value); setBatchDraft({ ...batchDraft, medicineId: event.target.value, purchasePrice: medicine?.purchasePrice || 0 }); }}><option value="">Select medicine</option>{state.medicines.map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.name}</option>)}</SelectInput></Field>
        <Field label="Branch / stock location"><SelectInput value={batchDraft.branchId} onChange={(event) => setBatchDraft({ ...batchDraft, branchId: event.target.value })}>{options.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</SelectInput></Field>
        <Field label="Batch number"><TextInput value={batchDraft.batchNumber} onChange={(event) => setBatchDraft({ ...batchDraft, batchNumber: event.target.value })} placeholder="Enter supplier batch"/></Field>
        <Field label="Supplier"><SelectInput value={batchDraft.supplierId} onChange={(event) => setBatchDraft({ ...batchDraft, supplierId: event.target.value })}><option value="">No supplier linked</option>{state.suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.companyName}</option>)}</SelectInput></Field>
        <Field label="Expiry date"><TextInput type="date" value={batchDraft.expiryDate} onChange={(event) => setBatchDraft({ ...batchDraft, expiryDate: event.target.value })}/></Field>
        <Field label="Manufacturing date"><TextInput type="date" value={batchDraft.manufacturingDate} onChange={(event) => setBatchDraft({ ...batchDraft, manufacturingDate: event.target.value })}/></Field>
        <Field label="Quantity received"><TextInput type="number" min="1" value={batchDraft.quantity || ''} onChange={(event) => setBatchDraft({ ...batchDraft, quantity: Number(event.target.value) })}/></Field>
        <Field label="Purchase price / unit"><TextInput type="number" min="0" step="0.01" value={batchDraft.purchasePrice} onChange={(event) => setBatchDraft({ ...batchDraft, purchasePrice: Number(event.target.value) })}/></Field>
      </div>{formError && <p className="form-error">{formError}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setBatchOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Receive batch</Button></div></form>
    </Modal>

    <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Transfer stock" wide>
      <form onSubmit={saveTransfer} className="modal-form"><div className="form-grid">
        <Field label="Medicine"><SelectInput value={transferDraft.medicineId} onChange={(event) => setTransferDraft({ ...transferDraft, medicineId: event.target.value })}><option value="">Select medicine</option>{state.medicines.map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.name}</option>)}</SelectInput></Field>
        <Field label="Quantity"><TextInput type="number" min="1" value={transferDraft.quantity} onChange={(event) => setTransferDraft({ ...transferDraft, quantity: Number(event.target.value) })}/></Field>
        <Field label="Source"><SelectInput value={transferDraft.sourceId} onChange={(event) => setTransferDraft({ ...transferDraft, sourceId: event.target.value })}>{options.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</SelectInput></Field>
        <Field label="Destination"><SelectInput value={transferDraft.destinationId} onChange={(event) => setTransferDraft({ ...transferDraft, destinationId: event.target.value })}><option value="">Select destination</option>{options.filter((branch) => branch.id !== transferDraft.sourceId).map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</SelectInput></Field>
      </div><p className="modal-subtitle">Allocation uses <strong>{state.settings.issueStrategy}</strong>. Expiry and purchase information stays attached to each transferred batch.</p>{formError && <p className="form-error">{formError}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setTransferOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="branch">Transfer stock</Button></div></form>
    </Modal>

    <Modal open={adjustTarget !== null} onClose={() => setAdjustTarget(null)} title="Adjust batch stock">
      <form onSubmit={saveAdjustment} className="modal-form"><p className="modal-subtitle">Batch <strong>{adjustTarget?.batchNumber}</strong> · current quantity <strong>{adjustTarget?.quantity}</strong>. Use a negative quantity to remove stock.</p><Field label="Adjustment quantity"><TextInput type="number" step="1" value={adjustment} onChange={(event) => setAdjustment(Number(event.target.value))} autoFocus/></Field><Field label="Reason"><SelectInput value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)}>{['Reconciliation', 'Damaged', 'Lost', 'Correction'].map((reason) => <option key={reason}>{reason}</option>)}</SelectInput></Field>{formError && <p className="form-error">{formError}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setAdjustTarget(null)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Record adjustment</Button></div></form>
    </Modal>
  </div>;
}
