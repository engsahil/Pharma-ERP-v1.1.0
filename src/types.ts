export type BusinessType =
  | 'retail-pharmacy'
  | 'medical-store'
  | 'medicine-shop'
  | 'hospital-pharmacy'
  | 'clinic-pharmacy'
  | 'equipment-store'
  | 'supply-store'
  | 'wholesaler'
  | 'distributor'
  | 'chain'
  | 'hospital-supply'
  | 'healthcare-retail';

export type IssueStrategy = 'FEFO' | 'FIFO';
export type PaymentMethod = 'Cash' | 'Card' | 'Bank transfer' | 'Credit';

export interface PaymentAllocation {
  method: PaymentMethod;
  amount: number;
}
export type ModuleKey =
  | 'dashboard'
  | 'medicines'
  | 'inventory'
  | 'pos'
  | 'purchases'
  | 'suppliers'
  | 'customers'
  | 'prescriptions'
  | 'expiry'
  | 'returns'
  | 'finance'
  | 'employees'
  | 'branches'
  | 'reports'
  | 'notifications'
  | 'settings'
  | 'admin-profile'
  | 'business-profile';

export interface DemoFlag {
  demo?: boolean;
}

export interface Business extends DemoFlag {
  id: string;
  name: string;
  type: BusinessType;
  logoDataUrl?: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  taxRegistration: string;
  website: string;
  description: string;
}

export interface Owner extends DemoFlag {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  designation: string;
  role: 'Owner' | 'Manager' | 'Pharmacist' | 'Cashier' | 'Viewer';
  avatarDataUrl?: string;
}

export interface Branch extends DemoFlag {
  id: string;
  name: string;
  address: string;
  city: string;
  country: string;
  phone: string;
}

export interface Medicine extends DemoFlag {
  id: string;
  name: string;
  genericName: string;
  brand: string;
  manufacturer: string;
  category: string;
  dosageForm: string;
  strength: string;
  packSize: number;
  packUnit: string;
  baseUnit: string;
  barcode: string;
  sku: string;
  purchasePrice: number;
  retailPrice: number;
  wholesalePrice: number;
  taxRate: number;
  prescriptionRequired: boolean;
  storageRequirements: string;
  minimumStock: number;
  description: string;
}

export interface Batch extends DemoFlag {
  id: string;
  medicineId: string;
  branchId: string;
  batchNumber: string;
  expiryDate: string;
  manufacturingDate: string;
  quantity: number;
  purchasePrice: number;
  supplierId: string;
  receivedDate: string;
  status: 'active' | 'segregated' | 'damaged' | 'lost';
}

export interface Supplier extends DemoFlag {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
}

export interface Customer extends DemoFlag {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  /** Optional frontend credit limit; zero means credit sales are not allowed. */
  creditLimit?: number;
}

export interface SaleItem {
  medicineId: string;
  batchId: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  unit: string;
}

export interface Sale extends DemoFlag {
  id: string;
  invoiceNumber: string;
  branchId: string;
  customerId?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: PaymentMethod;
  /** Itemized settlement for split payments or customer credit. */
  payments?: PaymentAllocation[];
  cashierId: string;
  prescriptionId?: string;
  createdAt: string;
}

export interface PurchaseItem {
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  /** Quantity ordered. */
  quantity: number;
  /** Quantity received across all receipts. */
  receivedQuantity?: number;
  unitCost: number;
  batchId?: string;
}

export interface PurchaseReceipt {
  id: string;
  purchaseItemIndex: number;
  batchId: string;
  quantity: number;
  unitCost: number;
  receivedAt: string;
}

export interface Purchase extends DemoFlag {
  id: string;
  poNumber: string;
  supplierId: string;
  branchId: string;
  items: PurchaseItem[];
  receipts?: PurchaseReceipt[];
  status: 'pending' | 'received' | 'partial';
  paidAmount: number;
  creditAmount?: number;
  createdAt: string;
}

export interface ReturnItem {
  medicineId: string;
  batchId?: string;
  quantity: number;
  unitPrice: number;
  costPrice?: number;
  /** Index in the original sale/purchase item list, used to prevent repeat returns. */
  referenceItemIndex?: number;
}

