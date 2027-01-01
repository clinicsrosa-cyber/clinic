import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Star } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { addDaysYmd } from '../lib/clinical';
import { todayYmd } from '../lib/seedData';

type PeriodKey = 'day' | 'week' | 'month';

interface Props {
  onOpenBranch: (branchId: string) => void;
}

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
  const { t, locale, isRtl, formatCurrency } = useI18n();

  const periodOptions: { key: PeriodKey; label: string; caption: string }[] = [
    { key: 'day', label: t.dashboard.periodDay, caption: t.dashboard.captionDay },
    { key: 'week', label: t.dashboard.periodWeek, caption: t.dashboard.captionWeek },
    { key: 'month', label: t.dashboard.periodMonth, caption: t.dashboard.captionMonth },
  ];

  const [period, setPeriod] = useState<PeriodKey>('month');
  const today = todayYmd();
  const periodStart = getPeriodStart(period, today);
  const periodMeta = periodOptions.find((p) => p.key === period) ?? periodOptions[2];

  const isSystemAdmin = session?.role === 'system_admin';
  const BranchArrow = isRtl ? ArrowLeft : ArrowRight;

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
    <div className="space-y-8">
      {/* Page Header & Period Filter */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold text-[#4E615C]">
            {isSystemAdmin ? t.dashboard.eyebrowAll : t.dashboard.eyebrowBranch}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#0B3F3A] sm:text-3xl [text-wrap:balance]">
            {t.dashboard.title}
          </h1>
        </div>

        <div
          className="rosa-leaf-track inline-flex w-full bg-[#ECEFE3] p-1 sm:w-auto"
          role="tablist"
          aria-label={t.dashboard.periodAria}
        >
          {periodOptions.map((opt) => {
            const active = period === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(opt.key)}
                className={`rosa-leaf-btn min-h-[44px] flex-1 px-6 text-sm font-bold transition-colors duration-150 whitespace-nowrap cursor-pointer sm:flex-none ${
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

      {/* Hero Deep Forest Green Executive KPI Bar (exact match to attached dashboard mockup) */}
      <section
        aria-label={t.dashboard.metricsAria}
        className="overflow-hidden rounded-[26px] bg-[#0B3F3A] text-white"
      >
        <div
          className={`grid grid-cols-1 divide-y divide-white/12 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x ${
            isRtl ? 'lg:divide-x-reverse' : ''
          }`}
        >
          {/* Income */}
          <div className="px-6 py-6 text-center sm:text-start">
            <div className="text-xs font-medium text-[#C2D4CE]">{t.dashboard.totalIncome}</div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">
              {formatCurrency(summary.totalIncomePiasters)}
            </div>
            <div className="mt-1 text-[11px] text-[#A6BCB6]">{periodMeta.caption}</div>
          </div>

          {/* Expenses */}
          <div className="px-6 py-6 text-center sm:border-s sm:border-white/12 sm:text-start lg:border-s-0">
            <div className="text-xs font-medium text-[#C2D4CE]">{t.dashboard.expenses}</div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">
              {formatCurrency(summary.totalExpensesPiasters)}
            </div>
            <div className="mt-1 text-[11px] text-[#A6BCB6]">{periodMeta.caption}</div>
          </div>

          {/* Net */}
          <div className="px-6 py-6 text-center sm:border-t sm:border-white/12 sm:text-start lg:border-t-0">
            <div className="text-xs font-medium text-[#C2D4CE]">{t.dashboard.net}</div>
            <div
              className={`mt-2 text-2xl font-bold tabular-nums ${
                summary.netPiasters < 0 ? 'text-[#F9C6C0]' : 'text-[#B8CD34]'
              }`}
            >
              {formatCurrency(summary.netPiasters)}
            </div>
            <div className="mt-1 text-[11px] text-[#A6BCB6]">{t.dashboard.netCaption}</div>
          </div>

          {/* Patients */}
          <div className="px-6 py-6 text-center sm:border-t sm:border-s sm:border-white/12 sm:text-start lg:border-t-0 lg:border-s-0">
            <div className="text-xs font-medium text-[#C2D4CE]">{t.dashboard.patients}</div>
            <div className="mt-2 text-2xl font-bold text-white tabular-nums">
              {summary.periodPatientsCount.toLocaleString(locale)}
            </div>
            <div className="mt-1 text-[11px] text-[#A6BCB6] tabular-nums">
              {t.dashboard.activePatientsSub(summary.totalActivePatients.toLocaleString(locale))}
            </div>
          </div>

          {/* Overdue Installments */}
          <div className="px-6 py-6 text-center sm:col-span-2 sm:border-t sm:border-white/12 sm:text-start lg:col-span-1 lg:border-t-0">
            <div className="text-xs font-medium text-[#C2D4CE]">{t.dashboard.overdueInstallments}</div>
            <div
              className={`mt-2 text-2xl font-bold tabular-nums ${
                summary.overdueCount > 0 ? 'text-[#FBD38D]' : 'text-white'
              }`}
            >
              {formatCurrency(summary.overduePiasters)}
            </div>
            <div className="mt-1 text-[11px] text-[#A6BCB6] tabular-nums">
              {summary.overdueCount > 0
                ? t.dashboard.overdueCountSub(summary.overdueCount.toLocaleString(locale))
                : t.dashboard.noOverdue}
            </div>
          </div>
        </div>
      </section>

      {/* Branches Section */}
      <section aria-label={t.dashboard.branchesPerformanceAria} className="space-y-5">
        <div className="flex items-end justify-between gap-4 border-b border-[#E2E7DC] pb-3">
          <div>
            <h2 className="text-lg font-bold text-[#0B3F3A]">{t.dashboard.branchesTitle}</h2>
            <p className="mt-0.5 text-xs text-[#4E615C] tabular-nums">
              {t.dashboard.branchesSubtitle(periodMeta.caption, summary.branchRows.length)}
            </p>
          </div>
        </div>

        {summary.branchRows.length === 0 ? (
          <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-14 text-center">
            <p className="text-base font-bold text-[#0B3F3A]">{t.dashboard.emptyBranchesTitle}</p>
            <p className="mt-1.5 text-sm text-[#4E615C]">
              {t.dashboard.emptyBranchesDesc}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {summary.branchRows.map((row) => {
              const needsFollowUp =
                (row.attendanceRate !== null && row.attendanceRate < 75) ||
                (row.ratingAvg !== null && row.ratingAvg < 4.2);
              const badgeLabel = needsFollowUp
                ? locale.startsWith('en')
                  ? 'Needs Follow-up'
                  : 'محتاج متابعة'
                : locale.startsWith('en')
                  ? 'Good Performance'
                  : 'أداء جيد';
              const ratingPercent =
                row.ratingAvg !== null ? Math.min(100, Math.max(0, (row.ratingAvg / 5) * 100)) : 0;

              return (
                <article
                  key={row.branch.id}
                  className="rosa-leaf-card flex flex-col justify-between border border-[#E2E7DC] bg-white p-6 sm:p-7"
                >
                  <div className="space-y-5">
                    {/* Branch heading + soft performance badge */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-xl font-bold text-[#0B3F3A] truncate sm:text-2xl">
                          {row.branch.name}
                        </h3>
                        <p className="mt-1 text-xs text-[#6E7E79]">
                          {row.branch.city}
                          <span className="mx-1.5" aria-hidden="true">
                            ·
                          </span>
                          {row.branch.isActive ? t.common.active : t.common.inactive}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap ${
                          needsFollowUp
                            ? 'bg-[#FBEAD1] text-[#7D4B16]'
                            : 'bg-[#E5EEBE] text-[#0B3F3A]'
                        }`}
                      >
                        {badgeLabel}
                      </span>
                    </div>

                    {/* Income & Patients row */}
                    <div className="grid grid-cols-2 gap-6 border-t border-[#E2E7DC] pt-5">
                      <div>
                        <div className="text-xs font-medium text-[#6E7E79]">{t.dashboard.income}</div>
                        <div className="mt-1 text-xl font-bold text-[#0B3F3A] tabular-nums sm:text-2xl">
                          {formatCurrency(row.incomePiasters)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-medium text-[#6E7E79]">{t.dashboard.patientsCount}</div>
                        <div className="mt-1 text-xl font-bold text-[#0B3F3A] tabular-nums sm:text-2xl">
                          {row.patientsCount.toLocaleString(locale)}
                        </div>
                      </div>
                    </div>

                    {/* Attendance rate bar (#B8CD34 lime fill) */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-medium text-[#4E615C]">{t.dashboard.attendanceRate}</span>
                        <span className="font-bold text-[#0B3F3A] tabular-nums">
                          {row.attendanceRate !== null ? `${row.attendanceRate}%` : '—'}
                        </span>
                      </div>
                      <div
                        className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEFE3]"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-[#B8CD34] transition-all duration-300"
                          style={{ width: `${row.attendanceRate ?? 0}%` }}
                        />
                      </div>
                      <div className="text-[11px] text-[#6E7E79] tabular-nums">
                        {row.scheduledCount > 0
                          ? t.dashboard.appointmentsRatio(row.attendedCount, row.scheduledCount)
                          : t.dashboard.noAppointmentsPeriod}
                      </div>
                    </div>

                    {/* Service rating bar (#B8CD34 lime fill) */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-medium text-[#4E615C]">{t.dashboard.serviceRating}</span>
                        {row.ratingAvg !== null ? (
                          <span className="inline-flex items-center gap-2 font-bold text-[#0B3F3A] tabular-nums">
                            <RatingStars value={row.ratingAvg} />
                            <span>
                              {row.ratingAvg.toFixed(1)} {locale.startsWith('en') ? 'of 5' : 'من 5'}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[#6E7E79]">{t.dashboard.noRatingYet}</span>
                        )}
                      </div>
                      <div
                        className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEFE3]"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-[#B8CD34] transition-all duration-300"
                          style={{ width: `${ratingPercent}%` }}
                        />
                      </div>
                      {row.ratingAvg !== null && (
                        <div className="text-[11px] text-[#6E7E79] tabular-nums">
                          {t.dashboard.ratingsCount(row.ratingCount.toLocaleString(locale))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Primary branch CTA button */}
                  <button
                    type="button"
                    onClick={() => onOpenBranch(row.branch.id)}
                    className="rosa-leaf-btn mt-7 flex min-h-[48px] w-full items-center justify-center gap-2 bg-[#0B3F3A] px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] cursor-pointer"
                  >
                    <span>
                      {locale.startsWith('en') ? `Open ${row.branch.name}` : `ادخل ${row.branch.name}`}
                    </span>
                    <BranchArrow className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
