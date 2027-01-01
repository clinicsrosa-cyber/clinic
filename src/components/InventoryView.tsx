import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  Plus,
  ShieldBan,
  Snowflake,
  Truck,
  X,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { egpToPiasters, formatEgp } from '../lib/money';
import {
  COLD_CHAIN_MAX_C,
  COLD_CHAIN_MIN_C,
  computeLowStockAlerts,
  computeUsableStock,
  daysUntilExpiry,
  isStockBatchExpired,
} from '../lib/inventory';
import { getRoleMeta } from '../lib/rbac';
import { todayYmd } from '../lib/seedData';
import type {
  PurchaseOrderLine,
  StockCategory,
  StockMovementType,
} from '../types/domain';
import {
  fridgeLogSchema,
  stockBatchSchema,
  stockCountSchema,
  stockItemSchema,
  stockTransferSchema,
  supplierSchema,
} from '../lib/validation';

type InvTab = 'items' | 'batches' | 'cold' | 'movements' | 'purchases' | 'transfers';

const CATEGORY_LABEL: Record<StockCategory, string> = {
  injectable: 'حقن ومستحضرات',
  consumable: 'مستهلكات طبية',
  topical: 'جل وموضعي',
  supplement: 'مكملات',
  spare_part: 'قطع غيار',
  other: 'أخرى',
};

const MOV_LABEL: Record<StockMovementType, string> = {
  purchase_in: 'وارد شراء',
  manual_in: 'إضافة يدوية',
  dispense: 'صرف مباشر',
  auto_deduct: 'خصم تلقائي (جلسة)',
  transfer_out: 'تحويل صادر',
  transfer_in: 'تحويل وارد',
  count_adjust: 'تسوية جرد',
  expired_dispose: 'إعدام منتهي',
  damage: 'تالف',
};

