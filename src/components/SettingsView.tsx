import { useState } from 'react';
import { Globe, RefreshCw, ShieldCheck } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { settingsInputSchema } from '../lib/validation';
import { PWAInstallButton } from './PWAInstallButton';

export function SettingsView() {
  const { session, settings, saveSettings, resetSandbox } = useItqan();
  const { t, lang, setLang } = useI18n();
  const canEdit = session ? getRoleMeta(session.role).canManageSettings : false;

  const [form, setForm] = useState({
    centerName: settings.centerName,
    taxId: settings.taxId,
    licenseNo: settings.licenseNo,
    slotDurationMin: settings.slotDurationMin,
    workDayStart: settings.workDayStart,
    workDayEnd: settings.workDayEnd,
    idleTimeoutMin: settings.idleTimeoutMin,
    enforce2FAForManagers: settings.enforce2FAForManagers,
    enforceBranchIsolation: settings.enforceBranchIsolation,
    whatsappSenderName: settings.whatsappSenderName,
  });
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = settingsInputSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || t.settings.reviewError);
      return;
    }
    await saveSettings(parsed.data);
  };

  const envLabel =
    session?.environment === 'production' ? t.settings.envProd : t.settings.envSandbox;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0B3F3A]">{t.settings.title}</h1>
          <p className="mt-1 text-sm text-[#4E615C]">{t.settings.subtitle(envLabel)}</p>
        </div>
        <PWAInstallButton compact />
      </div>

      {/* Language Selector */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-6">
        <div className="flex items-start gap-3">
          <Globe className="mt-0.5 h-5 w-5 shrink-0 text-[#0B3F3A]" aria-hidden="true" />
          <div className="flex-1">
            <h2 className="text-base font-bold text-[#0B3F3A]">
              {t.settings.languageSection}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#4E615C]">
              {t.settings.languageHint}
            </p>
            <div className="mt-4 inline-flex rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-1">
              <button
                type="button"
                onClick={() => setLang('ar')}
                aria-pressed={lang === 'ar'}
                className={`min-h-[44px] rosa-leaf-sm px-5 text-sm font-bold transition-colors cursor-pointer ${
                  lang === 'ar'
                    ? 'bg-[#B8CD34] text-[#0B3F3A]'
                    : 'text-[#4E615C] hover:text-[#0B3F3A]'
                }`}
              >
                {t.lang.arabic}
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                className={`min-h-[44px] rosa-leaf-sm px-5 text-sm font-bold transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#B8CD34] text-[#0B3F3A]'
                    : 'text-[#4E615C] hover:text-[#0B3F3A]'
                }`}
              >
                {t.lang.english}
              </button>
            </div>
          </div>
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        className="rosa-leaf-card border border-[#E2E7DC] bg-white p-6 space-y-5"
      >
        <div className="border-b border-[#E2E7DC] pb-3.5">
          <h2 className="text-base font-bold text-[#0B3F3A]">
            {t.settings.operationalSection}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className="block text-xs font-bold text-[#0B3F3A]">
              {t.settings.centerName}
            </label>
            <input
              disabled={!canEdit}
              value={form.centerName}
              onChange={(e) => setForm({ ...form, centerName: e.target.value })}
              className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3.5 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none disabled:bg-[#F8F9F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0B3F3A]">
              {t.settings.licenseNo}
            </label>
            <input
              dir="ltr"
              disabled={!canEdit}
              value={form.licenseNo}
              onChange={(e) => setForm({ ...form, licenseNo: e.target.value })}
              className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3.5 text-start text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none disabled:bg-[#F8F9F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0B3F3A]">
              {t.settings.taxId}
            </label>
            <input
              dir="ltr"
              disabled={!canEdit}
              value={form.taxId}
              onChange={(e) => setForm({ ...form, taxId: e.target.value })}
              className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3.5 text-start text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none disabled:bg-[#F8F9F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0B3F3A]">
              {t.settings.workDayStart}
            </label>
            <input
              type="time"
              disabled={!canEdit}
              value={form.workDayStart}
              onChange={(e) => setForm({ ...form, workDayStart: e.target.value })}
              className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3.5 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none disabled:bg-[#F8F9F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0B3F3A]">
              {t.settings.workDayEnd}
            </label>
            <input
              type="time"
              disabled={!canEdit}
              value={form.workDayEnd}
              onChange={(e) => setForm({ ...form, workDayEnd: e.target.value })}
              className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3.5 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none disabled:bg-[#F8F9F4]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#0B3F3A]">
              {t.settings.slotDuration}
            </label>
            <select
              disabled={!canEdit}
              value={form.slotDurationMin}
              onChange={(e) => setForm({ ...form, slotDurationMin: Number(e.target.value) })}
              className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none disabled:bg-[#F8F9F4]"
            >
              <option value={15}>{t.settings.minutesOption(15)}</option>
              <option value={30}>{t.settings.minutesOption(30)}</option>
              <option value={45}>{t.settings.minutesOption(45)}</option>
              <option value={60}>{t.settings.minutesOption(60)}</option>
            </select>
          </div>
        </div>

        <div className="border-t border-[#E2E7DC] pt-5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0B3F3A]">
            <ShieldCheck className="h-4 w-4 text-[#0B3F3A]" aria-hidden="true" />
            <span>{t.settings.securitySection}</span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {t.settings.idleTimeout}
              </label>
              <input
                type="number"
                min={1}
                max={120}
                disabled={!canEdit}
                value={form.idleTimeoutMin}
                onChange={(e) => setForm({ ...form, idleTimeoutMin: Number(e.target.value) })}
                className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3.5 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none disabled:bg-[#F8F9F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {t.settings.whatsappSender}
              </label>
              <input
                dir="ltr"
                disabled={!canEdit}
                value={form.whatsappSenderName}
                onChange={(e) => setForm({ ...form, whatsappSenderName: e.target.value })}
                className="mt-1.5 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3.5 text-start text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none disabled:bg-[#F8F9F4]"
              />
            </div>
          </div>

          <div className="mt-4 space-y-2.5 text-xs text-[#0B3F3A]">
            <label className="flex min-h-[44px] items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={form.enforce2FAForManagers}
                onChange={(e) => setForm({ ...form, enforce2FAForManagers: e.target.checked })}
                className="h-4 w-4 accent-[#0B3F3A]"
              />
              <span>{t.settings.enforce2FA}</span>
            </label>
            <label className="flex min-h-[44px] items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={form.enforceBranchIsolation}
                onChange={(e) => setForm({ ...form, enforceBranchIsolation: e.target.checked })}
                className="h-4 w-4 accent-[#0B3F3A]"
              />
              <span>{t.settings.enforceBranchIsolation}</span>
            </label>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-bold text-[#7D221A]">
            {error}
          </p>
        )}

        {canEdit && (
          <div className="flex items-center justify-between gap-3 border-t border-[#E2E7DC] pt-4">
            {session?.environment === 'sandbox' ? (
              <button
                type="button"
                onClick={resetSandbox}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.settings.resetSandbox}</span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white hover:bg-[#082F2B] cursor-pointer"
            >
              {t.settings.saveSettings}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
