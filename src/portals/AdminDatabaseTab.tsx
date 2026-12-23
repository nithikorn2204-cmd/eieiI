import {Check, Copy, Database, Download, ExternalLink, RefreshCw, Sparkles} from 'lucide-react';
import {type FormEvent, useEffect, useMemo, useState} from 'react';
import {useFirebase} from '../components/FirebaseProvider.tsx';
import {toSafeHttpUrl} from '../lib/api.ts';
import {
  saveSettingsAsAdmin,
  seedInitialFirestoreData,
} from '../lib/firestoreStore.ts';
import type {
  AuditLog,
  PaymentRecord,
  PublicUser,
  RepairTicket,
  ServiceItem,
  SystemSettings,
} from '../types.ts';

interface AdminDatabaseTabProps {
  users: PublicUser[];
  repairs: RepairTicket[];
  payments: PaymentRecord[];
  services: ServiceItem[];
  settings: SystemSettings;
  auditLogs: AuditLog[];
  adminEmail: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export function AdminDatabaseTab({
  users,
  repairs,
  payments,
  services,
  settings,
  auditLogs,
  adminEmail,
  onNotify,
}: AdminDatabaseTabProps) {
  const {user: fbUser, firebaseProjectId, firebaseDatabaseId} = useFirebase();

  const [seeding, setSeeding] = useState(false);
  const [activeCollection, setActiveCollection] = useState('repairs');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [githubRepoUrl, setGithubRepoUrl] = useState(settings.githubRepoUrl);
  const [githubPagesUrl, setGithubPagesUrl] = useState(settings.githubPagesUrl);
  const [savingGithub, setSavingGithub] = useState(false);

  useEffect(() => {
    setGithubRepoUrl(settings.githubRepoUrl);
    setGithubPagesUrl(settings.githubPagesUrl);
  }, [settings]);

  // Live collections fed directly from Firestore onSnapshot subscriptions in AdminApp
  const collections = useMemo(
    () => [
      {name: 'users', count: users.length, records: users},
      {name: 'repairs', count: repairs.length, records: repairs},
      {name: 'payments', count: payments.length, records: payments},
      {name: 'services', count: services.length, records: services},
      {name: 'settings', count: 1, records: [{id: 'main', ...settings}]},
      {name: 'auditLogs', count: auditLogs.length, records: auditLogs},
    ],
    [users, repairs, payments, services, settings, auditLogs],
  );

  async function handleSeedDatabase() {
    if (!fbUser) return;
    setSeeding(true);
    try {
      const res = await seedInitialFirestoreData(fbUser);
      onNotify(
        'ok',
        res.created > 0
          ? `สร้างข้อมูลเริ่มต้น ${res.created} รายการลง Firestore (${firebaseDatabaseId}) เรียบร้อยแล้ว`
          : `ข้อมูลเริ่มต้นทั้ง 6 collections มีอยู่ใน ${firebaseDatabaseId} ครบแล้ว`,
      );
    } catch {
      onNotify('err', 'ไม่สามารถสร้างข้อมูลเริ่มต้นลง Firestore ได้');
    } finally {
      setSeeding(false);
    }
  }

  function handleExportJson() {
    const payload = {
      projectId: firebaseProjectId,
      databaseId: firebaseDatabaseId,
      exportedAt: new Date().toISOString(),
      collections,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${firebaseDatabaseId}-firestore-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('ok', `ดาวน์โหลดไฟล์สำรองฐานข้อมูล ${firebaseDatabaseId} เรียบร้อย`);
  }

  async function handleSaveGithub(e: FormEvent) {
    e.preventDefault();
    setSavingGithub(true);
    try {
      await saveSettingsAsAdmin({...settings, githubRepoUrl, githubPagesUrl}, adminEmail);
      onNotify('ok', 'บันทึกลิงก์ GitHub ลง Firestore เรียบร้อย');
    } catch {
      onNotify('err', 'ไม่สามารถบันทึกลิงก์ GitHub ได้');
    } finally {
      setSavingGithub(false);
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('err', 'ไม่สามารถคัดลอกข้อความได้');
    }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const portalLinks = [
    {
      key: 'customer',
      label: 'หน้าเว็บไซต์ผู้ใช้ (ลูกค้า)',
      desc: 'เชื่อมต่อ Firestore แบบเรียลไทม์ อ่านบริการ แจ้งซ่อม ติดตามสถานะ และแจ้งชำระเงิน',
      path: '/',
      url: `${origin}/`,
    },
    {
      key: 'technician',
      label: 'หน้าเว็บไซต์ช่างซ่อม',
      desc: 'รับงานซ่อม อัปเดตสถานะ และรับการแจ้งเตือนสดผ่าน onSnapshot',
      path: '/technician',
      url: `${origin}/technician`,
    },
    {
      key: 'admin',
      label: 'หน้าเว็บไซต์แอดมิน',
      desc: `ศูนย์ควบคุมระบบและฐานข้อมูล Firebase Firestore (${firebaseDatabaseId})`,
      path: '/admin',
      url: `${origin}/admin`,
    },
  ];

  const safeRepoHref = toSafeHttpUrl(settings.githubRepoUrl);
  const safePagesHref = toSafeHttpUrl(settings.githubPagesUrl);
  const currentCollection = collections.find((c) => c.name === activeCollection);

  return (
    <div className="space-y-6">
      {/* Live Firestore Connection & One-Click Seed */}
      <section className="rounded-xl border border-blue-500/30 bg-slate-900/80 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600/20 text-sky-400">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Firebase Firestore เรียลไทม์ ·{' '}
                <span className="font-mono text-sky-400">{firebaseDatabaseId}</span>
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                โปรเจกต์ <span className="font-mono text-slate-200">{firebaseProjectId}</span> ·
                ทุกหน้าเว็บอ่านและเขียนข้อมูลตรงเข้าสู่ Firestore ด้วย <span className="font-mono text-slate-200">onSnapshot</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedDatabase()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {seeding ? 'กำลังสร้างข้อมูลเริ่มต้น...' : 'สร้างข้อมูลเริ่มต้น (6 Collections)'}
          </button>
        </div>
      </section>

      {/* Portal Links */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <h2 className="text-base font-semibold text-white">ลิงก์หน้าเว็บแยกตามบทบาท</h2>
        <div className="mt-4 divide-y divide-slate-800">
          {portalLinks.map((item) => (
            <div key={item.key} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-semibold text-white">{item.label}</div>
                <p className="mt-0.5 text-xs text-slate-400">{item.desc}</p>
                <div className="mt-1 break-all font-mono text-xs text-sky-400">{item.url}</div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyText(item.key, item.url)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  {copiedKey === item.key ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === item.key ? 'คัดลอกแล้ว' : 'คัดลอก'}
                </button>
                <a
                  href={item.path}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  เปิดหน้าเว็บ
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* GitHub Links */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white">GitHub Repository และการเผยแพร่เว็บ</h2>
          <div className="flex gap-2">
            {safeRepoHref && (
              <a
                href={safeRepoHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                เปิด GitHub Repo
              </a>
            )}
            {safePagesHref && (
              <a
                href={safePagesHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-sky-300 hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                เปิดเว็บที่เผยแพร่
              </a>
            )}
          </div>
        </div>
        <form onSubmit={handleSaveGithub} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <input
            type="url"
            value={githubRepoUrl}
            onChange={(e) => setGithubRepoUrl(e.target.value)}
            placeholder="https://github.com/username/eiei-computer"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
          />
          <input
            type="url"
            value={githubPagesUrl}
            onChange={(e) => setGithubPagesUrl(e.target.value)}
            placeholder="https://your-host.up.railway.app"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
          />
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={savingGithub}
              className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
            >
              {savingGithub ? 'กำลังบันทึก...' : 'บันทึกลิงก์ GitHub'}
            </button>
          </div>
        </form>
      </section>

      {/* Live onSnapshot Firestore Inspector */}
      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              ข้อมูลสดจาก Firebase Firestore (<span className="font-mono text-sky-400">{firebaseDatabaseId}</span>)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              users · repairs · payments · services · settings · auditLogs
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <RefreshCw className="h-3.5 w-3.5" />
              ซิงก์สดอัตโนมัติ (onSnapshot)
            </span>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              ส่งออกไฟล์สำรอง
            </button>
          </div>
        </div>
        <div className="border-b border-slate-800 px-6 py-3">
          <div className="flex flex-wrap gap-1.5">
            {collections.map((col) => (
              <button
                key={col.name}
                type="button"
                onClick={() => setActiveCollection(col.name)}
                className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                  activeCollection === col.name
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {col.name} ({col.count})
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-[420px] overflow-auto bg-slate-950 p-5">
          <pre className="font-mono text-xs leading-relaxed text-slate-300">
            {currentCollection && currentCollection.count > 0
              ? JSON.stringify(currentCollection.records, null, 2)
              : 'ยังไม่มีข้อมูลในคอลเลกชันนี้ กดปุ่ม "สร้างข้อมูลเริ่มต้น (6 Collections)" ด้านบนได้เลยครับ'}
          </pre>
        </div>
      </section>
    </div>
  );
}
