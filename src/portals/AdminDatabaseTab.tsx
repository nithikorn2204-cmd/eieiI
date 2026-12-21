import {Check, Copy, Download, ExternalLink} from 'lucide-react';
import {type FormEvent, useCallback, useEffect, useState} from 'react';
import {ApiError, apiRequest, toSafeHttpUrl} from '../lib/api.ts';
import type {AdminDatabaseSnapshot, SystemSettings} from '../types.ts';

interface AdminDatabaseTabProps {
  settings: SystemSettings | null;
  onSettingsUpdated: (next: SystemSettings) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  refreshSignal: number;
}

export function AdminDatabaseTab({
  settings,
  onSettingsUpdated,
  onNotify,
  refreshSignal,
}: AdminDatabaseTabProps) {
  const [snapshot, setSnapshot] = useState<AdminDatabaseSnapshot | null>(null);
  const [activeCollection, setActiveCollection] = useState('repairs');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [githubRepoUrl, setGithubRepoUrl] = useState('');
  const [githubPagesUrl, setGithubPagesUrl] = useState('');
  const [savingGithub, setSavingGithub] = useState(false);

  useEffect(() => {
    if (settings) {
      setGithubRepoUrl(settings.githubRepoUrl);
      setGithubPagesUrl(settings.githubPagesUrl);
    }
  }, [settings]);

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await apiRequest<AdminDatabaseSnapshot>('/api/admin/database');
      setSnapshot(res);
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'ไม่สามารถโหลดข้อมูลฐานข้อมูล eiei ได้');
    }
  }, [onNotify]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot, refreshSignal]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const portalLinks = [
    {
      key: 'customer',
      label: 'หน้าเว็บไซต์ผู้ใช้ (ลูกค้า)',
      desc: 'สมัครสมาชิก เข้าสู่ระบบ ดูค่าบริการ แจ้งซ่อม ติดตามสถานะ และชำระเงิน (ไม่แสดงคำว่าช่าง/แอดมิน)',
      path: '/',
      url: `${origin}/`,
    },
    {
      key: 'technician',
      label: 'หน้าเว็บไซต์ช่างซ่อม (แยกหลังบ้าน)',
      desc: 'พอร์ทัลเฉพาะช่างซ่อมสำหรับเข้าสู่ระบบ รับงาน อัปเดตสถานะ และแจ้งเปลี่ยนข้อมูลที่อยู่',
      path: '/technician.html',
      url: `${origin}/technician.html`,
    },
    {
      key: 'admin',
      label: 'หน้าเว็บไซต์แอดมิน (แยกควบคุมระบบ)',
      desc: 'ศูนย์ควบคุมผู้ดูแลระบบ ดูข้อมูลทั้งหมด อนุมัติสลิป ดูแลความปลอดภัย และจัดการฐานข้อมูล eiei',
      path: '/admin.html',
      url: `${origin}/admin.html`,
    },
  ];

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('err', 'ไม่สามารถคัดลอกข้อความได้');
    }
  }

  function handleExportJson() {
    if (!snapshot) return;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eiei-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('ok', 'ดาวน์โหลดไฟล์สำรองฐานข้อมูล eiei เรียบร้อย');
  }

  async function handleSaveGithub(e: FormEvent) {
    e.preventDefault();
    setSavingGithub(true);
    try {
      const updated = await apiRequest<SystemSettings>('/api/admin/settings', {
        method: 'PATCH',
        body: {githubRepoUrl, githubPagesUrl},
      });
      onSettingsUpdated(updated);
      onNotify('ok', 'บันทึกลิงก์ GitHub เรียบร้อย');
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'ไม่สามารถบันทึกลิงก์ GitHub ได้');
    } finally {
      setSavingGithub(false);
    }
  }

  const safeRepoHref = toSafeHttpUrl(settings?.githubRepoUrl ?? '');
  const safePagesHref = toSafeHttpUrl(settings?.githubPagesUrl ?? '');
  const currentCollection = snapshot?.collections.find((c) => c.name === activeCollection);

  return (
    <div className="space-y-6">
      {/* Separate Web Portals */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <h2 className="text-base font-semibold text-white">ลิงก์หน้าเว็บแยกตามบทบาท (เชื่อมต่อฐานข้อมูลเดียวกัน)</h2>
        <p className="mt-1 text-xs text-slate-400">
          ทั้ง 3 หน้าเว็บสร้างเป็นไฟล์ HTML แยกอิสระ (index.html, technician.html, admin.html) และซิงก์ข้อมูลผ่านฐานข้อมูล eiei แบบเรียลไทม์
        </p>
        <div className="mt-5 divide-y divide-slate-800">
          {portalLinks.map((item) => (
            <div key={item.key} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-semibold text-white">{item.label}</div>
                <p className="mt-0.5 text-xs text-slate-400">{item.desc}</p>
                <div className="mt-1.5 font-mono text-xs text-sky-400 break-all">{item.url}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyText(item.key, item.url)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  {copiedKey === item.key ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === item.key ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
                </button>
                <a
                  href={item.path}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  เปิดหน้าเว็บ
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* GitHub Repository & Deployment */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">GitHub Repository และการเผยแพร่เว็บ</h2>
            <p className="mt-1 text-xs text-slate-400">
              ระบุลิงก์ GitHub ของโปรเจกต์เพื่อเปิดดูซอร์สโค้ดหรือหน้าเว็บที่เผยแพร่ (ดูขั้นตอนเต็มในไฟล์ README.md)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {safeRepoHref && (
              <a
                href={safeRepoHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-sky-300 hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                เปิด GitHub Pages
              </a>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveGithub} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="gh-repo" className="block text-xs font-medium text-slate-300">
              URL ของ GitHub Repository
            </label>
            <input
              id="gh-repo"
              type="url"
              value={githubRepoUrl}
              onChange={(e) => setGithubRepoUrl(e.target.value)}
              placeholder="https://github.com/username/eiei-computer"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="gh-pages" className="block text-xs font-medium text-slate-300">
              URL ของ GitHub Pages / Hosting
            </label>
            <input
              id="gh-pages"
              type="url"
              value={githubPagesUrl}
              onChange={(e) => setGithubPagesUrl(e.target.value)}
              placeholder="https://username.github.io/eiei-computer/"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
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

      {/* Firebase / eiei Database Inspector */}
      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              ฐานข้อมูล <span className="font-mono text-sky-400">eiei</span> (โครงสร้างรองรับ Firebase Firestore)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {snapshot?.firebaseConfigured
                ? 'ตั้งค่าตัวแปร Firebase เรียบร้อยแล้ว'
                : 'ทำงานด้วยฐานข้อมูลจำลอง JSON ที่รองรับโครงสร้าง Firestore ชื่อ eiei (เพิ่มค่า VITE_FIREBASE_* ใน .env เพื่อเชื่อมต่อ Firebase จริง)'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            ส่งออกไฟล์สำรอง JSON
          </button>
        </div>

        <div className="border-b border-slate-800 px-6 py-3">
          <div className="flex flex-wrap gap-1.5">
            {snapshot?.collections.map((col) => (
              <button
                key={col.name}
                type="button"
                onClick={() => setActiveCollection(col.name)}
                className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap ${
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
            {currentCollection ? JSON.stringify(currentCollection.records, null, 2) : 'กำลังโหลด...'}
          </pre>
        </div>
      </section>
    </div>
  );
}
