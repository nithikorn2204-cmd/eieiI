import {
  Bell,
  CreditCard,
  Database,
  LayoutDashboard,
  LogOut,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {type FormEvent, useCallback, useEffect, useMemo, useState} from 'react';
import {
  ApiError,
  apiRequest,
  broadcastSync,
  formatDateTime,
  formatThb,
  setAuthToken,
  subscribeServerEvents,
  subscribeSync,
} from '../lib/api.ts';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  SERVICE_CATEGORY_LABELS,
  STAFF_STATUS_LABELS,
} from '../lib/labels.ts';
import type {
  AuditLog,
  AuthResponse,
  PaymentRecord,
  PublicUser,
  RepairStatus,
  RepairTicket,
  ServiceCategory,
  ServiceItem,
  SystemSettings,
} from '../types.ts';
import {AdminDatabaseTab} from './AdminDatabaseTab.tsx';
import {AdminRepairDrawer} from './AdminRepairDrawer.tsx';
import {AdminSecurityTab} from './AdminSecurityTab.tsx';

type AdminTab = 'overview' | 'repairs' | 'payments' | 'users' | 'services' | 'security' | 'database';

const TAB_TITLES: Record<AdminTab, string> = {
  overview: 'ภาพรวมระบบ',
  repairs: 'รายการซ่อมทั้งหมด',
  payments: 'การชำระเงินและสลิป',
  users: 'สมาชิกและช่างซ่อม',
  services: 'ค่าบริการและบัญชีธนาคาร',
  security: 'ความปลอดภัยและบันทึกเหตุการณ์',
  database: 'ฐานข้อมูล eiei และ GitHub',
};

interface OverviewResponse {
  stats: {
    totalRepairs: number;
    pendingRepairs: number;
    activeRepairs: number;
    completedRepairs: number;
    totalMembers: number;
    totalTechnicians: number;
    totalRevenue: number;
    pendingVerifications: number;
    securityAlerts: number;
    activeSessions: number;
    lockedAttempts: number;
    blockedIps: number;
  };
  currentIp: string;
  recentRepairs: RepairTicket[];
  recentLogs: AuditLog[];
}

