import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Plus, UserRound } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { todayYmd } from '../lib/seedData';
import { getRoleMeta } from '../lib/rbac';
import { CLINIC_ROOMS } from '../lib/scheduling';
import type { Appointment, AppointmentStatus, ServiceCategory } from '../types/domain';
import { QuickBookingModal } from './QuickBookingModal';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

type CalendarMode = 'day' | 'week' | 'month';
type GridGroupBy = 'staff' | 'room';

const ROSA_LOGO_SRC = '/rosa-logo.jpg';
const ROOMS = [...CLINIC_ROOMS];

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseYmd(ymd: string): Date {
  return new Date(`${ymd}T12:00:00`);
}

function addDays(ymd: string, delta: number): string {
  const d = parseYmd(ymd);
  d.setDate(d.getDate() + delta);
  return toYmd(d);
}

function addMonths(ymd: string, delta: number): string {
  const d = parseYmd(ymd);
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  return toYmd(d);
}

function getWeekDays(anchorYmd: string, startDay: number): string[] {
  const d = parseYmd(anchorYmd);
  const diff = (d.getDay() - startDay + 7) % 7;
  const start = addDays(anchorYmd, -diff);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

function getMonthGridDays(anchorYmd: string, startDay: number): { ymd: string; inMonth: boolean }[] {
  const d = parseYmd(anchorYmd);
  const year = d.getFullYear();
  const month = d.getMonth();
  const firstOfMonth = new Date(year, month, 1, 12, 0, 0);
  const lastOfMonth = new Date(year, month + 1, 0, 12, 0, 0);
  const leading = (firstOfMonth.getDay() - startDay + 7) % 7;
  const totalCells = Math.ceil((leading + lastOfMonth.getDate()) / 7) * 7;

  const cells: { ymd: string; inMonth: boolean }[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, month, 1 - leading + i, 12, 0, 0);
    cells.push({
      ymd: toYmd(cellDate),
      inMonth: cellDate.getMonth() === month,
    });
  }
  return cells;
}

const AR_DAY_STRIP = ['أحد', 'اثنين', 'ثلاثا', 'أربعا', 'خميس', 'جمعة', 'سبت'];
const AR_DAY_FULL = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const EN_DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EN_DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getStatusVisual(status: AppointmentStatus, isEn: boolean): {
  bg: string;
  accent: string;
  border: string;
  label: string;
} {
  switch (status) {
    case 'arrived':
    case 'in_session':
      return {
        bg: 'bg-[#E7F0EC]',
        accent: 'border-s-[#0B3F3A]',
        border: 'border-[#D2DFD9]',
        label: status === 'in_session' ? (isEn ? 'In session' : 'بالجلسة') : isEn ? 'Arrived' : 'حضرت',
      };
    case 'booked':
      return {
        bg: 'bg-[#FBF3DC]',
        accent: 'border-s-[#C9A63B]',
        border: 'border-[#EFE2BE]',
        label: isEn ? 'Waiting' : 'في الانتظار',
      };
    case 'completed':
      return {
        bg: 'bg-[#EEF4CF]',
        accent: 'border-s-[#8EA31E]',
        border: 'border-[#DDE6B2]',
        label: isEn ? 'Confirmed' : 'مكتمل',
      };
    case 'no_show':
      return {
        bg: 'bg-white',
        accent: 'border-s-[#9AA8A3]',
        border: 'border-[#E0E5DC]',
        label: isEn ? 'No show' : 'لم تحضر',
      };
    default:
      return {
        bg: 'bg-white',
        accent: 'border-s-[#B8C2BD]',
        border: 'border-[#E0E5DC]',
        label: isEn ? 'Cancelled' : 'ملغي',
      };
  }
}

