import {
  Bell,
  CreditCard,
  Database,
  LayoutDashboard,
  LogIn,
  LogOut,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {type FormEvent, useEffect, useMemo, useRef, useState} from 'react';
import {useFirebase} from '../components/FirebaseProvider.tsx';
import {formatDateTime, formatThb} from '../lib/api.ts';
import {BOOTSTRAPPED_ADMIN_EMAIL} from '../lib/firebase.ts';
import {
  DEFAULT_SYSTEM_SETTINGS,
  deleteServiceAsAdmin,
  ensureUserProfile,
  reviewPaymentAsAdmin,
  saveServiceAsAdmin,
  saveSettingsAsAdmin,
  seedInitialFirestoreData,
  setUserRoleAndStatusAsAdmin,
  subscribeAllPayments,
  subscribeAllRepairs,
  subscribeAllUsers,
  subscribeAuditLogs,
  subscribePublicServices,
  subscribeSettings,
} from '../lib/firestoreStore.ts';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  SERVICE_CATEGORY_LABELS,
  STAFF_STATUS_LABELS,
} from '../lib/labels.ts';
import type {
  AuditLog,
  PaymentRecord,
  PublicUser,
  RepairTicket,
  ServiceCategory,
  ServiceItem,
  SystemSettings,
} from '../types.ts';
import {AdminDatabaseTab} from './AdminDatabaseTab.tsx';
import {AdminRepairDrawer} from './AdminRepairDrawer.tsx';
import {AdminSecurityTab} from './AdminSecurityTab.tsx';

type AdminTab = 'overview' | 'repairs' | 'payments' | 'users' | 'services' | 'security' | 'database';

const TAB_LABELS: Record<AdminTab, string> = {
  overview: 'ภาพรวมระบบ',
  repairs: 'รายการแจ้งซ่อม',
  payments: 'การชำระเงิน',
  users: 'สมาชิกและช่างซ่อม',
  services: 'ค่าบริการและบัญชีธนาคาร',
  security: 'ความปลอดภัยและประวัติ',
  database: 'ฐานข้อมูล Firestore (eieil)',
};

