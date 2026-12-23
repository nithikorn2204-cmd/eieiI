import {LogIn, X} from 'lucide-react';
import {useState} from 'react';
import {useFirebase} from './FirebaseProvider.tsx';
import {ensureUserProfile} from '../lib/firestoreStore.ts';
import type {PublicUser} from '../types.ts';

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
  const {signInGoogle, signingIn} = useFirebase();
  const [error, setError] = useState('');

  async function handleGoogleContinue() {
    setError('');
    if (mode === 'register' && !registrationOpen) {
      setError('ขณะนี้ระบบปิดรับสมัครสมาชิกใหม่ชั่วคราว กรุณาติดต่อศูนย์บริการ');
      return;
    }
    try {
      const fbUser = await signInGoogle();
      if (!fbUser) return;
      const profile = await ensureUserProfile(fbUser);
      onSuccess(profile);
    } catch (err) {
      setError(
        err instanceof Error
          ? 'ไม่สามารถเข้าสู่ระบบด้วยบัญชี Google ได้ กรุณาลองอีกครั้ง'
          : 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ',
      );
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
                ? 'เชื่อมต่อบัญชี Google เพื่อแจ้งซ่อม ติดตามสถานะ และชำระค่าบริการ'
                : 'สร้างบัญชีสมาชิกได้ทันทีด้วยบัญชี Google ของคุณ'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-900 hover:text-white"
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
          <div className="mt-6 space-y-4">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleGoogleContinue()}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {signingIn
                ? 'กำลังเชื่อมต่อ...'
                : mode === 'login'
                  ? 'เข้าสู่ระบบด้วย Google'
                  : 'สมัครสมาชิกด้วย Google'}
            </button>

            <p className="text-center text-xs leading-relaxed text-slate-400">
              ข้อมูลโปรไฟล์และรายการแจ้งซ่อมจะถูกบันทึกอย่างปลอดภัยบนคลาวด์ คุณสามารถเพิ่มเบอร์โทรศัพท์และที่อยู่ได้ทันทีหลังเข้าสู่ระบบ
            </p>

            {error && (
              <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-300">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
