import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './state';
import { salePaymentLabel } from './domain';
import { MODULE_TITLES } from './constants';
import { BusinessLogo, Icon, UserAvatar } from './components';
import type { ModuleKey } from './types';
import { AccessExpired } from './AccessExpired';
import { AVAILABILITY_EVENT, getAvailability, type AvailabilityState } from './availability';
import { EntryScreen } from './EntryScreen';
import { Sidebar } from './Sidebar';
import { Dashboard } from './modules/Dashboard';
import { Medicines } from './modules/Medicines';
import { Inventory } from './modules/Inventory';
import { POS } from './modules/POS';
import { Purchases, Suppliers, Customers, Prescriptions, Expiry, Returns } from './modules/Operations';
import { Finance } from './modules/Finance';
import { Employees, Branches, Reports, Notifications } from './modules/Enterprise';
import { Settings, AdminProfile, BusinessProfile } from './modules/Settings';

function routeFromLocation(): ModuleKey | null {
  const path = window.location.pathname;
  if (!path.startsWith('/app/')) return null;
  const candidate = path.slice('/app/'.length) as ModuleKey;
  return MODULE_TITLES[candidate] ? candidate : 'dashboard';
}

export default function App() {
  const [route, setRoute] = useState<ModuleKey>(() => routeFromLocation() || 'dashboard');
  const [entered, setEntered] = useState(() => routeFromLocation() !== null);
  const [availability, setAvailability] = useState<AvailabilityState>(() => getAvailability());

  useEffect(() => {
    // Read the latest probe result on mount as well, so a state change that
    // resolved before this effect subscribed is not missed.
    setAvailability(getAvailability());
    const onAvailability = (event: Event) => {
      setAvailability((event as CustomEvent<{ state: AvailabilityState }>).detail.state);
    };
    window.addEventListener(AVAILABILITY_EVENT, onAvailability);
    return () => window.removeEventListener(AVAILABILITY_EVENT, onAvailability);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = routeFromLocation();
      if (next) { setRoute(next); setEntered(true); }
      else setEntered(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((module: ModuleKey) => {
    window.history.pushState({}, '', `/app/${module}`);
    setRoute(module);
    setEntered(true);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }, []);

  const enter = () => {
    window.history.pushState({}, '', '/app/dashboard');
    setRoute('dashboard');
    setEntered(true);
  };

  if (availability === 'unavailable') return <AccessExpired/>;
  if (availability === 'unknown') return <div className="access-gate" aria-hidden="true"/>;
  if (!entered) return <EntryScreen onEnter={enter}/>;
  return <AppShell module={route} navigate={navigate}/>;
}

function AppShell({ module, navigate }: { module: ModuleKey; navigate: (module: ModuleKey) => void }) {
  const { state, update, showToast, toast, dismissToast } = useApp();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [search, setSearch] = useState('');
  const topbarRef = useRef<HTMLElement>(null);
  const currency = state.settings.currency;
  const unread = state.notifications.filter((notice) => !notice.read).length;
  const businessName = state.business?.name || 'Pharma360';
  const ownerName = state.owner?.fullName || 'Personal Profile';
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (topbarRef.current && !topbarRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false); setAccountOpen(false); setSearch('');
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setNotificationsOpen(false); setAccountOpen(false); setSearch(''); }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, []);

  const searchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return [];
    const results: { id: string; title: string; subtitle: string; module: ModuleKey }[] = [];
    state.medicines.filter((medicine) => `${medicine.name} ${medicine.genericName} ${medicine.barcode} ${medicine.sku}`.toLowerCase().includes(query)).slice(0, 4).forEach((medicine) => results.push({ id: medicine.id, title: medicine.name, subtitle: `${medicine.genericName} · ${medicine.barcode}`, module: 'medicines' }));
    state.customers.filter((customer) => `${customer.name} ${customer.phone}`.toLowerCase().includes(query)).slice(0, 2).forEach((customer) => results.push({ id: customer.id, title: customer.name, subtitle: 'Customer', module: 'customers' }));
    state.suppliers.filter((supplier) => `${supplier.companyName} ${supplier.contactName}`.toLowerCase().includes(query)).slice(0, 2).forEach((supplier) => results.push({ id: supplier.id, title: supplier.companyName, subtitle: 'Supplier', module: 'suppliers' }));
    state.sales.filter((sale) => sale.invoiceNumber.toLowerCase().includes(query)).slice(0, 2).forEach((sale) => results.push({ id: sale.id, title: sale.invoiceNumber, subtitle: `Sale · ${salePaymentLabel(sale, currency)}`, module: 'reports' }));
    return results.slice(0, 8);
  }, [search, state.medicines, state.customers, state.suppliers, state.sales, currency]);

  const go = (target: ModuleKey) => {
    navigate(target);
    setNotificationsOpen(false);
    setAccountOpen(false);
    setMobileNavOpen(false);
    setSearch('');
  };

  const markRead = (id?: string) => update((current) => ({ ...current, notifications: current.notifications.map((notice) => !id || notice.id === id ? { ...notice, read: true } : notice) }));
  const notificationTarget = (type: string): ModuleKey => type === 'low-stock' ? 'inventory' : type === 'expiry' || type === 'expired' ? 'expiry' : type === 'purchase' ? 'purchases' : type === 'payment' ? 'finance' : 'settings';

  const renderModule = () => {
    switch (module) {
      case 'dashboard': return <Dashboard navigate={navigate}/>;
      case 'medicines': return <Medicines navigate={navigate}/>;
      case 'inventory': return <Inventory navigate={navigate}/>;
      case 'pos': return <POS navigate={navigate}/>;
      case 'purchases': return <Purchases navigate={navigate}/>;
      case 'suppliers': return <Suppliers/>;
      case 'customers': return <Customers/>;
      case 'prescriptions': return <Prescriptions/>;
      case 'expiry': return <Expiry navigate={navigate}/>;
      case 'returns': return <Returns/>;
      case 'finance': return <Finance/>;
      case 'employees': return <Employees/>;
      case 'branches': return <Branches/>;
      case 'reports': return <Reports/>;
      case 'notifications': return <Notifications navigate={navigate}/>;
      case 'settings': return <Settings/>;
      case 'admin-profile': return <AdminProfile/>;
      case 'business-profile': return <BusinessProfile/>;
      default: return <Dashboard navigate={navigate}/>;
    }
  };

  return <div className={`app-shell ${mobileNavOpen ? 'nav-open' : ''}`}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <Sidebar module={module} navigate={go} mobileOpen={mobileNavOpen} onMobileClose={closeMobileNav}/>
    <main className="main-area" id="main-content" tabIndex={-1}>
      <header className="topbar" ref={topbarRef}>
        <button className="mobile-menu icon-button" onClick={() => setMobileNavOpen((open) => !open)} aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileNavOpen} aria-controls="pharma-navigation"><Icon name={mobileNavOpen ? 'x' : 'menu'}/></button>
        <button className="topbar-brand" onClick={() => go('dashboard')} aria-label="Pharma360 dashboard">
          <BusinessLogo name={businessName} src={state.business?.logoDataUrl} size={34}/>
          <span><strong>{businessName}</strong><small>{MODULE_TITLES[module]}</small></span>
        </button>
        <div className="global-search"><Icon name="search" size={17}/><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setSearch(''); }} placeholder="Search medicines, customers, invoices…" aria-label="Global search" aria-controls={search ? 'global-search-results' : undefined}/>{search && <div className="search-results" id="global-search-results">{searchResults.length ? searchResults.map((result) => <button key={result.id} onClick={() => go(result.module)}><strong>{result.title}</strong><span>{result.subtitle}</span></button>) : <p>No matching records</p>}</div>}</div>
        <div className="topbar-actions">
          <div className="popover-anchor"><button className={`icon-button ${notificationsOpen ? 'active' : ''}`} onClick={() => { setNotificationsOpen((open) => !open); setAccountOpen(false); }} aria-label="Notifications" aria-expanded={notificationsOpen} aria-controls="notifications-popover"><Icon name="bell"/>{unread > 0 && <i className="notification-dot"/>}</button>{notificationsOpen && <div className="popover notifications-popover" id="notifications-popover"><div className="popover-head"><strong>Notifications</strong><button disabled={!unread} onClick={() => markRead()}>Mark all read</button></div><div className="notification-list">{state.notifications.length ? state.notifications.map((notice) => <button key={notice.id} className={!notice.read ? 'unread' : ''} onClick={() => { markRead(notice.id); go(notificationTarget(notice.type)); }}><span className={`notification-icon ${notice.type}`}><Icon name={notice.type === 'low-stock' || notice.type === 'expiry' ? 'alert' : notice.type === 'expired' ? 'x' : notice.type === 'purchase' ? 'truck' : notice.type === 'payment' ? 'wallet' : 'info'} size={16}/></span><span><strong>{notice.title}</strong><small>{notice.message}</small></span>{!notice.read && <i/>}</button>) : <p className="popover-empty">No notifications</p>}</div><button className="popover-footer" onClick={() => go('notifications')}>View notification center</button></div>}</div>
          <div className="popover-anchor"><button className="account-button" onClick={() => { setAccountOpen((open) => !open); setNotificationsOpen(false); }} aria-label="Profile menu" aria-expanded={accountOpen} aria-controls="account-popover"><UserAvatar name={ownerName} src={state.owner?.avatarDataUrl}/><span><strong>{ownerName}</strong><small>{state.owner?.designation || 'Personal profile'}</small></span><Icon name="chevron" size={15}/></button>{accountOpen && <div className="popover account-popover" id="account-popover"><button onClick={() => go('admin-profile')}><Icon name="user"/><span><strong>My Profile</strong></span></button><button onClick={() => go('business-profile')}><Icon name="building"/><span><strong>Business Profile</strong></span></button><button onClick={() => go('settings')}><Icon name="gear"/><span><strong>Settings</strong></span></button></div>}</div>
        </div>
      </header>
      <div className="module-container"><div className="module-route" key={module}>{renderModule()}</div></div>
    </main>
    {toast && <div className="toast-region"><div className={`app-toast app-toast-${toast.kind}`} role="status"><Icon name={toast.kind === 'error' ? 'alert' : toast.kind === 'info' ? 'info' : 'check'} size={17}/><span>{toast.message}</span><button onClick={dismissToast} aria-label="Dismiss"><Icon name="x" size={15}/></button></div></div>}
    <span className="sr-only">{currency} currency</span>
  </div>;
}
