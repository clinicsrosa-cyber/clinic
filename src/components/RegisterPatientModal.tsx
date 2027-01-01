import { useMemo, useState } from 'react';
import { CreditCard, Loader2, X } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { patientInputSchema } from '../lib/validation';
import type { Patient } from '../types/domain';

interface Props {
  open: boolean;
  defaultBranchId?: string;
  initialCardToken?: string;
  onClose: () => void;
  onCreated: (patient: Patient) => void;
}

export function RegisterPatientModal({
  open,
  defaultBranchId,
  initialCardToken = '',
  onClose,
  onCreated,
}: Props) {
  const { accessibleBranches, activeBranchId, packageTemplates, patientCards, savePatient } = useItqan();
  const { t, lang } = useI18n();
  const isEn = lang === 'en';

  const startBranchId = defaultBranchId || activeBranchId || accessibleBranches[0]?.id || '';

  const [form, setForm] = useState({
    branchId: startBranchId,
    fullName: '',
    phone: '',
    secondaryPhone: '',
    gender: 'female' as 'female' | 'male',
    birthDate: '',
    city: 'الإسكندرية',
    source: 'زيارة مباشرة',
    offerId: '',
    offerName: '',
    whatsappConsent: false,
    whatsappConsentAt: '',
    emergencyName: '',
    emergencyPhone: '',
    notes: '',
  });
  const [linkCardInput, setLinkCardInput] = useState(initialCardToken);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const availableBranchCards = useMemo(
    () =>
      patientCards
        .filter((c) => c.branchId === form.branchId && c.status === 'available' && c.patientId === '')
        .sort((a, b) => (a.cardNumber || a.id).localeCompare(b.cardNumber || b.id)),
    [patientCards, form.branchId]
  );

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const selectedOffer = packageTemplates.find((tpl) => tpl.id === form.offerId);
    const parsed = patientInputSchema.safeParse({
      ...form,
      offerName: selectedOffer?.name || '',
      whatsappConsentAt: form.whatsappConsent ? new Date().toISOString() : '',
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ||
          (isEn ? 'Please review the patient details.' : 'راجع البيانات المدخلة.')
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await savePatient(parsed.data, undefined, linkCardInput.trim() || undefined);
      setForm({
        branchId: startBranchId,
        fullName: '',
        phone: '',
        secondaryPhone: '',
        gender: 'female',
        birthDate: '',
        city: 'الإسكندرية',
        source: 'زيارة مباشرة',
        offerId: '',
        offerName: '',
        whatsappConsent: false,
        whatsappConsentAt: '',
        emergencyName: '',
        emergencyPhone: '',
        notes: '',
      });
      setLinkCardInput('');
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? 'Could not register patient.' : 'تعذر تسجيل المريض.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B3F3A]/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rosa-register-patient-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-xl sm:rounded-xl border border-[#E2E7DC] bg-white p-6 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3.5">
          <h2 id="rosa-register-patient-title" className="text-base font-bold text-[#0B3F3A]">
            {isEn ? 'Register New Patient' : 'تسجيل مريض جديد'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[#0B3F3A]">{t.staff.fullName}</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder={isEn ? 'e.g. Sara Mohamed Ali' : 'مثال: سارة محمد علي'}
              className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {isEn ? 'Mobile Phone (Egypt)' : 'رقم الموبايل (مصر)'}
              </label>
              <input
                required
                type="tel"
                dir="ltr"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="01012345678"
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">{t.common.branch}</label>
              <select
                value={form.branchId}
                onChange={(e) => {
                  setForm({ ...form, branchId: e.target.value });
                  setLinkCardInput('');
                }}
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              >
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">{t.patients.colGender}</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as 'female' | 'male' })}
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              >
                <option value="female">{t.patients.female}</option>
                <option value="male">{t.patients.male}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {isEn ? 'Date of Birth' : 'تاريخ الميلاد'}
              </label>
              <input
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {isEn ? 'Source' : 'المصدر'}
              </label>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              >
                <option value="زيارة مباشرة">{isEn ? 'Walk-in' : 'زيارة مباشرة'}</option>
                <option value="توصية مريض">{isEn ? 'Patient referral' : 'توصية مريض'}</option>
                <option value="إنستجرام">{isEn ? 'Instagram' : 'إنستجرام'}</option>
                <option value="واتساب">{isEn ? 'WhatsApp' : 'واتساب'}</option>
                <option value="بحث جوجل">{isEn ? 'Google Search' : 'بحث جوجل'}</option>
                <option value="عرض / باقة">{isEn ? 'Offer / Package' : 'عرض / باقة'}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {isEn ? 'Secondary Phone' : 'رقم بديل (اختياري)'}
              </label>
              <input
                type="tel"
                dir="ltr"
                value={form.secondaryPhone}
                onChange={(e) => setForm({ ...form, secondaryPhone: e.target.value })}
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {isEn ? 'Acquisition Offer (optional)' : 'العرض الذي جاء منه المريض (اختياري)'}
              </label>
              <select
                value={form.offerId}
                onChange={(e) => {
                  const id = e.target.value;
                  const match = packageTemplates.find((tpl) => tpl.id === id);
                  setForm({ ...form, offerId: id, offerName: match?.name || '' });
                }}
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              >
                <option value="">{isEn ? 'No specific offer' : 'بدون عرض محدد'}</option>
                {packageTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                    {tpl.isOffer ? (isEn ? ' (Offer)' : ' (عرض)') : ''}
                    {tpl.endDate ? (isEn ? ` — until ${tpl.endDate}` : ` — حتى ${tpl.endDate}`) : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Atomic Available Membership Card Link */}
          <div className="rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3F3A]">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Link Available Membership Card (optional)'
                  : 'ربط كارت عضوية متاح في نفس العملية (اختياري)'}
              </span>
            </div>
            <input
              dir="ltr"
              value={linkCardInput}
              onChange={(e) => setLinkCardInput(e.target.value)}
              placeholder={isEn ? 'Scan QR or type ROSA-0002' : 'امسح QR أو اكتب رقم الكارت مثل ROSA-0002'}
              className="min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
            />
            {availableBranchCards.length > 0 && (
              <select
                value={
                  availableBranchCards.find(
                    (c) =>
                      c.token === linkCardInput.trim() ||
                      (c.cardNumber && c.cardNumber.toUpperCase() === linkCardInput.trim().toUpperCase())
                  )?.token || ''
                }
                onChange={(e) => setLinkCardInput(e.target.value)}
                className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-bold text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              >
                <option value="">
                  {isEn
                    ? `Select from ${availableBranchCards.length} available cards`
                    : `أو اختر من الكروت المتاحة (${availableBranchCards.length})`}
                </option>
                {availableBranchCards.map((c) => (
                  <option key={c.id} value={c.token}>
                    {c.cardNumber || c.id} — {isEn ? 'Available' : 'متاح'}
                  </option>
                ))}
              </select>
            )}
          </div>

          <label className="flex min-h-[44px] items-center gap-2 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-3 text-xs font-bold text-[#0B3F3A] cursor-pointer">
            <input
              type="checkbox"
              checked={form.whatsappConsent}
              onChange={(e) => setForm({ ...form, whatsappConsent: e.target.checked })}
              className="h-4 w-4 accent-[#0B3F3A]"
            />
            <span>
              {isEn
                ? 'Patient consents to administrative WhatsApp messages'
                : 'موافقة المريض على استقبال رسائل واتساب الإدارية (تأكيد، تذكير، رصيد)'}
            </span>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {isEn ? 'Emergency Contact' : 'جهة اتصال للطوارئ'}
              </label>
              <input
                value={form.emergencyName}
                onChange={(e) => setForm({ ...form, emergencyName: e.target.value })}
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">
                {isEn ? 'Emergency Phone' : 'رقم الطوارئ'}
              </label>
              <input
                dir="ltr"
                value={form.emergencyPhone}
                onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })}
                className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-bold text-[#7D221A]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] px-4 text-sm font-bold text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin text-[#B8CD34]" aria-hidden="true" />}
              <span>{isEn ? 'Create File' : 'إنشاء الملف'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
