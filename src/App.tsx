import {ArrowRight, Check, Menu, Search, X} from 'lucide-react';
import {type FormEvent, useCallback, useEffect, useMemo, useState} from 'react';
import {AuthModal} from './components/AuthModal.tsx';
import {PaymentModal} from './components/PaymentModal.tsx';
import {RepairStatusStepper} from './components/RepairStatusStepper.tsx';
import {ResilientImage} from './components/ResilientImage.tsx';
import {
  ApiError,
  apiRequest,
  broadcastSync,
  formatDateTime,
  formatThb,
  setAuthToken,
  subscribeServerEvents,
  subscribeSync,
} from './lib/api.ts';
import {
  CUSTOMER_STATUS_LABELS,
  CUSTOMER_STATUS_TEXT_COLOR,
  DEVICE_TYPES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  SERVICE_CATEGORY_LABELS,
} from './lib/labels.ts';
import type {DeliveryMode, PublicConfig, PublicUser, RepairTicket, ServiceCategory, ServiceItem} from './types.ts';

const IMG_HERO = '/src/assets/images/hero_repair_workbench_1797822359040.jpg';
const IMG_MOBO = '/src/assets/images/service_motherboard_repair_1797822359749.jpg';
const IMG_LAPTOP = '/src/assets/images/service_laptop_display_1797822359332.jpg';
const IMG_UPGRADE = '/src/assets/images/service_pc_upgrade_1797822360029.jpg';

const DEFAULT_CONFIG: PublicConfig = {
  siteName: 'eiei computer',
  contactPhone: '02-115-8890',
  contactEmail: 'support@corefix-service.th',
  shopAddress: '128 อาคารไอทีเซ็นเตอร์ ชั้น 2 ถนนรัชดาภิเษก เขตดินแดง กรุงเทพมหานคร 10400',
  openingHours: 'เปิดบริการทุกวัน 09:30 – 20:00 น.',
  bankAccount: {
    bankName: 'ธนาคารกสิกรไทย (KBank)',
    accountName: 'บริษัท คอร์ฟิกซ์ เซอร์วิส จำกัด',
    accountNumber: '142-8-90531-7',
    promptPayId: '0105568091234',
    branch: 'สาขารัชดาภิเษก',
  },
  registrationOpen: true,
  maintenanceMode: false,
};

interface PublicTrackResult {
  ticketCode: string;
  deviceType: string;
  deviceBrandModel: string;
  status: RepairTicket['status'];
  statusNote: string;
  paymentStatus: RepairTicket['paymentStatus'];
  totalAmount: number;
  deliveryMode: DeliveryMode;
  createdAt: string;
  updatedAt: string;
  selectedServices: RepairTicket['selectedServices'];
}

