import { useMemo, useState } from 'react';
import {
  Plus,
  Printer,
  CreditCard,
  Banknote,
  RotateCcw,
  Tag,
  CheckCircle2,
  XCircle,
  X,
  Lock,
  Trash2,
  MessageCircle,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { egpToPiasters, formatArabicDate, formatEgp, piastersToEgp } from '../lib/money';
import {
  computeInvoiceTotals,
  computeMaxRefundable,
  evaluateCoupon,
  resolveInstallmentStatus,
} from '../lib/finance';
import { couponSchema, paymentSchema, refundSchema } from '../lib/validation';
import { addDaysYmd } from '../lib/clinical';
import { todayYmd } from '../lib/seedData';
import type { InstallmentRecord, Invoice, InvoiceItem, PaymentMethod } from '../types/domain';
import { WhatsAppActionModal } from './WhatsAppActionModal';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

const INV_STATUS: Record<Invoice['status'], { label: string; className: string }> = {
  unpaid: { label: 'غير مدفوعة', className: 'bg-[#FDF3F2] text-[#912018]' },
  partial: { label: 'مدفوعة جزئياً', className: 'bg-[#FDF6EE] text-[#8F492C]' },
  paid: { label: 'مدفوعة', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  refunded: { label: 'مستردة', className: 'bg-[#EEF2F8] text-[#0B3F3A]' },
  cancelled: { label: 'ملغاة', className: 'bg-[#F5F7FA] text-[#8896AA]' },
};

const INST_STATUS: Record<InstallmentRecord['status'], { label: string; className: string }> = {
  pending: { label: 'قادم', className: 'bg-[#EEF2F8] text-[#0B3F3A]' },
  partial: { label: 'جزئي', className: 'bg-[#FDF6EE] text-[#8F492C]' },
  paid: { label: 'مسدد', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  overdue: { label: 'متأخر', className: 'bg-[#FDF3F2] text-[#912018]' },
  cancelled: { label: 'ملغي', className: 'bg-[#F5F7FA] text-[#8896AA]' },
};

export function FinanceView({ onOpenPatient }: Props) {
  const {
    session,
    activeBranchId,
    branches,
    settings,
    activePatients,
    services,
    packageTemplates,
    invoices,
    payments,
    installments,
    coupons,
    refunds,
    cashDrawers,
    createInvoice,
    approveInvoiceDiscount,
    recordPayment,
    createRefund,
    saveCoupon,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canAccessFinance = Boolean(roleMeta?.canAccessFinance);
  const canApprove = Boolean(roleMeta?.canApproveFinance);
  const today = todayYmd();

  const [tab, setTab] = useState<'invoices' | 'installments' | 'coupons' | 'refunds'>('invoices');

  // New invoice modal
  const [invOpen, setInvOpen] = useState(false);
  const [invPatientId, setInvPatientId] = useState('');
  const [invItems, setInvItems] = useState<{ description: string; category: InvoiceItem['category']; quantity: string; priceEgp: string }[]>([
    { description: '', category: 'service', quantity: '1', priceEgp: '' },
  ]);
  const [invCoupon, setInvCoupon] = useState('');
  const [invDiscType, setInvDiscType] = useState<'none' | 'fixed' | 'percent'>('none');
  const [invDiscVal, setInvDiscVal] = useState('');
  const [invDiscReason, setInvDiscReason] = useState('');
  const [invNotes, setInvNotes] = useState('');
  const [useInstallments, setUseInstallments] = useState(false);
  const [instCount, setInstCount] = useState('2');
  const [downPayEgp, setDownPayEgp] = useState('0');
  const [firstDueDate, setFirstDueDate] = useState(addDaysYmd(today, 30));
  const [invError, setInvError] = useState('');
  const [invBusy, setInvBusy] = useState(false);

  // Payment modal
  const [payInv, setPayInv] = useState<Invoice | null>(null);
  const [payInstId, setPayInstId] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payCardRef, setPayCardRef] = useState('');
  const [payAmountEgp, setPayAmountEgp] = useState('');
  const [payDrawerId, setPayDrawerId] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  // Refund modal (management only)
  const [refInv, setRefInv] = useState<Invoice | null>(null);
  const [refMethod, setRefMethod] = useState<PaymentMethod>('cash');
  const [refAmountEgp, setRefAmountEgp] = useState('');
  const [refReason, setRefReason] = useState('');
  const [refDrawerId, setRefDrawerId] = useState('');
  const [refError, setRefError] = useState('');

  // Print modal (Thermal 80mm / A4)
  const [printInv, setPrintInv] = useState<Invoice | null>(null);
  const [printMode, setPrintMode] = useState<'thermal' | 'a4'>('thermal');
  const [waInv, setWaInv] = useState<Invoice | null>(null);

  // Coupon modal (management only)
  const [cpnOpen, setCpnOpen] = useState(false);
  const [cpnForm, setCpnForm] = useState({
    branchId: 'all',
    code: '',
    title: '',
    type: 'percent' as 'percent' | 'fixed',
    value: '10',
    minEgp: '0',
    maxUses: '100',
    expiryDate: addDaysYmd(today, 60),
    isActive: true,
  });
  const [cpnError, setCpnError] = useState('');

  const branchPatients = useMemo(
    () => activePatients.filter((p) => !activeBranchId || p.branchId === activeBranchId),
    [activePatients, activeBranchId]
  );

  const openDrawers = useMemo(
    () => cashDrawers.filter((d) => (!activeBranchId || d.branchId === activeBranchId) && d.status === 'open'),
    [cashDrawers, activeBranchId]
  );

  const branchInvoices = useMemo(
    () =>
      invoices
        .filter((i) => !activeBranchId || i.branchId === activeBranchId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [invoices, activeBranchId]
  );

  const branchInstallments = useMemo(
    () =>
      installments
        .filter((x) => !activeBranchId || x.branchId === activeBranchId)
        .map((x) => ({ ...x, effectiveStatus: resolveInstallmentStatus(x, today) }))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [installments, activeBranchId, today]
  );

  const branchRefunds = useMemo(
    () =>
      refunds
        .filter((r) => !activeBranchId || r.branchId === activeBranchId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [refunds, activeBranchId]
  );

  const visibleCoupons = useMemo(
    () => coupons.filter((c) => c.branchId === 'all' || !activeBranchId || c.branchId === activeBranchId),
    [coupons, activeBranchId]
  );

  const kpis = useMemo(() => {
    const billed = branchInvoices.reduce((s, i) => s + i.totalPiasters, 0);
    const collected = branchInvoices.reduce((s, i) => s + i.paidPiasters, 0);
    const outstanding = branchInvoices.reduce((s, i) => s + i.remainingPiasters, 0);
    const pendingDiscounts = branchInvoices.filter((i) => i.discountStatus === 'pending').length;
    return { billed, collected, outstanding, pendingDiscounts };
  }, [branchInvoices]);

  if (!canAccessFinance) {
    return (
      <div className="flex flex-col items-center justify-center rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-16 text-center">
        <div className="flex h-11 w-11 items-center justify-center rosa-leaf-sm bg-[#F1F4F8] text-[#4E615C]">
          <Lock className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-sm font-semibold text-[#0B3F3A]">الوصول المالي مقيد</h2>
        <p className="mt-1.5 max-w-sm text-xs text-[#4E615C]">
          شاشة الفواتير والتحصيل والأقساط مخصصة لأدوار الاستقبال ومدير الفرع ومدير النظام فقط.
        </p>
      </div>
    );
  }

  const branchName = (id: string) =>
    id === 'all' ? 'جميع الفروع' : branches.find((b) => b.id === id)?.name || id;

  const parsedInvoiceItems: InvoiceItem[] = invItems
    .filter((it) => it.description.trim() && Number(it.quantity) > 0 && Number(it.priceEgp) >= 0)
    .map((it) => ({
      description: it.description.trim(),
      category: it.category,
      quantity: Math.max(1, Number(it.quantity)),
      unitPricePiasters: egpToPiasters(Number(it.priceEgp) || 0),
    }));

  const rawTotals = computeInvoiceTotals(parsedInvoiceItems, 'none', 0);
  const couponPreview = invCoupon.trim()
    ? evaluateCoupon(
        visibleCoupons.find((c) => c.code === invCoupon.trim().toUpperCase()),
        rawTotals.subtotalPiasters,
        today
      )
    : null;
  const liveTotals = couponPreview?.valid
    ? {
        subtotalPiasters: rawTotals.subtotalPiasters,
        discountPiasters: couponPreview.discountPiasters,
        totalPiasters: Math.max(0, rawTotals.subtotalPiasters - couponPreview.discountPiasters),
      }
    : computeInvoiceTotals(
        parsedInvoiceItems,
        invDiscType,
        invDiscType === 'fixed' ? egpToPiasters(Number(invDiscVal) || 0) : Number(invDiscVal) || 0
      );

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvError('');
    if (!invPatientId) {
      setInvError('اختر المريض أولاً.');
      return;
    }
    if (parsedInvoiceItems.length === 0) {
      setInvError('أضف بنداً واحداً على الأقل بسعر صحيح.');
      return;
    }
    setInvBusy(true);
    try {
      const created = await createInvoice({
        patientId: invPatientId,
        items: parsedInvoiceItems,
        discountType: invDiscType,
        discountValue:
          invDiscType === 'fixed' ? egpToPiasters(Number(invDiscVal) || 0) : Number(invDiscVal) || 0,
        discountReason: invDiscReason,
        couponCode: invCoupon,
        notes: invNotes,
        createInstallmentsCount: useInstallments ? Number(instCount) || 0 : 0,
        downPaymentPiasters: useInstallments ? egpToPiasters(Number(downPayEgp) || 0) : 0,
        firstDueDate,
      });
      setInvOpen(false);
      setPrintInv(created);
      setPrintMode('thermal');
    } catch (err) {
      setInvError(err instanceof Error ? err.message : 'تعذر إصدار الفاتورة.');
    } finally {
      setInvBusy(false);
    }
  };

  const openPayModal = (inv: Invoice, inst?: InstallmentRecord) => {
    setPayInv(inv);
    setPayInstId(inst?.id || '');
    const suggested = inst
      ? Math.max(0, inst.amountPiasters - inst.paidPiasters)
      : inv.remainingPiasters;
    setPayAmountEgp(String(piastersToEgp(suggested)));
    setPayMethod('cash');
    setPayCardRef('');
    setPayDrawerId(openDrawers[0]?.id || '');
    setPayNotes(inst ? `سداد قسط رقم ${inst.installmentNo}` : '');
    setPayError('');
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv) return;
    setPayError('');
    const parsed = paymentSchema.safeParse({
      invoiceId: payInv.id,
      method: payMethod,
      cardRef: payCardRef,
      amountPiasters: egpToPiasters(Number(payAmountEgp) || 0),
      paidDate: today,
      cashDrawerId: payMethod === 'wallet' ? '' : payDrawerId,
      installmentId: payInstId,
      notes: payNotes,
    });
    if (!parsed.success) {
      setPayError(parsed.error.issues[0]?.message || 'راجع بيانات التحصيل.');
      return;
    }
    setPayBusy(true);
    try {
      await recordPayment({
        ...parsed.data,
        cashDrawerId: payMethod === 'wallet' ? undefined : parsed.data.cashDrawerId || undefined,
        installmentId: parsed.data.installmentId || undefined,
      });
      setPayInv(null);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة.');
    } finally {
      setPayBusy(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refInv) return;
    setRefError('');
    const parsed = refundSchema.safeParse({
      invoiceId: refInv.id,
      method: refMethod,
      amountPiasters: egpToPiasters(Number(refAmountEgp) || 0),
      reason: refReason,
      cashDrawerId: refDrawerId,
      refundDate: today,
    });
    if (!parsed.success) {
      setRefError(parsed.error.issues[0]?.message || 'راجع بيانات الاسترداد.');
      return;
    }
    try {
      await createRefund({ ...parsed.data, cashDrawerId: parsed.data.cashDrawerId || undefined });
      setRefInv(null);
    } catch (err) {
      setRefError(err instanceof Error ? err.message : 'تعذر تنفيذ الاسترداد.');
    }
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCpnError('');
    const parsed = couponSchema.safeParse({
      branchId: cpnForm.branchId,
      code: cpnForm.code,
      title: cpnForm.title,
      type: cpnForm.type,
      value: cpnForm.type === 'fixed' ? egpToPiasters(Number(cpnForm.value) || 0) : Number(cpnForm.value) || 0,
      minInvoicePiasters: egpToPiasters(Number(cpnForm.minEgp) || 0),
      maxUses: Number(cpnForm.maxUses) || 0,
      expiryDate: cpnForm.expiryDate,
      isActive: cpnForm.isActive,
    });
    if (!parsed.success) {
      setCpnError(parsed.error.issues[0]?.message || 'راجع بيانات الكوبون.');
      return;
    }
    try {
      await saveCoupon(parsed.data);
      setCpnOpen(false);
    } catch (err) {
      setCpnError(err instanceof Error ? err.message : 'تعذر حفظ الكوبون.');
    }
  };

  const printPayments = printInv ? payments.filter((p) => p.invoiceId === printInv.id) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#0B3F3A]">الفواتير والأقساط والكوبونات</h1>
          <p className="mt-1 text-xs text-[#4E615C]">
            دفع الكاش والفيزا تسجيل محاسبي فقط (بدون بوابة دفع إلكتروني) مع طباعة حرارية وA4.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'coupons' && canApprove && (
            <button
              type="button"
              onClick={() => {
                setCpnError('');
                setCpnOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              <Tag className="h-4 w-4" />
              <span>إضافة كوبون</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setInvPatientId(branchPatients[0]?.id || activePatients[0]?.id || '');
              setInvItems([{ description: services[0]?.name || '', category: 'service', quantity: '1', priceEgp: String(piastersToEgp(services[0]?.pricePiasters || 0)) }]);
              setInvCoupon('');
              setInvDiscType('none');
              setInvDiscVal('');
              setInvDiscReason('');
              setInvNotes('');
              setUseInstallments(false);
              setInvError('');
              setInvOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>فاتورة جديدة</span>
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs text-[#4E615C]">إجمالي الفواتير</div>
          <div className="mt-1 text-lg font-semibold text-[#0B3F3A] tabular-nums">{formatEgp(kpis.billed)}</div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs text-[#4E615C]">المحصل الفعلي</div>
          <div className="mt-1 text-lg font-semibold text-[#0B3F3A] tabular-nums">{formatEgp(kpis.collected)}</div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs text-[#4E615C]">المتبقي / الآجل</div>
          <div className="mt-1 text-lg font-semibold text-[#8F492C] tabular-nums">{formatEgp(kpis.outstanding)}</div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs text-[#4E615C]">خصومات بانتظار الموافقة</div>
          <div className="mt-1 text-lg font-semibold text-[#0B3F3A] tabular-nums">{kpis.pendingDiscounts}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-[#E2E7DC] overflow-x-auto">
        <nav className="flex gap-1 min-w-max">
          <button type="button" onClick={() => setTab('invoices')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'invoices' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
            الفواتير ({branchInvoices.length})
          </button>
          <button type="button" onClick={() => setTab('installments')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'installments' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
            الأقساط ({branchInstallments.length})
          </button>
          <button type="button" onClick={() => setTab('coupons')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'coupons' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
            الكوبونات ({visibleCoupons.length})
          </button>
          {canApprove && (
            <button type="button" onClick={() => setTab('refunds')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'refunds' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
              الاستردادات ({branchRefunds.length})
            </button>
          )}
        </nav>
      </div>

      {/* Invoices List */}
      {tab === 'invoices' && (
        <div className="space-y-3">
          {branchInvoices.map((inv) => {
            const st = INV_STATUS[inv.status];
            const maxRef = computeMaxRefundable(inv);
            return (
              <article key={inv.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#0B3F3A] tabular-nums">{inv.invoiceNo}</span>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>{st.label}</span>
                      {inv.discountStatus === 'pending' && (
                        <span className="rounded-md bg-[#FDF6EE] px-2 py-0.5 text-[11px] font-medium text-[#8F492C]">
                          خصم يدوي بانتظار الموافقة ({formatEgp(inv.discountPiasters)})
                        </span>
                      )}
                      {inv.couponCode && (
                        <span className="rounded-md bg-[#F1F4F8] px-2 py-0.5 text-[11px] text-[#0B3F3A] tabular-nums">
                          كوبون {inv.couponCode}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenPatient(inv.patientId)}
                      className="mt-1 text-xs font-medium text-[#0B3F3A] hover:underline cursor-pointer"
                    >
                      {inv.patientName} ({inv.patientFileNo})
                    </button>
                    <div className="mt-0.5 text-[11px] text-[#8896AA] tabular-nums">
                      {formatArabicDate(inv.issueDate)} · {inv.createdByName}
                    </div>
                  </div>

                  <div className="text-right sm:text-left text-xs tabular-nums space-y-0.5">
                    <div className="text-sm font-semibold text-[#0B3F3A]">{formatEgp(inv.totalPiasters)}</div>
                    <div className="text-[#0B3F3A]">مدفوع: {formatEgp(inv.paidPiasters)}</div>
                    {inv.remainingPiasters > 0 && (
                      <div className="text-[#8F492C]">متبقي: {formatEgp(inv.remainingPiasters)}</div>
                    )}
                    {inv.refundedPiasters > 0 && (
                      <div className="text-[#912018]">مسترد: {formatEgp(inv.refundedPiasters)}</div>
                    )}
                  </div>
                </div>

                <div className="text-xs text-[#4E615C]">
                  {inv.items.map((it) => `${it.description} (${it.quantity}×)`).join(' · ')}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#EDF1F5] pt-3">
                  {inv.discountStatus === 'pending' && canApprove && (
                    <>
                      <button
                        type="button"
                        onClick={() => void approveInvoiceDiscount(inv.id, 'approved')}
                        className="inline-flex items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>اعتماد الخصم</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void approveInvoiceDiscount(inv.id, 'rejected')}
                        className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#F2C9C5] bg-[#FDF3F2] px-3 py-1.5 text-xs font-medium text-[#912018] cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>رفض الخصم</span>
                      </button>
                    </>
                  )}
                  {inv.remainingPiasters > 0 && inv.status !== 'cancelled' && inv.discountStatus !== 'pending' && (
                    <button
                      type="button"
                      onClick={() => openPayModal(inv)}
                      className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      <Banknote className="h-3.5 w-3.5" />
                      <span>تسجيل دفعة</span>
                    </button>
                  )}
                  {inv.remainingPiasters > 0 && inv.status !== 'cancelled' && inv.status !== 'refunded' && (
                    <button
                      type="button"
                      onClick={() => setWaInv(inv)}
                      className="inline-flex min-h-[44px] items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 py-1.5 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>تذكير واتساب</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPrintInv(inv);
                      setPrintMode('thermal');
                    }}
                    className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] px-3 py-1.5 text-xs font-medium text-[#0B3F3A] hover:bg-[#F5F7FA] cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>طباعة حراري / A4</span>
                  </button>
                  {canApprove && maxRef > 0 && inv.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        setRefInv(inv);
                        setRefAmountEgp(String(piastersToEgp(maxRef)));
                        setRefMethod('cash');
                        setRefDrawerId(openDrawers[0]?.id || '');
                        setRefReason('');
                        setRefError('');
                      }}
                      className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#F2C9C5] px-3 py-1.5 text-xs font-medium text-[#912018] hover:bg-[#FDF3F2] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>استرداد</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {branchInvoices.length === 0 && (
            <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-12 text-center text-sm text-[#8896AA]">
              لا توجد فواتير مسجلة في هذا الفرع بعد.
            </div>
          )}
        </div>
      )}

      {/* Installments */}
      {tab === 'installments' && (
        <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
              <tr>
                <th className="px-4 py-3 font-medium">الفاتورة</th>
                <th className="px-4 py-3 font-medium">المريض</th>
                <th className="px-4 py-3 font-medium">القسط</th>
                <th className="px-4 py-3 font-medium">الاستحقاق</th>
                <th className="px-4 py-3 font-medium">المبلغ</th>
                <th className="px-4 py-3 font-medium">المدفوع</th>
                <th className="px-4 py-3 font-medium">الحالة</th>
                <th className="px-4 py-3 font-medium">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5] tabular-nums">
              {branchInstallments.map((inst) => {
                const st = INST_STATUS[inst.effectiveStatus];
                const parentInv = invoices.find((i) => i.id === inst.invoiceId);
                return (
                  <tr key={inst.id}>
                    <td className="px-4 py-3 font-medium text-[#0B3F3A]">{inst.invoiceNo}</td>
                    <td className="px-4 py-3 text-[#0B3F3A]">{inst.patientName}</td>
                    <td className="px-4 py-3 text-[#4E615C]">{inst.installmentNo} / {inst.totalCount}</td>
                    <td className="px-4 py-3 text-[#0B3F3A]">{formatArabicDate(inst.dueDate)}</td>
                    <td className="px-4 py-3 font-medium text-[#0B3F3A]">{formatEgp(inst.amountPiasters)}</td>
                    <td className="px-4 py-3 text-[#0B3F3A]">{formatEgp(inst.paidPiasters)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>{st.label}</span>
                    </td>
                    <td className="px-4 py-3">
                      {inst.effectiveStatus !== 'paid' && parentInv && parentInv.remainingPiasters > 0 && (
                        <button
                          type="button"
                          onClick={() => openPayModal(parentInv, inst)}
                          className="text-xs font-medium text-[#0B3F3A] hover:underline cursor-pointer"
                        >
                          تحصيل
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {branchInstallments.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-[#8896AA]">لا توجد أقساط مجدولة حالياً.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Coupons */}
      {tab === 'coupons' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleCoupons.map((c) => (
            <article key={c.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold tracking-wide text-[#0B3F3A]" dir="ltr">{c.code}</div>
                  <div className="mt-0.5 font-medium text-[#0B3F3A]">{c.title}</div>
                </div>
                <span className={`rounded-md px-2 py-0.5 text-[11px] ${c.isActive ? 'bg-[#E7F0EC] text-[#0B3F3A]' : 'bg-[#F1F4F8] text-[#8896AA]'}`}>
                  {c.isActive ? 'نشط' : 'متوقف'}
                </span>
              </div>
              <div className="text-[#4E615C] tabular-nums space-y-1">
                <div>القيمة: <strong className="text-[#0B3F3A]">{c.type === 'percent' ? `${c.value}%` : formatEgp(c.value)}</strong></div>
                <div>حد أدنى للفاتورة: {formatEgp(c.minInvoicePiasters)}</div>
                <div>الاستخدام: {c.usedCount} / {c.maxUses || 'غير محدود'}</div>
                <div>ينتهي: {formatArabicDate(c.expiryDate)} · {branchName(c.branchId)}</div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Refunds (management only) */}
      {tab === 'refunds' && canApprove && (
        <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
              <tr>
                <th className="px-4 py-3 font-medium">الفاتورة</th>
                <th className="px-4 py-3 font-medium">المريض</th>
                <th className="px-4 py-3 font-medium">المبلغ</th>
                <th className="px-4 py-3 font-medium">الطريقة</th>
                <th className="px-4 py-3 font-medium">السبب</th>
                <th className="px-4 py-3 font-medium">التاريخ / المعتمد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5] tabular-nums">
              {branchRefunds.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-[#0B3F3A]">{r.invoiceNo}</td>
                  <td className="px-4 py-3 text-[#0B3F3A]">{r.patientName}</td>
                  <td className="px-4 py-3 font-semibold text-[#912018]">{formatEgp(r.amountPiasters)}</td>
                  <td className="px-4 py-3">{r.method === 'cash' ? 'كاش' : 'فيزا (تسجيل)'}</td>
                  <td className="px-4 py-3 text-[#4E615C]">{r.reason}</td>
                  <td className="px-4 py-3 text-[#4E615C]">{formatArabicDate(r.refundDate)} · {r.approvedByName}</td>
                </tr>
              ))}
              {branchRefunds.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-[#8896AA]">لا توجد عمليات استرداد مسجلة.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: New Invoice */}
      {invOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-2xl rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إصدار فاتورة جديدة</h3>
              <button type="button" onClick={() => setInvOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleCreateInvoice} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">المريض</label>
                <select value={invPatientId} onChange={(e) => setInvPatientId(e.target.value)} className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm">
                  <option value="">اختر المريض</option>
                  {(branchPatients.length > 0 ? branchPatients : activePatients).map((p) => (
                    <option key={p.id} value={p.id}>{p.fullName} ({p.fileNo})</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0B3F3A]">بنود الفاتورة</span>
                  <div className="flex gap-2">
                    <select
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) return;
                        const svc = services.find((s) => s.id === val);
                        const tpl = packageTemplates.find((t) => t.id === val);
                        if (svc) {
                          setInvItems((prev) => [...prev, { description: svc.name, category: 'service', quantity: '1', priceEgp: String(piastersToEgp(svc.pricePiasters)) }]);
                        } else if (tpl) {
                          setInvItems((prev) => [...prev, { description: tpl.name, category: 'package', quantity: '1', priceEgp: String(piastersToEgp(tpl.pricePiasters)) }]);
                        }
                        e.target.value = '';
                      }}
                      className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-2 text-xs"
                    >
                      <option value="">+ إضافة خدمة / باقة</option>
                      {services.map((s) => (
                        <option key={s.id} value={s.id}>{s.name} ({formatEgp(s.pricePiasters)})</option>
                      ))}
                      {packageTemplates.map((t) => (
                        <option key={t.id} value={t.id}>باقة: {t.name} ({formatEgp(t.pricePiasters)})</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setInvItems((prev) => [...prev, { description: '', category: 'service', quantity: '1', priceEgp: '' }])}
                      className="text-xs font-medium text-[#0B3F3A] cursor-pointer"
                    >
                      + بند يدوي
                    </button>
                  </div>
                </div>
                {invItems.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={it.description}
                      onChange={(e) => setInvItems((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                      placeholder="وصف البند"
                      className="col-span-6 min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2.5 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => setInvItems((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))}
                      placeholder="الكمية"
                      className="col-span-2 min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={it.priceEgp}
                      onChange={(e) => setInvItems((prev) => prev.map((x, i) => (i === idx ? { ...x, priceEgp: e.target.value } : x)))}
                      placeholder="السعر ج.م"
                      className="col-span-3 min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setInvItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                      className="col-span-1 flex justify-center text-[#8896AA] hover:text-[#B42318] cursor-pointer"
                      aria-label="حذف البند"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-[#EDF1F5] pt-3">
                <div>
                  <label className="block text-xs text-[#4E615C]">كود كوبون (اختياري)</label>
                  <input dir="ltr" value={invCoupon} onChange={(e) => setInvCoupon(e.target.value.toUpperCase())} placeholder="WELCOME10" className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-2.5 text-xs uppercase" />
                  {couponPreview && !couponPreview.valid && <p className="mt-0.5 text-[10px] text-[#B42318]">{couponPreview.reason}</p>}
                </div>
                <div>
                  <label className="block text-xs text-[#4E615C]">أو خصم يدوي</label>
                  <select value={invDiscType} onChange={(e) => setInvDiscType(e.target.value as 'none' | 'fixed' | 'percent')} className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-2 text-xs">
                    <option value="none">بدون خصم</option>
                    <option value="percent">نسبة %</option>
                    <option value="fixed">مبلغ ثابت (ج.م)</option>
                  </select>
                </div>
                {invDiscType !== 'none' && !invCoupon.trim() && (
                  <div>
                    <label className="block text-xs text-[#4E615C]">قيمة الخصم</label>
                    <input type="number" min={0} step="0.01" value={invDiscVal} onChange={(e) => setInvDiscVal(e.target.value)} className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                  </div>
                )}
              </div>

              {!canApprove && invDiscType !== 'none' && !invCoupon.trim() && Number(invDiscVal) > 0 && (
                <p className="rosa-leaf-sm bg-[#FDF6EE] border border-[#F0D5BC] px-3 py-2 text-[11px] text-[#8F492C]">
                  الخصم اليدوي سيُحفظ بحالة «بانتظار موافقة مدير الفرع» ولن يُفعّل التحصيل قبل الاعتماد.
                </p>
              )}

              <label className="flex items-center gap-2 text-xs text-[#0B3F3A] cursor-pointer">
                <input type="checkbox" checked={useInstallments} onChange={(e) => setUseInstallments(e.target.checked)} className="accent-[#0B3F3A]" />
                <span>جدولة المتبقي على أقساط شهرية</span>
              </label>
              {useInstallments && (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-[#4E615C]">عدد الأقساط</label>
                    <input type="number" min={1} max={24} value={instCount} onChange={(e) => setInstCount(e.target.value)} className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#4E615C]">المقدم (ج.م)</label>
                    <input type="number" min={0} value={downPayEgp} onChange={(e) => setDownPayEgp(e.target.value)} className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#4E615C]">أول قسط</label>
                    <input type="date" value={firstDueDate} onChange={(e) => setFirstDueDate(e.target.value)} className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                  </div>
                </div>
              )}

              <div className="rosa-leaf-sm bg-[#F8F9F4] border border-[#EDF1F5] p-3 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span>قبل الخصم: {formatEgp(liveTotals.subtotalPiasters)}</span>
                <span>الخصم: {formatEgp(liveTotals.discountPiasters)}</span>
                <span className="text-sm font-semibold text-[#0B3F3A]">الصافي: {formatEgp(liveTotals.totalPiasters)}</span>
              </div>

              <input value={invNotes} onChange={(e) => setInvNotes(e.target.value)} placeholder="ملاحظات الفاتورة" className="min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              {invError && <p className="text-xs text-[#B42318]">{invError}</p>}
              <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-3">
                <button type="button" onClick={() => setInvOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" disabled={invBusy} className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white disabled:opacity-60 cursor-pointer">
                  {invBusy ? 'جاري الإصدار...' : 'إصدار الفاتورة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Record Payment (Cash / Visa recording only) */}
      {payInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تسجيل دفعة — {payInv.invoiceNo}</h3>
              <button type="button" onClick={() => setPayInv(null)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handlePay} className="mt-4 space-y-3">
              <div className="rosa-leaf-sm bg-[#F8F9F4] border border-[#EDF1F5] px-3 py-2 text-[11px] text-[#4E615C]">
                تسجيل محاسبي فقط (كاش أو إيصال ماكينة فيزا) — لا يتم سحب مبالغ إلكترونياً عبر الإنترنت.
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={() => setPayMethod('cash')} className={`flex min-h-[44px] items-center justify-center gap-1 rosa-leaf-sm border py-2 text-xs font-bold cursor-pointer ${payMethod === 'cash' ? 'border-[#0B3F3A] bg-[#B8CD34] text-[#0B3F3A]' : 'border-[#E2E7DC] text-[#4E615C]'}`}>
                  <Banknote className="h-4 w-4" /> كاش
                </button>
                <button type="button" onClick={() => setPayMethod('visa')} className={`flex min-h-[44px] items-center justify-center gap-1 rosa-leaf-sm border py-2 text-xs font-bold cursor-pointer ${payMethod === 'visa' ? 'border-[#0B3F3A] bg-[#B8CD34] text-[#0B3F3A]' : 'border-[#E2E7DC] text-[#4E615C]'}`}>
                  <CreditCard className="h-4 w-4" /> فيزا
                </button>
                <button type="button" onClick={() => setPayMethod('wallet')} className={`flex min-h-[44px] items-center justify-center gap-1 rosa-leaf-sm border py-2 text-xs font-bold cursor-pointer ${payMethod === 'wallet' ? 'border-[#0B3F3A] bg-[#B8CD34] text-[#0B3F3A]' : 'border-[#E2E7DC] text-[#4E615C]'}`}>
                  من الرصيد
                </button>
              </div>
              {payMethod === 'wallet' && (() => {
                const pt = activePatients.find((p) => p.id === payInv.patientId);
                const bal = Math.max(0, Math.round(pt?.walletBalancePiasters ?? 0));
                return (
                  <div className="rosa-leaf-sm border border-[#B8CD34] bg-[#F5F8E2] px-3 py-2 text-xs font-bold text-[#0B3F3A] tabular-nums">
                    رصيد المريض المتاح: {formatEgp(bal)} — يُخصم تلقائياً من كشف الحساب دون تعديل الخزنة.
                  </div>
                );
              })()}
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">المبلغ (ج.م) — المتبقي {formatEgp(payInv.remainingPiasters)}</label>
                <input type="number" min={0.01} step="0.01" value={payAmountEgp} onChange={(e) => setPayAmountEgp(e.target.value)} className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums" />
              </div>
              {payMethod === 'visa' && (
                <input value={payCardRef} onChange={(e) => setPayCardRef(e.target.value)} placeholder="آخر 4 أرقام أو رقم إيصال الماكينة POS" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              )}
              {payMethod !== 'wallet' && (
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">الخزنة المرتبطة</label>
                  <select value={payDrawerId} onChange={(e) => setPayDrawerId(e.target.value)} className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs">
                    {openDrawers.length === 0 && <option value="">لا توجد خزنة مفتوحة (افتح خزنة أولاً)</option>}
                    {openDrawers.map((d) => (
                      <option key={d.id} value={d.id}>{d.shiftLabel} — {d.staffName}</option>
                    ))}
                  </select>
                </div>
              )}
              <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder="ملاحظات" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              {payError && <p className="text-xs text-[#B42318]">{payError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayInv(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" disabled={payBusy} className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white disabled:opacity-60 cursor-pointer">
                  {payBusy ? 'جاري التسجيل...' : 'تأكيد التحصيل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Refund (Management Only) */}
      {refInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تنفيذ استرداد — {refInv.invoiceNo}</h3>
              <button type="button" onClick={() => setRefInv(null)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleRefund} className="mt-4 space-y-3">
              <p className="text-[11px] text-[#4E615C]">
                قاعدة الاسترداد: خلال 30 يوماً من تاريخ الفاتورة وبحد أقصى {formatEgp(computeMaxRefundable(refInv))}.
              </p>
              <select value={refMethod} onChange={(e) => setRefMethod(e.target.value as PaymentMethod)} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs">
                <option value="cash">استرداد نقدي من الخزنة</option>
                <option value="visa">استرداد بنكي / فيزا (تسجيل مرجعي)</option>
              </select>
              <input type="number" min={0.01} step="0.01" value={refAmountEgp} onChange={(e) => setRefAmountEgp(e.target.value)} placeholder="المبلغ المسترد (ج.م)" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums" />
              <textarea rows={2} value={refReason} onChange={(e) => setRefReason(e.target.value)} placeholder="سبب الاسترداد *" className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-xs" />
              {refError && <p className="text-xs text-[#B42318]">{refError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRefInv(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-sm bg-[#912018] px-4 py-2 text-xs font-medium text-white cursor-pointer">تأكيد الاسترداد</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Save Coupon */}
      {cpnOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إضافة كوبون خصم</h3>
              <button type="button" onClick={() => setCpnOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSaveCoupon} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input dir="ltr" value={cpnForm.code} onChange={(e) => setCpnForm({ ...cpnForm, code: e.target.value.toUpperCase() })} placeholder="RAMADAN15" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs uppercase" />
                <input type="date" value={cpnForm.expiryDate} onChange={(e) => setCpnForm({ ...cpnForm, expiryDate: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
              </div>
              <input value={cpnForm.title} onChange={(e) => setCpnForm({ ...cpnForm, title: e.target.value })} placeholder="وصف الكوبون" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              <div className="grid grid-cols-3 gap-2">
                <select value={cpnForm.type} onChange={(e) => setCpnForm({ ...cpnForm, type: e.target.value as 'percent' | 'fixed' })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] bg-white px-2 text-xs">
                  <option value="percent">نسبة %</option>
                  <option value="fixed">ج.م ثابت</option>
                </select>
                <input type="number" min={1} value={cpnForm.value} onChange={(e) => setCpnForm({ ...cpnForm, value: e.target.value })} placeholder="القيمة" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input type="number" min={0} value={cpnForm.maxUses} onChange={(e) => setCpnForm({ ...cpnForm, maxUses: e.target.value })} placeholder="أقصى عدد" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
              </div>
              <input type="number" min={0} value={cpnForm.minEgp} onChange={(e) => setCpnForm({ ...cpnForm, minEgp: e.target.value })} placeholder="الحد الأدنى للفاتورة (ج.م)" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
              {cpnError && <p className="text-xs text-[#B42318]">{cpnError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCpnOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">حفظ الكوبون</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Print Preview (Thermal 80mm / A4) */}
      {printInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-2xl rosa-leaf-card border border-[#E2E7DC] bg-white p-5 shadow-sm max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E7DC] pb-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setPrintMode('thermal')} className={`rosa-leaf-btn px-3 py-1.5 text-xs font-medium cursor-pointer ${printMode === 'thermal' ? 'bg-[#0B3F3A] text-white' : 'bg-[#F1F4F8] text-[#0B3F3A]'}`}>
                  إيصال حراري 80مم
                </button>
                <button type="button" onClick={() => setPrintMode('a4')} className={`rosa-leaf-btn px-3 py-1.5 text-xs font-medium cursor-pointer ${printMode === 'a4' ? 'bg-[#0B3F3A] text-white' : 'bg-[#F1F4F8] text-[#0B3F3A]'}`}>
                  فاتورة A4 رسمية
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3.5 py-1.5 text-xs font-medium text-white cursor-pointer">
                  <Printer className="h-3.5 w-3.5" /> طباعة الآن
                </button>
                <button type="button" onClick={() => setPrintInv(null)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
              </div>
            </div>

            <div className={printMode === 'thermal' ? 'itqan-print-thermal mx-auto w-[78mm] rosa-leaf-sm border border-[#C3CCC0] p-4 text-[11px] space-y-2' : 'itqan-print-a4 rounded-lg border border-[#C3CCC0] p-6 text-xs space-y-4'}>
              <div className="text-center border-b border-dashed border-[#C3CCC0] pb-2">
                <div className="font-bold text-[#0B3F3A]">{settings.centerName}</div>
                <div className="text-[#4E615C]">{branchName(printInv.branchId)}</div>
                {settings.taxId && <div className="text-[10px] text-[#8896AA]">البطاقة الضريبية: {settings.taxId}</div>}
              </div>
              <div className="flex justify-between tabular-nums">
                <span>رقم: <strong>{printInv.invoiceNo}</strong></span>
                <span>{printInv.issueDate}</span>
              </div>
              <div>المريض: <strong>{printInv.patientName}</strong> ({printInv.patientFileNo})</div>
              <table className="w-full border-t border-b border-dashed border-[#C3CCC0] py-2 text-right">
                <thead>
                  <tr className="text-[#4E615C]">
                    <th className="py-1 font-medium">البند</th>
                    <th className="py-1 font-medium">ك</th>
                    <th className="py-1 font-medium text-left">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {printInv.items.map((it, i) => (
                    <tr key={i}>
                      <td className="py-1">{it.description}</td>
                      <td className="py-1">{it.quantity}</td>
                      <td className="py-1 text-left">{formatEgp(it.quantity * it.unitPricePiasters)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="space-y-1 tabular-nums">
                <div className="flex justify-between"><span>الإجمالي قبل الخصم</span><span>{formatEgp(printInv.subtotalPiasters)}</span></div>
                {printInv.discountPiasters > 0 && (
                  <div className="flex justify-between"><span>الخصم {printInv.couponCode ? `(${printInv.couponCode})` : ''}</span><span>-{formatEgp(printInv.discountPiasters)}</span></div>
                )}
                <div className="flex justify-between font-bold border-t border-[#E2E7DC] pt-1"><span>الصافي المطلوب</span><span>{formatEgp(printInv.totalPiasters)}</span></div>
                <div className="flex justify-between"><span>المدفوع</span><span>{formatEgp(printInv.paidPiasters)}</span></div>
                <div className="flex justify-between"><span>المتبقي</span><span>{formatEgp(printInv.remainingPiasters)}</span></div>
              </div>
              {printPayments.length > 0 && (
                <div className="border-t border-dashed border-[#C3CCC0] pt-2 text-[10px] space-y-0.5 tabular-nums">
                  {printPayments.map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>{p.method === 'cash' ? 'كاش' : p.method === 'visa' ? `فيزا ${p.cardRef}` : 'من رصيد المريض'} ({p.paidDate})</span>
                      <span>{formatEgp(p.amountPiasters)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="text-center text-[10px] text-[#8896AA] pt-2">
                شكراً لاختياركم عيادات روزا — نتمنى لكم دوام الصحة والعافية
              </div>
            </div>
          </div>
        </div>
      )}

      {waInv && (() => {
        const patient = activePatients.find((p) => p.id === waInv.patientId);
        if (!patient) return null;
        return (
          <WhatsAppActionModal
            patient={patient}
            initialType="balance"
            branchName={branches.find((b) => b.id === waInv.branchId)?.name}
            remainingPiasters={waInv.remainingPiasters}
            invoiceNo={waInv.invoiceNo}
            onClose={() => setWaInv(null)}
          />
        );
      })()}
    </div>
  );
}
