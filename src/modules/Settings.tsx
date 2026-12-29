import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../state';
import { clearBusinessRecords, exportSession, importSession, loadDemoData, removeDemoData, resetApplication, uid } from '../domain';
import { BUSINESS_TYPES } from '../constants';
import { Button, ConfirmDialog, Field, Icon, Logo, PageHeader, SelectInput, TextArea, TextInput } from '../components';
import { downloadText, initials, isDemoSession, readDataUrl, readTextFile } from '../moduleUtils';
import type { Business, BusinessType, Owner } from '../types';

type SettingsTab = 'general' | 'demo' | 'data';

const blankOwner = (): Owner => ({ id: '', fullName: '', username: '', email: '', phone: '', designation: '', role: 'Owner' });
const blankBusiness = (): Business => ({ id: '', name: '', type: 'retail-pharmacy', email: '', phone: '', address: '', city: '', country: '', taxRegistration: '', website: '', description: '' });

export function Settings() {
  const { state, update, showToast } = useApp();
  const [tab, setTab] = useState<SettingsTab>('general');
  const [general, setGeneral] = useState({ ...state.settings });
  const [removeOpen, setRemoveOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [error, setError] = useState('');
  const recordCollections: { demo?: boolean }[][] = [state.branches, state.medicines, state.batches, state.suppliers, state.customers, state.sales, state.purchases, state.returns, state.financeEntries, state.employees, state.prescriptions, state.stockMovements, state.heldBills, state.auditLog];
  const demoCount = recordCollections.reduce((sum, records) => sum + records.filter((record) => record.demo).length, 0) + Number(Boolean(state.business?.demo || state.owner?.demo));
  const genuineCount = recordCollections.reduce((sum, records) => sum + records.filter((record) => !record.demo).length, 0);
  const demoMode = isDemoSession(state);
  const hasDemoRecords = demoCount > 0;
  const hasSessionData = Boolean(state.business || state.owner || demoCount + genuineCount > 0);

  useEffect(() => { setGeneral({ ...state.settings }); }, [state.settings]);

  const saveGeneral = (event: FormEvent) => {
    event.preventDefault();
    if (!Number.isFinite(general.expiryWarningDays) || general.expiryWarningDays < 0 || !Number.isFinite(general.defaultTaxRate) || general.defaultTaxRate < 0 || general.defaultTaxRate > 100) {
      setError('Enter a valid expiry window and a default tax rate between 0 and 100.'); return;
    }
    setError('');
    update((current) => ({ ...current, settings: { ...general, expiryWarningDays: Number(general.expiryWarningDays), defaultTaxRate: Number(general.defaultTaxRate) } }));
    showToast('Settings saved for this session.');
  };
  const loadDemo = () => {
    try {
      const next = loadDemoData(state);
      update(() => next); setError(''); showToast('Demo data loaded into this session. Sample records are flagged.', 'info');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Demo data could not be loaded.'); }
  };
  const exportData = () => { downloadText(`pharma360-session-${new Date().toISOString().slice(0, 10)}.json`, exportSession(state), 'application/json'); showToast('Session data exported as JSON.', 'info'); };
  const importData = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Import files must be 5 MB or smaller.');
      const imported = importSession(await readTextFile(file));
      update(() => imported); showToast('Session data imported. Review the records before continuing.', 'info');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Import failed.'); }
  };

  return <div className="module-page settings-page">
    <PageHeader title="Settings" subtitle="Business defaults, sample data and current session controls"/>
    <div className="settings-layout">
      <nav className="settings-nav" aria-label="Settings sections">{([{ id: 'general', label: 'General', icon: 'gear' }, { id: 'demo', label: 'Demo Data', icon: 'db' }, { id: 'data', label: 'Data Management', icon: 'refresh' }] as const).map((item) => <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}><Icon name={item.icon} size={17}/>{item.label}</button>)}</nav>
      <div className="settings-content">
        {tab === 'general' && <section className="panel settings-card"><div className="panel-head"><div><h2>Business settings</h2><p>Defaults applied to records created in this session.</p></div></div><form onSubmit={saveGeneral}><div className="form-grid">
          <Field label="Currency"><SelectInput value={general.currency} onChange={(event) => setGeneral({ ...general, currency: event.target.value })}><option value="PKR">PKR — Pakistani Rupee</option><option value="USD">USD — US Dollar</option><option value="AED">AED — UAE Dirham</option><option value="SAR">SAR — Saudi Riyal</option></SelectInput></Field>
          <Field label="Financial year starts"><SelectInput value={general.financialYearStart} onChange={(event) => setGeneral({ ...general, financialYearStart: event.target.value as 'July' | 'January' | 'October' })}><option>July</option><option>January</option><option>October</option></SelectInput></Field>
          <Field label="Expiry warning period"><SelectInput value={general.expiryWarningDays} onChange={(event) => setGeneral({ ...general, expiryWarningDays: Number(event.target.value) })}><option value="30">30 days</option><option value="90">90 days</option><option value="180">180 days</option></SelectInput></Field>
          <Field label="Default tax rate %"><TextInput type="number" min="0" max="100" value={general.defaultTaxRate} onChange={(event) => setGeneral({ ...general, defaultTaxRate: Number(event.target.value) })}/></Field>
          <Field label="Issue strategy"><SelectInput value={general.issueStrategy} onChange={(event) => setGeneral({ ...general, issueStrategy: event.target.value as 'FEFO' | 'FIFO' })}><option value="FEFO">FEFO — First Expiry, First Out</option><option value="FIFO">FIFO — First In, First Out</option></SelectInput></Field>
        </div><Field label="Notification preferences" className="full"><div className="checkbox-grid">{([['lowStock', 'Low stock'], ['expiry', 'Expiry warnings'], ['purchases', 'Purchase reminders'], ['payments', 'Payment reminders']] as const).map(([key, label]) => <label className="checkbox-row" key={key}><input type="checkbox" checked={general.notificationPreferences?.[key] !== false} onChange={(event) => setGeneral({ ...general, notificationPreferences: { ...(general.notificationPreferences || {}), [key]: event.target.checked } })}/><span>{label}</span></label>)}</div></Field>{error && <p className="form-error">{error}</p>}<div className="settings-actions"><Button type="submit" variant="accent" icon="check">Save settings</Button></div></form></section>}

        {tab === 'demo' && <>
          <section className="panel settings-card"><h2>Load Demo Data</h2><p>Generate flagged Pakistani pharmacy sample records in this session only when you explicitly choose this option. Repeated loading does not create duplicates.</p><div className="demo-stats"><div><span>Sample records</span><strong>{demoCount}</strong></div><div><span>Session-created records</span><strong>{genuineCount}</strong></div></div><Button variant="accent" icon="download" onClick={loadDemo}>Load Demo Data</Button>{error && <p className="form-error">{error}</p>}<p className="fine-print">{demoMode ? 'Sample records are identified throughout the application. Remove them independently when you are finished.' : 'Sample records cannot be mixed with session-created records. Clear or reset the session before loading them.'}</p></section>
          <section className="panel settings-card danger-card"><h2>Remove Demo Data</h2><p>Remove only flagged sample records. Session-created business records are not changed.</p><Button variant="outline" icon="trash" disabled={!hasDemoRecords} onClick={() => setRemoveOpen(true)}>Remove Demo Data</Button></section>
        </>}

        {tab === 'data' && <>
          <p className="settings-session-copy">Records and profile changes are kept in memory for this session. Refreshing or closing the application clears them.</p>
          <section className="panel settings-card"><h2>Export & Import</h2><p>Download a JSON copy of the current session or import a previously exported file. Import replaces the current session after validation.</p><div className="data-actions"><Button variant="outline" icon="download" onClick={exportData}>Export Data</Button><label className="button button-outline button-md file-button"><Icon name="upload" size={17}/><span>Import Data</span><input type="file" accept="application/json,.json" onChange={(event) => { void importData(event.target.files?.[0]); event.target.value = ''; }}/></label></div>{error && <p className="form-error">{error}</p>}<p className="fine-print">Files stay on your device. Importing does not create permanent storage or synchronization.</p></section>
          <section className="panel settings-card danger-card"><h2>Clear All Data</h2><p>Clear all business records, profiles and session activity after confirmation. Application preferences remain unchanged.</p><Button variant="danger" icon="trash" disabled={!hasSessionData} onClick={() => setClearOpen(true)}>Clear All Data</Button></section>
          <section className="panel settings-card danger-card"><h2>Reset All Data</h2><p>Return this session to a clean initial state after strong confirmation. Business details, records and settings are cleared.</p><Button variant="danger" icon="refresh" onClick={() => setResetOpen(true)}>Reset All Data</Button></section>
        </>}
      </div>
    </div>
    <ConfirmDialog open={removeOpen} onClose={() => setRemoveOpen(false)} onConfirm={() => { update((current) => removeDemoData(current)); showToast('Demo records removed. Session-created records were not changed.', 'info'); setRemoveOpen(false); }} title="Remove Demo Data?" description="Only flagged sample records will be removed from this session." confirmLabel="Remove demo records" requireText="REMOVE"/>
    <ConfirmDialog open={clearOpen} onClose={() => setClearOpen(false)} onConfirm={() => { update((current) => clearBusinessRecords(current)); setClearOpen(false); showToast('Session business data cleared.', 'info'); }} title="Clear All Data?" description="This clears all business records, business and personal profiles, and session activity. Application preferences remain unchanged." confirmLabel="Clear all business records" requireText="CLEAR"/>
    <ConfirmDialog open={resetOpen} onClose={() => setResetOpen(false)} onConfirm={() => { const next = resetApplication(); update(() => next); setGeneral({ ...next.settings }); setResetOpen(false); showToast('Session reset to a clean initial state.', 'info'); }} title="Reset All Data?" description="This clears business details, records and settings from the current session. Export first if you need a copy." confirmLabel="Reset everything" requireText="RESET"/>
  </div>;
}

