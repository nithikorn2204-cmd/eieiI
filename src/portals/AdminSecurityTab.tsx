import {Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import {formatDateTime} from '../lib/api.ts';
import {saveSettingsAsAdmin} from '../lib/firestoreStore.ts';
import type {AuditLog, AuditSeverity, SystemSettings} from '../types.ts';

interface AdminSecurityTabProps {
  settings: SystemSettings;
  auditLogs: AuditLog[];
  adminEmail: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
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

export function AdminSecurityTab({settings, auditLogs, adminEmail, onNotify}: AdminSecurityTabProps) {
  const [logSearch, setLogSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<AuditSeverity | 'all'>('all');
  const [savingPolicy, setSavingPolicy] = useState(false);

  async function togglePolicy(key: 'registrationOpen' | 'maintenanceMode', value: boolean) {
    setSavingPolicy(true);
    try {
      await saveSettingsAsAdmin({...settings, [key]: value}, adminEmail);
      onNotify('ok', 'บันทึกนโยบายลง Firebase Firestore เรียบร้อย');
    } catch {
      onNotify('err', 'ไม่สามารถบันทึกนโยบายได้');
    } finally {
      setSavingPolicy(false);
    }
  }

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (severityFilter !== 'all' && l.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        l.actor.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.detail.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, logSearch, severityFilter]);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <h2 className="text-base font-semibold text-white">นโยบายความปลอดภัยและการเปิดใช้งานระบบ</h2>
        <p className="mt-1 text-xs text-slate-400">
          การเข้าสู่ระบบทั้งหมดป้องกันด้วย Firebase Authentication และ Firestore Security Rules บนฐานข้อมูล{' '}
          <span className="font-mono text-sky-400">{settings.databaseName}</span>
        </p>
        <div className="mt-5 divide-y divide-slate-800 text-sm">
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="font-medium text-slate-100">เปิดรับสมัครสมาชิกหน้าเว็บไซต์</div>
              <div className="text-xs text-slate-400">ปิดชั่วคราวได้หากต้องการระงับการสร้างบัญชีใหม่</div>
            </div>
            <button
              type="button"
              disabled={savingPolicy}
              onClick={() => void togglePolicy('registrationOpen', !settings.registrationOpen)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                settings.registrationOpen
                  ? 'border border-emerald-700/60 bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30'
                  : 'border border-amber-700/60 bg-amber-600/20 text-amber-300 hover:bg-amber-600/30'
              }`}
            >
              {settings.registrationOpen ? 'เปิดรับสมัคร' : 'ปิดรับสมัคร'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div>
              <div className="font-medium text-slate-100">โหมดปิดปรับปรุงระบบ</div>
              <div className="text-xs text-slate-400">ระงับการส่งรายการแจ้งซ่อมใหม่ชั่วคราวบนหน้าลูกค้า</div>
            </div>
            <button
              type="button"
              disabled={savingPolicy}
              onClick={() => void togglePolicy('maintenanceMode', !settings.maintenanceMode)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                settings.maintenanceMode
                  ? 'border border-rose-700/60 bg-rose-600/20 text-rose-300 hover:bg-rose-600/30'
                  : 'border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {settings.maintenanceMode ? 'กำลังปิดปรับปรุง' : 'ทำงานปกติ'}
            </button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-800 px-6 py-4 sm:flex-row sm:items-center">
          <h2 className="text-base font-semibold text-white">บันทึกเหตุการณ์ระบบ (auditLogs · {auditLogs.length})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="ค้นหาเหตุการณ์ / ผู้ใช้"
                className="rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500"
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
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-950 text-slate-400">
              <tr className="border-b border-slate-800">
                <th className="px-6 py-3">เวลา</th>
                <th className="px-6 py-3">ระดับ</th>
                <th className="px-6 py-3">ผู้ดำเนินการ</th>
                <th className="px-6 py-3">เหตุการณ์</th>
                <th className="px-6 py-3">รายละเอียด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    ยังไม่มีบันทึกเหตุการณ์ใน Firestore
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/40">
                    <td className="px-6 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className={`px-6 py-2.5 font-semibold whitespace-nowrap ${SEVERITY_COLOR[log.severity]}`}>
                      {SEVERITY_LABEL[log.severity]}
                    </td>
                    <td className="px-6 py-2.5 text-slate-200 whitespace-nowrap">{log.actor}</td>
                    <td className="px-6 py-2.5 font-mono text-sky-300 whitespace-nowrap">{log.action}</td>
                    <td className="px-6 py-2.5 text-slate-300">{log.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
