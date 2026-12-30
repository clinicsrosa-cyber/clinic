import { useMemo, useState } from 'react';
import { ArrowLeft, Star } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { formatEgp } from '../lib/money';
import { addDaysYmd } from '../lib/clinical';
import { todayYmd } from '../lib/seedData';

type PeriodKey = 'day' | 'week' | 'month';

interface Props {
  onOpenBranch: (branchId: string) => void;
}

const PERIOD_OPTIONS: { key: PeriodKey; label: string; caption: string }[] = [
  { key: 'day', label: 'يوم', caption: 'اليوم' },
  { key: 'week', label: 'أسبوع', caption: 'آخر 7 أيام' },
  { key: 'month', label: 'شهر', caption: 'آخر 30 يوماً' },
];

function getPeriodStart(period: PeriodKey, today: string): string {
  if (period === 'day') return today;
  if (period === 'week') return addDaysYmd(today, -6);
  return addDaysYmd(today, -29);
}

function isInPeriod(ymd: string | undefined, start: string, end: string): boolean {
  if (!ymd || ymd.length < 10) return false;
  const d = ymd.slice(0, 10);
  return d >= start && d <= end;
}

function RatingStars({ value }: { value: number }) {
  const rounded = Math.round(value);
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`h-3.5 w-3.5 ${
            n <= rounded ? 'fill-[#B8CD34] text-[#0B3F3A]' : 'text-[#C3CCC0]'
          }`}
          strokeWidth={1.6}
        />
      ))}
    </span>
  );
}

