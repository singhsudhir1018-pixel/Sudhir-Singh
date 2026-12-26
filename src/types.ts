export interface Farm {
  id: string;
  name: string;
  location: string;
  ownerUid: string;
  createdAt: number;
}

export interface SettledLogAllocation {
  logId: string;
  batchId?: string;
  amount: number;
}

export interface Transaction {
  id: string;
  farmId: string;
  type: 'INCOME' | 'EXPENSE' | 'CAPITAL_INFLOW';
  amount: number;
  category: string;
  subCategory?: string;
  partyId?: string;
  batchId?: string;
  accountId?: string;
  paymentMethod: string;
  dateBS: string;
  notes?: string;
  partyBalanceEffect?: 'ADD_DUE' | 'REDUCE_DUE' | 'NONE' | 'SUPPLIER_ADVANCE_ADD' | 'SUPPLIER_ADVANCE_SETTLE';
  settledLogAllocations?: SettledLogAllocation[];
  receiptUrl?: string;
  receiptName?: string;
  receiptType?: 'image' | 'pdf' | string;
  receiptStoragePath?: string;
  galleryItemId?: string;
  createdAt?: number;
  createdBy?: string;
}

export interface InventoryLot {
  id: string;
  unitPrice: number;
  initialQty: number;
  remainingQty: number;
  dateBS: string;
  notes?: string;
  createdAt: number;
}

export interface InventoryLotDeduction {
  lotId: string;
  qty: number;
  unitPrice: number;
}

export interface InventoryItem {
  id: string;
  farmId: string;
  itemName: string;
  category: string;
  subCategory?: string;
  currentStock: number;
  addedStock?: number;
  usedStock?: number;
  damagedLostStock?: number;
  unit: string;
  minThreshold: number;
  expiryDateBS?: string;
  unitPrice?: number;
  totalStockValue?: number;
  lots?: InventoryLot[];
  createdAt?: number;
}

export type InventoryLogReason =
  | 'INITIAL'
  | 'ADD'
  | 'DAMAGED'
  | 'LOST'
  | 'EXPIRED'
  | 'USED'
  | 'OTHER_DEDUCT';

export interface InventoryLog {
  id: string;
  farmId: string;
  itemId: string;
  itemName: string;
  unit: string;
  actionType: 'ADD' | 'DEDUCT';
  reasonCategory: InventoryLogReason;
  quantity: number;
  previousStock: number;
  newStock: number;
  dateBS: string;
  reason: string;
  unitPrice?: number;
  totalValue?: number;
  lossValue?: number;
  lotId?: string;
  lotDeductions?: InventoryLotDeduction[];
  transactionId?: string;
  createdAt: number;
}

export interface Category {
  id: string;
  farmId: string;
  name: string;
  type: 'INCOME' | 'EXPENSE' | 'INVENTORY';
}

export interface Party {
  id: string;
  farmId: string;
  partyCode?: string;
  name: string;
  type: 'BUYER' | 'SUPPLIER';
  phone: string;
  address?: string;
  email?: string;
  photoUrl?: string;
  panVat?: string;
  pendingBalance: number;
  advanceBalance?: number;
  balanceCategory?: string;
  balanceSubCategory?: string;
  balanceReason?: string;
  initialBalance?: number;
  initialBalanceDateBS?: string;
  createdAt?: number;
}

export interface Partner {
  id: string;
  farmId: string;
  name: string;
  investmentAmount: number;
  profitSharePercentage: number;
  phone: string;
  address?: string;
  email?: string;
  photoUrl?: string;
  joiningDateBS: string;
  dividendPayable: number;
}

export type LivestockSpecies =
  | 'CHICKEN'
  | 'DUCK'
  | 'GOAT'
  | 'FISH'
  | 'PIG'
  | 'CATTLE'
  | 'OTHER';

export interface Batch {
  id: string;
  farmId: string;
  batchName: string;
  type: 'CROP' | 'LIVESTOCK';
  species?: LivestockSpecies;
  speciesLabel?: string;
  supplierId?: string;
  supplierName?: string;
  startDateBS: string;
  initialCount?: number;
  addedCount?: number;
  deadCount?: number;
  soldCount?: number;
  unitPrice?: number;
  purchaseTotalCost?: number;
  notes?: string;
  status: 'ACTIVE' | 'COMPLETED';
  totalExpense: number;
  totalIncome: number;
  createdAt?: number;
}

export interface LivestockLog {
  id: string;
  farmId: string;
  batchId: string;
  batchName: string;
  species?: LivestockSpecies;
  eventType: 'INITIAL' | 'MORTALITY' | 'ADDITION' | 'SALE';
  quantity: number;
  dateBS: string;
  partyId?: string;
  partyName?: string;
  amount?: number;
  receivedAmount?: number;
  remainingAmount?: number;
  notes?: string;
  transactionId?: string;
  creditTransactionId?: string;
  creditOnlyPartyId?: string;
  creditOnlyAmount?: number;
  createdAt: number;
}

