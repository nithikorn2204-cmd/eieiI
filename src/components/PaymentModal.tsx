import {Check, Copy, Upload, X} from 'lucide-react';
import {type ChangeEvent, type FormEvent, useState} from 'react';
import {ApiError, apiRequest, broadcastSync, formatThb} from '../lib/api.ts';
import type {BankAccountInfo, PaymentMethod, PaymentRecord, RepairTicket} from '../types.ts';

interface PaymentModalProps {
  ticket: RepairTicket;
  bankAccount: BankAccountInfo;
  onClose: () => void;
  onSuccess: (updatedTicket: RepairTicket, payment: PaymentRecord) => void;
}

export function PaymentModal({ticket, bankAccount, onClose, onSuccess}: PaymentModalProps) {
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [codAddress, setCodAddress] = useState(ticket.address);
  const [codPhone, setCodPhone] = useState(ticket.memberPhone);
  const [transferDate, setTransferDate] = useState(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  });
  const [transferRef, setTransferRef] = useState('');
  const [slipDataUrl, setSlipDataUrl] = useState('');
  const [slipFileName, setSlipFileName] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleCopy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failure in restricted context
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setError('');
    const file = e.target.files?.[0];
    if (!file) {
      setSlipDataUrl('');
      setSlipFileName('');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('กรุณาเลือกไฟล์รูปภาพ PNG, JPG หรือ WEBP เท่านั้น');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('ขนาดไฟล์สลิปต้องไม่เกิน 2 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSlipDataUrl(reader.result);
        setSlipFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload =
        method === 'cod'
          ? {repairId: ticket.id, method: 'cod', codAddress, codPhone}
          : {repairId: ticket.id, method: 'bank_transfer', transferDate, transferRef, slipDataUrl};

      const res = await apiRequest<{payment: PaymentRecord; ticket: RepairTicket}>('/api/member/payments', {
        method: 'POST',
        body: payload,
      });
      broadcastSync('payments');
      onSuccess(res.ticket, res.payment);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'ไม่สามารถบันทึกการชำระเงินได้');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 id="payment-modal-title" className="text-xl font-semibold tracking-tight text-white">
              ชำระค่าบริการ
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              รหัสงาน <span className="font-mono font-medium text-white">{ticket.ticketCode}</span> ·{' '}
              {ticket.deviceBrandModel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างชำระเงิน"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-2 border-b border-slate-800 pb-5 text-sm">
          {ticket.selectedServices.map((srv) => (
            <div key={srv.serviceId} className="flex items-baseline justify-between gap-4 text-slate-300">
              <span>{srv.name}</span>
              <span className="font-mono tabular-nums text-white">{formatThb(srv.price)} ฿</span>
            </div>
          ))}
          {ticket.extraCharges.map((chg, idx) => (
            <div key={`${chg.description}-${idx}`} className="flex items-baseline justify-between gap-4 text-slate-300">
              <span>{chg.description} (เพิ่มเติม)</span>
              <span className="font-mono tabular-nums text-white">{formatThb(chg.amount)} ฿</span>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 pt-3 text-base font-semibold text-white">
            <span>ยอดชำระสุทธิ</span>
            <span className="font-mono text-lg tabular-nums text-sky-400">{formatThb(ticket.totalAmount)} บาท</span>
          </div>
        </div>

        <div className="mt-5">
          <p className="text-sm font-medium text-slate-300">เลือกช่องทางการชำระเงิน</p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setError('');
                setMethod('bank_transfer');
              }}
              className={`rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                method === 'bank_transfer'
                  ? 'border-blue-500 bg-blue-950/60 font-semibold text-white'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              <div>โอนผ่านธนาคาร</div>
              <div className="mt-0.5 text-xs font-normal text-slate-400">โอนเข้าบัญชีและแนบหลักฐาน</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setMethod('cod');
              }}
              className={`rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                method === 'cod'
                  ? 'border-blue-500 bg-blue-950/60 font-semibold text-white'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              <div>เก็บเงินปลายทาง</div>
              <div className="mt-0.5 text-xs font-normal text-slate-400">ชำระเงินสดเมื่อรับเครื่องคืน</div>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {method === 'bank_transfer' ? (
            <>
              <div className="rounded-lg border border-slate-800 bg-slate-900 p-4 text-sm">
                <div className="font-semibold text-white">{bankAccount.bankName}</div>
                <div className="mt-2 space-y-1.5 text-slate-300">
                  <div className="flex items-center justify-between gap-2">
                    <span>ชื่อบัญชี: {bankAccount.accountName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      เลขที่บัญชี:{' '}
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {bankAccount.accountNumber}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('acc', bankAccount.accountNumber.replace(/\D/g, ''))}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-sky-400 hover:bg-slate-800 hover:text-sky-300"
                    >
                      {copiedField === 'acc' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedField === 'acc' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                    </button>
                  </div>
                  {bankAccount.promptPayId && (
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        พร้อมเพย์:{' '}
                        <span className="font-mono font-medium text-white tabular-nums">
                          {bankAccount.promptPayId}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('pp', bankAccount.promptPayId)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-sky-400 hover:bg-slate-800 hover:text-sky-300"
                      >
                        {copiedField === 'pp' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedField === 'pp' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                      </button>
                    </div>
                  )}
                  <div className="text-xs text-slate-400">{bankAccount.branch}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="pay-date" className="block text-sm font-medium text-slate-300">
                    วัน-เวลาที่โอนเงิน
                  </label>
                  <input
                    id="pay-date"
                    type="datetime-local"
                    required
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div>
                  <label htmlFor="pay-ref" className="block text-sm font-medium text-slate-300">
                    เลขอ้างอิง / เลขท้ายสลิป
                  </label>
                  <input
                    id="pay-ref"
                    type="text"
                    required
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="เช่น KBANK-4821"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300">
                  แนบภาพสลิปการโอนเงิน (PNG, JPG, WEBP สูงสุด 2 MB)
                </label>
                <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-slate-900 px-4 py-4 text-sm text-slate-300 transition-colors hover:border-blue-500 hover:bg-slate-900/70">
                  <Upload className="h-4 w-4 text-slate-400" />
                  <span>{slipFileName || 'เลือกไฟล์รูปภาพสลิป (ไม่บังคับ)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
                {slipDataUrl && (
                  <div className="mt-3 overflow-hidden rounded-lg border border-slate-800 bg-slate-900 p-2">
                    <img
                      src={slipDataUrl}
                      alt="ตัวอย่างสลิปการโอนเงิน"
                      className="mx-auto max-h-48 rounded object-contain"
                    />
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="cod-phone" className="block text-sm font-medium text-slate-300">
                  เบอร์โทรศัพท์ติดต่อวันรับเครื่อง
                </label>
                <input
                  id="cod-phone"
                  type="tel"
                  required
                  value={codPhone}
                  onChange={(e) => setCodPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <div>
                <label htmlFor="cod-address" className="block text-sm font-medium text-slate-300">
                  ที่อยู่สำหรับจัดส่งและเก็บเงินปลายทาง
                </label>
                <textarea
                  id="cod-address"
                  required
                  rows={3}
                  value={codAddress}
                  onChange={(e) => setCodAddress(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <p className="text-xs text-slate-400">
                กรุณาเตรียมเงินสดจำนวน {formatThb(ticket.totalAmount)} บาท เพื่อชำระเมื่อเจ้าหน้าที่นำเครื่องส่งคืน
              </p>
            </>
          )}

          {error && (
            <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60"
            >
              {submitting
                ? 'กำลังบันทึก...'
                : method === 'cod'
                  ? 'ยืนยันเก็บเงินปลายทาง'
                  : 'แจ้งการโอนเงิน'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
