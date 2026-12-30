import type { AttendanceRecord, Branch, StockBatch, StockItem } from '../types/domain';
import { addDaysYmd } from './clinical';

export type ClinicAlertType = 'late' | 'absent' | 'shortage';

export interface ClinicAlert {
  id: string;
  type: ClinicAlertType;
  branchId: string;
  branchName: string;
  title: string;
  detail: string;
  date: string;
  targetView: 'hr' | 'inventory' | 'reports';
}

export interface ComputeAlertsInput {
  today: string;
  branches: Branch[];
  accessibleBranchIds: string[];
  attendance: AttendanceRecord[];
  stockItems: StockItem[];
  stockBatches: StockBatch[];
  canSeeInventory: boolean;
}

/**
 * Derives live in-app operational notifications for:
 * - Late staff arrivals (last 7 days)
 * - Staff absences (last 7 days)
 * - Stock shortages (available valid quantity <= minStockLevel)
 */
export function computeClinicAlerts(input: ComputeAlertsInput): ClinicAlert[] {
  const { today, branches, accessibleBranchIds, attendance, stockItems, stockBatches, canSeeInventory } =
    input;
  const allowedSet = new Set(accessibleBranchIds);
  const weekAgo = addDaysYmd(today, -6);
  const branchLabel = (id: string) => branches.find((b) => b.id === id)?.name || id;
  const alerts: ClinicAlert[] = [];

  // 1. Late arrivals & Absences (last 7 days)
  const recentAtt = attendance
    .filter((a) => allowedSet.has(a.branchId) && a.date >= weekAgo && a.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const rec of recentAtt) {
    if (rec.status === 'late') {
      alerts.push({
        id: `att_late_${rec.id}`,
        type: 'late',
        branchId: rec.branchId,
        branchName: branchLabel(rec.branchId),
        title: `تأخير: ${rec.staffName}`,
        detail: `${rec.date}${rec.checkInTime ? ` · دخول ${rec.checkInTime}` : ''}`,
        date: rec.date,
        targetView: 'hr',
      });
    } else if (rec.status === 'absent') {
      alerts.push({
        id: `att_abs_${rec.id}`,
        type: 'absent',
        branchId: rec.branchId,
        branchName: branchLabel(rec.branchId),
        title: `غياب: ${rec.staffName}`,
        detail: `${rec.date}${rec.notes ? ` · ${rec.notes}` : ''}`,
        date: rec.date,
        targetView: 'hr',
      });
    }
  }

  // 2. Stock shortages per accessible branch
  if (canSeeInventory) {
    for (const branchId of accessibleBranchIds) {
      const bName = branchLabel(branchId);
      const applicableItems = stockItems.filter(
        (i) => i.isActive && (i.branchId === 'all' || i.branchId === branchId)
      );
      for (const item of applicableItems) {
        const available = stockBatches
          .filter(
            (b) =>
              b.branchId === branchId &&
              b.itemId === item.id &&
              !b.quarantined &&
              b.expiryDate >= today &&
              b.quantity > 0
          )
          .reduce((sum, b) => sum + b.quantity, 0);

        if (available <= item.minStockLevel) {
          alerts.push({
            id: `stk_low_${branchId}_${item.id}`,
            type: 'shortage',
            branchId,
            branchName: bName,
            title: `نقص مخزون: ${item.name}`,
            detail: `المتاح ${available} ${item.unit} (الحد الأدنى ${item.minStockLevel})`,
            date: today,
            targetView: 'inventory',
          });
        }
      }
    }
  }

  return alerts;
}