export interface Lease {
  id: string;
  farmId: string;
  title: string;
  area: string;
  ponds: number;
  lessorName: string;
  lessorPhone: string;
  startDateBS: string;
  endDateBS: string;
  totalAmount: number;
  paidAmount: number;
  documentUrl?: string;
}

export interface Employee {
  id: string;
  farmId: string;
  // 1. Basic & Personal Info
  photoUrl?: string;
  name: string;
  nameEn?: string;
  employeeCode?: string;
  dobBS?: string;
  age?: number;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  phone?: string;
  whatsapp?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  permanentAddress?: string;
  temporaryAddress?: string;
  citizenshipNo?: string;
  // 2. Role & Farm Assignment
  role: string;
  department?: string;
  type: 'PERMANENT' | 'CONTRACT' | 'SEASONAL' | 'DAILY_WAGE';
  joinDateBS: string;
  status: 'ACTIVE' | 'ON_LEAVE' | 'RESIGNED' | 'INACTIVE';
  reportingSupervisor?: string;
  // 3. Payroll & Attendance
  salaryType?: 'MONTHLY' | 'WEEKLY' | 'DAILY' | 'TASK_BASED';
  rate: number;
  paymentMethod?: 'CASH' | 'BANK' | 'WALLET';
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  walletProvider?: string;
  walletId?: string;
  ssfEnabled?: boolean;
  ssfNumber?: string;
  pensionAmount?: number;
  bonusAmount?: number;
  advanceBalance?: number;
  shift?: 'MORNING' | 'DAY' | 'NIGHT' | 'FLEXIBLE';
  overtimeRate?: number;
  notes?: string;
  createdAt?: number;
}

export interface Attendance {
  id: string;
  farmId: string;
  employeeId: string;
  dateBS: string;
  status: 'PRESENT' | 'ABSENT' | 'HALF_DAY';
}

export interface Task {
  id: string;
  farmId: string;
  title: string;
  description?: string;
  category: string;
  priority?: 'HIGH' | 'MEDIUM' | 'LOW';
  assigneeId?: string;
  assignedWorker?: string;
  dueDateBS: string;
  dueTime?: string;
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  createdAt?: number;
  updatedAt?: number;
}

export interface GalleryItem {
  id: string;
  farmId: string;
  title: string;
  category: string;
  vendorName?: string;
  dateBS: string;
  amount?: number;
  fileUrl: string;
  fileName: string;
  fileType: 'image' | 'pdf' | string;
  fileSize?: number;
  storagePath?: string;
  notes?: string;
  transactionId?: string;
  createdAt: number;
  createdBy?: string;
}

export interface BankAccount {
  id: string;
  farmId: string;
  name: string;
  type: 'CASH' | 'BANK' | 'WALLET';
  accountNumber?: string;
  bankName?: string;
  initialBalance: number;
  currentBalance: number;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: number;
}

export interface Transfer {
  id: string;
  farmId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  fee: number;
  dateBS: string;
  reference?: string;
  notes?: string;
  createdAt: number;
}

export interface GeneralSettings {
  farmId: string;
  logoUrl?: string;
  farmName: string;
  address: string;
  panNumber: string;
  email: string;
  phone: string;
  photoUrl?: string;
  regNumber: string;
  currencyFormat: 'SOUTH_ASIAN' | 'INTERNATIONAL';
  currencySymbol: string;
  calendarType: 'BS' | 'AD';
}

export interface FarmProfileSettings {
  farmName: string;
  address: string;
  panNumber: string;
  email: string;
  phone: string;
  photoUrl?: string;
  regNumber: string;
  currencyFormat: 'SOUTH_ASIAN' | 'INTERNATIONAL';
  currencySymbol: string;
  calendarType: 'BS' | 'AD';
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  role: 'ADMIN' | 'MANAGER' | 'ACCOUNTANT' | 'STAFF' | 'WORKER';
  status?: 'ACTIVE' | 'INACTIVE';
  farmId: string;
  languagePref: 'en' | 'ne';
  createdAt?: number;
  createdBy?: string;
}

export interface PartnerContribution {
  id: string;
  farmId: string;
  partnerId: string;
  partnerName: string;
  amount: number;
  dateBS: string;
  targetAccountId: string;
  paymentMethod: string;
  notes: string;
  transactionId?: string;
  createdAt: number;
  createdBy?: string;
}

export interface SubCategory {
  id: string;
  farmId: string;
  categoryId: string;
  name: string;
}
