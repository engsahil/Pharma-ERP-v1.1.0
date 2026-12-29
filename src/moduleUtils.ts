import type { AppState } from './types';

export const BUSINESS_BRANCH_ID = 'business';

export function isDemoSession(state: AppState): boolean {
  return Boolean(state.demoDataLoaded || state.business?.demo || state.owner?.demo);
}

export function branchOptions(state: AppState): { id: string; name: string }[] {
  const branches = state.branches.map((branch) => ({ id: branch.id, name: branch.name }));
  return branches.length ? branches : [{ id: BUSINESS_BRANCH_ID, name: 'Business stock' }];
}

export function branchLabel(state: AppState, id: string): string {
  if (id === BUSINESS_BRANCH_ID && !state.branches.length) return 'Business stock';
  return state.branches.find((branch) => branch.id === id)?.name || 'Unassigned branch';
}

export function downloadText(filename: string, text: string, type = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsText(file);
  });
}

export function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The image could not be read.'));
    reader.readAsDataURL(file);
  });
}

export function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCSV(rows: unknown[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}

export function initials(name: string): string {
  return name.split(' ').filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'U';
}
