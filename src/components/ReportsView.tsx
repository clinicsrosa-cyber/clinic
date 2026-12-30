import { useMemo, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { addDaysYmd } from '../lib/clinical';
import { exportArabicExcel, type ExportColumn } from '../lib/exportArabic';
import { formatArabicDate, formatEgp, piastersToEgp } from '../lib/money';
import { getRoleMeta } from '../lib/rbac';
import { todayYmd } from '../lib/seedData';

type ReportTab = 'income' | 'treasury' | 'inventory' | 'attendance';

const ROSA_LOGO_SRC = '/assets/aistudio/FB_IMG_1798659625364_967558bc.jpg';

const ATT_STATUS_LABEL = {
  present: 'حاضر',
  late: 'متأخر',
  absent: 'غائب',
  leave: 'إجازة',
};

const EXPENSE_CAT_LABEL: Record<string, string> = {
  rent: 'إيجار',
  utilities: 'مرافق وكهرباء',
  supplies: 'مستلزمات',
  maintenance: 'صيانة',
  payroll: 'رواتب ومكافآت',
  marketing: 'تسويق',
  other: 'أخرى',
};

function isBetween(ymd: string | undefined, from: string, to: string): boolean {
  if (!ymd) return false;
  return ymd >= from && ymd <= to;
}

export function ReportsView() {
  const {
    session,
    branches,
    accessibleBranches,
    activeBranchId,
    payments,
    refunds,
    invoices,
    expenses,
    cashDrawers,
    cashClosings,
    stockItems,
    stockBatches,
    stockMovements,
    attendance,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const isSysAdmin = session?.role === 'system_admin';
  const canFinance = Boolean(roleMeta?.canAccessFinance);
  const canInventory = Boolean(roleMeta?.canAccessInventory || session?.role === 'doctor');

  const today = todayYmd();
  const [fromDate, setFromDate] = useState(addDaysYmd(today, -29));
  const [toDate, setToDate] = useState(today);
  const [branchScope, setBranchScope] = useState<string>(isSysAdmin ? 'all' : activeBranchId);

  const availableTabs: { key: ReportTab; label: string }[] = useMemo(() => {
    const list: { key: ReportTab; label: string }[] = [];
    if (canFinance) {
      list.push({ key: 'income', label: 'الدخل' });
      list.push({ key: 'treasury', label: 'الخزينة' });
    }
    if (canInventory) {
      list.push({ key: 'inventory', label: 'المخزون' });
    }
    list.push({ key: 'attendance', label: 'الحضور والانصراف' });
    return list;
  }, [canFinance, canInventory]);

  const [activeTab, setActiveTab] = useState<ReportTab>(availableTabs[0]?.key || 'attendance');

  const resolvedTab: ReportTab = availableTabs.some((t) => t.key === activeTab)
    ? activeTab
    : availableTabs[0]?.key || 'attendance';

  const branchName = (id: string) =>
    id === 'all' ? 'جميع الفروع' : branches.find((b) => b.id === id)?.name || id;

  const matchesBranch = (branchId: string) =>
    branchScope === 'all'
      ? accessibleBranches.some((b) => b.id === branchId)
      : branchId === branchScope;

  const dateInvalid = !fromDate || !toDate || fromDate > toDate;
  const safeFrom = dateInvalid ? today : fromDate;
  const safeTo = dateInvalid ? today : toDate;

  const periodLabel = `من ${formatArabicDate(safeFrom)} إلى ${formatArabicDate(safeTo)}`;
  const branchLabel = branchName(branchScope);

  // ---------- 1. Income Data ----------
  const incomeData = useMemo(() => {
    const payRows = payments
      .filter((p) => matchesBranch(p.branchId) && isBetween(p.paidDate, safeFrom, safeTo))
      .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
    const refRows = refunds
      .filter((r) => matchesBranch(r.branchId) && isBetween(r.refundDate, safeFrom, safeTo))
      .sort((a, b) => b.refundDate.localeCompare(a.refundDate));
    const invCount = invoices.filter(
      (i) => matchesBranch(i.branchId) && isBetween(i.issueDate, safeFrom, safeTo) && i.status !== 'cancelled'
    ).length;

    const gross = payRows.reduce((s, p) => s + p.amountPiasters, 0);
    const cashIn = payRows.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amountPiasters, 0);
    const visaIn = payRows.filter((p) => p.method === 'visa').reduce((s, p) => s + p.amountPiasters, 0);
    const totalRefunds = refRows.reduce((s, r) => s + r.amountPiasters, 0);
    const net = gross - totalRefunds;

    return { payRows, refRows, invCount, gross, cashIn, visaIn, totalRefunds, net };
  }, [payments, refunds, invoices, safeFrom, safeTo, branchScope, accessibleBranches]);

  // ---------- 2. Treasury Data ----------
  const treasuryData = useMemo(() => {
    const drawers = cashDrawers
      .filter((d) => matchesBranch(d.branchId) && isBetween(d.date, safeFrom, safeTo))
      .sort((a, b) => b.date.localeCompare(a.date));
    const closings = cashClosings
      .filter((c) => matchesBranch(c.branchId) && isBetween(c.closingDate, safeFrom, safeTo))
      .sort((a, b) => b.closingDate.localeCompare(a.closingDate));
    const expRows = expenses
      .filter((e) => matchesBranch(e.branchId) && isBetween(e.expenseDate, safeFrom, safeTo))
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));

    const opening = drawers.reduce((s, d) => s + d.openingCashPiasters, 0);
    const cashIn = drawers.reduce((s, d) => s + d.cashPaymentsPiasters, 0);
    const visaIn = drawers.reduce((s, d) => s + d.visaTotalPiasters, 0);
    const totalExpenses = expRows.reduce((s, e) => s + e.amountPiasters, 0);
    const cashExpenses = expRows
      .filter((e) => e.paymentSource === 'cash_drawer')
      .reduce((s, e) => s + e.amountPiasters, 0);
    const variance = closings.reduce((s, c) => s + c.variancePiasters, 0);

    return { drawers, closings, expRows, opening, cashIn, visaIn, totalExpenses, cashExpenses, variance };
  }, [cashDrawers, cashClosings, expenses, safeFrom, safeTo, branchScope, accessibleBranches]);

  // ---------- 3. Inventory Data ----------
  const inventoryData = useMemo(() => {
    const activeItems = stockItems.filter(
      (i) => i.isActive && (branchScope === 'all' || i.branchId === 'all' || i.branchId === branchScope)
    );
    const summary = activeItems.map((item) => {
      const relevantBatches = stockBatches.filter(
        (b) => b.itemId === item.id && matchesBranch(b.branchId)
      );
      const validQty = relevantBatches
        .filter((b) => !b.quarantined && b.expiryDate >= today && b.quantity > 0)
        .reduce((s, b) => s + b.quantity, 0);
      const quarantinedQty = relevantBatches
        .filter((b) => b.quarantined)
        .reduce((s, b) => s + b.quantity, 0);
      const isLow = validQty <= item.minStockLevel;
      return {
        id: item.id,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        minStockLevel: item.minStockLevel,
        validQty,
        quarantinedQty,
        isLow,
        valuePiasters: validQty * item.unitCostPiasters,
      };
    });

    const movements = stockMovements
      .filter((m) => matchesBranch(m.branchId) && isBetween(m.movementDate, safeFrom, safeTo))
      .sort((a, b) => b.movementDate.localeCompare(a.movementDate));

    const lowCount = summary.filter((s) => s.isLow).length;
    const totalValue = summary.reduce((s, i) => s + i.valuePiasters, 0);

    return { summary, movements, lowCount, totalValue };
  }, [stockItems, stockBatches, stockMovements, safeFrom, safeTo, branchScope, accessibleBranches, today]);

  // ---------- 4. Attendance Data ----------
  const attendanceData = useMemo(() => {
    const rows = attendance
      .filter((a) => matchesBranch(a.branchId) && isBetween(a.date, safeFrom, safeTo))
      .sort((a, b) => b.date.localeCompare(a.date));

    const presentCount = rows.filter((r) => r.status === 'present').length;
    const lateCount = rows.filter((r) => r.status === 'late').length;
    const absentCount = rows.filter((r) => r.status === 'absent').length;
    const leaveCount = rows.filter((r) => r.status === 'leave').length;

    return { rows, presentCount, lateCount, absentCount, leaveCount };
  }, [attendance, safeFrom, safeTo, branchScope, accessibleBranches]);

  // ---------- Shared Active Export Model ----------
  const exportModel = useMemo((): {
    title: string;
    sheetName: string;
    filename: string;
    summary: { label: string; value: string }[];
    columns: ExportColumn[];
    rows: Record<string, string | number>[];
  } => {
    if (resolvedTab === 'income') {
      return {
        title: 'تقرير الدخل والتحصيلات — عيادات روزا',
        sheetName: 'تقرير الدخل',
        filename: `rosa-income-${safeFrom}-to-${safeTo}.xlsx`,
        summary: [
          { label: 'إجمالي التحصيلات', value: formatEgp(incomeData.gross) },
          { label: 'تحصيل نقدي', value: formatEgp(incomeData.cashIn) },
          { label: 'تحصيل فيزا', value: formatEgp(incomeData.visaIn) },
          { label: 'المستردات', value: formatEgp(incomeData.totalRefunds) },
          { label: 'صافي الدخل', value: formatEgp(incomeData.net) },
        ],
        columns: [
          { header: 'التاريخ', key: 'date', width: 14 },
          { header: 'الفرع', key: 'branch', width: 18 },
          { header: 'رقم الفاتورة', key: 'invoiceNo', width: 16 },
          { header: 'المريض', key: 'patient', width: 24 },
          { header: 'طريقة الدفع', key: 'method', width: 14 },
          { header: 'المبلغ (ج.م)', key: 'amount', width: 14 },
        ],
        rows: incomeData.payRows.map((p) => ({
          date: p.paidDate,
          branch: branchName(p.branchId),
          invoiceNo: p.invoiceNo,
          patient: p.patientName,
          method: p.method === 'cash' ? 'نقدي' : 'فيزا',
          amount: piastersToEgp(p.amountPiasters),
        })),
      };
    }

    if (resolvedTab === 'treasury') {
      return {
        title: 'تقرير الخزينة والمصروفات — عيادات روزا',
        sheetName: 'تقرير الخزينة',
        filename: `rosa-treasury-${safeFrom}-to-${safeTo}.xlsx`,
        summary: [
          { label: 'رصيد الافتتاح', value: formatEgp(treasuryData.opening) },
          { label: 'إجمالي الداخل النقدي', value: formatEgp(treasuryData.cashIn) },
          { label: 'إجمالي المصروفات', value: formatEgp(treasuryData.totalExpenses) },
          { label: 'فرق الجرد', value: formatEgp(treasuryData.variance) },
        ],
        columns: [
          { header: 'التاريخ', key: 'date', width: 14 },
          { header: 'الفرع', key: 'branch', width: 18 },
          { header: 'التصنيف', key: 'category', width: 16 },
          { header: 'البيان', key: 'title', width: 28 },
          { header: 'مصدر الصرف', key: 'source', width: 14 },
          { header: 'المبلغ (ج.م)', key: 'amount', width: 14 },
        ],
        rows: treasuryData.expRows.map((e) => ({
          date: e.expenseDate,
          branch: branchName(e.branchId),
          category: EXPENSE_CAT_LABEL[e.category] || e.category,
          title: e.title,
          source: e.paymentSource === 'cash_drawer' ? 'الخزنة' : e.paymentSource === 'bank' ? 'البنك' : 'أخرى',
          amount: piastersToEgp(e.amountPiasters),
        })),
      };
    }

    if (resolvedTab === 'inventory') {
      return {
        title: 'تقرير المخزون والنواقص — عيادات روزا',
        sheetName: 'تقرير المخزون',
        filename: `rosa-inventory-${safeFrom}-to-${safeTo}.xlsx`,
        summary: [
          { label: 'عدد الأصناف', value: String(inventoryData.summary.length) },
          { label: 'أصناف بها نقص', value: String(inventoryData.lowCount) },
          { label: 'القيمة التقديرية', value: formatEgp(inventoryData.totalValue) },
          { label: 'حركات بالفترة', value: String(inventoryData.movements.length) },
        ],
        columns: [
          { header: 'الكود', key: 'sku', width: 14 },
          { header: 'الصنف', key: 'name', width: 26 },
          { header: 'الوحدة', key: 'unit', width: 12 },
          { header: 'المتاح السليم', key: 'validQty', width: 14 },
          { header: 'المحجور', key: 'quarantinedQty', width: 12 },
          { header: 'الحد الأدنى', key: 'min', width: 14 },
          { header: 'الحالة', key: 'status', width: 14 },
        ],
        rows: inventoryData.summary.map((s) => ({
          sku: s.sku,
          name: s.name,
          unit: s.unit,
          validQty: s.validQty,
          quarantinedQty: s.quarantinedQty,
          min: s.minStockLevel,
          status: s.isLow ? 'نقص' : 'كافٍ',
        })),
      };
    }

    return {
      title: 'تقرير الحضور والانصراف — عيادات روزا',
      sheetName: 'الحضور والانصراف',
      filename: `rosa-attendance-${safeFrom}-to-${safeTo}.xlsx`,
      summary: [
        { label: 'حاضر', value: String(attendanceData.presentCount) },
        { label: 'متأخر', value: String(attendanceData.lateCount) },
        { label: 'غائب', value: String(attendanceData.absentCount) },
        { label: 'إجازة', value: String(attendanceData.leaveCount) },
      ],
      columns: [
        { header: 'التاريخ', key: 'date', width: 14 },
        { header: 'الفرع', key: 'branch', width: 18 },
        { header: 'الموظف', key: 'staff', width: 24 },
        { header: 'الحضور', key: 'checkIn', width: 12 },
        { header: 'الانصراف', key: 'checkOut', width: 12 },
        { header: 'الحالة', key: 'status', width: 12 },
        { header: 'ملاحظات', key: 'notes', width: 26 },
      ],
      rows: attendanceData.rows.map((r) => ({
        date: r.date,
        branch: branchName(r.branchId),
        staff: r.staffName,
        checkIn: r.checkInTime || '—',
        checkOut: r.checkOutTime || '—',
        status: ATT_STATUS_LABEL[r.status],
        notes: r.notes || '',
      })),
    };
  }, [resolvedTab, safeFrom, safeTo, incomeData, treasuryData, inventoryData, attendanceData, branches]);

  const handleExportExcel = () => {
    exportArabicExcel({
      filename: exportModel.filename,
      sheetName: exportModel.sheetName,
      title: exportModel.title,
      periodLabel,
      branchLabel,
      summaryRows: exportModel.summary,
      columns: exportModel.columns,
      rows: exportModel.rows,
    });
  };

  const handleExportPdf = () => {
    window.print();
  };

  const applyPreset = (preset: 'today' | 'week' | 'month' | 'prev_month') => {
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
      return;
    }
    if (preset === 'week') {
      setFromDate(addDaysYmd(today, -6));
      setToDate(today);
      return;
    }
    if (preset === 'month') {
      const monthStart = `${today.slice(0, 7)}-01`;
      setFromDate(monthStart);
      setToDate(today);
      return;
    }
    const d = new Date(`${today}T12:00:00`);
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(y, d.getMonth() + 1, 0).getDate();
    setFromDate(`${y}-${m}-01`);
    setToDate(`${y}-${m}-${String(lastDay).padStart(2, '0')}`);
  };

  return (
    <div className="space-y-7">
      {/* Screen UI */}
      <div className="rosa-no-print space-y-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0B3F3A] sm:text-3xl [text-wrap:balance]">
              التقارير والتصدير
            </h1>
            <p className="mt-2 text-sm text-[#4E615C]">
              تقارير الدخل والخزينة والمخزون والحضور والانصراف لأي فترة مع تصدير Excel وPDF عربي.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={dateInvalid}
              onClick={handleExportExcel}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#DCE2D8] bg-white px-4 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>تصدير Excel</span>
            </button>
            <button
              type="button"
              disabled={dateInvalid}
              onClick={handleExportPdf}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B3F3A] px-5 text-xs font-bold text-white hover:bg-[#082F2B] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>تصدير PDF / طباعة</span>
            </button>
          </div>
        </div>

        {/* Date Range & Branch Filter */}
        <section className="rounded-xl border border-[#DCE2D8] bg-white p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">من تاريخ</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#C3CCC0] bg-white px-3 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0B3F3A]">إلى تاريخ</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#C3CCC0] bg-white px-3 text-sm tabular-nums focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>
            {isSysAdmin && (
              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">الفرع</label>
                <select
                  value={branchScope}
                  onChange={(e) => setBranchScope(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                >
                  <option value="all">جميع الفروع</option>
                  {accessibleBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-1.5">
              {(
                [
                  { k: 'today', l: 'اليوم' },
                  { k: 'week', l: '7 أيام' },
                  { k: 'month', l: 'هذا الشهر' },
                  { k: 'prev_month', l: 'السابق' },
                ] as const
              ).map((p) => (
                <button
                  key={p.k}
                  type="button"
                  onClick={() => applyPreset(p.k)}
                  className="min-h-[44px] rounded-lg border border-[#DCE2D8] bg-[#FAFBF5] px-3 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] whitespace-nowrap cursor-pointer"
                >
                  {p.l}
                </button>
              ))}
            </div>
          </div>

          {dateInvalid && (
            <p className="text-xs font-bold text-[#7D221A]">
              يرجى اختيار فترة صحيحة بحيث يكون تاريخ البداية قبل أو مساوياً لتاريخ النهاية.
            </p>
          )}
        </section>

        {/* Tabs */}
        <div className="flex border-b border-[#DCE2D8] overflow-x-auto" role="tablist" aria-label="أنواع التقارير">
          {availableTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={resolvedTab === t.key}
              onClick={() => setActiveTab(t.key)}
              className={`min-h-[48px] whitespace-nowrap border-b-2 px-5 text-sm font-bold transition-colors cursor-pointer ${
                resolvedTab === t.key
                  ? 'border-[#B8CD34] text-[#0B3F3A]'
                  : 'border-transparent text-[#4E615C] hover:text-[#0B3F3A]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Summary Strip */}
        <section className="overflow-hidden rounded-xl border border-[#DCE2D8] bg-white">
          <div className="grid grid-cols-2 divide-y divide-[#DCE2D8] lg:grid-cols-4 lg:divide-y-0 lg:divide-x lg:divide-x-reverse">
            {exportModel.summary.slice(0, 4).map((s) => (
              <div key={s.label} className="p-5">
                <div className="text-xs font-bold text-[#6E7E79]">{s.label}</div>
                <div className="mt-2 text-xl font-extrabold text-[#0B3F3A] tabular-nums">{s.value}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Report Table */}
        <section className="overflow-hidden rounded-xl border border-[#DCE2D8] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-start text-sm">
              <thead className="border-b border-[#DCE2D8] bg-[#FAFBF5] text-xs font-extrabold text-[#0B3F3A]">
                <tr>
                  {exportModel.columns.map((col) => (
                    <th key={col.key} className="px-4 py-3.5 text-start whitespace-nowrap">
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2D8] text-xs text-[#0B3F3A] tabular-nums">
                {exportModel.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={exportModel.columns.length}
                      className="px-6 py-12 text-center text-sm text-[#6E7E79]"
                    >
                      لا توجد سجلات مطابقة للفترة والفرع المحددين.
                    </td>
                  </tr>
                ) : (
                  exportModel.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#FAFBF5]">
                      {exportModel.columns.map((col) => (
                        <td
                          key={col.key}
                          className={`px-4 py-3 ${
                            row[col.key] === 'نقص' || row[col.key] === 'غائب'
                              ? 'font-bold text-[#7D221A]'
                              : ''
                          }`}
                        >
                          {row[col.key]}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Print-Only Arabic RTL A4 PDF Layout */}
      <div className="rosa-print-only rosa-print-report" dir="rtl">
        <div className="flex items-center justify-between border-b-2 border-[#0B3F3A] pb-4">
          <div className="flex items-center gap-3">
            <div className="h-14 w-14 overflow-hidden rounded-full bg-white">
              <img src={ROSA_LOGO_SRC} alt="عيادات روزا" className="h-full w-full scale-[1.09] object-cover" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B3F3A]">{exportModel.title}</h1>
              <p className="mt-0.5 text-xs text-[#4E615C]">
                {periodLabel} · {branchLabel}
              </p>
            </div>
          </div>
          <div className="text-left text-xs text-[#4E615C] tabular-nums">
            <div>عيادات روزا</div>
            <div>تاريخ الإصدار: {formatArabicDate(today)}</div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-3">
          {exportModel.summary.map((s) => (
            <div key={s.label} className="rounded-lg border border-[#DCE2D8] p-3">
              <div className="text-[11px] font-bold text-[#4E615C]">{s.label}</div>
              <div className="mt-1 text-sm font-extrabold text-[#0B3F3A] tabular-nums">{s.value}</div>
            </div>
          ))}
        </div>

        <table className="mt-5 w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[#FAFBF5]">
              {exportModel.columns.map((col) => (
                <th
                  key={col.key}
                  className="border border-[#DCE2D8] px-2.5 py-2 text-start font-extrabold text-[#0B3F3A]"
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {exportModel.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={exportModel.columns.length}
                  className="border border-[#DCE2D8] px-4 py-6 text-center text-[#4E615C]"
                >
                  لا توجد بيانات في هذه الفترة.
                </td>
              </tr>
            ) : (
              exportModel.rows.map((row, idx) => (
                <tr key={idx}>
                  {exportModel.columns.map((col) => (
                    <td key={col.key} className="border border-[#DCE2D8] px-2.5 py-1.5 text-[#0B3F3A]">
                      {row[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
