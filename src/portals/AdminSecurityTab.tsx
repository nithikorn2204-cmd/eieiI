import {Search} from 'lucide-react';
import {type FormEvent, useCallback, useEffect, useMemo, useState} from 'react';
import {ApiError, apiRequest, broadcastSync, formatDateTime} from '../lib/api.ts';
import type {ActiveSessionInfo, AuditLog, AuditSeverity} from '../types.ts';

interface SecurityPayload {
  auditLogs: AuditLog[];
  activeSessions: ActiveSessionInfo[];
  lockedEntries: {key: string; count: number; lockedUntil: string}[];
  blockedIps: string[];
  currentIp: string;
  policies: {
    registrationOpen: boolean;
    maintenanceMode: boolean;
    rateLimitEnabled: boolean;
    maxLoginAttempts: number;
    lockoutSeconds: number;
  };
}

interface AdminSecurityTabProps {
  onNotify: (type: 'ok' | 'err', text: string) => void;
  refreshSignal: number;
}

const SEVERITY_LABEL: Record<AuditSeverity, string> = {
  info: 'ปกติ',
  warning: 'เตือน',
  critical: 'สำคัญมาก',
};

const SEVERITY_COLOR: Record<AuditSeverity, string> = {
  info: 'text-slate-300',
  warning: 'text-amber-400',
  critical: 'text-rose-400',
};

