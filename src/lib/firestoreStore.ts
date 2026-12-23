import type {User} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AuditLog,
  AuditSeverity,
  DeliveryMode,
  ExtraCharge,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PublicConfig,
  PublicUser,
  RepairServiceSelection,
  RepairStatus,
  RepairTicket,
  ServiceCategory,
  ServiceItem,
  SystemSettings,
  UserRole,
} from '../types.ts';
import {BOOTSTRAPPED_ADMIN_EMAIL, FIREBASE_DATABASE_ID, db} from './firebase.ts';
import {OperationType, handleFirestoreError} from './firestoreErrors.ts';

// Schema limits synchronized verbatim with firebase-blueprint.json & firestore.rules
const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const CODE_PATTERN = /^[A-Z0-9_\-]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  if (cleaned && ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
}

export function sanitizeCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '-').slice(0, 32);
  if (cleaned.length >= 3 && CODE_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `EE-${Date.now().toString().slice(-6)}`;
}

function clampText(raw: string | undefined | null, maxLen: number): string {
  return String(raw ?? '').trim().slice(0, maxLen);
}

function clampNumber(raw: number | undefined | null, maxVal: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n * 100) / 100, maxVal);
}

function validEmail(raw: string | undefined | null, fallback = 'user@eieicomputer.local'): string {
  const cleaned = clampText(raw, 160);
  if (cleaned.length >= 3 && EMAIL_PATTERN.test(cleaned)) return cleaned;
  return fallback;
}

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value && typeof value === 'object' && 'seconds' in value && typeof (value as {seconds: number}).seconds === 'number') {
    return new Date((value as {seconds: number}).seconds * 1000).toISOString();
  }
  if (typeof value === 'string' && value.trim()) return value;
  return new Date().toISOString();
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  databaseName: FIREBASE_DATABASE_ID,
  siteName: 'eiei computer',
  contactPhone: '02-115-8890',
  contactEmail: 'support@eieicomputer.th',
  shopAddress: '128 อาคารไอทีเซ็นเตอร์ ชั้น 2 ถนนรัชดาภิเษก เขตดินแดง กรุงเทพมหานคร 10400',
  openingHours: 'เปิดบริการทุกวัน 09:30 – 20:00 น.',
  bankAccount: {
    bankName: 'ธนาคารกสิกรไทย (KBank)',
    accountName: 'ร้าน eiei computer',
    accountNumber: '142-8-90531-7',
    promptPayId: '0105568091234',
    branch: 'สาขารัชดาภิเษก',
  },
  registrationOpen: true,
  maintenanceMode: false,
  rateLimitEnabled: true,
  maxLoginAttempts: 5,
  lockoutSeconds: 60,
  blockedIps: [],
  githubRepoUrl: '',
  githubPagesUrl: '',
};

export function settingsToPublicConfig(s: SystemSettings): PublicConfig {
  return {
    siteName: s.siteName,
    contactPhone: s.contactPhone,
    contactEmail: s.contactEmail,
    shopAddress: s.shopAddress,
    openingHours: s.openingHours,
    bankAccount: s.bankAccount,
    registrationOpen: s.registrationOpen,
    maintenanceMode: s.maintenanceMode,
  };
}

