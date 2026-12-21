import {
  Bell,
  ClipboardList,
  Inbox,
  ListChecks,
  LogOut,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  UserCog,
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
  AuthResponse,
  ExtraCharge,
  PublicConfig,
  PublicUser,
  RepairStatus,
  RepairTicket,
  ServiceItem,
} from '../types.ts';

type TechTab = 'queue' | 'mine' | 'all' | 'services' | 'profile';

const TAB_TITLES: Record<TechTab, string> = {
  queue: 'คิวงานรอรับ',
  mine: 'งานซ่อมของฉัน',
  all: 'รายการซ่อมทั้งหมด',
  services: 'อัตราค่าบริการอ้างอิง',
  profile: 'ข้อมูลส่วนตัวและที่อยู่',
};

const AVAILABILITY_LABELS: Record<'available' | 'busy' | 'offline', string> = {
  available: 'พร้อมรับงาน',
  busy: 'กำลังติดงานซ่อม',
  offline: 'ออฟไลน์',
};

const STATUS_TEXT_COLOR: Record<RepairStatus, string> = {
  pending: 'text-amber-700',
  diagnosing: 'text-sky-700',
  repairing: 'text-blue-700',
  completed: 'text-emerald-700',
  delivered: 'text-slate-600',
  cancelled: 'text-rose-700',
};

