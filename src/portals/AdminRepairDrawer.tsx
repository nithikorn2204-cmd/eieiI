import {Plus, Trash2, X} from 'lucide-react';
import {type FormEvent, useEffect, useState} from 'react';
import {ApiError, apiRequest, broadcastSync, formatDateTime, formatThb} from '../lib/api.ts';
import {
  DEVICE_TYPES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  STAFF_STATUS_LABELS,
} from '../lib/labels.ts';
import type {
  DeliveryMode,
  ExtraCharge,
  PaymentStatus,
  PublicUser,
  RepairStatus,
  RepairTicket,
} from '../types.ts';

interface AdminRepairDrawerProps {
  ticket: RepairTicket;
  technicians: PublicUser[];
  onClose: () => void;
  onUpdated: (ticket: RepairTicket) => void;
  onDeleted: (ticketId: string) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export function AdminRepairDrawer({
  ticket,
  technicians,
  onClose,
  onUpdated,
  onDeleted,
  onNotify,
}: AdminRepairDrawerProps) {
  const [memberPhone, setMemberPhone] = useState(ticket.memberPhone);
  const [address, setAddress] = useState(ticket.address);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>(ticket.deliveryMode);
  const [deviceType, setDeviceType] = useState(ticket.deviceType);
  const [deviceBrandModel, setDeviceBrandModel] = useState(ticket.deviceBrandModel);
  const [issueDescription, setIssueDescription] = useState(ticket.issueDescription);
  const [status, setStatus] = useState<RepairStatus>(ticket.status);
  const [statusNote, setStatusNote] = useState(ticket.statusNote);
  const [technicianId, setTechnicianId] = useState<string>(ticket.technicianId || '');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(ticket.paymentStatus);
  const [extraCharges, setExtraCharges] = useState<ExtraCharge[]>(
    ticket.extraCharges.map((c) => ({...c})),
  );
  const [newChargeDesc, setNewChargeDesc] = useState('');
  const [newChargeAmount, setNewChargeAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setMemberPhone(ticket.memberPhone);
    setAddress(ticket.address);
    setDeliveryMode(ticket.deliveryMode);
    setDeviceType(ticket.deviceType);
    setDeviceBrandModel(ticket.deviceBrandModel);
    setIssueDescription(ticket.issueDescription);
    setStatus(ticket.status);
    setStatusNote(ticket.statusNote);
    setTechnicianId(ticket.technicianId || '');
    setPaymentStatus(ticket.paymentStatus);
    setExtraCharges(ticket.extraCharges.map((c) => ({...c})));
    setConfirmDelete(false);
  }, [ticket]);

  const previewTotal = ticket.baseTotal + extraCharges.reduce((sum, c) => sum + c.amount, 0);

