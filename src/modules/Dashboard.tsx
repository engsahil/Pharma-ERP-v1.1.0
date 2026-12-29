import { useMemo } from 'react';
import { useApp } from '../state';
import { daysUntil, dashboardMetrics, filterSessionByDate, formatDate, formatMoney, isoDate, profitAndLoss, salePaymentLabel, todayISO } from '../domain';
import { Badge, BarChart, Button, DonutChart, EmptyState, Icon, LineChart } from '../components';
import type { IconName } from '../components';
import type { ModuleKey } from '../types';

interface ActivityItem {
  id: string;
  date: string;
  title: string;
  detail: string;
  module: ModuleKey;
  icon: IconName;
  demo?: boolean;
}

export function Dashboard({ navigate }: { navigate: (module: ModuleKey) => void }) {
  const { state } = useApp();
  const metrics = useMemo(() => dashboardMetrics(state), [state]);
  const currency = state.settings.currency;
  const businessName = state.business?.name || 'Pharmacy overview';
  const today = todayISO();

  const profitTrend = useMemo(() => Array.from({ length: 30 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (29 - index));
    const key = isoDate(date);
    return { label: `${index + 1}`, value: profitAndLoss(filterSessionByDate(state, key, key)).grossProfit };
  }), [state]);

  const inventoryDistribution = useMemo(() => {
    const totals = new Map<string, number>();
    state.batches.filter((batch) => batch.status === 'active' && daysUntil(batch.expiryDate) >= 0).forEach((batch) => {
      const medicine = state.medicines.find((entry) => entry.id === batch.medicineId);
      const category = medicine?.category || 'Other';
      totals.set(category, (totals.get(category) || 0) + batch.quantity * batch.purchasePrice);
    });
    const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
    const colors = ['#111418', '#3f4750', '#0e7c66', '#9aa1ab', '#5b8c7f', '#c9ced6'];
    return total ? [...totals.entries()].map(([label, value], index) => ({ label, value: Math.round(value / total * 100), color: colors[index % colors.length] })) : [];
  }, [state.batches, state.medicines]);

  const activities = useMemo<ActivityItem[]>(() => {
    const items: ActivityItem[] = [];
    state.sales.forEach((sale) => items.push({
      id: `sale-${sale.id}`, date: sale.createdAt, title: sale.invoiceNumber,
      detail: `Sale · ${state.customers.find((customer) => customer.id === sale.customerId)?.name || 'Walk-in Customer'} · ${salePaymentLabel(sale, currency)}`,
      module: 'reports', icon: 'receipt', demo: sale.demo,
    }));
    state.purchases.forEach((purchase) => items.push({
      id: `purchase-${purchase.id}`, date: purchase.createdAt, title: purchase.poNumber,
      detail: `Purchase · ${state.suppliers.find((supplier) => supplier.id === purchase.supplierId)?.companyName || 'Supplier'}`,
      module: 'purchases', icon: 'truck', demo: purchase.demo,
    }));
    state.stockMovements.forEach((movement) => items.push({
      id: `movement-${movement.id}`, date: movement.createdAt,
      title: state.medicines.find((medicine) => medicine.id === movement.medicineId)?.name || 'Stock movement',
      detail: `${movement.type.replaceAll('-', ' ')} · ${movement.quantity > 0 ? '+' : ''}${movement.quantity}`,
      module: 'inventory', icon: 'activity', demo: movement.demo,
    }));
    state.financeEntries.filter((entry) => entry.category === 'Customer payment' || entry.category === 'Supplier payment').forEach((entry) => items.push({
      id: `payment-${entry.id}`, date: entry.date, title: entry.category,
      detail: `${entry.description} · ${formatMoney(entry.amount, currency)}`,
      module: 'finance', icon: 'wallet', demo: entry.demo,
    }));
    return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  }, [state.sales, state.purchases, state.stockMovements, state.financeEntries, state.customers, state.suppliers, state.medicines, currency]);

  const activeBatchCount = state.batches.filter((batch) => batch.status === 'active' && daysUntil(batch.expiryDate) >= 0).length;
  const expiryRows = [
    { label: 'Near expiry', value: metrics.nearExpiry, tone: 'warning' },
    { label: 'Expired', value: metrics.expired, tone: 'danger' },
    { label: 'Active, outside warning window', value: state.batches.filter((batch) => batch.status === 'active' && daysUntil(batch.expiryDate) > state.settings.expiryWarningDays).length, tone: 'neutral' },
  ];
  const maxExpiry = Math.max(...expiryRows.map((row) => row.value), 1);

  const kpis = [
    { label: 'Total Sales', value: formatMoney(metrics.totalSales, currency), note: `${state.sales.length} invoice${state.sales.length === 1 ? '' : 's'} · net before tax`, icon: 'cart' as const },
    { label: 'Gross Profit', value: formatMoney(metrics.grossProfit, currency), note: 'Revenue less cost of goods sold', icon: 'trend-up' as const },
    { label: 'Total Medicines', value: metrics.totalMedicines.toLocaleString(), note: `${metrics.totalUnits.toLocaleString()} sellable units`, icon: 'pill' as const },
    { label: 'Low Stock', value: metrics.lowStock.toLocaleString(), note: 'Below minimum stock level', icon: 'alert' as const, tone: metrics.lowStock ? 'warning' : '' },
    { label: 'Near Expiry', value: metrics.nearExpiry.toLocaleString(), note: `Within ${state.settings.expiryWarningDays} days`, icon: 'clock' as const, tone: metrics.nearExpiry ? 'warning' : '' },
    { label: 'Expired Stock', value: metrics.expired.toLocaleString(), note: 'Batches requiring review', icon: 'x' as const, tone: metrics.expired ? 'danger' : '' },
    { label: 'Total Purchases', value: formatMoney(metrics.totalPurchases, currency), note: `${state.purchases.length} purchase order${state.purchases.length === 1 ? '' : 's'}`, icon: 'truck' as const },
    { label: 'Supplier Payables', value: formatMoney(metrics.supplierPayables, currency), note: 'Outstanding supplier balances', icon: 'wallet' as const },
  ];

  return <div className="module-page dashboard-page">
    <section className="dashboard-hero">
      <div className="dashboard-hero-copy">
        <span>Dashboard</span>
        <h1>{businessName}</h1>
        <p>{formatDate(today)}</p>
        <div className="dashboard-hero-actions"><Button variant="accent" size="sm" icon="cart" onClick={() => navigate('pos')}>New sale</Button><Button variant="ghost" size="sm" icon="building" onClick={() => navigate('business-profile')}>Business Profile</Button></div>
      </div>
      <img src="/images/pharmacy-hero.jpg" alt="Pharmacy shelves with medicines"/>
    </section>

    <div className="dashboard-kpis">
      {kpis.map((kpi) => <article className={`dashboard-kpi ${kpi.tone || ''}`} key={kpi.label}>
        <span className="dashboard-kpi-icon"><Icon name={kpi.icon} size={18}/></span>
        <span className="dashboard-kpi-label">{kpi.label}</span>
        <strong>{kpi.value}</strong>
        <small>{kpi.note}</small>
      </article>)}
    </div>

    <div className="dashboard-analytics">
      <section className="panel chart-panel"><div className="panel-head"><div><h2>Sales analytics</h2><p>Net sales · last 30 days · {currency}</p></div></div>{state.sales.length ? <BarChart data={metrics.salesTrend} currency={currency}/> : <EmptyState icon="chart" title="No sales yet" description="Record a sale in Point of Sale to see sales analytics."/>}</section>
      <section className="panel chart-panel"><div className="panel-head"><div><h2>Inventory distribution</h2><p>Active batch cost value by category</p></div></div>{inventoryDistribution.length ? <DonutChart data={inventoryDistribution} centerLabel={`${activeBatchCount} batches`}/> : <EmptyState icon="box" title="No inventory yet" description="Add a medicine and receive a batch to see inventory distribution."/>}</section>
    </div>

    <div className="dashboard-analytics">
      <section className="panel chart-panel"><div className="panel-head"><div><h2>Purchase analytics</h2><p>Ordered purchase value · last 30 days · {currency}</p></div></div>{state.purchases.length ? <BarChart data={metrics.purchaseTrend} currency={currency}/> : <EmptyState icon="truck" title="No purchases yet" description="Create a purchase order to see purchase analytics."/>}</section>
      <section className="panel chart-panel"><div className="panel-head"><div><h2>Revenue and profit trend</h2><p>Gross profit · last 30 days · {currency}</p></div></div>{state.sales.length ? <LineChart data={profitTrend} currency={currency}/> : <EmptyState icon="trend-up" title="No profit trend yet" description="Sales and profit trends are calculated from current session records."/>}</section>
    </div>

    <div className="dashboard-bottom">
      <section className="panel table-panel dashboard-activity"><div className="panel-head"><div><h2>Recent activity</h2><p>Sales, purchases, payments and stock movements</p></div><Button size="sm" variant="ghost" onClick={() => navigate('reports')}>Reports</Button></div>{activities.length ? <div className="activity-list">{activities.map((item) => <button key={item.id} onClick={() => navigate(item.module)}><span className="activity-icon"><Icon name={item.icon} size={17}/></span><span><strong>{item.title}{item.demo && <Badge tone="accent">Sample</Badge>}</strong><small>{item.detail}</small></span><time>{formatDate(item.date)}</time><Icon name="chevron-right" size={15}/></button>)}</div> : <EmptyState icon="activity" title="No recent activity" description="Sales, purchases, payments and stock movements will appear here as they are recorded."/>}</section>

      <div className="dashboard-side-panels">
        <section className="panel expiry-overview"><div className="panel-head"><div><h2>Expiry overview</h2><p>Current batch status</p></div><Button size="sm" variant="ghost" onClick={() => navigate('expiry')}>Review</Button></div><div className="expiry-rows">{expiryRows.map((row) => <button key={row.label} onClick={() => navigate('expiry')}><span><i className={row.tone}/>{row.label}</span><strong>{row.value}</strong><div className="expiry-bar"><i className={row.tone} style={{ width: `${row.value / maxExpiry * 100}%` }}/></div></button>)}</div></section>
        <section className="panel stock-movement-panel"><div className="panel-head"><div><h2>Stock movement</h2><p>Latest session events</p></div><Button size="sm" variant="ghost" onClick={() => navigate('inventory')}>Inventory</Button></div>{state.stockMovements.length ? <div className="movement-summary">{[...state.stockMovements].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3).map((movement) => <div key={movement.id}><span>{movement.type.replaceAll('-', ' ')}</span><strong className={movement.quantity < 0 ? 'text-danger' : 'text-success'}>{movement.quantity > 0 ? '+' : ''}{movement.quantity}</strong></div>)}</div> : <p className="panel-empty muted">No stock movements yet.</p>}</section>
      </div>
    </div>
  </div>;
}
