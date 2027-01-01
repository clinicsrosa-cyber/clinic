import { Globe } from 'lucide-react';
import { useI18n } from '../context/I18nContext';

interface Props {
  compact?: boolean;
  className?: string;
}

export function LanguageToggle({ compact = false, className = '' }: Props) {
  const { lang, t, toggleLang } = useI18n();
  const nextLabel = lang === 'ar' ? t.lang.switchToEn : t.lang.switchToAr;

  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-bold text-[#0B3F3A] transition-colors duration-150 hover:border-[#0B3F3A] whitespace-nowrap shrink-0 cursor-pointer ${
        compact ? 'min-w-[44px]' : 'px-3.5'
      } ${className}`}
    >
      <Globe className="h-4 w-4 shrink-0 text-[#4E615C]" aria-hidden="true" />
      <span>{nextLabel}</span>
    </button>
  );
}
