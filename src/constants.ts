import type { BusinessType, ModuleKey } from './types';
import type { IconName } from './components';

export const BUSINESS_TYPES: { value: BusinessType; label: string }[] = [
  { value: 'retail-pharmacy', label: 'Retail pharmacy' },
  { value: 'medical-store', label: 'General medical store' },
  { value: 'medicine-shop', label: 'Medicine shop' },
  { value: 'hospital-pharmacy', label: 'Hospital pharmacy' },
  { value: 'clinic-pharmacy', label: 'Clinic pharmacy' },
  { value: 'equipment-store', label: 'Surgical & medical equipment store' },
  { value: 'supply-store', label: 'Medical supply store' },
  { value: 'wholesaler', label: 'Medicine wholesaler' },
  { value: 'distributor', label: 'Medicine distributor' },
  { value: 'chain', label: 'Multi-branch pharmacy chain' },
  { value: 'hospital-supply', label: 'Hospital medical supply department' },
  { value: 'healthcare-retail', label: 'Healthcare retail business' },
];

export interface NavChild {
  module: ModuleKey;
  label: string;
}

export interface NavGroup {
  id: string;
  label: string;
  icon: IconName;
  module?: ModuleKey;
  children?: NavChild[];
}

/** Every application module appears exactly once in this navigation model. */
export const NAV_GROUPS: NavGroup[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid', module: 'dashboard' },
  { id: 'sales', label: 'Sales', icon: 'cart', children: [
    { module: 'pos', label: 'Point of Sale' },
    { module: 'returns', label: 'Returns' },
  ] },
  { id: 'catalog', label: 'Catalog & Stock', icon: 'pill', children: [
    { module: 'medicines', label: 'Medicines' },
    { module: 'inventory', label: 'Inventory & Batches' },
    { module: 'expiry', label: 'Expiry Management' },
  ] },
  { id: 'purchasing', label: 'Purchasing', icon: 'truck', children: [
    { module: 'purchases', label: 'Purchase Orders' },
    { module: 'suppliers', label: 'Suppliers' },
  ] },
  { id: 'customers', label: 'Customers', icon: 'users', children: [
    { module: 'customers', label: 'Customer Directory' },
    { module: 'prescriptions', label: 'Prescription References' },
  ] },
  { id: 'finance', label: 'Finance', icon: 'wallet', children: [
    { module: 'finance', label: 'Finance & Accounting' },
    { module: 'reports', label: 'Reports' },
  ] },
  { id: 'organization', label: 'Organization', icon: 'branch', children: [
    { module: 'employees', label: 'Team' },
    { module: 'branches', label: 'Branches' },
  ] },
  { id: 'system', label: 'System', icon: 'gear', children: [
    { module: 'notifications', label: 'Notifications' },
    { module: 'settings', label: 'Settings' },
    { module: 'admin-profile', label: 'My Profile' },
    { module: 'business-profile', label: 'Business Profile' },
  ] },
];

export const MODULE_TITLES: Record<ModuleKey, string> = {
  dashboard: 'Dashboard', medicines: 'Medicines', inventory: 'Inventory', pos: 'Point of Sale',
  purchases: 'Purchases', suppliers: 'Suppliers', customers: 'Customers', prescriptions: 'Prescription References',
  expiry: 'Expiry Management', returns: 'Returns', finance: 'Finance & Accounting', employees: 'Team',
  branches: 'Branches', reports: 'Reports', notifications: 'Notifications', settings: 'Settings',
  'admin-profile': 'My Profile', 'business-profile': 'Business Profile',
};
