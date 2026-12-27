import type { Coupon, InstallmentRecord, Invoice, InvoiceItem } from '../types/domain';

export const MANUAL_DISCOUNT_APPROVAL_PCT = 10; // Manual discounts > 10% (or entered by reception) require manager approval

export interface InvoiceTotals {
  subtotalPiasters: number;
  discountPiasters: number;
  totalPiasters: number;
  effectiveDiscountPct: number;
}

export function computeInvoiceTotals(
  items: Pick<InvoiceItem, 'quantity' | 'unitPricePiasters'>[],
  discountType: 'none' | 'fixed' | 'percent',
  discountValue: number
): InvoiceTotals {
  const subtotalPiasters = items.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.quantity * item.unitPricePiasters)),
    0
  );
  let discountPiasters = 0;
  if (discountType === 'fixed' && Number.isFinite(discountValue) && discountValue > 0) {
    discountPiasters = Math.min(subtotalPiasters, Math.round(discountValue));
  } else if (discountType === 'percent' && Number.isFinite(discountValue) && discountValue > 0) {
    const clampedPct = Math.min(100, Math.max(0, discountValue));
    discountPiasters = Math.round((subtotalPiasters * clampedPct) / 100);
  }
  const totalPiasters = Math.max(0, subtotalPiasters - discountPiasters);
  const effectiveDiscountPct =
    subtotalPiasters > 0 ? Math.round((discountPiasters / subtotalPiasters) * 1000) / 10 : 0;
  return { subtotalPiasters, discountPiasters, totalPiasters, effectiveDiscountPct };
}

export function evaluateCoupon(
  coupon: Coupon | undefined,
  subtotalPiasters: number,
  todayYmd: string
): { valid: boolean; discountPiasters: number; reason?: string } {
  if (!coupon) {
    return { valid: false, discountPiasters: 0, reason: 'كود الكوبون غير موجود.' };
  }
  if (!coupon.isActive) {
    return { valid: false, discountPiasters: 0, reason: 'هذا الكوبون غير نشط حالياً.' };
  }
  if (coupon.expiryDate && coupon.expiryDate < todayYmd) {
    return { valid: false, discountPiasters: 0, reason: `انتهت صلاحية الكوبون بتاريخ ${coupon.expiryDate}.` };
  }
  if (coupon.maxUses > 0 && coupon.usedCount >= coupon.maxUses) {
    return { valid: false, discountPiasters: 0, reason: 'تم استنفاد الحد الأقصى لاستخدام هذا الكوبون.' };
  }
  if (subtotalPiasters < coupon.minInvoicePiasters) {
    return { valid: false, discountPiasters: 0, reason: 'قيمة الفاتورة أقل من الحد الأدنى لتطبيق هذا الكوبون.' };
  }
  const discountPiasters =
    coupon.type === 'percent'
      ? Math.round((subtotalPiasters * Math.min(100, Math.max(0, coupon.value))) / 100)
      : Math.min(subtotalPiasters, Math.max(0, Math.round(coupon.value)));
  return { valid: true, discountPiasters };
}

export function needsDiscountApproval(
  role: string,
  hasCoupon: boolean,
  effectiveDiscountPct: number,
  discountPiasters: number
): boolean {
  if (discountPiasters <= 0 || hasCoupon) return false;
  if (role === 'system_admin' || role === 'branch_manager') return false;
  return effectiveDiscountPct > MANUAL_DISCOUNT_APPROVAL_PCT || discountPiasters > 0;
}

export function computeMaxRefundable(
  inv: Pick<Invoice, 'paidPiasters' | 'refundedPiasters'>
): number {
  return Math.max(0, (inv.paidPiasters || 0) - (inv.refundedPiasters || 0));
}

export function validateRefundRule(
  inv: Pick<Invoice, 'status' | 'paidPiasters' | 'refundedPiasters' | 'issueDate'>,
  amountPiasters: number,
  todayYmd: string,
  maxWindowDays = 30
): { allowed: boolean; maxRefundable: number; reason?: string } {
  const maxRefundable = computeMaxRefundable(inv);
  if (inv.status === 'cancelled') {
    return { allowed: false, maxRefundable, reason: 'لا يمكن الاسترداد من فاتورة ملغاة.' };
  }
  if (!Number.isInteger(amountPiasters) || amountPiasters <= 0) {
    return { allowed: false, maxRefundable, reason: 'أدخل مبلغ استرداد صحيح أكبر من صفر.' };
  }
  if (amountPiasters > maxRefundable) {
    return { allowed: false, maxRefundable, reason: 'مبلغ الاسترداد يتجاوز المبلغ المدفوع المتبقي القابل للاسترداد.' };
  }
  const issueMs = Date.parse(`${inv.issueDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayYmd}T00:00:00Z`);
  if (Number.isFinite(issueMs) && Number.isFinite(todayMs)) {
    const days = Math.floor((todayMs - issueMs) / 86400000);
    if (days > maxWindowDays) {
      return {
        allowed: false,
        maxRefundable,
        reason: `تجاوزت الفاتورة مدة الاسترداد المسموح بها (${maxWindowDays} يوماً).`,
      };
    }
  }
  return { allowed: true, maxRefundable };
}

export function buildInstallmentAmounts(remainingPiasters: number, count: number): number[] {
  const n = Math.max(1, Math.min(24, Math.floor(count)));
  const total = Math.max(0, Math.round(remainingPiasters));
  const base = Math.floor(total / n);
  const remainder = total - base * n;
  return Array.from({ length: n }, (_, idx) => (idx === n - 1 ? base + remainder : base));
}

export function resolveInstallmentStatus(
  inst: Pick<InstallmentRecord, 'status' | 'dueDate' | 'amountPiasters' | 'paidPiasters'>,
  todayYmd: string
): InstallmentRecord['status'] {
  if (inst.status === 'cancelled') return 'cancelled';
  if (inst.paidPiasters >= inst.amountPiasters && inst.amountPiasters > 0) return 'paid';
  if (inst.dueDate < todayYmd) return 'overdue';
  if (inst.paidPiasters > 0) return 'partial';
  return 'pending';
}

export function computeExpectedDrawerCash(params: {
  openingCashPiasters: number;
  cashPaymentsPiasters: number;
  cashRefundsPiasters: number;
  cashExpensesPiasters: number;
}): number {
  return (
    Math.round(params.openingCashPiasters) +
    Math.round(params.cashPaymentsPiasters) -
    Math.round(params.cashRefundsPiasters) -
    Math.round(params.cashExpensesPiasters)
  );
}

export function computeCommissionPiasters(baseRevenuePiasters: number, ratePct: number): number {
  if (!Number.isFinite(baseRevenuePiasters) || !Number.isFinite(ratePct)) return 0;
  const clampedRate = Math.max(0, Math.min(100, ratePct));
  return Math.round((Math.max(0, baseRevenuePiasters) * clampedRate) / 100);
}
