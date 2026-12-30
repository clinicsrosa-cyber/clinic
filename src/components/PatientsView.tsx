import { useMemo, useState } from 'react';
import { Plus, X, AlertTriangle, GitMerge, ChevronLeft, Search } from 'lucide-react';
import { useItqan, type DuplicateGroup } from '../context/ItqanContext';
import { formatEgyptPhoneDisplay, normalizeArabicName } from '../lib/money';
import { getRoleMeta } from '../lib/rbac';
import { patientInputSchema } from '../lib/validation';
import type { Patient } from '../types/domain';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

export function PatientsView({ onOpenPatient }: Props) {
  const {
    session,
    patients,
    branches,
    packageTemplates,
    activeBranchId,
    duplicateGroups,
    savePatient,
    mergePatients,
  } = useItqan();

  const canMerge = session ? getRoleMeta(session.role).canMergePatients : false;
  const isSysAdmin = session?.role === 'system_admin';

  const [queryText, setQueryText] = useState('');
  const [branchScope, setBranchScope] = useState<'current' | 'all'>(isSysAdmin ? 'all' : 'current');
  const [showMerged, setShowMerged] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [mergeGroup, setMergeGroup] = useState<DuplicateGroup | null>(null);
  const [primaryId, setPrimaryId] = useState<string>('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    branchId: activeBranchId,
    fullName: '',
    phone: '',
    secondaryPhone: '',
    nationalIdLast4: '',
    gender: 'female' as 'female' | 'male',
    birthDate: '',
    city: 'القاهرة',
    source: 'زيارة مباشرة',
    offerId: '',
    offerName: '',
    whatsappConsent: false,
    whatsappConsentAt: '',
    emergencyName: '',
    emergencyPhone: '',
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = normalizeArabicName(queryText);
    const digits = queryText.replace(/\D/g, '');
    return patients.filter((p) => {
      if (!showMerged && p.status === 'merged') return false;
      if (branchScope === 'current' && p.branchId !== activeBranchId) return false;
      if (!q && !digits) return true;
      const matchesName = normalizeArabicName(p.fullName).includes(q);
      const matchesFile = p.fileNo.toLowerCase().includes(queryText.trim().toLowerCase());
      const matchesPhone = digits ? p.phone.includes(digits) : false;
      return matchesName || matchesFile || matchesPhone;
    });
  }, [patients, showMerged, branchScope, activeBranchId, queryText]);

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const selectedOffer = packageTemplates.find((t) => t.id === form.offerId);
    const parsed = patientInputSchema.safeParse({
      ...form,
      offerName: selectedOffer?.name || '',
      whatsappConsentAt: form.whatsappConsent ? new Date().toISOString() : '',
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'راجع البيانات المدخلة.');
      return;
    }
    const created = await savePatient(parsed.data);
    setCreateOpen(false);
    setForm({
      branchId: activeBranchId,
      fullName: '',
      phone: '',
      secondaryPhone: '',
      nationalIdLast4: '',
      gender: 'female',
      birthDate: '',
      city: 'القاهرة',
      source: 'زيارة مباشرة',
      offerId: '',
      offerName: '',
      whatsappConsent: false,
      whatsappConsentAt: '',
      emergencyName: '',
      emergencyPhone: '',
      notes: '',
    });
    onOpenPatient(created.id);
  };

  const openMergeModal = (group: DuplicateGroup) => {
    setMergeGroup(group);
    setPrimaryId(group.patients[0]?.id || '');
  };

  const handleMerge = async () => {
    if (!mergeGroup || !primaryId) return;
    const duplicates = mergeGroup.patients.filter((p) => p.id !== primaryId);
    for (const dup of duplicates) {
      await mergePatients(primaryId, dup.id);
    }
    setMergeGroup(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#22304A]">المرضى</h1>
          <p className="mt-1 text-xs text-[#5C6B82] tabular-nums">
            {filtered.length} ملف · أرشفة ودمج آمن بدون حذف نهائي للسجلات.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm((f) => ({ ...f, branchId: activeBranchId }));
            setError('');
            setCreateOpen(true);
          }}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1F7A70] px-4 py-2 text-xs font-medium text-white hover:bg-[#186259] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>تسجيل مريض</span>
        </button>
      </div>

      {/* Duplicate Alert Strip */}
      {canMerge && duplicateGroups.length > 0 && (
        <div className="rounded-xl border border-[#F0D9C8] bg-[#FBF1EA]/70 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <GitMerge className="mt-0.5 h-4 w-4 shrink-0 text-[#8F492C]" />
              <div>
                <h2 className="text-sm font-semibold text-[#22304A]">
                  تم رصد {duplicateGroups.length} حالة محتملة لملفات مكررة
                </h2>
                <p className="mt-0.5 text-xs text-[#5C6B82]">
                  {duplicateGroups[0].patients.map((p) => `${p.fullName} (${p.fileNo})`).join(' · ')} —{' '}
                  {duplicateGroups[0].reason}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openMergeModal(duplicateGroups[0])}
              className="min-h-[38px] rounded-lg border border-[#8F492C]/30 bg-white px-4 py-1.5 text-xs font-semibold text-[#8F492C] hover:bg-[#FBF1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              مراجعة ودمج الآن
            </button>
          </div>
        </div>
      )}

      {/* Search & filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8896AA]" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="تصفية بالاسم، رقم الملف، أو الموبايل..."
            className="h-10 w-full rounded-lg border border-[#E5EAF0] bg-white pr-9 pl-3 text-sm focus:border-[#1F7A70] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {isSysAdmin && (
            <div className="inline-flex rounded-lg bg-[#F1F4F8] p-1">
              <button
                type="button"
                onClick={() => setBranchScope('current')}
                className={`rounded-md px-3 py-1 font-medium cursor-pointer ${
                  branchScope === 'current' ? 'bg-white text-[#22304A] shadow-xs' : 'text-[#5C6B82]'
                }`}
              >
                الفرع الحالي
              </button>
              <button
                type="button"
                onClick={() => setBranchScope('all')}
                className={`rounded-md px-3 py-1 font-medium cursor-pointer ${
                  branchScope === 'all' ? 'bg-white text-[#22304A] shadow-xs' : 'text-[#5C6B82]'
                }`}
              >
                كل الفروع
              </button>
            </div>
          )}
          <label className="inline-flex items-center gap-1.5 text-[#5C6B82] cursor-pointer">
            <input
              type="checkbox"
              checked={showMerged}
              onChange={(e) => setShowMerged(e.target.checked)}
              className="h-4 w-4 accent-[#1F7A70]"
            />
            <span>إظهار المدموجة</span>
          </label>
        </div>
      </div>

      {/* Patient Rows */}
      <div className="overflow-hidden rounded-xl border border-[#E5EAF0] bg-white">
        <div className="divide-y divide-[#EDF1F5]">
          {filtered.map((p: Patient) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onOpenPatient(p.id)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start hover:bg-[#FAFBFC] transition-colors cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[#22304A]">{p.fullName}</span>
                  {p.hasActiveContraindication && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B42318]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>مانع طبي</span>
                    </span>
                  )}
                  {p.status === 'merged' && (
                    <span className="text-[11px] font-medium text-[#8F492C]">مدمج (مؤرشف)</span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5C6B82] tabular-nums">
                  <span>{p.fileNo}</span>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr">{formatEgyptPhoneDisplay(p.phone)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{branchName(p.branchId)}</span>
                  {p.offerName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#0B3F3A]">عرض: {p.offerName}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{p.hasSignedPrivacyConsent ? 'إقرار خصوصية موقع' : 'بدون إقرار خصوصية'}</span>
                </div>
              </div>
              <ChevronLeft className="h-4 w-4 shrink-0 text-[#8896AA]" />
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-5 py-12 text-center text-sm text-[#8896AA]">
              لا توجد ملفات مطابقة للبحث الحالي.
            </div>
          )}
        </div>
      </div>

      {/* Create Patient Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#22304A]/40 p-0 sm:items-center sm:p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-t-2xl sm:rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-3.5">
              <h2 className="text-base font-semibold text-[#22304A]">تسجيل مريض جديد</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#22304A]">الاسم الكامل</label>
                <input
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="مثال: سارة محمد علي"
                  className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">رقم الموبايل (مصر)</label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="01012345678"
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">الفرع</label>
                  <select
                    value={form.branchId}
                    onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">النوع</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value as 'female' | 'male' })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  >
                    <option value="female">أنثى</option>
                    <option value="male">ذكر</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">تاريخ الميلاد</label>
                  <input
                    type="date"
                    value={form.birthDate}
                    onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">آخر 4 أرقام من القومي</label>
                  <input
                    dir="ltr"
                    maxLength={4}
                    value={form.nationalIdLast4}
                    onChange={(e) =>
                      setForm({ ...form, nationalIdLast4: e.target.value.replace(/\D/g, '').slice(0, 4) })
                    }
                    placeholder="4821"
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">المصدر</label>
                  <select
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  >
                    <option value="زيارة مباشرة">زيارة مباشرة</option>
                    <option value="توصية مريض">توصية مريض</option>
                    <option value="إنستجرام">إنستجرام</option>
                    <option value="واتساب">واتساب</option>
                    <option value="بحث جوجل">بحث جوجل</option>
                    <option value="عرض / باقة">عرض / باقة</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#22304A]">العرض الذي جاء منه المريض (اختياري)</label>
                  <select
                    value={form.offerId}
                    onChange={(e) => {
                      const id = e.target.value;
                      const match = packageTemplates.find((t) => t.id === id);
                      setForm({ ...form, offerId: id, offerName: match?.name || '' });
                    }}
                    className="mt-1 h-11 w-full rounded-lg border border-[#CFD8E3] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  >
                    <option value="">بدون عرض محدد</option>
                    {packageTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.isOffer ? ' (عرض)' : ''}
                        {t.endDate ? ` — حتى ${t.endDate}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="sm:col-span-2 flex min-h-[44px] items-center gap-2 rounded-lg border border-[#DCE2D8] bg-[#FAFBF5] px-3 text-xs font-semibold text-[#0B3F3A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.whatsappConsent}
                    onChange={(e) => setForm({ ...form, whatsappConsent: e.target.checked })}
                    className="h-4 w-4 accent-[#0B3F3A]"
                  />
                  <span>موافقة المريض على استقبال رسائل واتساب الإدارية (تأكيد، تذكير، رصيد)</span>
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">جهة اتصال للطوارئ</label>
                  <input
                    value={form.emergencyName}
                    onChange={(e) => setForm({ ...form, emergencyName: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#22304A]">رقم الطوارئ</label>
                  <input
                    dir="ltr"
                    value={form.emergencyPhone}
                    onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm tabular-nums focus:border-[#1F7A70] focus:outline-none"
                  />
                </div>
              </div>

              {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

              <div className="flex justify-end gap-2 border-t border-[#E5EAF0] pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-[#E5EAF0] px-4 py-2 text-sm text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#1F7A70] px-5 py-2 text-sm font-medium text-white hover:bg-[#186259] cursor-pointer"
                >
                  إنشاء الملف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Side-by-Side Merge Duplicates Modal */}
      {mergeGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#22304A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-2xl rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[#E5EAF0] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#22304A]">دمج السجلات المكررة</h2>
                <p className="mt-0.5 text-xs text-[#5C6B82]">
                  اختر الملف الأساسي الذي ستُنقل إليه جميع المواعيد والإقرارات والبيانات الطبية.
                  سيُؤرشف الملف الآخر ولا يُحذف نهائياً.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMergeGroup(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {mergeGroup.patients.map((p) => {
                const isPrimary = p.id === primaryId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPrimaryId(p.id)}
                    className={`rounded-xl border p-4 text-start transition-colors cursor-pointer ${
                      isPrimary
                        ? 'border-[#1F7A70] bg-[#EBF4F3]/60'
                        : 'border-[#E5EAF0] bg-[#FAFBFC] hover:border-[#CFD8E3]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#22304A] tabular-nums">{p.fileNo}</span>
                      <span className={isPrimary ? 'font-semibold text-[#1F7A70]' : 'text-[#8896AA]'}>
                        {isPrimary ? 'الملف الأساسي' : 'سيُؤرشف داخله'}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-semibold text-[#22304A]">{p.fullName}</div>
                    <div className="mt-1 space-y-1 text-xs text-[#5C6B82]">
                      <div dir="ltr" className="text-right tabular-nums">
                        {formatEgyptPhoneDisplay(p.phone)}
                      </div>
                      <div>{branchName(p.branchId)} · {p.source}</div>
                      <div>{p.hasSignedPrivacyConsent ? 'إقرار خصوصية موقع' : 'بدون إقرار خصوصية'}</div>
                      {p.notes && <div className="text-[11px]">{p.notes}</div>}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-[#E5EAF0] pt-4">
              <button
                type="button"
                onClick={() => setMergeGroup(null)}
                className="rounded-lg border border-[#E5EAF0] px-4 py-2 text-sm text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleMerge}
                className="rounded-lg bg-[#1F7A70] px-5 py-2 text-sm font-medium text-white hover:bg-[#186259] cursor-pointer"
              >
                تأكيد الدمج الآمن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
