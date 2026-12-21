import type {PaymentMethod, PaymentStatus, RepairStatus, ServiceCategory} from '../types.ts';

export const CUSTOMER_STATUS_ORDER: RepairStatus[] = [
  'pending',
  'diagnosing',
  'repairing',
  'completed',
  'delivered',
];

// Neutral service-center wording for the customer-facing portal
export const CUSTOMER_STATUS_LABELS: Record<RepairStatus, string> = {
  pending: 'รับเรื่องแล้ว',
  diagnosing: 'กำลังตรวจเช็ก',
  repairing: 'กำลังดำเนินการซ่อม',
  completed: 'ซ่อมเสร็จพร้อมส่งมอบ',
  delivered: 'ส่งมอบเรียบร้อย',
  cancelled: 'ยกเลิกรายการ',
};

export const CUSTOMER_STATUS_TEXT_COLOR: Record<RepairStatus, string> = {
  pending: 'text-amber-400',
  diagnosing: 'text-sky-400',
  repairing: 'text-blue-400',
  completed: 'text-emerald-400',
  delivered: 'text-slate-300',
  cancelled: 'text-rose-400',
};

export const STAFF_STATUS_LABELS: Record<RepairStatus, string> = {
  pending: 'รอช่างรับงาน',
  diagnosing: 'กำลังตรวจเช็กอาการ',
  repairing: 'กำลังซ่อมแซม',
  completed: 'ซ่อมเสร็จพร้อมส่งมอบ',
  delivered: 'ส่งมอบแล้ว',
  cancelled: 'ยกเลิกแล้ว',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'ยังไม่ชำระเงิน',
  cod_pending: 'รอชำระปลายทาง',
  verifying: 'รอตรวจสอบยอดโอน',
  paid: 'ชำระเงินแล้ว',
  rejected: 'ยอดโอนไม่ผ่านการตรวจสอบ',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: 'เก็บเงินปลายทาง',
  bank_transfer: 'โอนผ่านธนาคาร',
};

export const SERVICE_CATEGORY_LABELS: Record<ServiceCategory | 'all', string> = {
  all: 'ทั้งหมด',
  software: 'ตรวจเช็กและซอฟต์แวร์',
  hardware: 'ฮาร์ดแวร์และอะไหล่',
  laptop: 'โน้ตบุ๊ก',
  maintenance: 'ทำความสะอาดและอัปเกรด',
};

export const DEVICE_TYPES = [
  'คอมพิวเตอร์ตั้งโต๊ะ (PC)',
  'โน้ตบุ๊ก (Laptop)',
  'All-in-One',
  'จอภาพ (Monitor)',
  'อุปกรณ์ต่อพ่วงและอื่น ๆ',
] as const;
