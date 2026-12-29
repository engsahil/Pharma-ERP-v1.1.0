import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { syncNotifications } from './domain';
import type { AppState } from './types';

interface ToastState {
  message: string;
  kind: 'success' | 'error' | 'info';
}

interface AppContextValue {
  state: AppState;
  update: (updater: (current: AppState) => AppState) => void;
  toast: ToastState | null;
  showToast: (message: string, kind?: ToastState['kind']) => void;
  dismissToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children, initialState }: { children: ReactNode; initialState: AppState }) {
  const [state, setState] = useState<AppState>(initialState);
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const update = useCallback((updater: (current: AppState) => AppState) => {
    setState((current) => {
      const next = updater(current);
      return { ...next, notifications: syncNotifications(next) };
    });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);
  const showToast = useCallback((message: string, kind: ToastState['kind'] = 'success') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ message, kind });
    timer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const value = useMemo(() => ({ state, update, toast, showToast, dismissToast }), [state, update, toast, showToast, dismissToast]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
