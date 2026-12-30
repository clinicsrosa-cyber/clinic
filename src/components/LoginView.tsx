import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  X,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { useItqan } from '../context/ItqanContext';
import { ROLE_LIST } from '../lib/rbac';
import { resolveLoginIdentifier, USERNAME_REGEX } from '../lib/validation';
import type { Role } from '../types/domain';
import { PWAInstallButton } from './PWAInstallButton';

/**
 * Strictly hide developer links, raw DB/collection identifiers, Firebase Console URLs,
 * and sandbox selectors in production builds AND shared production previews.
 */
const IS_PRODUCTION_UI =
  import.meta.env.PROD ||
  (typeof window !== 'undefined' && window.location.hostname.includes('ais-pre-'));

const FIRESTORE_CONSOLE_URL = IS_PRODUCTION_UI
  ? ''
  : `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data`;

const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 60;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ROSA_LOGO_SRC = '/rosa-logo.jpg';

/**
 * Renders the exact attached Rosa logo file verbatim without redrawing or editing it.
 * Uses a circular clip to trim only the square outer background margin on the #FAFBF5 canvas.
 */
function RosaLogo({ className = '' }: { className?: string }) {
  const [logoMissing, setLogoMissing] = useState(false);

  if (logoMissing) {
    return (
      <span
        className={`inline-block text-3xl font-extrabold tracking-tight text-[#0B3F3A] sm:text-4xl ${className}`}
      >
        عيادات روزا
      </span>
    );
  }

  return (
    <div
      className={`h-24 w-24 shrink-0 overflow-hidden rounded-full bg-white sm:h-28 sm:w-28 ${className}`}
    >
      <img
        src={ROSA_LOGO_SRC}
        alt="عيادات روزا"
        referrerPolicy="no-referrer"
        onError={() => setLogoMissing(true)}
        className="h-full w-full scale-[1.09] object-cover"
      />
    </div>
  );
}

