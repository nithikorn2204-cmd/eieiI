import {X} from 'lucide-react';
import {type FormEvent, useState} from 'react';
import {ApiError, apiRequest, setAuthToken} from '../lib/api.ts';
import type {AuthResponse, PublicUser} from '../types.ts';

interface AuthModalProps {
  mode: 'login' | 'register';
  registrationOpen: boolean;
  onClose: () => void;
  onSwitchMode: (mode: 'login' | 'register') => void;
  onSuccess: (user: PublicUser) => void;
}

export function AuthModal({
  mode,
  registrationOpen,
  onClose,
  onSwitchMode,
  onSuccess,
}: AuthModalProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (mode === 'register') {
      if (password.length < 6) {
        setError('กรุณาตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษร');
        return;
      }
      if (password !== confirmPassword) {
        setError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res =
        mode === 'login'
          ? await apiRequest<AuthResponse>('/api/auth/login', {
              method: 'POST',
              body: {identifier, password, role: 'member'},
            })
          : await apiRequest<AuthResponse>('/api/auth/register', {
              method: 'POST',
              body: {fullName, email, phone, address, password},
            });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'ไม่สามารถดำเนินการได้ กรุณาลองใหม่');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-title" className="text-xl font-semibold tracking-tight text-white">
              {mode === 'login' ? 'เข้าสู่ระบบสมาชิก' : 'สมัครสมาชิกใหม่'}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {mode === 'login'
                ? 'เข้าสู่ระบบเพื่อแจ้งซ่อม ติดตามสถานะ และชำระค่าบริการ'
                : 'สร้างบัญชีเพื่อเริ่มแจ้งซ่อมและบันทึกข้อมูลที่อยู่ของคุณ'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => {
              setError('');
              onSwitchMode('login');
            }}
            className={`rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            เข้าสู่ระบบ
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              onSwitchMode('register');
            }}
            className={`rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            สมัครสมาชิก
          </button>
        </div>

        {mode === 'register' && !registrationOpen ? (
          <div className="mt-6 rounded-lg border border-amber-700/60 bg-amber-950/50 p-4 text-sm text-amber-200">
            ขณะนี้ระบบปิดรับสมัครสมาชิกใหม่ชั่วคราว กรุณาติดต่อศูนย์บริการหรือเข้าสู่ระบบด้วยบัญชีที่มีอยู่
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="reg-fullname" className="block text-sm font-medium text-slate-300">
                    ชื่อ-นามสกุล
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="เช่น สมหญิง สุขใจ"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-email" className="block text-sm font-medium text-slate-300">
                      อีเมล
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-phone" className="block text-sm font-medium text-slate-300">
                      เบอร์โทรศัพท์
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="08x-xxx-xxxx"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-address" className="block text-sm font-medium text-slate-300">
                    ที่อยู่สำหรับติดต่อ / รับ-ส่งเครื่อง
                  </label>
                  <textarea
                    id="reg-address"
                    required
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="บ้านเลขที่ ถนน แขวง/ตำบล เขต/อำเภอ จังหวัด รหัสไปรษณีย์"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </>
            )}

            {mode === 'login' && (
              <div>
                <label htmlFor="login-id" className="block text-sm font-medium text-slate-300">
                  อีเมล หรือ ชื่อผู้ใช้
                </label>
                <input
                  id="login-id"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@example.com"
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-slate-300">
                รหัสผ่าน
              </label>
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'อย่างน้อย 6 ตัวอักษร' : 'กรอกรหัสผ่านของคุณ'}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label htmlFor="reg-confirm" className="block text-sm font-medium text-slate-300">
                  ยืนยันรหัสผ่าน
                </label>
                <input
                  id="reg-confirm"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านอีกครั้ง"
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              {submitting
                ? 'กำลังดำเนินการ...'
                : mode === 'login'
                  ? 'เข้าสู่ระบบ'
                  : 'สร้างบัญชีสมาชิก'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
