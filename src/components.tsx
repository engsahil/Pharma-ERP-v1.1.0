import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { formatMoney } from './domain';

export type IconName =
  | 'grid' | 'pill' | 'box' | 'cart' | 'truck' | 'building' | 'users' | 'file' | 'clock' | 'rotate'
  | 'wallet' | 'user' | 'branch' | 'chart' | 'gear' | 'bell' | 'search' | 'chevron'
  | 'chevron-right' | 'plus' | 'minus' | 'download' | 'upload' | 'trash' | 'edit' | 'x' | 'check'
  | 'alert' | 'camera' | 'printer' | 'trend-up' | 'db' | 'refresh' | 'card' | 'cash' | 'bank'
  | 'pause' | 'activity' | 'lock' | 'layers' | 'info' | 'menu' | 'arrow' | 'receipt';

const iconPaths: Record<IconName, ReactNode> = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  pill: <><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/></>,
  box: <><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></>,
  cart: <><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></>,
  truck: <><path d="M14 17V5H2v12h12Z"/><path d="M14 8h4l4 4v5h-8"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></>,
  building: <><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01"/></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
  file: <><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/></>,
  clock: <><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></>,
  rotate: <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></>,
  wallet: <><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5M18 12a2 2 0 0 0 0 4h4v-4Z"/></>,
  user: <><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></>,
  branch: <><path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></>,
  chart: <><path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3"/></>,
  gear: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></>,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></>,
  search: <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  'chevron-right': <path d="m9 18 6-6-6-6"/>,
  plus: <path d="M5 12h14M12 5v14"/>,
  minus: <path d="M5 12h14"/>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></>,
  trash: <><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></>,
  edit: <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>,
  x: <path d="M18 6 6 18M6 6l12 12"/>,
  check: <path d="M20 6 9 17l-5-5"/>,
  alert: <><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/></>,
  camera: <><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></>,
  printer: <><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></>,
  'trend-up': <><path d="m22 7-8.5 8.5-5-5L2 17M16 7h6v6"/></>,
  db: <><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/></>,
  refresh: <><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"/></>,
  card: <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></>,
  cash: <><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></>,
  bank: <><path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7m-12-8 9-5 9 5z"/></>,
  pause: <><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></>,
  activity: <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>,
  lock: <><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></>,
  layers: <><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65M22 12.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></>,
  info: <><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
  receipt: <><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8M8 11h8M8 15h5"/></>,
};

export function Icon({ name, size = 18, className = '' }: { name: IconName; size?: number; className?: string }) {
  return <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>;
}

export function Logo({ size = 34, light = false }: { size?: number; light?: boolean }) {
  return <svg className={`logo-mark ${light ? 'logo-light' : ''}`} width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Pharma360">
    <path d="M40.45 14.5 A19 19 0 1 1 30.5 6.14" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round"/>
    <g transform="rotate(45 24 24)">
      <path d="M24 13 A5.5 5.5 0 0 1 29.5 18.5 L29.5 29.5 A5.5 5.5 0 0 1 24 35 Z" fill="currentColor"/>
      <path d="M24 13 A5.5 5.5 0 0 0 18.5 18.5 L18.5 29.5 A5.5 5.5 0 0 0 24 35 Z" fill="currentColor" opacity=".42"/>
    </g>
  </svg>;
}

export function Wordmark({ light = false }: { light?: boolean }) {
  return <div className={`wordmark ${light ? 'wordmark-light' : ''}`}>PHARMA360</div>;
}

export function BusinessLogo({ name, src, size = 34 }: { name: string; src?: string; size?: number }) {
  return src
    ? <img className="business-logo" src={src} alt={`${name} logo`} style={{ width: size, height: size }} />
    : <Logo size={size} />;
}