export default function App() {
  const [config, setConfig] = useState<PublicConfig>(DEFAULT_CONFIG);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<ServiceCategory | 'all'>('all');

  const [user, setUser] = useState<PublicUser | null>(null);
  const [tickets, setTickets] = useState<RepairTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);

  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paymentTicket, setPaymentTicket] = useState<RepairTicket | null>(null);

  // Repair form state
  const [deviceType, setDeviceType] = useState<string>(DEVICE_TYPES[0]);
  const [deviceBrandModel, setDeviceBrandModel] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [issueDescription, setIssueDescription] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('dropoff');
  const [repairAddress, setRepairAddress] = useState('');
  const [repairPhone, setRepairPhone] = useState('');
  const [saveAddress, setSaveAddress] = useState(true);
  const [repairSubmitting, setRepairSubmitting] = useState(false);
  const [repairError, setRepairError] = useState('');
  const [repairSuccessCode, setRepairSuccessCode] = useState('');

  // Public tracking lookup
  const [trackCode, setTrackCode] = useState('');
  const [trackPhone4, setTrackPhone4] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackResult, setTrackResult] = useState<PublicTrackResult | null>(null);

  // Inline address edit per ticket
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [editAddressText, setEditAddressText] = useState('');
  const [editPhoneText, setEditPhoneText] = useState('');
  const [savingTicketAddress, setSavingTicketAddress] = useState(false);

  // Profile modal fields
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profSaving, setProfSaving] = useState(false);
  const [profMsg, setProfMsg] = useState('');
  const [liveNotice, setLiveNotice] = useState<string | null>(null);

  const loadPublicData = useCallback(async () => {
    try {
      const [cfg, srv] = await Promise.all([
        apiRequest<PublicConfig>('/api/public/config'),
        apiRequest<ServiceItem[]>('/api/services'),
      ]);
      setConfig(cfg);
      setServices(srv);
    } catch {
      // Keep defaults on transient error
    } finally {
      setLoadingServices(false);
    }
  }, []);

  const loadMemberTickets = useCallback(async () => {
    setLoadingTickets(true);
    try {
      const list = await apiRequest<RepairTicket[]>('/api/member/repairs');
      setTickets(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setUser(null);
        setTickets([]);
      }
    } finally {
      setLoadingTickets(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    if (!user) return;
    setRepairAddress(user.address);
    setRepairPhone(user.phone);
    setProfName(user.fullName);
    setProfPhone(user.phone);
    setProfAddress(user.address);
    void loadMemberTickets();
  }, [user, loadMemberTickets]);

  useEffect(() => {
    const unsubscribe = subscribeSync(() => {
      void loadPublicData();
      if (user) void loadMemberTickets();
    });
    const onFocus = () => {
      void loadPublicData();
      if (user) void loadMemberTickets();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', onFocus);
    };
  }, [loadPublicData, loadMemberTickets, user]);

  useEffect(() => {
    if (!user) return;
    let noticeTimer: number | undefined;
    const showNotice = (message: string) => {
      setLiveNotice(message);
      if (noticeTimer) window.clearTimeout(noticeTimer);
      noticeTimer = window.setTimeout(() => setLiveNotice(null), 6000);
    };

    const unsubscribe = subscribeServerEvents(
      (event) => {
        if (event.type === 'connected') return;
        if (event.type === 'service:updated' || event.type === 'settings:updated') {
          void loadPublicData();
          return;
        }
        if (
          event.type === 'repair:created' ||
          event.type === 'repair:updated' ||
          event.type === 'repair:deleted' ||
          event.type === 'payment:created' ||
          event.type === 'payment:updated'
        ) {
          void loadMemberTickets();
          if (event.source && event.source !== 'member') {
            if (event.type === 'repair:updated') {
              showNotice(
                event.ticketCode
                  ? `อัปเดตสถานะรายการซ่อม ${event.ticketCode} แล้ว`
                  : 'อัปเดตสถานะรายการซ่อมของคุณแล้ว',
              );
            } else if (event.type === 'payment:updated') {
              showNotice(
                event.ticketCode
                  ? `อัปเดตสถานะการชำระเงิน ${event.ticketCode} แล้ว`
                  : 'อัปเดตสถานะการชำระเงินของคุณแล้ว',
              );
            } else if (event.type === 'repair:deleted') {
              showNotice('รายการแจ้งซ่อมของคุณมีการเปลี่ยนแปลงจากศูนย์บริการ');
            }
          }
        }
      },
      () => {
        void loadPublicData();
        void loadMemberTickets();
      },
    );

    return () => {
      unsubscribe();
      if (noticeTimer) window.clearTimeout(noticeTimer);
    };
  }, [user, loadPublicData, loadMemberTickets]);

  const filteredServices = useMemo(() => {
    if (categoryFilter === 'all') return services;
    return services.filter((s) => s.category === categoryFilter);
  }, [services, categoryFilter]);

  const estimatedTotal = useMemo(() => {
    if (selectedServiceIds.length === 0) return 0;
    return services
      .filter((s) => selectedServiceIds.includes(s.id))
      .reduce((sum, s) => sum + s.price, 0);
  }, [services, selectedServiceIds]);

  function toggleService(id: string) {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handlePickServiceFromTable(id: string) {
    setSelectedServiceIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    const el = document.getElementById('repair');
    el?.scrollIntoView({behavior: 'smooth', block: 'start'});
  }

  async function handleRepairSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      setAuthModalMode('login');
      return;
    }
    setRepairError('');
    setRepairSuccessCode('');
    setRepairSubmitting(true);
    try {
      const created = await apiRequest<RepairTicket>('/api/member/repairs', {
        method: 'POST',
        body: {
          deviceType,
          deviceBrandModel,
          serviceIds: selectedServiceIds,
          issueDescription,
          deliveryMode,
          address: repairAddress,
          phone: repairPhone,
          saveAddress,
        },
      });
      setTickets((prev) => [created, ...prev]);
      if (saveAddress) {
        setUser((prev) => (prev ? {...prev, address: repairAddress, phone: repairPhone} : prev));
      }
      setDeviceBrandModel('');
      setIssueDescription('');
      setSelectedServiceIds([]);
      setRepairSuccessCode(created.ticketCode);
      broadcastSync('repairs');
    } catch (err) {
      setRepairError(err instanceof ApiError ? err.message : 'ไม่สามารถส่งคำขอแจ้งซ่อมได้');
    } finally {
      setRepairSubmitting(false);
    }
  }

  async function handlePublicTrack(e: FormEvent) {
    e.preventDefault();
    setTrackError('');
    setTrackResult(null);
    setTrackLoading(true);
    try {
      const data = await apiRequest<PublicTrackResult>('/api/repairs/track', {
        method: 'POST',
        body: {ticketCode: trackCode, phoneLast4: trackPhone4},
      });
      setTrackResult(data);
    } catch (err) {
      setTrackError(err instanceof ApiError ? err.message : 'ไม่พบข้อมูลรายการซ่อม');
    } finally {
      setTrackLoading(false);
    }
  }

  async function handleSaveTicketAddress(ticketId: string) {
    setSavingTicketAddress(true);
    try {
      const updated = await apiRequest<RepairTicket>(`/api/member/repairs/${ticketId}/address`, {
        method: 'PATCH',
        body: {address: editAddressText, phone: editPhoneText},
      });
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)));
      setEditingAddressId(null);
      broadcastSync('repairs');
    } catch {
      // Keep edit open if server rejects
    } finally {
      setSavingTicketAddress(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfSaving(true);
    setProfMsg('');
    try {
      const res = await apiRequest<{user: PublicUser}>('/api/profile', {
        method: 'PATCH',
        body: {fullName: profName, phone: profPhone, address: profAddress},
      });
      setUser(res.user);
      setProfMsg('บันทึกข้อมูลเรียบร้อยแล้ว');
    } catch (err) {
      setProfMsg(err instanceof ApiError ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setProfSaving(false);
    }
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', {method: 'POST'});
    } catch {
      // Ignore logout network errors
    }
    setAuthToken(null);
    setUser(null);
    setTickets([]);
    setProfileOpen(false);
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      {/* Three-zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/90 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            {config.siteName}
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-300 md:flex" aria-label="เมนูหลัก">
            <a href="#services" className="transition-colors hover:text-white hover:underline underline-offset-8 whitespace-nowrap shrink-0">
              บริการ
            </a>
            <a href="#pricing" className="transition-colors hover:text-white hover:underline underline-offset-8 whitespace-nowrap shrink-0">
              ค่าบริการ
            </a>
            <a href="#repair" className="transition-colors hover:text-white hover:underline underline-offset-8 whitespace-nowrap shrink-0">
              แจ้งซ่อม
            </a>
            <a href="#track" className="transition-colors hover:text-white hover:underline underline-offset-8 whitespace-nowrap shrink-0">
              ติดตามสถานะ
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => (user ? setProfileOpen(true) : setAuthModalMode('login'))}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              {user ? 'บัญชีของฉัน' : 'เข้าสู่ระบบ'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="เปิดเมนูนำทาง"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-900 hover:text-white md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="border-t border-slate-800 bg-slate-950 px-4 py-3 md:hidden" aria-label="เมนูมือถือ">
            <div className="flex flex-col gap-1 text-sm font-medium text-slate-300">
              <a href="#services" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-900 hover:text-white">
                บริการ
              </a>
              <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-900 hover:text-white">
                ค่าบริการ
              </a>
              <a href="#repair" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-900 hover:text-white">
                แจ้งซ่อม
              </a>
              <a href="#track" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2.5 hover:bg-slate-900 hover:text-white">
                ติดตามสถานะ
              </a>
            </div>
          </nav>
        )}
      </header>

      <main id="top">
        {config.maintenanceMode && (
          <div className="border-b border-amber-700/60 bg-amber-950/60">
            <div className="mx-auto max-w-6xl px-4 py-3 text-sm text-amber-200 sm:px-6 lg:px-8">
              ขณะนี้ศูนย์บริการอยู่ระหว่างปรับปรุงระบบ การส่งคำขอแจ้งซ่อมใหม่อาจไม่สามารถดำเนินการได้ชั่วคราว
            </div>
          </div>
        )}

        {liveNotice && (
          <div role="status" className="border-b border-sky-800 bg-sky-950/70">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5 text-sm text-sky-100 sm:px-6 lg:px-8">
              <span>
                {liveNotice}{' '}
                <a href="#track" className="font-semibold text-sky-300 underline underline-offset-4 hover:text-white">
                  ดูรายการล่าสุด
                </a>
              </span>
              <button
                type="button"
                onClick={() => setLiveNotice(null)}
                aria-label="ปิดการแจ้งเตือน"
                className="text-sky-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Hero Section: Two-column balanced split */}
        <section className="border-b border-slate-800 bg-slate-950">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
            <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="flex flex-col justify-center lg:col-span-6">
                <p className="text-sm font-medium text-sky-400">
                  ศูนย์บริการคอมพิวเตอร์และโน้ตบุ๊ก · {config.openingHours}
                </p>
                <h1
                  className="mt-4 font-display font-bold tracking-tight text-white"
                  style={{fontSize: 'clamp(2.25rem, 3.8vw, 3.5rem)', lineHeight: 1.15}}
                >
                  รับซ่อมคอมพิวเตอร์ โน้ตบุ๊ก และอัปเกรดครบวงจร
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-400">
                  แจ้งอาการเสียออนไลน์ ตรวจสอบอัตราค่าบริการชัดเจนก่อนตัดสินใจ ติดตามความคืบหน้าได้ทุกขั้นตอน
                  พร้อมบริการรับ-ส่งเครื่องถึงที่อยู่และรับประกันงานซ่อมทุกเครื่อง
                </p>
                <div className="mt-8 flex flex-wrap items-center gap-5">
                  <a
                    href="#repair"
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                  >
                    <span>แจ้งซ่อมทันที</span>
                    <ArrowRight className="h-4 w-4" />
                  </a>
                  <a
                    href="#pricing"
                    className="text-sm font-semibold text-slate-300 underline decoration-slate-600 underline-offset-4 transition-colors hover:text-white hover:decoration-white whitespace-nowrap"
                  >
                    ดูรายละเอียดค่าบริการ
                  </a>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900 lg:col-span-6">
                <ResilientImage
                  src={IMG_HERO}
                  alt="โต๊ะปฏิบัติการตรวจเช็กและซ่อมคอมพิวเตอร์ โน้ตบุ๊ก และเมนบอร์ด"
                  className="h-64 w-full object-cover sm:h-80 lg:h-full"
                  fallbackLabel="พื้นที่ตรวจเช็กและซ่อมคอมพิวเตอร์"
                  dark
                />
              </div>
            </div>

            {/* Full-width 4-column proof strip */}
            <div className="mt-12 grid grid-cols-2 gap-6 border-t border-slate-800 pt-8 lg:mt-16 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-slate-800">
              <div className="lg:pr-8">
                <div className="font-display text-2xl font-bold tracking-tight text-white tabular-nums">
                  24 ชม.
                </div>
                <p className="mt-1 text-sm text-slate-400">ระยะเวลาตรวจเช็กและแจ้งประเมินราคาเบื้องต้น</p>
              </div>
              <div className="lg:px-8">
                <div className="font-display text-2xl font-bold tracking-tight text-white tabular-nums">
                  90 วัน
                </div>
                <p className="mt-1 text-sm text-slate-400">รับประกันงานซ่อมและอะไหล่ที่เปลี่ยนจากศูนย์</p>
              </div>
              <div className="lg:px-8">
                <div className="font-display text-2xl font-bold tracking-tight text-white tabular-nums">
                  โปร่งใส
                </div>
                <p className="mt-1 text-sm text-slate-400">แจ้งยอดค่าใช้จ่ายให้ยืนยันก่อนเริ่มดำเนินการทุกครั้ง</p>
              </div>
              <div className="lg:pl-8">
                <div className="font-display text-2xl font-bold tracking-tight text-white tabular-nums">
                  2 ช่องทาง
                </div>
                <p className="mt-1 text-sm text-slate-400">รองรับโอนผ่านธนาคารและเก็บเงินปลายทาง</p>
              </div>
            </div>
          </div>
        </section>

        {/* Services Section: Asymmetric editorial layout */}
        <section id="services" className="scroll-mt-16 border-b border-slate-800 bg-[#0B1120] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                ขอบเขตบริการดูแลคอมพิวเตอร์
              </h2>
              <p className="mt-3 text-base leading-relaxed text-slate-400">
                ครอบคลุมตั้งแต่การตรวจวิเคราะห์อาการ ซ่อมระดับวงจร ไปจนถึงการอัปเกรดเพิ่มความเร็วสำหรับเครื่องใช้งานทั่วไปและเครื่องทำงานเฉพาะทาง
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <article className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-7">
                <div className="aspect-16/10 w-full overflow-hidden bg-slate-900">
                  <ResilientImage
                    src={IMG_MOBO}
                    alt="การตรวจซ่อมเมนบอร์ดและวงจรคอมพิวเตอร์ด้วยเครื่องมือวัดความแม่นยำ"
                    className="h-full w-full object-cover"
                    fallbackLabel="ซ่อมฮาร์ดแวร์และเมนบอร์ด"
                    dark
                  />
                </div>
                <div className="p-6 sm:p-8">
                  <h3 className="text-lg font-semibold text-white">01. ซ่อมฮาร์ดแวร์และเมนบอร์ด</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    แก้ไขปัญหาเครื่องเปิดไม่ติด ไฟไม่เข้า วงจรลัดวงจร การ์ดจอภาพดับ หรือพาวเวอร์ซัพพลายจ่ายไฟไม่เสถียร
                    พร้อมทดสอบการทำงานต่อเนื่องก่อนส่งมอบ
                  </p>
                </div>
              </article>

              <article className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-5">
                <div className="aspect-4/3 w-full overflow-hidden bg-slate-900">
                  <ResilientImage
                    src={IMG_LAPTOP}
                    alt="โน้ตบุ๊กอะลูมิเนียมพร้อมชุดเครื่องมือซ่อมบำรุง"
                    className="h-full w-full object-cover"
                    fallbackLabel="ซ่อมและเปลี่ยนอะไหล่โน้ตบุ๊ก"
                    dark
                  />
                </div>
                <div className="flex flex-1 flex-col justify-center p-6 sm:p-8">
                  <h3 className="text-lg font-semibold text-white">02. ซ่อมและเปลี่ยนอะไหล่โน้ตบุ๊ก</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    เปลี่ยนหน้าจอแตก จอเป็นเส้น เปลี่ยนแบตเตอรี่เสื่อม คีย์บอร์ดกดไม่ติด และซ่อมบานพับจอ
                    รองรับโน้ตบุ๊กชั้นนำทุกรุ่น
                  </p>
                </div>
              </article>

              <article className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8 lg:col-span-5">
                <div>
                  <h3 className="text-lg font-semibold text-white">03. ลงระบบปฏิบัติการและกู้ข้อมูล</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    ติดตั้ง Windows, macOS หรือ Linux พร้อมไดรเวอร์ครบชุด กำจัดไวรัสและมัลแวร์ที่ทำให้เครื่องช้า
                    รวมถึงบริการกู้ไฟล์สำคัญจากฮาร์ดดิสก์และ SSD อย่างรัดกุม
                  </p>
                </div>
                <div className="mt-8 border-t border-slate-800 pt-5 text-sm text-slate-400">
                  <div className="flex items-center justify-between py-1.5">
                    <span>ติดตั้งระบบและไดรเวอร์</span>
                    <span className="font-mono tabular-nums text-white">เริ่มต้น 500 ฿</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span>กำจัดไวรัสและปรับความเร็ว</span>
                    <span className="font-mono tabular-nums text-white">เริ่มต้น 450 ฿</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span>กู้ข้อมูลจากไดรฟ์</span>
                    <span className="font-mono tabular-nums text-white">เริ่มต้น 1,200 ฿</span>
                  </div>
                </div>
              </article>

              <article className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-7">
                <div className="grid h-full grid-cols-1 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <ResilientImage
                      src={IMG_UPGRADE}
                      alt="อุปกรณ์อัปเกรด SSD M.2 และหน่วยความจำ RAM"
                      className="h-56 w-full object-cover sm:h-full"
                      fallbackLabel="อัปเกรด SSD แรม และทำความสะอาด"
                      dark
                    />
                  </div>
                  <div className="flex flex-col justify-center p-6 sm:col-span-6 sm:p-8">
                    <h3 className="text-lg font-semibold text-white">04. อัปเกรดและทำความสะอาดเครื่อง</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      เพิ่มความจุและโคลนข้อมูลสู่ SSD NVMe เพิ่มแรมสำหรับการทำงานหลายโปรแกรม
                      พร้อมเป่าฝุ่นภายในและเปลี่ยนซิลิโคนระบายความร้อนเพื่อยืดอายุการใช้งาน
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Pricing Table */}
        <section id="pricing" className="scroll-mt-16 border-b border-slate-800 bg-slate-950 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-xl">
                <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                  รายละเอียดอัตราค่าบริการ
                </h2>
                <p className="mt-3 text-base text-slate-400">
                  ราคามาตรฐานเบื้องต้น (ไม่รวมค่าอะไหล่เปลี่ยนในกรณีที่ต้องสั่งซื้อเพิ่ม) สามารถกดเลือกบริการเพื่อส่งต่อเข้าสู่แบบฟอร์มแจ้งซ่อมได้ทันที
                </p>
              </div>
              <div className="flex flex-wrap gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1" role="tablist" aria-label="กรองหมวดหมู่บริการ">
                {(Object.keys(SERVICE_CATEGORY_LABELS) as (ServiceCategory | 'all')[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      categoryFilter === cat
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {SERVICE_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-10 overflow-x-auto border-t border-slate-800">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                    <th className="py-3.5 pr-6">รายการบริการ</th>
                    <th className="py-3.5 pr-6">รายละเอียด</th>
                    <th className="py-3.5 pr-6 whitespace-nowrap">ระยะเวลาโดยประมาณ</th>
                    <th className="py-3.5 pr-6 text-right whitespace-nowrap">ค่าบริการ</th>
                    <th className="py-3.5 text-right whitespace-nowrap">ดำเนินการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {loadingServices ? (
                    Array.from({length: 4}).map((_, idx) => (
                      <tr key={idx}>
                        <td colSpan={5} className="py-5">
                          <div className="h-4 w-2/3 animate-pulse rounded bg-slate-900" />
                        </td>
                      </tr>
                    ))
                  ) : filteredServices.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        ไม่พบรายการบริการในหมวดหมู่นี้
                      </td>
                    </tr>
                  ) : (
                    filteredServices.map((srv) => {
                      const isPicked = selectedServiceIds.includes(srv.id);
                      return (
                        <tr key={srv.id} className="transition-colors hover:bg-slate-900/60">
                          <td className="py-4 pr-6 align-top">
                            <div className="font-medium text-white">{srv.name}</div>
                            <div className="mt-0.5 text-xs text-slate-400">
                              {SERVICE_CATEGORY_LABELS[srv.category]}
                            </div>
                          </td>
                          <td className="py-4 pr-6 align-top text-slate-300">{srv.description}</td>
                          <td className="py-4 pr-6 align-top text-slate-400 whitespace-nowrap">
                            {srv.estimatedTime}
                          </td>
                          <td className="py-4 pr-6 align-top text-right font-mono font-semibold text-white tabular-nums whitespace-nowrap">
                            {formatThb(srv.price)} ฿
                          </td>
                          <td className="py-4 align-top text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handlePickServiceFromTable(srv.id)}
                              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                                isPicked
                                  ? 'bg-blue-600 text-white'
                                  : 'border border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500 hover:text-white'
                              }`}
                            >
                              {isPicked && <Check className="h-3.5 w-3.5" />}
                              {isPicked ? 'เลือกแล้ว' : 'เลือกบริการนี้'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Repair Request Section */}
        <section id="repair" className="scroll-mt-16 border-b border-slate-800 bg-[#0B1120] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                  แจ้งซ่อมคอมพิวเตอร์
                </h2>
                <p className="mt-3 text-base leading-relaxed text-slate-400">
                  ระบุรุ่นอุปกรณ์ อาการเสีย และที่อยู่ติดต่อ ระบบจะสร้างรหัสติดตามงานให้ทันทีเพื่อให้คุณตรวจสอบสถานะและชำระเงินได้สะดวก
                </p>

                <dl className="mt-8 space-y-4 border-t border-slate-800 pt-6 text-sm">
                  <div>
                    <dt className="font-medium text-white">ที่ตั้งศูนย์บริการ</dt>
                    <dd className="mt-1 text-slate-400">{config.shopAddress}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-white">โทรศัพท์สอบถาม</dt>
                    <dd className="mt-1 font-mono text-slate-200 tabular-nums">{config.contactPhone}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-white">เวลาทำการ</dt>
                    <dd className="mt-1 text-slate-400">{config.openingHours}</dd>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-8">
                {!user ? (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8 sm:p-10">
                    <h3 className="text-xl font-semibold text-white">
                      เข้าสู่ระบบสมาชิกเพื่อเริ่มแจ้งซ่อม
                    </h3>
                    <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-400">
                      สมัครสมาชิกหรือเข้าสู่ระบบเพื่อบันทึกข้อมูลที่อยู่ ส่งรายการแจ้งซ่อม ติดตามความคืบหน้า และเลือกช่องทางชำระเงินออนไลน์
                    </p>
                    <div className="mt-6 flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('login')}
                        className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
                      >
                        เข้าสู่ระบบสมาชิก
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthModalMode('register')}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
                      >
                        สมัครสมาชิกใหม่
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleRepairSubmit} className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-4">
                      <h3 className="text-lg font-semibold text-white">แบบฟอร์มแจ้งซ่อมออนไลน์</h3>
                      <span className="text-sm text-slate-400">ผู้แจ้ง: {user.fullName}</span>
                    </div>

                    <div className="mt-6 space-y-5">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="device-type" className="block text-sm font-medium text-slate-300">
                            ประเภทอุปกรณ์
                          </label>
                          <select
                            id="device-type"
                            value={deviceType}
                            onChange={(e) => setDeviceType(e.target.value)}
                            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          >
                            {DEVICE_TYPES.map((dt) => (
                              <option key={dt} value={dt}>
                                {dt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="device-model" className="block text-sm font-medium text-slate-300">
                            ยี่ห้อ / รุ่นอุปกรณ์
                          </label>
                          <input
                            id="device-model"
                            type="text"
                            required
                            value={deviceBrandModel}
                            onChange={(e) => setDeviceBrandModel(e.target.value)}
                            placeholder="เช่น Dell XPS 15 หรือ PC ประกอบ"
                            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          />
                        </div>
                      </div>

                      <div>
                        <p className="text-sm font-medium text-slate-300">
                          เลือกบริการที่ต้องการ (เลือกได้มากกว่า 1 รายการ)
                        </p>
                        <div className="mt-2 grid max-h-56 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/60 p-3 sm:grid-cols-2">
                          {services.map((srv) => {
                            const checked = selectedServiceIds.includes(srv.id);
                            return (
                              <label
                                key={srv.id}
                                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm transition-colors ${
                                  checked
                                    ? 'border-blue-500 bg-blue-950/60 text-white'
                                    : 'border-transparent hover:bg-slate-900 text-slate-300'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleService(srv.id)}
                                  className="mt-1 h-4 w-4 rounded border-slate-600 bg-slate-900 text-blue-500 focus:ring-blue-500"
                                />
                                <span className="flex-1 leading-snug">
                                  <span className="block font-medium">{srv.name}</span>
                                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                                    {formatThb(srv.price)} บาท
                                  </span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <p className="mt-2 text-xs text-slate-400">
                          หากไม่แน่ใจอาการเสีย สามารถเว้นว่างได้ ระบบจะตั้งค่าเริ่มต้นเป็นบริการตรวจเช็กและประเมินราคา (200 บาท)
                        </p>
                      </div>

                      <div>
                        <label htmlFor="issue-desc" className="block text-sm font-medium text-slate-300">
                          อาการเสีย / รายละเอียดเพิ่มเติม
                        </label>
                        <textarea
                          id="issue-desc"
                          required
                          rows={3}
                          value={issueDescription}
                          onChange={(e) => setIssueDescription(e.target.value)}
                          placeholder="อธิบายอาการที่พบ เช่น เปิดเครื่องแล้วภาพไม่ขึ้น มีเสียงพัดลมดัง หรือหน้าจอแตก"
                          className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                      </div>

                      <div>
                        <p className="text-sm font-medium text-slate-300">รูปแบบการรับ-ส่งเครื่อง</p>
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={() => setDeliveryMode('dropoff')}
                            className={`rounded-lg border px-4 py-2.5 text-left text-sm transition-colors ${
                              deliveryMode === 'dropoff'
                                ? 'border-blue-500 bg-blue-950/60 font-medium text-white'
                                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            นำเครื่องมาส่งเองที่ศูนย์บริการ
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeliveryMode('pickup')}
                            className={`rounded-lg border px-4 py-2.5 text-left text-sm transition-colors ${
                              deliveryMode === 'pickup'
                                ? 'border-blue-500 bg-blue-950/60 font-medium text-white'
                                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            บริการรับ-ส่งเครื่องตามที่อยู่
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <label htmlFor="repair-address" className="block text-sm font-medium text-slate-300">
                            ที่อยู่สำหรับติดต่อ / รับ-ส่งเครื่อง
                          </label>
                          <input
                            id="repair-address"
                            type="text"
                            required
                            value={repairAddress}
                            onChange={(e) => setRepairAddress(e.target.value)}
                            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          />
                        </div>
                        <div>
                          <label htmlFor="repair-phone" className="block text-sm font-medium text-slate-300">
                            เบอร์โทรศัพท์
                          </label>
                          <input
                            id="repair-phone"
                            type="tel"
                            required
                            value={repairPhone}
                            onChange={(e) => setRepairPhone(e.target.value)}
                            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          />
                        </div>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs text-slate-400">
                        <input
                          type="checkbox"
                          checked={saveAddress}
                          onChange={(e) => setSaveAddress(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-blue-500 focus:ring-blue-500"
                        />
                        บันทึกที่อยู่และเบอร์โทรนี้เป็นค่าเริ่มต้นในบัญชีของฉัน
                      </label>

                      {repairError && (
                        <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/60 px-4 py-3 text-sm text-rose-300">
                          {repairError}
                        </p>
                      )}

                      {repairSuccessCode && (
                        <div className="rounded-lg border border-emerald-800 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-200">
                          ส่งคำขอแจ้งซ่อมเรียบร้อยแล้ว รหัสงานของคุณคือ{' '}
                          <span className="font-mono font-semibold text-white">{repairSuccessCode}</span> ·{' '}
                          <a href="#track" className="font-semibold text-emerald-300 underline underline-offset-2 hover:text-white">
                            ดูสถานะและชำระเงิน
                          </a>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-5">
                        <div>
                          <span className="block text-xs text-slate-400">ค่าบริการประเมินเบื้องต้น</span>
                          <span className="font-mono text-xl font-bold text-white tabular-nums">
                            {formatThb(estimatedTotal > 0 ? estimatedTotal : 200)} บาท
                          </span>
                        </div>
                        <button
                          type="submit"
                          disabled={repairSubmitting || config.maintenanceMode}
                          className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap"
                        >
                          {repairSubmitting ? 'กำลังส่งคำขอ...' : 'ยืนยันการแจ้งซ่อม'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Track Status & Member Tickets */}
        <section id="track" className="scroll-mt-16 bg-slate-950 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                ติดตามสถานะและชำระเงิน
              </h2>
              <p className="mt-3 text-base text-slate-400">
                ตรวจสอบความคืบหน้าของรายการซ่อม แก้ไขข้อมูลที่อยู่จัดส่ง และดำเนินการชำระค่าบริการ
              </p>
            </div>

            {user ? (
              <div className="mt-10">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <h3 className="text-base font-semibold text-white">
                    รายการแจ้งซ่อมของคุณ ({tickets.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => void loadMemberTickets()}
                    className="text-sm font-medium text-sky-400 hover:text-sky-300 hover:underline underline-offset-4"
                  >
                    รีเฟรชข้อมูล
                  </button>
                </div>

                {loadingTickets ? (
                  <div className="space-y-4 py-8">
                    <div className="h-24 animate-pulse rounded-xl bg-slate-900" />
                    <div className="h-24 animate-pulse rounded-xl bg-slate-900" />
                  </div>
                ) : tickets.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-sm text-slate-400">คุณยังไม่มีรายการแจ้งซ่อมในระบบ</p>
                    <a
                      href="#repair"
                      className="mt-4 inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
                    >
                      แจ้งซ่อมรายการแรก
                    </a>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800">
                    {tickets.map((ticket) => {
                      const canEditAddress = ticket.status !== 'delivered' && ticket.status !== 'cancelled';
                      const canPay =
                        ticket.status !== 'cancelled' &&
                        (ticket.paymentStatus === 'unpaid' || ticket.paymentStatus === 'rejected');

                      return (
                        <article key={ticket.id} className="py-8">
                          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                            <div>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                                <span className="font-mono font-semibold text-white">{ticket.ticketCode}</span>
                                <span aria-hidden="true">·</span>
                                <span>แจ้งเมื่อ {formatDateTime(ticket.createdAt)}</span>
                                <span aria-hidden="true">·</span>
                                <span className={`font-medium ${CUSTOMER_STATUS_TEXT_COLOR[ticket.status]}`}>
                                  {CUSTOMER_STATUS_LABELS[ticket.status]}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-slate-200">
                                  {PAYMENT_STATUS_LABELS[ticket.paymentStatus]}
                                  {ticket.paymentMethod ? ` (${PAYMENT_METHOD_LABELS[ticket.paymentMethod]})` : ''}
                                </span>
                              </div>
                              <h4 className="mt-2 text-lg font-semibold text-white">
                                {ticket.deviceBrandModel}{' '}
                                <span className="text-sm font-normal text-slate-400">/ {ticket.deviceType}</span>
                              </h4>
                              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">{ticket.issueDescription}</p>
                            </div>

                            <div className="flex flex-col items-start gap-2 sm:items-end shrink-0">
                              <div className="text-right">
                                <span className="block text-xs text-slate-400">ยอดรวมสุทธิ</span>
                                <span className="font-mono text-xl font-bold text-white tabular-nums">
                                  {formatThb(ticket.totalAmount)} บาท
                                </span>
                              </div>
                              {canPay && (
                                <button
                                  type="button"
                                  onClick={() => setPaymentTicket(ticket)}
                                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
                                >
                                  ชำระเงิน
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="mt-6">
                            <RepairStatusStepper status={ticket.status} />
                          </div>

                          <div className="mt-6 grid grid-cols-1 gap-6 text-sm text-slate-400 md:grid-cols-2">
                            <div>
                              <p className="font-medium text-white">รายละเอียดบริการและหมายเหตุ</p>
                              <ul className="mt-1.5 space-y-1">
                                {ticket.selectedServices.map((s) => (
                                  <li key={s.serviceId} className="flex justify-between gap-4">
                                    <span>{s.name}</span>
                                    <span className="font-mono tabular-nums text-slate-200">{formatThb(s.price)} ฿</span>
                                  </li>
                                ))}
                                {ticket.extraCharges.map((c, idx) => (
                                  <li key={`${c.description}-${idx}`} className="flex justify-between gap-4">
                                    <span>{c.description} (เพิ่มเติม)</span>
                                    <span className="font-mono tabular-nums text-slate-200">{formatThb(c.amount)} ฿</span>
                                  </li>
                                ))}
                              </ul>
                              {ticket.statusNote && (
                                <p className="mt-3 text-slate-300">
                                  <span className="font-medium text-white">อัปเดตล่าสุด: </span>
                                  {ticket.statusNote}
                                </p>
                              )}
                            </div>

                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-medium text-white">
                                  ข้อมูลที่อยู่ ({ticket.deliveryMode === 'pickup' ? 'รับ-ส่งตามที่อยู่' : 'นำส่งที่ศูนย์'})
                                </p>
                                {canEditAddress && editingAddressId !== ticket.id && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingAddressId(ticket.id);
                                      setEditAddressText(ticket.address);
                                      setEditPhoneText(ticket.memberPhone);
                                    }}
                                    className="text-xs font-medium text-sky-400 hover:text-sky-300 hover:underline underline-offset-4"
                                  >
                                    แก้ไขที่อยู่
                                  </button>
                                )}
                              </div>

                              {editingAddressId === ticket.id ? (
                                <div className="mt-2 space-y-2.5">
                                  <textarea
                                    rows={2}
                                    value={editAddressText}
                                    onChange={(e) => setEditAddressText(e.target.value)}
                                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                                  />
                                  <input
                                    type="tel"
                                    value={editPhoneText}
                                    onChange={(e) => setEditPhoneText(e.target.value)}
                                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                                  />
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      disabled={savingTicketAddress}
                                      onClick={() => void handleSaveTicketAddress(ticket.id)}
                                      className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-60"
                                    >
                                      {savingTicketAddress ? 'กำลังบันทึก...' : 'บันทึกที่อยู่'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingAddressId(null)}
                                      className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-900 hover:text-white"
                                    >
                                      ยกเลิก
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <p className="mt-1.5 text-slate-300">{ticket.address}</p>
                                  <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
                                    โทร: {ticket.memberPhone}
                                  </p>
                                </>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-10 rounded-xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
                <form onSubmit={handlePublicTrack} className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
                  <div className="md:col-span-5">
                    <label htmlFor="track-code" className="block text-sm font-medium text-slate-300">
                      รหัสงานซ่อม
                    </label>
                    <input
                      id="track-code"
                      type="text"
                      required
                      value={trackCode}
                      onChange={(e) => setTrackCode(e.target.value)}
                      placeholder="เช่น CF-2026-0001"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-white placeholder:font-sans placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label htmlFor="track-phone4" className="block text-sm font-medium text-slate-300">
                      เลขท้ายเบอร์โทร 4 หลัก
                    </label>
                    <input
                      id="track-phone4"
                      type="text"
                      required
                      maxLength={4}
                      value={trackPhone4}
                      onChange={(e) => setTrackPhone4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="เช่น 9045"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-white placeholder:font-sans placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <button
                      type="submit"
                      disabled={trackLoading}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap"
                    >
                      <Search className="h-4 w-4" />
                      {trackLoading ? 'กำลังค้นหา...' : 'ตรวจสอบสถานะ'}
                    </button>
                  </div>
                </form>

                {trackError && (
                  <p role="alert" className="mt-4 text-sm text-rose-400">
                    {trackError}
                  </p>
                )}

                {trackResult && (
                  <div className="mt-6 border-t border-slate-800 pt-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-mono text-sm font-semibold text-white">{trackResult.ticketCode}</span>
                        <span className="mx-2 text-slate-500">·</span>
                        <span className="text-base font-semibold text-white">{trackResult.deviceBrandModel}</span>
                      </div>
                      <span className="font-mono text-base font-semibold text-sky-400 tabular-nums">
                        {formatThb(trackResult.totalAmount)} บาท ({PAYMENT_STATUS_LABELS[trackResult.paymentStatus]})
                      </span>
                    </div>
                    <div className="mt-5">
                      <RepairStatusStepper status={trackResult.status} />
                    </div>
                    {trackResult.statusNote && (
                      <p className="mt-4 text-sm text-slate-300">
                        <span className="font-medium text-white">หมายเหตุล่าสุด: </span>
                        {trackResult.statusNote}
                      </p>
                    )}
                  </div>
                )}

                <p className="mt-5 text-xs text-slate-400">
                  ต้องการดูประวัติทั้งหมดหรือชำระเงิน?{' '}
                  <button
                    type="button"
                    onClick={() => setAuthModalMode('login')}
                    className="font-medium text-sky-400 hover:text-sky-300 hover:underline underline-offset-4"
                  >
                    เข้าสู่ระบบสมาชิก
                  </button>
                </p>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800 bg-[#0B1120]">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-4 py-10 text-sm text-slate-400 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <div className="font-display text-base font-bold text-white">{config.siteName}</div>
            <p className="mt-1 text-xs text-slate-400">{config.shopAddress}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
            <span className="font-mono tabular-nums">{config.contactPhone}</span>
            <span aria-hidden="true">·</span>
            <span>{config.contactEmail}</span>
            <span aria-hidden="true">·</span>
            <span>© {new Date().getFullYear()} {config.siteName}</span>
          </div>
        </div>
      </footer>

      {/* Auth Modal */}
      {authModalMode && (
        <AuthModal
          mode={authModalMode}
          registrationOpen={config.registrationOpen}
          onClose={() => setAuthModalMode(null)}
          onSwitchMode={(next) => setAuthModalMode(next)}
          onSuccess={(authedUser) => {
            setUser(authedUser);
            setAuthModalMode(null);
          }}
        />
      )}

      {/* Payment Modal */}
      {paymentTicket && (
        <PaymentModal
          ticket={paymentTicket}
          bankAccount={config.bankAccount}
          onClose={() => setPaymentTicket(null)}
          onSuccess={(updatedTicket) => {
            setTickets((prev) => prev.map((t) => (t.id === updatedTicket.id ? updatedTicket : t)));
            setPaymentTicket(null);
          }}
        />
      )}

      {/* Member Profile Modal */}
      {profileOpen && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h2 id="profile-modal-title" className="text-lg font-semibold text-white">
                  บัญชีสมาชิกของฉัน
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                aria-label="ปิดหน้าต่างบัญชี"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-900 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              <div>
                <label htmlFor="prof-name" className="block text-sm font-medium text-slate-300">
                  ชื่อ-นามสกุล
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-phone" className="block text-sm font-medium text-slate-300">
                  เบอร์โทรศัพท์
                </label>
                <input
                  id="prof-phone"
                  type="tel"
                  required
                  value={profPhone}
                  onChange={(e) => setProfPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-address" className="block text-sm font-medium text-slate-300">
                  ที่อยู่เริ่มต้น
                </label>
                <textarea
                  id="prof-address"
                  rows={3}
                  required
                  value={profAddress}
                  onChange={(e) => setProfAddress(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              {profMsg && <p className="text-sm text-sky-400">{profMsg}</p>}
              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="rounded-lg border border-rose-800/80 px-4 py-2 text-sm font-medium text-rose-300 hover:bg-rose-950/60"
                >
                  ออกจากระบบ
                </button>
                <button
                  type="submit"
                  disabled={profSaving}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  {profSaving ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