export function AdminProfile() {
  const { state, update, showToast } = useApp();
  const [draft, setDraft] = useState<Owner>(() => state.owner ? { ...state.owner } : blankOwner());
  const [error, setError] = useState('');
  useEffect(() => { setDraft(state.owner ? { ...state.owner } : blankOwner()); }, [state.owner]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.fullName.trim()) { setError('Full name is required.'); return; }
    const savedOwner: Owner = { ...draft, id: draft.id || uid('owner'), fullName: draft.fullName.trim(), email: draft.email.trim(), phone: draft.phone.trim(), designation: draft.designation.trim(), role: 'Owner' };
    update((current) => ({ ...current, owner: savedOwner, employees: current.employees.map((employee) => employee.id === savedOwner.id ? { ...employee, fullName: savedOwner.fullName, username: savedOwner.username, role: savedOwner.role, active: true } : employee) }));
    setDraft(savedOwner); setError(''); showToast('Personal Profile updated for this session.');
  };
  const upload = async (file?: File) => { if (!file) return; if (file.size > 2 * 1024 * 1024) { setError('Images must be 2 MB or smaller.'); return; } if (!file.type.startsWith('image/')) { setError('Choose an image file.'); return; } try { const avatarDataUrl = await readDataUrl(file); setDraft((current) => ({ ...current, avatarDataUrl })); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Image could not be read.'); } };
  return <div className="module-page"><PageHeader title="My Profile" subtitle="Personal details kept separately from Business Profile"/><div className="profile-layout"><section className="panel profile-card"><h2>Profile picture</h2><p>Shown in the profile menu and kept for this session.</p><div className="avatar-preview">{draft.avatarDataUrl ? <img src={draft.avatarDataUrl} alt="Profile preview"/> : <span>{initials(draft.fullName || 'User')}</span>}</div><div className="profile-actions"><label className="button button-outline button-sm file-button"><Icon name="camera" size={16}/><span>Change photo</span><input type="file" accept="image/*" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ''; }}/></label><Button variant="ghost" size="sm" icon="trash" onClick={() => setDraft((current) => ({ ...current, avatarDataUrl: undefined }))}>Remove</Button></div></section><section className="panel profile-card"><h2>Personal details</h2><p>Update your session profile without creating an account.</p><form onSubmit={save}><div className="form-grid"><Field label="Full name"><TextInput value={draft.fullName} onChange={(event) => setDraft({ ...draft, fullName: event.target.value })}/></Field><Field label="E-mail"><TextInput type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })}/></Field><Field label="Phone"><TextInput type="tel" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })}/></Field><Field label="Designation"><TextInput value={draft.designation} onChange={(event) => setDraft({ ...draft, designation: event.target.value })}/></Field></div>{error && <p className="form-error">{error}</p>}<div className="settings-actions"><Button type="submit" variant="accent" icon="check">Save changes</Button></div></form></section></div></div>;
}

