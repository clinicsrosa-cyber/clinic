import { useMemo, useState } from 'react';
import {
  Plus,
  Snowflake,
  Play,
  ArrowLeftRight,
  CheckCircle2,
  ShieldCheck,
  X,
  MinusCircle,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { formatArabicDate, formatEgp } from '../lib/money';
import { todayYmd } from '../lib/seedData';
import type { Patient, PatientPackage, PatientPackageStatus } from '../types/domain';

interface Props {
  patient: Patient;
}

const STATUS_STYLE: Record<PatientPackageStatus, { label: string; className: string }> = {
  active: { label: 'نشطة', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  frozen: { label: 'مجمّدة', className: 'bg-[#EEF2F8] text-[#0B3F3A]' },
  expired: { label: 'منتهية', className: 'bg-[#FDF3F2] text-[#912018]' },
  completed: { label: 'مكتملة', className: 'bg-[#F1F4F8] text-[#4E615C]' },
  cancelled: { label: 'ملغاة', className: 'bg-[#F5F7FA] text-[#8896AA]' },
};

export function PatientPackagesTab({ patient }: Props) {
  const {
    session,
    branches,
    appointments,
    packageTemplates,
    patientPackages,
    sessions,
    assignPackageToPatient,
    freezePatientPackage,
    unfreezePatientPackage,
    transferPatientPackage,
    deductPackageSession,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canManageTemplates = Boolean(roleMeta?.canManagePackageTemplates);
  const canAssign = Boolean(
    session && ['system_admin', 'branch_manager', 'reception', 'doctor'].includes(session.role)
  );
  const canDeduct = Boolean(session && session.role !== 'inventory');

  const today = todayYmd();

  const myPackages = useMemo(
    () =>
      patientPackages
        .filter((p) => p.patientId === patient.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [patientPackages, patient.id]
  );

  const mySessions = useMemo(
    () =>
      sessions
        .filter((s) => s.patientId === patient.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [sessions, patient.id]
  );

  const patientAppts = useMemo(
    () =>
      appointments
        .filter((a) => a.patientId === patient.id && a.status !== 'cancelled')
        .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`)),
    [appointments, patient.id]
  );

  const activeTemplates = useMemo(
    () =>
      packageTemplates.filter(
        (t) => t.isActive && (t.branchId === 'all' || t.branchId === patient.branchId)
      ),
    [packageTemplates, patient.branchId]
  );

  // Assign modal
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    templateId: '',
    startDate: today,
    notes: '',
  });
  const [assignError, setAssignError] = useState('');

  // Deduct modal
  const [deductPkg, setDeductPkg] = useState<PatientPackage | null>(null);
  const [deductForm, setDeductForm] = useState({
    appointmentId: '',
    idempotencyKey: '',
    serviceName: '',
    sessionDate: today,
    notes: '',
  });
  const [deductError, setDeductError] = useState('');
  const [deductBusy, setDeductBusy] = useState(false);

  // Freeze modal
  const [freezePkg, setFreezePkg] = useState<PatientPackage | null>(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [freezeError, setFreezeError] = useState('');

  // Transfer modal
  const [transferPkg, setTransferPkg] = useState<PatientPackage | null>(null);
  const [transferBranchId, setTransferBranchId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferError, setTransferError] = useState('');

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;

  const openDeduct = (pkg: PatientPackage) => {
    const todayAppt = patientAppts.find((a) => a.date === today);
    const defaultKey = todayAppt ? `appt_${todayAppt.id}` : `manual_${today}_${pkg.usedSessions + 1}`;
    setDeductPkg(pkg);
    setDeductForm({
      appointmentId: todayAppt?.id || '',
      idempotencyKey: defaultKey,
      serviceName: todayAppt?.serviceName || pkg.packageName,
      sessionDate: today,
      notes: '',
    });
    setDeductError('');
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignError('');
    if (!assignForm.templateId) {
      setAssignError('اختر قالب الباقة أولاً.');
      return;
    }
    try {
      await assignPackageToPatient({
        patientId: patient.id,
        templateId: assignForm.templateId,
        startDate: assignForm.startDate,
        notes: assignForm.notes,
      });
      setAssignOpen(false);
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'تعذر تفعيل الباقة.');
    }
  };

  const handleDeduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deductPkg) return;
    setDeductError('');
    const key = deductForm.idempotencyKey.trim();
    if (!key) {
      setDeductError('مفتاح منع التكرار مطلوب (أو اختر موعداً).');
      return;
    }
    setDeductBusy(true);
    try {
      await deductPackageSession({
        patientPackageId: deductPkg.id,
        idempotencyKey: key,
        serviceName: deductForm.serviceName.trim() || deductPkg.packageName,
        appointmentId: deductForm.appointmentId || undefined,
        sessionDate: deductForm.sessionDate,
        notes: deductForm.notes,
      });
      setDeductPkg(null);
    } catch (err) {
      setDeductError(err instanceof Error ? err.message : 'تعذر خصم الجلسة.');
    } finally {
      setDeductBusy(false);
    }
  };

  const handleFreeze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freezePkg) return;
    setFreezeError('');
    try {
      await freezePatientPackage(freezePkg.id, freezeReason);
      setFreezePkg(null);
      setFreezeReason('');
    } catch (err) {
      setFreezeError(err instanceof Error ? err.message : 'تعذر تجميد الباقة.');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferPkg || !transferBranchId) {
      setTransferError('اختر الفرع الجديد.');
      return;
    }
    setTransferError('');
    try {
      await transferPatientPackage(transferPkg.id, transferBranchId, transferReason);
      setTransferPkg(null);
      setTransferBranchId('');
      setTransferReason('');
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'تعذر نقل الباقة.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-[#4E615C]">
          <ShieldCheck className="h-4 w-4 text-[#0B3F3A] shrink-0" />
          <span>كل جلسة تُخصم بمعرّف ثابت داخل Transaction لمنع تكرار الخصم تماماً.</span>
        </div>
        {canAssign && (
          <button
            type="button"
            onClick={() => {
              setAssignForm({
                templateId: activeTemplates[0]?.id || '',
                startDate: today,
                notes: '',
              });
              setAssignError('');
              setAssignOpen(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] self-start cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>تفعيل باقة جديدة</span>
          </button>
        )}
      </div>

      {/* Patient packages list */}
      <div className="space-y-4">
        {myPackages.map((pkg) => {
          const effStatus: PatientPackageStatus =
            pkg.status === 'active' && pkg.expiryDate < today ? 'expired' : pkg.status;
          const st = STATUS_STYLE[effStatus];
          const pct = pkg.totalSessions > 0 ? Math.round((pkg.usedSessions / pkg.totalSessions) * 100) : 0;

          return (
            <article key={pkg.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[#0B3F3A]">{pkg.packageName}</h3>
                    <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>
                      {st.label}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#4E615C] tabular-nums">
                    <span>الفرع: {branchName(pkg.branchId)}</span>
                    <span>البدء: {formatArabicDate(pkg.startDate)}</span>
                    <span>الانتهاء: {formatArabicDate(pkg.expiryDate)}</span>
                    <span>القيمة: {formatEgp(pkg.pricePiasters)}</span>
                  </div>
                </div>

                {canDeduct && effStatus === 'active' && pkg.remainingSessions > 0 && (
                  <button
                    type="button"
                    onClick={() => openDeduct(pkg)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#082F2B] self-start cursor-pointer"
                  >
                    <MinusCircle className="h-3.5 w-3.5" />
                    <span>خصم جلسة</span>
                  </button>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-[#4E615C] tabular-nums">
                  <span>
                    المستخدم: <strong className="text-[#0B3F3A]">{pkg.usedSessions}</strong> / المتبقي:{' '}
                    <strong className="text-[#0B3F3A]">{pkg.remainingSessions}</strong> (إجمالي {pkg.totalSessions})
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#EDF1F5]">
                  <div
                    className="h-full rounded-full bg-[#0B3F3A]"
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[#EDF1F5] pt-3">
                {effStatus === 'active' && pkg.allowFreeze && (
                  <button
                    type="button"
                    onClick={() => {
                      setFreezePkg(pkg);
                      setFreezeReason('');
                      setFreezeError('');
                    }}
                    className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] px-3 py-1.5 text-xs font-medium text-[#0B3F3A] hover:bg-[#F5F7FA] cursor-pointer"
                  >
                    <Snowflake className="h-3.5 w-3.5" />
                    <span>تجميد ({pkg.usedFreezeDays}/{pkg.maxFreezeDays} يوم)</span>
                  </button>
                )}
                {effStatus === 'frozen' && (
                  <button
                    type="button"
                    onClick={() => void unfreezePatientPackage(pkg.id)}
                    className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#C6D9D3] bg-[#E7F0EC] px-3 py-1.5 text-xs font-medium text-[#0B3F3A] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>إلغاء التجميد وتمديد الصلاحية</span>
                  </button>
                )}
                {canManageTemplates && effStatus !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferPkg(pkg);
                      const other = branches.find((b) => b.id !== pkg.branchId);
                      setTransferBranchId(other?.id || '');
                      setTransferReason('');
                      setTransferError('');
                    }}
                    className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] px-3 py-1.5 text-xs font-medium text-[#4E615C] hover:bg-[#F5F7FA] cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    <span>نقل فرع</span>
                  </button>
                )}
              </div>

              {(pkg.freezeHistory.length > 0 || pkg.transferHistory.length > 0) && (
                <div className="rosa-leaf-sm bg-[#F8F9F4] border border-[#EDF1F5] p-3 space-y-1.5 text-[11px] text-[#4E615C]">
                  {pkg.freezeHistory.map((f, i) => (
                    <div key={`fr-${i}`} className="tabular-nums">
                      تجميد: {formatArabicDate(f.startDate)}
                      {f.endDate ? ` ← ${formatArabicDate(f.endDate)} (+${f.daysAdded || 0} يوم)` : ' (جاري)'}
                      {f.reason ? ` · ${f.reason}` : ''}
                    </div>
                  ))}
                  {pkg.transferHistory.map((t, i) => (
                    <div key={`tr-${i}`}>
                      نقل فرع: من {branchName(t.fromBranchId)} إلى {branchName(t.toBranchId)}
                      {t.reason ? ` · ${t.reason}` : ''} ({t.byName})
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}

        {myPackages.length === 0 && (
          <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-5 py-10 text-center text-sm text-[#8896AA]">
            لا توجد باقات مفعلة لهذا المريض حالياً.
          </div>
        )}
      </div>

      {/* Sessions Log */}
      <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5">
        <h3 className="text-sm font-semibold text-[#0B3F3A]">سجل الجلسات المخصومة (غير قابل للتعديل أو الحذف)</h3>
        <div className="mt-3 divide-y divide-[#EDF1F5]">
          {mySessions.map((s) => (
            <div key={s.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between text-xs">
              <div>
                <div className="flex items-center gap-2 font-medium text-[#0B3F3A]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#0B3F3A]" />
                  <span>{s.serviceName}</span>
                </div>
                <div className="mt-0.5 text-[#4E615C]">
                  {s.packageName} · {s.performedByName} · {formatArabicDate(s.sessionDate)}
                </div>
                {s.notes && <div className="mt-0.5 text-[#8896AA]">{s.notes}</div>}
              </div>
              <div className="text-[10px] text-[#8896AA] tabular-nums" dir="ltr">
                {s.id} · {s.idempotencyKey}
              </div>
            </div>
          ))}
          {mySessions.length === 0 && (
            <p className="py-6 text-center text-xs text-[#8896AA]">لم تُخصم جلسات بعد.</p>
          )}
        </div>
      </div>

      {/* Modal: Assign */}
      {assignOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تفعيل باقة للمريض</h3>
              <button type="button" onClick={() => setAssignOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleAssign} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">قالب الباقة</label>
                <select
                  value={assignForm.templateId}
                  onChange={(e) => setAssignForm({ ...assignForm, templateId: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  <option value="">اختر الباقة</option>
                  {activeTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.totalSessions} جلسة · {formatEgp(t.pricePiasters)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">تاريخ البدء</label>
                <input
                  type="date"
                  value={assignForm.startDate}
                  onChange={(e) => setAssignForm({ ...assignForm, startDate: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              <input
                value={assignForm.notes}
                onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
                placeholder="ملاحظات اختيارية"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {assignError && <p className="text-xs text-[#B42318]">{assignError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAssignOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  تفعيل الباقة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Deduct Session */}
      {deductPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">خصم جلسة — {deductPkg.packageName}</h3>
              <button type="button" onClick={() => setDeductPkg(null)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleDeduct} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">ربط بموعد (اختياري)</label>
                <select
                  value={deductForm.appointmentId}
                  onChange={(e) => {
                    const apptId = e.target.value;
                    const appt = patientAppts.find((a) => a.id === apptId);
                    setDeductForm((f) => ({
                      ...f,
                      appointmentId: apptId,
                      idempotencyKey: appt ? `appt_${appt.id}` : f.idempotencyKey,
                      serviceName: appt ? appt.serviceName : f.serviceName,
                      sessionDate: appt ? appt.date : f.sessionDate,
                    }));
                  }}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  <option value="">بدون ربط بموعد</option>
                  {patientAppts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.date} {a.startTime} — {a.serviceName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">
                  مفتاح منع التكرار (Idempotency Key)
                </label>
                <input
                  dir="ltr"
                  value={deductForm.idempotencyKey}
                  onChange={(e) => setDeductForm({ ...deductForm, idempotencyKey: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums"
                />
                <p className="mt-1 text-[11px] text-[#8896AA]">
                  إعادة إرسال نفس المفتاح تُرفض تلقائياً دون خصم جلسة مزدوجة.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">الخدمة المنفذة</label>
                  <input
                    value={deductForm.serviceName}
                    onChange={(e) => setDeductForm({ ...deductForm, serviceName: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">تاريخ الجلسة</label>
                  <input
                    type="date"
                    value={deductForm.sessionDate}
                    onChange={(e) => setDeductForm({ ...deductForm, sessionDate: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
              <input
                value={deductForm.notes}
                onChange={(e) => setDeductForm({ ...deductForm, notes: e.target.value })}
                placeholder="ملاحظات الجلسة"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {deductError && (
                <div className="rosa-leaf-sm border border-[#F2C9C5] bg-[#FDF3F2] px-3 py-2 text-xs text-[#912018]">
                  {deductError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDeductPkg(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={deductBusy}
                  className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
                >
                  {deductBusy ? 'جاري الخصم...' : 'تأكيد خصم جلسة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Freeze */}
      {freezePkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تجميد الباقة</h3>
              <button type="button" onClick={() => setFreezePkg(null)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleFreeze} className="mt-4 space-y-3">
              <input
                value={freezeReason}
                onChange={(e) => setFreezeReason(e.target.value)}
                placeholder="سبب التجميد"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {freezeError && <p className="text-xs text-[#B42318]">{freezeError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFreezePkg(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  تجميد
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Transfer */}
      {transferPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">نقل الباقة لفرع آخر</h3>
              <button type="button" onClick={() => setTransferPkg(null)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleTransfer} className="mt-4 space-y-3">
              <select
                value={transferBranchId}
                onChange={(e) => setTransferBranchId(e.target.value)}
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
              >
                <option value="">اختر الفرع الجديد</option>
                {branches
                  .filter((b) => b.id !== transferPkg.branchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
              <input
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="سبب النقل"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {transferError && <p className="text-xs text-[#B42318]">{transferError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setTransferPkg(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  تأكيد النقل
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