export function CalendarView({ onOpenPatient }: Props) {
  const {
    session,
    activeBranchId,
    accessibleBranches,
    appointments,
    patients,
    staff,
    settings,
    updateAppointmentStatus,
  } = useItqan();
  const { t, lang, isRtl, locale, formatCurrency } = useI18n();
  const isEn = lang === 'en';
  const today = todayYmd();
  const weekStartDay = isEn ? 1 : 6; // Saturday in Arabic

  const categoryDot: Record<ServiceCategory, string> = {
    nutrition: 'bg-[#0B3F3A]',
    physio: 'bg-[#C9A63B]',
    devices: 'bg-[#8EA31E]',
  };

  const categoryLabel: Record<ServiceCategory, string> = {
    nutrition: t.services.catNutrition,
    physio: t.services.catPhysio,
    devices: t.services.catDevices,
  };

  const statusLabel: Record<AppointmentStatus, string> = {
    booked: t.calendar.statusBooked,
    arrived: t.calendar.statusArrived,
    in_session: t.calendar.statusInSession,
    completed: t.calendar.statusCompleted,
    cancelled: t.calendar.statusCancelled,
    no_show: t.calendar.statusNoShow,
  };

  const PrevIcon = isRtl ? ChevronRight : ChevronLeft;
  const NextIcon = isRtl ? ChevronLeft : ChevronRight;

  const [mode, setMode] = useState<CalendarMode>('day');
  const [groupBy, setGroupBy] = useState<GridGroupBy>('staff');
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [bookingSlot, setBookingSlot] = useState<{ date: string; time: string; room: string } | null>(null);
  const [activeApt, setActiveApt] = useState<Appointment | null>(null);
  const [logoError, setLogoError] = useState(false);

  const canBook = session ? getRoleMeta(session.role).canBookAppointments : false;
  const activeBranch = accessibleBranches.find((b) => b.id === activeBranchId);
  const isClinicalOwnTitle = session?.role === 'doctor' || session?.role === 'specialist';
  const headingTitle = isClinicalOwnTitle
    ? isEn
      ? 'My Schedule'
      : 'مواعيدي'
    : isEn
      ? 'Appointments'
      : 'المواعيد';

  const branchAppointments = useMemo(
    () => appointments.filter((a) => a.branchId === activeBranchId && a.status !== 'cancelled'),
    [appointments, activeBranchId]
  );

  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const apt of branchAppointments) {
      const list = map.get(apt.date) || [];
      list.push(apt);
      map.set(apt.date, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [branchAppointments]);

  const dayAppointments = useMemo(
    () => appointmentsByDate.get(selectedDate) || [],
    [appointmentsByDate, selectedDate]
  );

  const weekDays = useMemo(() => getWeekDays(selectedDate, weekStartDay), [selectedDate, weekStartDay]);
  const monthCells = useMemo(() => getMonthGridDays(selectedDate, weekStartDay), [selectedDate, weekStartDay]);

  const weekdayHeaders = useMemo(() => {
    const names = isEn ? EN_DAY_SHORT : AR_DAY_STRIP;
    return Array.from({ length: 7 }, (_, i) => names[(weekStartDay + i) % 7]);
  }, [isEn, weekStartDay]);

  // Dynamic desktop columns: active branch doctors/specialists (matching reference image 2) or rooms
  const desktopColumns = useMemo(() => {
    if (groupBy === 'room') return ROOMS;
    const names: string[] = [];
    const pushUnique = (name: string) => {
      const trimmed = (name || '').trim();
      if (trimmed && !names.includes(trimmed)) names.push(trimmed);
    };
    for (const apt of dayAppointments) pushUnique(apt.staffName);
    for (const s of staff) {
      if (
        s.isActive &&
        (s.branchId === activeBranchId || s.branchIds?.includes(activeBranchId)) &&
        (s.role === 'doctor' || s.role === 'specialist')
      ) {
        pushUnique(s.fullName);
      }
    }
    if (names.length === 0) return ROOMS;
    return names.slice(0, 4);
  }, [groupBy, dayAppointments, staff, activeBranchId]);

  const hourRows = useMemo(() => {
    const startHour = Number((settings.workDayStart || '10:00').split(':')[0]) || 10;
    const endHour = Number((settings.workDayEnd || '18:00').split(':')[0]) || 18;
    const hours: string[] = [];
    for (let h = startHour; h < Math.max(endHour, startHour + 6); h++) {
      hours.push(`${String(h).padStart(2, '0')}:00`);
    }
    return hours;
  }, [settings.workDayStart, settings.workDayEnd]);

  const getPatientFlag = (patientId: string) =>
    patients.find((p) => p.id === patientId)?.hasActiveContraindication;

  const selectedDateObj = parseYmd(selectedDate);
  const mobileSubtitle = `${activeBranch?.name || (isEn ? 'Main Branch' : 'الفرع الرئيسي')}، ${selectedDateObj.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}`;
  const desktopSubtitle = `${(isEn ? EN_DAY_FULL : AR_DAY_FULL)[selectedDateObj.getDay()]} ${selectedDateObj.getDate()} ${selectedDateObj.toLocaleDateString(locale, { month: 'long' })}، ${activeBranch?.name || (isEn ? 'Main Branch' : 'الفرع الرئيسي')}`;

  const periodLabel = () => {
    if (mode === 'week') {
      const s = parseYmd(weekDays[0]);
      const e = parseYmd(weekDays[6]);
      return `${s.getDate()}/${s.getMonth() + 1} - ${e.getDate()}/${e.getMonth() + 1}`;
    }
    if (mode === 'month') {
      return selectedDateObj.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
    }
    return desktopSubtitle;
  };

  const countText = (n: number) => {
    if (isEn) return `${n} appt${n === 1 ? '' : 's'}`;
    if (n === 0) return 'لا توجد مواعيد';
    if (n === 1) return 'موعد واحد';
    if (n === 2) return 'موعدان';
    if (n <= 10) return `${n} مواعيد`;
    return `${n} موعد`;
  };

  const openDay = (ymd: string) => {
    setSelectedDate(ymd);
    setMode('day');
  };

  const stepPeriod = (dir: -1 | 1) => {
    if (mode === 'day') setSelectedDate(addDays(selectedDate, dir));
    else if (mode === 'week') setSelectedDate(addDays(selectedDate, dir * 7));
    else setSelectedDate(addMonths(selectedDate, dir));
  };

  const ModeSwitcher = ({ fullWidth = false }: { fullWidth?: boolean }) => (
    <div
      role="tablist"
      aria-label={isEn ? 'Calendar view mode' : 'طريقة عرض التقويم'}
      className={`rosa-leaf-track grid grid-cols-3 gap-0.5 bg-[#ECEFE3] p-1 ${
        fullWidth ? 'w-full' : 'inline-grid w-[236px]'
      }`}
    >
      {(
        [
          { key: 'day', label: isEn ? 'Day' : 'يوم' },
          { key: 'week', label: isEn ? 'Week' : 'أسبوع' },
          { key: 'month', label: isEn ? 'Month' : 'شهر' },
        ] as const
      ).map((item) => {
        const active = mode === item.key;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => setMode(item.key)}
            className={`rosa-leaf-btn min-h-[44px] px-4 text-sm transition-colors whitespace-nowrap cursor-pointer ${
              active
                ? 'bg-[#0B3F3A] font-bold text-white'
                : 'font-semibold text-[#0B3F3A] hover:bg-[#E2E7D8]'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-5 overflow-x-hidden">
      {/* ===================== MOBILE HEADER (Exact match to reference image 1) ===================== */}
      <div className="flex items-start justify-between gap-3 lg:hidden">
        <div className="min-w-0">
          <h1 className="text-[28px] leading-tight font-bold text-[#0B3F3A]">{headingTitle}</h1>
          <p className="mt-0.5 truncate text-[13px] text-[#4E615C] tabular-nums">
            {mobileSubtitle}
          </p>
        </div>
        {!logoError && (
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-white ring-2 ring-[#B8CD34]/70">
            <img
              src={ROSA_LOGO_SRC}
              alt={t.meta.appName}
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-full w-full scale-[1.09] object-cover"
            />
          </div>
        )}
      </div>

      {/* Mobile View Switcher */}
      <div className="lg:hidden">
        <ModeSwitcher fullWidth />
      </div>

      {/* ===================== DESKTOP HEADER (Exact match to reference image 2) ===================== */}
      <div className="hidden items-center justify-between gap-4 lg:flex">
        <div className="min-w-0">
          <h1 className="text-[30px] leading-tight font-bold text-[#0B3F3A]">{headingTitle}</h1>
          <p className="mt-0.5 text-sm text-[#4E615C] tabular-nums">{periodLabel()}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Quiet prev/today/next controls */}
          <div className="rosa-leaf-btn flex items-center border border-[#E2E7DC] bg-white">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              className="flex h-11 w-10 items-center justify-center text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
              aria-label={isEn ? 'Previous period' : 'الفترة السابقة'}
            >
              <PrevIcon className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="min-h-[44px] px-2 text-xs font-semibold text-[#0B3F3A] hover:underline whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Today' : 'اليوم'}
            </button>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              className="flex h-11 w-10 items-center justify-center text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
              aria-label={isEn ? 'Next period' : 'الفترة التالية'}
            >
              <NextIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <ModeSwitcher />

          {canBook && (
            <button
              type="button"
              onClick={() => setBookingSlot({ date: selectedDate, time: '12:00', room: ROOMS[0] })}
              className="rosa-leaf-btn inline-flex min-h-[48px] items-center justify-center bg-[#0B3F3A] px-7 text-sm font-bold text-white transition-colors hover:bg-[#082F2B] whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Book Appointment' : 'حجز موعد'}
            </button>
          )}
        </div>
      </div>

      {/* ===================== MOBILE WEEK STRIP (for Day View — exact match to reference image 1) ===================== */}
      {mode === 'day' && (
        <div className="border-b border-[#E5EAE0] pb-4 lg:hidden">
          <div className="grid grid-cols-7 gap-1">
            {weekDays.map((ymd) => {
              const d = parseYmd(ymd);
              const active = ymd === selectedDate;
              const hasApts = (appointmentsByDate.get(ymd)?.length || 0) > 0;
              const dayName = (isEn ? EN_DAY_SHORT : AR_DAY_STRIP)[d.getDay()];
              return (
                <button
                  key={ymd}
                  type="button"
                  onClick={() => setSelectedDate(ymd)}
                  className={`rosa-leaf-sm flex min-h-[58px] flex-col items-center justify-center gap-0.5 py-2 transition-colors cursor-pointer ${
                    active ? 'bg-[#B8CD34] text-[#0B3F3A]' : 'text-[#0B3F3A] hover:bg-[#ECEFE3]'
                  }`}
                >
                  <span className={`text-[11px] ${active ? 'font-semibold' : 'text-[#4E615C]'}`}>
                    {dayName}
                  </span>
                  <span className="text-[17px] leading-none font-bold tabular-nums">
                    {d.getDate()}
                  </span>
                  {hasApts && !active && (
                    <span className="mt-0.5 h-1 w-1 rounded-full bg-[#0B3F3A]/40" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile week/month stepper */}
      {mode !== 'day' && (
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => stepPeriod(-1)}
            className="rosa-leaf-btn flex h-11 w-11 items-center justify-center border border-[#DCE2D8] bg-white text-[#0B3F3A] cursor-pointer"
            aria-label={isEn ? 'Previous period' : 'الفترة السابقة'}
          >
            <PrevIcon className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(today)}
            className="min-h-[44px] text-sm font-bold text-[#0B3F3A] tabular-nums cursor-pointer"
          >
            {periodLabel()}
          </button>
          <button
            type="button"
            onClick={() => stepPeriod(1)}
            className="rosa-leaf-btn flex h-11 w-11 items-center justify-center border border-[#DCE2D8] bg-white text-[#0B3F3A] cursor-pointer"
            aria-label={isEn ? 'Next period' : 'الفترة التالية'}
          >
            <NextIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ===================== DAY VIEW ===================== */}
      {mode === 'day' && (
        <>
          {/* Mobile Day View: Hourly appointment cards with colored curved start edge (exact match to image 1) */}
          <div className="space-y-3 lg:hidden">
            {dayAppointments.length === 0 ? (
              <div className="rosa-leaf-card border border-dashed border-[#D3DBD0] bg-white px-5 py-10 text-center">
                <p className="text-sm font-semibold text-[#0B3F3A]">
                  {isEn ? 'No appointments scheduled' : 'لا توجد مواعيد في هذا اليوم'}
                </p>
                <p className="mt-1 text-xs text-[#6E7E79]">
                  {isEn ? 'Tap the button below to book a new visit.' : 'اضغط زر حجز موعد بالأسفل لإضافة حجز جديد.'}
                </p>
              </div>
            ) : (
              dayAppointments.map((apt) => {
                const vis = getStatusVisual(apt.status, isEn);
                const hasFlag = getPatientFlag(apt.patientId);
                return (
                  <div
                    key={apt.id}
                    className="grid grid-cols-[50px_minmax(0,1fr)] items-start gap-2.5"
                  >
                    <div className="pt-4 text-[13px] font-bold text-[#0B3F3A] tabular-nums">
                      {apt.startTime}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveApt(apt)}
                      className={`rosa-apt-card flex min-h-[72px] w-full items-center justify-between gap-3 border px-4 py-3 text-start transition-colors hover:brightness-[0.98] cursor-pointer ${vis.bg} ${vis.border} ${vis.accent}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[15px] font-bold text-[#0B3F3A]">
                            {apt.patientName}
                          </span>
                          {hasFlag && (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#7D221A]" aria-hidden="true" />
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[12px] text-[#4E615C]">
                          {apt.serviceName}
                          {apt.staffName ? `، ${apt.staffName}` : ''}
                        </div>
                      </div>
                      <span className="shrink-0 text-[12px] font-semibold text-[#0B3F3A]">
                        {vis.label}
                      </span>
                    </button>
                  </div>
                );
              })
            )}

            {/* Prominent full-width Book Appointment CTA on mobile (exact match to image 1) */}
            {canBook && (
              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => setBookingSlot({ date: selectedDate, time: '12:00', room: ROOMS[0] })}
                  className="rosa-leaf-btn flex min-h-[54px] w-full items-center justify-center bg-[#0B3F3A] px-6 text-[16px] font-bold text-white transition-colors hover:bg-[#082F2B] cursor-pointer"
                >
                  {isEn ? 'Book Appointment' : 'حجز موعد'}
                </button>
              </div>
            )}
          </div>

          {/* Desktop Day View: Clean white grid with staff/room columns & leaf blocks (exact match to image 2) */}
          <div className="hidden space-y-2.5 lg:block">
            <div className="flex items-center justify-end gap-4 text-xs">
              <button
                type="button"
                onClick={() => setGroupBy('staff')}
                className={`cursor-pointer transition-colors ${
                  groupBy === 'staff'
                    ? 'font-bold text-[#0B3F3A] underline underline-offset-4'
                    : 'text-[#6E7E79] hover:text-[#0B3F3A]'
                }`}
              >
                {isEn ? 'By Specialist' : 'حسب الأخصائي'}
              </button>
              <button
                type="button"
                onClick={() => setGroupBy('room')}
                className={`cursor-pointer transition-colors ${
                  groupBy === 'room'
                    ? 'font-bold text-[#0B3F3A] underline underline-offset-4'
                    : 'text-[#6E7E79] hover:text-[#0B3F3A]'
                }`}
              >
                {isEn ? 'By Room' : 'حسب الغرفة'}
              </button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#E5EAE0] bg-white">
              {/* Header row */}
              <div
                className="grid border-b border-[#E5EAE0]"
                style={{
                  gridTemplateColumns: `76px repeat(${desktopColumns.length}, minmax(0, 1fr))`,
                }}
              >
                <div className="border-e border-[#ECEFE7] py-4" />
                {desktopColumns.map((col) => (
                  <div
                    key={col}
                    className="truncate border-e border-[#ECEFE7] px-4 py-4 text-center text-[15px] font-bold text-[#0B3F3A] last:border-e-0"
                  >
                    {col}
                  </div>
                ))}
              </div>

              {/* Hourly rows */}
              <div>
                {hourRows.map((hourTime) => {
                  const hourPrefix = hourTime.slice(0, 2);
                  return (
                    <div
                      key={hourTime}
                      className="grid min-h-[104px] border-b border-[#ECEFE7] last:border-b-0"
                      style={{
                        gridTemplateColumns: `76px repeat(${desktopColumns.length}, minmax(0, 1fr))`,
                      }}
                    >
                      <div className="border-e border-[#ECEFE7] pt-3 text-center text-xs font-medium text-[#4E615C] tabular-nums">
                        {hourTime}
                      </div>

                      {desktopColumns.map((col) => {
                        const cellApts = dayAppointments.filter((a) => {
                          if (a.startTime.slice(0, 2) !== hourPrefix) return false;
                          if (groupBy === 'room') return a.roomName === col;
                          return a.staffName === col;
                        });

                        return (
                          <div
                            key={col}
                            className="flex min-w-0 flex-col gap-1.5 border-e border-[#ECEFE7] p-2 last:border-e-0"
                          >
                            {cellApts.length > 0 ? (
                              cellApts.map((apt) => {
                                const hasFlag = getPatientFlag(apt.patientId);
                                return (
                                  <button
                                    key={apt.id}
                                    type="button"
                                    onClick={() => setActiveApt(apt)}
                                    className="rosa-leaf-card flex min-h-[68px] w-full flex-col justify-start border border-[#DCE6E1] bg-[#E5EFEA] px-4 py-3 text-start transition-colors hover:bg-[#DAE7E0] cursor-pointer"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate text-[14px] font-bold text-[#0B3F3A] tabular-nums">
                                        {apt.startTime} {apt.patientName}
                                      </span>
                                      {hasFlag && (
                                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#7D221A]" aria-hidden="true" />
                                      )}
                                    </div>
                                    <span className="mt-1 truncate text-xs text-[#4E615C]">
                                      {apt.serviceName}
                                    </span>
                                  </button>
                                );
                              })
                            ) : (
                              <button
                                type="button"
                                disabled={!canBook}
                                onClick={() =>
                                  canBook &&
                                  setBookingSlot({
                                    date: selectedDate,
                                    time: hourTime,
                                    room: groupBy === 'room' ? col : ROOMS[0],
                                  })
                                }
                                className={`rosa-leaf-btn flex h-full min-h-[68px] w-full items-center justify-center text-xs text-transparent transition-colors ${
                                  canBook
                                    ? 'hover:bg-[#F8F9F4] hover:text-[#4E615C] cursor-pointer'
                                    : 'cursor-default'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                  {isEn ? `Book ${hourTime}` : `حجز ${hourTime}`}
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ===================== WEEK VIEW ===================== */}
      {mode === 'week' && (
        <>
          {/* Mobile Week View: List of 7 days with count (tap day to open Day View) */}
          <div className="space-y-2.5 lg:hidden">
            {weekDays.map((ymd) => {
              const d = parseYmd(ymd);
              const list = appointmentsByDate.get(ymd) || [];
              const isToday = ymd === today;
              const dayName = (isEn ? EN_DAY_FULL : AR_DAY_FULL)[d.getDay()];
              const uniqueCats = Array.from(new Set(list.map((a) => a.serviceCategory)));
              return (
                <button
                  key={ymd}
                  type="button"
                  onClick={() => openDay(ymd)}
                  className={`rosa-leaf-card flex min-h-[64px] w-full items-center justify-between border px-4 py-3 text-start transition-colors cursor-pointer ${
                    isToday
                      ? 'border-[#0B3F3A] bg-[#EEF4CF]'
                      : 'border-[#E2E7DC] bg-white hover:border-[#0B3F3A]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-bold text-[#0B3F3A]">{dayName}</span>
                      <span className="text-xs text-[#4E615C] tabular-nums">
                        {d.getDate()}/{d.getMonth() + 1}
                      </span>
                    </div>
                    {uniqueCats.length > 0 && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        {uniqueCats.map((cat) => (
                          <span
                            key={cat}
                            className={`h-2 w-2 rounded-full ${categoryDot[cat]}`}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#0B3F3A] tabular-nums">
                      {countText(list.length)}
                    </span>
                    <NextIcon className="h-4 w-4 text-[#6E7E79]" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop Week View: 7-column calm overview */}
          <div className="hidden grid-cols-7 gap-2.5 lg:grid">
            {weekDays.map((ymd) => {
              const d = parseYmd(ymd);
              const list = appointmentsByDate.get(ymd) || [];
              const isToday = ymd === today;
              const dayName = (isEn ? EN_DAY_SHORT : AR_DAY_FULL)[d.getDay()];
              return (
                <div
                  key={ymd}
                  className={`rosa-leaf-card flex min-w-0 flex-col border p-3 ${
                    isToday ? 'border-[#0B3F3A] bg-[#F4F7E6]' : 'border-[#E5EAE0] bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openDay(ymd)}
                    className="mb-2.5 flex min-h-[44px] w-full flex-col border-b border-[#ECEFE7] pb-2 text-start cursor-pointer"
                  >
                    <span className="text-[11px] font-medium text-[#6E7E79]">{dayName}</span>
                    <div className="flex w-full items-baseline justify-between">
                      <span className="text-lg font-bold text-[#0B3F3A] tabular-nums">
                        {d.getDate()}
                      </span>
                      <span className="text-[11px] font-bold text-[#4E615C] tabular-nums">
                        {list.length}
                      </span>
                    </div>
                  </button>

                  <div className="flex-1 space-y-1.5">
                    {list.slice(0, 4).map((apt) => (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => setActiveApt(apt)}
                        className="rosa-leaf-sm flex min-h-[44px] w-full flex-col justify-center bg-[#E5EFEA] px-2.5 py-1.5 text-start transition-colors hover:bg-[#DAE7E0] cursor-pointer"
                      >
                        <span className="truncate text-[11px] font-bold text-[#0B3F3A]">
                          {apt.patientName}
                        </span>
                        <span className="text-[10px] text-[#4E615C] tabular-nums">
                          {apt.startTime}
                        </span>
                      </button>
                    ))}
                    {list.length > 4 && (
                      <button
                        type="button"
                        onClick={() => openDay(ymd)}
                        className="rosa-leaf-sm flex min-h-[36px] w-full items-center justify-center text-[11px] font-bold text-[#0B3F3A] hover:bg-[#F8F9F4] tabular-nums cursor-pointer"
                      >
                        +{list.length - 4}
                      </button>
                    )}
                    {list.length === 0 && (
                      <div className="py-6 text-center text-xs text-[#9AA6A1]">—</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ===================== MONTH VIEW (Mobile dots / Desktop compact grid) ===================== */}
      {mode === 'month' && (
        <div className="overflow-hidden rounded-2xl border border-[#E5EAE0] bg-white">
          <div className="grid grid-cols-7 border-b border-[#E5EAE0] bg-[#F8F9F4]">
            {weekdayHeaders.map((label) => (
              <div
                key={label}
                className="truncate py-3 text-center text-[11px] font-bold text-[#4E615C]"
              >
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {monthCells.map(({ ymd, inMonth }) => {
              const d = parseYmd(ymd);
              const list = appointmentsByDate.get(ymd) || [];
              const isToday = ymd === today;
              const dots = list.slice(0, 3);
              return (
                <button
                  key={ymd}
                  type="button"
                  onClick={() => openDay(ymd)}
                  className={`flex min-h-[56px] min-w-0 flex-col items-center justify-between border-e border-b border-[#ECEFE7] p-1.5 text-center transition-colors lg:min-h-[96px] lg:items-stretch lg:p-2 lg:text-start cursor-pointer [&:nth-child(7n)]:border-e-0 ${
                    isToday
                      ? 'bg-[#EEF4CF]/70'
                      : inMonth
                        ? 'bg-white hover:bg-[#F8F9F4]'
                        : 'bg-[#F8F9F4]/60 text-[#9AA6A1]'
                  }`}
                >
                  <div className="flex w-full items-center justify-center lg:justify-between">
                    <span
                      className={`inline-flex h-7 min-w-[28px] items-center justify-center px-1 text-xs font-bold tabular-nums ${
                        isToday
                          ? 'rosa-leaf-sm bg-[#0B3F3A] text-white'
                          : inMonth
                            ? 'text-[#0B3F3A]'
                            : 'text-[#9AA6A1]'
                      }`}
                    >
                      {d.getDate()}
                    </span>
                    {list.length > 0 && (
                      <span className="hidden text-[11px] font-bold text-[#4E615C] tabular-nums lg:inline">
                        {list.length}
                      </span>
                    )}
                  </div>

                  {/* Mobile dots */}
                  <div className="mt-1 flex items-center justify-center gap-1 lg:hidden">
                    {dots.map((apt) => (
                      <span
                        key={apt.id}
                        className={`h-1.5 w-1.5 rounded-full ${categoryDot[apt.serviceCategory]}`}
                        aria-hidden="true"
                      />
                    ))}
                    {list.length > 3 && (
                      <span className="text-[9px] font-bold text-[#0B3F3A] tabular-nums">+</span>
                    )}
                  </div>

                  {/* Desktop compact list */}
                  <div className="mt-1.5 hidden flex-1 space-y-1 lg:block">
                    {list.slice(0, 2).map((apt) => (
                      <div
                        key={apt.id}
                        className="truncate rounded-md bg-[#E5EFEA] px-1.5 py-0.5 text-[10px] font-semibold text-[#0B3F3A]"
                      >
                        <span className="tabular-nums">{apt.startTime}</span> {apt.patientName}
                      </div>
                    ))}
                    {list.length > 2 && (
                      <div className="px-1 text-[10px] font-semibold text-[#4E615C] tabular-nums">
                        +{list.length - 2}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================== APPOINTMENT DETAIL MODAL ===================== */}
      {activeApt && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B3F3A]/40 p-0 sm:items-center sm:p-4">
          <div className="rosa-leaf-card w-full max-w-md border border-[#DCE2D8] bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#4E615C]">
                  {categoryLabel[activeApt.serviceCategory]} · {activeApt.roomName}
                </p>
                <h2 className="mt-1 text-lg font-bold text-[#0B3F3A]">
                  {activeApt.patientName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveApt(null)}
                className="rosa-leaf-btn min-h-[44px] px-3 text-xs font-semibold text-[#4E615C] hover:bg-[#F8F9F4] cursor-pointer"
              >
                {t.common.close}
              </button>
            </div>

            <div className="mt-4 space-y-2 border-y border-[#E5EAE0] py-4 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-[#4E615C]">{isEn ? 'Service' : 'الخدمة'}</span>
                <span className="font-bold text-[#0B3F3A]">{activeApt.serviceName}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#4E615C]">{t.common.time}</span>
                <span className="tabular-nums text-[#0B3F3A]">
                  {activeApt.date} · {activeApt.startTime} ({activeApt.durationMin} {t.common.minutes})
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#4E615C]">{t.calendar.specialist}</span>
                <span className="text-[#0B3F3A]">{activeApt.staffName}</span>
              </div>
              {activeApt.deviceName && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#4E615C]">{isEn ? 'Device' : 'الجهاز'}</span>
                  <span className="text-[#0B3F3A]">{activeApt.deviceName}</span>
                </div>
              )}
              {activeApt.checkedInMethod === 'qr' && (
                <div className="flex justify-between gap-3">
                  <span className="text-[#4E615C]">{t.calendar.checkIn}</span>
                  <span className="font-bold text-[#0B3F3A]">QR</span>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <span className="text-[#4E615C]">{t.common.price}</span>
                <span className="font-bold text-[#0B3F3A] tabular-nums">
                  {formatCurrency(activeApt.pricePiasters)}
                </span>
              </div>
              {activeApt.notes && (
                <div className="pt-2 text-xs text-[#4E615C]">
                  {t.common.notes}: {activeApt.notes}
                </div>
              )}
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold text-[#4E615C]">
                {isEn ? 'Update status' : 'تحديث الحالة'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  ['booked', 'arrived', 'in_session', 'completed', 'no_show', 'cancelled'] as AppointmentStatus[]
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={async () => {
                      try {
                        await updateAppointmentStatus(activeApt.id, st);
                        setActiveApt({ ...activeApt, status: st });
                      } catch {
                        // Toast displayed by context.
                      }
                    }}
                    className={`rosa-leaf-btn min-h-[44px] border px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      activeApt.status === st
                        ? 'border-[#B8CD34] bg-[#B8CD34] text-[#0B3F3A]'
                        : 'border-[#DCE2D8] bg-white text-[#4E615C] hover:bg-[#F8F9F4]'
                    }`}
                  >
                    {statusLabel[st]}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const pid = activeApt.patientId;
                setActiveApt(null);
                onOpenPatient(pid);
              }}
              className="rosa-leaf-btn mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 bg-[#0B3F3A] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#082F2B] cursor-pointer"
            >
              <UserRound className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
              <span>{t.calendar.openPatientFile}</span>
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
