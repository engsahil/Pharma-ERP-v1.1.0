import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../state';
import { daysUntil, filterSessionByDate, formatDate, formatMoney, inventoryValue, profitAndLoss, purchaseTotal, salePaymentLabel, supplierPayables, uid } from '../domain';
import { Badge, Button, EmptyState, Field, Icon, Modal, PageHeader, SearchBox, SelectInput, StatusPill, TextInput } from '../components';
import { branchLabel, branchOptions, downloadText, isDemoSession, toCSV } from '../moduleUtils';
import type { Branch, Employee, ModuleKey, Owner } from '../types';

/* -------------------------------------------------------------------------- */
/* Team profiles                                                              */
/* -------------------------------------------------------------------------- */

const TEAM_ROLES: Owner['role'][] = ['Owner', 'Manager', 'Pharmacist', 'Cashier', 'Viewer'];

export function Employees() {
  const { state, update, showToast } = useApp();
  const demoMode = isDemoSession(state);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [draft, setDraft] = useState<Employee>({ id: '', fullName: '', username: '', role: 'Cashier', active: true });
  const [error, setError] = useState('');
  const showNew = () => { setDraft({ id: '', fullName: '', username: '', role: 'Cashier', active: true }); setEditing(null); setError(''); setOpen(true); };
  const showEdit = (employee: Employee) => { setDraft({ ...employee }); setEditing(employee); setError(''); setOpen(true); };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.fullName.trim() || !draft.username.trim()) { setError('Full name and staff ID are required.'); return; }
    if (state.employees.some((employee) => employee.id !== draft.id && employee.username.toLowerCase() === draft.username.trim().toLowerCase())) { setError('Staff ID already exists.'); return; }
    const record: Employee = { ...draft, id: draft.id || uid('employee'), fullName: draft.fullName.trim(), username: draft.username.trim(), demo: editing ? editing.demo : demoMode };
    update((current) => ({
      ...current,
      employees: editing ? current.employees.map((employee) => employee.id === editing.id ? record : employee) : [...current.employees, record],
      owner: current.owner && editing && current.owner.id === editing.id ? { ...current.owner, fullName: record.fullName, username: record.username } : current.owner,
    }));
    setOpen(false); showToast(editing ? 'Team profile updated.' : 'Team profile added.');
  };
  return <div className="module-page">
    <PageHeader title="Team" subtitle="Session-only team profiles and organizational roles" actions={<Button variant="accent" size="sm" icon="plus" onClick={showNew}>Add team member</Button>}/>
    <section className="panel table-panel">{state.employees.length ? <div className="table-scroll"><table><thead><tr><th>Employee</th><th>Staff ID</th><th>Role</th><th>Status</th><th className="align-right">Actions</th></tr></thead><tbody>{state.employees.map((employee) => <tr key={employee.id}><td><strong>{employee.fullName}</strong>{employee.demo && <Badge tone="accent">Sample</Badge>}</td><td className="mono">{employee.username}</td><td>{employee.role}</td><td><StatusPill status={employee.active ? 'active' : 'inactive'}/></td><td><div className="row-actions"><Button size="sm" variant="ghost" onClick={() => showEdit(employee)}>Edit</Button>{employee.role !== 'Owner' && <Button size="sm" variant="ghost" onClick={() => { update((current) => ({ ...current, employees: current.employees.map((entry) => entry.id === employee.id ? { ...entry, active: !entry.active } : entry) })); showToast('Team profile status updated.'); }}>{employee.active ? 'Deactivate' : 'Activate'}</Button>}</div></td></tr>)}</tbody></table></div> : <EmptyState icon="users" title="No team profiles" description="Add a team profile for this session." action={<Button size="sm" variant="accent" onClick={showNew}>Add team member</Button>}/>}</section>
    <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit team profile' : 'Add team profile'}><form onSubmit={save} className="modal-form"><div className="form-grid"><Field label="Full name"><TextInput value={draft.fullName} onChange={(event) => setDraft({ ...draft, fullName: event.target.value })} autoFocus/></Field><Field label="Staff ID"><TextInput value={draft.username} onChange={(event) => setDraft({ ...draft, username: event.target.value })}/></Field><Field label="Role"><SelectInput value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value as Owner['role'] })}>{TEAM_ROLES.map((role) => <option key={role}>{role}</option>)}</SelectInput></Field><Field label="Status"><SelectInput value={String(draft.active)} onChange={(event) => setDraft({ ...draft, active: event.target.value === 'true' })}><option value="true">Active</option><option value="false">Inactive</option></SelectInput></Field></div>{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Save team profile</Button></div></form></Modal>
  </div>;
}