export function InventoryView({ initialTab = 'items' }: { initialTab?: InvTab } = {}) {
  const {
    session,
    activeBranchId,
    branches,
    stockItems,
    stockBatches,
    stockMovements,
    fridgeLogs,
    suppliers,
    purchases,
    transfers,
    stockCounts,
    saveStockItem,
    addStockBatch,
    quarantineStockBatch,
    dispenseStockBatch,
    autoDeductForServiceCategory,
    logFridgeTemp,
    saveSupplier,
    createPurchaseOrder,
    receivePurchaseOrder,
    createStockTransfer,
    receiveStockTransfer,
    recordStockCount,
    approveStockCount,
    showToast,
  } = useItqan();

  const [tab, setTab] = useState<InvTab>(initialTab);
  const today = todayYmd();
  const canManage = session ? getRoleMeta(session.role).canAccessInventory : false;

  // Modals
  const [itemModal, setItemModal] = useState(false);
  const [batchModal, setBatchModal] = useState(false);
  const [dispenseBatchId, setDispenseBatchId] = useState<string | null>(null);
  const [fridgeModal, setFridgeModal] = useState(false);
  const [supplierModal, setSupplierModal] = useState(false);
  const [poModal, setPoModal] = useState(false);
  const [transferModal, setTransferModal] = useState(false);
  const [countModal, setCountModal] = useState(false);

  // Forms
  const [itemForm, setItemForm] = useState({
    branchId: 'all',
    sku: '',
    name: '',
    category: 'consumable' as StockCategory,
    unit: 'قطعة',
    minStockLevel: 5,
    unitCostEgp: '0',
    requiresColdChain: false,
    linkedServiceCategory: '' as '' | 'nutrition' | 'physio' | 'devices',
    autoDeductPerSession: 0,
    notes: '',
  });
  const [batchForm, setBatchForm] = useState({
    itemId: '',
    batchNumber: '',
    expiryDate: today,
    quantity: 10,
    unitCostEgp: '0',
    supplierName: '',
    storageLocation: '',
    receivedDate: today,
  });
  const [dispenseForm, setDispenseForm] = useState({
    quantity: 1,
    movementType: 'dispense' as StockMovementType,
    reason: '',
  });
  const [fridgeForm, setFridgeForm] = useState({
    fridgeName: 'ثلاجة الأدوية 1',
    tempC: '4.5',
    minTempC: String(COLD_CHAIN_MIN_C),
    maxTempC: String(COLD_CHAIN_MAX_C),
    logDate: today,
    logTime: '09:30',
    actionTaken: '',
  });
  const [supplierForm, setSupplierForm] = useState({
    branchId: 'all',
    name: '',
    contactName: '',
    phone: '',
    email: '',
    taxId: '',
    paymentTerms: 'نقدي عند الاستلام',
    suppliedCategories: '',
    notes: '',
  });
  const [poForm, setPoForm] = useState({
    supplierId: '',
    itemId: '',
    quantity: 10,
    unitCostEgp: '0',
    batchNumber: '',
    expiryDate: today,
    storageLocation: 'المخزن الرئيسي',
    invoiceRef: '',
    notes: '',
  });
  const [transferForm, setTransferForm] = useState({
    toBranchId: '',
    batchId: '',
    quantity: 1,
    notes: '',
  });
  const [countForm, setCountForm] = useState({
    batchId: '',
    countDate: today,
    countedQty: 0,
    reason: '',
  });

  const branchBatches = useMemo(
    () =>
      stockBatches
        .filter((b) => b.branchId === activeBranchId)
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)),
    [stockBatches, activeBranchId]
  );

  const branchMovements = useMemo(
    () => stockMovements.filter((m) => m.branchId === activeBranchId),
    [stockMovements, activeBranchId]
  );

  const branchFridgeLogs = useMemo(
    () => fridgeLogs.filter((l) => l.branchId === activeBranchId),
    [fridgeLogs, activeBranchId]
  );

  const branchPurchases = useMemo(
    () => purchases.filter((p) => p.branchId === activeBranchId),
    [purchases, activeBranchId]
  );

  const branchTransfers = useMemo(
    () =>
      transfers.filter(
        (t) => t.fromBranchId === activeBranchId || t.toBranchId === activeBranchId
      ),
    [transfers, activeBranchId]
  );

  const branchCounts = useMemo(
    () => stockCounts.filter((c) => c.branchId === activeBranchId),
    [stockCounts, activeBranchId]
  );

  const visibleItems = useMemo(
    () => stockItems.filter((i) => i.branchId === 'all' || i.branchId === activeBranchId),
    [stockItems, activeBranchId]
  );

  const lowAlerts = useMemo(
    () => computeLowStockAlerts(stockItems, stockBatches, activeBranchId, today),
    [stockItems, stockBatches, activeBranchId, today]
  );

  const expiringSoonCount = useMemo(
    () =>
      branchBatches.filter((b) => {
        if (b.quantity <= 0 || b.quarantined) return false;
        const d = daysUntilExpiry(b.expiryDate, today);
        return d !== null && d >= 0 && d <= 30;
      }).length,
    [branchBatches, today]
  );

  const outOfRangeLogsCount = useMemo(
    () => branchFridgeLogs.filter((l) => l.isOutOfRange).length,
    [branchFridgeLogs]
  );

  const activeBranchName =
    branches.find((b) => b.id === activeBranchId)?.name || activeBranchId;

  const submitItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockItemSchema.safeParse({
      ...itemForm,
      unitCostPiasters: egpToPiasters(Number(itemForm.unitCostEgp) || 0),
    });
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'تحقق من بيانات الصنف.', 'error');
      return;
    }
    try {
      await saveStockItem({
        ...parsed.data,
        minTempC: parsed.data.requiresColdChain ? COLD_CHAIN_MIN_C : undefined,
        maxTempC: parsed.data.requiresColdChain ? COLD_CHAIN_MAX_C : undefined,
      });
      setItemModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الصنف.', 'error');
    }
  };

  const submitBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockBatchSchema.safeParse({
      ...batchForm,
      unitCostPiasters: egpToPiasters(Number(batchForm.unitCostEgp) || 0),
    });
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'تحقق من بيانات التشغيلة.', 'error');
      return;
    }
    try {
      await addStockBatch(parsed.data);
      setBatchModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إضافة التشغيلة.', 'error');
    }
  };

  const submitDispense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispenseBatchId) return;
    if (!dispenseForm.reason.trim()) {
      showToast('اكتب سبب الصرف أو الإعدام.', 'error');
      return;
    }
    try {
      await dispenseStockBatch({
        batchId: dispenseBatchId,
        quantity: Number(dispenseForm.quantity),
        movementType: dispenseForm.movementType,
        reason: dispenseForm.reason,
      });
      setDispenseBatchId(null);
      setDispenseForm({ quantity: 1, movementType: 'dispense', reason: '' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تنفيذ الصرف.', 'error');
    }
  };

  const submitFridge = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = fridgeLogSchema.safeParse({
      ...fridgeForm,
      tempC: Number(fridgeForm.tempC),
      minTempC: Number(fridgeForm.minTempC),
      maxTempC: Number(fridgeForm.maxTempC),
    });
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'تحقق من قراءة الحرارة.', 'error');
      return;
    }
    try {
      await logFridgeTemp(parsed.data);
      setFridgeModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ القراءة.', 'error');
    }
  };

  const submitSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = supplierSchema.safeParse(supplierForm);
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'تحقق من بيانات المورد.', 'error');
      return;
    }
    try {
      await saveSupplier(parsed.data);
      setSupplierModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ المورد.', 'error');
    }
  };

  const submitPo = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = stockItems.find((i) => i.id === poForm.itemId);
    if (!item || !poForm.supplierId || !poForm.batchNumber.trim()) {
      showToast('أكمل المورد والصنف ورقم التشغيلة المتوقع.', 'error');
      return;
    }
    const line: PurchaseOrderLine = {
      itemId: item.id,
      itemName: item.name,
      quantity: Math.max(1, Number(poForm.quantity)),
      unitCostPiasters: poForm.unitCostEgp.trim()
        ? egpToPiasters(Number(poForm.unitCostEgp) || 0)
        : item.unitCostPiasters,
      batchNumber: poForm.batchNumber.trim(),
      expiryDate: poForm.expiryDate,
      storageLocation: poForm.storageLocation.trim() || 'المخزن الرئيسي',
    };
    try {
      await createPurchaseOrder({
        supplierId: poForm.supplierId,
        orderDate: today,
        lines: [line],
        invoiceRef: poForm.invoiceRef,
        notes: poForm.notes,
      });
      setPoModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إنشاء أمر الشراء.', 'error');
    }
  };

  const submitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockTransferSchema.safeParse(transferForm);
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'تحقق من بيانات التحويل.', 'error');
      return;
    }
    try {
      await createStockTransfer(parsed.data);
      setTransferModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إنشاء التحويل.', 'error');
    }
  };

  const submitCount = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = stockCountSchema.safeParse(countForm);
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'تحقق من بيانات الجرد.', 'error');
      return;
    }
    try {
      await recordStockCount(parsed.data);
      setCountModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تسجيل الجرد.', 'error');
    }
  };

  const tabs: { key: InvTab; label: string; icon: typeof Boxes }[] = [
    { key: 'items', label: 'الأصناف والحد الأدنى', icon: Boxes },
    { key: 'batches', label: 'التشغيلات والصلاحية', icon: ShieldBan },
    { key: 'cold', label: 'الحفظ المبرد', icon: Snowflake },
    { key: 'movements', label: 'حركة المخزن', icon: ClipboardCheck },
    ...(canManage
      ? [
          { key: 'purchases' as InvTab, label: 'الموردون والمشتريات', icon: Truck },
          { key: 'transfers' as InvTab, label: 'التحويلات والجرد', icon: ArrowLeftRight },
        ]
      : []),
  ];

  const selectedBatchForDispense = dispenseBatchId
    ? stockBatches.find((b) => b.id === dispenseBatchId)
    : undefined;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B3F3A]">إدارة المخازن وسلسلة التبريد</h1>
          <p className="mt-0.5 text-xs text-[#4E615C]">
            {activeBranchName} · تتبع التشغيلات، الصلاحية، المبردات، الخصم التلقائي، المشتريات، والتحويلات.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setItemForm((f) => ({ ...f, branchId: 'all' }));
                setItemModal(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-medium text-[#0B3F3A] hover:bg-[#F5F7FA] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              صنف جديد
            </button>
            <button
              type="button"
              onClick={() => {
                setBatchForm((f) => ({ ...f, itemId: visibleItems[0]?.id || '' }));
                setBatchModal(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 text-xs font-medium text-white hover:bg-[#19655D] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              إضافة تشغيلة
            </button>
          </div>
        )}
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs text-[#4E615C]">أصناف مسجلة</div>
          <div className="mt-1 text-2xl font-bold text-[#0B3F3A] tabular-nums">{visibleItems.length}</div>
        </div>
        <div className={`rosa-leaf-card border p-4 ${lowAlerts.length > 0 ? 'border-[#F2DFC4] bg-[#FFFBF5]' : 'border-[#E2E7DC] bg-white'}`}>
          <div className="flex items-center gap-1.5 text-xs text-[#8F492C]">
            {lowAlerts.length > 0 && <AlertTriangle className="h-3.5 w-3.5" />}
            تنبيهات حد أدنى
          </div>
          <div className="mt-1 text-2xl font-bold text-[#8F492C] tabular-nums">{lowAlerts.length}</div>
        </div>
        <div className={`rosa-leaf-card border p-4 ${expiringSoonCount > 0 ? 'border-[#F2DFC4] bg-[#FFFBF5]' : 'border-[#E2E7DC] bg-white'}`}>
          <div className="text-xs text-[#4E615C]">تنتهي خلال 30 يوماً</div>
          <div className="mt-1 text-2xl font-bold text-[#0B3F3A] tabular-nums">{expiringSoonCount}</div>
        </div>
        <div className={`rosa-leaf-card border p-4 ${outOfRangeLogsCount > 0 ? 'border-[#F2C9C5] bg-[#FDF3F2]' : 'border-[#E2E7DC] bg-white'}`}>
          <div className="text-xs text-[#4E615C]">إنذارات حرارة مبرد</div>
          <div className={`mt-1 text-2xl font-bold tabular-nums ${outOfRangeLogsCount > 0 ? 'text-[#912018]' : 'text-[#0B3F3A]'}`}>
            {outOfRangeLogsCount}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-[#E2E7DC]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#0B3F3A] text-[#0B3F3A]'
                  : 'border-transparent text-[#4E615C] hover:text-[#0B3F3A]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Items & Min Stock */}
      {tab === 'items' && (
        <div className="space-y-4">
          {lowAlerts.length > 0 && (
            <div className="rounded-xl border border-[#F2DFC4] bg-[#FFFBF5] p-3.5 text-xs text-[#8F492C]">
              <div className="font-semibold">تنبيه الحد الأدنى بالفرع:</div>
              <div className="mt-1 space-y-1">
                {lowAlerts.map((a) => (
                  <div key={a.item.id} className="tabular-nums">
                    • {a.item.name}: المتاح الصالح <strong>{a.usableQty}</strong> {a.item.unit} (الحد الأدنى {a.minStockLevel})
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                <tr>
                  <th className="px-4 py-3 font-medium">الكود</th>
                  <th className="px-4 py-3 font-medium">الصنف</th>
                  <th className="px-4 py-3 font-medium">التصنيف</th>
                  <th className="px-4 py-3 font-medium">الرصيد الصالح</th>
                  <th className="px-4 py-3 font-medium">الحد الأدنى</th>
                  <th className="px-4 py-3 font-medium">خصم تلقائي</th>
                  <th className="px-4 py-3 font-medium">تكلفة الوحدة</th>
                  <th className="px-4 py-3 font-medium">التخزين</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5]">
                {visibleItems.map((item) => {
                  const usable = computeUsableStock(item.id, activeBranchId, stockBatches, today);
                  const low = usable <= item.minStockLevel;
                  return (
                    <tr key={item.id} className="hover:bg-[#F8F9F4]">
                      <td className="px-4 py-3 font-mono text-[11px] text-[#4E615C]">{item.sku}</td>
                      <td className="px-4 py-3 font-medium text-[#0B3F3A]">{item.name}</td>
                      <td className="px-4 py-3 text-[#4E615C]">{CATEGORY_LABEL[item.category]}</td>
                      <td className={`px-4 py-3 font-semibold tabular-nums ${low ? 'text-[#912018]' : 'text-[#0B3F3A]'}`}>
                        {usable} {item.unit}
                      </td>
                      <td className="px-4 py-3 text-[#4E615C] tabular-nums">{item.minStockLevel}</td>
                      <td className="px-4 py-3 text-[#4E615C]">
                        {item.autoDeductPerSession && item.linkedServiceCategory
                          ? `${item.autoDeductPerSession} لكل جلسة ${item.linkedServiceCategory === 'devices' ? 'أجهزة' : item.linkedServiceCategory === 'physio' ? 'علاج طبيعي' : 'تغذية'}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-[#0B3F3A] tabular-nums">{formatEgp(item.unitCostPiasters)}</td>
                      <td className="px-4 py-3 text-[#4E615C]">
                        {item.requiresColdChain ? (
                          <span className="inline-flex items-center gap-1 text-[#0D5B66]">
                            <Snowflake className="h-3 w-3" />
                            مبرد 2–8°C
                          </span>
                        ) : (
                          'عادي'
                        )}
                      </td>
                    </tr>
                  );
                })}
                {visibleItems.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#8896AA]">
                      لا توجد أصناف مسجلة بعد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Batches & Expiry */}
      {tab === 'batches' && (
        <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
              <tr>
                <th className="px-4 py-3 font-medium">الصنف</th>
                <th className="px-4 py-3 font-medium">رقم التشغيلة</th>
                <th className="px-4 py-3 font-medium">الصلاحية</th>
                <th className="px-4 py-3 font-medium">الرصيد</th>
                <th className="px-4 py-3 font-medium">الموقع</th>
                <th className="px-4 py-3 font-medium">الحالة</th>
                <th className="px-4 py-3 font-medium">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5]">
              {branchBatches.map((b) => {
                const expired = isStockBatchExpired(b.expiryDate, today);
                const remDays = daysUntilExpiry(b.expiryDate, today);
                const soon = !expired && remDays !== null && remDays <= 30;
                return (
                  <tr key={b.id} className={expired || b.quarantined ? 'bg-[#FDF3F2]/50' : 'hover:bg-[#F8F9F4]'}>
                    <td className="px-4 py-3 font-medium text-[#0B3F3A]">{b.itemName}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#4E615C]">{b.batchNumber}</td>
                    <td className={`px-4 py-3 tabular-nums ${expired ? 'font-semibold text-[#912018]' : soon ? 'font-semibold text-[#8F492C]' : 'text-[#4E615C]'}`}>
                      {b.expiryDate}
                      {expired ? ' (منتهي)' : soon ? ` (${remDays} يوم)` : ''}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0B3F3A] tabular-nums">
                      {b.quantity} / {b.initialQuantity}
                    </td>
                    <td className="px-4 py-3 text-[#4E615C]">{b.storageLocation}</td>
                    <td className="px-4 py-3">
                      {expired ? (
                        <span className="text-[#912018] font-medium">منتهية — محظورة</span>
                      ) : b.quarantined ? (
                        <span className="text-[#912018] font-medium">معزولة</span>
                      ) : (
                        <span className="text-[#0B3F3A] font-medium">صالحة</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {b.quantity > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setDispenseBatchId(b.id);
                              setDispenseForm({
                                quantity: 1,
                                movementType: expired || b.quarantined ? 'expired_dispose' : 'dispense',
                                reason: expired ? 'إعدام تشغيلة منتهية الصلاحية' : '',
                              });
                            }}
                            className="text-[#0B3F3A] hover:underline font-medium cursor-pointer"
                          >
                            {expired || b.quarantined ? 'إعدام' : 'صرف'}
                          </button>
                        )}
                        {canManage && !expired && (
                          <button
                            type="button"
                            onClick={() =>
                              void quarantineStockBatch(
                                b.id,
                                !b.quarantined,
                                b.quarantined ? '' : 'عزل للمراجعة والجودة'
                              )
                            }
                            className="text-[#8F492C] hover:underline font-medium cursor-pointer"
                          >
                            {b.quarantined ? 'رفع العزل' : 'عزل'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {branchBatches.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#8896AA]">
                    لا توجد تشغيلات في هذا الفرع.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Cold-Chain Logs */}
      {tab === 'cold' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#4E615C]">
              سجل درجات حرارة المبردات غير قابل للتعديل أو الحذف (نطاق الأمان القياسي: 2–8°C).
            </p>
            <button
              type="button"
              onClick={() => setFridgeModal(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              تسجيل قراءة
            </button>
          </div>

          <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                <tr>
                  <th className="px-4 py-3 font-medium">الثلاجة</th>
                  <th className="px-4 py-3 font-medium">التاريخ والوقت</th>
                  <th className="px-4 py-3 font-medium">الحرارة</th>
                  <th className="px-4 py-3 font-medium">النطاق</th>
                  <th className="px-4 py-3 font-medium">الحالة</th>
                  <th className="px-4 py-3 font-medium">الإجراء المتخذ</th>
                  <th className="px-4 py-3 font-medium">المسجل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5]">
                {branchFridgeLogs.map((l) => (
                  <tr key={l.id} className={l.isOutOfRange ? 'bg-[#FDF3F2]/60' : 'hover:bg-[#F8F9F4]'}>
                    <td className="px-4 py-3 font-medium text-[#0B3F3A]">{l.fridgeName}</td>
                    <td className="px-4 py-3 text-[#4E615C] tabular-nums">{l.logDate} · {l.logTime}</td>
                    <td className={`px-4 py-3 font-bold tabular-nums ${l.isOutOfRange ? 'text-[#912018]' : 'text-[#0B3F3A]'}`}>
                      {l.tempC}°C
                    </td>
                    <td className="px-4 py-3 text-[#4E615C] tabular-nums">{l.minTempC}–{l.maxTempC}°C</td>
                    <td className="px-4 py-3 font-medium">
                      {l.isOutOfRange ? (
                        <span className="text-[#912018]">خارج النطاق!</span>
                      ) : (
                        <span className="text-[#0B3F3A]">طبيعي</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#4E615C]">{l.actionTaken || '—'}</td>
                    <td className="px-4 py-3 text-[#4E615C]">{l.recordedByName}</td>
                  </tr>
                ))}
                {branchFridgeLogs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#8896AA]">
                      لا توجد قراءات مسجلة بعد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Movements Ledger */}
      {tab === 'movements' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rosa-leaf-card border border-[#E2E7DC] bg-white p-3.5 text-xs">
            <span className="text-[#4E615C]">
              دفتر حركة المخزن غير قابل للتعديل أو الحذف. الخصم التلقائي يستخدم FEFO (الأقرب انتهاءً أولاً) ومعرّفاً حتمياً يمنع التكرار.
            </span>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  void autoDeductForServiceCategory({
                    serviceCategory: 'devices',
                    idempotencyKey: `manual_test_${Date.now()}`,
                    refId: 'test-session',
                    reason: 'خصم تلقائي تجريبي لمستهلكات جلسة أجهزة',
                  }).then((cnt) => {
                    if (cnt === 0) showToast('لا توجد أصناف مرتبطة أو رصيد متاح للخصم التلقائي.', 'info');
                  });
                }}
                className="rosa-leaf-sm border border-[#C6D9D3] bg-[#E7F0EC] px-3 py-1.5 text-xs font-medium text-[#0B3F3A] cursor-pointer"
              >
                تجربة خصم تلقائي لجلسة أجهزة
              </button>
            )}
          </div>

          <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                <tr>
                  <th className="px-4 py-3 font-medium">التاريخ</th>
                  <th className="px-4 py-3 font-medium">النوع</th>
                  <th className="px-4 py-3 font-medium">الصنف</th>
                  <th className="px-4 py-3 font-medium">التشغيلة</th>
                  <th className="px-4 py-3 font-medium">الكمية</th>
                  <th className="px-4 py-3 font-medium">السبب</th>
                  <th className="px-4 py-3 font-medium">بواسطة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5]">
                {branchMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8F9F4]">
                    <td className="px-4 py-3 text-[#4E615C] tabular-nums">{m.movementDate}</td>
                    <td className="px-4 py-3 font-medium text-[#0B3F3A]">{MOV_LABEL[m.movementType]}</td>
                    <td className="px-4 py-3 text-[#0B3F3A]">{m.itemName}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#4E615C]">{m.batchNumber}</td>
                    <td className={`px-4 py-3 font-bold tabular-nums ${m.qtyDelta > 0 ? 'text-[#0B3F3A]' : 'text-[#912018]'}`}>
                      {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                    </td>
                    <td className="px-4 py-3 text-[#4E615C]">{m.reason}</td>
                    <td className="px-4 py-3 text-[#4E615C]">{m.performedByName}</td>
                  </tr>
                ))}
                {branchMovements.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#8896AA]">
                      لا توجد حركات مسجلة بعد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Suppliers & Purchase Orders */}
      {tab === 'purchases' && canManage && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0B3F3A]">أوامر الشراء</h2>
              <button
                type="button"
                onClick={() => {
                  setPoForm((f) => ({
                    ...f,
                    supplierId: suppliers[0]?.id || '',
                    itemId: visibleItems[0]?.id || '',
                  }));
                  setPoModal(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                أمر شراء جديد
              </button>
            </div>
            <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                  <tr>
                    <th className="px-4 py-3 font-medium">الرقم</th>
                    <th className="px-4 py-3 font-medium">المورد</th>
                    <th className="px-4 py-3 font-medium">التاريخ</th>
                    <th className="px-4 py-3 font-medium">الإجمالي</th>
                    <th className="px-4 py-3 font-medium">الحالة</th>
                    <th className="px-4 py-3 font-medium">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {branchPurchases.map((po) => (
                    <tr key={po.id} className="hover:bg-[#F8F9F4]">
                      <td className="px-4 py-3 font-mono text-[11px] font-semibold text-[#0B3F3A]">{po.poNumber}</td>
                      <td className="px-4 py-3 text-[#0B3F3A]">{po.supplierName}</td>
                      <td className="px-4 py-3 text-[#4E615C] tabular-nums">{po.orderDate}</td>
                      <td className="px-4 py-3 font-semibold text-[#0B3F3A] tabular-nums">{formatEgp(po.totalPiasters)}</td>
                      <td className="px-4 py-3 text-[#4E615C]">
                        {po.status === 'received' ? 'مستلم بالمخزن' : po.status === 'ordered' ? 'قيد التوريد' : po.status}
                      </td>
                      <td className="px-4 py-3">
                        {po.status === 'ordered' ? (
                          <button
                            type="button"
                            onClick={() => void receivePurchaseOrder(po.id, today)}
                            className="font-semibold text-[#0B3F3A] hover:underline cursor-pointer"
                          >
                            تأكيد الاستلام
                          </button>
                        ) : (
                          <span className="text-[#8896AA]">{po.receivedDate || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0B3F3A]">الموردون</h2>
              <button
                type="button"
                onClick={() => setSupplierModal(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-medium text-[#0B3F3A] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة مورد
              </button>
            </div>
            <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                  <tr>
                    <th className="px-4 py-3 font-medium">المورد</th>
                    <th className="px-4 py-3 font-medium">مسؤول التواصل</th>
                    <th className="px-4 py-3 font-medium">الهاتف</th>
                    <th className="px-4 py-3 font-medium">شروط السداد</th>
                    <th className="px-4 py-3 font-medium">التصنيف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F8F9F4]">
                      <td className="px-4 py-3 font-medium text-[#0B3F3A]">{s.name}</td>
                      <td className="px-4 py-3 text-[#4E615C]">{s.contactName || '—'}</td>
                      <td className="px-4 py-3 text-[#4E615C]" dir="ltr">{s.phone}</td>
                      <td className="px-4 py-3 text-[#4E615C]">{s.paymentTerms || '—'}</td>
                      <td className="px-4 py-3 text-[#4E615C]">{s.suppliedCategories || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Tab 6: Transfers & Physical Counts */}
      {tab === 'transfers' && canManage && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0B3F3A]">التحويلات بين الفروع</h2>
              <button
                type="button"
                onClick={() => {
                  const firstOther = branches.find((b) => b.id !== activeBranchId);
                  const firstUsable = branchBatches.find((b) => !b.quarantined && !isStockBatchExpired(b.expiryDate, today) && b.quantity > 0);
                  setTransferForm({
                    toBranchId: firstOther?.id || '',
                    batchId: firstUsable?.id || '',
                    quantity: 1,
                    notes: '',
                  });
                  setTransferModal(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                تحويل بين فروع
              </button>
            </div>
            <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                  <tr>
                    <th className="px-4 py-3 font-medium">من</th>
                    <th className="px-4 py-3 font-medium">إلى</th>
                    <th className="px-4 py-3 font-medium">الصنف والتشغيلة</th>
                    <th className="px-4 py-3 font-medium">الكمية</th>
                    <th className="px-4 py-3 font-medium">الحالة</th>
                    <th className="px-4 py-3 font-medium">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {branchTransfers.map((tr) => (
                    <tr key={tr.id} className="hover:bg-[#F8F9F4]">
                      <td className="px-4 py-3 text-[#0B3F3A]">{tr.fromBranchName}</td>
                      <td className="px-4 py-3 text-[#0B3F3A]">{tr.toBranchName}</td>
                      <td className="px-4 py-3 text-[#4E615C]">
                        {tr.itemName} <span className="font-mono text-[11px]">({tr.batchNumber})</span>
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-[#0B3F3A]">{tr.quantity}</td>
                      <td className="px-4 py-3 text-[#4E615C]">
                        {tr.status === 'received' ? 'تم الاستلام' : tr.status === 'in_transit' ? 'في الطريق' : tr.status}
                      </td>
                      <td className="px-4 py-3">
                        {tr.status === 'in_transit' ? (
                          <button
                            type="button"
                            onClick={() => void receiveStockTransfer(tr.id)}
                            className="font-semibold text-[#0B3F3A] hover:underline cursor-pointer"
                          >
                            استلام التحويل
                          </button>
                        ) : (
                          <span className="text-[#8896AA]">{tr.receivedDate || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {branchTransfers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-[#8896AA]">
                        لا توجد تحويلات مرتبطة بهذا الفرع.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0B3F3A]">الجرد الفعلي وتسويات الرصيد</h2>
              <button
                type="button"
                onClick={() => {
                  setCountForm({
                    batchId: branchBatches[0]?.id || '',
                    countDate: today,
                    countedQty: branchBatches[0]?.quantity || 0,
                    reason: '',
                  });
                  setCountModal(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-medium text-[#0B3F3A] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                تسجيل جرد
              </button>
            </div>
            <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                  <tr>
                    <th className="px-4 py-3 font-medium">التاريخ</th>
                    <th className="px-4 py-3 font-medium">الصنف والتشغيلة</th>
                    <th className="px-4 py-3 font-medium">الرصيد بالنظام</th>
                    <th className="px-4 py-3 font-medium">الجرد الفعلي</th>
                    <th className="px-4 py-3 font-medium">الفرق</th>
                    <th className="px-4 py-3 font-medium">الحالة</th>
                    <th className="px-4 py-3 font-medium">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {branchCounts.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8F9F4]">
                      <td className="px-4 py-3 text-[#4E615C] tabular-nums">{c.countDate}</td>
                      <td className="px-4 py-3 text-[#0B3F3A]">
                        {c.itemName} <span className="font-mono text-[11px] text-[#4E615C]">({c.batchNumber})</span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[#4E615C]">{c.systemQty}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-[#0B3F3A]">{c.countedQty}</td>
                      <td className={`px-4 py-3 font-bold tabular-nums ${c.varianceQty === 0 ? 'text-[#0B3F3A]' : 'text-[#912018]'}`}>
                        {c.varianceQty > 0 ? `+${c.varianceQty}` : c.varianceQty}
                      </td>
                      <td className="px-4 py-3 text-[#4E615C]">
                        {c.status === 'approved' ? 'معتمد' : 'مسودة'}
                      </td>
                      <td className="px-4 py-3">
                        {c.status === 'draft' ? (
                          <button
                            type="button"
                            onClick={() => void approveStockCount(c.id)}
                            className="font-semibold text-[#0B3F3A] hover:underline cursor-pointer"
                          >
                            اعتماد وتسوية
                          </button>
                        ) : (
                          <span className="text-[#8896AA]">{c.approvedByName || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Modals */}
      {itemModal && (
        <ModalShell title="إضافة صنف مخزني جديد" onClose={() => setItemModal(false)}>
          <form onSubmit={submitItem} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <Field label="الكود (SKU)">
                <input required value={itemForm.sku} onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })} className={inputCls} />
              </Field>
              <Field label="التصنيف">
                <select value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value as StockCategory })} className={inputCls}>
                  {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="اسم الصنف">
              <input required value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className={inputCls} />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="الوحدة">
                <input required value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} className={inputCls} />
              </Field>
              <Field label="الحد الأدنى">
                <input type="number" min={0} value={itemForm.minStockLevel} onChange={(e) => setItemForm({ ...itemForm, minStockLevel: Number(e.target.value) })} className={inputCls} />
              </Field>
              <Field label="تكلفة الوحدة (ج.م)">
                <input type="number" step="0.01" min={0} value={itemForm.unitCostEgp} onChange={(e) => setItemForm({ ...itemForm, unitCostEgp: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ربط خصم تلقائي بقسم">
                <select value={itemForm.linkedServiceCategory} onChange={(e) => setItemForm({ ...itemForm, linkedServiceCategory: e.target.value as '' | 'nutrition' | 'physio' | 'devices' })} className={inputCls}>
                  <option value="">بدون خصم تلقائي</option>
                  <option value="devices">جلسات الأجهزة</option>
                  <option value="physio">العلاج الطبيعي</option>
                  <option value="nutrition">التغذية</option>
                </select>
              </Field>
              <Field label="الكمية المخصومة لكل جلسة">
                <input type="number" min={0} value={itemForm.autoDeductPerSession} onChange={(e) => setItemForm({ ...itemForm, autoDeductPerSession: Number(e.target.value) })} className={inputCls} />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-[#0B3F3A]">
              <input type="checkbox" checked={itemForm.requiresColdChain} onChange={(e) => setItemForm({ ...itemForm, requiresColdChain: e.target.checked })} />
              يتطلب حفظاً مبرداً (2–8°C)
            </label>
            <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">حفظ الصنف</button>
          </form>
        </ModalShell>
      )}

      {batchModal && (
        <ModalShell title="إضافة تشغيلة جديدة" onClose={() => setBatchModal(false)}>
          <form onSubmit={submitBatch} className="space-y-3 text-xs">
            <Field label="الصنف">
              <select required value={batchForm.itemId} onChange={(e) => setBatchForm({ ...batchForm, itemId: e.target.value })} className={inputCls}>
                {visibleItems.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="رقم التشغيلة">
                <input required value={batchForm.batchNumber} onChange={(e) => setBatchForm({ ...batchForm, batchNumber: e.target.value })} className={inputCls} />
              </Field>
              <Field label="تاريخ انتهاء الصلاحية">
                <input type="date" required value={batchForm.expiryDate} onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الكمية">
                <input type="number" min={1} required value={batchForm.quantity} onChange={(e) => setBatchForm({ ...batchForm, quantity: Number(e.target.value) })} className={inputCls} />
              </Field>
              <Field label="تكلفة الوحدة (ج.م)">
                <input type="number" step="0.01" min={0} value={batchForm.unitCostEgp} onChange={(e) => setBatchForm({ ...batchForm, unitCostEgp: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="موقع التخزين">
                <input required placeholder="ثلاجة 1 – رف A" value={batchForm.storageLocation} onChange={(e) => setBatchForm({ ...batchForm, storageLocation: e.target.value })} className={inputCls} />
              </Field>
              <Field label="المورد">
                <input value={batchForm.supplierName} onChange={(e) => setBatchForm({ ...batchForm, supplierName: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">حفظ التشغيلة</button>
          </form>
        </ModalShell>
      )}

      {selectedBatchForDispense && (
        <ModalShell title={`صرف / إعدام: ${selectedBatchForDispense.batchNumber}`} onClose={() => setDispenseBatchId(null)}>
          <form onSubmit={submitDispense} className="space-y-3 text-xs">
            <div className="rosa-leaf-sm bg-[#F8F9F4] p-3 text-[#4E615C]">
              {selectedBatchForDispense.itemName} · المتاح: <strong>{selectedBatchForDispense.quantity}</strong> · الصلاحية: {selectedBatchForDispense.expiryDate}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="نوع الحركة">
                <select value={dispenseForm.movementType} onChange={(e) => setDispenseForm({ ...dispenseForm, movementType: e.target.value as StockMovementType })} className={inputCls}>
                  <option value="dispense">صرف مباشر</option>
                  <option value="expired_dispose">إعدام منتهي</option>
                  <option value="damage">تالف</option>
                </select>
              </Field>
              <Field label="الكمية">
                <input type="number" min={1} max={selectedBatchForDispense.quantity} value={dispenseForm.quantity} onChange={(e) => setDispenseForm({ ...dispenseForm, quantity: Number(e.target.value) })} className={inputCls} />
              </Field>
            </div>
            <Field label="السبب">
              <input required value={dispenseForm.reason} onChange={(e) => setDispenseForm({ ...dispenseForm, reason: e.target.value })} className={inputCls} />
            </Field>
            <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">تأكيد التنفيذ</button>
          </form>
        </ModalShell>
      )}

      {fridgeModal && (
        <ModalShell title="تسجيل قراءة درجة حرارة المبرد" onClose={() => setFridgeModal(false)}>
          <form onSubmit={submitFridge} className="space-y-3 text-xs">
            <Field label="اسم الثلاجة">
              <input required value={fridgeForm.fridgeName} onChange={(e) => setFridgeForm({ ...fridgeForm, fridgeName: e.target.value })} className={inputCls} />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="الحرارة (°C)">
                <input type="number" step="0.1" required value={fridgeForm.tempC} onChange={(e) => setFridgeForm({ ...fridgeForm, tempC: e.target.value })} className={inputCls} />
              </Field>
              <Field label="الحد الأدنى (°C)">
                <input type="number" step="0.1" value={fridgeForm.minTempC} onChange={(e) => setFridgeForm({ ...fridgeForm, minTempC: e.target.value })} className={inputCls} />
              </Field>
              <Field label="الحد الأقصى (°C)">
                <input type="number" step="0.1" value={fridgeForm.maxTempC} onChange={(e) => setFridgeForm({ ...fridgeForm, maxTempC: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="التاريخ">
                <input type="date" value={fridgeForm.logDate} onChange={(e) => setFridgeForm({ ...fridgeForm, logDate: e.target.value })} className={inputCls} />
              </Field>
              <Field label="الوقت">
                <input type="time" value={fridgeForm.logTime} onChange={(e) => setFridgeForm({ ...fridgeForm, logTime: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <Field label="الإجراء المتخذ / ملاحظات">
              <input value={fridgeForm.actionTaken} onChange={(e) => setFridgeForm({ ...fridgeForm, actionTaken: e.target.value })} className={inputCls} />
            </Field>
            <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">حفظ القراءة</button>
          </form>
        </ModalShell>
      )}

      {supplierModal && (
        <ModalShell title="إضافة مورد جديد" onClose={() => setSupplierModal(false)}>
          <form onSubmit={submitSupplier} className="space-y-3 text-xs">
            <Field label="اسم المورد">
              <input required value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} className={inputCls} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="مسؤول التواصل">
                <input value={supplierForm.contactName} onChange={(e) => setSupplierForm({ ...supplierForm, contactName: e.target.value })} className={inputCls} />
              </Field>
              <Field label="الهاتف">
                <input required value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="شروط السداد">
                <input value={supplierForm.paymentTerms} onChange={(e) => setSupplierForm({ ...supplierForm, paymentTerms: e.target.value })} className={inputCls} />
              </Field>
              <Field label="التصنيف">
                <input value={supplierForm.suppliedCategories} onChange={(e) => setSupplierForm({ ...supplierForm, suppliedCategories: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">حفظ المورد</button>
          </form>
        </ModalShell>
      )}

      {poModal && (
        <ModalShell title="إنشاء أمر شراء جديد" onClose={() => setPoModal(false)}>
          <form onSubmit={submitPo} className="space-y-3 text-xs">
            <Field label="المورد">
              <select required value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className={inputCls}>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="الصنف">
              <select required value={poForm.itemId} onChange={(e) => setPoForm({ ...poForm, itemId: e.target.value })} className={inputCls}>
                {visibleItems.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الكمية">
                <input type="number" min={1} required value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: Number(e.target.value) })} className={inputCls} />
              </Field>
              <Field label="سعر الوحدة (ج.م)">
                <input type="number" step="0.01" min={0} value={poForm.unitCostEgp} onChange={(e) => setPoForm({ ...poForm, unitCostEgp: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="رقم التشغيلة المتوقع">
                <input required value={poForm.batchNumber} onChange={(e) => setPoForm({ ...poForm, batchNumber: e.target.value })} className={inputCls} />
              </Field>
              <Field label="الصلاحية">
                <input type="date" required value={poForm.expiryDate} onChange={(e) => setPoForm({ ...poForm, expiryDate: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">إنشاء أمر الشراء</button>
          </form>
        </ModalShell>
      )}

      {transferModal && (
        <ModalShell title="تحويل رصيد إلى فرع آخر" onClose={() => setTransferModal(false)}>
          <form onSubmit={submitTransfer} className="space-y-3 text-xs">
            <Field label="التشغيلة المصدر">
              <select required value={transferForm.batchId} onChange={(e) => setTransferForm({ ...transferForm, batchId: e.target.value })} className={inputCls}>
                {branchBatches
                  .filter((b) => !b.quarantined && !isStockBatchExpired(b.expiryDate, today) && b.quantity > 0)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.itemName} ({b.batchNumber}) — متاح: {b.quantity}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الفرع المستلم">
                <select required value={transferForm.toBranchId} onChange={(e) => setTransferForm({ ...transferForm, toBranchId: e.target.value })} className={inputCls}>
                  {branches.filter((b) => b.id !== activeBranchId).map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="الكمية">
                <input type="number" min={1} required value={transferForm.quantity} onChange={(e) => setTransferForm({ ...transferForm, quantity: Number(e.target.value) })} className={inputCls} />
              </Field>
            </div>
            <Field label="ملاحظات">
              <input value={transferForm.notes} onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })} className={inputCls} />
            </Field>
            <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">إرسال التحويل</button>
          </form>
        </ModalShell>
      )}

      {countModal && (
        <ModalShell title="تسجيل جرد فعلي لتشغيلة" onClose={() => setCountModal(false)}>
          <form onSubmit={submitCount} className="space-y-3 text-xs">
            <Field label="التشغيلة">
              <select
                required
                value={countForm.batchId}
                onChange={(e) => {
                  const b = branchBatches.find((x) => x.id === e.target.value);
                  setCountForm({ ...countForm, batchId: e.target.value, countedQty: b?.quantity || 0 });
                }}
                className={inputCls}
              >
                {branchBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.itemName} ({b.batchNumber}) — النظام: {b.quantity}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="تاريخ الجرد">
                <input type="date" value={countForm.countDate} onChange={(e) => setCountForm({ ...countForm, countDate: e.target.value })} className={inputCls} />
              </Field>
              <Field label="الكمية الفعلية">
                <input type="number" min={0} required value={countForm.countedQty} onChange={(e) => setCountForm({ ...countForm, countedQty: Number(e.target.value) })} className={inputCls} />
              </Field>
            </div>
            <Field label="سبب التسوية / ملاحظة الجرد">
              <input required value={countForm.reason} onChange={(e) => setCountForm({ ...countForm, reason: e.target.value })} className={inputCls} />
            </Field>
            <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">حفظ مسودة الجرد</button>
          </form>
        </ModalShell>
      )}
    </div>
  );
}

const inputCls =
  'min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="font-medium text-[#4E615C]">{label}</span>
      {children}
    </label>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/45 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rosa-leaf-card border border-[#E2E7DC] bg-white p-5 shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0B3F3A]">{title}</h3>
          <button type="button" onClick={onClose} className="text-[#8896AA] hover:text-[#0B3F3A] cursor-pointer" aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
