import React, { useMemo, useState } from 'react';
import { Plus, Wrench, X } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { egpToPiasters, formatEgp } from '../lib/money';
import { getRoleMeta } from '../lib/rbac';
import { todayYmd } from '../lib/seedData';
import type { ClinicDevice, DeviceMaintenance } from '../types/domain';
import { clinicDeviceSchema, deviceMaintenanceSchema } from '../lib/validation';

const DEV_STATUS_LABEL: Record<ClinicDevice['status'], string> = {
  active: 'يعمل بكفاءة',
  maintenance: 'تحت الصيانة',
  out_of_service: 'خارج الخدمة',
};

const MNT_TYPE_LABEL: Record<DeviceMaintenance['maintenanceType'], string> = {
  preventive: 'وقائية',
  repair: 'إصلاح عطل',
  calibration: 'معايرة',
};

export function DevicesMaintenanceView() {
  const {
    session,
    activeBranchId,
    branches,
    devices,
    maintenance,
    saveClinicDevice,
    saveDeviceMaintenance,
    updateMaintenanceStatus,
    showToast,
  } = useItqan();

  const today = todayYmd();
  const canManage = session ? getRoleMeta(session.role).canAccessInventory : false;
  const [devModal, setDevModal] = useState(false);
  const [mntModal, setMntModal] = useState(false);

  const [devForm, setDevForm] = useState({
    name: '',
    model: '',
    serialNo: '',
    roomName: '',
    category: 'slimming' as ClinicDevice['category'],
    status: 'active' as ClinicDevice['status'],
    purchaseDate: '',
    warrantyUntil: '',
    nextMaintenanceDate: '',
    notes: '',
  });

  const [mntForm, setMntForm] = useState({
    deviceId: '',
    maintenanceType: 'preventive' as DeviceMaintenance['maintenanceType'],
    scheduledDate: today,
    vendorName: '',
    costEgp: '0',
    issueDescription: '',
    resolutionNotes: '',
  });

  const branchDevices = useMemo(
    () => devices.filter((d) => d.branchId === activeBranchId),
    [devices, activeBranchId]
  );
  const branchMaint = useMemo(
    () =>
      maintenance
        .filter((m) => m.branchId === activeBranchId)
        .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate)),
    [maintenance, activeBranchId]
  );

  const activeBranchName =
    branches.find((b) => b.id === activeBranchId)?.name || activeBranchId;

  const submitDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = clinicDeviceSchema.safeParse(devForm);
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'تحقق من بيانات الجهاز.', 'error');
      return;
    }
    try {
      await saveClinicDevice({
        branchId: activeBranchId,
        name: parsed.data.name,
        model: parsed.data.model,
        serialNo: parsed.data.serialNo,
        roomName: parsed.data.roomName,
        category: parsed.data.category,
        status: parsed.data.status,
        purchaseDate: parsed.data.purchaseDate || '',
        warrantyUntil: parsed.data.warrantyUntil || '',
        lastMaintenanceDate: '',
        nextMaintenanceDate: parsed.data.nextMaintenanceDate || '',
        notes: parsed.data.notes,
      });
      setDevModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حفظ الجهاز.', 'error');
    }
  };

  const submitMaint = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = deviceMaintenanceSchema.safeParse({
      ...mntForm,
      costPiasters: egpToPiasters(Number(mntForm.costEgp) || 0),
    });
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'تحقق من بيانات الصيانة.', 'error');
      return;
    }
    try {
      await saveDeviceMaintenance(parsed.data);
      setMntModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر جدولة الصيانة.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B3F3A]">سجل الأجهزة والصيانة الدورية</h1>
          <p className="mt-0.5 text-xs text-[#4E615C]">
            {activeBranchName} · متابعة حالة الأجهزة والضمان والمعايرة وأوامر الصيانة.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDevModal(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-medium text-[#0B3F3A] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              جهاز جديد
            </button>
            <button
              type="button"
              onClick={() => {
                setMntForm((f) => ({ ...f, deviceId: branchDevices[0]?.id || '' }));
                setMntModal(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 text-xs font-medium text-white cursor-pointer"
            >
              <Wrench className="h-3.5 w-3.5" />
              جدولة صيانة
            </button>
          </div>
        )}
      </div>

      {/* Devices Grid */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {branchDevices.map((d) => {
          const overdueMaint =
            d.nextMaintenanceDate && d.nextMaintenanceDate < today && d.status !== 'maintenance';
          return (
            <div key={d.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm text-[#0B3F3A]">{d.name}</div>
                  <div className="text-[11px] font-mono text-[#8896AA]">{d.serialNo}</div>
                </div>
                <span
                  className={`text-[11px] font-semibold ${
                    d.status === 'active'
                      ? 'text-[#0B3F3A]'
                      : d.status === 'maintenance'
                        ? 'text-[#8F492C]'
                        : 'text-[#912018]'
                  }`}
                >
                  {DEV_STATUS_LABEL[d.status]}
                </span>
              </div>
              <div className="text-xs text-[#4E615C] space-y-1">
                <div>الموقع: {d.roomName || 'غير محدد'}</div>
                <div className="tabular-nums">نهاية الضمان: {d.warrantyUntil || '—'}</div>
                <div className={`tabular-nums ${overdueMaint ? 'font-semibold text-[#912018]' : ''}`}>
                  الصيانة القادمة: {d.nextMaintenanceDate || '—'} {overdueMaint ? '(متأخرة)' : ''}
                </div>
              </div>
            </div>
          );
        })}
        {branchDevices.length === 0 && (
          <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-6 text-center text-xs text-[#8896AA] md:col-span-2 lg:col-span-3">
            لا توجد أجهزة مسجلة في هذا الفرع.
          </div>
        )}
      </div>

      {/* Maintenance Records */}
      {canManage && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-[#0B3F3A]">أوامر الصيانة والمعايرة</h2>
          <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                <tr>
                  <th className="px-4 py-3 font-medium">الجهاز</th>
                  <th className="px-4 py-3 font-medium">النوع</th>
                  <th className="px-4 py-3 font-medium">التاريخ</th>
                  <th className="px-4 py-3 font-medium">جهة الصيانة</th>
                  <th className="px-4 py-3 font-medium">التكلفة</th>
                  <th className="px-4 py-3 font-medium">الحالة</th>
                  <th className="px-4 py-3 font-medium">تحديث</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5]">
                {branchMaint.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8F9F4]">
                    <td className="px-4 py-3 font-medium text-[#0B3F3A]">
                      <div>{m.deviceName}</div>
                      <div className="text-[11px] font-normal text-[#8896AA]">{m.issueDescription}</div>
                    </td>
                    <td className="px-4 py-3 text-[#4E615C]">{MNT_TYPE_LABEL[m.maintenanceType]}</td>
                    <td className="px-4 py-3 text-[#4E615C] tabular-nums">{m.scheduledDate}</td>
                    <td className="px-4 py-3 text-[#4E615C]">{m.vendorName}</td>
                    <td className="px-4 py-3 font-semibold text-[#0B3F3A] tabular-nums">{formatEgp(m.costPiasters)}</td>
                    <td className="px-4 py-3 text-[#4E615C]">
                      {m.status === 'completed'
                        ? 'مكتملة'
                        : m.status === 'in_progress'
                          ? 'جارية'
                          : m.status === 'scheduled'
                            ? 'مجدولة'
                            : 'ملغاة'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        {m.status === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => void updateMaintenanceStatus(m.id, 'in_progress')}
                            className="font-medium text-[#8F492C] hover:underline cursor-pointer"
                          >
                            بدء الصيانة
                          </button>
                        )}
                        {(m.status === 'scheduled' || m.status === 'in_progress') && (
                          <button
                            type="button"
                            onClick={() => void updateMaintenanceStatus(m.id, 'completed', 'تم الإنجاز واختبار الجهاز بنجاح.')}
                            className="font-medium text-[#0B3F3A] hover:underline cursor-pointer"
                          >
                            إكمال
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {branchMaint.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#8896AA]">
                      لا توجد أوامر صيانة مسجلة.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {devModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/45 p-4 backdrop-blur-[2px]" onClick={() => setDevModal(false)}>
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-5 shadow-sm" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B3F3A]">إضافة جهاز جديد</h3>
              <button type="button" onClick={() => setDevModal(false)} className="text-[#8896AA] cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={submitDevice} className="space-y-3 text-xs">
              <input required placeholder="اسم الجهاز" value={devForm.name} onChange={(e) => setDevForm({ ...devForm, name: e.target.value })} className={inputCls} />
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="الرقم التسلسلي" value={devForm.serialNo} onChange={(e) => setDevForm({ ...devForm, serialNo: e.target.value })} className={inputCls} />
                <input placeholder="الموديل" value={devForm.model} onChange={(e) => setDevForm({ ...devForm, model: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="الغرفة / الموقع" value={devForm.roomName} onChange={(e) => setDevForm({ ...devForm, roomName: e.target.value })} className={inputCls} />
                <select value={devForm.category} onChange={(e) => setDevForm({ ...devForm, category: e.target.value as ClinicDevice['category'] })} className={inputCls}>
                  <option value="slimming">أجهزة تخسيس</option>
                  <option value="physio">علاج طبيعي</option>
                  <option value="diagnostic">قياس وتشخيص</option>
                  <option value="cold_storage">ثلاجات وتبريد</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[#4E615C]">نهاية الضمان</span>
                  <input type="date" value={devForm.warrantyUntil} onChange={(e) => setDevForm({ ...devForm, warrantyUntil: e.target.value })} className={inputCls} />
                </label>
                <label className="space-y-1">
                  <span className="text-[#4E615C]">الصيانة القادمة</span>
                  <input type="date" value={devForm.nextMaintenanceDate} onChange={(e) => setDevForm({ ...devForm, nextMaintenanceDate: e.target.value })} className={inputCls} />
                </label>
              </div>
              <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">حفظ الجهاز</button>
            </form>
          </div>
        </div>
      )}

      {mntModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/45 p-4 backdrop-blur-[2px]" onClick={() => setMntModal(false)}>
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-5 shadow-sm" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B3F3A]">جدولة أمر صيانة</h3>
              <button type="button" onClick={() => setMntModal(false)} className="text-[#8896AA] cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={submitMaint} className="space-y-3 text-xs">
              <select required value={mntForm.deviceId} onChange={(e) => setMntForm({ ...mntForm, deviceId: e.target.value })} className={inputCls}>
                {branchDevices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select value={mntForm.maintenanceType} onChange={(e) => setMntForm({ ...mntForm, maintenanceType: e.target.value as DeviceMaintenance['maintenanceType'] })} className={inputCls}>
                  <option value="preventive">وقائية</option>
                  <option value="repair">إصلاح عطل</option>
                  <option value="calibration">معايرة</option>
                </select>
                <input type="date" required value={mntForm.scheduledDate} onChange={(e) => setMntForm({ ...mntForm, scheduledDate: e.target.value })} className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="جهة الصيانة" value={mntForm.vendorName} onChange={(e) => setMntForm({ ...mntForm, vendorName: e.target.value })} className={inputCls} />
                <input type="number" step="0.01" min={0} placeholder="التكلفة (ج.م)" value={mntForm.costEgp} onChange={(e) => setMntForm({ ...mntForm, costEgp: e.target.value })} className={inputCls} />
              </div>
              <input required placeholder="وصف العطل أو الفحص المطلوب" value={mntForm.issueDescription} onChange={(e) => setMntForm({ ...mntForm, issueDescription: e.target.value })} className={inputCls} />
              <button type="submit" className="w-full rosa-leaf-btn bg-[#0B3F3A] py-2.5 font-medium text-white cursor-pointer">حفظ أمر الصيانة</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const inputCls =
  'min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none';
