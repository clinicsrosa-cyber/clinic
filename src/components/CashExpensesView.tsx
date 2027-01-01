import { useMemo, useState } from 'react';
import { Wallet, ArrowLeftRight, Lock, Plus, X, FileCheck2, Receipt } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { egpToPiasters, formatArabicDate, formatEgp, piastersToEgp } from '../lib/money';
import { cashDrawerOpenSchema, expenseSchema } from '../lib/validation';
import { todayYmd } from '../lib/seedData';
import type { CashDrawer, ExpenseCategory } from '../types/domain';

const EXP_CAT_LABEL: Record<ExpenseCategory, string> = {
  rent: 'إيجار',
  utilities: 'كهرباء ومياه وإنترنت',
  supplies: 'مستلزمات عيادة',
  maintenance: 'صيانة',
  payroll: 'رواتب ومكافآت',
  marketing: 'تسويق وإعلانات',
  other: 'أخرى',
};

const DRAWER_STATUS: Record<CashDrawer['status'], { label: string; className: string }> = {
  open: { label: 'مفتوحة', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  handed_over: { label: 'تم تسليم العهدة', className: 'bg-[#FDF6EE] text-[#8F492C]' },
  closed: { label: 'مغلقة', className: 'bg-[#F1F4F8] text-[#4E615C]' },
};

export function CashExpensesView() {
  const {
    session,
    activeBranchId,
    cashDrawers,
    cashClosings,
    expenses,
    payments,
    refunds,
    openCashDrawer,
    handoverCashDrawer,
    closeCashDrawer,
    createDailyClosing,
    recordExpense,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canAccessFinance = Boolean(roleMeta?.canAccessFinance);
  const canApprove = Boolean(roleMeta?.canApproveFinance);
  const today = todayYmd();

  const [tab, setTab] = useState<'drawers' | 'closing' | 'expenses'>('drawers');

  // Open drawer modal
  const [openModal, setOpenModal] = useState(false);
  const [shiftLabel, setShiftLabel] = useState('الوردية المسائية');
  const [openingEgp, setOpeningEgp] = useState('500');
  const [openNotes, setOpenNotes] = useState('');
  const [openErr, setOpenErr] = useState('');

  // Handover modal
  const [handoverDrawer, setHandoverDrawer] = useState<CashDrawer | null>(null);
  const [handoverTo, setHandoverTo] = useState('');
  const [handoverAmtEgp, setHandoverAmtEgp] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');

  // Close drawer modal
  const [closeTarget, setCloseTarget] = useState<CashDrawer | null>(null);
  const [countedEgp, setCountedEgp] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  // Daily closing modal
  const [clsOpen, setClsOpen] = useState(false);
  const [clsDate, setClsDate] = useState(today);
  const [clsCountedEgp, setClsCountedEgp] = useState('');
  const [clsNotes, setClsNotes] = useState('');
  const [clsErr, setClsErr] = useState('');

  // Expense modal
  const [expOpen, setExpOpen] = useState(false);
  const [expForm, setExpForm] = useState({
    category: 'supplies' as ExpenseCategory,
    title: '',
    amountEgp: '',
    paymentSource: 'cash_drawer' as 'cash_drawer' | 'bank' | 'other',
    cashDrawerId: '',
    expenseDate: today,
    notes: '',
  });
  const [expErr, setExpErr] = useState('');

  const branchDrawers = useMemo(
    () =>
      cashDrawers
        .filter((d) => !activeBranchId || d.branchId === activeBranchId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [cashDrawers, activeBranchId]
  );

  const openDrawers = branchDrawers.filter((d) => d.status === 'open');

  const branchClosings = useMemo(
    () =>
      cashClosings
        .filter((c) => !activeBranchId || c.branchId === activeBranchId)
        .sort((a, b) => b.closingDate.localeCompare(a.closingDate)),
    [cashClosings, activeBranchId]
  );

  const branchExpenses = useMemo(
    () =>
      expenses
        .filter((e) => !activeBranchId || e.branchId === activeBranchId)
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)),
    [expenses, activeBranchId]
  );

  const todayPreview = useMemo(() => {
    const dDraw = branchDrawers.filter((d) => d.date === clsDate);
    const dPay = payments.filter((p) => (!activeBranchId || p.branchId === activeBranchId) && p.paidDate === clsDate);
    const dRef = refunds.filter((r) => (!activeBranchId || r.branchId === activeBranchId) && r.refundDate === clsDate);
    const dExp = branchExpenses.filter((e) => e.expenseDate === clsDate && e.paymentSource === 'cash_drawer');
    const opening = dDraw.reduce((s, d) => s + d.openingCashPiasters, 0);
    const cashIn = dPay.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amountPiasters, 0);
    const visaIn = dPay.filter((p) => p.method === 'visa').reduce((s, p) => s + p.amountPiasters, 0);
    const cashRef = dRef.filter((r) => r.method === 'cash').reduce((s, r) => s + r.amountPiasters, 0);
    const cashExp = dExp.reduce((s, e) => s + e.amountPiasters, 0);
    return { opening, cashIn, visaIn, cashRef, cashExp, expected: opening + cashIn - cashRef - cashExp };
  }, [branchDrawers, payments, refunds, branchExpenses, activeBranchId, clsDate]);

  if (!canAccessFinance) {
    return (
      <div className="flex flex-col items-center justify-center rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-16 text-center">
        <div className="flex h-11 w-11 items-center justify-center rosa-leaf-sm bg-[#F1F4F8] text-[#4E615C]">
          <Lock className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-sm font-semibold text-[#0B3F3A]">الخزنة والمصروفات مقيدة</h2>
        <p className="mt-1.5 max-w-sm text-xs text-[#4E615C]">
          الوصول إلى الخزنة وتسليم العهدة والإغلاق اليومي مخصص للاستقبال والإدارة فقط.
        </p>
      </div>
    );
  }

  const handleOpenDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpenErr('');
    const parsed = cashDrawerOpenSchema.safeParse({
      shiftLabel,
      date: today,
      openingCashPiasters: egpToPiasters(Number(openingEgp) || 0),
      notes: openNotes,
    });
    if (!parsed.success) {
      setOpenErr(parsed.error.issues[0]?.message || 'راجع بيانات الخزنة.');
      return;
    }
    try {
      await openCashDrawer(parsed.data);
      setOpenModal(false);
    } catch (err) {
      setOpenErr(err instanceof Error ? err.message : 'تعذر فتح الخزنة.');
    }
  };

  const handleHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handoverDrawer || !handoverTo.trim()) return;
    await handoverCashDrawer(handoverDrawer.id, {
      handedOverToName: handoverTo,
      handoverAmountPiasters: egpToPiasters(Number(handoverAmtEgp) || 0),
      handoverNotes,
    });
    setHandoverDrawer(null);
  };

  const handleCloseDrawer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closeTarget) return;
    await closeCashDrawer(closeTarget.id, {
      countedCashPiasters: egpToPiasters(Number(countedEgp) || 0),
      notes: closeNotes,
    });
    setCloseTarget(null);
  };

  const handleDailyClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setClsErr('');
    try {
      await createDailyClosing({
        closingDate: clsDate,
        actualCountedCashPiasters: egpToPiasters(Number(clsCountedEgp) || 0),
        notes: clsNotes,
      });
      setClsOpen(false);
    } catch (err) {
      setClsErr(err instanceof Error ? err.message : 'تعذر حفظ الإغلاق اليومي.');
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpErr('');
    const parsed = expenseSchema.safeParse({
      category: expForm.category,
      title: expForm.title,
      amountPiasters: egpToPiasters(Number(expForm.amountEgp) || 0),
      paymentSource: expForm.paymentSource,
      cashDrawerId: expForm.cashDrawerId,
      expenseDate: expForm.expenseDate,
      notes: expForm.notes,
    });
    if (!parsed.success) {
      setExpErr(parsed.error.issues[0]?.message || 'راجع بيانات المصروف.');
      return;
    }
    try {
      await recordExpense({
        ...parsed.data,
        cashDrawerId: parsed.data.cashDrawerId || undefined,
      });
      setExpOpen(false);
    } catch (err) {
      setExpErr(err instanceof Error ? err.message : 'تعذر تسجيل المصروف.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#0B3F3A]">الخزنة والمصروفات والإغلاق اليومي</h1>
          <p className="mt-1 text-xs text-[#4E615C]">
            خزنة لكل موظف ووردية، تسليم عهدة موثق، وإغلاق يومي غير قابل للتعديل أو الحذف.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'drawers' && (
            <button type="button" onClick={() => { setOpenErr(''); setOpenModal(true); }} className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
              <Plus className="h-4 w-4" /> فتح خزنة وردية
            </button>
          )}
          {tab === 'closing' && canApprove && (
            <button type="button" onClick={() => { setClsErr(''); setClsCountedEgp(String(piastersToEgp(todayPreview.expected))); setClsOpen(true); }} className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
              <FileCheck2 className="h-4 w-4" /> تنفيذ إغلاق يومي
            </button>
          )}
          {tab === 'expenses' && canApprove && (
            <button type="button" onClick={() => { setExpErr(''); setExpForm((f) => ({ ...f, title: '', amountEgp: '', cashDrawerId: openDrawers[0]?.id || '' })); setExpOpen(true); }} className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
              <Receipt className="h-4 w-4" /> تسجيل مصروف
            </button>
          )}
        </div>
      </div>

      <div className="border-b border-[#E2E7DC] overflow-x-auto">
        <nav className="flex gap-1 min-w-max">
          <button type="button" onClick={() => setTab('drawers')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'drawers' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
            خزن الورديات ({branchDrawers.length})
          </button>
          {canApprove && (
            <>
              <button type="button" onClick={() => setTab('closing')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'closing' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
                الإغلاق اليومي ({branchClosings.length})
              </button>
              <button type="button" onClick={() => setTab('expenses')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'expenses' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
                المصروفات ({branchExpenses.length})
              </button>
            </>
          )}
        </nav>
      </div>

      {/* Drawers */}
      {tab === 'drawers' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {branchDrawers.map((d) => {
            const st = DRAWER_STATUS[d.status];
            return (
              <article key={d.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Wallet className="h-4 w-4 text-[#0B3F3A]" />
                      <h2 className="text-sm font-semibold text-[#0B3F3A]">{d.shiftLabel}</h2>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>{st.label}</span>
                    </div>
                    <div className="mt-1 text-xs text-[#4E615C] tabular-nums">{d.staffName} · {formatArabicDate(d.date)}</div>
                  </div>
                  <div className="text-left text-xs tabular-nums">
                    <div className="text-[#4E615C]">الرصيد المتوقع بالدرج</div>
                    <div className="text-base font-semibold text-[#0B3F3A]">{formatEgp(d.expectedCashPiasters)}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 rosa-leaf-sm bg-[#F8F9F4] border border-[#EDF1F5] p-3 text-xs tabular-nums">
                  <div>عهدة البداية: <strong>{formatEgp(d.openingCashPiasters)}</strong></div>
                  <div>تحصيل كاش: <strong className="text-[#0B3F3A]">+{formatEgp(d.cashPaymentsPiasters)}</strong></div>
                  <div>فيزا (مرجعي): <strong>{formatEgp(d.visaTotalPiasters)}</strong></div>
                  <div>استرداد/مصروف: <strong className="text-[#912018]">-{formatEgp(d.cashRefundsPiasters + d.cashExpensesPiasters)}</strong></div>
                </div>
                {d.handedOverToName && (
                  <div className="text-xs text-[#8F492C] tabular-nums">
                    تسليم عهدة إلى {d.handedOverToName} ({formatEgp(d.handoverAmountPiasters || 0)})
                  </div>
                )}
                {d.status === 'closed' && d.countedCashPiasters !== undefined && (
                  <div className="text-xs text-[#4E615C] tabular-nums">
                    الفعلي عند الإغلاق: <strong>{formatEgp(d.countedCashPiasters)}</strong> · الفرق:{' '}
                    <strong className={(d.variancePiasters || 0) === 0 ? 'text-[#0B3F3A]' : 'text-[#912018]'}>
                      {formatEgp(d.variancePiasters || 0)}
                    </strong>
                  </div>
                )}
                {d.status !== 'closed' && (
                  <div className="flex flex-wrap gap-2 border-t border-[#EDF1F5] pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setHandoverDrawer(d);
                        setHandoverTo('');
                        setHandoverAmtEgp(String(piastersToEgp(d.expectedCashPiasters)));
                        setHandoverNotes('');
                      }}
                      className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] px-3 py-1.5 text-xs font-medium text-[#0B3F3A] cursor-pointer"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" /> تسليم عهدة
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCloseTarget(d);
                        setCountedEgp(String(piastersToEgp(d.expectedCashPiasters)));
                        setCloseNotes('');
                      }}
                      className="inline-flex items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                    >
                      إغلاق الخزنة
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Daily Closings */}
      {tab === 'closing' && canApprove && (
        <div className="space-y-3">
          {branchClosings.map((c) => (
            <article key={c.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-[#0B3F3A]">إغلاق يوم {formatArabicDate(c.closingDate)}</div>
                <span className="text-[#4E615C]">بواسطة {c.closedByName}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-2 border-t border-[#EDF1F5]">
                <div>عهد بداية: <strong>{formatEgp(c.totalOpeningPiasters)}</strong></div>
                <div>كاش داخل: <strong className="text-[#0B3F3A]">{formatEgp(c.totalCashInPiasters)}</strong></div>
                <div>فيزا (مرجعي): <strong>{formatEgp(c.totalVisaInPiasters)}</strong></div>
                <div>مصروف/استرداد: <strong className="text-[#912018]">{formatEgp(c.totalExpensesPiasters + c.totalRefundsPiasters)}</strong></div>
              </div>
              <div className="flex flex-wrap gap-4 pt-2 text-[#0B3F3A]">
                <span>المتوقع: <strong>{formatEgp(c.expectedNetCashPiasters)}</strong></span>
                <span>المعدود فعلياً: <strong>{formatEgp(c.actualCountedCashPiasters)}</strong></span>
                <span>الفرق: <strong className={c.variancePiasters === 0 ? 'text-[#0B3F3A]' : 'text-[#912018]'}>{formatEgp(c.variancePiasters)}</strong></span>
              </div>
            </article>
          ))}
          {branchClosings.length === 0 && (
            <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-12 text-center text-sm text-[#8896AA]">
              لم يتم تسجيل إغلاق يومي بعد.
            </div>
          )}
        </div>
      )}

      {/* Expenses */}
      {tab === 'expenses' && canApprove && (
        <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
              <tr>
                <th className="px-4 py-3 font-medium">التاريخ</th>
                <th className="px-4 py-3 font-medium">التصنيف</th>
                <th className="px-4 py-3 font-medium">البيان</th>
                <th className="px-4 py-3 font-medium">المصدر</th>
                <th className="px-4 py-3 font-medium">المبلغ</th>
                <th className="px-4 py-3 font-medium">المسجّل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5] tabular-nums">
              {branchExpenses.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 whitespace-nowrap">{formatArabicDate(e.expenseDate)}</td>
                  <td className="px-4 py-3">{EXP_CAT_LABEL[e.category]}</td>
                  <td className="px-4 py-3 font-medium text-[#0B3F3A]">{e.title}</td>
                  <td className="px-4 py-3 text-[#4E615C]">{e.paymentSource === 'cash_drawer' ? 'الخزنة النقدية' : e.paymentSource === 'bank' ? 'تحويل بنكي' : 'أخرى'}</td>
                  <td className="px-4 py-3 font-semibold text-[#912018]">{formatEgp(e.amountPiasters)}</td>
                  <td className="px-4 py-3 text-[#4E615C]">{e.recordedByName}</td>
                </tr>
              ))}
              {branchExpenses.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-[#8896AA]">لا توجد مصروفات مسجلة.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Open Drawer */}
      {openModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">فتح خزنة وردية</h3>
              <button type="button" onClick={() => setOpenModal(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleOpenDrawer} className="mt-4 space-y-3">
              <input value={shiftLabel} onChange={(e) => setShiftLabel(e.target.value)} placeholder="اسم الوردية" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm" />
              <input type="number" min={0} step="0.01" value={openingEgp} onChange={(e) => setOpeningEgp(e.target.value)} placeholder="عهدة البداية (ج.م)" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums" />
              <input value={openNotes} onChange={(e) => setOpenNotes(e.target.value)} placeholder="ملاحظات" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              {openErr && <p className="text-xs text-[#B42318]">{openErr}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpenModal(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">فتح الخزنة</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Handover */}
      {handoverDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تسليم عهدة — {handoverDrawer.shiftLabel}</h3>
              <button type="button" onClick={() => setHandoverDrawer(null)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleHandover} className="mt-4 space-y-3">
              <input value={handoverTo} onChange={(e) => setHandoverTo(e.target.value)} placeholder="اسم الموظف المستلم" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm" />
              <input type="number" min={0} step="0.01" value={handoverAmtEgp} onChange={(e) => setHandoverAmtEgp(e.target.value)} placeholder="المبلغ المسلّم (ج.م)" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums" />
              <input value={handoverNotes} onChange={(e) => setHandoverNotes(e.target.value)} placeholder="ملاحظات التسليم" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setHandoverDrawer(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">تأكيد التسليم</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Close Drawer */}
      {closeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إغلاق خزنة {closeTarget.shiftLabel}</h3>
              <button type="button" onClick={() => setCloseTarget(null)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleCloseDrawer} className="mt-4 space-y-3">
              <p className="text-xs text-[#4E615C] tabular-nums">المتوقع بالدرج: <strong className="text-[#0B3F3A]">{formatEgp(closeTarget.expectedCashPiasters)}</strong></p>
              <input type="number" min={0} step="0.01" value={countedEgp} onChange={(e) => setCountedEgp(e.target.value)} placeholder="الجرد الفعلي (ج.م)" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums" />
              <input value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} placeholder="ملاحظات الإغلاق أو سبب الفرق" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCloseTarget(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">إغلاق نهائي</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Daily Closing */}
      {clsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إغلاق يومي للفرع (غير قابل للتعديل)</h3>
              <button type="button" onClick={() => setClsOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleDailyClosing} className="mt-4 space-y-3 text-xs">
              <input type="date" value={clsDate} onChange={(e) => setClsDate(e.target.value)} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 tabular-nums" />
              <div className="rosa-leaf-sm bg-[#F8F9F4] border border-[#EDF1F5] p-3 space-y-1 tabular-nums">
                <div>عهد بداية: {formatEgp(todayPreview.opening)}</div>
                <div>كاش محصل: +{formatEgp(todayPreview.cashIn)} · فيزا (مرجعي): {formatEgp(todayPreview.visaIn)}</div>
                <div>مصروفات/استرداد نقدي: -{formatEgp(todayPreview.cashExp + todayPreview.cashRef)}</div>
                <div className="font-bold text-[#0B3F3A] pt-1 border-t border-[#E2E7DC]">صافي النقدية المتوقع: {formatEgp(todayPreview.expected)}</div>
              </div>
              <input type="number" min={0} step="0.01" value={clsCountedEgp} onChange={(e) => setClsCountedEgp(e.target.value)} placeholder="النقدية المعدودة فعلياً (ج.م)" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums" />
              <input value={clsNotes} onChange={(e) => setClsNotes(e.target.value)} placeholder="ملاحظات الإغلاق" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3" />
              {clsErr && <p className="text-[#B42318]">{clsErr}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setClsOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 font-medium text-white cursor-pointer">اعتماد الإغلاق</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Record Expense */}
      {expOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تسجيل مصروف</h3>
              <button type="button" onClick={() => setExpOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSaveExpense} className="mt-4 space-y-3">
              <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value as ExpenseCategory })} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs">
                {Object.entries(EXP_CAT_LABEL).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select>
              <input value={expForm.title} onChange={(e) => setExpForm({ ...expForm, title: e.target.value })} placeholder="بيان المصروف" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min={0.01} step="0.01" value={expForm.amountEgp} onChange={(e) => setExpForm({ ...expForm, amountEgp: e.target.value })} placeholder="المبلغ (ج.م)" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums" />
                <input type="date" value={expForm.expenseDate} onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
              </div>
              <select value={expForm.paymentSource} onChange={(e) => setExpForm({ ...expForm, paymentSource: e.target.value as 'cash_drawer' | 'bank' | 'other' })} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs">
                <option value="cash_drawer">خصم من الخزنة النقدية</option>
                <option value="bank">تحويل بنكي</option>
                <option value="other">مصدر آخر</option>
              </select>
              <input value={expForm.notes} onChange={(e) => setExpForm({ ...expForm, notes: e.target.value })} placeholder="ملاحظات" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              {expErr && <p className="text-xs text-[#B42318]">{expErr}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExpOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">حفظ المصروف</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
