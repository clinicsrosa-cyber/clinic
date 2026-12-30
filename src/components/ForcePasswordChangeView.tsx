import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, LogOut } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { changePasswordSchema } from '../lib/validation';

export function ForcePasswordChangeView() {
  const { session, completeFirstPasswordChange, logout } = useItqan();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const parsed = changePasswordSchema.safeParse({ newPassword, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'راجع كلمة السر المدخلة.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await completeFirstPasswordChange(parsed.data.newPassword);
      if (!result.ok) {
        setError(result.errorMessage || 'تعذر تحديث كلمة السر.');
      } else {
        setNewPassword('');
        setConfirmPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFBF5] text-[#0B3F3A] flex flex-col">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
        <div className="mb-8 flex flex-col items-start">
          <div className="h-20 w-20 overflow-hidden rounded-full bg-white border border-[#DCE2D8]">
            <img
              src="/rosa-logo.jpg"
              alt="عيادات روزا"
              className="h-full w-full scale-[1.09] object-cover"
            />
          </div>
          <div className="mt-6 h-[3px] w-10 bg-[#B8CD34]" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-extrabold text-[#0B3F3A]">
            تغيير كلمة السر مطلوب
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#4E615C]">
            مرحباً {session?.fullName}. لحماية حسابك، يرجى تعيين كلمة سر خاصة بك قبل الدخول إلى النظام.
          </p>
        </div>

        <section
          aria-label="تعيين كلمة السر الجديدة"
          className="rounded-xl border border-[#DCE2D8] bg-white p-6 sm:p-8"
        >
          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-lg border border-[#DFB8B4] bg-[#FCF4F3] px-3.5 py-3 text-sm text-[#7D221A]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="rosa-new-password"
                className="block text-sm font-bold text-[#0B3F3A]"
              >
                كلمة السر الجديدة
              </label>
              <div className="relative mt-1.5">
                <input
                  id="rosa-new-password"
                  type={showNew ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  disabled={submitting}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="8 أحرف على الأقل"
                  className="min-h-[48px] w-full rounded-lg border border-[#C3CCC0] bg-[#FAFBF5] ps-4 pe-12 text-start text-sm text-[#0B3F3A] placeholder:text-[#8A9793] focus:border-[#0B3F3A] focus:bg-white focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  className="absolute end-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#4E615C] hover:bg-[#0B3F3A]/5 hover:text-[#0B3F3A] cursor-pointer"
                  aria-label={showNew ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="rosa-confirm-password"
                className="block text-sm font-bold text-[#0B3F3A]"
              >
                تأكيد كلمة السر الجديدة
              </label>
              <div className="relative mt-1.5">
                <input
                  id="rosa-confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  disabled={submitting}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="أعد كتابة كلمة السر"
                  className="min-h-[48px] w-full rounded-lg border border-[#C3CCC0] bg-[#FAFBF5] ps-4 pe-12 text-start text-sm text-[#0B3F3A] placeholder:text-[#8A9793] focus:border-[#0B3F3A] focus:bg-white focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  className="absolute end-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#4E615C] hover:bg-[#0B3F3A]/5 hover:text-[#0B3F3A] cursor-pointer"
                  aria-label={showConfirm ? 'إخفاء تأكيد كلمة السر' : 'إظهار تأكيد كلمة السر'}
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#082F2B] disabled:opacity-65 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin text-[#B8CD34]" aria-hidden="true" />}
              <span>{submitting ? 'جاري حفظ كلمة السر...' : 'حفظ ومتابعة الدخول'}</span>
            </button>
          </form>

          <button
            type="button"
            onClick={() => void logout()}
            disabled={submitting}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#DCE2D8] bg-white px-4 text-sm font-bold text-[#4E615C] hover:border-[#0B3F3A] hover:text-[#0B3F3A] cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>تسجيل الخروج</span>
          </button>
        </section>
      </main>
    </div>
  );
}
