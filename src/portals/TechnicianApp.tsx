import {Bell, Check, Copy, LogIn, LogOut, Plus, Trash2, Wrench, X} from 'lucide-react';
import {type FormEvent, useEffect, useMemo, useRef, useState} from 'react';
import {useFirebase} from '../components/FirebaseProvider.tsx';
import {formatDateTime, formatThb} from '../lib/api.ts';
import {
  checkIsApprovedTechnician,
  claimRepairAsTechnician,
  confirmCodPaymentAsTechnician,
  ensureUserProfile,
  subscribeAllPayments,
  subscribeAllRepairs,
  updateOwnUserProfile,
  updateRepairAsTechnician,
} from '../lib/firestoreStore.ts';
import {PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, STAFF_STATUS_LABELS} from '../lib/labels.ts';
import type {ExtraCharge, PaymentRecord, PublicUser, RepairStatus, RepairTicket} from '../types.ts';

type TechTab = 'jobs' | 'mine' | 'profile';

export default function TechnicianApp() {
  const {user: fbUser, authReady, isVerifiedAdmin, signingIn, signInGoogle, signOutGoogle, firebaseDatabaseId} =
    useFirebase();

  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [approved, setApproved] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<TechTab>('jobs');
  const [repairs, setRepairs] = useState<RepairTicket[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [selectedRepair, setSelectedRepair] = useState<RepairTicket | null>(null);

  // Edit drawer state
  const [editStatus, setEditStatus] = useState<RepairStatus>('diagnosing');
  const [editNote, setEditNote] = useState('');
  const [extraCharges, setExtraCharges] = useState<ExtraCharge[]>([]);
  const [newChargeDesc, setNewChargeDesc] = useState('');
  const [newChargeAmount, setNewChargeAmount] = useState('');
  const [saving, setSaving] = useState(false);

  // Profile form state
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profSpecialty, setProfSpecialty] = useState('');
  const [profAvail, setProfAvail] = useState<'available' | 'busy' | 'offline'>('available');

  const [notice, setNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const [liveAlert, setLiveAlert] = useState<RepairTicket | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const knownRepairIds = useRef<Set<string> | null>(null);

  function showNotice(type: 'ok' | 'err', text: string) {
    setNotice({type, text});
    window.setTimeout(() => setNotice(null), 5000);
  }

  useEffect(() => {
    if (!authReady) return;
    if (!fbUser) {
      setProfile(null);
      setApproved(null);
      setRepairs([]);
      setPayments([]);
      knownRepairIds.current = null;
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const p = await ensureUserProfile(fbUser);
        const isTech = isVerifiedAdmin || (await checkIsApprovedTechnician(fbUser.uid));
        if (cancelled) return;
        setProfile(p);
        setApproved(isTech);
        setProfName(p.fullName);
        setProfPhone(p.phone);
        setProfAddress(p.address);
        setProfSpecialty(p.specialty ?? '');
        setProfAvail(p.availability ?? 'available');
      } catch {
        if (!cancelled) setApproved(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, fbUser, isVerifiedAdmin]);

  useEffect(() => {
    if (!fbUser || !approved) return;

    const unsubRepairs = subscribeAllRepairs((list) => {
      if (knownRepairIds.current !== null) {
        const fresh = list.find((r) => !knownRepairIds.current!.has(r.id));
        if (fresh) {
          setLiveAlert(fresh);
        }
      }
      knownRepairIds.current = new Set(list.map((r) => r.id));
      setRepairs(list);
      setSelectedRepair((prev) => (prev ? list.find((r) => r.id === prev.id) ?? null : null));
    });

    const unsubPayments = subscribeAllPayments((list) => {
      setPayments(list);
    });

    return () => {
      unsubRepairs();
      unsubPayments();
    };
  }, [fbUser, approved]);

  const myJobs = useMemo(
    () => (fbUser ? repairs.filter((r) => r.technicianId === fbUser.uid) : []),
    [repairs, fbUser],
  );

  function openDrawer(r: RepairTicket) {
    setSelectedRepair(r);
    setEditStatus(r.status);
    setEditNote(r.statusNote);
    setExtraCharges(r.extraCharges.map((c) => ({...c})));
    setNewChargeDesc('');
    setNewChargeAmount('');
  }

  async function handleClaim(r: RepairTicket) {
    if (!fbUser || !profile) return;
    try {
      await claimRepairAsTechnician(r.id, fbUser.uid, profile.fullName);
      showNotice('ok', `รับงาน ${r.ticketCode} เรียบร้อยแล้ว`);
    } catch {
      showNotice('err', 'ไม่สามารถรับงานได้ กรุณาตรวจสอบสิทธิ์ช่างซ่อมกับผู้ดูแลระบบ');
    }
  }

  async function handleSaveJob(e: FormEvent) {
    e.preventDefault();
    if (!selectedRepair) return;
    setSaving(true);
    try {
      await updateRepairAsTechnician(selectedRepair, {
        status: editStatus,
        statusNote: editNote,
        extraCharges,
      });
      showNotice('ok', `อัปเดตงาน ${selectedRepair.ticketCode} เรียบร้อยแล้ว`);
      setSelectedRepair(null);
    } catch {
      showNotice('err', 'ไม่สามารถอัปเดตงานได้ (งานอาจปิดแล้วหรือยังไม่ได้มอบหมายให้คุณ)');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmCod(r: RepairTicket) {
    if (!profile) return;
    const pay = payments.find((p) => p.repairId === r.id && p.method === 'cod' && p.status === 'cod_pending');
    try {
      await confirmCodPaymentAsTechnician(r.id, pay?.id, profile.fullName);
      showNotice('ok', `ยืนยันรับเงินปลายทาง ${r.ticketCode} เรียบร้อย`);
    } catch {
      showNotice('err', 'ไม่สามารถยืนยันการรับเงินได้');
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!fbUser) return;
    setSaving(true);
    try {
      const updated = await updateOwnUserProfile(fbUser.uid, {
        fullName: profName,
        phone: profPhone,
        address: profAddress,
        specialty: profSpecialty,
        availability: profAvail,
      });
      setProfile(updated);
      showNotice('ok', 'บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว');
    } catch {
      showNotice('err', 'ไม่สามารถบันทึกข้อมูลส่วนตัวได้');
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyUid() {
    if (!fbUser) return;
    try {
      await navigator.clipboard.writeText(fbUser.uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 1800);
    } catch {
      // Ignore
    }
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] text-sm text-slate-400">
        กำลังเชื่อมต่อ Firebase Firestore ({firebaseDatabaseId})...
      </div>
    );
  }

  if (!fbUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] px-4 py-12 text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600/20 text-sky-400">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <div className="text-lg font-bold text-white">eiei computer</div>
              <div className="text-xs text-slate-400">ระบบช่างซ่อม · Firebase ({firebaseDatabaseId})</div>
            </div>
          </div>
          <h1 className="mt-6 text-xl font-semibold text-white">เข้าสู่ระบบช่างซ่อม</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            เชื่อมต่อด้วยบัญชี Google เพื่อรับงานซ่อม อัปเดตสถานะ และซิงก์ข้อมูลแบบเรียลไทม์จากเว็บสมาชิก
          </p>
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signInGoogle()}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {signingIn ? 'กำลังเชื่อมต่อ...' : 'เข้าสู่ระบบ / สมัครด้วย Google'}
          </button>
          <div className="mt-5 text-center">
            <a href="/" className="text-xs text-slate-400 hover:text-sky-400">
              กลับไปหน้าเว็บไซต์หลัก
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (approved === false) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] px-4 py-12 text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
          <h1 className="text-lg font-semibold text-white">รอผู้ดูแลระบบอนุมัติสิทธิ์ช่างซ่อม</h1>
          <p className="mt-2 text-sm text-slate-400">
            บัญชี <span className="font-medium text-white">{fbUser.email}</span> ลงทะเบียนเรียบร้อยแล้ว
            กรุณาแจ้งผู้ดูแลระบบอนุมัติบัญชีนี้ที่หน้าแอดมิน → สมาชิกและช่างซ่อม
          </p>
          <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
            <span className="truncate font-mono text-sky-400">{fbUser.uid}</span>
            <button
              type="button"
              onClick={() => void handleCopyUid()}
              className="inline-flex shrink-0 items-center gap-1 text-slate-300 hover:text-white"
            >
              {copiedUid ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedUid ? 'คัดลอกแล้ว' : 'คัดลอก'}
            </button>
          </div>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500"
            >
              ตรวจสอบสถานะอีกครั้ง
            </button>
            <button
              type="button"
              onClick={() => void signOutGoogle()}
              className="rounded-lg border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              ออกจากระบบ
            </button>
          </div>
        </div>
      </div>
    );
  }

  const displayedJobs = activeTab === 'mine' ? myJobs : repairs;

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div>
            <div className="text-base font-bold text-white">eiei computer · ระบบช่างซ่อม</div>
            <div className="text-xs text-slate-400">
              {profile?.fullName ?? fbUser.email} · Firebase <span className="font-mono text-sky-400">{firebaseDatabaseId}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOutGoogle()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            ออกจากระบบ
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-5">
        {notice && (
          <div
            className={`rounded-lg border px-4 py-3 text-xs font-medium ${
              notice.type === 'ok'
                ? 'border-emerald-800 bg-emerald-950/60 text-emerald-300'
                : 'border-rose-800 bg-rose-950/60 text-rose-300'
            }`}
          >
            {notice.text}
          </div>
        )}

        {liveAlert && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-700/70 bg-sky-950/50 px-4 py-3 text-xs text-sky-100">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-sky-400" />
              <span>
                มีรายการใหม่ <span className="font-mono font-semibold text-white">{liveAlert.ticketCode}</span>{' '}
                — {liveAlert.deviceBrandModel} (แจ้งจากเว็บสมาชิก)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  openDrawer(liveAlert);
                  setLiveAlert(null);
                }}
                className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
              >
                เปิดดู / รับงาน
              </button>
              <button
                type="button"
                onClick={() => setLiveAlert(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
          {(
            [
              ['jobs', `งานทั้งหมด (${repairs.length})`],
              ['mine', `งานของฉัน (${myJobs.length})`],
              ['profile', 'ข้อมูลส่วนตัว'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'profile' ? (
          <form
            onSubmit={handleSaveProfile}
            className="max-w-xl space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-sm"
          >
            <h2 className="text-base font-semibold text-white">ข้อมูลส่วนตัวช่างซ่อม</h2>
            <div>
              <label className="block text-xs text-slate-400">ชื่อ-นามสกุล</label>
              <input
                type="text"
                required
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-slate-400">เบอร์โทรศัพท์</label>
                <input
                  type="tel"
                  value={profPhone}
                  onChange={(e) => setProfPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400">สถานะความพร้อม</label>
                <select
                  value={profAvail}
                  onChange={(e) => setProfAvail(e.target.value as 'available' | 'busy' | 'offline')}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="available">พร้อมรับงาน</option>
                  <option value="busy">กำลังซ่อมงานอยู่</option>
                  <option value="offline">ออฟไลน์</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400">ความถนัดเฉพาะทาง</label>
              <input
                type="text"
                value={profSpecialty}
                onChange={(e) => setProfSpecialty(e.target.value)}
                placeholder="เช่น ซ่อมเมนบอร์ด โน้ตบุ๊ก ลงโปรแกรม"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400">ที่อยู่ติดต่อ</label>
              <textarea
                rows={2}
                value={profAddress}
                onChange={(e) => setProfAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูลส่วนตัว'}
            </button>
          </form>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400">
                    <th className="px-5 py-3">รหัส / วันที่</th>
                    <th className="px-5 py-3">ลูกค้า / อุปกรณ์</th>
                    <th className="px-5 py-3">สถานะ</th>
                    <th className="px-5 py-3">ช่างผู้ดูแล</th>
                    <th className="px-5 py-3">ยอด / ชำระเงิน</th>
                    <th className="px-5 py-3 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {displayedJobs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                        ยังไม่มีรายการซ่อมในระบบ
                      </td>
                    </tr>
                  ) : (
                    displayedJobs.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-800/40">
                        <td className="px-5 py-3">
                          <div className="font-mono font-semibold text-sky-400">{r.ticketCode}</div>
                          <div className="text-slate-500">{formatDateTime(r.createdAt)}</div>
                          <div className="text-[11px] text-sky-300/80">แจ้งจากเว็บสมาชิก</div>
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-medium text-white">{r.memberName}</div>
                          <div className="text-slate-400">
                            {r.deviceType} · {r.deviceBrandModel}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-slate-200">{STAFF_STATUS_LABELS[r.status]}</td>
                        <td className="px-5 py-3 text-slate-300">{r.technicianName || 'รอรับงาน'}</td>
                        <td className="px-5 py-3">
                          <div className="font-mono font-semibold text-white">{formatThb(r.totalAmount)} ฿</div>
                          <div className="text-slate-400">
                            {PAYMENT_STATUS_LABELS[r.paymentStatus]}
                            {r.paymentMethod ? ` (${PAYMENT_METHOD_LABELS[r.paymentMethod]})` : ''}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                          {!r.technicianId && r.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => void handleClaim(r)}
                              className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
                            >
                              รับงาน
                            </button>
                          )}
                          {r.technicianId === fbUser.uid &&
                            r.paymentMethod === 'cod' &&
                            r.paymentStatus === 'cod_pending' && (
                              <button
                                type="button"
                                onClick={() => void handleConfirmCod(r)}
                                className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-600"
                              >
                                ยืนยันรับเงินสด
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => openDrawer(r)}
                            className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800"
                          >
                            รายละเอียด
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {selectedRepair && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/65">
          <div className="flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-slate-800 bg-slate-950 p-6 text-sm text-slate-100">
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div>
                <h2 className="font-mono text-lg font-bold text-white">{selectedRepair.ticketCode}</h2>
                <p className="text-xs text-slate-400">
                  {selectedRepair.memberName} · {selectedRepair.memberPhone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRepair(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2 border-b border-slate-800 pb-4 text-xs text-slate-300">
              <div>
                <span className="text-slate-500">อุปกรณ์:</span> {selectedRepair.deviceType} ·{' '}
                {selectedRepair.deviceBrandModel}
              </div>
              <div>
                <span className="text-slate-500">อาการเสีย:</span> {selectedRepair.issueDescription}
              </div>
              <div>
                <span className="text-slate-500">ที่อยู่:</span> {selectedRepair.address}
              </div>
            </div>

            <form onSubmit={handleSaveJob} className="mt-4 flex-1 space-y-4">
              <div>
                <label className="block text-xs text-slate-400">สถานะงาน</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as RepairStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  {(Object.keys(STAFF_STATUS_LABELS) as RepairStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {STAFF_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400">บันทึกผลการตรวจ / หมายเหตุถึงลูกค้า</label>
                <textarea
                  rows={3}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">ค่าอะไหล่ / ค่าบริการเพิ่มเติม</div>
                {extraCharges.map((c, i) => (
                  <div key={`${c.description}-${i}`} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-sky-300">{c.description}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-white">{formatThb(c.amount)} ฿</span>
                      <button
                        type="button"
                        onClick={() => setExtraCharges((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newChargeDesc}
                    onChange={(e) => setNewChargeDesc(e.target.value)}
                    placeholder="รายการเพิ่มเติม"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={newChargeAmount}
                    onChange={(e) => setNewChargeAmount(e.target.value)}
                    placeholder="บาท"
                    className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const amount = Number(newChargeAmount);
                      if (!newChargeDesc.trim() || !Number.isFinite(amount) || amount <= 0) return;
                      setExtraCharges((prev) => [...prev, {description: newChargeDesc.trim(), amount}]);
                      setNewChargeDesc('');
                      setNewChargeAmount('');
                    }}
                    className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {selectedRepair.technicianId === fbUser.uid || isVerifiedAdmin ? (
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-lg bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  {saving ? 'กำลังบันทึก...' : 'บันทึกการอัปเดตงาน'}
                </button>
              ) : (
                <p className="text-xs text-amber-400">กด "รับงาน" ก่อนจึงจะสามารถอัปเดตสถานะงานนี้ได้</p>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