/* -------------------------------------------------------------------------- */
/* Branches                                                                   */
/* -------------------------------------------------------------------------- */

export function Branches() {
  const { state, update, showToast } = useApp();
  const demoMode = isDemoSession(state);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [draft, setDraft] = useState<Branch>({ id: '', name: '', address: '', city: '', country: '', phone: '' });
  const [error, setError] = useState('');
  const showNew = () => { setDraft({ id: '', name: '', address: '', city: '', country: '', phone: '' }); setEditing(null); setError(''); setOpen(true); };
  const showEdit = (branch: Branch) => { setDraft({ ...branch }); setEditing(branch); setError(''); setOpen(true); };
  const save = (event: FormEvent) => {
    event.preventDefault(); if (!draft.name.trim()) { setError('Branch name is required.'); return; }
    const record = { ...draft, id: draft.id || uid('branch'), name: draft.name.trim(), demo: editing ? editing.demo : demoMode };
    update((current) => ({ ...current, branches: editing ? current.branches.map((branch) => branch.id === editing.id ? record : branch) : [...current.branches, record] })); setOpen(false); showToast(editing ? 'Branch updated.' : 'Branch added.');
  };
  return <div className="module-page"><PageHeader title="Multi-Branch Management" subtitle="Branch profiles, branch stock and consolidated reporting" actions={<Button variant="accent" size="sm" icon="plus" onClick={showNew}>Add branch</Button>}/><div className="branch-grid">{state.branches.map((branch) => { const sales = state.sales.filter((sale) => sale.branchId === branch.id); const purchases = state.purchases.filter((purchase) => purchase.branchId === branch.id); const stock = state.batches.filter((batch) => batch.branchId === branch.id && batch.status === 'active'); return <article className="panel branch-card" key={branch.id}><div className="branch-card-head"><span className="branch-icon"><Icon name="branch"/></span><div><h2>{branch.name}</h2><p>{[branch.city, branch.country].filter(Boolean).join(', ') || 'Location not entered'}</p></div><Button size="sm" variant="ghost" onClick={() => showEdit(branch)}>Edit</Button></div><div className="branch-stats"><div><span>Sales</span><strong>{formatMoney(sales.reduce((sum, sale) => sum + sale.total, 0), state.settings.currency)}</strong></div><div><span>Purchases</span><strong>{formatMoney(purchases.reduce((sum, purchase) => sum + purchaseTotal(purchase), 0), state.settings.currency)}</strong></div><div><span>Stock value</span><strong>{formatMoney(inventoryValue(stock), state.settings.currency)}</strong></div></div><p className="fine-print">{branch.address || 'No address entered'} · {branch.phone || 'No phone'}</p></article>; })}</div>{!state.branches.length && <EmptyState icon="branch" title="No branches configured" description="Add a branch only when your business needs multiple locations." action={<Button size="sm" variant="outline" onClick={showNew}>Add branch</Button>}/>}
    <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit branch' : 'Add branch'}><form onSubmit={save} className="modal-form"><Field label="Branch name"><TextInput value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Main Branch" autoFocus/></Field><Field label="Address"><TextInput value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })}/></Field><div className="form-grid"><Field label="City"><TextInput value={draft.city} onChange={(event) => setDraft({ ...draft, city: event.target.value })} placeholder="Enter city"/></Field><Field label="Country"><TextInput value={draft.country} onChange={(event) => setDraft({ ...draft, country: event.target.value })} placeholder="Enter country"/></Field></div><Field label="Phone"><TextInput value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })}/></Field>{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Save branch</Button></div></form></Modal>
  </div>;
}

/* -------------------------------------------------------------------------- */
/* Reports                                                                    */
/* -------------------------------------------------------------------------- */

type ReportRow = (string | number)[][];