export interface ReturnRecord extends DemoFlag {
  id: string;
  type: 'sales' | 'purchase';
  referenceId: string;
  branchId: string;
  items: ReturnItem[];
  reason: string;
  refundAmount: number;
  /** Net revenue before tax reversed by a sales return. */
  revenueAdjustment?: number;
  /** Cost reversed when returned stock is restored to inventory. */
  cogsAdjustment?: number;
  /** Tax refunded to the customer, separate from net revenue. */
  taxAdjustment?: number;
  /** Settlement chosen for a sales refund; purchase returns are non-cash credits. */
  refundMethod?: PaymentMethod;
  createdAt: string;
}

export interface FinanceEntry extends DemoFlag {
  id: string;
  type: 'income' | 'expense';
  category: string;
  description: string;
  amount: number;
  date: string;
  branchId: string;
  saleId?: string;
  returnId?: string;
  customerId?: string;
  paymentMethod?: PaymentMethod;
  /** Non-cash payable/inventory credits do not enter the cash-flow chart. */
  nonCash?: boolean;
}

export interface Employee extends DemoFlag {
  id: string;
  fullName: string;
  username: string;
  role: Owner['role'];
  active: boolean;
}

export interface Prescription extends DemoFlag {
  id: string;
  prescriptionNumber: string;
  patientName: string;
  patientReference: string;
  prescriberName: string;
  prescriptionDate: string;
  medicineIds: string[];
  notes: string;
  status: 'recorded' | 'reviewed' | 'dispensed';
}

export interface AppNotification extends DemoFlag {
  id: string;
  type: 'low-stock' | 'expiry' | 'expired' | 'purchase' | 'payment' | 'system';
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  relatedId?: string;
}

export interface HeldBill extends DemoFlag {
  id: string;
  items: SaleItem[];
  discountPct: number;
  taxPct: number;
  paymentMethod: PaymentMethod;
  payments?: PaymentAllocation[];
  branchId?: string;
  customerId?: string;
  prescriptionId?: string;
  createdAt: string;
}

export interface NotificationPreferences {
  lowStock: boolean;
  expiry: boolean;
  purchases: boolean;
  payments: boolean;
}

export interface Settings {
  currency: string;
  financialYearStart: 'July' | 'January' | 'October';
  expiryWarningDays: number;
  issueStrategy: IssueStrategy;
  defaultTaxRate: number;
  notificationPreferences: NotificationPreferences;
}

export interface StockMovement extends DemoFlag {
  id: string;
  medicineId: string;
  batchId?: string;
  branchId: string;
  type: 'opening' | 'receipt' | 'sale' | 'sales-return' | 'purchase-return' | 'adjustment' | 'transfer-out' | 'transfer-in' | 'segregation';
  /** Signed quantity change; status-only movements use zero. */
  quantity: number;
  referenceId?: string;
  reason?: string;
  createdAt: string;
}

export interface AuditEntry extends DemoFlag {
  id: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface AppState {
  business: Business | null;
  owner: Owner | null;
  branches: Branch[];
  medicines: Medicine[];
  batches: Batch[];
  suppliers: Supplier[];
  customers: Customer[];
  sales: Sale[];
  purchases: Purchase[];
  returns: ReturnRecord[];
  financeEntries: FinanceEntry[];
  employees: Employee[];
  prescriptions: Prescription[];
  stockMovements: StockMovement[];
  notifications: AppNotification[];
  heldBills: HeldBill[];
  auditLog: AuditEntry[];
  settings: Settings;
  demoDataLoaded: boolean;
}

export interface CartLine {
  medicine: Medicine;
  quantity: number;
  unit: string;
}

export interface DashboardMetrics {
  todaySales: number;
  todayInvoices: number;
  totalSales: number;
  totalPurchases: number;
  grossProfit: number;
  totalMedicines: number;
  totalUnits: number;
  lowStock: number;
  nearExpiry: number;
  expired: number;
  pendingPurchases: number;
  supplierPayables: number;
  inventoryValue: number;
  salesTrend: { label: string; value: number }[];
  purchaseTrend: { label: string; value: number }[];
  categoryShare: { label: string; value: number; color: string }[];
}
