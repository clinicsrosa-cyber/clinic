import { useMemo, useState } from 'react';
import { Plus, CalendarPlus, Bell, XCircle, X } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { formatArabicDate, formatEgyptPhoneDisplay } from '../lib/money';
import { todayYmd } from '../lib/seedData';
import { waitlistInputSchema } from '../lib/validation';
import { CLINIC_ROOMS } from '../lib/scheduling';
import type { WaitlistEntry, WaitlistPriority, WaitlistStatus } from '../types/domain';
import { QuickBookingModal } from './QuickBookingModal';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

const STATUS_META: Record<WaitlistStatus, { label: string; tone: string }> = {
  waiting: { label: 'قيد الانتظار', tone: 'bg-[#FBF1EA] text-[#8F492C]' },
  notified: { label: 'تم إبلاغه', tone: 'bg-[#EEF4FA] text-[#255885]' },
  booked: { label: 'تم الحجز', tone: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  cancelled: { label: 'ملغي', tone: 'bg-[#F1F4F8] text-[#8896AA]' },
};

export function WaitlistView({ onOpenPatient }: Props) {
  const {
    activeBranchId,
    accessibleBranches,
    activePatients,
    services,
    staff,
    waitlist,
    addWaitlistEntry,
    updateWaitlistStatus,
  } = useItqan();

  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | WaitlistStatus>('active');
  const [addOpen, setAddOpen] = useState(false);
  const [bookingEntry, setBookingEntry] = useState<WaitlistEntry | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const branchPatients = useMemo(
    () => activePatients.filter((p) => p.branchId === activeBranchId),
    [activePatients, activeBranchId]
  );
  const selectablePatients = branchPatients.length > 0 ? branchPatients : activePatients;
  const clinicalStaff = useMemo(
    () => staff.filter((s) => ['doctor', 'specialist', 'system_admin'].includes(s.role) && s.isActive),
    [staff]
  );

  const [form, setForm] = useState({
    patientId: selectablePatients[0]?.id || '',
    serviceId: services[0]?.id || '',
    preferredDate: todayYmd(),
    preferredTimeWindow: 'أي وقت متاح',
    preferredStaffId: '',
    priority: 'normal' as WaitlistPriority,
    notes: '',
  });

  const filteredEntries = useMemo(() => {
    return waitlist
      .filter((w) => {
        if (w.branchId !== activeBranchId) return false;
        if (statusFilter === 'active') return w.status === 'waiting' || w.status === 'notified';
        if (statusFilter !== 'all') return w.status === statusFilter;
        return true;
      })
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
        return a.preferredDate.localeCompare(b.preferredDate);
      });
  }, [waitlist, activeBranchId, statusFilter]);

  const activeBranch = accessibleBranches.find((b) => b.id === activeBranchId);

  const openAdd = () => {
    setError('');
    setForm({
      patientId: selectablePatients[0]?.id || '',
      serviceId: services[0]?.id || '',
      preferredDate: todayYmd(),
      preferredTimeWindow: 'أي وقت متاح',
      preferredStaffId: '',
      priority: 'normal',
      notes: '',
    });
    setAddOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = waitlistInputSchema.safeParse({
      branchId: activeBranchId,
      ...form,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'راجع بيانات قائمة الانتظار.');
      return;
    }
    setSubmitting(true);
    try {
      await addWaitlistEntry(parsed.data);
      setAddOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر الإضافة لقائمة الانتظار.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#0B3F3A]">قائمة الانتظار</h1>
          <p className="mt-1 text-xs text-[#4E615C]">
            {activeBranch?.name || 'الفرع الحالي'} · تحويل مباشر إلى حجز دون تعارض عند توفر وقت
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex min-h-[42px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة لقائمة الانتظار</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="inline-flex flex-wrap items-center gap-1 rosa-leaf-sm bg-[#F1F4F8] p-1">
        {(
          [
            { key: 'active', label: 'النشطة' },
            { key: 'waiting', label: 'قيد الانتظار' },
            { key: 'notified', label: 'تم إبلاغه' },
            { key: 'booked', label: 'تم الحجز' },
            { key: 'cancelled', label: 'ملغي' },
            { key: 'all', label: 'الكل' },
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

      {/* List */}
      <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
        {filteredEntries.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-[#0B3F3A]">لا توجد طلبات انتظار مطابقة</p>
            <p className="mt-1 text-xs text-[#8896AA]">
              عند امتلاء التقويم، أضف المريض هنا ليتم التواصل معه وتحويله إلى موعد فور توفر مكان.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EDF1F5]">
            {filteredEntries.map((entry) => {
              const meta = STATUS_META[entry.status];
              const preferredStaffName = staff.find((s) => s.id === entry.preferredStaffId)?.fullName;
              const isOpen = entry.status === 'waiting' || entry.status === 'notified';
              return (
                <div
                  key={entry.id}
                  className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenPatient(entry.patientId)}
                        className="text-sm font-semibold text-[#0B3F3A] hover:text-[#0B3F3A] cursor-pointer"
                      >
                        {entry.patientName}
                      </button>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${meta.tone}`}>
                        {meta.label}
                      </span>
                      {entry.priority === 'high' && (
                        <span className="rounded-md bg-[#FDF3F2] px-2 py-0.5 text-[11px] font-medium text-[#B42318]">
                          أولوية عالية
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4E615C]">
                      <span className="font-medium text-[#0B3F3A]">{entry.serviceName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatArabicDate(entry.preferredDate)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.preferredTimeWindow}</span>
                      {preferredStaffName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{preferredStaffName}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="tabular-nums">
                        {formatEgyptPhoneDisplay(entry.phone)}
                      </span>
                    </div>
                    {entry.notes && <p className="text-xs text-[#8896AA]">{entry.notes}</p>}
                  </div>

                  {isOpen && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {entry.status === 'waiting' && (
                        <button
                          type="button"
                          onClick={() => updateWaitlistStatus(entry.id, 'notified')}
                          className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs text-[#4E615C] hover:bg-[#F8F9F4] hover:text-[#0B3F3A] cursor-pointer"
                        >
                          <Bell className="h-3.5 w-3.5" />
                          <span>تم الإبلاغ</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setBookingEntry(entry)}
                        className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 text-xs font-medium text-white hover:bg-[#082F2B] cursor-pointer"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span>تحويل لموعد</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateWaitlistStatus(entry.id, 'cancelled')}
                        className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] bg-white px-2.5 text-xs text-[#8896AA] hover:text-[#B42318] cursor-pointer"
                        aria-label="إلغاء الطلب"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add to Waitlist Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B3F3A]/40 p-0 sm:items-center sm:p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3.5">
              <h2 className="text-base font-semibold text-[#0B3F3A]">إضافة مريض لقائمة الانتظار</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:bg-[#ECEFE3] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">المريض</label>
                <select
                  value={form.patientId}
                  onChange={(e) => setForm({ ...form, patientId: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                >
                  {selectablePatients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} — {p.fileNo}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">الخدمة</label>
                <select
                  value={form.serviceId}
                  onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.durationMin} د)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">التاريخ المفضل</label>
                  <input
                    type="date"
                    value={form.preferredDate}
                    onChange={(e) => setForm({ ...form, preferredDate: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">الفترة المفضلة</label>
                  <select
                    value={form.preferredTimeWindow}
                    onChange={(e) => setForm({ ...form, preferredTimeWindow: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  >
                    <option value="أي وقت متاح">أي وقت متاح</option>
                    <option value="صباحاً (10:00 – 1:00)">صباحاً (10:00 – 1:00)</option>
                    <option value="ظهراً (1:00 – 4:00)">ظهراً (1:00 – 4:00)</option>
                    <option value="مساءً (4:00 – 7:00)">مساءً (4:00 – 7:00)</option>
                    <option value="ليلاً (7:00 – 9:30)">ليلاً (7:00 – 9:30)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">الطبيب / الأخصائي (اختياري)</label>
                  <select
                    value={form.preferredStaffId}
                    onChange={(e) => setForm({ ...form, preferredStaffId: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  >
                    <option value="">أي طبيب / أخصائي</option>
                    {clinicalStaff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">الأولوية</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value as WaitlistPriority })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                  >
                    <option value="normal">عادية</option>
                    <option value="high">عالية</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">ملاحظات</label>
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="مثال: إبلاغ قبلها بساعة على الأقل"
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>

              {error && <p className="text-xs font-medium text-[#B42318]">{error}</p>}

              <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-4">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs text-[#4E615C] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-5 py-2 text-xs font-medium text-white hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'جاري الإضافة...' : 'إضافة للقائمة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Convert Waitlist Entry to Booking */}
      {bookingEntry && (
        <QuickBookingModal
          date={bookingEntry.preferredDate}
          startTime="12:00"
          roomName={CLINIC_ROOMS[0]}
          initialPatientId={bookingEntry.patientId}
          initialServiceId={bookingEntry.serviceId}
          initialStaffId={bookingEntry.preferredStaffId || undefined}
          waitlistId={bookingEntry.id}
          onClose={() => setBookingEntry(null)}
        />
      )}
    </div>
  );
}