export function Reports() {
  const { state, showToast } = useApp();
  const [type, setType] = useState('sales');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const currency = state.settings.currency;
  const { headers, rows } = useMemo(() => {
    const filteredState = filterSessionByDate(state, from, to);
    const sales = filteredState.sales;
    const purchases = filteredState.purchases;
    if (type === 'sales') return { headers: ['Invoice', 'Date', 'Customer', 'Branch', 'Payment', 'Total'], rows: sales.map((sale) => [sale.invoiceNumber, formatDate(sale.createdAt), state.customers.find((customer) => customer.id === sale.customerId)?.name || 'Walk-in Customer', branchLabel(state, sale.branchId), salePaymentLabel(sale, currency), sale.total]) };
    if (type === 'purchases') return { headers: ['Order', 'Date', 'Supplier', 'Branch', 'Status', 'Total'], rows: purchases.map((purchase) => [purchase.poNumber, formatDate(purchase.createdAt), state.suppliers.find((supplier) => supplier.id === purchase.supplierId)?.companyName || '', branchLabel(state, purchase.branchId), purchase.status, purchaseTotal(purchase)]) };
    if (type === 'stock') return { headers: ['Medicine', 'Batch', 'Branch', 'Expiry', 'Quantity', 'Value'], rows: state.batches.map((batch) => [state.medicines.find((medicine) => medicine.id === batch.medicineId)?.name || '', batch.batchNumber, branchLabel(state, batch.branchId), batch.expiryDate, batch.quantity, round(batch.quantity * batch.purchasePrice)]) };
    if (type === 'expiry') return { headers: ['Medicine', 'Batch', 'Expiry', 'Status'], rows: state.batches.map((batch) => [state.medicines.find((medicine) => medicine.id === batch.medicineId)?.name || '', batch.batchNumber, batch.expiryDate, batch.status]) };
    if (type === 'profit') { const pl = profitAndLoss(filteredState); return { headers: ['Measure', 'Amount'], rows: [['Net sales revenue', pl.revenue], ['Cost of goods sold', pl.cogs], ['Gross profit', pl.grossProfit], ['Other income', pl.otherIncome], ['Operating expenses', pl.expenses], ['Net profit', pl.netProfit]] }; }
    if (type === 'supplier') return { headers: ['Supplier', 'Orders', 'Outstanding'], rows: state.suppliers.map((supplier) => { const supplierPurchases = purchases.filter((purchase) => purchase.supplierId === supplier.id); return [supplier.companyName, supplierPurchases.length, supplierPayables(supplierPurchases)]; }) };
    if (type === 'customer') return { headers: ['Customer', 'Sales', 'Total purchases'], rows: state.customers.map((customer) => { const customerSales = sales.filter((sale) => sale.customerId === customer.id); return [customer.name, customerSales.length, customerSales.reduce((sum, sale) => sum + sale.total, 0)]; }) };
    if (type === 'branch') return { headers: ['Branch', 'Sales', 'Purchases', 'Stock value'], rows: (state.branches.length ? state.branches : [{ id: 'business', name: 'Business stock' }]).map((branch) => [branch.name, sales.filter((sale) => sale.branchId === branch.id).reduce((sum, sale) => sum + sale.total, 0), purchases.filter((purchase) => purchase.branchId === branch.id).reduce((sum, purchase) => sum + purchaseTotal(purchase), 0), inventoryValue(state.batches.filter((batch) => batch.branchId === branch.id))]) };
    if (type === 'tax') return { headers: ['Invoice', 'Date', 'Subtotal', 'Tax', 'Total'], rows: sales.map((sale) => [sale.invoiceNumber, formatDate(sale.createdAt), sale.subtotal - sale.discount, sale.tax, sale.total]) };
    if (type === 'activity') return { headers: ['Action', 'Detail', 'Time'], rows: state.auditLog.map((entry) => [entry.action, entry.detail, formatDate(entry.createdAt)]) };
    const categories = new Map<string, number>(); state.batches.filter((batch) => batch.status === 'active' && daysUntil(batch.expiryDate) >= 0).forEach((batch) => { const medicine = state.medicines.find((entry) => entry.id === batch.medicineId); const category = medicine?.category || 'Other'; categories.set(category, (categories.get(category) || 0) + batch.quantity * batch.purchasePrice); });
    return { headers: ['Category', 'Inventory value'], rows: [...categories.entries()] };
  }, [type, state, from, to]);
  const exportReport = () => { downloadText(`pharma360-${type}-report.csv`, toCSV([headers, ...rows]), 'text/csv;charset=utf-8'); showToast('Report downloaded as CSV.', 'info'); };
  return <div className="module-page"><PageHeader title="Reports" subtitle="Filterable operational reports with actual CSV export and print output" actions={<><Button variant="ghost" size="sm" icon="printer" onClick={() => window.print()}>Print</Button><Button variant="accent" size="sm" icon="download" onClick={exportReport}>Export CSV</Button></>}/><div className="toolbar report-toolbar"><SelectInput value={type} onChange={(event) => setType(event.target.value)} aria-label="Report type">{[['sales', 'Sales'], ['purchases', 'Purchases'], ['profit', 'Profit / loss'], ['stock', 'Stock'], ['expiry', 'Expiry'], ['supplier', 'Suppliers'], ['customer', 'Customers'], ['branch', 'Branches'], ['tax', 'Tax'], ['activity', 'Session activity'], ['valuation', 'Inventory valuation']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectInput><Field label="From"><TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)}/></Field><Field label="To"><TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)}/></Field>{(from || to) && <Button size="sm" variant="ghost" onClick={() => { setFrom(''); setTo(''); }}>Clear dates</Button>}</div><section className="panel table-panel report-table"><div className="panel-head"><div><h2>{type.replace('-', ' ')} report</h2><p>{rows.length} rows · filters applied to recorded data</p></div><Badge tone="accent">{currency}</Badge></div>{rows.length ? <div className="table-scroll"><table><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex} className={typeof cell === 'number' && cellIndex > 0 ? 'align-right' : ''}>{typeof cell === 'number' && !['Quantity', 'Sales', 'Orders'].includes(headers[cellIndex]) ? formatMoney(cell, currency) : cell}</td>)}</tr>)}</tbody></table></div> : <EmptyState icon="chart" title="No report rows" description="Record transactions or clear the date filters to see report data."/>}</section></div>;
}

