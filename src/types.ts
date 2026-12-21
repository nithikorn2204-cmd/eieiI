export type UserRole = 'member' | 'technician' | 'admin';

export type RepairStatus =
  | 'pending'
  | 'diagnosing'
  | 'repairing'
  | 'completed'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'cod' | 'bank_transfer';

export type PaymentStatus =
  | 'unpaid'
  | 'cod_pending'
  | 'verifying'
  | 'paid'
  | 'rejected';

export type DeliveryMode = 'dropoff' | 'pickup';

export type ServiceCategory =
  | 'software'
  | 'hardware'
  | 'laptop'
  | 'maintenance';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  address: string;
  role: UserRole;
  active: boolean;
  specialty?: string;
  availability?: 'available' | 'busy' | 'offline';
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface ServiceItem {
  id: string;
  name: string;
  category: ServiceCategory;
  description: string;
  price: number;
  estimatedTime: string;
  active: boolean;
}

export interface RepairServiceSelection {
  serviceId: string;
  name: string;
  price: number;
}

export interface ExtraCharge {
  description: string;
  amount: number;
}

export interface PaymentRecord {
  id: string;
  repairId: string;
  ticketCode: string;
  memberId: string;
  memberName: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  transferDate?: string;
  transferRef?: string;
  slipDataUrl?: string;
  codAddress?: string;
  codPhone?: string;
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RepairTicket {
  id: string;
  ticketCode: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberPhone: string;
  address: string;
  deliveryMode: DeliveryMode;
  deviceType: string;
  deviceBrandModel: string;
  selectedServices: RepairServiceSelection[];
  issueDescription: string;
  status: RepairStatus;
  statusNote: string;
  technicianId: string | null;
  technicianName: string | null;
  extraCharges: ExtraCharge[];
  baseTotal: number;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  createdAt: string;
  updatedAt: string;
}

export interface BankAccountInfo {
  bankName: string;
  accountName: string;
  accountNumber: string;
  promptPayId: string;
  branch: string;
}

export interface SystemSettings {
  databaseName: string;
  siteName: string;
  contactPhone: string;
  contactEmail: string;
  shopAddress: string;
  openingHours: string;
  bankAccount: BankAccountInfo;
  registrationOpen: boolean;
  maintenanceMode: boolean;
  rateLimitEnabled: boolean;
  maxLoginAttempts: number;
  lockoutSeconds: number;
  blockedIps: string[];
  githubRepoUrl: string;
  githubPagesUrl: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  severity: AuditSeverity;
  actor: string;
  role: UserRole | 'system' | 'anonymous';
  action: string;
  detail: string;
  ip: string;
}

export interface ActiveSessionInfo {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  ip: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface PublicConfig {
  siteName: string;
  contactPhone: string;
  contactEmail: string;
  shopAddress: string;
  openingHours: string;
  bankAccount: BankAccountInfo;
  registrationOpen: boolean;
  maintenanceMode: boolean;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface AdminDatabaseSnapshot {
  databaseName: string;
  engine: string;
  firebaseConfigured: boolean;
  firebaseDatabaseId: string;
  collections: {
    name: string;
    count: number;
    records: unknown[];
  }[];
  exportedAt: string;
}

export type RealtimeEventType =
  | 'connected'
  | 'repair:created'
  | 'repair:updated'
  | 'repair:deleted'
  | 'payment:created'
  | 'payment:updated'
  | 'service:updated'
  | 'settings:updated'
  | 'user:updated';

export interface RealtimeEvent {
  type: RealtimeEventType;
  at: string;
  source?: 'member' | 'technician' | 'admin' | 'system';
  repairId?: string;
  ticketCode?: string;
  memberId?: string;
  memberName?: string;
  deviceBrandModel?: string;
  actorName?: string;
  summary?: string;
}