export default function AdminApp() {
  const [admin, setAdmin] = useState<PublicUser | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [toast, setToast] = useState<{type: 'ok' | 'err'; text: string} | null>(null);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [repairs, setRepairs] = useState<RepairTicket[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);

  // Filters & modals
  const [repairSearch, setRepairSearch] = useState('');
  const [repairStatusFilter, setRepairStatusFilter] = useState<RepairStatus | 'all'>('all');
  const [confirmDeleteRepairId, setConfirmDeleteRepairId] = useState<string | null>(null);
  const [selectedRepairId, setSelectedRepairId] = useState<string | null>(null);
  const [slipPreview, setSlipPreview] = useState<PaymentRecord | null>(null);
  const [userSubTab, setUserSubTab] = useState<'member' | 'technician'>('member');
  const [liveAlert, setLiveAlert] = useState<{
    repairId?: string;
    targetTab: AdminTab;
    text: string;
  } | null>(null);

  // Create technician form
  const [newTech, setNewTech] = useState({
    username: '',
    fullName: '',
    phone: '',
    address: '',
    specialty: '',
    password: '',
  });
  const [creatingTech, setCreatingTech] = useState(false);

  // Create service form
  const [newSrv, setNewSrv] = useState<{
    name: string;
    category: ServiceCategory;
    description: string;
    price: string;
    estimatedTime: string;
  }>({
    name: '',
    category: 'software',
    description: '',
    price: '',
    estimatedTime: '1–2 วันทำการ',
  });
  const [creatingSrv, setCreatingSrv] = useState(false);

  // Bank & shop settings form
  const [bankForm, setBankForm] = useState({
    bankName: '',
    accountName: '',
    accountNumber: '',
    promptPayId: '',
    branch: '',
    contactPhone: '',
    contactEmail: '',
    shopAddress: '',
    openingHours: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({type, text});
    setTimeout(() => setToast(null), 3200);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, rep, pay, usr, srv, set] = await Promise.all([
        apiRequest<OverviewResponse>('/api/admin/overview'),
        apiRequest<RepairTicket[]>('/api/admin/repairs'),
        apiRequest<PaymentRecord[]>('/api/admin/payments'),
        apiRequest<PublicUser[]>('/api/admin/users'),
        apiRequest<ServiceItem[]>('/api/admin/services'),
        apiRequest<SystemSettings>('/api/admin/settings'),
      ]);
      setOverview(ov);
      setRepairs(rep);
      setPayments(pay);
      setUsers(usr);
      setServices(srv);
      setSettings(set);
      setBankForm({
        bankName: set.bankAccount.bankName,
        accountName: set.bankAccount.accountName,
        accountNumber: set.bankAccount.accountNumber,
        promptPayId: set.bankAccount.promptPayId,
        branch: set.bankAccount.branch,
        contactPhone: set.contactPhone,
        contactEmail: set.contactEmail,
        shopAddress: set.shopAddress,
        openingHours: set.openingHours,
      });
      setRefreshSignal((n) => n + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setAdmin(null);
      } else {
        notify('err', 'ไม่สามารถโหลดข้อมูลระบบได้');
      }
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (admin) void loadAll();
  }, [admin, loadAll]);

  useEffect(() => {
    if (!admin) return;
    const unsub = subscribeSync(() => void loadAll());
    const onFocus = () => void loadAll();
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
    };
  }, [admin, loadAll]);

  useEffect(() => {
    if (!admin) return;
    const unsubscribe = subscribeServerEvents(
      (event) => {
        if (event.type === 'connected') return;
        void loadAll();
        if (event.source === 'admin') return;
        if (event.type === 'repair:created') {
          setLiveAlert({
            repairId: event.repairId,
            targetTab: 'repairs',
            text:
              event.summary ||
              `มีรายการแจ้งซ่อมใหม่จากเว็บสมาชิก${event.ticketCode ? `: ${event.ticketCode}` : ''}`,
          });
        } else if (event.type === 'payment:created') {
          setLiveAlert({
            targetTab: 'payments',
            text:
              event.summary ||
              `มีรายการชำระเงินใหม่${event.ticketCode ? `: ${event.ticketCode}` : ''}`,
          });
        } else if (event.type === 'repair:updated') {
          setLiveAlert({
            repairId: event.repairId,
            targetTab: 'repairs',
            text:
              event.summary ||
              `มีการอัปเดตงานซ่อม${event.ticketCode ? `: ${event.ticketCode}` : ''}`,
          });
        }
      },
      () => {
        void loadAll();
      },
    );
    return unsubscribe;
  }, [admin, loadAll]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await apiRequest<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: {identifier: username, password, role: 'admin'},
      });
      setAuthToken(res.token);
      setAdmin(res.user);
      setPassword('');
    } catch (err) {
      setLoginError(err instanceof ApiError ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', {method: 'POST'});
    } catch {
      // ignore
    }
    setAuthToken(null);
    setAdmin(null);
  }

  async function handleUpdateRepair(id: string, patch: {status?: RepairStatus; technicianId?: string | null}) {
    try {
      const updated = await apiRequest<RepairTicket>(`/api/admin/repairs/${id}`, {
        method: 'PATCH',
        body: patch,
      });
      setRepairs((prev) => prev.map((r) => (r.id === id ? updated : r)));
      broadcastSync('repairs');
      notify('ok', `อัปเดตรายการ ${updated.ticketCode} แล้ว`);
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'อัปเดตไม่สำเร็จ');
    }
  }

  async function handleDeleteRepair(id: string) {
    try {
      await apiRequest(`/api/admin/repairs/${id}`, {method: 'DELETE'});
      setRepairs((prev) => prev.filter((r) => r.id !== id));
      setConfirmDeleteRepairId(null);
      broadcastSync('repairs');
      notify('ok', 'ลบรายการซ่อมเรียบร้อย');
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'ลบรายการไม่สำเร็จ');
    }
  }

  async function handleReviewPayment(id: string, status: 'paid' | 'rejected') {
    try {
      const updated = await apiRequest<PaymentRecord>(`/api/admin/payments/${id}`, {
        method: 'PATCH',
        body: {status},
      });
      setPayments((prev) => prev.map((p) => (p.id === id ? updated : p)));
      setRepairs((prev) =>
        prev.map((r) => (r.id === updated.repairId ? {...r, paymentStatus: status} : r)),
      );
      if (slipPreview?.id === id) setSlipPreview(null);
      broadcastSync('payments');
      notify('ok', status === 'paid' ? 'อนุมัติการชำระเงินเรียบร้อย' : 'ปฏิเสธการชำระเงินแล้ว');
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'ไม่สามารถอัปเดตสถานะการชำระเงินได้');
    }
  }

  async function handleToggleUserActive(u: PublicUser) {
    try {
      const updated = await apiRequest<PublicUser>(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: {active: !u.active},
      });
      setUsers((prev) => prev.map((item) => (item.id === u.id ? updated : item)));
      notify('ok', updated.active ? `เปิดใช้งานบัญชี ${u.username}` : `ระงับบัญชี ${u.username}`);
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'ไม่สามารถเปลี่ยนสถานะบัญชีได้');
    }
  }

  async function handleCreateTechnician(e: FormEvent) {
    e.preventDefault();
    setCreatingTech(true);
    try {
      const created = await apiRequest<PublicUser>('/api/admin/technicians', {
        method: 'POST',
        body: newTech,
      });
      setUsers((prev) => [...prev, created]);
      setNewTech({username: '', fullName: '', phone: '', address: '', specialty: '', password: ''});
      notify('ok', `เพิ่มบัญชีช่างซ่อม ${created.username} เรียบร้อย`);
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'เพิ่มบัญชีช่างไม่สำเร็จ');
    } finally {
      setCreatingTech(false);
    }
  }

  async function handleCreateService(e: FormEvent) {
    e.preventDefault();
    setCreatingSrv(true);
    try {
      const created = await apiRequest<ServiceItem>('/api/admin/services', {
        method: 'POST',
        body: {...newSrv, price: Number(newSrv.price)},
      });
      setServices((prev) => [...prev, created]);
      setNewSrv({name: '', category: 'software', description: '', price: '', estimatedTime: '1–2 วันทำการ'});
      broadcastSync('services');
      notify('ok', `เพิ่มบริการ ${created.name} แล้ว`);
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'เพิ่มบริการไม่สำเร็จ');
    } finally {
      setCreatingSrv(false);
    }
  }

  async function handleToggleService(srv: ServiceItem) {
    try {
      const updated = await apiRequest<ServiceItem>(`/api/admin/services/${srv.id}`, {
        method: 'PATCH',
        body: {active: !srv.active},
      });
      setServices((prev) => prev.map((s) => (s.id === srv.id ? updated : s)));
      broadcastSync('services');
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'อัปเดตบริการไม่สำเร็จ');
    }
  }

  async function handleDeleteService(id: string) {
    try {
      await apiRequest(`/api/admin/services/${id}`, {method: 'DELETE'});
      setServices((prev) => prev.filter((s) => s.id !== id));
      broadcastSync('services');
      notify('ok', 'ลบรายการบริการแล้ว');
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'ลบบริการไม่สำเร็จ');
    }
  }

  async function handleSaveBankSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const updated = await apiRequest<SystemSettings>('/api/admin/settings', {
        method: 'PATCH',
        body: {
          contactPhone: bankForm.contactPhone,
          contactEmail: bankForm.contactEmail,
          shopAddress: bankForm.shopAddress,
          openingHours: bankForm.openingHours,
          bankAccount: {
            bankName: bankForm.bankName,
            accountName: bankForm.accountName,
            accountNumber: bankForm.accountNumber,
            promptPayId: bankForm.promptPayId,
            branch: bankForm.branch,
          },
        },
      });
      setSettings(updated);
      broadcastSync('settings');
      notify('ok', 'บันทึกข้อมูลบัญชีธนาคารและร้านค้าเรียบร้อย');
    } catch (err) {
      notify('err', err instanceof ApiError ? err.message : 'บันทึกการตั้งค่าไม่สำเร็จ');
    } finally {
      setSavingSettings(false);
    }
  }

  const technicians = useMemo(() => users.filter((u) => u.role === 'technician'), [users]);
  const members = useMemo(() => users.filter((u) => u.role === 'member'), [users]);
  const selectedRepair = useMemo(
    () => repairs.find((r) => r.id === selectedRepairId) ?? null,
    [repairs, selectedRepairId],
  );
  const filteredRepairs = useMemo(() => {
    const q = repairSearch.trim().toLowerCase();
    return repairs.filter((r) => {
      if (repairStatusFilter !== 'all' && r.status !== repairStatusFilter) return false;
      if (!q) return true;
      return (
        r.ticketCode.toLowerCase().includes(q) ||
        r.memberName.toLowerCase().includes(q) ||
        r.deviceBrandModel.toLowerCase().includes(q)
      );
    });
  }, [repairs, repairSearch, repairStatusFilter]);

  if (!admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] px-4 py-12">
        <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-950 p-8 text-slate-100">
          <div className="font-display text-xl font-bold tracking-tight text-white">eiei computer</div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-white">
            เข้าสู่ระบบผู้ดูแลระบบ
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            พื้นที่ควบคุมความปลอดภัย ตรวจสอบฐานข้อมูล eiei และบริหารจัดการระบบทั้งหมด
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="adm-user" className="block text-sm font-medium text-slate-300">
                ชื่อผู้ดูแลระบบ
              </label>
              <input
                id="adm-user"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="กรอกชื่อผู้ดูแลระบบ"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div>
              <label htmlFor="adm-pass" className="block text-sm font-medium text-slate-300">
                รหัสผ่าน
              </label>
              <input
                id="adm-pass"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="กรอกรหัสผ่าน"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            {loginError && (
              <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-300">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60"
            >
              {loggingIn ? 'กำลังตรวจสอบสิทธิ์...' : 'ยืนยันตัวตน'}
            </button>
          </form>

          <p className="mt-6 text-xs text-slate-500">
            ทุกความพยายามเข้าสู่ระบบจะถูกบันทึกใน Audit Log และจำกัดจำนวนครั้งอัตโนมัติ
          </p>
        </div>
      </div>
    );
  }

  const pendingPayCount = payments.filter((p) => p.status === 'verifying').length;

  const navItems: {id: AdminTab; label: string; icon: typeof LayoutDashboard; count?: number}[] = [
    {id: 'overview', label: 'ภาพรวมระบบ', icon: LayoutDashboard},
    {id: 'repairs', label: 'รายการซ่อม', icon: Wrench, count: repairs.length},
    {id: 'payments', label: 'การชำระเงิน', icon: CreditCard, count: pendingPayCount || undefined},
    {id: 'users', label: 'สมาชิกและช่าง', icon: Users, count: members.length + technicians.length},
    {id: 'services', label: 'ค่าบริการ/ธนาคาร', icon: Receipt},
    {id: 'security', label: 'ความปลอดภัย', icon: ShieldCheck, count: overview?.stats.securityAlerts || undefined},
    {id: 'database', label: 'ฐานข้อมูล / GitHub', icon: Database},
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#0B1120] text-slate-100 lg:flex-row">
      {/* Sidebar */}
      <aside className="flex w-full shrink-0 flex-col justify-between border-b border-slate-800 bg-slate-950 lg:w-64 lg:border-b-0 lg:border-r">
        <div>
          <div className="border-b border-slate-800 px-6 py-5">
            <div className="font-display text-lg font-bold tracking-tight text-white">eiei computer</div>
            <p className="mt-0.5 text-xs text-slate-400">ศูนย์ควบคุมผู้ดูแลระบบ · eiei</p>
          </div>
          <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col lg:overflow-visible" aria-label="เมนูผู้ดูแลระบบ">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className={`font-mono text-xs tabular-nums ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-800 p-4">
          <div className="px-2">
            <div className="truncate text-sm font-medium text-white">{admin.username}</div>
            <div className="mt-0.5 text-xs text-slate-400">ผู้ดูแลระบบหลัก</div>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            ออกจากระบบ
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-800 bg-slate-950/80 px-4 sm:px-8">
          <div className="truncate text-sm text-slate-400">
            <span>ศูนย์ควบคุม</span>
            <span className="mx-2 text-slate-600">/</span>
            <span className="font-semibold text-white">{TAB_TITLES[tab]}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            รีเฟรช
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8">
          {liveAlert && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-800 bg-sky-950/70 px-4 py-3 text-sm text-sky-100"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Bell className="h-4 w-4 shrink-0 text-sky-400" />
                <span className="min-w-0">{liveAlert.text}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTab(liveAlert.targetTab);
                    if (liveAlert.repairId) setSelectedRepairId(liveAlert.repairId);
                    setLiveAlert(null);
                  }}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap"
                >
                  {liveAlert.repairId ? 'ดู / แก้ไข' : 'เปิดตรวจสอบ'}
                </button>
                <button
                  type="button"
                  onClick={() => setLiveAlert(null)}
                  aria-label="ปิดการแจ้งเตือน"
                  className="p-1 text-sky-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {toast && (
            <div
              role="status"
              className={`mb-6 rounded-lg border px-4 py-3 text-sm ${
                toast.type === 'ok'
                  ? 'border-emerald-800 bg-emerald-950/60 text-emerald-200'
                  : 'border-rose-800 bg-rose-950/60 text-rose-200'
              }`}
            >
              {toast.text}
            </div>
          )}

          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6 lg:grid-cols-6 lg:gap-0 lg:divide-x lg:divide-slate-800">
                <div className="lg:pr-5">
                  <div className="text-xs text-slate-400">งานซ่อมทั้งหมด</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">{overview.stats.totalRepairs}</div>
                </div>
                <div className="lg:px-5">
                  <div className="text-xs text-slate-400">รอรับงาน</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">{overview.stats.pendingRepairs}</div>
                </div>
                <div className="lg:px-5">
                  <div className="text-xs text-slate-400">รายได้ยืนยันแล้ว</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                    {formatThb(overview.stats.totalRevenue)} ฿
                  </div>
                </div>
                <div className="lg:px-5">
                  <div className="text-xs text-slate-400">สลิปรอตรวจ</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-sky-400 tabular-nums">
                    {overview.stats.pendingVerifications}
                  </div>
                </div>
                <div className="lg:px-5">
                  <div className="text-xs text-slate-400">สมาชิก / ช่าง</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                    {overview.stats.totalMembers} / {overview.stats.totalTechnicians}
                  </div>
                </div>
                <div className="lg:pl-5">
                  <div className="text-xs text-slate-400">เหตุการณ์เตือน</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-rose-400 tabular-nums">
                    {overview.stats.securityAlerts}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-white">รายการแจ้งซ่อมล่าสุด</h2>
                    <button type="button" onClick={() => setTab('repairs')} className="text-xs text-sky-400 hover:underline">
                      ดูทั้งหมด
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-slate-800 text-xs">
                    {overview.recentRepairs.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedRepairId(r.id)}
                        className="flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-slate-800/40"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-white">
                            {r.ticketCode} · <span className="font-sans font-normal text-slate-300">{r.memberName}</span>
                          </div>
                          <div className="truncate text-slate-400">
                            {r.deviceBrandModel} · <span className="text-sky-400">แจ้งจากเว็บสมาชิก</span>
                          </div>
                        </div>
                        <div className="text-right whitespace-nowrap">
                          <div className="font-mono text-slate-200 tabular-nums">{formatThb(r.totalAmount)} ฿</div>
                          <div className="text-slate-400">{STAFF_STATUS_LABELS[r.status]}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-white">บันทึกความปลอดภัยล่าสุด</h2>
                    <button type="button" onClick={() => setTab('security')} className="text-xs text-sky-400 hover:underline">
                      เปิดศูนย์ความปลอดภัย
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-slate-800 text-xs">
                    {overview.recentLogs.slice(0, 6).map((log) => (
                      <div key={log.id} className="py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sky-300">{log.action}</span>
                          <span className="font-mono text-slate-500 tabular-nums">{formatDateTime(log.timestamp)}</span>
                        </div>
                        <div className="mt-0.5 text-slate-300">
                          {log.detail} <span className="text-slate-500">· {log.actor} ({log.ip})</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {tab === 'repairs' && (
            <div className="space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="relative w-full sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={repairSearch}
                    onChange={(e) => setRepairSearch(e.target.value)}
                    placeholder="ค้นหารหัสงาน ลูกค้า หรือรุ่น"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <select
                  value={repairStatusFilter}
                  onChange={(e) => setRepairStatusFilter(e.target.value as RepairStatus | 'all')}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                >
                  <option value="all">ทุกสถานะ</option>
                  {(Object.keys(STAFF_STATUS_LABELS) as RepairStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {STAFF_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                        <th className="px-4 py-3">รหัสงาน</th>
                        <th className="px-4 py-3">ลูกค้า</th>
                        <th className="px-4 py-3">อุปกรณ์</th>
                        <th className="px-4 py-3">มอบหมายช่าง</th>
                        <th className="px-4 py-3">สถานะงาน</th>
                        <th className="px-4 py-3">ชำระเงิน</th>
                        <th className="px-4 py-3 text-right">ยอดรวม</th>
                        <th className="px-4 py-3 text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {filteredRepairs.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-800/40">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-mono font-semibold text-white">{r.ticketCode}</div>
                            <div className="text-slate-500">
                              {formatDateTime(r.createdAt)} · <span className="text-sky-400">เว็บสมาชิก</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-slate-200">{r.memberName}</div>
                            <div className="font-mono text-slate-500">{r.memberPhone}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-slate-200">{r.deviceBrandModel}</div>
                            <div className="max-w-[200px] truncate text-slate-400">{r.issueDescription}</div>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={r.technicianId || ''}
                              onChange={(e) => void handleUpdateRepair(r.id, {technicianId: e.target.value || null})}
                              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                            >
                              <option value="">ยังไม่ระบุ</option>
                              {technicians.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.fullName}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={r.status}
                              onChange={(e) => void handleUpdateRepair(r.id, {status: e.target.value as RepairStatus})}
                              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                            >
                              {(Object.keys(STAFF_STATUS_LABELS) as RepairStatus[]).map((st) => (
                                <option key={st} value={st}>
                                  {STAFF_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                            {PAYMENT_STATUS_LABELS[r.paymentStatus]}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-white tabular-nums whitespace-nowrap">
                            {formatThb(r.totalAmount)} ฿
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setSelectedRepairId(r.id)}
                                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-medium text-sky-300 hover:border-sky-500 hover:text-white whitespace-nowrap"
                              >
                                <Pencil className="h-3 w-3" />
                                ดู / แก้ไข
                              </button>
                              {confirmDeleteRepairId === r.id ? (
                                <span className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteRepair(r.id)}
                                    className="font-semibold text-rose-400 hover:underline"
                                  >
                                    ยืนยัน
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRepairId(null)}
                                    className="text-slate-400 hover:text-white"
                                  >
                                    ยกเลิก
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRepairId(r.id)}
                                  aria-label="ลบรายการซ่อม"
                                  className="text-slate-500 hover:text-rose-400"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
              <div className="border-b border-slate-800 px-6 py-4">
                <h2 className="text-base font-semibold text-white">รายการชำระเงินและตรวจสอบสลิป</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                      <th className="px-5 py-3">รหัสงาน / เวลา</th>
                      <th className="px-5 py-3">ลูกค้า</th>
                      <th className="px-5 py-3">ช่องทาง</th>
                      <th className="px-5 py-3">อ้างอิง / สลิป</th>
                      <th className="px-5 py-3">สถานะ</th>
                      <th className="px-5 py-3 text-right">จำนวนเงิน</th>
                      <th className="px-5 py-3 text-right">ตรวจสอบ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-800/40">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="font-mono font-semibold text-white">{p.ticketCode}</div>
                          <div className="text-slate-500">{formatDateTime(p.createdAt)}</div>
                        </td>
                        <td className="px-5 py-3.5 text-slate-200">{p.memberName}</td>
                        <td className="px-5 py-3.5 text-slate-300 whitespace-nowrap">
                          {PAYMENT_METHOD_LABELS[p.method]}
                        </td>
                        <td className="px-5 py-3.5">
                          {p.transferRef && <div className="font-mono text-slate-200">{p.transferRef}</div>}
                          {p.codAddress && <div className="max-w-[200px] truncate text-slate-400">{p.codAddress}</div>}
                          {p.slipDataUrl && (
                            <button
                              type="button"
                              onClick={() => setSlipPreview(p)}
                              className="mt-0.5 text-sky-400 hover:underline"
                            >
                              ดูภาพสลิป
                            </button>
                          )}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span
                            className={
                              p.status === 'paid'
                                ? 'text-emerald-400 font-semibold'
                                : p.status === 'verifying'
                                  ? 'text-amber-400 font-semibold'
                                  : p.status === 'rejected'
                                    ? 'text-rose-400 font-semibold'
                                    : 'text-slate-300'
                            }
                          >
                            {PAYMENT_STATUS_LABELS[p.status]}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold text-white tabular-nums whitespace-nowrap">
                          {formatThb(p.amount)} ฿
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {p.status === 'verifying' || p.status === 'cod_pending' ? (
                            <div className="inline-flex gap-2">
                              <button
                                type="button"
                                onClick={() => void handleReviewPayment(p.id, 'paid')}
                                className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-500"
                              >
                                อนุมัติ
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewPayment(p.id, 'rejected')}
                                className="rounded bg-rose-700 px-2.5 py-1 font-semibold text-white hover:bg-rose-600"
                              >
                                ปฏิเสธ
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-500">{p.reviewedBy ? `โดย ${p.reviewedBy}` : '—'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-6">
              <div className="flex gap-1 rounded-lg bg-slate-900 p-1 w-fit border border-slate-800">
                <button
                  type="button"
                  onClick={() => setUserSubTab('member')}
                  className={`rounded-md px-4 py-2 text-xs font-medium whitespace-nowrap ${
                    userSubTab === 'member' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  สมาชิก ({members.length})
                </button>
                <button
                  type="button"
                  onClick={() => setUserSubTab('technician')}
                  className={`rounded-md px-4 py-2 text-xs font-medium whitespace-nowrap ${
                    userSubTab === 'technician' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  ช่างซ่อม ({technicians.length})
                </button>
              </div>

              {userSubTab === 'technician' && (
                <form
                  onSubmit={handleCreateTechnician}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-6"
                >
                  <h2 className="text-sm font-semibold text-white">เพิ่มบัญชีช่างซ่อมใหม่</h2>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      placeholder="ชื่อผู้ใช้ (อย่างน้อย 3 ตัวอักษร)"
                      value={newTech.username}
                      onChange={(e) => setNewTech((p) => ({...p, username: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      placeholder="ชื่อ-นามสกุล"
                      value={newTech.fullName}
                      onChange={(e) => setNewTech((p) => ({...p, fullName: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="รหัสผ่าน (อย่างน้อย 6 ตัว)"
                      value={newTech.password}
                      onChange={(e) => setNewTech((p) => ({...p, password: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="tel"
                      placeholder="เบอร์โทรศัพท์"
                      value={newTech.phone}
                      onChange={(e) => setNewTech((p) => ({...p, phone: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="ความเชี่ยวชาญ"
                      value={newTech.specialty}
                      onChange={(e) => setNewTech((p) => ({...p, specialty: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="ที่อยู่"
                      value={newTech.address}
                      onChange={(e) => setNewTech((p) => ({...p, address: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingTech}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {creatingTech ? 'กำลังสร้าง...' : 'สร้างบัญชีช่างซ่อม'}
                  </button>
                </form>
              )}

              <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                        <th className="px-5 py-3">ชื่อ / บัญชี</th>
                        <th className="px-5 py-3">ติดต่อ</th>
                        <th className="px-5 py-3">ที่อยู่</th>
                        <th className="px-5 py-3">สถานะ</th>
                        <th className="px-5 py-3 text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {(userSubTab === 'member' ? members : technicians).map((u) => (
                        <tr key={u.id} className="hover:bg-slate-800/40">
                          <td className="px-5 py-3">
                            <div className="font-medium text-white">{u.fullName}</div>
                            <div className="font-mono text-slate-400">{u.username}</div>
                            {u.specialty && <div className="text-slate-500">{u.specialty}</div>}
                          </td>
                          <td className="px-5 py-3 text-slate-300">
                            <div>{u.email}</div>
                            <div className="font-mono text-slate-400">{u.phone || '—'}</div>
                          </td>
                          <td className="px-5 py-3 max-w-[260px] text-slate-400">{u.address || '—'}</td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            <span className={u.active ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                              {u.active ? 'ใช้งานปกติ' : 'ถูกระงับ'}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleToggleUserActive(u)}
                              className="text-sky-400 hover:underline underline-offset-4"
                            >
                              {u.active ? 'ระงับบัญชี' : 'เปิดใช้งาน'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'services' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-8">
                <form onSubmit={handleCreateService} className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
                  <h2 className="text-sm font-semibold text-white">เพิ่มรายการค่าบริการใหม่</h2>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      placeholder="ชื่อบริการ"
                      value={newSrv.name}
                      onChange={(e) => setNewSrv((p) => ({...p, name: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <select
                      value={newSrv.category}
                      onChange={(e) => setNewSrv((p) => ({...p, category: e.target.value as ServiceCategory}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    >
                      <option value="software">ตรวจเช็กและซอฟต์แวร์</option>
                      <option value="hardware">ฮาร์ดแวร์และอะไหล่</option>
                      <option value="laptop">โน้ตบุ๊ก</option>
                      <option value="maintenance">ทำความสะอาดและอัปเกรด</option>
                    </select>
                    <input
                      type="number"
                      required
                      min={0}
                      placeholder="ราคา (บาท)"
                      value={newSrv.price}
                      onChange={(e) => setNewSrv((p) => ({...p, price: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="ระยะเวลาโดยประมาณ"
                      value={newSrv.estimatedTime}
                      onChange={(e) => setNewSrv((p) => ({...p, estimatedTime: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="รายละเอียดสั้น ๆ"
                      value={newSrv.description}
                      onChange={(e) => setNewSrv((p) => ({...p, description: e.target.value}))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white sm:col-span-2 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingSrv}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มบริการ
                  </button>
                </form>

                <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 bg-slate-950 text-slate-400">
                          <th className="px-4 py-3">รายการบริการ</th>
                          <th className="px-4 py-3 text-right">ราคา</th>
                          <th className="px-4 py-3">สถานะ</th>
                          <th className="px-4 py-3 text-right">จัดการ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {services.map((s) => (
                          <tr key={s.id}>
                            <td className="px-4 py-3">
                              <div className="font-medium text-white">{s.name}</div>
                              <div className="text-slate-500">{SERVICE_CATEGORY_LABELS[s.category]}</div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-white tabular-nums">
                              {formatThb(s.price)} ฿
                            </td>
                            <td className="px-4 py-3">
                              <span className={s.active ? 'text-emerald-400' : 'text-slate-500'}>
                                {s.active ? 'แสดงอยู่' : 'ซ่อนอยู่'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void handleToggleService(s)}
                                className="mr-3 text-sky-400 hover:underline"
                              >
                                {s.active ? 'ซ่อน' : 'แสดง'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteService(s.id)}
                                className="text-rose-400 hover:underline"
                              >
                                ลบ
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <form
                onSubmit={handleSaveBankSettings}
                className="h-fit rounded-xl border border-slate-800 bg-slate-900/70 p-6 lg:col-span-4 space-y-3.5"
              >
                <h2 className="text-sm font-semibold text-white">บัญชีธนาคารรับชำระเงิน & ข้อมูลศูนย์</h2>
                <div>
                  <label className="block text-xs text-slate-400">ธนาคาร</label>
                  <input
                    type="text"
                    value={bankForm.bankName}
                    onChange={(e) => setBankForm((p) => ({...p, bankName: e.target.value}))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">ชื่อบัญชี</label>
                  <input
                    type="text"
                    value={bankForm.accountName}
                    onChange={(e) => setBankForm((p) => ({...p, accountName: e.target.value}))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">เลขที่บัญชี</label>
                  <input
                    type="text"
                    value={bankForm.accountNumber}
                    onChange={(e) => setBankForm((p) => ({...p, accountNumber: e.target.value}))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">พร้อมเพย์</label>
                  <input
                    type="text"
                    value={bankForm.promptPayId}
                    onChange={(e) => setBankForm((p) => ({...p, promptPayId: e.target.value}))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">เบอร์โทรติดต่อร้าน</label>
                  <input
                    type="text"
                    value={bankForm.contactPhone}
                    onChange={(e) => setBankForm((p) => ({...p, contactPhone: e.target.value}))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">ที่อยู่ศูนย์บริการ</label>
                  <textarea
                    rows={2}
                    value={bankForm.shopAddress}
                    onChange={(e) => setBankForm((p) => ({...p, shopAddress: e.target.value}))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  {savingSettings ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
                </button>
              </form>
            </div>
          )}

          {tab === 'security' && <AdminSecurityTab onNotify={notify} refreshSignal={refreshSignal} />}

          {tab === 'database' && (
            <AdminDatabaseTab
              settings={settings}
              onSettingsUpdated={(next) => setSettings(next)}
              onNotify={notify}
              refreshSignal={refreshSignal}
            />
          )}
        </main>
      </div>

      {/* Slip Preview Modal */}
      {slipPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 text-slate-100">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-mono text-sm font-semibold text-white">{slipPreview.ticketCode}</h3>
                <p className="text-xs text-slate-400">
                  {slipPreview.memberName} · {formatThb(slipPreview.amount)} บาท · อ้างอิง {slipPreview.transferRef}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlipPreview(null)}
                aria-label="ปิดหน้าต่างสลิป"
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {slipPreview.slipDataUrl && (
              <img
                src={slipPreview.slipDataUrl}
                alt={`สลิปโอนเงิน ${slipPreview.ticketCode}`}
                className="mx-auto mt-4 max-h-96 rounded-lg border border-slate-800 object-contain"
              />
            )}
            {slipPreview.status === 'verifying' && (
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleReviewPayment(slipPreview.id, 'rejected')}
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600"
                >
                  ปฏิเสธยอดโอน
                </button>
                <button
                  type="button"
                  onClick={() => void handleReviewPayment(slipPreview.id, 'paid')}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  อนุมัติยอดโอน
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {selectedRepair && (
        <AdminRepairDrawer
          ticket={selectedRepair}
          technicians={technicians}
          onClose={() => setSelectedRepairId(null)}
          onUpdated={(updated) => {
            setRepairs((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
            void loadAll();
          }}
          onDeleted={(deletedId) => {
            setRepairs((prev) => prev.filter((r) => r.id !== deletedId));
            setSelectedRepairId(null);
            void loadAll();
          }}
          onNotify={notify}
        />
      )}
    </div>
  );
}
