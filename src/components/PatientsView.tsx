import { useMemo, useState } from 'react';
import { Plus, X, AlertTriangle, GitMerge, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan, type DuplicateGroup } from '../context/ItqanContext';
import { formatEgyptPhoneDisplay, normalizeArabicName } from '../lib/money';
import { getRoleMeta } from '../lib/rbac';
import type { Patient } from '../types/domain';
import { RegisterPatientModal } from './RegisterPatientModal';
import {
  getTomorrowReminderStatus,
  TomorrowRemindersModal,
  WhatsAppIcon,
} from './TomorrowRemindersModal';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

export function PatientsView({ onOpenPatient }: Props) {
  const {
    session,
    patients,
    branches,
    accessibleBranches,
    activeBranchId,
    appointments,
    messageLogs,
    duplicateGroups,
    mergePatients,
  } = useItqan();
  const { t, lang, isRtl } = useI18n();
  const isEn = lang === 'en';
  const RowChevron = isRtl ? ChevronLeft : ChevronRight;

  const canMerge = session ? getRoleMeta(session.role).canMergePatients : false;
  const isSysAdmin = session?.role === 'system_admin';
  const canSendReminders =
    session?.role === 'system_admin' ||
    session?.role === 'branch_manager' ||
    session?.role === 'reception';

  const [queryText, setQueryText] = useState('');
  const [branchScope, setBranchScope] = useState<'current' | 'all'>(isSysAdmin ? 'all' : 'current');
  const [showMerged, setShowMerged] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [mergeGroup, setMergeGroup] = useState<DuplicateGroup | null>(null);
  const [primaryId, setPrimaryId] = useState<string>('');

  const tomorrowPending = useMemo(() => {
    if (!canSendReminders) return 0;
    const ids = isSysAdmin ? accessibleBranches.map((b) => b.id) : [activeBranchId];
    return getTomorrowReminderStatus({
      appointments,
      messageLogs,
      branchIds: ids,
    }).pendingCount;
  }, [canSendReminders, isSysAdmin, accessibleBranches, activeBranchId, appointments, messageLogs]);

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
          <h1 className="text-2xl font-bold text-[#0B3F3A]">{t.patients.title}</h1>
          <p className="mt-1 text-xs text-[#4E615C] tabular-nums">
            {isEn
              ? `${filtered.length} files · Safe archiving and merging with no permanent deletion.`
              : `${filtered.length} ملف · أرشفة ودمج آمن بدون حذف نهائي للسجلات.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canSendReminders && (
            <button
              type="button"
              onClick={() => setRemindersOpen(true)}
              className="relative inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn border border-[#B8CD34] bg-[#E5EEBE] px-4 py-2 text-xs font-bold text-[#0B3F3A] hover:bg-[#d8e6a3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <WhatsAppIcon className="h-4 w-4 text-[#0B3F3A]" />
              <span>{isEn ? 'Reminder' : 'تذكير'}</span>
              {tomorrowPending > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#0B3F3A] px-1.5 text-[11px] font-bold text-[#B8CD34] tabular-nums">
                  {tomorrowPending}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#082F2B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
            <span>{t.patients.addBtn}</span>
          </button>
        </div>
      </div>

      {/* Duplicate Alert Strip */}
      {canMerge && duplicateGroups.length > 0 && (
        <div className="rounded-xl border border-[#F0D9C8] bg-[#FBF1EA]/70 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <GitMerge className="mt-0.5 h-4 w-4 shrink-0 text-[#8F492C]" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-[#0B3F3A]">
                  {t.patients.duplicatesBanner(duplicateGroups.length)}
                </h2>
                <p className="mt-0.5 text-xs text-[#4E615C]">
                  {duplicateGroups[0].patients.map((p) => `${p.fullName} (${p.fileNo})`).join(' · ')} —{' '}
                  {duplicateGroups[0].reason}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openMergeModal(duplicateGroups[0])}
              className="min-h-[44px] rosa-leaf-sm border border-[#8F492C]/30 bg-white px-4 py-1.5 text-xs font-bold text-[#8F492C] hover:bg-[#FBF1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isEn ? 'Review & Merge' : 'مراجعة ودمج الآن'}
            </button>
          </div>
        </div>
      )}

      {/* Search & filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7E79]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={t.patients.searchPlaceholder}
            className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white ps-10 pe-3 text-sm text-[#0B3F3A] placeholder:text-[#6E7E79] focus:border-[#0B3F3A] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {isSysAdmin && (
            <div className="inline-flex rosa-leaf-sm border border-[#E2E7DC] bg-white p-1">
              <button
                type="button"
                onClick={() => setBranchScope('current')}
                className={`min-h-[44px] rosa-leaf-sm px-3 py-1 font-bold cursor-pointer ${
                  branchScope === 'current' ? 'bg-[#B8CD34] text-[#0B3F3A]' : 'text-[#4E615C]'
                }`}
              >
                {isEn ? 'Current Branch' : 'الفرع الحالي'}
              </button>
              <button
                type="button"
                onClick={() => setBranchScope('all')}
                className={`min-h-[44px] rosa-leaf-sm px-3 py-1 font-bold cursor-pointer ${
                  branchScope === 'all' ? 'bg-[#B8CD34] text-[#0B3F3A]' : 'text-[#4E615C]'
                }`}
              >
                {isEn ? 'All Branches' : 'كل الفروع'}
              </button>
            </div>
          )}
          <label className="inline-flex min-h-[44px] items-center gap-1.5 text-[#4E615C] font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={showMerged}
              onChange={(e) => setShowMerged(e.target.checked)}
              className="h-4 w-4 accent-[#0B3F3A]"
            />
            <span>{isEn ? 'Show merged' : 'إظهار المدموجة'}</span>
          </label>
        </div>
      </div>

      {/* Patient Rows */}
      <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
        <div className="divide-y divide-[#E2E7DC]">
          {filtered.map((p: Patient) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onOpenPatient(p.id)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start hover:bg-[#F8F9F4] transition-colors cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[#0B3F3A]">{p.fullName}</span>
                  {p.hasActiveContraindication && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7D221A]">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isEn ? 'Contraindication' : 'مانع طبي'}</span>
                    </span>
                  )}
                  {p.status === 'merged' && (
                    <span className="text-[11px] font-bold text-[#8F492C]">
                      {isEn ? 'Merged (archived)' : 'مدمج (مؤرشف)'}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4E615C] tabular-nums">
                  <span>{p.fileNo}</span>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr">{formatEgyptPhoneDisplay(p.phone)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{branchName(p.branchId)}</span>
                  {p.offerName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-[#0B3F3A]">
                        {isEn ? `Offer: ${p.offerName}` : `عرض: ${p.offerName}`}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    {p.hasSignedPrivacyConsent
                      ? isEn
                        ? 'Privacy consent signed'
                        : 'إقرار خصوصية موقع'
                      : isEn
                        ? 'Consent missing'
                        : 'بدون إقرار خصوصية'}
                  </span>
                </div>
              </div>
              <RowChevron className="h-4 w-4 shrink-0 text-[#6E7E79]" aria-hidden="true" />
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-5 py-12 text-center text-sm text-[#6E7E79]">
              {t.patients.empty}
            </div>
          )}
        </div>
      </div>

      {/* Create Patient Modal (reuses RegisterPatientModal with atomic optional card linking) */}
      {createOpen && (
        <RegisterPatientModal
          open={createOpen}
          defaultBranchId={activeBranchId}
          onClose={() => setCreateOpen(false)}
          onCreated={(created) => {
            onOpenPatient(created.id);
          }}
        />
      )}

      {remindersOpen && (
        <TomorrowRemindersModal
          open={remindersOpen}
          onClose={() => setRemindersOpen(false)}
        />
      )}

      {/* Side-by-Side Merge Duplicates Modal */}
      {mergeGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4">
          <div className="w-full max-w-2xl rosa-leaf-card border border-[#E2E7DC] bg-white p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[#E2E7DC] pb-4">
              <div>
                <h2 className="text-base font-bold text-[#0B3F3A]">
                  {isEn ? 'Merge Duplicate Records' : 'دمج السجلات المكررة'}
                </h2>
                <p className="mt-0.5 text-xs text-[#4E615C]">
                  {isEn
                    ? 'Select the primary record to receive all appointments, consents, and medical data. The other file will be archived.'
                    : 'اختر الملف الأساسي الذي ستُنقل إليه جميع المواعيد والإقرارات والبيانات الطبية. سيُؤرشف الملف الآخر ولا يُحذف نهائياً.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMergeGroup(null)}
                aria-label={t.common.close}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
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
                        ? 'border-[#0B3F3A] bg-[#F5F8E2]/60'
                        : 'border-[#E2E7DC] bg-[#F8F9F4] hover:border-[#0B3F3A]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#0B3F3A] tabular-nums">{p.fileNo}</span>
                      <span className={isPrimary ? 'font-bold text-[#0B3F3A]' : 'text-[#6E7E79]'}>
                        {isPrimary
                          ? isEn
                            ? 'Primary Record'
                            : 'الملف الأساسي'
                          : isEn
                            ? 'Will be archived'
                            : 'سيُؤرشف داخله'}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-bold text-[#0B3F3A]">{p.fullName}</div>
                    <div className="mt-1 space-y-1 text-xs text-[#4E615C]">
                      <div dir="ltr" className="text-start tabular-nums">
                        {formatEgyptPhoneDisplay(p.phone)}
                      </div>
                      <div>{branchName(p.branchId)} · {p.source}</div>
                      <div>
                        {p.hasSignedPrivacyConsent
                          ? isEn
                            ? 'Privacy consent signed'
                            : 'إقرار خصوصية موقع'
                          : isEn
                            ? 'Consent missing'
                            : 'بدون إقرار خصوصية'}
                      </div>
                      {p.notes && <div className="text-[11px]">{p.notes}</div>}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-[#E2E7DC] pt-4">
              <button
                type="button"
                onClick={() => setMergeGroup(null)}
                className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] px-4 text-sm font-bold text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleMerge}
                className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white hover:bg-[#082F2B] cursor-pointer"
              >
                {isEn ? 'Confirm Safe Merge' : 'تأكيد الدمج الآمن'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