export function AdminDashboardView({ onOpenBranch }: Props) {
  const {
    session,
    accessibleBranches,
    patients,
    appointments,
    payments,
    expenses,
    installments,
    ratings,
  } = useItqan();

  const [period, setPeriod] = useState<PeriodKey>('month');
  const today = todayYmd();
  const periodStart = getPeriodStart(period, today);
  const periodMeta = PERIOD_OPTIONS.find((p) => p.key === period) ?? PERIOD_OPTIONS[2];

  const isSystemAdmin = session?.role === 'system_admin';

  const summary = useMemo(() => {
    const allowedIds = new Set(accessibleBranches.map((b) => b.id));

    const periodPayments = payments.filter(
      (p) => allowedIds.has(p.branchId) && isInPeriod(p.paidDate, periodStart, today)
    );
    const totalIncomePiasters = periodPayments.reduce((acc, p) => acc + (p.amountPiasters || 0), 0);

    const periodExpenses = expenses.filter(
      (e) => allowedIds.has(e.branchId) && isInPeriod(e.expenseDate, periodStart, today)
    );
    const totalExpensesPiasters = periodExpenses.reduce(
      (acc, e) => acc + (e.amountPiasters || 0),
      0
    );

    const netPiasters = totalIncomePiasters - totalExpensesPiasters;

    const periodAppointments = appointments.filter(
      (a) => allowedIds.has(a.branchId) && isInPeriod(a.date, periodStart, today)
    );

    const uniquePatientsSet = new Set<string>();
    periodAppointments.forEach((a) => {
      if (a.status !== 'cancelled') uniquePatientsSet.add(a.patientId);
    });
    periodPayments.forEach((p) => uniquePatientsSet.add(p.patientId));

    const totalActivePatients = patients.filter(
      (p) => allowedIds.has(p.branchId) && p.status === 'active'
    ).length;

    const overdueInstallments = installments.filter(
      (ins) =>
        allowedIds.has(ins.branchId) &&
        ins.status !== 'paid' &&
        ins.status !== 'cancelled' &&
        (ins.status === 'overdue' || ins.dueDate < today)
    );
    const overdueCount = overdueInstallments.length;
    const overduePiasters = overdueInstallments.reduce(
      (acc, ins) => acc + Math.max(0, (ins.amountPiasters || 0) - (ins.paidPiasters || 0)),
      0
    );

    const branchRows = accessibleBranches.map((branch) => {
      const bIncome = periodPayments
        .filter((p) => p.branchId === branch.id)
        .reduce((acc, p) => acc + (p.amountPiasters || 0), 0);

      const bAppts = periodAppointments.filter((a) => a.branchId === branch.id);
      const bEligible = bAppts.filter((a) => a.status !== 'cancelled');
      const bAttended = bEligible.filter(
        (a) => a.status === 'arrived' || a.status === 'in_session' || a.status === 'completed'
      );
      const attendanceRate =
        bEligible.length > 0 ? Math.round((bAttended.length / bEligible.length) * 100) : null;

      const bPatientsSet = new Set<string>();
      bEligible.forEach((a) => bPatientsSet.add(a.patientId));
      periodPayments
        .filter((p) => p.branchId === branch.id)
        .forEach((p) => bPatientsSet.add(p.patientId));

      const bRatings = ratings.filter(
        (r) => r.branchId === branch.id && isInPeriod(r.ratingDate, periodStart, today)
      );
      const ratingAvg =
        bRatings.length > 0
          ? bRatings.reduce((acc, r) => acc + r.score, 0) / bRatings.length
          : null;

      return {
        branch,
        incomePiasters: bIncome,
        patientsCount: bPatientsSet.size,
        attendanceRate,
        attendedCount: bAttended.length,
        scheduledCount: bEligible.length,
        ratingAvg,
        ratingCount: bRatings.length,
      };
    });

    return {
      totalIncomePiasters,
      totalExpensesPiasters,
      netPiasters,
      periodPatientsCount: uniquePatientsSet.size,
      totalActivePatients,
      overdueCount,
      overduePiasters,
      branchRows,
    };
  }, [
    accessibleBranches,
    appointments,
    expenses,
    installments,
    patients,
    payments,
    periodStart,
    ratings,
    today,
  ]);

  if (!session) return null;

  return (
    <div className="space-y-10">
      {/* Page Header & Period Filter */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold text-[#4E615C]">
            {isSystemAdmin ? 'ملخص جميع الفروع' : 'ملخص الفرع'}
          </p>
          <h1 className="mt-1.5 text-2xl font-extrabold text-[#0B3F3A] sm:text-3xl [text-wrap:balance]">
            لوحة المدير
          </h1>
        </div>

        <div
          className="inline-flex w-full rounded-lg border border-[#DCE2D8] bg-white p-1 sm:w-auto"
          role="tablist"
          aria-label="الفترة الزمنية"
        >
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(opt.key)}
                className={`min-h-[44px] flex-1 rounded-md px-5 text-sm font-bold transition-colors duration-150 whitespace-nowrap cursor-pointer sm:flex-none ${
                  active
                    ? 'bg-[#B8CD34] text-[#0B3F3A]'
                    : 'text-[#4E615C] hover:text-[#0B3F3A]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Executive Summary — Clean typographic strip with hairline dividers (no box clutter) */}
      <section
        aria-label="المؤشرات المالية والتشغيلية"
        className="rounded-xl border border-[#DCE2D8] bg-white"
      >
        <div className="grid grid-cols-1 divide-y divide-[#DCE2D8] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x lg:divide-x-reverse">
          {/* Income */}
          <div className="p-6">
            <div className="text-xs font-bold text-[#4E615C]">إجمالي الدخل</div>
            <div className="mt-2.5 text-2xl font-extrabold text-[#0B3F3A] tabular-nums">
              {formatEgp(summary.totalIncomePiasters)}
            </div>
            <div className="mt-1 text-xs text-[#6E7E79]">{periodMeta.caption}</div>
          </div>

          {/* Expenses */}
          <div className="p-6 sm:border-r sm:border-[#DCE2D8] lg:border-r-0">
            <div className="text-xs font-bold text-[#4E615C]">المصروفات</div>
            <div className="mt-2.5 text-2xl font-extrabold text-[#0B3F3A] tabular-nums">
              {formatEgp(summary.totalExpensesPiasters)}
            </div>
            <div className="mt-1 text-xs text-[#6E7E79]">{periodMeta.caption}</div>
          </div>

          {/* Net */}
          <div className="p-6 sm:border-t sm:border-[#DCE2D8] lg:border-t-0">
            <div className="text-xs font-bold text-[#4E615C]">الصافي</div>
            <div
              className={`mt-2.5 text-2xl font-extrabold tabular-nums ${
                summary.netPiasters < 0 ? 'text-[#7D221A]' : 'text-[#0B3F3A]'
              }`}
            >
              {formatEgp(summary.netPiasters)}
            </div>
            <div className="mt-1 text-xs text-[#6E7E79]">الدخل مطروحاً منه المصروفات</div>
          </div>

          {/* Patients */}
          <div className="p-6 sm:border-t sm:border-r sm:border-[#DCE2D8] lg:border-t-0 lg:border-r-0">
            <div className="text-xs font-bold text-[#4E615C]">المرضى</div>
            <div className="mt-2.5 text-2xl font-extrabold text-[#0B3F3A] tabular-nums">
              {summary.periodPatientsCount.toLocaleString('ar-EG')}
            </div>
            <div className="mt-1 text-xs text-[#6E7E79] tabular-nums">
              من أصل {summary.totalActivePatients.toLocaleString('ar-EG')} نشط
            </div>
          </div>

          {/* Overdue Installments */}
          <div className="p-6 sm:col-span-2 sm:border-t sm:border-[#DCE2D8] lg:col-span-1 lg:border-t-0">
            <div className="text-xs font-bold text-[#4E615C]">الأقساط المتأخرة</div>
            <div
              className={`mt-2.5 text-2xl font-extrabold tabular-nums ${
                summary.overdueCount > 0 ? 'text-[#7D221A]' : 'text-[#0B3F3A]'
              }`}
            >
              {formatEgp(summary.overduePiasters)}
            </div>
            <div className="mt-1 text-xs text-[#6E7E79] tabular-nums">
              {summary.overdueCount > 0
                ? `${summary.overdueCount.toLocaleString('ar-EG')} قسط مستحق`
                : 'لا توجد أقساط متأخرة'}
            </div>
          </div>
        </div>
      </section>

      {/* Branches Section */}
      <section aria-label="أداء الفروع" className="space-y-5">
        <div className="flex items-end justify-between gap-4 border-b border-[#DCE2D8] pb-3.5">
          <div>
            <h2 className="text-lg font-extrabold text-[#0B3F3A]">الفروع</h2>
            <p className="mt-0.5 text-xs text-[#4E615C] tabular-nums">
              مقارنة الأداء خلال {periodMeta.caption} · {summary.branchRows.length} فرع
            </p>
          </div>
        </div>

        {summary.branchRows.length === 0 ? (
          <div className="rounded-xl border border-[#DCE2D8] bg-white px-6 py-14 text-center">
            <p className="text-base font-bold text-[#0B3F3A]">لا توجد فروع مسجلة بعد</p>
            <p className="mt-1.5 text-sm text-[#4E615C]">
              عند إضافة الفروع ستظهر هنا مقارنات الدخل والحضور والتقييم لكل فرع.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {summary.branchRows.map((row) => (
              <article
                key={row.branch.id}
                className="flex flex-col justify-between rounded-xl border border-[#DCE2D8] bg-white p-6 sm:p-7"
              >
                <div>
                  {/* Branch heading */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="text-xl font-extrabold text-[#0B3F3A] truncate">
                        {row.branch.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#6E7E79]">
                        {row.branch.city}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        {row.branch.isActive ? 'نشط' : 'موقوف'}
                      </p>
                    </div>
                  </div>

                  {/* Key metrics inside branch */}
                  <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[#DCE2D8] pt-5">
                    <div>
                      <div className="text-xs text-[#6E7E79]">الدخل</div>
                      <div className="mt-1 text-lg font-extrabold text-[#0B3F3A] tabular-nums">
                        {formatEgp(row.incomePiasters)}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-[#6E7E79]">عدد المرضى</div>
                      <div className="mt-1 text-lg font-extrabold text-[#0B3F3A] tabular-nums">
                        {row.patientsCount.toLocaleString('ar-EG')}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#6E7E79]">
                        <span>نسبة الحضور</span>
                        <span className="font-bold text-[#0B3F3A] tabular-nums">
                          {row.attendanceRate !== null ? `${row.attendanceRate}%` : '—'}
                        </span>
                      </div>
                      <div
                        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF2EC]"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full bg-[#0B3F3A]"
                          style={{ width: `${row.attendanceRate ?? 0}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[11px] text-[#6E7E79] tabular-nums">
                        {row.scheduledCount > 0
                          ? `${row.attendedCount} من ${row.scheduledCount} موعد`
                          : 'لا توجد مواعيد في هذه الفترة'}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-[#6E7E79]">تقييم الخدمة</div>
                      {row.ratingAvg !== null ? (
                        <div className="mt-1.5 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-extrabold text-[#0B3F3A] tabular-nums">
                              {row.ratingAvg.toFixed(1)}
                            </span>
                            <RatingStars value={row.ratingAvg} />
                          </div>
                          <div className="text-[11px] text-[#6E7E79] tabular-nums">
                            {row.ratingCount.toLocaleString('ar-EG')} تقييم
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1.5 text-sm text-[#6E7E79]">لا يوجد تقييم بعد</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Single clear branch action */}
                <button
                  type="button"
                  onClick={() => onOpenBranch(row.branch.id)}
                  className="mt-7 flex min-h-[48px] w-full items-center justify-between rounded-lg bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] cursor-pointer"
                >
                  <span>فتح صفحات الفرع</span>
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
