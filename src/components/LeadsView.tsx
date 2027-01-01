import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  UserPlus,
  Pencil,
  X,
  CalendarClock,
  ExternalLink,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { formatArabicDate, formatEgyptPhoneDisplay, normalizeArabicName } from '../lib/money';
import { leadInputSchema } from '../lib/validation';
import { todayYmd } from '../lib/seedData';
import type { Lead, LeadStatus } from '../types/domain';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

const LEAD_STATUS_META: Record<LeadStatus, { label: string; tone: string }> = {
  new: { label: 'جديد', tone: 'bg-[#EEF4FA] text-[#255885]' },
  contacted: { label: 'تم التواصل', tone: 'bg-[#F2EFFA] text-[#56428A]' },
  interested: { label: 'مهتم', tone: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  booked: { label: 'محجوز', tone: 'bg-[#E8F5E9] text-[#1B6B3A]' },
  converted: { label: 'محوّل لمريض', tone: 'bg-[#F1F4F8] text-[#0B3F3A]' },
  lost: { label: 'غير مهتم', tone: 'bg-[#F7F3F2] text-[#8896AA]' },
};

const SOURCE_OPTIONS = ['إنستغرام', 'فيسبوك', 'ترشيح مريض', 'جوجل', 'واتساب', 'زيارة مباشرة'];

export function LeadsView({ onOpenPatient }: Props) {
  const {
    activeBranchId,
    accessibleBranches,
    leads,
    saveLead,
    updateLeadStatus,
    convertLeadToPatient,
    showToast,
  } = useItqan();

  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all');
  const [searchText, setSearchText] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    branchId: activeBranchId,
    fullName: '',
    phone: '',
    gender: 'female' as 'female' | 'male',
    source: 'إنستغرام',
    interestedService: '',
    status: 'new' as LeadStatus,
    followUpDate: todayYmd(),
    notes: '',
  });

  const branchLeads = useMemo(
    () => leads.filter((l) => l.branchId === activeBranchId),
    [leads, activeBranchId]
  );

  const filteredLeads = useMemo(() => {
    const raw = searchText.trim();
    const norm = normalizeArabicName(raw);
    const digits = raw.replace(/\D/g, '');
    return branchLeads
      .filter((l) => {
        if (statusFilter !== 'all' && l.status !== statusFilter) return false;
        if (!raw) return true;
        return (
          normalizeArabicName(l.fullName).includes(norm) ||
          normalizeArabicName(l.interestedService).includes(norm) ||
          (digits ? l.phone.includes(digits) : false)
        );
      })
      .sort((a, b) => (a.followUpDate || '9999-99-99').localeCompare(b.followUpDate || '9999-99-99'));
  }, [branchLeads, statusFilter, searchText]);

  const activeBranch = accessibleBranches.find((b) => b.id === activeBranchId);
  const today = todayYmd();

  const counts = useMemo(() => {
    const open = branchLeads.filter((l) => !['converted', 'lost'].includes(l.status)).length;
    const dueToday = branchLeads.filter(
      (l) => !['converted', 'lost'].includes(l.status) && l.followUpDate && l.followUpDate <= today
    ).length;
    return { total: branchLeads.length, open, dueToday };
  }, [branchLeads, today]);

  const openCreate = () => {
    setEditingLead(null);
    setError('');
    setForm({
      branchId: activeBranchId,
      fullName: '',
      phone: '',
      gender: 'female',
      source: 'إنستغرام',
      interestedService: '',
      status: 'new',
      followUpDate: todayYmd(),
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (lead: Lead) => {
    setEditingLead(lead);
    setError('');
    setForm({
      branchId: lead.branchId,
      fullName: lead.fullName,
      phone: lead.phone,
      gender: lead.gender,
      source: lead.source,
      interestedService: lead.interestedService,
      status: lead.status,
      followUpDate: lead.followUpDate,
      notes: lead.notes,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = leadInputSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'يرجى مراجعة بيانات العميل المحتمل.');
      return;
    }
    setSubmitting(true);
    try {
      await saveLead(
        {
          ...parsed.data,
          convertedPatientId: editingLead?.convertedPatientId,
        },
        editingLead?.id
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ العميل المحتمل.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConvert = async (lead: Lead) => {
    if (lead.convertedPatientId) {
      onOpenPatient(lead.convertedPatientId);
      return;
    }
    setConvertingId(lead.id);
    try {
      const pt = await convertLeadToPatient(lead.id);
      if (pt) {
        onOpenPatient(pt.id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحويل العميل إلى مريض.', 'error');
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#0B3F3A]">العملاء المحتملون</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4E615C] tabular-nums">
            <span>{activeBranch?.name || 'الفرع الحالي'}</span>
            <span aria-hidden="true">·</span>
            <span>{counts.open} قيد المتابعة</span>
            <span aria-hidden="true">·</span>
            <span>{counts.dueToday} متابعة مستحقة اليوم</span>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[42px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة عميل محتمل</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rosa-leaf-sm bg-[#F1F4F8] p-1">
          {(
            [
              { key: 'all', label: 'الكل' },
              { key: 'new', label: 'جديد' },
              { key: 'contacted', label: 'تم التواصل' },
              { key: 'interested', label: 'مهتم' },
              { key: 'booked', label: 'محجوز' },
              { key: 'converted', label: 'محوّل' },
              { key: 'lost', label: 'غير مهتم' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rosa-leaf-sm px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.key
                  ? 'bg-white text-[#0B3F3A] shadow-xs'
                  : 'text-[#4E615C] hover:text-[#0B3F3A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8896AA]" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="بحث بالاسم، الموبايل، الخدمة..."
            className="h-10 w-full rosa-leaf-sm border border-[#E2E7DC] bg-white pr-9 pl-3 text-xs text-[#0B3F3A] placeholder:text-[#8896AA] focus:border-[#0B3F3A] focus:outline-none"
          />
        </div>
      </div>

      {/* Table / List */}
      <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
        {filteredLeads.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-[#0B3F3A]">لا توجد نتائج في قائمة العملاء المحتملين</p>
            <p className="mt-1 text-xs text-[#8896AA]">
              أضف استفسارات جديدة من السوشيال ميديا أو الواتساب لمتابعتها وتحويلها لملفات مرضى بضغطة واحدة.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EDF1F5]">
            {filteredLeads.map((lead) => {
              const meta = LEAD_STATUS_META[lead.status];
              const isDue =
                !['converted', 'lost'].includes(lead.status) &&
                Boolean(lead.followUpDate) &&
                lead.followUpDate <= today;
              return (
                <div
                  key={lead.id}
                  className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#0B3F3A]">{lead.fullName}</span>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${meta.tone}`}>
                        {meta.label}
                      </span>
                      {lead.followUpDate && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] tabular-nums ${
                            isDue ? 'font-medium text-[#8F492C]' : 'text-[#8896AA]'
                          }`}
                        >
                          <CalendarClock className="h-3 w-3" />
                          <span>{formatArabicDate(lead.followUpDate)}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4E615C]">
                      <span dir="ltr" className="tabular-nums">
                        {formatEgyptPhoneDisplay(lead.phone)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lead.source}</span>
                      {lead.interestedService && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#0B3F3A]">{lead.interestedService}</span>
                        </>
                      )}
                    </div>
                    {lead.notes && (
                      <p className="text-xs text-[#8896AA] line-clamp-1">{lead.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {lead.status !== 'converted' && (
                      <select
                        value={lead.status}
                        aria-label={`تحديث حالة ${lead.fullName}`}
                        onChange={(e) => updateLeadStatus(lead.id, e.target.value as LeadStatus)}
                        className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-2.5 text-xs text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                      >
                        <option value="new">جديد</option>
                        <option value="contacted">تم التواصل</option>
                        <option value="interested">مهتم</option>
                        <option value="booked">محجوز</option>
                        <option value="lost">غير مهتم</option>
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => openEdit(lead)}
                      className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs text-[#4E615C] hover:bg-[#F8F9F4] hover:text-[#0B3F3A] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>تعديل</span>
                    </button>

                    {lead.convertedPatientId ? (
                      <button
                        type="button"
                        onClick={() => onOpenPatient(lead.convertedPatientId!)}
                        className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-sm border border-[#C6D9D3] bg-[#E7F0EC] px-3 text-xs font-medium text-[#0B3F3A] hover:bg-[#DCECE9] cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>فتح الملف</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={convertingId === lead.id}
                        onClick={() => handleConvert(lead)}
                        className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 text-xs font-medium text-white hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>{convertingId === lead.id ? 'جاري التحويل...' : 'تحويل لمريض'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B3F3A]/40 p-0 sm:items-center sm:p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3.5">
              <h2 className="text-base font-semibold text-[#0B3F3A]">
                {editingLead ? 'تعديل عميل محتمل' : 'إضافة عميل محتمل جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:bg-[#ECEFE3] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B3F3A]">الاسم</label>
                  <input
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="الاسم الكامل للعميل"
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">رقم الموبايل</label>
                  <input
                    dir="ltr"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="01012345678"
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">النوع</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value as 'female' | 'male' })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  >
                    <option value="female">أنثى</option>
                    <option value="male">ذكر</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">مصدر الاستفسار</label>
                  <select
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  >
                    {SOURCE_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">تاريخ المتابعة القادمة</label>
                  <input
                    type="date"
                    value={form.followUpDate}
                    onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B3F3A]">الخدمة المطلوبة</label>
                  <input
                    value={form.interestedService}
                    onChange={(e) => setForm({ ...form, interestedService: e.target.value })}
                    placeholder="مثال: كشف تغذية + InBody أو جلسات تأهيل"
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#0B3F3A]">ملاحظات المتابعة</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="أفضل أوقات الاتصال أو استفسارات العميل"
                    className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
              </div>

              {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

              <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs text-[#4E615C] hover:bg-[#ECEFE3] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-5 py-2 text-xs font-medium text-white hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'جاري الحفظ...' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
