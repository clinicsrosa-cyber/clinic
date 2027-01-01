import { useMemo, useState } from 'react';
import {
  Banknote,
  CreditCard,
  FileSpreadsheet,
  Plus,
  Printer,
  RotateCcw,
  Wallet,
  X,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { formatArabicDateTime, formatEgp } from '../lib/money';
import { getRoleMeta } from '../lib/rbac';
import { todayYmd } from '../lib/seedData';
import { exportArabicExcel } from '../lib/exportArabic';
import type { Patient, PatientLedgerEntry } from '../types/domain';

interface Props {
  patient: Patient;
}

const ENTRY_TYPE_LABEL: Record<PatientLedgerEntry['type'], string> = {
  deposit: 'إيداع دفعة',
  invoice_deduction: 'خصم فاتورة',
  refund: 'استرداد رصيد',
};

const METHOD_LABEL: Record<PatientLedgerEntry['method'], string> = {
  cash: 'كاش',
  visa: 'فيزا',
  wallet: 'رصيد المريض',
};

export function PatientWalletTab({ patient }: Props) {
  const {
    session,
    branches,
    cashDrawers,
    getPatientLedger,
    depositPatientWallet,
    refundPatientWallet,
    showToast,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canDeposit = Boolean(roleMeta?.canAccessFinance);
  const canRefund = Boolean(roleMeta?.canApproveFinance);

  const ledger = getPatientLedger(patient.id);
  const balancePiasters = Math.max(0, Math.round(patient.walletBalancePiasters ?? 0));
  const branchName = branches.find((b) => b.id === patient.branchId)?.name || patient.branchId;

  const openDrawers = useMemo(
    () => cashDrawers.filter((d) => d.branchId === patient.branchId && d.status === 'open'),
    [cashDrawers, patient.branchId]
  );

  // Totals summary
  const summary = useMemo(() => {
    let totalDeposited = 0;
    let totalDeducted = 0;
    let totalRefunded = 0;
    for (const row of ledger) {
      if (row.type === 'deposit') totalDeposited += row.amountPiasters;
      else if (row.type === 'invoice_deduction') totalDeducted += row.amountPiasters;
      else if (row.type === 'refund') totalRefunded += row.amountPiasters;
    }
    return { totalDeposited, totalDeducted, totalRefunded };
  }, [ledger]);

  // Deposit modal state
  const [depositOpen, setDepositOpen] = useState(false);
  const [depMethod, setDepMethod] = useState<'cash' | 'visa'>('cash');
  const [depAmountEgp, setDepAmountEgp] = useState('');
  const [depCardRef, setDepCardRef] = useState('');
  const [depDrawerId, setDepDrawerId] = useState('');
  const [depNotes, setDepNotes] = useState('');
  const [depError, setDepError] = useState('');
  const [depBusy, setDepBusy] = useState(false);

  // Refund modal state (management only)
  const [refundOpen, setRefundOpen] = useState(false);
  const [refMethod, setRefMethod] = useState<'cash' | 'visa'>('cash');
  const [refAmountEgp, setRefAmountEgp] = useState('');
  const [refCardRef, setRefCardRef] = useState('');
  const [refDrawerId, setRefDrawerId] = useState('');
  const [refNotes, setRefNotes] = useState('');
  const [refError, setRefError] = useState('');
  const [refBusy, setRefBusy] = useState(false);

  // Receipt modal
  const [receiptEntry, setReceiptEntry] = useState<PatientLedgerEntry | null>(null);

  const openDepositModal = () => {
    setDepMethod('cash');
    setDepAmountEgp('');
    setDepCardRef('');
    setDepDrawerId(openDrawers[0]?.id || '');
    setDepNotes('');
    setDepError('');
    setDepositOpen(true);
  };

  const openRefundModal = () => {
    setRefMethod('cash');
    setRefAmountEgp('');
    setRefCardRef('');
    setRefDrawerId(openDrawers[0]?.id || '');
    setRefNotes('');
    setRefError('');
    setRefundOpen(true);
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepError('');
    const amountPiasters = Math.round(Number(depAmountEgp) * 100);
    if (!Number.isFinite(amountPiasters) || amountPiasters <= 0) {
      setDepError('أدخل مبلغاً صحيحاً أكبر من صفر.');
      return;
    }
    if (depMethod === 'cash' && !depDrawerId && openDrawers.length === 0) {
      setDepError('يرجى فتح خزنة للوردية أولاً من شاشة الخزنة والمصروفات قبل إيداع الكاش.');
      return;
    }
    setDepBusy(true);
    try {
      const created = await depositPatientWallet({
        patientId: patient.id,
        method: depMethod,
        cardRef: depMethod === 'visa' ? depCardRef.trim() : '',
        amountPiasters,
        entryDate: todayYmd(),
        cashDrawerId: depDrawerId || undefined,
        notes: depNotes.trim(),
      });
      setDepositOpen(false);
      setReceiptEntry(created);
    } catch (err) {
      setDepError(err instanceof Error ? err.message : 'تعذر تسجيل الإيداع.');
    } finally {
      setDepBusy(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    setRefError('');
    const amountPiasters = Math.round(Number(refAmountEgp) * 100);
    if (!Number.isFinite(amountPiasters) || amountPiasters <= 0) {
      setRefError('أدخل مبلغاً صحيحاً أكبر من صفر.');
      return;
    }
    if (amountPiasters > balancePiasters) {
      setRefError(`المبلغ يتجاوز الرصيد المتاح (${formatEgp(balancePiasters)}).`);
      return;
    }
    if (refMethod === 'cash' && !refDrawerId && openDrawers.length === 0) {
      setRefError('يرجى فتح خزنة للوردية أولاً قبل الاسترداد النقدي.');
      return;
    }
    setRefBusy(true);
    try {
      const created = await refundPatientWallet({
        patientId: patient.id,
        method: refMethod,
        cardRef: refMethod === 'visa' ? refCardRef.trim() : '',
        amountPiasters,
        entryDate: todayYmd(),
        cashDrawerId: refDrawerId || undefined,
        notes: refNotes.trim(),
      });
      setRefundOpen(false);
      setReceiptEntry(created);
    } catch (err) {
      setRefError(err instanceof Error ? err.message : 'تعذر تسجيل الاسترداد.');
    } finally {
      setRefBusy(false);
    }
  };

  const handleExportExcel = () => {
    exportArabicExcel({
      title: `كشف حساب المريض — ${patient.fullName} (${patient.fileNo})`,
      sheetName: 'كشف الحساب',
      filename: `rosa-statement-${patient.fileNo}-${todayYmd()}.xlsx`,
      periodLabel: ledger.length > 0 ? `${ledger[ledger.length - 1].entryDate} إلى ${ledger[0].entryDate}` : todayYmd(),
      branchLabel: branches.find((b) => b.id === patient.branchId)?.name || patient.branchId,
      columns: [
        { header: 'رقم الإيصال', key: 'receiptNo', width: 18 },
        { header: 'التاريخ', key: 'entryDate', width: 14 },
        { header: 'نوع الحركة', key: 'type', width: 16 },
        { header: 'الوسيلة', key: 'method', width: 14 },
        { header: 'القيمة (ج.م)', key: 'amount', width: 14 },
        { header: 'الرصيد قبل (ج.م)', key: 'before', width: 16 },
        { header: 'الرصيد بعد (ج.م)', key: 'after', width: 16 },
        { header: 'الفاتورة المرتبطة', key: 'invoiceNo', width: 18 },
        { header: 'الموظف', key: 'recordedBy', width: 20 },
        { header: 'ملاحظات', key: 'notes', width: 28 },
      ],
      rows: ledger.map((r) => ({
        receiptNo: r.receiptNo,
        entryDate: r.entryDate,
        type: ENTRY_TYPE_LABEL[r.type],
        method: METHOD_LABEL[r.method],
        amount: (r.signedDeltaPiasters / 100).toFixed(2),
        before: (r.balanceBeforePiasters / 100).toFixed(2),
        after: (r.balanceAfterPiasters / 100).toFixed(2),
        invoiceNo: r.invoiceNo || '—',
        recordedBy: r.recordedByName,
        notes: r.notes || '—',
      })),
    });
    showToast('تم تصدير كشف الحساب بصيغة Excel.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Balance Summary */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#0B3F3A]">الرصيد وكشف الحساب</h2>
          <p className="mt-0.5 text-xs text-[#4E615C]">
            لا يتغير الرصيد يدوياً أبداً؛ كل حركة (إيداع، خصم من فاتورة، استرداد) تُسجَّل بإيصال وقيد غير قابل للتعديل.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {canDeposit && (
            <button
              type="button"
              onClick={openDepositModal}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white hover:bg-[#082F2B] cursor-pointer"
            >
              <Plus className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
              <span>إيداع دفعة</span>
            </button>
          )}
          {canRefund && balancePiasters > 0 && (
            <button
              type="button"
              onClick={openRefundModal}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] px-4 text-xs font-bold text-[#7D221A] hover:bg-[#f7e7e5] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>استرداد من الرصيد</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3.5 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3.5 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>طباعة</span>
          </button>
        </div>
      </div>

      {/* Balance KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#B8CD34] bg-[#F5F8E2] p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B3F3A]">
            <Wallet className="h-4 w-4" aria-hidden="true" />
            <span>الرصيد المتاح حالياً</span>
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#0B3F3A] tabular-nums">
            {formatEgp(balancePiasters)}
          </div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs font-bold text-[#6E7E79]">إجمالي الإيداعات</div>
          <div className="mt-1.5 text-xl font-bold text-[#0B3F3A] tabular-nums">
            {formatEgp(summary.totalDeposited)}
          </div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs font-bold text-[#6E7E79]">المخصوم للفواتير</div>
          <div className="mt-1.5 text-xl font-bold text-[#4E615C] tabular-nums">
            {formatEgp(summary.totalDeducted)}
          </div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs font-bold text-[#6E7E79]">المسترد للمريض</div>
          <div className="mt-1.5 text-xl font-bold text-[#7D221A] tabular-nums">
            {formatEgp(summary.totalRefunded)}
          </div>
        </div>
      </div>

      {/* Statement Table */}
      <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
        <div className="border-b border-[#E2E7DC] bg-[#F8F9F4] px-5 py-3.5 text-xs font-bold text-[#0B3F3A]">
          كشف حساب المريض ({ledger.length} حركة)
        </div>
        {ledger.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#6E7E79]">
            لا توجد حركات مالية على رصيد هذا المريض بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead>
                <tr className="border-b border-[#E2E7DC] text-[#6E7E79] font-bold">
                  <th className="px-4 py-3 text-start">رقم الإيصال</th>
                  <th className="px-4 py-3 text-start">التاريخ</th>
                  <th className="px-4 py-3 text-start">الحركة</th>
                  <th className="px-4 py-3 text-start">الوسيلة</th>
                  <th className="px-4 py-3 text-start">القيمة</th>
                  <th className="px-4 py-3 text-start">الرصيد بعد</th>
                  <th className="px-4 py-3 text-start">البيان</th>
                  <th className="px-4 py-3 text-end print:hidden">إيصال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E7DC]">
                {ledger.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-bold text-[#0B3F3A] tabular-nums" dir="ltr">
                      {row.receiptNo}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#4E615C]">{row.entryDate}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 font-bold ${
                          row.type === 'deposit'
                            ? 'bg-[#F5F8E2] text-[#0B3F3A]'
                            : row.type === 'invoice_deduction'
                              ? 'bg-[#F8F9F4] text-[#4E615C] border border-[#E2E7DC]'
                              : 'bg-[#FCF4F3] text-[#7D221A]'
                        }`}
                      >
                        {ENTRY_TYPE_LABEL[row.type]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#4E615C]">
                      {METHOD_LABEL[row.method]}
                      {row.cardRef ? ` (${row.cardRef})` : ''}
                    </td>
                    <td
                      className={`px-4 py-3 font-bold tabular-nums ${
                        row.signedDeltaPiasters >= 0 ? 'text-[#0B3F3A]' : 'text-[#7D221A]'
                      }`}
                      dir="ltr"
                    >
                      {row.signedDeltaPiasters >= 0 ? '+' : ''}
                      {formatEgp(row.signedDeltaPiasters)}
                    </td>
                    <td className="px-4 py-3 font-bold text-[#0B3F3A] tabular-nums">
                      {formatEgp(row.balanceAfterPiasters)}
                    </td>
                    <td className="px-4 py-3 text-[#4E615C]">
                      {row.invoiceNo ? `فاتورة ${row.invoiceNo}` : row.notes || '—'}
                    </td>
                    <td className="px-4 py-3 text-end print:hidden">
                      <button
                        type="button"
                        onClick={() => setReceiptEntry(row)}
                        className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] bg-white px-2.5 text-[11px] font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
                      >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>عرض</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Deposit Modal */}
      {depositOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 print:hidden"
          onClick={() => setDepositOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-base font-bold text-[#0B3F3A]">إيداع دفعة في رصيد المريض</h3>
              <button
                type="button"
                onClick={() => setDepositOpen(false)}
                className="flex h-10 w-10 items-center justify-center rosa-leaf-sm cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4 text-[#4E615C]" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleDeposit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDepMethod('cash')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rosa-leaf-sm border text-xs font-bold cursor-pointer ${
                    depMethod === 'cash'
                      ? 'border-[#0B3F3A] bg-[#B8CD34] text-[#0B3F3A]'
                      : 'border-[#E2E7DC] bg-white text-[#4E615C]'
                  }`}
                >
                  <Banknote className="h-4 w-4" aria-hidden="true" />
                  <span>كاش</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDepMethod('visa')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rosa-leaf-sm border text-xs font-bold cursor-pointer ${
                    depMethod === 'visa'
                      ? 'border-[#0B3F3A] bg-[#B8CD34] text-[#0B3F3A]'
                      : 'border-[#E2E7DC] bg-white text-[#4E615C]'
                  }`}
                >
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>فيزا (تسجيل)</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">مبلغ الإيداع (ج.م)</label>
                <input
                  required
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={depAmountEgp}
                  onChange={(e) => setDepAmountEgp(e.target.value)}
                  placeholder="مثال: 500"
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm font-bold text-[#0B3F3A] tabular-nums focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>

              {depMethod === 'visa' && (
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">رقم إيصال الماكينة (POS)</label>
                  <input
                    value={depCardRef}
                    onChange={(e) => setDepCardRef(e.target.value)}
                    placeholder="آخر 4 أرقام أو مرجع الإيصال"
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs text-[#0B3F3A]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">الخزنة المفتوحة</label>
                <select
                  value={depDrawerId}
                  onChange={(e) => setDepDrawerId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs font-bold text-[#0B3F3A]"
                >
                  {openDrawers.length === 0 && (
                    <option value="">لا توجد خزنة مفتوحة لهذا الفرع</option>
                  )}
                  {openDrawers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.shiftLabel} — {d.staffName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">ملاحظات (اختياري)</label>
                <input
                  value={depNotes}
                  onChange={(e) => setDepNotes(e.target.value)}
                  placeholder="دفعة مقدمة على جلسات قادمة"
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs text-[#0B3F3A]"
                />
              </div>

              {depError && <p className="text-xs font-bold text-[#7D221A]">{depError}</p>}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDepositOpen(false)}
                  className="min-h-[44px] flex-1 rosa-leaf-sm border border-[#E2E7DC] bg-white text-xs font-bold text-[#4E615C] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={depBusy}
                  className="min-h-[44px] flex-1 rosa-leaf-btn bg-[#0B3F3A] text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {depBusy ? 'جاري التسجيل...' : 'تأكيد وإصدار إيصال'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Refund Modal (Management Only) */}
      {refundOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 print:hidden"
          onClick={() => setRefundOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-base font-bold text-[#0B3F3A]">استرداد من رصيد المريض</h3>
              <button
                type="button"
                onClick={() => setRefundOpen(false)}
                className="flex h-10 w-10 items-center justify-center rosa-leaf-sm cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4 text-[#4E615C]" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleRefund} className="mt-4 space-y-3.5">
              <p className="text-xs text-[#4E615C]">
                الحد الأقصى للاسترداد: <strong className="text-[#0B3F3A]">{formatEgp(balancePiasters)}</strong>
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRefMethod('cash')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rosa-leaf-sm border text-xs font-bold cursor-pointer ${
                    refMethod === 'cash'
                      ? 'border-[#0B3F3A] bg-[#B8CD34] text-[#0B3F3A]'
                      : 'border-[#E2E7DC] bg-white text-[#4E615C]'
                  }`}
                >
                  <Banknote className="h-4 w-4" aria-hidden="true" />
                  <span>كاش من الخزنة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRefMethod('visa')}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rosa-leaf-sm border text-xs font-bold cursor-pointer ${
                    refMethod === 'visa'
                      ? 'border-[#0B3F3A] bg-[#B8CD34] text-[#0B3F3A]'
                      : 'border-[#E2E7DC] bg-white text-[#4E615C]'
                  }`}
                >
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>فيزا (تسجيل)</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">مبلغ الاسترداد (ج.م)</label>
                <input
                  required
                  type="number"
                  min={0.01}
                  max={balancePiasters / 100}
                  step="0.01"
                  value={refAmountEgp}
                  onChange={(e) => setRefAmountEgp(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm font-bold text-[#0B3F3A] tabular-nums"
                />
              </div>

              {refMethod === 'cash' && (
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">الخزنة المفتوحة</label>
                  <select
                    value={refDrawerId}
                    onChange={(e) => setRefDrawerId(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs font-bold text-[#0B3F3A]"
                  >
                    {openDrawers.length === 0 && (
                      <option value="">لا توجد خزنة مفتوحة لهذا الفرع</option>
                    )}
                    {openDrawers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.shiftLabel} — {d.staffName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">سبب الاسترداد</label>
                <input
                  required
                  value={refNotes}
                  onChange={(e) => setRefNotes(e.target.value)}
                  placeholder="سبب استرداد المبلغ للمريض"
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs text-[#0B3F3A]"
                />
              </div>

              {refError && <p className="text-xs font-bold text-[#7D221A]">{refError}</p>}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundOpen(false)}
                  className="min-h-[44px] flex-1 rosa-leaf-sm border border-[#E2E7DC] bg-white text-xs font-bold text-[#4E615C] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={refBusy}
                  className="min-h-[44px] flex-1 rosa-leaf-btn bg-[#7D221A] text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {refBusy ? 'جاري التنفيذ...' : 'تأكيد الاسترداد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/45 p-4"
          onClick={() => setReceiptEntry(null)}
        >
          <div
            className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between print:hidden">
              <span className="text-xs font-bold text-[#0B3F3A]">إيصال حركة رصيد</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 text-xs font-bold text-white cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>طباعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptEntry(null)}
                  className="flex h-11 w-11 items-center justify-center rosa-leaf-sm cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="h-4 w-4 text-[#4E615C]" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-3 rosa-leaf-sm border border-dashed border-[#C3CCC0] bg-[#F8F9F4] p-4 text-xs text-[#0B3F3A]">
              <div className="flex flex-col items-center border-b border-[#E2E7DC] pb-3 text-center">
                <img
                  src="/rosa-logo.jpg"
                  alt="عيادات روزا"
                  className="h-12 w-12 rounded-full object-cover border border-[#0B3F3A]"
                />
                <div className="mt-2 text-base font-bold">عيادات روزا</div>
                <div className="text-[11px] text-[#4E615C]">{branchName}</div>
                <div className="mt-1 font-bold tabular-nums" dir="ltr">
                  {receiptEntry.receiptNo}
                </div>
              </div>

              <div className="space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#4E615C]">نوع العملية</span>
                  <span className="font-bold">{ENTRY_TYPE_LABEL[receiptEntry.type]}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4E615C]">المريض</span>
                  <span className="font-bold">{receiptEntry.patientName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4E615C]">رقم الملف</span>
                  <span>{receiptEntry.patientFileNo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4E615C]">الوسيلة</span>
                  <span>
                    {METHOD_LABEL[receiptEntry.method]}
                    {receiptEntry.cardRef ? ` (${receiptEntry.cardRef})` : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#4E615C]">التاريخ</span>
                  <span>{formatArabicDateTime(receiptEntry.createdAt)}</span>
                </div>
                <div className="flex justify-between border-t border-[#E2E7DC] pt-2 text-sm font-bold">
                  <span>المبلغ</span>
                  <span>{formatEgp(receiptEntry.amountPiasters)}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#4E615C]">الرصيد السابق</span>
                  <span>{formatEgp(receiptEntry.balanceBeforePiasters)}</span>
                </div>
                <div className="flex justify-between text-xs font-bold">
                  <span>الرصيد الحالي</span>
                  <span>{formatEgp(receiptEntry.balanceAfterPiasters)}</span>
                </div>
              </div>

              {receiptEntry.notes && (
                <div className="border-t border-[#E2E7DC] pt-2 text-[11px] text-[#4E615C]">
                  {receiptEntry.notes}
                </div>
              )}

              <div className="border-t border-[#E2E7DC] pt-2 text-center text-[10px] text-[#6E7E79]">
                الموظف المسؤول: {receiptEntry.recordedByName}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
