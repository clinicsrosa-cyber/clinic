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
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { ROLE_LIST } from '../lib/rbac';
import { resolveLoginIdentifier, USERNAME_REGEX } from '../lib/validation';
import type { Role } from '../types/domain';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';

/**
 * Strictly hide developer links, raw DB/collection identifiers, Firebase Console URLs,
 * and sandbox selectors in production builds AND shared production previews.
 */
const IS_PRODUCTION_UI =
  import.meta.env.PROD ||
  (typeof window !== 'undefined' && window.location.hostname.includes('ais-pre-'));

/**
 * Safe in-memory role preview (uses local sample data only, never real Firestore/Auth).
 * Shown in local dev and AI Studio review previews (ais-dev / ais-pre) on mobile & desktop,
 * while remaining hidden on any real deployed custom domain.
 */
const SHOW_ROLE_PREVIEW =
  !IS_PRODUCTION_UI ||
  (typeof window !== 'undefined' &&
    (window.location.hostname.includes('ais-dev-') ||
      window.location.hostname.includes('ais-pre-') ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'));

const FIRESTORE_CONSOLE_URL = IS_PRODUCTION_UI
  ? ''
  : `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data`;

const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 60;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ROSA_LOGO_SRC = '/rosa-logo.jpg';

/**
 * Renders the exact attached Rosa logo file verbatim without redrawing or editing it.
 * Uses a circular clip to trim only the square outer background margin on the #F8F9F4 canvas.
 */
function RosaLogo({ className = '' }: { className?: string }) {
  const { t } = useI18n();
  const [logoMissing, setLogoMissing] = useState(false);

  if (logoMissing) {
    return (
      <span
        className={`inline-block text-3xl font-bold tracking-tight text-[#0B3F3A] sm:text-4xl ${className}`}
      >
        {t.meta.appName}
      </span>
    );
  }

  return (
    <div
      className={`h-32 w-32 shrink-0 overflow-hidden rounded-full bg-white ring-[5px] ring-[#0B3F3A] sm:h-36 sm:w-36 lg:h-40 lg:w-40 ${className}`}
    >
      <img
        src={ROSA_LOGO_SRC}
        alt={t.meta.appName}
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
  const { t } = useI18n();
  const isCopied = copiedKey === itemKey;
  return (
    <div className="rosa-leaf-sm flex items-center justify-between gap-3 border border-[#E2E7DC] bg-[#F8F9F4] px-3.5 py-2.5">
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
        className={`rosa-leaf-sm flex min-h-[44px] shrink-0 items-center gap-1.5 border px-3.5 text-xs font-bold transition-colors duration-150 cursor-pointer ${
          isCopied
            ? 'border-[#B8CD34] bg-[#B8CD34] text-[#0B3F3A]'
            : 'border-[#DCE2D8] bg-white text-[#0B3F3A] hover:border-[#0B3F3A]'
        }`}
        aria-label={`${t.login.copy} ${label}`}
      >
        {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        <span>{isCopied ? t.login.copied : t.login.copy}</span>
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
  const { t, roleLabel } = useI18n();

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
      setFormError(t.login.errCooldown(cooldownLeft));
      return;
    }

    const cleanIdentifier = email.trim();
    const nextFieldErrors: { email?: string; password?: string } = {};

    if (!cleanIdentifier) {
      nextFieldErrors.email = t.login.errIdentifierRequired;
    } else if (cleanIdentifier.includes('@')) {
      if (!EMAIL_REGEX.test(cleanIdentifier)) {
        nextFieldErrors.email = t.login.errEmailInvalid;
      }
    } else if (!USERNAME_REGEX.test(cleanIdentifier.toLowerCase())) {
      nextFieldErrors.email = t.login.errUsernameInvalid;
    }

    if (!password) {
      nextFieldErrors.password = t.login.errPasswordRequired;
    } else if (password.length < 8) {
      nextFieldErrors.password = t.login.errPasswordMin;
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
            setFormError(t.login.errTooManyAttempts(COOLDOWN_SECONDS, MAX_FAILED_ATTEMPTS));
          } else {
            setFailedAttempts(nextAttempts);
            setFormError(result.errorMessage || t.login.errInvalidCreds);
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
      setFieldErrors({ email: t.login.errResetIdentifierRequired });
      return;
    }
    const resolved = resolveLoginIdentifier(cleanIdentifier);
    if (resolved.isUsername) {
      setFormError(t.login.errResetUsername);
      return;
    }
    if (!EMAIL_REGEX.test(cleanIdentifier)) {
      setFieldErrors({ email: t.login.errEmailInvalid });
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
    <div className="min-h-screen bg-[#F8F9F4] text-[#0B3F3A] flex flex-col">
      {/* Mobile-only botanical curved lime arch header matching attached mockup */}
      <div className="relative bg-[#B8CD34] pt-4 pb-10 lg:hidden">
        <div className="flex justify-end px-4">
          <LanguageToggle compact />
        </div>
        <div className="mt-2 flex flex-col items-center justify-center">
          <RosaLogo />
        </div>
        <svg
          className="pointer-events-none absolute inset-x-0 -bottom-px h-10 w-full text-[#F8F9F4]"
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0,20 Q720,145 1440,20 L1440,120 L0,120 Z" fill="currentColor" />
        </svg>
      </div>

      {/* Desktop language toggle */}
      <div className="mx-auto hidden w-full max-w-6xl justify-end px-10 pt-5 lg:flex">
        <LanguageToggle compact />
      </div>

      {/* Main calm viewport */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-start px-5 pt-4 pb-8 sm:px-10 lg:flex-row lg:items-center lg:justify-center lg:gap-16 lg:py-12">
        {/* Mobile greeting directly above form matching attached mockup */}
        <header className="mb-5 text-center lg:hidden">
          <h1 className="text-2xl font-bold leading-tight text-[#0B3F3A] sm:text-3xl">
            {t.login.welcome}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#4E615C]">
            {t.login.subtitle}
          </p>
        </header>

        {/* Desktop Brand column featuring matching lime botanical arch card */}
        <header className="hidden lg:flex lg:w-[44%] lg:flex-col lg:items-center lg:text-center">
          <div className="rosa-leaf-card relative w-full overflow-hidden border border-[#DCE2D8] bg-white pb-10">
            <div className="relative bg-[#B8CD34] pt-10 pb-12">
              <div className="flex justify-center">
                <RosaLogo />
              </div>
              <svg
                className="pointer-events-none absolute inset-x-0 -bottom-px h-12 w-full text-white"
                viewBox="0 0 1440 120"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d="M0,18 Q720,145 1440,18 L1440,120 L0,120 Z" fill="currentColor" />
              </svg>
            </div>
            <div className="px-8 pt-2">
              <h1 className="text-3xl font-bold leading-tight text-[#0B3F3A] [text-wrap:balance]">
                {t.login.welcome}
              </h1>
              <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-[#4E615C]">
                {t.login.subtitle}
              </p>
            </div>
          </div>
        </header>

        {/* Single primary focal anchor: flat hairline leaf login surface */}
        <section
          aria-label={t.login.formAria}
          className="rosa-leaf-card mx-auto w-full max-w-[460px] border border-[#E2E7DC] bg-white p-6 sm:p-9 lg:mx-0 lg:ms-auto"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-[#0B3F3A]">
                {t.login.heading}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4E615C]">
                {t.login.subheading}
              </p>
            </div>
            {isBusy && (
              <span className="inline-flex items-center gap-1.5 pt-1 text-xs font-bold text-[#0B3F3A]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>{t.common.wait}</span>
              </span>
            )}
          </div>

          {/* Segmented leaf tabs matching Rosa calendar switch — 44px+ height */}
          <div
            className="rosa-leaf-track mt-7 flex bg-[#ECEFE3] p-1"
            role="tablist"
            aria-label={t.login.methodAria}
          >
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'google'}
              onClick={() => setAuthTab('google')}
              className={`rosa-leaf-btn min-h-[44px] flex-1 px-3 text-sm font-bold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                authTab === 'google'
                  ? 'bg-[#0B3F3A] text-white'
                  : 'text-[#4E615C] hover:text-[#0B3F3A]'
              }`}
            >
              <span>{t.login.tabGoogle}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'password'}
              onClick={() => setAuthTab('password')}
              className={`rosa-leaf-btn min-h-[44px] flex-1 px-3 text-sm font-bold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                authTab === 'password'
                  ? 'bg-[#0B3F3A] text-white'
                  : 'text-[#4E615C] hover:text-[#0B3F3A]'
              }`}
            >
              <span>{t.login.tabPassword}</span>
            </button>
          </div>

          {/* Calm inline error / success state */}
          {(formError || (toast && !rejectedAuthInfo)) && (
            <div
              role="alert"
              aria-live="polite"
              className={`rosa-leaf-sm mt-6 flex items-start gap-3 border px-4 py-3 text-sm leading-relaxed ${
                formError || toast?.type === 'error'
                  ? 'border-[#DFB8B4] bg-[#FCF4F3] text-[#7D221A]'
                  : toast?.type === 'success'
                    ? 'border-[#B8CD34] bg-[#F5F8E2] text-[#0B3F3A]'
                    : 'border-[#E2E7DC] bg-[#F8F9F4] text-[#0B3F3A]'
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
                className="rosa-leaf-sm -m-2 flex h-11 w-11 shrink-0 items-center justify-center opacity-70 transition-opacity duration-150 hover:opacity-100 cursor-pointer"
                aria-label={t.common.closeAlert}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Rejected account state — clean in production, detailed only in dev */}
          {rejectedAuthInfo && (
            <div
              role="alert"
              className="rosa-leaf-sm mt-6 border border-[#DFB8B4] bg-[#FCF4F3] p-4 text-sm text-[#0B3F3A]"
            >
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#7D221A]"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[#7D221A]">
                    {rejectedAuthInfo.reason === 'not_registered' && t.login.rejNotRegistered}
                    {rejectedAuthInfo.reason === 'invalid_admin_doc' && t.login.rejInvalidAdmin}
                    {rejectedAuthInfo.reason === 'email_unverified' && t.login.rejEmailUnverified}
                    {rejectedAuthInfo.reason === 'inactive' && t.login.rejInactive}
                    {rejectedAuthInfo.reason === 'permission_error' && t.login.rejPermissionError}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#6E2C25]">
                    {rejectedAuthInfo.reason === 'not_registered' &&
                      (IS_PRODUCTION_UI
                        ? t.login.rejNotRegisteredDescProd
                        : t.login.rejNotRegisteredDescDev)}
                    {rejectedAuthInfo.reason === 'invalid_admin_doc' &&
                      (IS_PRODUCTION_UI
                        ? t.login.rejInvalidAdminDescProd
                        : t.login.rejInvalidAdminDescDev)}
                    {rejectedAuthInfo.reason === 'email_unverified' &&
                      t.login.rejEmailUnverifiedDesc}
                    {rejectedAuthInfo.reason === 'inactive' && t.login.rejInactiveDesc}
                    {rejectedAuthInfo.reason === 'permission_error' &&
                      (IS_PRODUCTION_UI
                        ? t.login.rejPermissionDescProd
                        : rejectedAuthInfo.detail || t.login.rejPermissionDescDev)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={dismissAlerts}
                  className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#7D221A]/70 transition-colors duration-150 hover:text-[#7D221A] cursor-pointer"
                  aria-label={t.common.closeAlert}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {!IS_PRODUCTION_UI &&
                rejectedAuthInfo.reason === 'invalid_admin_doc' &&
                rejectedAuthInfo.adminDocSnapshot && (
                  <div className="mt-3 rounded-lg border border-[#DFB8B4] bg-white p-3 text-xs">
                    <div className="font-bold text-[#7D221A]">{t.login.currentValues}</div>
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
                    label={t.common.email}
                    value={rejectedAuthInfo.email}
                    itemKey="email"
                    copiedKey={copiedKey}
                    onCopy={handleCopy}
                  />
                )}
                <CopyRow
                  label={t.login.accountId}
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
                        label={t.login.database}
                        value={firebaseConfig.firestoreDatabaseId}
                        itemKey="dbId"
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                      <CopyRow
                        label={t.login.docPath}
                        value={docPath}
                        itemKey="path"
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                      <a
                        href={FIRESTORE_CONSOLE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rosa-leaf-btn mt-1 inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-[#0B3F3A] px-4 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.login.openConsole}</span>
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
                className="rosa-leaf-btn flex min-h-[52px] w-full items-center justify-center gap-3 bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-65 cursor-pointer"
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
                  {loadingGoogle ? t.login.verifyingGoogle : t.login.continueGoogle}
                </span>
              </button>

              <p className="mt-4 text-center text-xs leading-relaxed text-[#6E7E79]">
                {t.login.googleHint}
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
                  {t.login.identifierLabel}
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
                  placeholder={t.login.identifierPlaceholder}
                  className={`rosa-leaf-sm mt-2 min-h-[48px] w-full border bg-[#F8F9F4] px-4 text-start text-sm text-[#0B3F3A] placeholder:text-[#8A9793] transition-colors duration-150 focus:bg-white focus:outline-none disabled:opacity-60 ${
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
                    {t.login.passwordLabel}
                  </label>
                  <button
                    type="button"
                    onClick={handlePasswordReset}
                    disabled={sendingReset || submittingPassword}
                    className="inline-flex min-h-[44px] items-center px-1 text-xs font-bold text-[#0B3F3A] underline decoration-[#B8CD34] decoration-2 underline-offset-4 transition-opacity duration-150 hover:opacity-75 disabled:opacity-50 cursor-pointer"
                  >
                    {sendingReset ? t.login.sendingReset : t.login.forgotPassword}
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
                    className={`rosa-leaf-sm min-h-[48px] w-full border bg-[#F8F9F4] ps-4 pe-12 text-start text-sm text-[#0B3F3A] placeholder:text-[#8A9793] transition-colors duration-150 focus:bg-white focus:outline-none disabled:opacity-60 ${
                      fieldErrors.password
                        ? 'border-[#B42318] focus:border-[#B42318]'
                        : 'border-[#C3CCC0] focus:border-[#0B3F3A]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="rosa-leaf-sm absolute end-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-[#4E615C] transition-colors duration-150 hover:bg-[#0B3F3A]/5 hover:text-[#0B3F3A] cursor-pointer"
                    aria-label={showPassword ? t.login.hidePassword : t.login.showPassword}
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
                    {t.login.capsLockOn}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submittingPassword || cooldownLeft > 0}
                className="rosa-leaf-btn flex min-h-[52px] w-full items-center justify-center gap-2 bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-65 cursor-pointer"
              >
                {submittingPassword && (
                  <Loader2 className="h-4 w-4 animate-spin text-[#B8CD34]" aria-hidden="true" />
                )}
                <span>
                  {cooldownLeft > 0
                    ? t.login.waitSeconds(cooldownLeft)
                    : submittingPassword
                      ? t.login.signingIn
                      : t.login.signIn}
                </span>
              </button>
            </form>
          )}

          {/* Safe local sandbox role preview — visible in dev & AI Studio review previews, hidden on live custom domains */}
          {SHOW_ROLE_PREVIEW && (
            <details className="group mt-7 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-4 py-1">
              <summary className="flex min-h-[44px] list-none items-center justify-between gap-2 text-xs font-bold text-[#0B3F3A] transition-opacity duration-150 hover:opacity-80 cursor-pointer">
                <span>{t.login.devPreviewTitle}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-[#4E615C] transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="mt-2 pb-3 space-y-3 border-t border-[#E2E7DC] pt-3">
                <label className="sr-only" htmlFor="rosa-dev-role">
                  {t.login.devRoleLabel}
                </label>
                <select
                  id="rosa-dev-role"
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as Role)}
                  className="rosa-leaf-sm min-h-[44px] w-full border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                >
                  {ROLE_LIST.map((role) => (
                    <option key={role.key} value={role.key}>
                      {roleLabel(role.key)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => loginSandbox(selectedRole)}
                  className="rosa-leaf-btn flex min-h-[44px] w-full items-center justify-center bg-[#B8CD34] px-4 text-sm font-bold text-[#0B3F3A] transition-opacity duration-150 hover:opacity-90 cursor-pointer"
                >
                  <span>{t.login.devEnterAs(roleLabel(selectedMeta.key))}</span>
                </button>
              </div>
            </details>
          )}
        </section>
      </main>

      {/* Quiet minimal footer */}
      <footer className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-4 border-t border-[#DCE2D8] px-6 py-5 sm:flex-row sm:items-center sm:px-10">
        <p className="text-xs text-[#6E7E79]">
          {t.login.footer}
        </p>
        <PWAInstallButton compact />
      </footer>
    </div>
  );
}