export function UserAvatar({ name, src, size = 34 }: { name: string; src?: string; size?: number }) {
  const label = name.split(' ').filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'U';
  return src
    ? <img className="avatar avatar-image" src={src} alt={`${name} profile`} style={{ width: size, height: size }} />
    : <span className="avatar" style={{ width: size, height: size }}>{label}</span>;
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'dark' | 'accent' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  icon?: IconName;
}

export function Button({ variant = 'dark', size = 'md', icon, className = '', children, ...props }: ButtonProps) {
  return <button className={`button button-${variant} button-${size} ${className}`} {...props}>
    {icon && <Icon name={icon} size={size === 'sm' ? 15 : 17}/>}<span>{children}</span>
  </button>;
}

export function Field({ label, children, hint, error, className = '' }: { label: string; children: ReactNode; hint?: string; error?: string; className?: string }) {
  return <label className={`field ${className}`}>
    <span className="field-label">{label}</span>{children}
    {hint && !error && <span className="field-hint">{hint}</span>}
    {error && <span className="field-error">{error}</span>}
  </label>;
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className="text-input" {...props}/>;
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className="text-input select-input" {...props}/>;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className="text-input text-area" {...props}/>;
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function StatusPill({ status }: { status: string }) {
  const tone = ['In stock', 'received', 'reviewed', 'dispensed', 'active'].includes(status) ? 'success'
    : ['Expired', 'segregated', 'damaged', 'lost'].includes(status) ? 'danger'
    : ['Near expiry', 'Low stock', 'pending', 'partial'].includes(status) ? 'warning' : 'neutral';
  return <Badge tone={tone}>{status}</Badge>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return <div className="page-header"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{actions && <div className="page-actions">{actions}</div>}</div>;
}

export function EmptyState({ icon = 'box', title, description, action }: { icon?: IconName; title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Icon name={icon} size={28}/></div><h3>{title}</h3><p>{description}</p>{action}</div>;
}

export function Modal({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const dialogRef = useRef<HTMLElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement as HTMLElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (dialog && !dialog.contains(document.activeElement)) dialog.querySelector<HTMLButtonElement>('button')?.focus();
    });
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== 'Tab') return;
      const focusable = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])') || [])].filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
      returnFocusRef.current?.focus();
    };
  }, [open]);
  if (!open) return null;
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialogRef} className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-head"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close dialog"><Icon name="x"/></button></div>
      <div className="modal-body">{children}</div>
    </section>
  </div>;
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, warning, confirmLabel = 'Confirm', requireText, danger = true }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; description: string; warning?: string; confirmLabel?: string; requireText?: string; danger?: boolean;
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => { if (open) setTyped(''); }, [open]);
  const confirmed = !requireText || typed === requireText;
  return <Modal open={open} onClose={onClose} title={title}>
    <div className={`warning-box ${danger ? 'warning-danger' : ''}`}><Icon name="alert"/><div><strong>Explicit confirmation required</strong><p>{description}</p>{warning && <p>{warning}</p>}</div></div>
    {requireText && <Field label={`Type ${requireText} to confirm`}><TextInput value={typed} onChange={(event) => setTyped(event.target.value)} autoFocus placeholder={requireText}/></Field>}
    <div className="modal-actions"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'accent'} disabled={!confirmed} onClick={onConfirm}>{confirmLabel}</Button></div>
  </Modal>;
}

export function SearchBox({ value, onChange, placeholder = 'Search…', className = '' }: { value: string; onChange: (value: string) => void; placeholder?: string; className?: string }) {
  return <div className={`search-box ${className}`}><Icon name="search" size={17}/><input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder}/></div>;
}