export function AdminSecurityTab({onNotify, refreshSignal}: AdminSecurityTabProps) {
  const [data, setData] = useState<SecurityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [ipInput, setIpInput] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<AuditSeverity | 'all'>('all');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SecurityPayload>('/api/admin/security');
      setData(res);
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'โหลดข้อมูลความปลอดภัยไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadSecurity();
  }, [loadSecurity, refreshSignal]);

  async function togglePolicy(key: 'registrationOpen' | 'maintenanceMode' | 'rateLimitEnabled', value: boolean) {
    try {
      await apiRequest('/api/admin/settings', {method: 'PATCH', body: {[key]: value}});
      broadcastSync('settings');
      onNotify('ok', 'อัปเดตนโยบายความปลอดภัยเรียบร้อย');
      void loadSecurity();
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'อัปเดตนโยบายไม่สำเร็จ');
    }
  }

  async function handleRevokeSession(sessionId: string) {
    try {
      await apiRequest('/api/admin/security/revoke-session', {method: 'POST', body: {sessionId}});
      onNotify('ok', 'ยกเลิกเซสชันเรียบร้อย');
      void loadSecurity();
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'ไม่สามารถยกเลิกเซสชันได้');
    }
  }

  async function handleUnlockAttempt(key: string) {
    try {
      await apiRequest('/api/admin/security/unlock-attempt', {method: 'POST', body: {key}});
      onNotify('ok', 'ปลดล็อกการจำกัดการเข้าสู่ระบบแล้ว');
      void loadSecurity();
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'ไม่สามารถปลดล็อกได้');
    }
  }

  async function handleBlockIp(e: FormEvent) {
    e.preventDefault();
    const ip = ipInput.trim();
    if (!ip) return;
    try {
      await apiRequest('/api/admin/security/block-ip', {method: 'POST', body: {ip}});
      setIpInput('');
      onNotify('ok', `เพิ่ม ${ip} ในรายการบล็อกแล้ว`);
      void loadSecurity();
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'ไม่สามารถบล็อก IP ได้');
    }
  }

  async function handleUnblockIp(ip: string) {
    try {
      await apiRequest('/api/admin/security/unblock-ip', {method: 'POST', body: {ip}});
      onNotify('ok', `ปลดบล็อก ${ip} แล้ว`);
      void loadSecurity();
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'ไม่สามารถปลดบล็อก IP ได้');
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setChangingPw(true);
    try {
      await apiRequest('/api/admin/security/change-password', {
        method: 'POST',
        body: {currentPassword, newPassword},
      });
      setCurrentPassword('');
      setNewPassword('');
      onNotify('ok', 'เปลี่ยนรหัสผ่านผู้ดูแลระบบเรียบร้อยแล้ว');
      void loadSecurity();
    } catch (err) {
      onNotify('err', err instanceof ApiError ? err.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ');
    } finally {
      setChangingPw(false);
    }
  }

  const filteredLogs = useMemo(() => {
    if (!data) return [];
    const q = logSearch.trim().toLowerCase();
    return data.auditLogs.filter((l) => {
      if (severityFilter !== 'all' && l.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        l.actor.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.detail.toLowerCase().includes(q) ||
        l.ip.toLowerCase().includes(q)
      );
    });
  }, [data, logSearch, severityFilter]);

  if (loading && !data) {
    return <div className="py-12 text-center text-sm text-slate-400">กำลังโหลดข้อมูลความปลอดภัย...</div>;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Policy Controls & Change Password */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 lg:col-span-7">
          <h2 className="text-base font-semibold text-white">นโยบายความปลอดภัยของระบบ</h2>
          <p className="mt-1 text-xs text-slate-400">
            IP ปัจจุบันของคุณ: <span className="font-mono text-slate-200">{data.currentIp}</span>
          </p>
          <div className="mt-5 divide-y divide-slate-800 text-sm">
            <div className="flex items-center justify-between gap-4 py-3.5">
              <div>
                <div className="font-medium text-slate-100">ป้องกันการเดารหัสผ่าน (Rate Limit)</div>
                <div className="text-xs text-slate-400">
                  ล็อกชั่วคราว {data.policies.lockoutSeconds} วินาที หากใส่รหัสผ่านผิด {data.policies.maxLoginAttempts} ครั้งติดต่อกัน
                </div>
              </div>
              <button
                type="button"
                onClick={() => void togglePolicy('rateLimitEnabled', !data.policies.rateLimitEnabled)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  data.policies.rateLimitEnabled
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 hover:bg-emerald-600/30'
                    : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                }`}
              >
                {data.policies.rateLimitEnabled ? 'เปิดใช้งาน' : 'ปิดอยู่'}
              </button>
            </div>
            <div className="flex items-center justify-between gap-4 py-3.5">
              <div>
                <div className="font-medium text-slate-100">เปิดรับสมัครสมาชิกหน้าเว็บไซต์</div>
                <div className="text-xs text-slate-400">ปิดชั่วคราวหากพบการสมัครสมาชิกผิดปกติ</div>
              </div>
              <button
                type="button"
                onClick={() => void togglePolicy('registrationOpen', !data.policies.registrationOpen)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  data.policies.registrationOpen
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 hover:bg-emerald-600/30'
                    : 'bg-amber-600/20 text-amber-300 border border-amber-700/60 hover:bg-amber-600/30'
                }`}
              >
                {data.policies.registrationOpen ? 'เปิดรับสมัคร' : 'ปิดรับสมัคร'}
              </button>
            </div>
            <div className="flex items-center justify-between gap-4 py-3.5">
              <div>
                <div className="font-medium text-slate-100">โหมดปิดปรับปรุงระบบ (Maintenance Mode)</div>
                <div className="text-xs text-slate-400">ระงับการส่งรายการแจ้งซ่อมใหม่ชั่วคราวบนหน้าลูกค้า</div>
              </div>
              <button
                type="button"
                onClick={() => void togglePolicy('maintenanceMode', !data.policies.maintenanceMode)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  data.policies.maintenanceMode
                    ? 'bg-rose-600/20 text-rose-300 border border-rose-700/60 hover:bg-rose-600/30'
                    : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                }`}
              >
                {data.policies.maintenanceMode ? 'กำลังปิดปรับปรุง' : 'ทำงานปกติ'}
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 lg:col-span-5">
          <h2 className="text-base font-semibold text-white">เปลี่ยนรหัสผ่านผู้ดูแลระบบ</h2>
          <p className="mt-1 text-xs text-slate-400">รหัสผ่านถูกเก็บรูปแบบแฮช scrypt พร้อม salt บนเซิร์ฟเวอร์</p>
          <form onSubmit={handleChangePassword} className="mt-5 space-y-3.5">
            <div>
              <label htmlFor="sec-cur-pw" className="block text-xs font-medium text-slate-300">
                รหัสผ่านปัจจุบัน
              </label>
              <input
                id="sec-cur-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="sec-new-pw" className="block text-xs font-medium text-slate-300">
                รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)
              </label>
              <input
                id="sec-new-pw"
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={changingPw}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              {changingPw ? 'กำลังบันทึก...' : 'อัปเดตรหัสผ่าน'}
            </button>
          </form>
        </section>
      </div>

      {/* Blocked IPs & Locked Attempts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <h2 className="text-base font-semibold text-white">รายการบล็อก IP (Firewall)</h2>
          <form onSubmit={handleBlockIp} className="mt-4 flex gap-2">
            <input
              type="text"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="เช่น 203.0.113.45"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600 whitespace-nowrap"
            >
              บล็อก IP
            </button>
          </form>
          {data.blockedIps.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">ยังไม่มี IP ที่ถูกบล็อก</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-800 text-xs">
              {data.blockedIps.map((ip) => (
                <li key={ip} className="flex items-center justify-between py-2.5">
                  <span className="font-mono text-slate-200">{ip}</span>
                  <button
                    type="button"
                    onClick={() => void handleUnblockIp(ip)}
                    className="text-sky-400 hover:underline underline-offset-4"
                  >
                    ปลดบล็อก
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <h2 className="text-base font-semibold text-white">
            บัญชี/IP ที่ถูกล็อกชั่วคราว ({data.lockedEntries.length})
          </h2>
          {data.lockedEntries.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">ไม่พบบัญชีที่ถูกล็อกจากความพยายามเข้าสู่ระบบผิดพลาด</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-800 text-xs">
              {data.lockedEntries.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-4 py-2.5">
                  <div>
                    <div className="font-mono text-rose-300">{item.key}</div>
                    <div className="text-slate-500">
                      ผิด {item.count} ครั้ง · ปลดล็อก {formatDateTime(item.lockedUntil)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleUnlockAttempt(item.key)}
                    className="text-sky-400 hover:underline underline-offset-4 whitespace-nowrap"
                  >
                    ปลดล็อกทันที
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Active Sessions */}
      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="border-b border-slate-800 px-6 py-4">
          <h2 className="text-base font-semibold text-white">
            เซสชันที่กำลังใช้งานอยู่ ({data.activeSessions.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                <th className="px-6 py-3">ผู้ใช้ / บทบาท</th>
                <th className="px-6 py-3">IP Address</th>
                <th className="px-6 py-3">เข้าสู่ระบบเมื่อ</th>
                <th className="px-6 py-3">หมดอายุ</th>
                <th className="px-6 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {data.activeSessions.map((s) => (
                <tr key={s.id} className="hover:bg-slate-800/40">
                  <td className="px-6 py-3">
                    <div className="font-medium text-slate-100">
                      {s.displayName} <span className="font-mono text-slate-400">({s.username})</span>
                    </div>
                    <div className="text-slate-500">
                      {s.role} {s.isCurrent ? '· เซสชันปัจจุบัน' : ''}
                    </div>
                  </td>
                  <td className="px-6 py-3 font-mono text-slate-300">{s.ip}</td>
                  <td className="px-6 py-3 text-slate-400 tabular-nums">{formatDateTime(s.createdAt)}</td>
                  <td className="px-6 py-3 text-slate-400 tabular-nums">{formatDateTime(s.expiresAt)}</td>
                  <td className="px-6 py-3 text-right">
                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(s.id)}
                        className="text-rose-400 hover:underline underline-offset-4"
                      >
                        บังคับออก
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit Logs */}
      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-800 px-6 py-4 sm:flex-row sm:items-center">
          <h2 className="text-base font-semibold text-white">บันทึกเหตุการณ์ระบบ (Audit Logs)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="ค้นหาเหตุการณ์ / ผู้ใช้ / IP"
                className="rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="flex gap-1 rounded-lg bg-slate-950 p-1">
              {(['all', 'info', 'warning', 'critical'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    severityFilter === sev ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {sev === 'all' ? 'ทั้งหมด' : SEVERITY_LABEL[sev]}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="max-h-96 overflow-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-950 text-slate-400">
              <tr className="border-b border-slate-800">
                <th className="px-6 py-3">เวลา</th>
                <th className="px-6 py-3">ระดับ</th>
                <th className="px-6 py-3">ผู้ดำเนินการ</th>
                <th className="px-6 py-3">เหตุการณ์</th>
                <th className="px-6 py-3">รายละเอียด</th>
                <th className="px-6 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredLogs.slice(0, 120).map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/40">
                  <td className="px-6 py-2.5 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                    {formatDateTime(log.timestamp)}
                  </td>
                  <td className={`px-6 py-2.5 font-semibold whitespace-nowrap ${SEVERITY_COLOR[log.severity]}`}>
                    {SEVERITY_LABEL[log.severity]}
                  </td>
                  <td className="px-6 py-2.5 text-slate-200 whitespace-nowrap">
                    {log.actor} <span className="text-slate-500">({log.role})</span>
                  </td>
                  <td className="px-6 py-2.5 font-mono text-sky-300 whitespace-nowrap">{log.action}</td>
                  <td className="px-6 py-2.5 text-slate-300">{log.detail}</td>
                  <td className="px-6 py-2.5 font-mono text-slate-400 whitespace-nowrap">{log.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
