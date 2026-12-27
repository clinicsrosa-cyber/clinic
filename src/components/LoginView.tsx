import { useState } from 'react';
import { ShieldCheck, ArrowLeft, LogIn } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { ROLE_LIST } from '../lib/rbac';
import type { Role } from '../types/domain';
import { PWAInstallButton } from './PWAInstallButton';

export function LoginView() {
  const { loginSandbox, loginWithGoogle } = useItqan();
  const [selectedRole, setSelectedRole] = useState<Role>('system_admin');
  const [loadingGoogle, setLoadingGoogle] = useState(false);

  const handleGoogleLogin = async () => {
    setLoadingGoogle(true);
    try {
      await loginWithGoogle();
    } finally {
      setLoadingGoogle(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFBFC] text-[#22304A]">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col lg:flex-row lg:items-stretch">
        {/* Right panel (start in RTL): Calm identity & explanation */}
        <section className="flex flex-col justify-between px-6 py-10 lg:w-[44%] lg:px-12 lg:py-14">
          <div>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <svg
                  className="h-9 w-9 shrink-0"
                  viewBox="0 0 512 512"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect width="512" height="512" rx="112" fill="#1F7A70" />
                  <path
                    d="M168 156C168 142.745 178.745 132 192 132H320C333.255 132 344 142.745 344 156V324C344 352.719 320.719 376 292 376H220C191.281 376 168 352.719 168 324V156Z"
                    stroke="#FFFFFF"
                    strokeWidth="26"
                    strokeLinejoin="round"
                  />
                  <path d="M256 200V304" stroke="#FFFFFF" strokeWidth="28" strokeLinecap="round" />
                  <path d="M204 252H308" stroke="#FFFFFF" strokeWidth="28" strokeLinecap="round" />
                  <circle cx="256" cy="96" r="14" fill="#A8DDD6" />
                </svg>
                <span className="text-xl font-bold tracking-tight text-[#22304A]">إتقان</span>
              </div>
              <PWAInstallButton compact />
            </div>

            <div className="mt-12 lg:mt-20">
              <p className="text-xs font-medium text-[#1F7A70]">المرحلة 1 · الأساس التشغيلي والأمان</p>
              <h1 className="mt-3 text-3xl font-bold leading-snug text-[#22304A] lg:text-4xl [text-wrap:balance]">
                إدارة هادئة ودقيقة لمراكز التخسيس والعلاج الطبيعي
              </h1>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#5C6B82]">
                تقويم واضح في واجهة العمل، ملفات مرضى موحدة مع كشف ودمج التكرار، تاريخ طبي معزول
                للأطباء والأخصائيين، وإقرارات موقعة إلكترونياً داخل بيئة محمية.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-3 gap-6 border-t border-[#E5EAF0] pt-6">
              <div>
                <div className="text-lg font-semibold text-[#22304A] tabular-nums">49</div>
                <div className="mt-0.5 text-xs text-[#5C6B82]">مجموعة موثقة</div>
              </div>
              <div>
                <div className="text-lg font-semibold text-[#22304A] tabular-nums">6</div>
                <div className="mt-0.5 text-xs text-[#5C6B82]">أدوار وصلاحيات</div>
              </div>
              <div>
                <div className="text-lg font-semibold text-[#22304A]">Google</div>
                <div className="mt-0.5 text-xs text-[#5C6B82]">تحقق بخطوتين</div>
              </div>
            </div>
          </div>

          <div className="mt-10 text-xs text-[#8896AA]">
            بيانات المرضى والمدفوعات بالقروش المصرية (EGP) · لا حذف نهائي للسجلات الطبية والمالية.
          </div>
        </section>

        {/* Left panel (end in RTL): Sign in + Isolated Sandbox entry */}
        <section className="flex flex-1 items-center justify-center px-6 py-8 lg:px-12 lg:py-14">
          <div className="w-full max-w-lg rounded-xl border border-[#E5EAF0] bg-white p-6 sm:p-8">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#22304A]">
              <ShieldCheck className="h-4 w-4 text-[#1F7A70]" />
              <span>الدخول إلى النظام</span>
            </div>
            <p className="mt-1 text-xs text-[#5C6B82]">
              سجّل بحساب Google للبيئة الفعلية (Firestore)، أو اختر دوراً للدخول إلى البيئة التجريبية المنفصلة.
            </p>

            {/* Production Google Sign-in */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loadingGoogle}
              className="mt-5 flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-[#CFD8E3] bg-white px-4 py-2.5 text-sm font-medium text-[#22304A] hover:bg-[#F5F7FA] transition-colors disabled:opacity-60 cursor-pointer"
            >
              <LogIn className="h-4 w-4 text-[#1F7A70]" />
              <span>{loadingGoogle ? 'جاري التحقق من الهوية...' : 'تسجيل الدخول بحساب Google (الإنتاج)'}</span>
            </button>

            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#E5EAF0]" />
              <span className="text-xs text-[#8896AA]">أو البيئة التجريبية المنفصلة</span>
              <div className="h-px flex-1 bg-[#E5EAF0]" />
            </div>

            {/* Sandbox role selector */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {ROLE_LIST.map((role) => {
                const active = selectedRole === role.key;
                return (
                  <button
                    key={role.key}
                    type="button"
                    onClick={() => setSelectedRole(role.key)}
                    className={`min-h-[44px] rounded-lg border px-3 py-2 text-start text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1F7A70] bg-[#EBF4F3] text-[#1F7A70] font-semibold'
                        : 'border-[#E5EAF0] bg-[#FAFBFC] text-[#22304A] hover:border-[#CFD8E3]'
                    }`}
                  >
                    <div className="whitespace-nowrap">{role.label}</div>
                    <div className="mt-0.5 text-[11px] font-normal text-[#5C6B82]">
                      {role.requires2FA ? 'حساب Google 2FA' : 'دخول مباشر'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 rounded-lg bg-[#FAFBFC] p-3 text-xs leading-relaxed text-[#5C6B82]">
              {ROLE_LIST.find((r) => r.key === selectedRole)?.description}
            </div>

            <button
              type="button"
              onClick={() => loginSandbox(selectedRole)}
              className="mt-5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#1F7A70] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#186259] transition-colors cursor-pointer"
            >
              <span>دخول البيئة التجريبية ({ROLE_LIST.find((r) => r.key === selectedRole)?.label})</span>
              <ArrowLeft className="h-4 w-4" />
            </button>

            <p className="mt-4 text-center text-[11px] text-[#8896AA]">
              المرضى لا يسجلون دخولاً للنظام · البيانات التجريبية وهمية ومعزولة تماماً.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