function round(value: number): number { return Math.round(value * 100) / 100; }

/* -------------------------------------------------------------------------- */
/* Notifications                                                              */
/* -------------------------------------------------------------------------- */

export function Notifications({ navigate }: { navigate: (module: ModuleKey) => void }) {
  const { state, update, showToast } = useApp();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const notices = state.notifications.filter((notice) => !unreadOnly || !notice.read);
  const mark = (id?: string) => update((current) => ({ ...current, notifications: current.notifications.map((notice) => !id || notice.id === id ? { ...notice, read: true } : notice) }));
  const target = (type: string): ModuleKey => type === 'low-stock' ? 'inventory' : type === 'expiry' || type === 'expired' ? 'expiry' : type === 'purchase' ? 'purchases' : type === 'payment' ? 'finance' : 'settings';
  return <div className="module-page"><PageHeader title="Notifications" subtitle="Low stock, expiry, expired stock, purchase and payment reminders generated from current records" actions={<><Button variant="ghost" size="sm" onClick={() => setUnreadOnly((value) => !value)}>{unreadOnly ? 'Show all' : 'Unread only'}</Button><Button variant="accent" size="sm" icon="check" onClick={() => { mark(); showToast('All notifications marked as read.'); }}>Mark all read</Button></>}/><section className="panel notification-center">{notices.length ? notices.map((notice) => <button key={notice.id} className={`notification-center-row ${!notice.read ? 'unread' : ''}`} onClick={() => { mark(notice.id); navigate(target(notice.type)); }}><span className={`notification-icon ${notice.type}`}><Icon name={notice.type === 'low-stock' || notice.type === 'expiry' ? 'alert' : notice.type === 'expired' ? 'x' : notice.type === 'purchase' ? 'truck' : notice.type === 'payment' ? 'wallet' : 'info'}/></span><span><strong>{notice.title}</strong><small>{notice.message}</small><time>{formatDate(notice.createdAt)}</time></span>{!notice.read && <i/>}<Icon name="chevron-right" size={16}/></button>) : <EmptyState icon="bell" title="No notifications" description="Operational alerts will appear here when records need attention."/>}</section></div>;
}
