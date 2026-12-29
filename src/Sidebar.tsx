import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { NAV_GROUPS } from './constants';
import { Icon, Logo, Wordmark } from './components';
import type { ModuleKey } from './types';

interface SidebarProps {
  module: ModuleKey;
  navigate: (module: ModuleKey) => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

function groupForModule(module: ModuleKey): string {
  return NAV_GROUPS.find((group) => group.module === module || group.children?.some((child) => child.module === module))?.id || 'dashboard';
}

export function Sidebar({ module, navigate, mobileOpen, onMobileClose }: SidebarProps) {
  const [expanded, setExpanded] = useState(false);
  const [activeGroup, setActiveGroup] = useState(() => groupForModule(module));
  const sidebarRef = useRef<HTMLElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => { setActiveGroup(groupForModule(module)); }, [module]);
  useEffect(() => {
    if (!mobileOpen) return;
    returnFocusRef.current = document.activeElement as HTMLElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => sidebarRef.current?.querySelector<HTMLButtonElement>('button')?.focus());
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onMobileClose(); return; }
      if (event.key !== 'Tab') return;
      const focusable = [...(sidebarRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [])].filter((element) => element.getClientRects().length > 0);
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
  }, [mobileOpen, onMobileClose]);

  const go = (target: ModuleKey) => {
    navigate(target);
    if (mobileOpen) onMobileClose();
  };

  const openGroup = (group: (typeof NAV_GROUPS)[number]) => {
    if (group.module) { go(group.module); return; }
    if ((expanded || mobileOpen) && activeGroup === group.id) {
      setActiveGroup('');
      return;
    }
    setActiveGroup(group.id);
    setExpanded(true);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && !mobileOpen && expanded) { event.preventDefault(); setExpanded(false); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...(sidebarRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [])].filter((element) => element.getClientRects().length > 0);
    if (!buttons.length) return;
    event.preventDefault();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : event.key === 'ArrowDown' ? (current + 1 + buttons.length) % buttons.length : (current - 1 + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  return <>
    <aside ref={sidebarRef} id="pharma-navigation" className={`sidebar ${expanded ? 'is-expanded' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`} aria-label="Main navigation" onKeyDown={onKeyDown}>
      <div className="sidebar-brand">
        <button className="sidebar-logo" onClick={() => go('dashboard')} aria-label="Pharma360 dashboard"><Logo size={34} light/></button>
        <div className="sidebar-brand-text"><Wordmark light/><span>Pharmacy ERP</span></div>
      </div>
      <nav className="sidebar-nav">
        {NAV_GROUPS.map((group) => {
          const active = group.module === module || Boolean(group.children?.some((child) => child.module === module));
          const open = (expanded || mobileOpen) && activeGroup === group.id;
          return <div className="sidebar-group" key={group.id}>
            <button
              className={`sidebar-primary ${active ? 'active' : ''}`}
              onClick={() => openGroup(group)}
              aria-label={group.label}
              aria-expanded={group.children ? open : undefined}
              aria-current={group.module === module ? 'page' : undefined}
              title={group.label}
            >
              <Icon name={group.icon} size={21}/><span className="sidebar-label">{group.label}</span>{group.children && <Icon name="chevron" size={14} className="sidebar-chevron"/>}
            </button>
            {open && group.children && <div className="sidebar-submenu">
              {group.children.map((child) => <button key={child.module} className={module === child.module ? 'active' : ''} onClick={() => go(child.module)} aria-current={module === child.module ? 'page' : undefined}>{child.label}</button>)}
            </div>}
          </div>;
        })}
      </nav>
      <button className="sidebar-collapse" onClick={() => setExpanded((value) => !value)} aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'} aria-expanded={expanded} title={expanded ? 'Collapse navigation' : 'Expand navigation'}>
        <Icon name={expanded ? 'chevron-right' : 'chevron'} size={17}/><span className="sidebar-label">{expanded ? 'Collapse' : 'Expand'}</span>
      </button>
    </aside>
    {mobileOpen && <button className="sidebar-scrim" onClick={onMobileClose} aria-label="Close navigation" tabIndex={-1}/>}
  </>;
}