function CopyRow({
  label,
  value,
  hint,
  copiedKey,
  itemKey,
  onCopy,
}: {
  label: string;
  value: string;
  hint?: string;
  copiedKey: string | null;
  itemKey: string;
  onCopy: (key: string, text: string) => void;
}) {
  const isCopied = copiedKey === itemKey;
  return (
    <div className="flex items-center justify-between gap-3 border border-[#DCE2D8] bg-[#FAFBF5] px-3.5 py-2.5 rounded-lg">
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold text-[#0B3F3A]">
          {label}
          {hint ? <span className="ms-1.5 font-normal text-[#4E615C]">({hint})</span> : null}
        </div>
        <div
          dir="ltr"
          className="mt-0.5 truncate text-start font-mono text-xs text-[#4E615C]"
          title={value}
        >
          {value}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onCopy(itemKey, value)}
        className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-bold transition-colors duration-150 cursor-pointer ${
          isCopied
            ? 'border-[#B8CD34] bg-[#B8CD34] text-[#0B3F3A]'
            : 'border-[#DCE2D8] bg-white text-[#0B3F3A] hover:border-[#0B3F3A]'
        }`}
        aria-label={`نسخ ${label}`}
      >
        {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        <span>{isCopied ? 'تم النسخ' : 'نسخ'}</span>
      </button>
    </div>
  );
}

type AuthTab = 'google' | 'password';

export function LoginView() {
  const {
    loginSandbox,
    loginWithGoogle,
    loginWithEmailPassword,
    requestPasswordReset,
    toast,
    clearToast,
    rejectedAuthInfo,
    clearRejectedAuthInfo,
  } = useItqan();

  const [authTab, setAuthTab] = useState<AuthTab>('google');
  const [selectedRole, setSelectedRole] = useState<Role>('system_admin');
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Email/Password protected form state (never persisted anywhere)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [submittingPassword, setSubmittingPassword] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  const selectedMeta = ROLE_LIST.find((r) => r.key === selectedRole) ?? ROLE_LIST[0];

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  // Clear password from memory when switching away from password tab or unmounting
  useEffect(() => {
    if (authTab !== 'password') {
      setPassword('');
      setShowPassword(false);
      setCapsLockOn(false);
      setFormError(null);
      setFieldErrors({});
    }
  }, [authTab]);

  useEffect(() => {
    return () => {
      setPassword('');
    };
  }, []);

  const handleGoogleLogin = async () => {
    clearToast();
    clearRejectedAuthInfo();
    setFormError(null);
    setFieldErrors({});
    setLoadingGoogle(true);
    try {
      await loginWithGoogle();
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handlePasswordKeyEvent = (e: KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handlePasswordSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    clearToast();
    clearRejectedAuthInfo();
    setFormError(null);
    setFieldErrors({});

    if (cooldownLeft > 0) {
      setFormError(`تم إيقاف المحاولات مؤقتاً لحماية الحساب. يرجى الانتظار ${cooldownLeft} ثانية.`);
      return;
    }

    const cleanIdentifier = email.trim();
    const nextFieldErrors: { email?: string; password?: string } = {};

    if (!cleanIdentifier) {
      nextFieldErrors.email = 'يرجى إدخال اسم المستخدم أو البريد الإلكتروني.';
    } else if (cleanIdentifier.includes('@')) {
      if (!EMAIL_REGEX.test(cleanIdentifier)) {
        nextFieldErrors.email = 'صيغة البريد الإلكتروني غير صحيحة.';
      }
    } else if (!USERNAME_REGEX.test(cleanIdentifier.toLowerCase())) {
      nextFieldErrors.email = 'اسم المستخدم غير صالح (3 إلى 32 حرفاً إنجليزياً أو أرقاماً أو _ أو -).';
    }

    if (!password) {
      nextFieldErrors.password = 'يرجى إدخال كلمة المرور.';
    } else if (password.length < 8) {
      nextFieldErrors.password = 'كلمة المرور يجب ألا تقل عن 8 أحرف.';
    }

    if (nextFieldErrors.email || nextFieldErrors.password) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setSubmittingPassword(true);
    try {
      const result = await loginWithEmailPassword(cleanIdentifier, password);
      if (!result.ok) {
        setPassword('');
        setShowPassword(false);

        const isCredentialFailure =
          result.errorCode === 'auth/invalid-credential' ||
          result.errorCode === 'auth/wrong-password' ||
          result.errorCode === 'auth/user-not-found';

        if (isCredentialFailure) {
          const nextAttempts = failedAttempts + 1;
          if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
            setFailedAttempts(0);
            setCooldownLeft(COOLDOWN_SECONDS);
            setFormError(
              `تم إيقاف المحاولات لمدة ${COOLDOWN_SECONDS} ثانية بعد ${MAX_FAILED_ATTEMPTS} محاولات غير صحيحة.`
            );
          } else {
            setFailedAttempts(nextAttempts);
            setFormError(result.errorMessage || 'اسم المستخدم أو كلمة المرور غير صحيحة.');
          }
        } else if (result.errorMessage) {
          setFormError(result.errorMessage);
        }
      } else {
        setPassword('');
        setFailedAttempts(0);
      }
    } finally {
      setSubmittingPassword(false);
    }
  };

  const handlePasswordReset = async () => {
    clearToast();
    clearRejectedAuthInfo();
    setFormError(null);
    setFieldErrors({});

    const cleanIdentifier = email.trim();
    if (!cleanIdentifier) {
      setFieldErrors({ email: 'أدخل البريد الإلكتروني أو اسم المستخدم أولاً.' });
      return;
    }
    const resolved = resolveLoginIdentifier(cleanIdentifier);
    if (resolved.isUsername) {
      setFormError('حسابات الموظفين باسم المستخدم يتم إعادة تعيين كلمة السر لها عن طريق مدير العيادة.');
      return;
    }
    if (!EMAIL_REGEX.test(cleanIdentifier)) {
      setFieldErrors({ email: 'صيغة البريد الإلكتروني غير صحيحة.' });
      return;
    }

    setSendingReset(true);
    try {
      await requestPasswordReset(cleanIdentifier);
    } finally {
      setSendingReset(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        ok = document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } else {
      setCopiedKey(null);
    }
  };

  const dismissAlerts = () => {
    clearToast();
    clearRejectedAuthInfo();
    setFormError(null);
    setFieldErrors({});
  };

  const docPath = rejectedAuthInfo ? `systemAdmins/${rejectedAuthInfo.uid}` : '';
  const isBusy = loadingGoogle || submittingPassword || sendingReset;

  return (
    <div className="min-h-screen bg-[#FAFBF5] text-[#0B3F3A] flex flex-col">
      {/* Main calm viewport */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-10 sm:px-10 lg:flex-row lg:items-center lg:gap-20 lg:py-16">
        {/* Brand column (Right in RTL): restrained, serene, spacious */}
        <header className="mb-10 flex flex-col items-start lg:mb-0 lg:w-[44%]">
          <RosaLogo />

          <div
            className="mt-8 h-[3px] w-12 bg-[#B8CD34]"
            aria-hidden="true"
          />

          <h1 className="mt-6 text-3xl font-extrabold leading-tight text-[#0B3F3A] sm:text-4xl lg:text-[42px] [text-wrap:balance]">
            مرحباً بعودتك
          </h1>

          <p className="mt-4 max-w-sm text-base leading-relaxed text-[#4E615C]">
            بوابة الدخول الخاصة بفريق عمل عيادات روزا.
          </p>
        </header>

        {/* Single primary focal anchor (Left in RTL): flat hairline login surface */}
        <section
          aria-label="نموذج تسجيل الدخول"
          className="w-full max-w-[460px] rounded-xl border border-[#DCE2D8] bg-white p-7 sm:p-10 lg:ms-auto"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-[#0B3F3A]">
                تسجيل الدخول
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4E615C]">
                استخدم حسابك المعتمد للوصول إلى فرعك.
              </p>
            </div>
            {isBusy && (
              <span className="inline-flex items-center gap-1.5 pt-1 text-xs font-bold text-[#0B3F3A]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>انتظر</span>
              </span>
            )}
          </div>

          {/* Clean underline tabs — zero pills, 44px minimum height */}
          <div
            className="mt-7 flex border-b border-[#DCE2D8]"
            role="tablist"
            aria-label="طريقة تسجيل الدخول"
          >
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'google'}
              onClick={() => setAuthTab('google')}
              className={`relative min-h-[48px] flex-1 px-3 text-sm font-bold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                authTab === 'google'
                  ? 'text-[#0B3F3A]'
                  : 'text-[#6E7E79] hover:text-[#0B3F3A]'
              }`}
            >
              <span>حساب Google</span>
              {authTab === 'google' && (
                <span
                  className="absolute inset-x-0 -bottom-px h-[2px] bg-[#B8CD34]"
                  aria-hidden="true"
                />
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'password'}
              onClick={() => setAuthTab('password')}
              className={`relative min-h-[48px] flex-1 px-3 text-sm font-bold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                authTab === 'password'
                  ? 'text-[#0B3F3A]'
                  : 'text-[#6E7E79] hover:text-[#0B3F3A]'
              }`}
            >
              <span>اسم المستخدم وكلمة السر</span>
              {authTab === 'password' && (
                <span
                  className="absolute inset-x-0 -bottom-px h-[2px] bg-[#B8CD34]"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>

          {/* Calm inline error / success state */}
          {(formError || (toast && !rejectedAuthInfo)) && (
            <div
              role="alert"
              aria-live="polite"
              className={`mt-6 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm leading-relaxed ${
                formError || toast?.type === 'error'
                  ? 'border-[#DFB8B4] bg-[#FCF4F3] text-[#7D221A]'
                  : toast?.type === 'success'
                    ? 'border-[#B8CD34] bg-[#F5F8E2] text-[#0B3F3A]'
                    : 'border-[#DCE2D8] bg-[#FAFBF5] text-[#0B3F3A]'
              }`}
            >
              {formError || toast?.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="flex-1">{formError || toast?.message}</span>
              <button
                type="button"
                onClick={dismissAlerts}
                className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg opacity-70 transition-opacity duration-150 hover:opacity-100 cursor-pointer"
                aria-label="إغلاق التنبيه"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Rejected account state — clean in production, detailed only in dev */}
          {rejectedAuthInfo && (
            <div
              role="alert"
              className="mt-6 rounded-lg border border-[#DFB8B4] bg-[#FCF4F3] p-4 text-sm text-[#0B3F3A]"
            >
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#7D221A]"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[#7D221A]">
                    {rejectedAuthInfo.reason === 'not_registered' &&
                      'هذا الحساب غير مفعّل للدخول بعد'}
                    {rejectedAuthInfo.reason === 'invalid_admin_doc' &&
                      'تعذر التحقق من صلاحيات الحساب'}
                    {rejectedAuthInfo.reason === 'email_unverified' &&
                      'يرجى تأكيد البريد الإلكتروني أولاً'}
                    {rejectedAuthInfo.reason === 'inactive' &&
                      'هذا الحساب موقوف حالياً'}
                    {rejectedAuthInfo.reason === 'permission_error' &&
                      'تعذر الاتصال بخدمة التحقق حالياً'}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#6E2C25]">
                    {rejectedAuthInfo.reason === 'not_registered' &&
                      (IS_PRODUCTION_UI
                        ? 'تواصل مع إدارة العيادة لإضافة حسابك وتحديد فرعك، ويمكنك نسخ معرّف الحساب أدناه.'
                        : 'الحساب غير مضاف في قائمة الموظفين أو مديري النظام بعد. استخدم البيانات أدناه لإتمام الإعداد.')}
                    {rejectedAuthInfo.reason === 'invalid_admin_doc' &&
                      (IS_PRODUCTION_UI
                        ? 'يرجى التواصل مع إدارة العيادة لمراجعة صلاحيات الحساب.'
                        : 'تحقق من صحة قيم الحقول في سجل مدير النظام.')}
                    {rejectedAuthInfo.reason === 'email_unverified' &&
                      'افتح رسالة التفعيل المرسلة إلى بريدك الإلكتروني ثم أعد المحاولة.'}
                    {rejectedAuthInfo.reason === 'inactive' &&
                      'تواصل مع إدارة العيادة لإعادة تفعيل حسابك.'}
                    {rejectedAuthInfo.reason === 'permission_error' &&
                      (IS_PRODUCTION_UI
                        ? 'يرجى المحاولة بعد قليل أو التواصل مع إدارة العيادة.'
                        : rejectedAuthInfo.detail || 'تعذر قراءة الصلاحيات. أعد المحاولة.')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={dismissAlerts}
                  className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#7D221A]/70 transition-colors duration-150 hover:text-[#7D221A] cursor-pointer"
                  aria-label="إغلاق التنبيه"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {!IS_PRODUCTION_UI &&
                rejectedAuthInfo.reason === 'invalid_admin_doc' &&
                rejectedAuthInfo.adminDocSnapshot && (
                  <div className="mt-3 rounded-lg border border-[#DFB8B4] bg-white p-3 text-xs">
                    <div className="font-bold text-[#7D221A]">القيم الحالية:</div>
                    <div className="mt-1.5 space-y-1 font-mono text-[11px]" dir="ltr">
                      <div>
                        role: {rejectedAuthInfo.adminDocSnapshot.roleValue} (
                        {rejectedAuthInfo.adminDocSnapshot.roleType})
                      </div>
                      <div>
                        isActive: {rejectedAuthInfo.adminDocSnapshot.isActiveValue} (
                        {rejectedAuthInfo.adminDocSnapshot.isActiveType})
                      </div>
                    </div>
                  </div>
                )}

              <div className="mt-4 space-y-2">
                {rejectedAuthInfo.email && (
                  <CopyRow
                    label="البريد الإلكتروني"
                    value={rejectedAuthInfo.email}
                    itemKey="email"
                    copiedKey={copiedKey}
                    onCopy={handleCopy}
                  />
                )}
                <CopyRow
                  label="معرّف الحساب"
                  value={rejectedAuthInfo.uid}
                  itemKey="uid"
                  copiedKey={copiedKey}
                  onCopy={handleCopy}
                />

                {!IS_PRODUCTION_UI &&
                  (rejectedAuthInfo.reason === 'not_registered' ||
                    rejectedAuthInfo.reason === 'invalid_admin_doc') && (
                    <>
                      <CopyRow
                        label="قاعدة البيانات"
                        value={firebaseConfig.firestoreDatabaseId}
                        itemKey="dbId"
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                      <CopyRow
                        label="مسار الوثيقة"
                        value={docPath}
                        itemKey="path"
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                      <a
                        href={FIRESTORE_CONSOLE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B3F3A] px-4 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>فتح وحدة التحكم</span>
                      </a>
                    </>
                  )}
              </div>
            </div>
          )}

          {/* Google Sign-In Panel */}
          {authTab === 'google' && (
            <div className="mt-7">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loadingGoogle}
                className="flex min-h-[52px] w-full items-center justify-center gap-3 rounded-lg bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-65 cursor-pointer"
              >
                {loadingGoogle ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#B8CD34]" aria-hidden="true" />
                ) : (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white">
                    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                  </span>
                )}
                <span>
                  {loadingGoogle ? 'جاري التحقق من الحساب...' : 'المتابعة بحساب Google'}
                </span>
              </button>

              <p className="mt-4 text-center text-xs leading-relaxed text-[#6E7E79]">
                سيتم توجيهك تلقائياً إلى لوحة فرعك بعد التحقق.
              </p>
            </div>
          )}

          {/* Email & Password Panel */}
          {authTab === 'password' && (
            <form onSubmit={handlePasswordSubmit} className="mt-7 space-y-5" noValidate>
              <div>
                <label
                  htmlFor="rosa-login-email"
                  className="block text-sm font-bold text-[#0B3F3A]"
                >
                  اسم المستخدم أو البريد الإلكتروني
                </label>
                <input
                  id="rosa-login-email"
                  name="username"
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  disabled={submittingPassword || cooldownLeft > 0}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                  }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'rosa-email-error' : undefined}
                  placeholder="sara_agami"
                  className={`mt-2 min-h-[48px] w-full rounded-lg border bg-[#FAFBF5] px-4 text-start text-sm text-[#0B3F3A] placeholder:text-[#8A9793] transition-colors duration-150 focus:bg-white focus:outline-none disabled:opacity-60 ${
                    fieldErrors.email
                      ? 'border-[#B42318] focus:border-[#B42318]'
                      : 'border-[#C3CCC0] focus:border-[#0B3F3A]'
                  }`}
                />
                {fieldErrors.email && (
                  <p id="rosa-email-error" className="mt-1.5 text-xs text-[#7D221A]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rosa-login-password"
                    className="block text-sm font-bold text-[#0B3F3A]"
                  >
                    كلمة المرور
                  </label>
                  <button
                    type="button"
                    onClick={handlePasswordReset}
                    disabled={sendingReset || submittingPassword}
                    className="inline-flex min-h-[44px] items-center px-1 text-xs font-bold text-[#0B3F3A] underline decoration-[#B8CD34] decoration-2 underline-offset-4 transition-opacity duration-150 hover:opacity-75 disabled:opacity-50 cursor-pointer"
                  >
                    {sendingReset ? 'جاري الإرسال...' : 'نسيت كلمة السر'}
                  </button>
                </div>
                <div className="relative mt-0.5">
                  <input
                    id="rosa-login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    minLength={8}
                    required
                    disabled={submittingPassword || cooldownLeft > 0}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((p) => ({ ...p, password: undefined }));
                      }
                    }}
                    onKeyDown={handlePasswordKeyEvent}
                    onKeyUp={handlePasswordKeyEvent}
                    onBlur={() => setCapsLockOn(false)}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'rosa-password-error' : undefined}
                    placeholder="••••••••"
                    className={`min-h-[48px] w-full rounded-lg border bg-[#FAFBF5] ps-4 pe-12 text-start text-sm text-[#0B3F3A] placeholder:text-[#8A9793] transition-colors duration-150 focus:bg-white focus:outline-none disabled:opacity-60 ${
                      fieldErrors.password
                        ? 'border-[#B42318] focus:border-[#B42318]'
                        : 'border-[#C3CCC0] focus:border-[#0B3F3A]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute end-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#4E615C] transition-colors duration-150 hover:bg-[#0B3F3A]/5 hover:text-[#0B3F3A] cursor-pointer"
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="rosa-password-error" className="mt-1.5 text-xs text-[#7D221A]">
                    {fieldErrors.password}
                  </p>
                )}
                {capsLockOn && (
                  <p className="mt-1.5 text-xs font-bold text-[#0B3F3A]">
                    مفتاح الأحرف الكبيرة (Caps Lock) مفعّل.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submittingPassword || cooldownLeft > 0}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-65 cursor-pointer"
              >
                {submittingPassword && (
                  <Loader2 className="h-4 w-4 animate-spin text-[#B8CD34]" aria-hidden="true" />
                )}
                <span>
                  {cooldownLeft > 0
                    ? `انتظر ${cooldownLeft} ثانية`
                    : submittingPassword
                      ? 'جاري تسجيل الدخول...'
                      : 'دخول'}
                </span>
              </button>
            </form>
          )}

          {/* Dev-only quick preview access — collapsed by default, strictly hidden in production */}
          {!IS_PRODUCTION_UI && (
            <details className="group mt-7 border-t border-[#DCE2D8] pt-5">
              <summary className="flex min-h-[44px] list-none items-center justify-between gap-2 text-xs font-bold text-[#4E615C] transition-colors duration-150 hover:text-[#0B3F3A] cursor-pointer">
                <span>معاينة الأدوار (بيئة المراجعة فقط)</span>
                <ChevronDown
                  className="h-4 w-4 transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="mt-3 space-y-3">
                <label className="sr-only" htmlFor="rosa-dev-role">
                  اختيار الدور للمعاينة
                </label>
                <select
                  id="rosa-dev-role"
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as Role)}
                  className="min-h-[44px] w-full rounded-lg border border-[#C3CCC0] bg-[#FAFBF5] px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                >
                  {ROLE_LIST.map((role) => (
                    <option key={role.key} value={role.key}>
                      {role.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => loginSandbox(selectedRole)}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#B8CD34] px-4 text-sm font-bold text-[#0B3F3A] transition-opacity duration-150 hover:opacity-90 cursor-pointer"
                >
                  <span>الدخول كـ {selectedMeta.label}</span>
                </button>
              </div>
            </details>
          )}
        </section>
      </main>

      {/* Quiet minimal footer */}
      <footer className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-4 border-t border-[#DCE2D8] px-6 py-5 sm:flex-row sm:items-center sm:px-10">
        <p className="text-xs text-[#6E7E79]">
          الدخول مخصص لفريق عمل عيادات روزا المعتمد فقط.
        </p>
        <PWAInstallButton compact />
      </footer>
    </div>
  );
}
