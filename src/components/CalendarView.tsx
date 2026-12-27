import { useMemo, useState } from 'react';
import { ChevronRight, ChevronLeft, Plus, Clock, AlertTriangle, UserRound } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { todayYmd } from '../lib/seedData';
import { formatArabicDate, formatEgp } from '../lib/money';
import { getRoleMeta } from '../lib/rbac';
import { CLINIC_ROOMS } from '../lib/scheduling';
import type { Appointment, AppointmentStatus, ServiceCategory } from '../types/domain';
import { QuickBookingModal } from './QuickBookingModal';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

const ROOMS = [...CLINIC_ROOMS];

const CATEGORY_STYLE: Record<ServiceCategory, { bg: string; text: string; border: string; label: string }> = {
  nutrition: {
    bg: 'bg-[#EEF4FA]',
    text: 'text-[#255885]',
    border: 'border-[#D3E3F2]',
    label: 'تغذية وتخسيس',
  },
  physio: {
    bg: 'bg-[#FBF1EA]',
    text: 'text-[#8F492C]',
    border: 'border-[#F0D9C8]',
    label: 'علاج طبيعي',
  },
  devices: {
    bg: 'bg-[#F2EFFA]',
    text: 'text-[#56428A]',
    border: 'border-[#DFD8F2]',
    label: 'أجهزة ونحت',
  },
};

const STATUS_LABEL: Record<AppointmentStatus, string> = {
  booked: 'محجوز',
  arrived: 'وصل',
  in_session: 'بالجلسة',
  completed: 'مكتمل',
  cancelled: 'ملغي',
  no_show: 'لم يحضر',
};