  function handleAddCharge() {
    const desc = newChargeDesc.trim();
    const amount = Number(newChargeAmount);
    if (!desc || !Number.isFinite(amount) || amount <= 0) return;
    setExtraCharges((prev) => [...prev, {description: desc, amount: Math.round(amount)}]);
    setNewChargeDesc('');
    setNewChargeAmount('');
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await apiRequest<RepairTicket>(`/api/admin/repairs/${ticket.id}`, {
        method: 'PATCH',
        body: {
          memberPhone,
          address,
          deliveryMode,
          deviceType,
          deviceBrandModel,
          issueDescription,
          status,
          statusNote,
          technicianId: technicianId || null,
          paymentStatus,
          extraCharges,
        },
      });
      broadcastSync('repairs');
      onUpdated(updated);
      onNotify('ok', `บันทึกรายการ ${updated.ticketCode} และซิงก์ไปทุกหน้าเว็บเรียบร้อย`);
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'ไม่สามารถบันทึกการแก้ไขได้');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await apiRequest(`/api/admin/repairs/${ticket.id}`, {method: 'DELETE'});
      broadcastSync('repairs');
      onDeleted(ticket.id);
      onNotify('ok', `ลบรายการ ${ticket.ticketCode} เรียบร้อย`);
      onClose();
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'ไม่สามารถลบรายการได้');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-end bg-black/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-repair-drawer-title"
    >
      <div className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-slate-800 bg-slate-950 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-5">
          <div>
            <h2 id="admin-repair-drawer-title" className="font-mono text-lg font-bold text-white">
              {ticket.ticketCode}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              แจ้งเมื่อ {formatDateTime(ticket.createdAt)} · อัปเดตล่าสุด {formatDateTime(ticket.updatedAt)} · แหล่งที่มา: เว็บสมาชิก
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างรายละเอียด"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 space-y-6 p-6 text-sm">
          {/* Customer Info */}
          <section className="space-y-3 border-b border-slate-800 pb-5">
            <h3 className="text-xs font-semibold text-slate-400">ข้อมูลผู้แจ้งซ่อม (สมาชิก)</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="text-xs text-slate-500">ชื่อสมาชิก</div>
                <div className="mt-0.5 font-medium text-white">{ticket.memberName}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">อีเมล</div>
                <div className="mt-0.5 text-slate-200">{ticket.memberEmail}</div>
              </div>
              <div>
                <label htmlFor="ar-phone" className="block text-xs text-slate-400">
                  เบอร์โทรศัพท์ติดต่อ
                </label>
                <input
                  id="ar-phone"
                  type="tel"
                  required
                  value={memberPhone}
                  onChange={(e) => setMemberPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ar-mode" className="block text-xs text-slate-400">
                  รูปแบบรับ-ส่งเครื่อง
                </label>
                <select
                  id="ar-mode"
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value as DeliveryMode)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="dropoff">ลูกค้านำส่งที่ศูนย์</option>
                  <option value="pickup">รับ-ส่งเครื่องตามที่อยู่</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="ar-addr" className="block text-xs text-slate-400">
                ที่อยู่ลูกค้า
              </label>
              <textarea
                id="ar-addr"
                rows={2}
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </section>

          {/* Device & Issue */}
          <section className="space-y-3 border-b border-slate-800 pb-5">
            <h3 className="text-xs font-semibold text-slate-400">ข้อมูลเครื่องและอาการเสีย</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ar-type" className="block text-xs text-slate-400">
                  ประเภทอุปกรณ์
                </label>
                <select
                  id="ar-type"
                  value={deviceType}
                  onChange={(e) => setDeviceType(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                >
                  {DEVICE_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                  {!(DEVICE_TYPES as readonly string[]).includes(deviceType) && (
                    <option value={deviceType}>{deviceType}</option>
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="ar-model" className="block text-xs text-slate-400">
                  ยี่ห้อ / รุ่นอุปกรณ์
                </label>
                <input
                  id="ar-model"
                  type="text"
                  required
                  value={deviceBrandModel}
                  onChange={(e) => setDeviceBrandModel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label htmlFor="ar-issue" className="block text-xs text-slate-400">
                รายละเอียดอาการเสียที่แจ้ง
              </label>
              <textarea
                id="ar-issue"
                rows={3}
                required
                value={issueDescription}
                onChange={(e) => setIssueDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </section>

          {/* Workflow & Payment */}
          <section className="space-y-3 border-b border-slate-800 pb-5">
            <h3 className="text-xs font-semibold text-slate-400">การดำเนินงาน มอบหมายช่าง และการชำระเงิน</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="ar-status" className="block text-xs text-slate-400">
                  สถานะงาน
                </label>
                <select
                  id="ar-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as RepairStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                >
                  {(Object.keys(STAFF_STATUS_LABELS) as RepairStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {STAFF_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ar-tech" className="block text-xs text-slate-400">
                  ช่างผู้รับผิดชอบ
                </label>
                <select
                  id="ar-tech"
                  value={technicianId}
                  onChange={(e) => setTechnicianId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="">ยังไม่ระบุ</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.username})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ar-pay" className="block text-xs text-slate-400">
                  สถานะการชำระเงิน
                </label>
                <select
                  id="ar-pay"
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                >
                  {(Object.keys(PAYMENT_STATUS_LABELS) as PaymentStatus[]).map((ps) => (
                    <option key={ps} value={ps}>
                      {PAYMENT_STATUS_LABELS[ps]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {ticket.paymentMethod && (
              <p className="text-xs text-slate-400">
                ช่องทางที่ลูกค้าเลือก: <span className="text-slate-200">{PAYMENT_METHOD_LABELS[ticket.paymentMethod]}</span>
              </p>
            )}
            <div>
              <label htmlFor="ar-note" className="block text-xs text-slate-400">
                หมายเหตุ / ข้อความอัปเดตสถานะ (แสดงที่หน้าสมาชิกและช่าง)
              </label>
              <textarea
                id="ar-note"
                rows={2}
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </section>

          {/* Services & Extra Charges */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-400">รายการค่าบริการและค่าอะไหล่เพิ่มเติม</h3>
            <ul className="space-y-1.5 text-xs text-slate-300">
              {ticket.selectedServices.map((s) => (
                <li key={s.serviceId} className="flex justify-between gap-4 border-b border-slate-800/70 py-1.5">
                  <span>{s.name}</span>
                  <span className="font-mono tabular-nums text-white">{formatThb(s.price)} ฿</span>
                </li>
              ))}
              {extraCharges.map((c, idx) => (
                <li
                  key={`${c.description}-${idx}`}
                  className="flex items-center justify-between gap-2 border-b border-slate-800/70 py-1.5"
                >
                  <span className="text-sky-300">{c.description} (เพิ่มเติม)</span>
                  <span className="flex items-center gap-3">
                    <span className="font-mono tabular-nums text-white">{formatThb(c.amount)} ฿</span>
                    <button
                      type="button"
                      onClick={() => setExtraCharges((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="ลบค่าใช้จ่ายเพิ่มเติม"
                      className="text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newChargeDesc}
                onChange={(e) => setNewChargeDesc(e.target.value)}
                placeholder="เพิ่มค่าอะไหล่ / ค่าบริการ"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <input
                type="number"
                min={1}
                value={newChargeAmount}
                onChange={(e) => setNewChargeAmount(e.target.value)}
                placeholder="ราคา (บาท)"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 sm:w-28 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCharge}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                เพิ่ม
              </button>
            </div>

            <div className="flex items-baseline justify-between pt-3">
              <span className="text-xs text-slate-400">ยอดรวมสุทธิ</span>
              <span className="font-mono text-xl font-bold text-emerald-400 tabular-nums">
                {formatThb(previewTotal)} บาท
              </span>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-5">
            {confirmDelete ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-rose-300">ยืนยันลบรายการนี้?</span>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="rounded-lg bg-rose-700 px-3 py-2 font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
                >
                  {deleting ? 'กำลังลบ...' : 'ลบถาวร'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-slate-300 hover:bg-slate-900"
                >
                  ยกเลิก
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-900/80 px-3.5 py-2 text-xs font-medium text-rose-400 hover:bg-rose-950/60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ลบรายการซ่อม
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-900"
              >
                ปิด
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกการแก้ไขทั้งหมด'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
