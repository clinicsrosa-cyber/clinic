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
            ? 'inline-flex items-center gap-2 rounded-lg border border-[#E5EAF0] bg-white px-3 py-2 text-xs font-medium text-[#22304A] hover:bg-[#F3F6F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center gap-2 rounded-lg bg-[#1F7A70] px-4 py-2 text-sm font-medium text-white hover:bg-[#186259] transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="h-4 w-4" />
        <span>تثبيت التطبيق</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#22304A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-lg">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-[#22304A]">تثبيت تطبيق إتقان على الجهاز</h3>
                <p className="mt-1 text-xs text-[#5C6B82]">
                  يعمل كـ تطبيق مستقل بواجهة سريعة وإتاحة أفضل دون شريط المتصفح.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#22304A]">
              {isIOS ? (
                <>
                  <p>1. اضغط على زر <strong>مشاركة (Share)</strong> في شريط Safari.</p>
                  <p>2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</p>
                  <p>3. اضغط <strong>إضافة</strong> ليظهر تطبيق إتقان على شاشتك.</p>
                </>
              ) : (
                <>
                  <p>1. من قائمة المتصفح (Chrome / Edge)، اختر <strong>تثبيت التطبيق</strong> أو أيقونة التثبيت في شريط العنوان.</p>
                  <p>2. وافق على التثبيت ليتم فتح <strong>إتقان</strong> كبرنامج مستقل على جهازك.</p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full rounded-lg bg-[#1F7A70] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#186259] transition-colors cursor-pointer"
            >
              حسناً
            </button>
          </div>
        </div>
      )}
    </>
  );
}
