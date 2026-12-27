import type { StockBatch, StockItem } from '../types/domain';

export const COLD_CHAIN_MIN_C = 2;
export const COLD_CHAIN_MAX_C = 8;

/**
 * Deterministic 16-hex movement ID derived from (batchId, idempotencyKey) using FNV-1a 64-bit mixing.
 * Prevents duplicate auto-deductions when retrying offline or double-clicking.
 */
export function makeDeterministicMovementId(batchId: string, idempotencyKey: string): string {
  const input = `${batchId}::${idempotencyKey}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((h1 << 5) >>> 0);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const hex1 = h1.toString(16).padStart(8, '0');
  const hex2 = h2.toString(16).padStart(8, '0');
  return `mov_${hex1}${hex2}`;
}

export function isStockBatchExpired(expiryDate: string, todayYmd: string): boolean {
  if (!expiryDate) return false;
  return expiryDate < todayYmd;
}

export function daysUntilExpiry(expiryDate: string, todayYmd: string): number | null {
  const expMs = Date.parse(`${expiryDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayYmd}T00:00:00Z`);
  if (!Number.isFinite(expMs) || !Number.isFinite(todayMs)) return null;
  return Math.floor((expMs - todayMs) / 86400000);
}

export function isColdChainTempOutOfRange(
  tempC: number,
  minTempC = COLD_CHAIN_MIN_C,
  maxTempC = COLD_CHAIN_MAX_C
): boolean {
  if (!Number.isFinite(tempC)) return true;
  return tempC < minTempC || tempC > maxTempC;
}

/**
 * Total usable (non-expired, non-quarantined) quantity for a given item in a branch.
 */
export function computeUsableStock(
  itemId: string,
  branchId: string,
  batches: StockBatch[],
  todayYmd: string
): number {
  return batches
    .filter(
      (b) =>
        b.itemId === itemId &&
        b.branchId === branchId &&
        !b.quarantined &&
        !isStockBatchExpired(b.expiryDate, todayYmd) &&
        b.quantity > 0
    )
    .reduce((sum, b) => sum + b.quantity, 0);
}

/**
 * FEFO (First Expired, First Out) selection of usable batches for auto-deduction.
 */
export function pickFefoBatch(
  itemId: string,
  branchId: string,
  requiredQty: number,
  batches: StockBatch[],
  todayYmd: string
): StockBatch | undefined {
  return batches
    .filter(
      (b) =>
        b.itemId === itemId &&
        b.branchId === branchId &&
        !b.quarantined &&
        !isStockBatchExpired(b.expiryDate, todayYmd) &&
        b.quantity >= requiredQty
    )
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
}

export interface LowStockAlert {
  item: StockItem;
  usableQty: number;
  minStockLevel: number;
  deficit: number;
}

export function computeLowStockAlerts(
  items: StockItem[],
  batches: StockBatch[],
  branchId: string,
  todayYmd: string
): LowStockAlert[] {
  const alerts: LowStockAlert[] = [];
  for (const item of items) {
    if (!item.isActive) continue;
    if (item.branchId !== 'all' && item.branchId !== branchId) continue;
    const usableQty = computeUsableStock(item.id, branchId, batches, todayYmd);
    if (usableQty <= item.minStockLevel) {
      alerts.push({
        item,
        usableQty,
        minStockLevel: item.minStockLevel,
        deficit: Math.max(0, item.minStockLevel - usableQty),
      });
    }
  }
  return alerts.sort((a, b) => b.deficit - a.deficit);
}

export function computePurchaseOrderTotal(
  lines: { quantity: number; unitCostPiasters: number }[]
): number {
  return lines.reduce(
    (sum, line) => sum + Math.max(0, Math.round(line.quantity * line.unitCostPiasters)),
    0
  );
}

export function computeCountVariance(systemQty: number, countedQty: number): number {
  return Math.round(countedQty) - Math.round(systemQty);
}

export function canDispenseBatch(
  batch: Pick<StockBatch, 'quantity' | 'expiryDate' | 'quarantined'>,
  requiredQty: number,
  todayYmd: string
): { allowed: boolean; reason?: string } {
  if (requiredQty <= 0) {
    return { allowed: false, reason: 'الكمية المطلوبة يجب أن تكون أكبر من صفر.' };
  }
  if (batch.quarantined) {
    return { allowed: false, reason: 'هذه التشغيلة موقوفة بالحجر ولا يمكن صرفها.' };
  }
  if (isStockBatchExpired(batch.expiryDate, todayYmd)) {
    return {
      allowed: false,
      reason: `ممنوع الصرف: انتهت صلاحية التشغيلة بتاريخ ${batch.expiryDate}.`,
    };
  }
  if (batch.quantity < requiredQty) {
    return {
      allowed: false,
      reason: `الرصيد غير كافٍ في هذه التشغيلة (المتاح: ${batch.quantity}).`,
    };
  }
  return { allowed: true };
}