// ---------------- MAPPERS ----------------
function mapUserDoc(id: string, data: Record<string, unknown>): PublicUser {
  return {
    id,
    username: String(data.username ?? id),
    email: String(data.email ?? ''),
    fullName: String(data.fullName ?? ''),
    phone: String(data.phone ?? ''),
    address: String(data.address ?? ''),
    role: (['member', 'technician', 'admin'].includes(String(data.role)) ? data.role : 'member') as UserRole,
    active: data.active !== false,
    specialty: typeof data.specialty === 'string' ? data.specialty : undefined,
    availability:
      data.availability === 'available' || data.availability === 'busy' || data.availability === 'offline'
        ? data.availability
        : undefined,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapRepairDoc(id: string, data: Record<string, unknown>): RepairTicket {
  return {
    id,
    ticketCode: String(data.ticketCode ?? id),
    memberId: String(data.memberId ?? ''),
    memberName: String(data.memberName ?? ''),
    memberEmail: String(data.memberEmail ?? ''),
    memberPhone: String(data.memberPhone ?? ''),
    address: String(data.address ?? ''),
    deliveryMode: data.deliveryMode === 'pickup' ? 'pickup' : 'dropoff',
    deviceType: String(data.deviceType ?? 'โน้ตบุ๊ก'),
    deviceBrandModel: String(data.deviceBrandModel ?? ''),
    selectedServices: Array.isArray(data.selectedServices)
      ? (data.selectedServices as RepairServiceSelection[])
      : [],
    issueDescription: String(data.issueDescription ?? ''),
    status: (['pending', 'diagnosing', 'repairing', 'completed', 'delivered', 'cancelled'].includes(String(data.status))
      ? data.status
      : 'pending') as RepairStatus,
    statusNote: String(data.statusNote ?? ''),
    technicianId: typeof data.technicianId === 'string' && data.technicianId ? data.technicianId : null,
    technicianName: typeof data.technicianName === 'string' && data.technicianName ? data.technicianName : null,
    extraCharges: Array.isArray(data.extraCharges) ? (data.extraCharges as ExtraCharge[]) : [],
    baseTotal: Number(data.baseTotal ?? 0),
    totalAmount: Number(data.totalAmount ?? 0),
    paymentStatus: (['unpaid', 'cod_pending', 'verifying', 'paid', 'rejected'].includes(String(data.paymentStatus))
      ? data.paymentStatus
      : 'unpaid') as PaymentStatus,
    paymentMethod:
      data.paymentMethod === 'cod' || data.paymentMethod === 'bank_transfer' ? data.paymentMethod : null,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapPaymentDoc(id: string, data: Record<string, unknown>): PaymentRecord {
  return {
    id,
    repairId: String(data.repairId ?? ''),
    ticketCode: String(data.ticketCode ?? ''),
    memberId: String(data.memberId ?? ''),
    memberName: String(data.memberName ?? ''),
    method: data.method === 'cod' ? 'cod' : 'bank_transfer',
    amount: Number(data.amount ?? 0),
    status: (['unpaid', 'cod_pending', 'verifying', 'paid', 'rejected'].includes(String(data.status))
      ? data.status
      : 'verifying') as PaymentStatus,
    transferDate: typeof data.transferDate === 'string' ? data.transferDate : undefined,
    transferRef: typeof data.transferRef === 'string' ? data.transferRef : undefined,
    codAddress: typeof data.codAddress === 'string' ? data.codAddress : undefined,
    codPhone: typeof data.codPhone === 'string' ? data.codPhone : undefined,
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
    reviewNote: typeof data.reviewNote === 'string' ? data.reviewNote : undefined,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapServiceDoc(id: string, data: Record<string, unknown>): ServiceItem {
  return {
    id,
    name: String(data.name ?? ''),
    category: (['software', 'hardware', 'laptop', 'maintenance'].includes(String(data.category))
      ? data.category
      : 'software') as ServiceCategory,
    description: String(data.description ?? ''),
    price: Number(data.price ?? 0),
    estimatedTime: String(data.estimatedTime ?? ''),
    active: data.active !== false,
  };
}

function mapSettingsDoc(data: Record<string, unknown>): SystemSettings {
  return {
    databaseName: String(data.databaseName ?? FIREBASE_DATABASE_ID),
    siteName: String(data.siteName ?? DEFAULT_SYSTEM_SETTINGS.siteName),
    contactPhone: String(data.contactPhone ?? DEFAULT_SYSTEM_SETTINGS.contactPhone),
    contactEmail: String(data.contactEmail ?? DEFAULT_SYSTEM_SETTINGS.contactEmail),
    shopAddress: String(data.shopAddress ?? DEFAULT_SYSTEM_SETTINGS.shopAddress),
    openingHours: String(data.openingHours ?? DEFAULT_SYSTEM_SETTINGS.openingHours),
    bankAccount: {
      bankName: String(data.bankName ?? DEFAULT_SYSTEM_SETTINGS.bankAccount.bankName),
      accountName: String(data.accountName ?? DEFAULT_SYSTEM_SETTINGS.bankAccount.accountName),
      accountNumber: String(data.accountNumber ?? DEFAULT_SYSTEM_SETTINGS.bankAccount.accountNumber),
      promptPayId: String(data.promptPayId ?? DEFAULT_SYSTEM_SETTINGS.bankAccount.promptPayId),
      branch: String(data.branch ?? DEFAULT_SYSTEM_SETTINGS.bankAccount.branch),
    },
    registrationOpen: data.registrationOpen !== false,
    maintenanceMode: Boolean(data.maintenanceMode),
    rateLimitEnabled: true,
    maxLoginAttempts: 5,
    lockoutSeconds: 60,
    blockedIps: [],
    githubRepoUrl: String(data.githubRepoUrl ?? ''),
    githubPagesUrl: String(data.githubPagesUrl ?? ''),
  };
}

function mapAuditDoc(id: string, data: Record<string, unknown>): AuditLog {
  return {
    id,
    timestamp: tsToIso(data.createdAt),
    severity: (['info', 'warning', 'critical'].includes(String(data.severity))
      ? data.severity
      : 'info') as AuditSeverity,
    actor: String(data.actor ?? 'system'),
    role: (['member', 'technician', 'admin', 'system', 'anonymous'].includes(String(data.role))
      ? data.role
      : 'system') as AuditLog['role'],
    action: String(data.action ?? ''),
    detail: String(data.detail ?? ''),
    ip: 'firebase',
  };
}

// ---------------- AUTH / PROFILE HELPERS ----------------
export async function ensureUserProfile(fbUser: User): Promise<PublicUser> {
  const uid = sanitizeId(fbUser.uid, 'usr');
  const email = validEmail(fbUser.email);
  const path = `users/${uid}`;
  const isBootstrappedAdmin = Boolean(fbUser.emailVerified && fbUser.email === BOOTSTRAPPED_ADMIN_EMAIL);

  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const username = clampText(email.split('@')[0], 80) || uid;
      const fullName = clampText(fbUser.displayName || username, 120) || 'Member';
      await setDoc(ref, {
        uid,
        username,
        email,
        fullName,
        phone: '',
        address: '',
        role: isBootstrappedAdmin ? 'admin' : 'member',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const createdSnap = await getDoc(ref);
      return mapUserDoc(uid, (createdSnap.data() ?? {}) as Record<string, unknown>);
    }
    return mapUserDoc(uid, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateOwnUserProfile(
  uid: string,
  patch: {
    fullName?: string;
    phone?: string;
    address?: string;
    specialty?: string;
    availability?: 'available' | 'busy' | 'offline';
  },
): Promise<PublicUser> {
  const safeId = sanitizeId(uid, 'usr');
  const path = `users/${safeId}`;
  try {
    const ref = doc(db, 'users', safeId);
    const updateData: Record<string, unknown> = {updatedAt: serverTimestamp()};
    if (patch.fullName !== undefined) updateData.fullName = clampText(patch.fullName, 120) || 'Member';
    if (patch.phone !== undefined) updateData.phone = clampText(patch.phone, 32);
    if (patch.address !== undefined) updateData.address = clampText(patch.address, 500);
    if (patch.specialty !== undefined) updateData.specialty = clampText(patch.specialty, 200);
    if (patch.availability !== undefined) updateData.availability = patch.availability;
    await updateDoc(ref, updateData);
    const snap = await getDoc(ref);
    return mapUserDoc(safeId, (snap.data() ?? {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function checkIsApprovedTechnician(uid: string): Promise<boolean> {
  const safeId = sanitizeId(uid, 'tech');
  try {
    const snap = await getDoc(doc(db, 'technicians', safeId));
    return snap.exists() && snap.data()?.active !== false;
  } catch {
    return false;
  }
}

// ---------------- PUBLIC CATALOG & SETTINGS ----------------
export async function fetchPublicSettings(): Promise<SystemSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'main'));
    if (!snap.exists()) return DEFAULT_SYSTEM_SETTINGS;
    return mapSettingsDoc(snap.data() as Record<string, unknown>);
  } catch {
    return DEFAULT_SYSTEM_SETTINGS;
  }
}

export function subscribePublicServices(
  onData: (items: ServiceItem[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const path = 'services';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapServiceDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeSettings(
  onData: (settings: SystemSettings) => void,
): () => void {
  const ref = doc(db, 'settings', 'main');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData(mapSettingsDoc(snap.data() as Record<string, unknown>));
      } else {
        onData(DEFAULT_SYSTEM_SETTINGS);
      }
    },
    () => {
      onData(DEFAULT_SYSTEM_SETTINGS);
    },
  );
}

// ---------------- MEMBER REPAIRS & PAYMENTS ----------------
export function subscribeMemberRepairs(
  uid: string,
  onData: (tickets: RepairTicket[]) => void,
): () => void {
  const safeId = sanitizeId(uid, 'usr');
  const path = 'repairs';
  const q = query(collection(db, path), where('memberId', '==', safeId), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapRepairDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function createRepairTicket(input: {
  member: PublicUser;
  deviceType: string;
  deviceBrandModel: string;
  selectedServices: RepairServiceSelection[];
  issueDescription: string;
  deliveryMode: DeliveryMode;
  address: string;
  phone: string;
}): Promise<RepairTicket> {
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const code = `EE-${new Date().getFullYear().toString().slice(-2)}${String(Date.now()).slice(-5)}`;
  const safeMemberId = sanitizeId(input.member.id, 'usr');
  const safeServices = input.selectedServices.slice(0, 20).map((s) => ({
    serviceId: sanitizeId(s.serviceId, 'svc'),
    name: clampText(s.name, 160),
    price: clampNumber(s.price, 500000),
  }));
  const baseTotal = safeServices.reduce((sum, s) => sum + s.price, 0);
  const path = `repairs/${id}`;

  try {
    await setDoc(doc(db, 'repairs', id), {
      ticketCode: sanitizeCode(code),
      memberId: safeMemberId,
      memberName: clampText(input.member.fullName, 120) || 'Member',
      memberEmail: validEmail(input.member.email),
      memberPhone: clampText(input.phone, 32),
      address: clampText(input.address, 500),
      deliveryMode: input.deliveryMode === 'pickup' ? 'pickup' : 'dropoff',
      deviceType: clampText(input.deviceType, 80) || 'โน้ตบุ๊ก',
      deviceBrandModel: clampText(input.deviceBrandModel, 160) || 'อุปกรณ์คอมพิวเตอร์',
      selectedServices: safeServices,
      issueDescription: clampText(input.issueDescription, 1500) || '-',
      status: 'pending',
      statusNote: 'ได้รับคำขอเรียบร้อยแล้ว อยู่ระหว่างตรวจสอบคิว',
      technicianId: null,
      technicianName: null,
      extraCharges: [],
      baseTotal: clampNumber(baseTotal, 1000000),
      totalAmount: clampNumber(baseTotal, 1000000),
      paymentStatus: 'unpaid',
      paymentMethod: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'repairs', id));
    return mapRepairDoc(id, (snap.data() ?? {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemberRepairContact(
  repairId: string,
  patch: {memberPhone: string; address: string; deliveryMode: DeliveryMode},
): Promise<void> {
  const safeId = sanitizeId(repairId, 'rep');
  const path = `repairs/${safeId}`;
  try {
    await updateDoc(doc(db, 'repairs', safeId), {
      memberPhone: clampText(patch.memberPhone, 32),
      address: clampText(patch.address, 500),
      deliveryMode: patch.deliveryMode === 'pickup' ? 'pickup' : 'dropoff',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitMemberPayment(input: {
  ticket: RepairTicket;
  memberId: string;
  memberName: string;
  method: PaymentMethod;
  transferDate?: string;
  transferRef?: string;
  hasSlip: boolean;
  codAddress?: string;
  codPhone?: string;
}): Promise<{payment: PaymentRecord; ticket: RepairTicket}> {
  const repairId = sanitizeId(input.ticket.id, 'rep');
  const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const nextStatus: PaymentStatus = input.method === 'cod' ? 'cod_pending' : 'verifying';
  const batch = writeBatch(db);

  try {
    batch.set(doc(db, 'payments', paymentId), {
      repairId,
      ticketCode: sanitizeCode(input.ticket.ticketCode),
      memberId: sanitizeId(input.memberId, 'usr'),
      memberName: clampText(input.memberName, 120) || 'Member',
      method: input.method,
      amount: clampNumber(input.ticket.totalAmount, 1000000),
      status: nextStatus,
      ...(input.method === 'bank_transfer'
        ? {
            transferDate: clampText(input.transferDate, 64),
            transferRef: clampText(input.transferRef, 120),
          }
        : {
            codAddress: clampText(input.codAddress, 500),
            codPhone: clampText(input.codPhone, 32),
          }),
      hasSlip: input.hasSlip,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'repairs', repairId), {
      paymentStatus: nextStatus,
      paymentMethod: input.method,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    const [pSnap, rSnap] = await Promise.all([
      getDoc(doc(db, 'payments', paymentId)),
      getDoc(doc(db, 'repairs', repairId)),
    ]);
    return {
      payment: mapPaymentDoc(paymentId, (pSnap.data() ?? {}) as Record<string, unknown>),
      ticket: mapRepairDoc(repairId, (rSnap.data() ?? {}) as Record<string, unknown>),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${paymentId}`);
  }
}

// ---------------- TECHNICIAN & ADMIN LIVE SUBSCRIPTIONS ----------------
export function subscribeAllRepairs(onData: (tickets: RepairTicket[]) => void): () => void {
  const path = 'repairs';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapRepairDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeAllPayments(onData: (payments: PaymentRecord[]) => void): () => void {
  const path = 'payments';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeAllUsers(onData: (users: PublicUser[]) => void): () => void {
  const path = 'users';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export function subscribeAuditLogs(onData: (logs: AuditLog[]) => void): () => void {
  const path = 'auditLogs';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAuditDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

// ---------------- TECHNICIAN ACTIONS ----------------
export async function claimRepairAsTechnician(
  repairId: string,
  techUid: string,
  techName: string,
): Promise<void> {
  const safeId = sanitizeId(repairId, 'rep');
  try {
    await updateDoc(doc(db, 'repairs', safeId), {
      technicianId: sanitizeId(techUid, 'tech'),
      technicianName: clampText(techName, 120) || 'Technician',
      status: 'diagnosing',
      statusNote: 'ช่างรับงานเรียบร้อยแล้ว กำลังตรวจเช็กอาการเครื่อง',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `repairs/${safeId}`);
  }
}

export async function updateRepairAsTechnician(
  repair: RepairTicket,
  patch: {status: RepairStatus; statusNote: string; extraCharges: ExtraCharge[]},
): Promise<void> {
  const safeId = sanitizeId(repair.id, 'rep');
  const safeCharges = patch.extraCharges.slice(0, 20).map((c) => ({
    description: clampText(c.description, 200),
    amount: clampNumber(c.amount, 500000),
  }));
  const totalAmount = clampNumber(
    repair.baseTotal + safeCharges.reduce((sum, c) => sum + c.amount, 0),
    1000000,
  );
  try {
    await updateDoc(doc(db, 'repairs', safeId), {
      status: patch.status,
      statusNote: clampText(patch.statusNote, 1000),
      extraCharges: safeCharges,
      totalAmount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `repairs/${safeId}`);
  }
}

export async function confirmCodPaymentAsTechnician(
  repairId: string,
  paymentId: string | undefined,
  techName: string,
): Promise<void> {
  const safeRepairId = sanitizeId(repairId, 'rep');
  const batch = writeBatch(db);
  try {
    batch.update(doc(db, 'repairs', safeRepairId), {
      paymentStatus: 'paid',
      updatedAt: serverTimestamp(),
    });
    if (paymentId) {
      batch.update(doc(db, 'payments', sanitizeId(paymentId, 'pay')), {
        status: 'paid',
        reviewedBy: clampText(techName, 120),
        reviewNote: 'ยืนยันรับเงินสดปลายทางเรียบร้อย',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `repairs/${safeRepairId}`);
  }
}

// ---------------- ADMIN ACTIONS ----------------
export async function logAdminAudit(
  actor: string,
  action: string,
  detail: string,
  severity: AuditSeverity = 'info',
): Promise<void> {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      severity,
      actor: clampText(actor, 120) || 'admin',
      role: 'admin',
      action: clampText(action, 80),
      detail: clampText(detail, 600),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${logId}`);
  }
}

export async function updateRepairAsAdmin(
  ticket: RepairTicket,
  patch: {
    memberPhone: string;
    address: string;
    deliveryMode: DeliveryMode;
    deviceType: string;
    deviceBrandModel: string;
    issueDescription: string;
    status: RepairStatus;
    statusNote: string;
    technicianId: string | null;
    technicianName: string | null;
    paymentStatus: PaymentStatus;
    extraCharges: ExtraCharge[];
  },
  adminEmail: string,
): Promise<RepairTicket> {
  const safeId = sanitizeId(ticket.id, 'rep');
  const safeCharges = patch.extraCharges.slice(0, 20).map((c) => ({
    description: clampText(c.description, 200),
    amount: clampNumber(c.amount, 500000),
  }));
  const totalAmount = clampNumber(
    ticket.baseTotal + safeCharges.reduce((sum, c) => sum + c.amount, 0),
    1000000,
  );
  try {
    await updateDoc(doc(db, 'repairs', safeId), {
      memberPhone: clampText(patch.memberPhone, 32),
      address: clampText(patch.address, 500),
      deliveryMode: patch.deliveryMode === 'pickup' ? 'pickup' : 'dropoff',
      deviceType: clampText(patch.deviceType, 80) || 'โน้ตบุ๊ก',
      deviceBrandModel: clampText(patch.deviceBrandModel, 160) || '-',
      issueDescription: clampText(patch.issueDescription, 1500) || '-',
      status: patch.status,
      statusNote: clampText(patch.statusNote, 1000),
      technicianId: patch.technicianId ? sanitizeId(patch.technicianId, 'tech') : null,
      technicianName: patch.technicianName ? clampText(patch.technicianName, 120) : null,
      paymentStatus: patch.paymentStatus,
      extraCharges: safeCharges,
      totalAmount,
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(adminEmail, 'ADMIN_REPAIR_UPDATED', `แก้ไขรายการซ่อม ${ticket.ticketCode}`);
    const snap = await getDoc(doc(db, 'repairs', safeId));
    return mapRepairDoc(safeId, (snap.data() ?? {}) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `repairs/${safeId}`);
  }
}

export async function deleteRepairAsAdmin(ticket: RepairTicket, adminEmail: string): Promise<void> {
  const safeId = sanitizeId(ticket.id, 'rep');
  try {
    await deleteDoc(doc(db, 'repairs', safeId));
    await logAdminAudit(adminEmail, 'ADMIN_REPAIR_DELETED', `ลบรายการซ่อม ${ticket.ticketCode}`, 'warning');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `repairs/${safeId}`);
  }
}

export async function reviewPaymentAsAdmin(
  payment: PaymentRecord,
  nextStatus: 'paid' | 'rejected',
  reviewNote: string,
  adminEmail: string,
): Promise<void> {
  const payId = sanitizeId(payment.id, 'pay');
  const repairId = sanitizeId(payment.repairId, 'rep');
  const batch = writeBatch(db);
  try {
    batch.update(doc(db, 'payments', payId), {
      status: nextStatus,
      reviewedBy: clampText(adminEmail, 120),
      reviewNote: clampText(reviewNote, 500),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'repairs', repairId), {
      paymentStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await logAdminAudit(
      adminEmail,
      nextStatus === 'paid' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
      `${nextStatus === 'paid' ? 'อนุมัติ' : 'ปฏิเสธ'}การชำระเงิน ${payment.ticketCode}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${payId}`);
  }
}

export async function setUserRoleAndStatusAsAdmin(
  targetUser: PublicUser,
  nextRole: UserRole,
  active: boolean,
  adminEmail: string,
): Promise<void> {
  const uid = sanitizeId(targetUser.id, 'usr');
  const batch = writeBatch(db);
  try {
    batch.update(doc(db, 'users', uid), {
      role: nextRole,
      active,
      updatedAt: serverTimestamp(),
    });
    if (nextRole === 'technician') {
      batch.set(doc(db, 'technicians', uid), {
        uid,
        email: validEmail(targetUser.email),
        fullName: clampText(targetUser.fullName, 120) || 'Technician',
        specialty: clampText(targetUser.specialty, 200),
        availability: targetUser.availability ?? 'available',
        active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.delete(doc(db, 'technicians', uid));
    }
    await batch.commit();
    await logAdminAudit(
      adminEmail,
      'USER_ROLE_UPDATED',
      `อัปเดตสิทธิ์ ${targetUser.email} เป็น ${nextRole} (${active ? 'เปิดใช้งาน' : 'ระงับ'})`,
      'warning',
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function saveServiceAsAdmin(
  service: Omit<ServiceItem, 'id'> & {id?: string},
  adminEmail: string,
): Promise<void> {
  const id = service.id
    ? sanitizeId(service.id, 'svc')
    : `svc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
  try {
    await setDoc(doc(db, 'services', id), {
      name: clampText(service.name, 160) || 'Service',
      category: service.category,
      description: clampText(service.description, 800),
      price: clampNumber(service.price, 500000),
      estimatedTime: clampText(service.estimatedTime, 100),
      active: service.active,
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(adminEmail, service.id ? 'SERVICE_UPDATED' : 'SERVICE_CREATED', `บันทึกบริการ ${service.name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `services/${id}`);
  }
}

export async function deleteServiceAsAdmin(service: ServiceItem, adminEmail: string): Promise<void> {
  const id = sanitizeId(service.id, 'svc');
  try {
    await deleteDoc(doc(db, 'services', id));
    await logAdminAudit(adminEmail, 'SERVICE_DELETED', `ลบบริการ ${service.name}`, 'warning');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `services/${id}`);
  }
}

export async function saveSettingsAsAdmin(settings: SystemSettings, adminEmail: string): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'main'), {
      databaseName: FIREBASE_DATABASE_ID,
      siteName: clampText(settings.siteName, 120) || 'eiei computer',
      contactPhone: clampText(settings.contactPhone, 40),
      contactEmail: clampText(settings.contactEmail, 160),
      shopAddress: clampText(settings.shopAddress, 500),
      openingHours: clampText(settings.openingHours, 160),
      bankName: clampText(settings.bankAccount.bankName, 120),
      accountName: clampText(settings.bankAccount.accountName, 160),
      accountNumber: clampText(settings.bankAccount.accountNumber, 64),
      promptPayId: clampText(settings.bankAccount.promptPayId, 64),
      branch: clampText(settings.bankAccount.branch, 160),
      registrationOpen: Boolean(settings.registrationOpen),
      maintenanceMode: Boolean(settings.maintenanceMode),
      githubRepoUrl: clampText(settings.githubRepoUrl, 300),
      githubPagesUrl: clampText(settings.githubPagesUrl, 300),
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(adminEmail, 'SETTINGS_UPDATED', 'อัปเดตการตั้งค่าร้าน บัญชีธนาคาร และนโยบายระบบ');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/main');
  }
}

// ---------------- ONE-CLICK INITIAL DATABASE SEED (<= 10 DOCS) ----------------
export interface SeedResult {
  created: number;
  collections: string[];
}

/**
 * Seeds all 6 core collections (users, repairs, payments, services, settings, auditLogs)
 * with clean initial data upon explicit Admin action (10 documents total, idempotent).
 */
export async function seedInitialFirestoreData(adminUser: User): Promise<SeedResult> {
  const adminUid = sanitizeId(adminUser.uid, 'usr');
  const adminEmail = validEmail(adminUser.email, BOOTSTRAPPED_ADMIN_EMAIL);
  const adminName = clampText(adminUser.displayName || 'ผู้ดูแลระบบ eiei computer', 120);

  const starterServices: Array<{id: string; name: string; category: ServiceCategory; description: string; price: number; estimatedTime: string}> = [
    {
      id: 'svc_windows',
      name: 'ลง Windows / macOS พร้อมโปรแกรมพื้นฐาน',
      category: 'software',
      description: 'ติดตั้งระบบปฏิบัติการแท้ อัปเดตไดรเวอร์ครบถ้วน และลงโปรแกรมใช้งานทั่วไป',
      price: 500,
      estimatedTime: '2–3 ชั่วโมง',
    },
    {
      id: 'svc_cleaning',
      name: 'ล้างเครื่อง เปลี่ยนซิลิโคน ระบายความร้อน',
      category: 'maintenance',
      description: 'เป่าฝุ่นพัดลม ทำความสะอาดชุดระบายความร้อน และทาซิลิโคนคุณภาพสูง',
      price: 450,
      estimatedTime: '1–2 ชั่วโมง',
    },
    {
      id: 'svc_ssd_ram',
      name: 'อัปเกรด SSD / RAM พร้อมย้ายข้อมูล',
      category: 'hardware',
      description: 'ติดตั้งฮาร์ดแวร์เพิ่มความเร็ว พร้อมโคลนนิ่งระบบและข้อมูลเดิมครบถ้วน',
      price: 600,
      estimatedTime: '1–3 ชั่วโมง',
    },
    {
      id: 'svc_screen',
      name: 'เปลี่ยนจอโน้ตบุ๊ก / แบตเตอรี่ / คีย์บอร์ด',
      category: 'laptop',
      description: 'ตรวจเช็กและเปลี่ยนอะไหล่ตรงรุ่น พร้อมรับประกันงานซ่อม 90 วัน',
      price: 1200,
      estimatedTime: '1–2 วันทำการ',
    },
    {
      id: 'svc_board',
      name: 'ตรวจเช็กและซ่อมเมนบอร์ดระดับวงจร',
      category: 'hardware',
      description: 'วิเคราะห์อาการเปิดไม่ติด ไฟไม่เข้า จอฟ้า หรือช็อตบนเมนบอร์ดโดยละเอียด',
      price: 1500,
      estimatedTime: '2–5 วันทำการ',
    },
  ];

  let created = 0;

  // Batch 1: users (1) + settings (1) + services (5) + repairs (1) = 8 docs
  const batch1 = writeBatch(db);
  try {
    const userSnap = await getDoc(doc(db, 'users', adminUid));
    if (!userSnap.exists()) {
      batch1.set(doc(db, 'users', adminUid), {
        uid: adminUid,
        username: clampText(adminEmail.split('@')[0], 80) || 'admin',
        email: adminEmail,
        fullName: adminName,
        phone: DEFAULT_SYSTEM_SETTINGS.contactPhone,
        address: DEFAULT_SYSTEM_SETTINGS.shopAddress,
        role: 'admin',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created += 1;
    }

    const settingsSnap = await getDoc(doc(db, 'settings', 'main'));
    if (!settingsSnap.exists()) {
      batch1.set(doc(db, 'settings', 'main'), {
        databaseName: FIREBASE_DATABASE_ID,
        siteName: DEFAULT_SYSTEM_SETTINGS.siteName,
        contactPhone: DEFAULT_SYSTEM_SETTINGS.contactPhone,
        contactEmail: DEFAULT_SYSTEM_SETTINGS.contactEmail,
        shopAddress: DEFAULT_SYSTEM_SETTINGS.shopAddress,
        openingHours: DEFAULT_SYSTEM_SETTINGS.openingHours,
        bankName: DEFAULT_SYSTEM_SETTINGS.bankAccount.bankName,
        accountName: DEFAULT_SYSTEM_SETTINGS.bankAccount.accountName,
        accountNumber: DEFAULT_SYSTEM_SETTINGS.bankAccount.accountNumber,
        promptPayId: DEFAULT_SYSTEM_SETTINGS.bankAccount.promptPayId,
        branch: DEFAULT_SYSTEM_SETTINGS.bankAccount.branch,
        registrationOpen: true,
        maintenanceMode: false,
        githubRepoUrl: '',
        githubPagesUrl: '',
        updatedAt: serverTimestamp(),
      });
      created += 1;
    }

    for (const svc of starterServices) {
      const snap = await getDoc(doc(db, 'services', svc.id));
      if (!snap.exists()) {
        batch1.set(doc(db, 'services', svc.id), {
          name: svc.name,
          category: svc.category,
          description: svc.description,
          price: svc.price,
          estimatedTime: svc.estimatedTime,
          active: true,
          updatedAt: serverTimestamp(),
        });
        created += 1;
      }
    }

    const seedRepairId = 'rep_initial_001';
    const repSnap = await getDoc(doc(db, 'repairs', seedRepairId));
    if (!repSnap.exists()) {
      batch1.set(doc(db, 'repairs', seedRepairId), {
        ticketCode: 'EE-INIT-001',
        memberId: adminUid,
        memberName: adminName,
        memberEmail: adminEmail,
        memberPhone: DEFAULT_SYSTEM_SETTINGS.contactPhone,
        address: DEFAULT_SYSTEM_SETTINGS.shopAddress,
        deliveryMode: 'dropoff',
        deviceType: 'โน้ตบุ๊ก',
        deviceBrandModel: 'ตัวอย่างรายการเริ่มต้น (ลบหรือแก้ไขได้)',
        selectedServices: [{serviceId: 'svc_cleaning', name: 'ล้างเครื่อง เปลี่ยนซิลิโคน ระบายความร้อน', price: 450}],
        issueDescription: 'รายการตัวอย่างสำหรับเริ่มต้นใช้งานฐานข้อมูล eieil สามารถแก้ไขหรือลบออกได้ตลอดเวลา',
        status: 'pending',
        statusNote: 'สร้างข้อมูลเริ่มต้นใน Firebase Firestore เรียบร้อยแล้ว',
        technicianId: null,
        technicianName: null,
        extraCharges: [],
        baseTotal: 450,
        totalAmount: 450,
        paymentStatus: 'unpaid',
        paymentMethod: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created += 1;
    }

    await batch1.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_batch_1');
  }

  // Batch 2: payments (1) + auditLogs (1) = 2 docs (after repair exists!)
  const batch2 = writeBatch(db);
  try {
    const seedPaymentId = 'pay_initial_001';
    const paySnap = await getDoc(doc(db, 'payments', seedPaymentId));
    if (!paySnap.exists()) {
      batch2.set(doc(db, 'payments', seedPaymentId), {
        repairId: 'rep_initial_001',
        ticketCode: 'EE-INIT-001',
        memberId: adminUid,
        memberName: adminName,
        method: 'bank_transfer',
        amount: 450,
        status: 'unpaid',
        transferDate: '',
        transferRef: 'INITIAL-SAMPLE',
        hasSlip: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created += 1;
    }

    const seedLogId = 'log_initial_001';
    const logSnap = await getDoc(doc(db, 'auditLogs', seedLogId));
    if (!logSnap.exists()) {
      batch2.set(doc(db, 'auditLogs', seedLogId), {
        severity: 'info',
        actor: adminEmail,
        role: 'admin',
        action: 'FIRESTORE_SEEDED',
        detail: `สร้างข้อมูลเริ่มต้นครบทั้ง 6 collections ในฐานข้อมูล ${FIREBASE_DATABASE_ID} เรียบร้อย`,
        createdAt: serverTimestamp(),
      });
      created += 1;
    }

    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_batch_2');
  }

  return {
    created,
    collections: ['users', 'repairs', 'payments', 'services', 'settings', 'auditLogs'],
  };
}

export interface FirestoreCollectionSummary {
  name: string;
  count: number;
  records: Record<string, unknown>[];
}

export async function loadFirestoreCollectionsSnapshot(): Promise<FirestoreCollectionSummary[]> {
  const results: FirestoreCollectionSummary[] = [];
  const listCols = ['users', 'repairs', 'payments', 'services', 'auditLogs'] as const;

  for (const name of listCols) {
    try {
      const snap = await getDocs(query(collection(db, name), limit(50)));
      results.push({
        name,
        count: snap.docs.length,
        records: snap.docs.map((d) => ({id: d.id, ...d.data()})),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, name);
    }
  }

  // settings forbids list in security rules; fetch document settings/main directly
  try {
    const sSnap = await getDoc(doc(db, 'settings', 'main'));
    results.splice(4, 0, {
      name: 'settings',
      count: sSnap.exists() ? 1 : 0,
      records: sSnap.exists() ? [{id: 'main', ...sSnap.data()}] : [],
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/main');
  }

  return results;
}
