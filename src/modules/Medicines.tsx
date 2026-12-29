import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../state';
import { formatMoney, stockForMedicine, uid } from '../domain';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Icon, Modal, PageHeader, SearchBox, SelectInput, TextArea, TextInput } from '../components';
import type { Medicine, ModuleKey } from '../types';
import { isDemoSession } from '../moduleUtils';

const blankMedicine = (): Medicine => ({
  id: '', name: '', genericName: '', brand: '', manufacturer: '', category: '', dosageForm: 'Tablets', strength: '',
  packSize: 1, packUnit: 'box', baseUnit: 'strip', barcode: '', sku: '', purchasePrice: 0, retailPrice: 0,
  wholesalePrice: 0, taxRate: 0, prescriptionRequired: false, storageRequirements: '', minimumStock: 0, description: '',
});

export function Medicines({ navigate }: { navigate: (module: ModuleKey) => void }) {
  const { state, update, showToast } = useApp();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [editing, setEditing] = useState<Medicine | null>(null);
  const [draft, setDraft] = useState<Medicine>(blankMedicine);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Medicine | null>(null);
  const currency = state.settings.currency;
  const demoMode = isDemoSession(state);
  const categories = useMemo(() => ['All', ...new Set(state.medicines.map((medicine) => medicine.category).filter(Boolean))], [state.medicines]);
  const filtered = useMemo(() => state.medicines.filter((medicine) => {
    const query = search.trim().toLowerCase();
    return (category === 'All' || medicine.category === category) && (!query || `${medicine.name} ${medicine.genericName} ${medicine.brand} ${medicine.barcode} ${medicine.sku}`.toLowerCase().includes(query));
  }), [state.medicines, search, category]);

  // A separate boolean distinguishes a new record from edit mode.
  const [modalOpen, setModalOpen] = useState(false);
  const showNew = () => { setDraft(blankMedicine()); setFormError(''); setEditing(null); setModalOpen(true); };
  const showEdit = (medicine: Medicine) => { setDraft({ ...medicine }); setFormError(''); setEditing(medicine); setModalOpen(true); };
  const closeModal = () => { setModalOpen(false); setEditing(null); setDraft(blankMedicine()); setFormError(''); };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim() || !draft.genericName.trim()) { setFormError('Medicine name and generic/salt name are required.'); return; }
    if (draft.packSize <= 0 || draft.purchasePrice < 0 || draft.retailPrice < 0 || draft.wholesalePrice < 0 || draft.minimumStock < 0) {
      setFormError('Pack size must be positive and prices/minimum stock cannot be negative.'); return;
    }
    if (state.medicines.some((medicine) => medicine.id !== draft.id && medicine.barcode && medicine.barcode === draft.barcode)) {
      setFormError('This barcode is already assigned to another medicine.'); return;
    }
    const record: Medicine = { ...draft, id: draft.id || uid('med'), name: draft.name.trim(), genericName: draft.genericName.trim(), demo: editing ? editing.demo : demoMode };
    update((current) => ({
      ...current,
      medicines: editing ? current.medicines.map((medicine) => medicine.id === editing.id ? record : medicine) : [...current.medicines, record],
    }));
    showToast(editing ? 'Medicine updated.' : 'Medicine added. Receive a batch in Inventory to add stock.');
    closeModal();
  };

  const requestDelete = (medicine: Medicine) => {
    const related = state.batches.some((batch) => batch.medicineId === medicine.id) || state.sales.some((sale) => sale.items.some((item) => item.medicineId === medicine.id));
    if (related) { showToast('This medicine has batch or sales history and cannot be removed. Segregate or adjust its records instead.', 'error'); return; }
    setDeleteTarget(medicine);
  };

  const numberField = (key: 'packSize' | 'purchasePrice' | 'retailPrice' | 'wholesalePrice' | 'taxRate' | 'minimumStock', value: string) => {
    setDraft((current) => ({ ...current, [key]: Math.max(0, Number(value) || 0) }));
  };

  return <div className="module-page">
    <PageHeader title="Medicines" subtitle={`${state.medicines.length} medicine records · batch stock is managed separately in Inventory`} actions={<Button variant="accent" size="sm" icon="plus" onClick={showNew}>Add Medicine</Button>}/>
    <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search name, generic, barcode or SKU…"/><SelectInput value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category">{categories.map((item) => <option key={item}>{item}</option>)}</SelectInput><span className="toolbar-count">{filtered.length} shown</span></div>
    <section className="panel table-panel">
      {filtered.length ? <div className="table-scroll"><table><thead><tr><th>Medicine</th><th>Category / form</th><th>Barcode / SKU</th><th>Active stock</th><th>Retail price</th><th className="align-right">Actions</th></tr></thead><tbody>{filtered.map((medicine) => {
        const stock = stockForMedicine(state.batches, medicine.id);
        const low = stock < medicine.minimumStock;
        return <tr key={medicine.id}><td><div className="medicine-cell"><strong>{medicine.name}</strong><span>{medicine.genericName}{medicine.demo && <Badge tone="accent">Sample</Badge>}</span></div></td><td><span>{medicine.category || 'Uncategorised'}</span><span className="cell-sub">{medicine.dosageForm} · {medicine.strength}</span></td><td><span className="mono">{medicine.barcode || '—'}</span><span className="cell-sub">{medicine.sku || 'No SKU'}</span></td><td><strong className={low ? 'text-warning' : ''}>{stock.toLocaleString()}</strong><span className="cell-sub">min {medicine.minimumStock} {medicine.baseUnit}{stock !== 1 ? 's' : ''}</span></td><td>{formatMoney(medicine.retailPrice, currency)}</td><td><div className="row-actions"><Button size="sm" variant="ghost" icon="box" onClick={() => navigate('inventory')}>Batches</Button><button className="icon-button small" onClick={() => showEdit(medicine)} aria-label={`Edit ${medicine.name}`}><Icon name="edit" size={16}/></button><button className="icon-button small danger-icon" onClick={() => requestDelete(medicine)} aria-label={`Remove ${medicine.name}`}><Icon name="trash" size={16}/></button></div></td></tr>;
      })}</tbody></table></div> : <EmptyState icon="pill" title={state.medicines.length ? 'No medicines match' : 'Add your first medicine'} description={state.medicines.length ? 'Try a different search or category.' : 'Create a medicine record, then receive batch-wise stock in Inventory.'} action={!state.medicines.length ? <Button size="sm" variant="accent" icon="plus" onClick={showNew}>Add Medicine</Button> : undefined}/>} 
    </section>
    <Modal open={modalOpen} onClose={closeModal} title={editing ? 'Edit medicine' : 'Add medicine'} wide>
      <form onSubmit={save} className="modal-form">
        <div className="form-grid">
          <Field label="Medicine name"><TextInput value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Panadol Extra 500mg" autoFocus/></Field>
          <Field label="Generic / salt name"><TextInput value={draft.genericName} onChange={(event) => setDraft({ ...draft, genericName: event.target.value })} placeholder="e.g. Paracetamol"/></Field>
          <Field label="Brand"><TextInput value={draft.brand} onChange={(event) => setDraft({ ...draft, brand: event.target.value })}/></Field>
          <Field label="Manufacturer"><TextInput value={draft.manufacturer} onChange={(event) => setDraft({ ...draft, manufacturer: event.target.value })}/></Field>
          <Field label="Category"><TextInput value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} placeholder="e.g. Analgesics"/></Field>
          <Field label="Dosage form"><SelectInput value={draft.dosageForm} onChange={(event) => setDraft({ ...draft, dosageForm: event.target.value })}>{['Tablets', 'Capsules', 'Syrups', 'Injections', 'Creams', 'Ointments', 'Drops', 'Devices', 'Surgical supplies', 'General medical products'].map((form) => <option key={form}>{form}</option>)}</SelectInput></Field>
          <Field label="Strength"><TextInput value={draft.strength} onChange={(event) => setDraft({ ...draft, strength: event.target.value })} placeholder="e.g. 500mg"/></Field>
          <Field label="Barcode"><TextInput value={draft.barcode} onChange={(event) => setDraft({ ...draft, barcode: event.target.value })} placeholder="Scan or enter barcode"/></Field>
          <Field label="SKU"><TextInput value={draft.sku} onChange={(event) => setDraft({ ...draft, sku: event.target.value })}/></Field>
          <Field label="Minimum stock"><TextInput type="number" min="0" value={draft.minimumStock} onChange={(event) => numberField('minimumStock', event.target.value)}/></Field>
          <Field label="Base selling unit"><SelectInput value={draft.baseUnit} onChange={(event) => setDraft({ ...draft, baseUnit: event.target.value })}>{['tablet', 'capsule', 'strip', 'box', 'bottle', 'pack', 'piece', 'tube', 'vial'].map((unit) => <option key={unit}>{unit}</option>)}</SelectInput></Field>
          <Field label="Pack unit"><SelectInput value={draft.packUnit} onChange={(event) => setDraft({ ...draft, packUnit: event.target.value })}>{['box', 'pack', 'case', 'strip', 'piece'].map((unit) => <option key={unit}>{unit}</option>)}</SelectInput></Field>
          <Field label={`Units per ${draft.packUnit}`} hint="Used for validated pack ↔ base-unit conversion."><TextInput type="number" min="1" value={draft.packSize} onChange={(event) => numberField('packSize', event.target.value)}/></Field>
          <Field label="Purchase price"><TextInput type="number" min="0" step="0.01" value={draft.purchasePrice} onChange={(event) => numberField('purchasePrice', event.target.value)}/></Field>
          <Field label="Retail price"><TextInput type="number" min="0" step="0.01" value={draft.retailPrice} onChange={(event) => numberField('retailPrice', event.target.value)}/></Field>
          <Field label="Wholesale price"><TextInput type="number" min="0" step="0.01" value={draft.wholesalePrice} onChange={(event) => numberField('wholesalePrice', event.target.value)}/></Field>
          <Field label="Tax rate %"><TextInput type="number" min="0" max="100" value={draft.taxRate} onChange={(event) => numberField('taxRate', event.target.value)}/></Field>
          <Field label="Storage requirements" className="full"><TextInput value={draft.storageRequirements} onChange={(event) => setDraft({ ...draft, storageRequirements: event.target.value })} placeholder="e.g. Store below 25°C"/></Field>
          <Field label="Description" className="full"><TextArea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Optional product description"/></Field>
        </div>
        <label className="checkbox-row"><input type="checkbox" checked={draft.prescriptionRequired} onChange={(event) => setDraft({ ...draft, prescriptionRequired: event.target.checked })}/><span><strong>Prescription required</strong><small>Require a prescription reference when this medicine is sold.</small></span></label>
        {formError && <p className="form-error">{formError}</p>}
        <div className="modal-actions"><Button type="button" variant="ghost" onClick={closeModal}>Cancel</Button><Button type="submit" variant="accent" icon="check">{editing ? 'Save changes' : 'Add medicine'}</Button></div>
      </form>
    </Modal>
    <ConfirmDialog open={deleteTarget !== null} onClose={() => setDeleteTarget(null)} onConfirm={() => {
      if (!deleteTarget) return;
      update((current) => ({ ...current, medicines: current.medicines.filter((medicine) => medicine.id !== deleteTarget.id) }));
      showToast('Medicine removed from this session.'); setDeleteTarget(null);
    }} title="Remove medicine?" description={`Remove ${deleteTarget?.name || 'this medicine'} from the current session?`} warning="This is allowed only when the medicine has no batch or sales history. Export first if you need a copy." confirmLabel="Remove medicine" requireText="DELETE"/>
  </div>;
}