export function BarChart({ data, currency = 'PKR', height = 210 }: { data: { label: string; value: number }[]; currency?: string; height?: number }) {
  const width = 760;
  const base = height - 28;
  const max = Math.max(...data.map((item) => item.value), 1) * 1.12;
  const slot = width / Math.max(data.length, 1);
  const gap = Math.min(10, slot * .3);
  return <div className="chart" style={{ minHeight: height }}><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Bar chart">
    <line x1="0" y1={base} x2={width} y2={base} stroke="var(--line)"/>
    {data.map((item, index) => {
      const barHeight = Math.max(item.value > 0 ? 3 : 0, item.value / max * (base - 12));
      const x = index * slot + gap / 2;
      return <g key={`${item.label}-${index}`}><rect x={x} y={base - barHeight} width={Math.max(2, slot - gap)} height={barHeight} rx="2.5" fill={index === data.length - 1 ? 'var(--accent)' : 'var(--ink)'}><title>{item.label}: {formatMoney(item.value, currency)}</title></rect>{index % 5 === 0 && <text x={x + (slot - gap) / 2} y={height - 7} textAnchor="middle" fontSize="10" fill="var(--muted)">{item.label}</text>}</g>;
    })}
  </svg></div>;
}

export function LineChart({ data, currency = 'PKR', color = 'var(--accent)', height = 190 }: { data: { label: string; value: number }[]; currency?: string; color?: string; height?: number }) {
  const width = 760;
  const max = Math.max(...data.map((item) => item.value), 1) * 1.15;
  const min = Math.min(...data.map((item) => item.value), 0);
  const points = data.map((item, index) => ({
    x: data.length === 1 ? width / 2 : index / (data.length - 1) * width,
    y: height - 18 - ((item.value - min) / Math.max(max - min, 1)) * (height - 38),
    ...item,
  }));
  const path = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  return <div className="chart" style={{ minHeight: height }}><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Line chart">
    <path d={`${path} L${width} ${height} L0 ${height} Z`} fill={color} opacity=".08"/>
    <path d={path} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>
    {points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r="3.5" fill="var(--white)" stroke={color} strokeWidth="2"><title>{point.label}: {formatMoney(point.value, currency)}</title></circle>)}
  </svg></div>;
}

export function Sparkline({ data, color = 'var(--accent)' }: { data: number[]; color?: string }) {
  const width = 200;
  const height = 38;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const points = data.map((value, index) => `${index / Math.max(data.length - 1, 1) * width},${height - 5 - (value - min) / Math.max(max - min, 1) * (height - 12)}`).join(' ');
  return <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true"><polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round"/></svg>;
}

export function DonutChart({ data, centerLabel }: { data: { label: string; value: number; color: string }[]; centerLabel: string }) {
  const id = useId();
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const total = data.reduce((sum, item) => sum + item.value, 0);
  let offset = 0;
  return <div className="donut-layout"><div className="donut"><svg viewBox="0 0 150 150" role="img" aria-label="Category share"><circle cx="75" cy="75" r={radius} fill="none" stroke="var(--soft)" strokeWidth="20"/>{data.map((item, index) => {
    const length = total ? item.value / total * circumference : 0;
    const circle = <circle key={`${id}-${index}`} cx="75" cy="75" r={radius} fill="none" stroke={item.color} strokeWidth="20" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 75 75)"><title>{item.label}: {item.value}%</title></circle>;
    offset += length;
    return circle;
  })}<text x="75" y="72" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--ink)">{centerLabel}</text><text x="75" y="90" textAnchor="middle" fontSize="10" fill="var(--muted)">category share</text></svg></div><div className="donut-legend">{data.map((item) => <div key={item.label}><i style={{ background: item.color }}/><span>{item.label}</span><b>{item.value}%</b></div>)}</div></div>;
}

export function Toast({ message, kind, onClose }: { message: string; kind: 'success' | 'error' | 'info'; onClose: () => void }) {
  return <div className={`toast toast-${kind}`} role="status"><Icon name={kind === 'error' ? 'alert' : kind === 'info' ? 'info' : 'check'} size={17}/><span>{message}</span><button onClick={onClose} aria-label="Dismiss notification"><Icon name="x" size={15}/></button></div>;
}