export default function TechnicianApp() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regSpecialty, setRegSpecialty] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<TechTab>('queue');
  const [repairs, setRepairs] = useState<RepairTicket[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RepairStatus | 'all'>('all');
  const [toast, setToast] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const [liveAlert, setLiveAlert] = useState<{
    repairId?: string;
    ticketCode?: string;
    text: string;
    memberOrigin: boolean;
  } | null>(null);

  // Selected ticket edit drawer
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<RepairStatus>('diagnosing');
  const [editNote, setEditNote] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCharges, setEditCharges] = useState<ExtraCharge[]>([]);
  const [newChargeDesc, setNewChargeDesc] = useState('');
  const [newChargeAmount, setNewChargeAmount] = useState('');
  const [savingTicket, setSavingTicket] = useState(false);

  // Technician profile form
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profSpecialty, setProfSpecialty] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profAvailability, setProfAvailability] = useState<'available' | 'busy' | 'offline'>('available');
  const [savingProfile, setSavingProfile] = useState(false);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({type, text});
    setTimeout(() => setToast(null), 3200);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [repList, srvList] = await Promise.all([
        apiRequest<RepairTicket[]>('/api/technician/repairs'),
        apiRequest<ServiceItem[]>('/api/services'),
      ]);
      setRepairs(repList);
      setServices(srvList);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setUser(null);
      } else {
        showToast('err', 'ไม่สามารถโหลดข้อมูลงานซ่อมได้');
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!user) return;
    setProfName(user.fullName);
    setProfPhone(user.phone);
    setProfSpecialty(user.specialty || '');
    setProfAddress(user.address);
    setProfAvailability(user.availability || 'available');
    void loadData();
  }, [user, loadData]);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeSync(() => void loadData());
    const onFocus = () => void loadData();
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
    };
  }, [user, loadData]);

  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeServerEvents(
      (event) => {
        if (event.type === 'connected') return;
        void loadData();
        if (event.type === 'repair:created') {
          setLiveAlert({
            repairId: event.repairId,
            ticketCode: event.ticketCode,
            text:
              event.summary ||
              `มีรายการแจ้งซ่อมใหม่จากเว็บสมาชิก${event.ticketCode ? `: ${event.ticketCode}` : ''}`,
            memberOrigin: event.source !== 'admin',
          });
          return;
        }
        if (event.source && event.source !== 'technician') {
          if (event.type === 'repair:updated') {
            showToast(
              'ok',
              event.summary || `มีการอัปเดตงานซ่อม${event.ticketCode ? ` ${event.ticketCode}` : ''}`,
            );
          } else if (event.type === 'payment:created' || event.type === 'payment:updated') {
            showToast(
              'ok',
              event.summary || `มีการอัปเดตการชำระเงิน${event.ticketCode ? ` ${event.ticketCode}` : ''}`,
            );
          } else if (event.type === 'repair:deleted') {
            showToast('ok', event.summary || 'มีการลบรายการซ่อมจากระบบ');
          }
        }
      },
      () => {
        void loadData();
      },
    );
    return unsubscribe;
  }, [user, loadData, showToast]);

  useEffect(() => {
    apiRequest<PublicConfig>('/api/public/config')
      .then((cfg) => setRegistrationOpen(cfg.registrationOpen))
      .catch(() => {
        // Keep default registrationOpen value
      });
  }, []);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setLoginError('');

    if (authMode === 'register') {
      if (regUsername.trim().length < 3) {
        setLoginError('ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร');
        return;
      }
      if (regPassword.length < 6) {
        setLoginError('กรุณาตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษร');
        return;
      }
      if (regPassword !== regConfirmPassword) {
        setLoginError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
    }

    setLoggingIn(true);
    try {
      const res =
        authMode === 'login'
          ? await apiRequest<AuthResponse>('/api/auth/login', {
              method: 'POST',
              body: {identifier: loginId, password: loginPassword, role: 'technician'},
            })
          : await apiRequest<AuthResponse>('/api/auth/register-technician', {
              method: 'POST',
              body: {
                fullName: regFullName,
                username: regUsername,
                email: regEmail,
                phone: regPhone,
                specialty: regSpecialty,
                address: regAddress,
                password: regPassword,
              },
            });
      setAuthToken(res.token);
      setUser(res.user);
      setLoginPassword('');
      setRegPassword('');
      setRegConfirmPassword('');
    } catch (err) {
      setLoginError(
        err instanceof ApiError
          ? err.message
          : authMode === 'login'
            ? 'เข้าสู่ระบบไม่สำเร็จ'
            : 'สมัครสมาชิกช่างซ่อมไม่สำเร็จ',
      );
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
    setUser(null);
    setRepairs([]);
    setSelectedId(null);
  }

  const selectedTicket = useMemo(
    () => repairs.find((r) => r.id === selectedId) ?? null,
    [repairs, selectedId],
  );

  function openTicket(ticket: RepairTicket) {
    setSelectedId(ticket.id);
    setEditStatus(ticket.status === 'pending' ? 'diagnosing' : ticket.status);
    setEditNote(ticket.statusNote);
    setEditAddress(ticket.address);
    setEditCharges(ticket.extraCharges.map((c) => ({...c})));
    setNewChargeDesc('');
    setNewChargeAmount('');
  }

  async function handleClaim(ticketId: string) {
    try {
      const updated = await apiRequest<RepairTicket>(`/api/technician/repairs/${ticketId}/claim`, {
        method: 'POST',
      });
      setRepairs((prev) => prev.map((r) => (r.id === ticketId ? updated : r)));
      if (selectedId === ticketId) openTicket(updated);
      broadcastSync('repairs');
      showToast('ok', `รับงานซ่อม ${updated.ticketCode} เรียบร้อยแล้ว`);
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : 'ไม่สามารถรับงานได้');
    }
  }

  async function handleSaveTicket(e: FormEvent) {
    e.preventDefault();
    if (!selectedTicket) return;
    setSavingTicket(true);
    try {
      const updated = await apiRequest<RepairTicket>(`/api/technician/repairs/${selectedTicket.id}`, {
        method: 'PATCH',
        body: {
          status: editStatus,
          statusNote: editNote,
          address: editAddress,
          extraCharges: editCharges,
        },
      });
      setRepairs((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      broadcastSync('repairs');
      showToast('ok', `อัปเดตสถานะงาน ${updated.ticketCode} เรียบร้อย`);
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : 'ไม่สามารถบันทึกการอัปเดตได้');
    } finally {
      setSavingTicket(false);
    }
  }

  async function handleConfirmCod(ticketId: string) {
    try {
      const updated = await apiRequest<RepairTicket>(`/api/technician/repairs/${ticketId}/confirm-cod`, {
        method: 'POST',
      });
      setRepairs((prev) => prev.map((r) => (r.id === ticketId ? updated : r)));
      broadcastSync('payments');
      showToast('ok', `ยืนยันรับเงินปลายทาง ${updated.ticketCode} แล้ว`);
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : 'ไม่สามารถยืนยันการรับเงินได้');
    }
  }

  function handleAddCharge() {
    const desc = newChargeDesc.trim();
    const amount = Number(newChargeAmount);
    if (!desc || !Number.isFinite(amount) || amount <= 0) return;
    setEditCharges((prev) => [...prev, {description: desc, amount: Math.round(amount)}]);
    setNewChargeDesc('');
    setNewChargeAmount('');
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiRequest<{user: PublicUser}>('/api/profile', {
        method: 'PATCH',
        body: {
          fullName: profName,
          phone: profPhone,
          specialty: profSpecialty,
          address: profAddress,
          availability: profAvailability,
        },
      });
      setUser(res.user);
      showToast('ok', 'บันทึกข้อมูลส่วนตัวและที่อยู่เรียบร้อยแล้ว');
    } catch (err) {
      showToast('err', err instanceof ApiError ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSavingProfile(false);
    }
  }

  const queueCount = useMemo(
    () => repairs.filter((r) => !r.technicianId && r.status === 'pending').length,
    [repairs],
  );
  const myActiveCount = useMemo(
    () =>
      repairs.filter(
        (r) => r.technicianId === user?.id && r.status !== 'delivered' && r.status !== 'cancelled',
      ).length,
    [repairs, user?.id],
  );

  const visibleRepairs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repairs.filter((r) => {
      if (tab === 'queue' && (r.technicianId !== null || r.status !== 'pending')) return false;
      if (tab === 'mine' && r.technicianId !== user?.id) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.ticketCode.toLowerCase().includes(q) ||
        r.memberName.toLowerCase().includes(q) ||
        r.deviceBrandModel.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q)
      );
    });
  }, [repairs, tab, user?.id, statusFilter, searchQuery]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-12">
        <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-950 p-8 text-slate-100">
          <div className="font-display text-xl font-bold tracking-tight text-white">eiei computer</div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-white">
            {authMode === 'login' ? 'เข้าสู่ระบบช่างซ่อม' : 'สมัครสมาชิกช่างซ่อม'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            {authMode === 'login'
              ? 'พอร์ทัลหลังบ้านสำหรับรับงานซ่อม อัปเดตสถานะการทำงาน และจัดการข้อมูลที่อยู่'
              : 'สร้างบัญชีช่างซ่อมเพื่อเริ่มรับงานซ่อม อัปเดตสถานะ และบันทึกข้อมูลที่อยู่ของคุณ'}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => {
                setLoginError('');
                setAuthMode('login');
              }}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                authMode === 'login'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginError('');
                setAuthMode('register');
              }}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                authMode === 'register'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              สมัครสมาชิก
            </button>
          </div>

          {authMode === 'register' && !registrationOpen ? (
            <div className="mt-6 rounded-lg border border-amber-700/60 bg-amber-950/50 p-4 text-sm text-amber-200">
              ขณะนี้ระบบปิดรับสมัครสมาชิกใหม่ชั่วคราว กรุณาติดต่อผู้ดูแลระบบหรือเข้าสู่ระบบด้วยบัญชีที่มีอยู่
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
              {authMode === 'login' ? (
                <>
                  <div>
                    <label htmlFor="tech-id" className="block text-sm font-medium text-slate-300">
                      ชื่อผู้ใช้ หรือ อีเมลช่างซ่อม
                    </label>
                    <input
                      id="tech-id"
                      type="text"
                      required
                      autoComplete="username"
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value)}
                      placeholder="กรอกชื่อผู้ใช้หรืออีเมล"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="tech-pw" className="block text-sm font-medium text-slate-300">
                      รหัสผ่าน
                    </label>
                    <input
                      id="tech-pw"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="กรอกรหัสผ่าน"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="treg-fullname" className="block text-sm font-medium text-slate-300">
                      ชื่อ-นามสกุล
                    </label>
                    <input
                      id="treg-fullname"
                      type="text"
                      required
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="กรอกชื่อ-นามสกุล"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="treg-username" className="block text-sm font-medium text-slate-300">
                        ชื่อผู้ใช้
                      </label>
                      <input
                        id="treg-username"
                        type="text"
                        required
                        minLength={3}
                        autoComplete="username"
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        placeholder="อย่างน้อย 3 ตัวอักษร"
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                      />
                    </div>
                    <div>
                      <label htmlFor="treg-phone" className="block text-sm font-medium text-slate-300">
                        เบอร์โทรศัพท์
                      </label>
                      <input
                        id="treg-phone"
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="08x-xxx-xxxx"
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="treg-email" className="block text-sm font-medium text-slate-300">
                      อีเมล
                    </label>
                    <input
                      id="treg-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="treg-specialty" className="block text-sm font-medium text-slate-300">
                      ความเชี่ยวชาญ (ไม่บังคับ)
                    </label>
                    <input
                      id="treg-specialty"
                      type="text"
                      value={regSpecialty}
                      onChange={(e) => setRegSpecialty(e.target.value)}
                      placeholder="เช่น เมนบอร์ด โน้ตบุ๊ก ซอฟต์แวร์"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="treg-address" className="block text-sm font-medium text-slate-300">
                      ที่อยู่ปัจจุบัน / จุดปฏิบัติงาน
                    </label>
                    <textarea
                      id="treg-address"
                      rows={2}
                      required
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      placeholder="บ้านเลขที่ ถนน แขวง/ตำบล เขต/อำเภอ จังหวัด รหัสไปรษณีย์"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="treg-pw" className="block text-sm font-medium text-slate-300">
                        รหัสผ่าน
                      </label>
                      <input
                        id="treg-pw"
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="อย่างน้อย 6 ตัวอักษร"
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                      />
                    </div>
                    <div>
                      <label htmlFor="treg-cpw" className="block text-sm font-medium text-slate-300">
                        ยืนยันรหัสผ่าน
                      </label>
                      <input
                        id="treg-cpw"
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="กรอกรหัสผ่านอีกครั้ง"
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                      />
                    </div>
                  </div>
                </>
              )}

              {loginError && (
                <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-300">
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={loggingIn}
                className="w-full rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-60"
              >
                {loggingIn
                  ? 'กำลังดำเนินการ...'
                  : authMode === 'login'
                    ? 'เข้าสู่ระบบ'
                    : 'สมัครสมาชิกช่างซ่อม'}
              </button>
            </form>
          )}

          <div className="mt-6 border-t border-slate-800 pt-4 text-xs text-slate-400">
            <a href="/" className="inline-block text-sky-400 hover:underline underline-offset-4">
              กลับไปยังหน้าเว็บไซต์ลูกค้า
            </a>
          </div>
        </div>
      </div>
    );
  }

  const navItems: {id: TechTab; label: string; icon: typeof Inbox; count?: number}[] = [
    {id: 'queue', label: 'คิวงานรอรับ', icon: Inbox, count: queueCount},
    {id: 'mine', label: 'งานซ่อมของฉัน', icon: ListChecks, count: myActiveCount},
    {id: 'all', label: 'รายการทั้งหมด', icon: ClipboardList, count: repairs.length},
    {id: 'services', label: 'อัตราค่าบริการ', icon: Receipt},
    {id: 'profile', label: 'ข้อมูลและที่อยู่', icon: UserCog},
  ];

  const isOwnedByMe = selectedTicket?.technicianId === user.id;
  const previewTotal = selectedTicket
    ? selectedTicket.baseTotal + editCharges.reduce((s, c) => s + c.amount, 0)
    : 0;

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900 lg:flex-row">
      {/* Sidebar */}
      <aside className="flex w-full shrink-0 flex-col justify-between bg-slate-950 text-slate-200 lg:w-64">
        <div>
          <div className="border-b border-slate-800 px-6 py-5">
            <div className="font-display text-lg font-bold tracking-tight text-white">eiei computer</div>
            <p className="mt-0.5 text-xs text-slate-400">พอร์ทัลช่างซ่อมคอมพิวเตอร์</p>
          </div>
          <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col lg:overflow-visible" aria-label="เมนูช่างซ่อม">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setStatusFilter('all');
                  }}
                  className={`flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className={`font-mono text-xs tabular-nums ${active ? 'text-sky-100' : 'text-slate-500'}`}>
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
            <div className="truncate text-sm font-medium text-white">{user.fullName}</div>
            <div className="mt-0.5 text-xs text-slate-400">
              {AVAILABILITY_LABELS[user.availability || 'available']} · {user.username}
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 px-2">
            <a href="/" className="text-xs text-slate-400 hover:text-white">
              หน้าลูกค้า
            </a>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-900 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              ออกจากระบบ
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-8">
          <div className="text-sm text-slate-500 truncate">
            <span>พอร์ทัลช่างซ่อม</span>
            <span className="mx-2 text-slate-300">/</span>
            <span className="font-semibold text-slate-900">{TAB_TITLES[tab]}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            รีเฟรชข้อมูล
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8">
          {liveAlert && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Bell className="h-4 w-4 shrink-0 text-sky-700" />
                <div className="min-w-0">
                  <span className="font-semibold">
                    {liveAlert.memberOrigin ? 'แจ้งจากเว็บสมาชิก' : 'รายการแจ้งซ่อมใหม่'}
                  </span>
                  <span className="mx-2 text-sky-400">·</span>
                  <span>{liveAlert.text}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = liveAlert.repairId
                      ? repairs.find((r) => r.id === liveAlert.repairId)
                      : undefined;
                    setTab('queue');
                    if (target) openTicket(target);
                    setLiveAlert(null);
                  }}
                  className="rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-800 whitespace-nowrap"
                >
                  เปิดดู / รับงาน
                </button>
                <button
                  type="button"
                  onClick={() => setLiveAlert(null)}
                  aria-label="ปิดการแจ้งเตือน"
                  className="p-1 text-sky-700 hover:text-sky-950"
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
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {toast.text}
            </div>
          )}

          {(tab === 'queue' || tab === 'mine' || tab === 'all') && (
            <div className="space-y-6">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4 sm:gap-0 sm:divide-x sm:divide-slate-200">
                <div className="sm:pr-6">
                  <div className="text-xs text-slate-500">คิวงานรอรับ</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">{queueCount}</div>
                </div>
                <div className="sm:px-6">
                  <div className="text-xs text-slate-500">กำลังดำเนินการของฉัน</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-sky-700 tabular-nums">{myActiveCount}</div>
                </div>
                <div className="sm:px-6">
                  <div className="text-xs text-slate-500">ซ่อมเสร็จแล้ว (ทั้งหมด)</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                    {repairs.filter((r) => r.status === 'completed' || r.status === 'delivered').length}
                  </div>
                </div>
                <div className="sm:pl-6">
                  <div className="text-xs text-slate-500">รอเก็บเงินปลายทาง</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {repairs.filter((r) => r.paymentStatus === 'cod_pending').length}
                  </div>
                </div>
              </div>

              {/* Filter toolbar */}
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="relative w-full sm:max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหารหัสงาน ชื่อลูกค้า รุ่น หรือที่อยู่"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
                  />
                </div>
                {tab !== 'queue' && (
                  <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/80 p-1">
                    {(['all', 'diagnosing', 'repairing', 'completed', 'delivered'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {st === 'all' ? 'ทุกสถานะ' : STAFF_STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Jobs Table */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                        <th className="px-4 py-3">รหัสงาน / เวลา</th>
                        <th className="px-4 py-3">ลูกค้าและที่อยู่</th>
                        <th className="px-4 py-3">อุปกรณ์ / อาการ</th>
                        <th className="px-4 py-3">สถานะ</th>
                        <th className="px-4 py-3">ช่างผู้ดูแล</th>
                        <th className="px-4 py-3 text-right">ยอดรวม</th>
                        <th className="px-4 py-3 text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {visibleRepairs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                            {tab === 'queue' ? 'ยังไม่มีคิวงานรอรับในขณะนี้' : 'ไม่พบรายการซ่อมที่ตรงกับเงื่อนไข'}
                          </td>
                        </tr>
                      ) : (
                        visibleRepairs.map((r) => (
                          <tr key={r.id} className="transition-colors hover:bg-slate-50">
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              <div className="font-mono font-semibold text-slate-900">{r.ticketCode}</div>
                              <div className="mt-0.5 text-xs text-slate-500">
                                {formatDateTime(r.createdAt)} · <span className="text-sky-700">แจ้งจากเว็บสมาชิก</span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <div className="font-medium text-slate-900">{r.memberName}</div>
                              <div className="font-mono text-xs text-slate-500 tabular-nums">{r.memberPhone}</div>
                              <div className="mt-0.5 max-w-[220px] truncate text-xs text-slate-500" title={r.address}>
                                {r.address}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-top">
                              <div className="font-medium text-slate-900">{r.deviceBrandModel}</div>
                              <div className="mt-0.5 max-w-[240px] truncate text-xs text-slate-600" title={r.issueDescription}>
                                {r.issueDescription}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              <div className={`text-xs font-semibold ${STATUS_TEXT_COLOR[r.status]}`}>
                                {STAFF_STATUS_LABELS[r.status]}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500">
                                {PAYMENT_STATUS_LABELS[r.paymentStatus]}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-top text-xs text-slate-600 whitespace-nowrap">
                              {r.technicianName || 'ยังไม่ระบุ'}
                            </td>
                            <td className="px-4 py-3.5 align-top text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                              {formatThb(r.totalAmount)} ฿
                            </td>
                            <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {!r.technicianId && r.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleClaim(r.id)}
                                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                                  >
                                    รับงาน
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openTicket(r)}
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  รายละเอียด
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'services' && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-6 py-4">
                <h2 className="text-base font-semibold text-slate-900">อัตราค่าบริการมาตรฐานของศูนย์</h2>
                <p className="mt-0.5 text-xs text-slate-500">ใช้สำหรับอ้างอิงในการประเมินราคาและการแจ้งค่าใช้จ่ายให้ลูกค้า</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">รายการบริการ</th>
                      <th className="px-6 py-3">หมวดหมู่</th>
                      <th className="px-6 py-3">ระยะเวลา</th>
                      <th className="px-6 py-3 text-right">ค่าบริการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {services.map((s) => (
                      <tr key={s.id}>
                        <td className="px-6 py-3.5">
                          <div className="font-medium text-slate-900">{s.name}</div>
                          <div className="text-xs text-slate-500">{s.description}</div>
                        </td>
                        <td className="px-6 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                          {SERVICE_CATEGORY_LABELS[s.category]}
                        </td>
                        <td className="px-6 py-3.5 text-xs text-slate-600 whitespace-nowrap">{s.estimatedTime}</td>
                        <td className="px-6 py-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatThb(s.price)} ฿
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
              <h2 className="text-lg font-semibold text-slate-900">ข้อมูลส่วนตัวและที่อยู่ช่างซ่อม</h2>
              <p className="mt-1 text-sm text-slate-600">
                สามารถอัปเดตข้อมูลติดต่อ ความถนัด ที่อยู่ปัจจุบัน และสถานะความพร้อมในการรับงานได้ที่นี่
              </p>

              <form onSubmit={handleSaveProfile} className="mt-6 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="tp-name" className="block text-sm font-medium text-slate-700">
                      ชื่อ-นามสกุล
                    </label>
                    <input
                      id="tp-name"
                      type="text"
                      required
                      value={profName}
                      onChange={(e) => setProfName(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="tp-phone" className="block text-sm font-medium text-slate-700">
                      เบอร์โทรศัพท์
                    </label>
                    <input
                      id="tp-phone"
                      type="tel"
                      required
                      value={profPhone}
                      onChange={(e) => setProfPhone(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="tp-spec" className="block text-sm font-medium text-slate-700">
                    ความเชี่ยวชาญ
                  </label>
                  <input
                    id="tp-spec"
                    type="text"
                    value={profSpecialty}
                    onChange={(e) => setProfSpecialty(e.target.value)}
                    placeholder="เช่น ซ่อมเมนบอร์ด โน้ตบุ๊ก การ์ดจอ"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="tp-addr" className="block text-sm font-medium text-slate-700">
                    ที่อยู่ปัจจุบัน / จุดปฏิบัติงาน (แจ้งเปลี่ยนข้อมูลที่อยู่)
                  </label>
                  <textarea
                    id="tp-addr"
                    rows={3}
                    required
                    value={profAddress}
                    onChange={(e) => setProfAddress(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="tp-avail" className="block text-sm font-medium text-slate-700">
                    สถานะการทำงาน
                  </label>
                  <select
                    id="tp-avail"
                    value={profAvailability}
                    onChange={(e) => setProfAvailability(e.target.value as 'available' | 'busy' | 'offline')}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-sky-600 focus:outline-none"
                  >
                    <option value="available">พร้อมรับงาน</option>
                    <option value="busy">กำลังติดงานซ่อม</option>
                    <option value="offline">ออฟไลน์</option>
                  </select>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {savingProfile ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนแปลง'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Ticket Detail & Update Modal */}
      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tech-ticket-title"
        >
          <div className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
              <div>
                <h2 id="tech-ticket-title" className="font-mono text-lg font-bold text-slate-900">
                  {selectedTicket.ticketCode}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {STAFF_STATUS_LABELS[selectedTicket.status]} · {PAYMENT_STATUS_LABELS[selectedTicket.paymentStatus]}
                  {selectedTicket.paymentMethod ? ` (${PAYMENT_METHOD_LABELS[selectedTicket.paymentMethod]})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="ปิดรายละเอียด"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 p-6 text-sm">
              <div className="grid grid-cols-1 gap-4 border-b border-slate-200 pb-5 sm:grid-cols-2">
                <div>
                  <div className="text-xs text-slate-500">ลูกค้า</div>
                  <div className="mt-0.5 font-medium text-slate-900">{selectedTicket.memberName}</div>
                  <div className="font-mono text-xs text-slate-600 tabular-nums">{selectedTicket.memberPhone}</div>
                  <div className="text-xs text-slate-500">{selectedTicket.memberEmail}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">อุปกรณ์</div>
                  <div className="mt-0.5 font-medium text-slate-900">{selectedTicket.deviceBrandModel}</div>
                  <div className="text-xs text-slate-600">{selectedTicket.deviceType}</div>
                  <div className="text-xs text-slate-500">
                    {selectedTicket.deliveryMode === 'pickup' ? 'รับ-ส่งเครื่องตามที่อยู่' : 'ลูกค้านำส่งที่ศูนย์'}
                  </div>
                </div>
              </div>

              <div className="border-b border-slate-200 pb-5">
                <div className="text-xs font-medium text-slate-500">อาการที่ลูกค้าแจ้ง</div>
                <p className="mt-1.5 leading-relaxed text-slate-800">{selectedTicket.issueDescription}</p>
                <div className="mt-4 text-xs font-medium text-slate-500">บริการที่เลือก</div>
                <ul className="mt-1.5 space-y-1 text-slate-700">
                  {selectedTicket.selectedServices.map((s) => (
                    <li key={s.serviceId} className="flex justify-between gap-4">
                      <span>{s.name}</span>
                      <span className="font-mono tabular-nums">{formatThb(s.price)} ฿</span>
                    </li>
                  ))}
                </ul>
              </div>

              {selectedTicket.paymentMethod === 'cod' && selectedTicket.paymentStatus === 'cod_pending' && (
                <div className="flex items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <div>
                    <div className="font-semibold text-amber-900">รอเก็บเงินปลายทาง</div>
                    <div className="text-xs text-amber-800">
                      ยอด {formatThb(selectedTicket.totalAmount)} บาท
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleConfirmCod(selectedTicket.id)}
                    className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                  >
                    ยืนยันรับเงินแล้ว
                  </button>
                </div>
              )}

              {!selectedTicket.technicianId ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-5">
                  <p className="text-sm text-slate-700">งานซ่อมนี้ยังไม่มีช่างรับดูแล กดรับงานเพื่อเริ่มอัปเดตสถานะ</p>
                  <button
                    type="button"
                    onClick={() => void handleClaim(selectedTicket.id)}
                    className="mt-3 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
                  >
                    รับงานซ่อมนี้
                  </button>
                </div>
              ) : !isOwnedByMe ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                  งานซ่อมนี้ดูแลโดย <span className="font-semibold text-slate-900">{selectedTicket.technicianName}</span>
                </div>
              ) : (
                <form onSubmit={handleSaveTicket} className="space-y-4">
                  <div>
                    <label htmlFor="et-status" className="block text-sm font-medium text-slate-700">
                      สถานะการทำงาน
                    </label>
                    <select
                      id="et-status"
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as RepairStatus)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-sky-600 focus:outline-none"
                    >
                      <option value="diagnosing">กำลังตรวจเช็กอาการ</option>
                      <option value="repairing">กำลังซ่อมแซม</option>
                      <option value="completed">ซ่อมเสร็จพร้อมส่งมอบ</option>
                      <option value="delivered">ส่งมอบแล้ว</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="et-note" className="block text-sm font-medium text-slate-700">
                      บันทึกผลการตรวจเช็ก / หมายเหตุถึงลูกค้า
                    </label>
                    <textarea
                      id="et-note"
                      rows={3}
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="ข้อความนี้จะแสดงในหน้าติดตามสถานะของลูกค้า"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-sky-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="et-addr" className="block text-sm font-medium text-slate-700">
                      ข้อมูลที่อยู่รับ-ส่งของลูกค้า (แก้ไขได้หากมีการเปลี่ยนแปลง)
                    </label>
                    <textarea
                      id="et-addr"
                      rows={2}
                      value={editAddress}
                      onChange={(e) => setEditAddress(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-sky-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="text-sm font-medium text-slate-700">ค่าอะไหล่ / ค่าบริการเพิ่มเติม</div>
                    {editCharges.length > 0 && (
                      <ul className="mt-2 space-y-1.5">
                        {editCharges.map((c, idx) => (
                          <li
                            key={`${c.description}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                          >
                            <span>{c.description}</span>
                            <span className="flex items-center gap-3">
                              <span className="font-mono font-semibold tabular-nums">{formatThb(c.amount)} ฿</span>
                              <button
                                type="button"
                                onClick={() => setEditCharges((prev) => prev.filter((_, i) => i !== idx))}
                                aria-label="ลบรายการเพิ่มเติม"
                                className="text-rose-600 hover:text-rose-800"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={newChargeDesc}
                        onChange={(e) => setNewChargeDesc(e.target.value)}
                        placeholder="เช่น หน้าจอ IPS 15.6 นิ้ว"
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-sky-600 focus:outline-none"
                      />
                      <input
                        type="number"
                        min={1}
                        value={newChargeAmount}
                        onChange={(e) => setNewChargeAmount(e.target.value)}
                        placeholder="ราคา (บาท)"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono sm:w-28 focus:border-sky-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAddCharge}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        เพิ่ม
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200 pt-4">
                    <div>
                      <div className="text-xs text-slate-500">ยอดรวมสุทธิใหม่</div>
                      <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                        {formatThb(previewTotal)} บาท
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingTicket}
                      className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {savingTicket ? 'กำลังบันทึก...' : 'บันทึกการอัปเดต'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
