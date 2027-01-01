import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: Props) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useI18n();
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
            ? 'inline-flex min-h-[44px] items-center gap-2 rosa-leaf-sm border border-[#E2E7DC] bg-transparent px-4 py-2 text-xs font-bold text-[#0B3F3A] transition-colors duration-150 hover:bg-[#0B3F3A]/5 whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-5 py-2.5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        <span>{t.pwa.installBtn}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/35 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-[#0B3F3A]">{t.pwa.guideTitle}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#4E615C]">
                  {t.pwa.guideSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rosa-leaf-sm text-[#4E615C] transition-colors duration-150 hover:bg-[#0B3F3A]/5 hover:text-[#0B3F3A] cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-5 space-y-3 text-sm leading-relaxed text-[#0B3F3A]">
              {isIOS ? (
                <>
                  <p>{t.pwa.iosStep1}</p>
                  <p>{t.pwa.iosStep2}</p>
                  <p>{t.pwa.iosStep3}</p>
                </>
              ) : (
                <>
                  <p>{t.pwa.desktopStep1}</p>
                  <p>{t.pwa.desktopStep2}</p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 min-h-[44px] w-full rosa-leaf-btn bg-[#0B3F3A] px-5 py-2.5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] cursor-pointer"
            >
              {t.common.ok}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