export default function AdminApp() {
  const {
    user: fbUser,
    authReady,
    isVerifiedAdmin,
    signingIn,
    firebaseDatabaseId,
    firebaseProjectId,
    signInGoogle,
    signOutGoogle,
  } = useFirebase();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [repairs, setRepairs] = useState<RepairTicket[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [selectedRepair, setSelectedRepair] = useState<RepairTicket | null>(null);
  const [notice, setNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const [liveAlert, setLiveAlert] = useState<RepairTicket | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Service form state
  const [svcName, setSvcName] = useState('');
  const [svcCategory, setSvcCategory] = useState<ServiceCategory>('software');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcPrice, setSvcPrice] = useState('');
  const [svcTime, setSvcTime] = useState('');
  const [savingSvc, setSavingSvc] = useState(false);

  // Settings form state
  const [bankForm, setBankForm] = useState(DEFAULT_SYSTEM_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);

  const knownRepairIds = useRef<Set<string> | null>(null);

  function showNotice(type: 'ok' | 'err', text: string) {
    setNotice({type, text});
    window.setTimeout(() => setNotice(null), 5000);
  }

  // Ensure admin user profile exists & subscribe to all Firestore collections in real time
  useEffect(() => {
    if (!authReady || !fbUser || !isVerifiedAdmin) {
      setRepairs([]);
      setPayments([]);
      setUsers([]);
      setAuditLogs([]);
      knownRepairIds.current = null;
      return;
    }

    void ensureUserProfile(fbUser).catch(() => {});

    const unsubRepairs = subscribeAllRepairs((list) => {
      if (knownRepairIds.current !== null) {
        const fresh = list.find((r) => !knownRepairIds.current!.has(r.id));
        if (fresh) setLiveAlert(fresh);
      }
      knownRepairIds.current = new Set(list.map((r) => r.id));
      setRepairs(list);
      setSelectedRepair((prev) => (prev ? list.find((r) => r.id === prev.id) ?? null : null));
    });
    const unsubPayments = subscribeAllPayments(setPayments);
    const unsubUsers = subscribeAllUsers(setUsers);
    const unsubServices = subscribePublicServices(setServices);
    const unsubSettings = subscribeSettings((s) => {
      setSettings(s);
      setBankForm(s);
    });
    const unsubLogs = subscribeAuditLogs(setAuditLogs);

    return () => {
      unsubRepairs();
      unsubPayments();
      unsubUsers();
      unsubServices();
      unsubSettings();
      unsubLogs();
    };
  }, [authReady, fbUser, isVerifiedAdmin]);

  const technicians = useMemo(() => users.filter((u) => u.role === 'technician'), [users]);
  const paidRevenue = useMemo(
    () => payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0),
    [payments],
  );
  const pendingRepairs = useMemo(() => repairs.filter((r) => r.status === 'pending').length, [repairs]);
  const verifyingPayments = useMemo(
    () => payments.filter((p) => p.status === 'verifying' || p.status === 'cod_pending').length,
    [payments],
  );

  async function handleSeed() {
    if (!fbUser) return;
    setSeeding(true);
    try {
      const res = await seedInitialFirestoreData(fbUser);
      showNotice(
        'ok',
        res.created > 0
          ? `สร้างข้อมูลเริ่มต้น ${res.created} รายการลง Firestore (${firebaseDatabaseId}) ครบทั้ง 6 collections แล้ว`
          : `ข้อมูลเริ่มต้นทั้ง 6 collections มีอยู่ใน ${firebaseDatabaseId} ครบแล้ว`,
      );
    } catch {
      showNotice('err', 'ไม่สามารถสร้างข้อมูลเริ่มต้นลง Firestore ได้');
    } finally {
      setSeeding(false);
    }
  }

  async function handleAddService(e: FormEvent) {
    e.preventDefault();
    if (!fbUser) return;
    const price = Number(svcPrice);
    if (!svcName.trim() || !Number.isFinite(price) || price < 0) return;
    setSavingSvc(true);
    try {
      await saveServiceAsAdmin(
        {
          name: svcName.trim(),
          category: svcCategory,
          description: svcDesc.trim(),
          price,
          estimatedTime: svcTime.trim(),
          active: true,
        },
        fbUser.email ?? BOOTSTRAPPED_ADMIN_EMAIL,
      );
      setSvcName('');
      setSvcDesc('');
      setSvcPrice('');
      setSvcTime('');
      showNotice('ok', 'เพิ่มรายการค่าบริการลง Firestore เรียบร้อย');
    } catch {
      showNotice('err', 'ไม่สามารถเพิ่มบริการได้');
    } finally {
      setSavingSvc(false);
    }
  }

  async function handleSaveBankSettings(e: FormEvent) {
    e.preventDefault();
    if (!fbUser) return;
    setSavingSettings(true);
    try {
      await saveSettingsAsAdmin(bankForm, fbUser.email ?? BOOTSTRAPPED_ADMIN_EMAIL);
      showNotice('ok', 'บันทึกการตั้งค่าร้านและบัญชีธนาคารลง Firestore เรียบร้อย');
    } catch {
      showNotice('err', 'ไม่สามารถบันทึกการตั้งค่าได้');
    } finally {
      setSavingSettings(false);
    }
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] text-sm text-slate-400">
        กำลังเชื่อมต่อ Firebase Firestore ({firebaseDatabaseId})...
      </div>
    );
  }

  if (!fbUser || !isVerifiedAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] px-4 py-12 text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600/20 text-sky-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="text-lg font-bold text-white">eiei computer</div>
              <div className="text-xs text-slate-400">
                ศูนย์ควบคุมผู้ดูแลระบบ · Firebase <span className="font-mono text-sky-400">{firebaseDatabaseId}</span>
              </div>
            </div>
          </div>

          <h1 className="mt-6 text-xl font-semibold text-white">เข้าสู่ระบบผู้ดูแลระบบ</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            เข้าสู่ระบบด้วยบัญชี Google ผู้ดูแลระบบ (<span className="font-mono text-slate-200">{BOOTSTRAPPED_ADMIN_EMAIL}</span>)
            เพื่อจัดการข้อมูลจริงบน Firebase Firestore
          </p>

          {fbUser && !isVerifiedAdmin && (
            <div className="mt-4 rounded-lg border border-amber-700/60 bg-amber-950/50 p-3 text-xs text-amber-200">
              บัญชีที่ใช้อยู่คือ {fbUser.email} ซึ่งไม่ใช่บัญชีผู้ดูแลระบบ กรุณาออกจากระบบแล้วเลือกบัญชี {BOOTSTRAPPED_ADMIN_EMAIL}
            </div>
          )}

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInGoogle()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {signingIn ? 'กำลังเชื่อมต่อ...' : 'เข้าสู่ระบบแอดมินด้วย Google'}
            </button>
            {fbUser && (
              <button
                type="button"
                onClick={() => void signOutGoogle()}
                className="w-full rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                ออกจากระบบ
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const adminEmail = fbUser.email ?? BOOTSTRAPPED_ADMIN_EMAIL;
  const navItems: Array<{id: AdminTab; icon: typeof LayoutDashboard; label: string}> = [
    {id: 'overview', icon: LayoutDashboard, label: 'ภาพรวม'},
    {id: 'repairs', icon: Wrench, label: `งานซ่อม (${repairs.length})`},
    {id: 'payments', icon: CreditCard, label: `ชำระเงิน (${payments.length})`},
    {id: 'users', icon: Users, label: `ผู้ใช้ (${users.length})`},
    {id: 'services', icon: Plus, label: 'บริการ & ธนาคาร'},
    {id: 'security', icon: Shield, label: 'ความปลอดภัย'},
    {id: 'database', icon: Database, label: `ฐานข้อมูล ${firebaseDatabaseId}`},
  ];

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
        {/* Sidebar */}
        <aside className="border-b border-slate-800 bg-slate-950/90 p-5 lg:min-h-screen lg:w-64 lg:border-b-0 lg:border-r">
          <div className="mb-6">
            <div className="text-lg font-bold text-white">eiei computer</div>
            <p className="mt-0.5 text-xs text-slate-400">
              Firebase <span className="font-mono text-sky-400">{firebaseDatabaseId}</span> · {firebaseProjectId}
            </p>
          </div>
          <nav className="flex flex-row gap-1 overflow-x-auto pb-2 lg:flex-col lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                    tab === item.id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div className="mt-6 hidden border-t border-slate-800 pt-4 lg:block">
            <div className="truncate text-xs text-slate-400">{adminEmail}</div>
            <button
              type="button"
              onClick={() => void signOutGoogle()}
              className="mt-2 inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              ออกจากระบบ
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 space-y-5 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-white">{TAB_LABELS[tab]}</h1>
            <button
              type="button"
              onClick={() => void signOutGoogle()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              ออก
            </button>
          </div>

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
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-sky-400" />
                <span>
                  แจ้งซ่อมใหม่ <span className="font-mono font-semibold text-white">{liveAlert.ticketCode}</span>{' '}
                  — {liveAlert.deviceBrandModel} (จากเว็บสมาชิก)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRepair(liveAlert);
                    setLiveAlert(null);
                  }}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
                >
                  ดู / แก้ไข
                </button>
                <button type="button" onClick={() => setLiveAlert(null)} className="text-slate-400 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              {services.length === 0 && (
                <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-500/40 bg-blue-950/30 p-5">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      เริ่มต้นสร้างข้อมูลลง Firebase Firestore ({firebaseDatabaseId})
                    </h2>
                    <p className="mt-1 text-xs text-slate-300">
                      กดปุ่มเพื่อสร้างข้อมูลเริ่มต้นครบทั้ง 6 collections: users, repairs, payments, services, settings และ auditLogs
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={() => void handleSeed()}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap"
                  >
                    <Sparkles className="h-4 w-4" />
                    {seeding ? 'กำลังสร้างข้อมูล...' : 'สร้างข้อมูลเริ่มต้นลง Firestore'}
                  </button>
                </section>
              )}

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[
                  {label: 'รายได้ยืนยันแล้ว', value: `${formatThb(paidRevenue)} ฿`, tone: 'text-emerald-400'},
                  {label: 'งานซ่อมทั้งหมด', value: `${repairs.length}`, tone: 'text-white'},
                  {label: 'รอรับเรื่อง', value: `${pendingRepairs}`, tone: 'text-sky-400'},
                  {label: 'รอตรวจชำระเงิน', value: `${verifyingPayments}`, tone: 'text-amber-400'},
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
                    <div className="text-xs text-slate-400">{kpi.label}</div>
                    <div className={`mt-2 font-mono text-2xl font-bold ${kpi.tone}`}>{kpi.value}</div>
                  </div>
                ))}
              </div>

              <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="border-b border-slate-800 px-6 py-4 text-sm font-semibold text-white">
                  รายการแจ้งซ่อมล่าสุด
                </div>
                <div className="divide-y divide-slate-800">
                  {repairs.length === 0 ? (
                    <div className="px-6 py-8 text-center text-xs text-slate-500">ยังไม่มีรายการซ่อมใน Firestore</div>
                  ) : (
                    repairs.slice(0, 8).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedRepair(r)}
                        className="flex w-full flex-wrap items-center justify-between gap-2 px-6 py-3.5 text-left text-xs hover:bg-slate-800/40"
                      >
                        <div>
                          <span className="font-mono font-semibold text-sky-400">{r.ticketCode}</span>{' '}
                          <span className="text-white">{r.deviceBrandModel}</span>
                          <div className="mt-0.5 text-slate-400">
                            {r.memberName} · {formatDateTime(r.createdAt)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-semibold text-white">{formatThb(r.totalAmount)} ฿</div>
                          <div className="text-slate-400">{STAFF_STATUS_LABELS[r.status]}</div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}

          {tab === 'repairs' && (
            <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                      <th className="px-5 py-3">รหัส / วันที่</th>
                      <th className="px-5 py-3">ลูกค้า / เครื่อง</th>
                      <th className="px-5 py-3">สถานะ</th>
                      <th className="px-5 py-3">ช่างผู้ดูแล</th>
                      <th className="px-5 py-3">ยอด / ชำระ</th>
                      <th className="px-5 py-3 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {repairs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-slate-500">ยังไม่มีรายการแจ้งซ่อม</td>
                      </tr>
                    ) : (
                      repairs.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-800/40">
                          <td className="px-5 py-3">
                            <div className="font-mono font-semibold text-sky-400">{r.ticketCode}</div>
                            <div className="text-slate-500">{formatDateTime(r.createdAt)}</div>
                          </td>
                          <td className="px-5 py-3">
                            <div className="font-medium text-white">{r.memberName}</div>
                            <div className="text-slate-400">{r.deviceBrandModel}</div>
                          </td>
                          <td className="px-5 py-3 text-slate-200">{STAFF_STATUS_LABELS[r.status]}</td>
                          <td className="px-5 py-3 text-slate-300">{r.technicianName || 'ยังไม่มอบหมาย'}</td>
                          <td className="px-5 py-3">
                            <div className="font-mono text-white">{formatThb(r.totalAmount)} ฿</div>
                            <div className="text-slate-400">{PAYMENT_STATUS_LABELS[r.paymentStatus]}</div>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedRepair(r)}
                              className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
                            >
                              ดู / แก้ไข
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'payments' && (
            <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                      <th className="px-5 py-3">รหัสงาน</th>
                      <th className="px-5 py-3">สมาชิก / ช่องทาง</th>
                      <th className="px-5 py-3">อ้างอิง</th>
                      <th className="px-5 py-3">จำนวนเงิน</th>
                      <th className="px-5 py-3">สถานะ</th>
                      <th className="px-5 py-3 text-right">ตรวจสอบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {payments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-slate-500">ยังไม่มีรายการชำระเงิน</td>
                      </tr>
                    ) : (
                      payments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-800/40">
                          <td className="px-5 py-3 font-mono text-sky-400">{p.ticketCode}</td>
                          <td className="px-5 py-3">
                            <div className="text-white">{p.memberName}</div>
                            <div className="text-slate-400">{PAYMENT_METHOD_LABELS[p.method]}</div>
                          </td>
                          <td className="px-5 py-3 font-mono text-slate-300">{p.transferRef || p.codPhone || '-'}</td>
                          <td className="px-5 py-3 font-mono font-semibold text-white">{formatThb(p.amount)} ฿</td>
                          <td className="px-5 py-3 text-slate-200">{PAYMENT_STATUS_LABELS[p.status]}</td>
                          <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                            {p.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void reviewPaymentAsAdmin(p, 'paid', 'อนุมัติโดยผู้ดูแลระบบ', adminEmail).then(() =>
                                    showNotice('ok', `อนุมัติการชำระเงิน ${p.ticketCode} แล้ว`),
                                  )
                                }
                                className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-600"
                              >
                                อนุมัติ
                              </button>
                            )}
                            {p.status !== 'rejected' && p.status !== 'paid' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void reviewPaymentAsAdmin(p, 'rejected', 'ข้อมูลไม่ถูกต้อง', adminEmail).then(() =>
                                    showNotice('ok', `ปฏิเสธการชำระเงิน ${p.ticketCode} แล้ว`),
                                  )
                                }
                                className="rounded-lg border border-rose-800 px-3 py-1.5 text-rose-300 hover:bg-rose-950/60"
                              >
                                ปฏิเสธ
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'users' && (
            <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                      <th className="px-5 py-3">ชื่อ / อีเมล</th>
                      <th className="px-5 py-3">บทบาท</th>
                      <th className="px-5 py-3">สถานะ</th>
                      <th className="px-5 py-3 text-right">กำหนดสิทธิ์</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-10 text-center text-slate-500">ยังไม่มีผู้ใช้</td>
                      </tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-800/40">
                          <td className="px-5 py-3">
                            <div className="font-medium text-white">{u.fullName}</div>
                            <div className="text-slate-400">{u.email}</div>
                          </td>
                          <td className="px-5 py-3 font-mono text-sky-300">{u.role}</td>
                          <td className="px-5 py-3 text-slate-300">{u.active ? 'ใช้งานปกติ' : 'ระงับ'}</td>
                          <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                            {u.role !== 'admin' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void setUserRoleAndStatusAsAdmin(
                                      u,
                                      u.role === 'technician' ? 'member' : 'technician',
                                      true,
                                      adminEmail,
                                    ).then(() => showNotice('ok', `อัปเดตสิทธิ์ของ ${u.email} เรียบร้อย`))
                                  }
                                  className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
                                >
                                  {u.role === 'technician' ? 'ปรับเป็นสมาชิก' : 'อนุมัติเป็นช่าง'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void setUserRoleAndStatusAsAdmin(u, u.role, !u.active, adminEmail).then(() =>
                                      showNotice('ok', `อัปเดตสถานะของ ${u.email} เรียบร้อย`),
                                    )
                                  }
                                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800"
                                >
                                  {u.active ? 'ระงับ' : 'เปิดใช้'}
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'services' && (
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
                <h2 className="text-base font-semibold text-white">เพิ่มรายการค่าบริการใหม่</h2>
                <form onSubmit={handleAddService} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={svcName}
                    onChange={(e) => setSvcName(e.target.value)}
                    placeholder="ชื่อบริการ"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                  <select
                    value={svcCategory}
                    onChange={(e) => setSvcCategory(e.target.value as ServiceCategory)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    {(Object.keys(SERVICE_CATEGORY_LABELS) as ServiceCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {SERVICE_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    required
                    min={0}
                    value={svcPrice}
                    onChange={(e) => setSvcPrice(e.target.value)}
                    placeholder="ราคา (บาท)"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={svcTime}
                    onChange={(e) => setSvcTime(e.target.value)}
                    placeholder="ระยะเวลาโดยประมาณ เช่น 1–2 ชั่วโมง"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={svcDesc}
                    onChange={(e) => setSvcDesc(e.target.value)}
                    placeholder="รายละเอียดบริการ"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white sm:col-span-2"
                  />
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={savingSvc}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                    >
                      {savingSvc ? 'กำลังบันทึก...' : 'เพิ่มบริการ'}
                    </button>
                  </div>
                </form>
                <div className="mt-5 divide-y divide-slate-800 text-xs">
                  {services.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-4 py-3">
                      <div>
                        <div className="font-medium text-white">{s.name}</div>
                        <div className="text-slate-400">
                          {SERVICE_CATEGORY_LABELS[s.category]} · {s.estimatedTime}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-sky-400">{formatThb(s.price)} ฿</span>
                        <button
                          type="button"
                          onClick={() => void deleteServiceAsAdmin(s, adminEmail)}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
                <h2 className="text-base font-semibold text-white">ข้อมูลร้านและบัญชีธนาคาร (settings/main)</h2>
                <form onSubmit={handleSaveBankSettings} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <input
                    type="text"
                    value={bankForm.siteName}
                    onChange={(e) => setBankForm((p) => ({...p, siteName: e.target.value}))}
                    placeholder="ชื่อร้าน"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={bankForm.contactPhone}
                    onChange={(e) => setBankForm((p) => ({...p, contactPhone: e.target.value}))}
                    placeholder="เบอร์โทรร้าน"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={bankForm.openingHours}
                    onChange={(e) => setBankForm((p) => ({...p, openingHours: e.target.value}))}
                    placeholder="เวลาทำการ"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                  <input
                    type="email"
                    value={bankForm.contactEmail}
                    onChange={(e) => setBankForm((p) => ({...p, contactEmail: e.target.value}))}
                    placeholder="อีเมลติดต่อ"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={bankForm.shopAddress}
                    onChange={(e) => setBankForm((p) => ({...p, shopAddress: e.target.value}))}
                    placeholder="ที่อยู่ร้าน"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={bankForm.bankAccount.bankName}
                    onChange={(e) =>
                      setBankForm((p) => ({...p, bankAccount: {...p.bankAccount, bankName: e.target.value}}))
                    }
                    placeholder="ชื่อธนาคาร"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={bankForm.bankAccount.accountName}
                    onChange={(e) =>
                      setBankForm((p) => ({...p, bankAccount: {...p.bankAccount, accountName: e.target.value}}))
                    }
                    placeholder="ชื่อบัญชี"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={bankForm.bankAccount.accountNumber}
                    onChange={(e) =>
                      setBankForm((p) => ({...p, bankAccount: {...p.bankAccount, accountNumber: e.target.value}}))
                    }
                    placeholder="เลขที่บัญชี"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={bankForm.bankAccount.promptPayId}
                    onChange={(e) =>
                      setBankForm((p) => ({...p, bankAccount: {...p.bankAccount, promptPayId: e.target.value}}))
                    }
                    placeholder="พร้อมเพย์"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="rounded-lg bg-blue-600 px-5 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                    >
                      {savingSettings ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าร้าน'}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}

          {tab === 'security' && (
            <AdminSecurityTab settings={settings} auditLogs={auditLogs} adminEmail={adminEmail} onNotify={showNotice} />
          )}

          {tab === 'database' && (
            <AdminDatabaseTab
              users={users}
              repairs={repairs}
              payments={payments}
              services={services}
              settings={settings}
              auditLogs={auditLogs}
              adminEmail={adminEmail}
              onNotify={showNotice}
            />
          )}
        </main>
      </div>

      {selectedRepair && (
        <AdminRepairDrawer
          ticket={selectedRepair}
          technicians={technicians}
          adminEmail={adminEmail}
          onClose={() => setSelectedRepair(null)}
          onNotify={showNotice}
        />
      )}
    </div>
  );
}
