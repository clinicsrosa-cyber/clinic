import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: Props) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#DCE2D8] bg-transparent px-4 py-2 text-xs font-bold text-[#0B3F3A] transition-colors duration-150 hover:bg-[#0B3F3A]/5 whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B3F3A] px-5 py-2.5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="h-4 w-4" />
        <span>تثبيت التطبيق</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/35 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#DCE2D8] bg-[#FAFBF5] p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-[#0B3F3A]">تثبيت التطبيق على الجهاز</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#4E615C]">
                  يعمل كتطبيق مستقل لسرعة الوصول من الشاشة الرئيسية.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#4E615C] transition-colors duration-150 hover:bg-[#0B3F3A]/5 hover:text-[#0B3F3A] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5 space-y-3 text-sm leading-relaxed text-[#0B3F3A]">
              {isIOS ? (
                <>
                  <p>1. اضغط على زر <strong>مشاركة (Share)</strong> في شريط Safari.</p>
                  <p>2. اختر <strong>إضافة إلى الشاشة الرئيسية</strong>.</p>
                  <p>3. اضغط <strong>إضافة</strong> ليظهر التطبيق على شاشتك.</p>
                </>
              ) : (
                <>
                  <p>1. من قائمة المتصفح، اختر <strong>تثبيت التطبيق</strong> أو أيقونة التثبيت في شريط العنوان.</p>
                  <p>2. وافق على التثبيت ليفتح التطبيق مباشرة من جهازك.</p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 min-h-[44px] w-full rounded-lg bg-[#0B3F3A] px-5 py-2.5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] cursor-pointer"
            >
              حسناً
            </button>
          </div>
        </div>
      )}
    </>
  );
}
