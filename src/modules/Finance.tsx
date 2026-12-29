import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../state';
import { cashFlowEntries, customerReceivables, filterSessionByDate, formatDate, formatMoney, inventoryValue, profitAndLoss, supplierPayables, todayISO, uid } from '../domain';
import { Button, EmptyState, Field, Icon, LineChart, Modal, PageHeader, SelectInput, TextArea, TextInput } from '../components';
import { branchLabel, branchOptions, downloadText, isDemoSession, toCSV } from '../moduleUtils';

export function Finance() {
  const { state, update, showToast } = useApp();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ type: 'expense' as 'income' | 'expense', category: 'Operating expense', description: '', amount: 0, date: todayISO(), branchId: branchOptions(state)[0]?.id || 'business' });
  const [error, setError] = useState('');
  const currency = state.settings.currency;
  const demoMode = isDemoSession(state);
  const filteredState = useMemo(() => filterSessionByDate(state, from, to), [state, from, to]);
  const pl = profitAndLoss(filteredState);
  const options = branchOptions(state);
  const daily = useMemo(() => Array.from({ length: 30 }, (_, index) => {
    const date = new Date(); date.setDate(date.getDate() - (29 - index));
    const key = date.toISOString().slice(0, 10);
    const entries = cashFlowEntries(filteredState.financeEntries).filter((entry) => entry.date.slice(0, 10) === key);
    return { label: `${index + 1}`, value: entries.reduce((sum, entry) => sum + (entry.type === 'income' ? entry.amount : -entry.amount), 0) / 1000 };
  }), [filteredState.financeEntries]);

  const openEntry = () => { setDraft({ type: 'expense', category: 'Operating expense', description: '', amount: 0, date: todayISO(), branchId: options[0]?.id || 'business' }); setError(''); setOpen(true); };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.description.trim() || !Number.isFinite(draft.amount) || draft.amount <= 0 || !draft.branchId || !draft.date) { setError('Enter a description, positive amount, date and branch.'); return; }
    if (['Sales', 'Customer payment', 'Supplier payment', 'Sales refund', 'Purchase return'].includes(draft.category)) { setError('Use the linked POS, customer, purchase or return workflow for this reserved category.'); return; }
    update((current) => ({ ...current, financeEntries: [...current.financeEntries, { id: uid('finance'), demo: demoMode, ...draft, description: draft.description.trim() }] }));
    setOpen(false); showToast(`${draft.type === 'income' ? 'Income' : 'Expense'} entry recorded.`);
  };
  const exportReport = () => {
    downloadText('pharma360-finance-report.csv', toCSV([['Date', 'Type', 'Category', 'Description', 'Branch', 'Cash treatment', 'Amount'], ...filteredState.financeEntries.map((entry) => [entry.date, entry.type, entry.category, entry.description, branchLabel(state, entry.branchId), entry.nonCash ? 'Non-cash' : 'Cash', entry.amount])]), 'text/csv;charset=utf-8');
    showToast('Finance report downloaded as CSV.', 'info');
  };

  return <div className="module-page"><PageHeader title="Finance & Accounting" subtitle="Cashbook, cash flow and profit / loss · gross and net profit kept separate" actions={<><Button variant="ghost" size="sm" icon="download" onClick={exportReport}>Export CSV</Button><Button variant="accent" size="sm" icon="plus" onClick={openEntry}>Add entry</Button></>}/>
    <div className="toolbar date-toolbar"><Field label="From"><TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)}/></Field><Field label="To"><TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)}/></Field>{(from || to) && <Button size="sm" variant="ghost" onClick={() => { setFrom(''); setTo(''); }}>Clear dates</Button>}<span className="toolbar-count">{filteredState.sales.length} sales · {filteredState.financeEntries.length} cashbook entries</span></div>
    <div className="kpi-grid kpi-grid-five"><article className="kpi-card compact"><span className="kpi-label">Net sales revenue</span><strong className="kpi-value">{formatMoney(pl.revenue, currency)}</strong><span className="kpi-note">After sales refunds · before tax</span></article><article className="kpi-card compact"><span className="kpi-label">Cost of goods sold</span><strong className="kpi-value">{formatMoney(pl.cogs, currency)}</strong></article><article className="kpi-card compact"><span className="kpi-label">Gross profit</span><strong className="kpi-value">{formatMoney(pl.grossProfit, currency)}</strong></article><article className="kpi-card compact"><span className="kpi-label">Operating expenses</span><strong className="kpi-value">{formatMoney(pl.expenses, currency)}</strong></article><article className="kpi-card compact accent-kpi"><span className="kpi-label">Net profit</span><strong className="kpi-value">{formatMoney(pl.netProfit, currency)}</strong><span className="kpi-note">Gross profit + other income ({formatMoney(pl.otherIncome, currency)}) − operating expenses</span></article></div>
    <p className="module-note">Profit uses net sales before tax. Supplier payments and purchase credits settle payables; sales refunds reduce revenue.</p>
    <div className="finance-grid"><section className="panel chart-panel"><div className="panel-head"><div><h2>Cash flow — last 30 days</h2><p>Recorded income less expenses · {currency} thousands</p></div></div>{cashFlowEntries(filteredState.financeEntries).length ? <LineChart data={daily} height={220}/> : <EmptyState icon="chart" title="No cashbook entries" description="Add an income or expense entry to see cash flow."/>}</section><section className="panel"><div className="panel-head"><div><h2>Balances</h2><p>Current session position</p></div></div><div className="balance-list"><div><span>Supplier payables</span><strong>{formatMoney(supplierPayables(state.purchases), currency)}</strong></div><div><span>Inventory value</span><strong>{formatMoney(inventoryValue(state.batches), currency)}</strong></div><div><span>Recorded sales (including credit)</span><strong>{formatMoney(state.sales.reduce((sum, sale) => sum + sale.total, 0), currency)}</strong></div><div><span>Customer credit receivables</span><strong>{formatMoney(customerReceivables(state), currency)}</strong></div></div><p className="fine-print">Credit allocations are non-cash receivables. Collect them from Customers; credit refunds reduce the receivable, while cash, card and bank-transfer refunds remain cashbook entries.</p></section></div>
    <section className="panel table-panel"><div className="panel-head"><div><h2>Cashbook & adjustments</h2><p>Cash entries and clearly labelled non-cash payable or inventory adjustments</p></div></div>{filteredState.financeEntries.length ? <div className="table-scroll"><table><thead><tr><th>Date</th><th>Type</th><th>Category / description</th><th>Branch</th><th className="align-right">Amount</th></tr></thead><tbody>{[...filteredState.financeEntries].reverse().map((entry) => <tr key={entry.id}><td>{formatDate(entry.date)}</td><td><span className={entry.type === 'income' ? 'text-success' : 'text-danger'}>{entry.nonCash ? (entry.type === 'income' ? 'Non-cash credit' : 'Non-cash debit') : (entry.type === 'income' ? 'Income' : 'Expense')}</span></td><td><strong>{entry.category}</strong><span className="cell-sub">{entry.description}</span></td><td>{branchLabel(state, entry.branchId)}</td><td className={`align-right ${entry.type === 'income' ? 'text-success' : 'text-danger'}`}>{entry.type === 'income' ? '+' : '−'} {formatMoney(entry.amount, currency)}</td></tr>)}</tbody></table></div> : <EmptyState icon="wallet" title="No cashbook entries" description="Add an entry or clear the date filters."/>}</section>
    <Modal open={open} onClose={() => setOpen(false)} title="Add cashbook entry"><form onSubmit={save} className="modal-form"><div className="form-grid"><Field label="Type"><SelectInput value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value as 'income' | 'expense' })}><option value="expense">Expense</option><option value="income">Income</option></SelectInput></Field><Field label="Category"><TextInput value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}/></Field><Field label="Description" className="full"><TextArea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Enter the actual transaction description"/></Field><Field label="Amount"><TextInput type="number" min="0.01" step="0.01" value={draft.amount || ''} onChange={(event) => setDraft({ ...draft, amount: Number(event.target.value) })}/></Field><Field label="Date"><TextInput type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })}/></Field><Field label="Branch"><SelectInput value={draft.branchId} onChange={(event) => setDraft({ ...draft, branchId: event.target.value })}>{options.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</SelectInput></Field></div>{error && <p className="form-error">{error}</p>}<div className="modal-actions"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="accent" icon="check">Save entry</Button></div></form></Modal>
  </div>;
}

