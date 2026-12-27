import { useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { settingsInputSchema } from '../lib/validation';
import { PWAInstallButton } from './PWAInstallButton';

const COLLECTION_GROUPS = [
  {
    title: 'الهيكل والصلاحيات (المرحلة 1)',
    items: 'branches · users · shifts · attendance · leaves · settings · auditLog · errorLog',
  },
  {
    title: 'المرضى والملف الطبي (المرحلة 1–2)',
    items: 'patients · medicalProfiles · visits · labResults · consents · privacyRequests · leads',
  },
  {
    title: 'التقويم والخدمات والخطط (المرحلة 1–2)',
    items: 'services · rooms · devices · appointments · waitlist · packageTemplates · patientPackages · sessions · measurements · physioAssessments · dietPlans · exercisePlans · prescriptions · injections',
  },
  {
    title: 'المالية والمحاسبة بالقروش (المرحلة 3)',
    items: 'invoices · installments · payments · refunds · coupons · expenses · cashDrawers · cashClosings · commissions',
  },
  {
    title: 'المخزون والتواصل (المرحلة 3)',
    items: 'items · stockBatches · stockMovements · transfers · suppliers · purchases · maintenance · messageTemplates · messageLog · ratings · notifications',
  },
];

export function SettingsView() {
  const { session, settings, saveSettings, resetSandbox } = useItqan();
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
      setError(parsed.error.issues[0]?.message || 'راجع القيم المدخلة.');
      return;
    }
    await saveSettings(parsed.data);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#22304A]">إعدادات المركز</h1>
          <p className="mt-1 text-xs text-[#5C6B82]">
            العملة: جنيه مصري (تُحفظ المبالغ بالقروش كأعداد صحيحة) · البيئة:{' '}
            {session?.environment === 'production' ? 'الإنتاج (Firestore)' : 'تجريبية منفصلة (Sandbox)'}
          </p>
        </div>
        <PWAInstallButton compact />
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-[#E5EAF0] bg-white p-6 space-y-5">
        <div className="border-b border-[#EDF1F5] pb-3.5">
          <h2 className="text-sm font-semibold text-[#22304A]">الهوية التشغيلية ومواعيد العمل</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className="block text-xs font-medium text-[#22304A]">اسم المركز</label>
            <input
              disabled={!canEdit}
              value={form.centerName}
              onChange={(e) => setForm({ ...form, centerName: e.target.value })}
              className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm disabled:bg-[#FAFBFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#22304A]">رقم الترخيص الطبي</label>
            <input
              dir="ltr"
              disabled={!canEdit}
              value={form.licenseNo}
              onChange={(e) => setForm({ ...form, licenseNo: e.target.value })}
              className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums disabled:bg-[#FAFBFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#22304A]">الرقم الضريبي</label>
            <input
              dir="ltr"
              disabled={!canEdit}
              value={form.taxId}
              onChange={(e) => setForm({ ...form, taxId: e.target.value })}
              className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums disabled:bg-[#FAFBFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#22304A]">بداية يوم العمل</label>
            <input
              type="time"
              disabled={!canEdit}
              value={form.workDayStart}
              onChange={(e) => setForm({ ...form, workDayStart: e.target.value })}
              className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums disabled:bg-[#FAFBFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#22304A]">نهاية يوم العمل</label>
            <input
              type="time"
              disabled={!canEdit}
              value={form.workDayEnd}
              onChange={(e) => setForm({ ...form, workDayEnd: e.target.value })}
              className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums disabled:bg-[#FAFBFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#22304A]">مدة خانة التقويم</label>
            <select
              disabled={!canEdit}
              value={form.slotDurationMin}
              onChange={(e) => setForm({ ...form, slotDurationMin: Number(e.target.value) })}
              className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm disabled:bg-[#FAFBFC]"
            >
              <option value={15}>15 دقيقة</option>
              <option value={30}>30 دقيقة</option>
              <option value={45}>45 دقيقة</option>
              <option value={60}>60 دقيقة</option>
            </select>
          </div>
        </div>

        <div className="border-t border-[#EDF1F5] pt-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#22304A]">
            <ShieldCheck className="h-4 w-4 text-[#1F7A70]" />
            <span>سياسات الأمان والجلسات</span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#22304A]">
                الخروج التلقائي عند الخمول (دقائق)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                disabled={!canEdit}
                value={form.idleTimeoutMin}
                onChange={(e) => setForm({ ...form, idleTimeoutMin: Number(e.target.value) })}
                className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums disabled:bg-[#FAFBFC]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#22304A]">اسم مرسل واتساب</label>
              <input
                dir="ltr"
                disabled={!canEdit}
                value={form.whatsappSenderName}
                onChange={(e) => setForm({ ...form, whatsappSenderName: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm disabled:bg-[#FAFBFC]"
              />
            </div>
          </div>

          <div className="mt-4 space-y-2.5 text-xs text-[#22304A]">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={form.enforce2FAForManagers}
                onChange={(e) => setForm({ ...form, enforce2FAForManagers: e.target.checked })}
                className="h-4 w-4 accent-[#1F7A70]"
              />
              <span>سياسة التحقق بخطوتين للمديرين (تُدار حالياً عبر حساب Google نفسه — TOTP الداخلي مخفي مؤقتاً)</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={form.enforceBranchIsolation}
                onChange={(e) => setForm({ ...form, enforceBranchIsolation: e.target.checked })}
                className="h-4 w-4 accent-[#1F7A70]"
              />
              <span>عزل البيانات بين الفروع لغير مدير النظام</span>
            </label>
          </div>
        </div>

        {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

        {canEdit && (
          <div className="flex items-center justify-between gap-3 border-t border-[#EDF1F5] pt-4">
            {session?.environment === 'sandbox' ? (
              <button
                type="button"
                onClick={resetSandbox}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6B82] hover:text-[#22304A] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>إعادة ضبط البيانات التجريبية</span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="rounded-lg bg-[#1F7A70] px-5 py-2 text-sm font-medium text-white hover:bg-[#186259] cursor-pointer"
            >
              حفظ الإعدادات
            </button>
          </div>
        )}
      </form>

      {/* Architecture Documentation Overview */}
      <section className="rounded-xl border border-[#E5EAF0] bg-white p-6">
        <h2 className="text-sm font-semibold text-[#22304A]">
          هيكلة قاعدة البيانات الموثقة (49 مجموعة تحت <span dir="ltr">centers/&#123;centerId&#125;</span>)
        </h2>
        <p className="mt-1 text-xs text-[#5C6B82]">
          كل سجل يتضمن <span dir="ltr">branchId</span> وتواريخ الخادم ومنشئ السجل. التفاصيل الكاملة والفهارس في{' '}
          <span dir="ltr">docs/DATA_MODEL.md</span> و<span dir="ltr">firebase-blueprint.json</span> و<span dir="ltr">firestore.indexes.json</span>.
        </p>
        <div className="mt-4 divide-y divide-[#EDF1F5]">
          {COLLECTION_GROUPS.map((g) => (
            <div key={g.title} className="py-3">
              <div className="text-xs font-semibold text-[#22304A]">{g.title}</div>
              <div className="mt-1 text-xs leading-relaxed text-[#5C6B82]" dir="ltr">
                {g.items}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
