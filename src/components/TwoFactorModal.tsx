import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  Copy,
  Check,
  KeyRound,
  LogOut,
  Smartphone,
  RefreshCw,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';

type Mode = 'loading' | 'setup' | 'recovery_codes' | 'verify' | 'locked' | 'error';

export function TwoFactorModal() {
  const { session, markTwoFactorVerified, logout } = useItqan();
  const [mode, setMode] = useState<Mode>('loading');
  const [secret, setSecret] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [pendingToken, setPendingToken] = useState('');
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [ephemeralMode, setEphemeralMode] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'secret' | 'codes' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const buildHeaders = useCallback(() => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (session?.idToken) {
      headers.Authorization = `Bearer ${session.idToken}`;
    }
    return headers;
  }, [session?.idToken]);

  const startSetup = useCallback(async () => {
    if (!session) return;
    setError('');
    setCode('');
    const res = await fetch('/api/auth/2fa/totp/setup', {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify({
        uid: session.uid,
        role: session.role,
        environment: session.environment,
        email: session.email || undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      secret?: string;
      otpauthUri?: string;
      error?: string;
    };
    if (!res.ok || !data.secret || !data.otpauthUri) {
      setError(data.error || 'تعذر بدء إعداد تطبيق المصادقة.');
      setMode('error');
      return;
    }
    const url = await QRCode.toDataURL(data.otpauthUri, {
      width: 220,
      margin: 1,
      color: { dark: '#0B3F3A', light: '#FFFFFF' },
    });
    setSecret(data.secret);
    setQrDataUrl(url);
    setMode('setup');
  }, [session, buildHeaders]);

  const checkStatus = useCallback(async () => {
    if (!session) return;
    setMode('loading');
    setError('');
    try {
      const res = await fetch('/api/auth/2fa/status', {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          uid: session.uid,
          environment: session.environment,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        enrolled?: boolean;
        lockedUntil?: number | null;
        storeMode?: string;
      };
      setEphemeralMode(data.storeMode === 'ephemeral-memory');
      if (data.lockedUntil && data.lockedUntil > Date.now()) {
        setLockedUntil(data.lockedUntil);
        setMode('locked');
        return;
      }
      if (data.enrolled) {
        setMode('verify');
      } else {
        await startSetup();
      }
    } catch {
      setError('تعذر الاتصال بخادم التحقق بخطوتين.');
      setMode('error');
    }
  }, [session, buildHeaders, startSetup]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  if (!session) return null;

  const copyText = async (value: string, key: 'secret' | 'codes') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(cleaned)) {
      setError('أدخل رمزاً مكوناً من 6 أرقام من تطبيق المصادقة.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/2fa/totp/confirm', {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          uid: session.uid,
          role: session.role,
          environment: session.environment,
          code: cleaned,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        verifiedToken?: string;
        recoveryCodes?: string[];
        error?: string;
      };
      if (!res.ok || !data.verified || !data.verifiedToken) {
        setError(data.error || 'الرمز غير صحيح.');
        return;
      }
      setPendingToken(data.verifiedToken);
      setRecoveryCodes(data.recoveryCodes || []);
      setMode('recovery_codes');
    } catch {
      setError('تعذر تأكيد إعداد تطبيق المصادقة.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const payloadCode = useRecovery ? code.trim() : code.replace(/\D/g, '').slice(0, 6);
    if (!useRecovery && !/^\d{6}$/.test(payloadCode)) {
      setError('أدخل رمزاً مكوناً من 6 أرقام من تطبيق المصادقة.');
      return;
    }
    if (useRecovery && payloadCode.length < 8) {
      setError('أدخل رمز الاسترداد بصيغة XXXX-XXXX.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/2fa/totp/verify', {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({
          uid: session.uid,
          role: session.role,
          environment: session.environment,
          code: payloadCode,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        verifiedToken?: string;
        lockedUntil?: number;
        error?: string;
      };
      if (res.status === 429 && data.lockedUntil) {
        setLockedUntil(data.lockedUntil);
        setMode('locked');
        setError(data.error || 'تم قفل التحقق مؤقتاً.');
        return;
      }
      if (!res.ok || !data.verified || !data.verifiedToken) {
        setError(data.error || 'رمز التحقق غير صحيح.');
        return;
      }
      markTwoFactorVerified(data.verifiedToken);
    } catch {
      setError('تعذر التحقق من الرمز الآن.');
    } finally {
      setSubmitting(false);
    }
  };

  const lockedMinutesLeft = lockedUntil
    ? Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60_000))
    : 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8F9F4] p-4">
      <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 sm:p-8">
        <div className="flex h-11 w-11 items-center justify-center rosa-leaf-sm bg-[#E7F0EC] text-[#0B3F3A]">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-lg font-semibold text-[#0B3F3A]">التحقق بخطوتين (تطبيق المصادقة TOTP)</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[#4E615C]">
          {session.fullName} · {getRoleMeta(session.role).label} — حماية مجانية عبر Google
          Authenticator أو Microsoft Authenticator أو Authy.
        </p>

        {ephemeralMode && (
          <div className="mt-3 rosa-leaf-sm border border-[#F4DFBE] bg-[#FFF9F0] px-3 py-2 text-[11px] leading-relaxed text-[#7A4B00]">
            تنبيه: على الخطة المجانية الحالية بدون قاعدة بيانات خادم خارجية، يُحفظ ربط TOTP في ذاكرة
            الخادم المؤقتة فقط ويُعاد ضبطه عند إعادة تشغيل الخادم.
          </div>
        )}

        {mode === 'loading' && (
          <div className="mt-6 flex items-center justify-center gap-2 py-8 text-sm text-[#4E615C]">
            <RefreshCw className="h-4 w-4 animate-spin text-[#0B3F3A]" />
            <span>جاري فحص حالة المصادقة...</span>
          </div>
        )}

        {mode === 'error' && (
          <div className="mt-5 space-y-4">
            <p className="rosa-leaf-sm border border-[#F2B8B5] bg-[#FEF3F2] px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
              {error || 'حدث خطأ أثناء تحميل التحقق بخطوتين.'}
            </p>
            <button
              type="button"
              onClick={checkStatus}
              className="min-h-[42px] w-full rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-sm font-medium text-white hover:bg-[#082F2B] cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {mode === 'locked' && (
          <div className="mt-5 space-y-4">
            <div className="rosa-leaf-sm border border-[#F2B8B5] bg-[#FEF3F2] p-4 text-xs leading-relaxed text-[#B42318]">
              تم قفل التحقق مؤقتاً بعد 5 محاولات خاطئة. حاول مرة أخرى بعد حوالي{' '}
              <span className="font-semibold tabular-nums">{lockedMinutesLeft}</span> دقيقة.
            </div>
            <button
              type="button"
              onClick={checkStatus}
              className="min-h-[42px] w-full rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-sm font-medium text-[#0B3F3A] hover:bg-[#ECEFE3] cursor-pointer"
            >
              تحديث الحالة
            </button>
          </div>
        )}

        {mode === 'setup' && (
          <form onSubmit={handleConfirmSetup} className="mt-5 space-y-4">
            <div className="rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-4 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#0B3F3A]">
                <Smartphone className="h-4 w-4 text-[#0B3F3A]" />
                <span>امسح الرمز داخل تطبيق المصادقة</span>
              </div>
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="رمز QR لتطبيق المصادقة"
                  className="mx-auto mt-3 h-44 w-44 rosa-leaf-sm border border-[#E2E7DC] bg-white p-2"
                />
              )}
              <div className="mt-3 text-[11px] text-[#4E615C]">أو أدخل المفتاح السري يدوياً:</div>
              <div className="mt-1.5 flex items-center justify-between gap-2 rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 py-2">
                <code className="truncate font-mono text-xs text-[#0B3F3A]" dir="ltr">
                  {secret}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(secret, 'secret')}
                  className="shrink-0 text-[#0B3F3A] hover:text-[#082F2B] cursor-pointer"
                  aria-label="نسخ المفتاح السري"
                >
                  {copiedKey === 'secret' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="totp-setup-code" className="block text-xs font-medium text-[#0B3F3A]">
                أدخل الرمز المكون من 6 أرقام لتفعيل الحماية
              </label>
              <input
                id="totp-setup-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                dir="ltr"
                autoComplete="one-time-code"
                className="mt-1.5 h-12 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-4 text-center text-xl font-semibold tracking-[0.4em] text-[#0B3F3A] tabular-nums focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>

            {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] w-full rosa-leaf-btn bg-[#0B3F3A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'جاري التفعيل...' : 'تفعيل المصادقة والدخول'}
            </button>
          </form>
        )}

        {mode === 'recovery_codes' && (
          <div className="mt-5 space-y-4">
            <div className="rosa-leaf-sm border border-[#D8E9E6] bg-[#F2F8F7] p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B3F3A]">
                <KeyRound className="h-4 w-4" />
                <span>احفظ رموز الاسترداد لمرة واحدة (تُعرض الآن فقط)</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#4E615C]">
                استخدم أياً منها للدخول إذا فقدت هاتفك. كل رمز يعمل مرة واحدة فقط ومخزّن مشفّراً.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2" dir="ltr">
                {recoveryCodes.map((rc) => (
                  <div
                    key={rc}
                    className="rounded border border-[#C3CCC0] bg-white px-2.5 py-1.5 text-center font-mono text-xs font-medium text-[#0B3F3A]"
                  >
                    {rc}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => copyText(recoveryCodes.join('\n'), 'codes')}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0B3F3A] hover:underline cursor-pointer"
              >
                {copiedKey === 'codes' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedKey === 'codes' ? 'تم النسخ' : 'نسخ جميع الرموز'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => markTwoFactorVerified(pendingToken)}
              className="min-h-[44px] w-full rosa-leaf-btn bg-[#0B3F3A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#082F2B] cursor-pointer"
            >
              حفظت الرموز، دخول الآن
            </button>
          </div>
        )}

        {mode === 'verify' && (
          <form onSubmit={handleVerify} className="mt-5 space-y-4">
            <div>
              <label htmlFor="totp-verify-code" className="block text-xs font-medium text-[#0B3F3A]">
                {useRecovery
                  ? 'رمز الاسترداد (يُستخدم مرة واحدة)'
                  : 'رمز التحقق من تطبيق المصادقة (6 أرقام)'}
              </label>
              <input
                id="totp-verify-code"
                type="text"
                inputMode={useRecovery ? 'text' : 'numeric'}
                maxLength={useRecovery ? 12 : 6}
                value={code}
                onChange={(e) =>
                  setCode(
                    useRecovery
                      ? e.target.value.toUpperCase()
                      : e.target.value.replace(/\D/g, '').slice(0, 6)
                  )
                }
                placeholder={useRecovery ? 'XXXX-XXXX' : '000000'}
                dir="ltr"
                autoComplete="one-time-code"
                className={`mt-1.5 h-12 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-4 text-center font-semibold text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none ${
                  useRecovery ? 'font-mono text-base tracking-widest' : 'text-xl tracking-[0.4em] tabular-nums'
                }`}
              />
            </div>

            {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] w-full rosa-leaf-btn bg-[#0B3F3A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'جاري التحقق...' : 'تأكيد الدخول'}
            </button>

            <button
              type="button"
              onClick={() => {
                setUseRecovery((prev) => !prev);
                setCode('');
                setError('');
              }}
              className="w-full text-center text-xs font-medium text-[#0B3F3A] hover:underline cursor-pointer"
            >
              {useRecovery ? 'العودة لرمز تطبيق المصادقة' : 'فقدت الهاتف؟ استخدم رمز استرداد'}
            </button>
          </form>
        )}

        <div className="mt-5 flex items-center justify-end border-t border-[#E2E7DC] pt-4 text-xs">
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>تبديل الحساب</span>
          </button>
        </div>
      </div>
    </div>
  );
}