function addDays(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T12:00:00`);
  d.setDate(d.getDate() + delta);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CalendarView({ onOpenPatient }: Props) {
  const {
    session,
    activeBranchId,
    accessibleBranches,
    appointments,
    patients,
    settings,
    updateAppointmentStatus,
  } = useItqan();

  const [selectedDate, setSelectedDate] = useState<string>(todayYmd());
  const [categoryFilter, setCategoryFilter] = useState<'all' | ServiceCategory>('all');
  const [bookingSlot, setBookingSlot] = useState<{ date: string; time: string; room: string } | null>(null);
  const [activeApt, setActiveApt] = useState<Appointment | null>(null);

  const canBook = session ? getRoleMeta(session.role).canBookAppointments : false;
  const activeBranch = accessibleBranches.find((b) => b.id === activeBranchId);

  const timeSlots = useMemo(() => {
    const slots: string[] = [];
    const startHour = Number((settings.workDayStart || '10:00').split(':')[0]) || 10;
    const endHour = Number((settings.workDayEnd || '20:00').split(':')[0]) || 20;
    for (let h = startHour; h < endHour; h++) {
      slots.push(`${String(h).padStart(2, '0')}:00`);
      if (settings.slotDurationMin <= 30) {
        slots.push(`${String(h).padStart(2, '0')}:30`);
      }
    }
    return slots;
  }, [settings.workDayStart, settings.workDayEnd, settings.slotDurationMin]);

  const dayAppointments = useMemo(() => {
    return appointments.filter((a) => {
      if (a.branchId !== activeBranchId) return false;
      if (a.date !== selectedDate) return false;
      if (categoryFilter !== 'all' && a.serviceCategory !== categoryFilter) return false;
      return true;
    });
  }, [appointments, activeBranchId, selectedDate, categoryFilter]);

  const counts = useMemo(() => {
    const allToday = appointments.filter(
      (a) => a.branchId === activeBranchId && a.date === selectedDate && a.status !== 'cancelled'
    );
    return {
      total: allToday.length,
      arrived: allToday.filter((a) => a.status === 'arrived' || a.status === 'in_session').length,
      completed: allToday.filter((a) => a.status === 'completed').length,
    };
  }, [appointments, activeBranchId, selectedDate]);

  const findSlotAppointment = (room: string, time: string) =>
    dayAppointments.find((a) => a.roomName === room && a.startTime === time && a.status !== 'cancelled');

  const getPatientFlag = (patientId: string) =>
    patients.find((p) => p.id === patientId)?.hasActiveContraindication;

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#22304A]">التقويم اليومي</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5C6B82] tabular-nums">
            <span>{activeBranch?.name || 'الفرع الرئيسي'}</span>
            <span aria-hidden="true">·</span>
            <span>{counts.total} موعد</span>
            <span aria-hidden="true">·</span>
            <span>{counts.arrived} بالمركز</span>
            <span aria-hidden="true">·</span>
            <span>{counts.completed} مكتمل</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#E5EAF0] bg-white">
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, -1))}
              className="flex h-10 w-10 items-center justify-center text-[#5C6B82] hover:text-[#22304A] cursor-pointer"
              aria-label="اليوم السابق"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(todayYmd())}
              className="px-3 text-xs font-medium text-[#22304A] hover:text-[#1F7A70] whitespace-nowrap cursor-pointer tabular-nums"
            >
              {selectedDate === todayYmd() ? 'اليوم' : formatArabicDate(selectedDate)}
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, 1))}
              className="flex h-10 w-10 items-center justify-center text-[#5C6B82] hover:text-[#22304A] cursor-pointer"
              aria-label="اليوم التالي"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          {canBook && (
            <button
              type="button"
              onClick={() => setBookingSlot({ date: selectedDate, time: '12:00', room: ROOMS[0] })}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1F7A70] px-4 py-2 text-xs font-medium text-white hover:bg-[#186259] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>حجز جديد</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive service tint filter bar + subtle hint */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#F1F4F8] p-1">
          {[
            { key: 'all' as const, label: 'الكل' },
            { key: 'nutrition' as const, label: 'تغذية وتخسيس' },
            { key: 'physio' as const, label: 'علاج طبيعي' },
            { key: 'devices' as const, label: 'أجهزة ونحت' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategoryFilter(tab.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                categoryFilter === tab.key
                  ? 'bg-white text-[#22304A] shadow-xs'
                  : 'text-[#5C6B82] hover:text-[#22304A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-[#8896AA]">
          {canBook ? 'اضغط على أي وقت فارغ للحجز المباشر في خطوة واحدة' : 'وضع القراءة فقط حسب صلاحيتك'}
        </p>
      </div>

      {/* Desktop Calendar Grid */}
      <div className="overflow-hidden rounded-xl border border-[#E5EAF0] bg-white">
        <div className="overflow-x-auto">
          <div className="min-w-[680px]">
            {/* Columns header */}
            <div className="grid grid-cols-[88px_repeat(3,minmax(0,1fr))] border-b border-[#E5EAF0] bg-[#FAFBFC]">
              <div className="flex items-center justify-center border-l border-[#E5EAF0] py-3 text-xs font-medium text-[#5C6B82]">
                <Clock className="h-3.5 w-3.5" />
              </div>
              {ROOMS.map((room) => (
                <div
                  key={room}
                  className="border-l border-[#E5EAF0] px-4 py-3 text-xs font-semibold text-[#22304A] last:border-l-0"
                >
                  {room}
                </div>
              ))}
            </div>

            {/* Time rows */}
            <div>
              {timeSlots.map((time) => (
                <div
                  key={time}
                  className="grid grid-cols-[88px_repeat(3,minmax(0,1fr))] border-b border-[#EDF1F5] last:border-b-0"
                >
                  <div className="flex items-center justify-center border-l border-[#EDF1F5] py-3 text-xs font-medium text-[#5C6B82] tabular-nums">
                    {time}
                  </div>
                  {ROOMS.map((room) => {
                    const apt = findSlotAppointment(room, time);
                    if (apt) {
                      const style = CATEGORY_STYLE[apt.serviceCategory];
                      const hasFlag = getPatientFlag(apt.patientId);
                      return (
                        <div key={room} className="border-l border-[#EDF1F5] p-1.5 last:border-l-0">
                          <button
                            type="button"
                            onClick={() => setActiveApt(apt)}
                            className={`flex w-full flex-col rounded-lg border p-2.5 text-start transition-colors hover:brightness-[0.98] cursor-pointer ${style.bg} ${style.border}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className={`truncate text-xs font-semibold ${style.text}`}>
                                {apt.patientName}
                              </span>
                              {hasFlag && (
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#B42318]" />
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-[#22304A]/80">
                              {apt.serviceName}
                              {apt.deviceName ? ` · ${apt.deviceName}` : ''}
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#5C6B82] tabular-nums">
                              <span>{STATUS_LABEL[apt.status]}</span>
                              {apt.checkedInMethod === 'qr' && (
                                <span className="rounded bg-[#EBF4F3] px-1 text-[10px] font-semibold text-[#1F7A70]">
                                  QR
                                </span>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>{apt.durationMin} د</span>
                            </div>
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div key={room} className="border-l border-[#EDF1F5] p-1.5 last:border-l-0">
                        <button
                          type="button"
                          disabled={!canBook}
                          onClick={() =>
                            canBook && setBookingSlot({ date: selectedDate, time, room })
                          }
                          className={`group flex min-h-[48px] w-full items-center justify-center rounded-lg text-[11px] text-transparent transition-colors ${
                            canBook
                              ? 'hover:bg-[#EBF4F3]/70 hover:text-[#1F7A70] cursor-pointer'
                              : 'cursor-default'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Plus className="h-3.5 w-3.5" />
                            <span>حجز {time}</span>
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Appointment Detail Drawer/Modal */}
      {activeApt && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#22304A]/40 p-0 sm:items-center sm:p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#5C6B82]">
                  {CATEGORY_STYLE[activeApt.serviceCategory].label} · {activeApt.roomName}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-[#22304A]">
                  {activeApt.patientName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveApt(null)}
                className="rounded-lg px-2.5 py-1.5 text-xs text-[#5C6B82] hover:bg-[#F3F6F9] cursor-pointer"
              >
                إغلاق
              </button>
            </div>

            <div className="mt-4 space-y-2 border-y border-[#E5EAF0] py-4 text-sm">
              <div className="flex justify-between">
                <span className="text-[#5C6B82]">الخدمة</span>
                <span className="font-medium text-[#22304A]">{activeApt.serviceName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6B82]">الموعد</span>
                <span className="tabular-nums text-[#22304A]">
                  {activeApt.date} · {activeApt.startTime} ({activeApt.durationMin} د)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5C6B82]">المختص</span>
                <span className="text-[#22304A]">{activeApt.staffName}</span>
              </div>
              {activeApt.deviceName && (
                <div className="flex justify-between">
                  <span className="text-[#5C6B82]">الجهاز</span>
                  <span className="text-[#22304A]">{activeApt.deviceName}</span>
                </div>
              )}
              {activeApt.checkedInMethod === 'qr' && (
                <div className="flex justify-between">
                  <span className="text-[#5C6B82]">تسجيل الحضور</span>
                  <span className="font-medium text-[#1F7A70]">عبر كارت QR</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#5C6B82]">القيمة</span>
                <span className="font-semibold text-[#22304A] tabular-nums">
                  {formatEgp(activeApt.pricePiasters)}
                </span>
              </div>
              {activeApt.notes && (
                <div className="pt-2 text-xs text-[#5C6B82]">ملاحظات: {activeApt.notes}</div>
              )}
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-[#5C6B82]">تحديث الحالة</p>
              <div className="grid grid-cols-3 gap-2">
                {(['booked', 'arrived', 'in_session', 'completed', 'no_show', 'cancelled'] as AppointmentStatus[]).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={async () => {
                        try {
                          await updateAppointmentStatus(activeApt.id, st);
                          setActiveApt({ ...activeApt, status: st });
                        } catch {
                          // Toast is already displayed by context; keep current status unchanged.
                        }
                      }}
                      className={`min-h-[38px] rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        activeApt.status === st
                          ? 'border-[#1F7A70] bg-[#EBF4F3] text-[#1F7A70]'
                          : 'border-[#E5EAF0] bg-white text-[#5C6B82] hover:bg-[#FAFBFC]'
                      }`}
                    >
                      {STATUS_LABEL[st]}
                    </button>
                  )
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const pid = activeApt.patientId;
                setActiveApt(null);
                onOpenPatient(pid);
              }}
              className="mt-5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#1F7A70] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#186259] transition-colors cursor-pointer"
            >
              <UserRound className="h-4 w-4" />
              <span>فتح ملف المريض</span>
            </button>
          </div>
        </div>
      )}

      {/* Quick Booking Modal */}
      {bookingSlot && (
        <QuickBookingModal
          date={bookingSlot.date}
          startTime={bookingSlot.time}
          roomName={bookingSlot.room}
          onClose={() => setBookingSlot(null)}
        />
      )}
    </div>
  );
}