export function BusinessProfile() {
  const { state, update, showToast } = useApp();
  const [draft, setDraft] = useState<Business>(() => state.business ? { ...state.business } : blankBusiness());
  const [error, setError] = useState('');
  useEffect(() => { setDraft(state.business ? { ...state.business } : blankBusiness()); }, [state.business]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) { setError('Business name is required.'); return; }
    const savedBusiness: Business = { ...draft, id: draft.id || uid('business'), name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim(), address: draft.address.trim(), city: draft.city.trim(), country: draft.country.trim(), taxRegistration: draft.taxRegistration.trim(), website: draft.website.trim(), description: draft.description.trim() };
    update((current) => ({ ...current, business: savedBusiness }));
    setDraft(savedBusiness); setError(''); showToast('Business Profile updated for this session.');
  };
  const upload = async (file?: File) => { if (!file) return; if (file.size > 2 * 1024 * 1024) { setError('Images must be 2 MB or smaller.'); return; } if (!file.type.startsWith('image/') && file.type !== 'image/svg+xml') { setError('Choose a PNG, JPG or SVG image.'); return; } try { const logoDataUrl = await readDataUrl(file); setDraft((current) => ({ ...current, logoDataUrl })); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Logo could not be read.'); } };
  return <div className="module-page"><PageHeader title="Business Profile" subtitle="Business identity shown across the application"/><div className="profile-layout"><section className="panel profile-card"><h2>Business logo</h2><p>Use a transparent PNG, JPG or SVG. The logo is kept for this session.</p><div className="logo-preview">{draft.logoDataUrl ? <img src={draft.logoDataUrl} alt="Business logo preview"/> : <Logo size={76}/>}</div><div className="profile-actions"><label className="button button-outline button-sm file-button"><Icon name="upload" size={16}/><span>Replace logo</span><input type="file" accept="image/png,image/jpeg,image/svg+xml" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ''; }}/></label><Button variant="ghost" size="sm" icon="trash" onClick={() => setDraft((current) => ({ ...current, logoDataUrl: undefined }))}>Remove</Button></div></section><section className="panel profile-card"><h2>Business details</h2><p>Configure the business identity for this session.</p><form onSubmit={save}><div className="form-grid"><Field label="Business name"><TextInput value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Enter business name"/></Field><Field label="Business type"><SelectInput value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value as BusinessType })}>{BUSINESS_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</SelectInput></Field><Field label="E-mail"><TextInput type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })}/></Field><Field label="Phone"><TextInput type="tel" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })}/></Field><Field label="Address" className="full"><TextInput value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })}/></Field><Field label="City"><TextInput value={draft.city} onChange={(event) => setDraft({ ...draft, city: event.target.value })}/></Field><Field label="Country"><TextInput value={draft.country} onChange={(event) => setDraft({ ...draft, country: event.target.value })}/></Field><Field label="Tax registration"><TextInput value={draft.taxRegistration} onChange={(event) => setDraft({ ...draft, taxRegistration: event.target.value })}/></Field><Field label="Website"><TextInput value={draft.website} onChange={(event) => setDraft({ ...draft, website: event.target.value })}/></Field><Field label="Business description" className="full"><TextArea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })}/></Field></div>{error && <p className="form-error">{error}</p>}<div className="settings-actions"><Button type="submit" variant="accent" icon="check">Save changes</Button></div></form></section></div></div>;
}
