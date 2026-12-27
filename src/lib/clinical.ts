import { hashResourceKey } from './scheduling';
import type { PatientPackage } from '../types/domain';

export function computeBmi(weightKg?: number, heightCm?: number): number | null {
  if (!weightKg || !heightCm || heightCm <= 0 || weightKg <= 0) return null;
  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);
  return Math.round(bmi * 10) / 10;
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Math.round(days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysYmd(startYmd: string, endYmd: string): number {
  const [sy, sm, sd] = startYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.max(0, Math.round((endMs - startMs) / 86400000));
}

/** Returns true strictly when batch expiry date is BEFORE today (expired batches must never be dispensed). */
export function isBatchExpired(expiryDate: string, todayYmd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return true;
  return expiryDate < todayYmd;
}

export function canDeductFromPackage(
  pkg: Pick<PatientPackage, 'status' | 'remainingSessions' | 'expiryDate'>,
  todayYmd: string
): { allowed: boolean; reason?: string } {
  if (pkg.status === 'frozen') {
    return { allowed: false, reason: 'الباقة مجمّدة حالياً. يجب إلغاء التجميد قبل خصم جلسة.' };
  }
  if (pkg.status === 'cancelled') {
    return { allowed: false, reason: 'هذه الباقة ملغاة ولا يمكن خصم جلسات منها.' };
  }
  if (pkg.status === 'completed' || pkg.remainingSessions <= 0) {
    return { allowed: false, reason: 'تم استهلاك جميع جلسات هذه الباقة.' };
  }
  if (pkg.status === 'expired' || pkg.expiryDate < todayYmd) {
    return { allowed: false, reason: `انتهت صلاحية الباقة بتاريخ ${pkg.expiryDate}.` };
  }
  return { allowed: true };
}

/** Deterministic Firestore doc ID so the exact same session / appointment can NEVER be deducted twice. */
export function makeDeterministicSessionId(
  patientPackageId: string,
  idempotencyKey: string
): string {
  const cleanKey = idempotencyKey.trim();
  const h = hashResourceKey('patient', patientPackageId, cleanKey);
  return `ses_${h}`;
}

export function computeExtendedExpiryAfterFreeze(
  currentExpiryDate: string,
  freezeStartYmd: string,
  freezeEndYmd: string
): { addedDays: number; newExpiryDate: string } {
  const addedDays = diffDaysYmd(freezeStartYmd, freezeEndYmd);
  return {
    addedDays,
    newExpiryDate: addedDays > 0 ? addDaysYmd(currentExpiryDate, addedDays) : currentExpiryDate,
  };
}
