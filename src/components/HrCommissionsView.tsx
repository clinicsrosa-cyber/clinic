import { useMemo, useState } from 'react';
import { Plus, Clock, CheckCircle2, XCircle, X } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { egpToPiasters, formatArabicDate, formatEgp } from '../lib/money';
import { computeCommissionPiasters } from '../lib/finance';
import { commissionSchema, leaveRequestSchema, shiftSchema } from '../lib/validation';
import { todayYmd } from '../lib/seedData';
import type { AttendanceRecord, CommissionRecord, LeaveRequest } from '../types/domain';

const SHIFT_LABEL = { morning: 'صباحية', evening: 'مسائية', full: 'كاملة' };
const ATT_LABEL: Record<AttendanceRecord['status'], { label: string; className: string }> = {
  present: { label: 'حاضر', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  late: { label: 'متأخر', className: 'bg-[#FDF6EE] text-[#8F492C]' },
  absent: { label: 'غائب', className: 'bg-[#FDF3F2] text-[#912018]' },
  leave: { label: 'إجازة', className: 'bg-[#EEF2F8] text-[#0B3F3A]' },
};
const LEAVE_TYPE: Record<LeaveRequest['leaveType'], string> = {
  annual: 'سنوية',
  sick: 'مرضية',
  unpaid: 'بدون راتب',
  emergency: 'طارئة',
};
const COM_STATUS: Record<CommissionRecord['status'], { label: string; className: string }> = {
  draft: { label: 'مسودة', className: 'bg-[#EEF2F8] text-[#0B3F3A]' },
  approved: { label: 'معتمدة', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  paid: { label: 'مصروفة', className: 'bg-[#F1F4F8] text-[#4E615C]' },
};

export function HrCommissionsView() {
  const {
    session,
    activeBranchId,
    staff,
    shifts,
    attendance,
    leaves,
    commissions,
    payments,
    addShift,
    recordAttendance,
    submitLeaveRequest,
    reviewLeaveRequest,
    saveCommission,
    updateCommissionStatus,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canApprove = Boolean(roleMeta?.canApproveFinance);
  const canWriteOps = Boolean(session && session.role !== 'inventory');
  const today = todayYmd();

  const [tab, setTab] = useState<'shifts' | 'attendance' | 'leaves' | 'commissions'>('shifts');

  // Shift modal
  const [shfOpen, setShfOpen] = useState(false);
  const [shfForm, setShfForm] = useState({
    staffId: '',
    date: today,
    shiftType: 'morning' as 'morning' | 'evening' | 'full',
    startTime: '10:00',
    endTime: '16:00',
    notes: '',
  });
  const [shfErr, setShfErr] = useState('');

  // Attendance modal
  const [attOpen, setAttOpen] = useState(false);
  const [attForm, setAttForm] = useState({
    staffId: '',
    date: today,
    checkInTime: '10:00',
    checkOutTime: '',
    status: 'present' as AttendanceRecord['status'],
    notes: '',
  });

  // Leave modal
  const [lvOpen, setLvOpen] = useState(false);
  const [lvForm, setLvForm] = useState({
    staffId: '',
    leaveType: 'annual' as LeaveRequest['leaveType'],
    startDate: today,
    endDate: today,
    reason: '',
  });
  const [lvErr, setLvErr] = useState('');

  // Commission modal
  const [comOpen, setComOpen] = useState(false);
  const [comForm, setComForm] = useState({
    staffId: '',
    month: today.slice(0, 7),
    baseEgp: '',
    ratePct: '10',
    bonusEgp: '0',
    deductionEgp: '0',
    notes: '',
  });
  const [comErr, setComErr] = useState('');

  const branchStaff = useMemo(
    () => staff.filter((s) => !activeBranchId || s.branchId === activeBranchId || (s.branchIds || []).includes(activeBranchId)),
    [staff, activeBranchId]
  );

  const branchShifts = useMemo(
    () => shifts.filter((s) => !activeBranchId || s.branchId === activeBranchId).sort((a, b) => b.date.localeCompare(a.date)),
    [shifts, activeBranchId]
  );
  const branchAttendance = useMemo(
    () => attendance.filter((a) => !activeBranchId || a.branchId === activeBranchId).sort((a, b) => b.date.localeCompare(a.date)),
    [attendance, activeBranchId]
  );
  const branchLeaves = useMemo(
    () => leaves.filter((l) => !activeBranchId || l.branchId === activeBranchId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [leaves, activeBranchId]
  );
  const branchCommissions = useMemo(
    () => commissions.filter((c) => !activeBranchId || c.branchId === activeBranchId).sort((a, b) => b.month.localeCompare(a.month)),
    [commissions, activeBranchId]
  );

  const monthlyCollectedPiasters = useMemo(() => {
    const m = comForm.month;
    return payments
      .filter((p) => (!activeBranchId || p.branchId === activeBranchId) && p.paidDate.startsWith(m))
      .reduce((s, p) => s + p.amountPiasters, 0);
  }, [payments, activeBranchId, comForm.month]);

  const previewNet = useMemo(() => {
    const base = egpToPiasters(Number(comForm.baseEgp) || 0);
    const calc = computeCommissionPiasters(base, Number(comForm.ratePct) || 0);
    return Math.max(0, calc + egpToPiasters(Number(comForm.bonusEgp) || 0) - egpToPiasters(Number(comForm.deductionEgp) || 0));
  }, [comForm]);

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setShfErr('');
    const parsed = shiftSchema.safeParse(shfForm);
    if (!parsed.success) {
      setShfErr(parsed.error.issues[0]?.message || 'راجع بيانات الوردية.');
      return;
    }
    await addShift(parsed.data);
    setShfOpen(false);
  };

  const handleSaveAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attForm.staffId) return;
    await recordAttendance(attForm);
    setAttOpen(false);
  };

  const handleSaveLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLvErr('');
    const parsed = leaveRequestSchema.safeParse(lvForm);
    if (!parsed.success) {
      setLvErr(parsed.error.issues[0]?.message || 'راجع بيانات الإجازة.');
      return;
    }
    await submitLeaveRequest(parsed.data);
    setLvOpen(false);
  };

  const handleSaveCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    setComErr('');
    const parsed = commissionSchema.safeParse({
      staffId: comForm.staffId,
      month: comForm.month,
      baseRevenuePiasters: egpToPiasters(Number(comForm.baseEgp) || 0),
      ratePct: Number(comForm.ratePct) || 0,
      bonusPiasters: egpToPiasters(Number(comForm.bonusEgp) || 0),
      deductionPiasters: egpToPiasters(Number(comForm.deductionEgp) || 0),
      notes: comForm.notes,
    });
    if (!parsed.success) {
      setComErr(parsed.error.issues[0]?.message || 'راجع بيانات العمولة.');
      return;
    }
    try {
      await saveCommission(parsed.data);
      setComOpen(false);
    } catch (err) {
      setComErr(err instanceof Error ? err.message : 'تعذر حفظ العمولة.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#0B3F3A]">الورديات والحضور والإجازات والعمولات</h1>
          <p className="mt-1 text-xs text-[#4E615C]">
            تنظيم ورديات الفريق وسجلات الحضور وطلبات الإجازات، وحساب العمولات الشهرية للإدارة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'shifts' && canWriteOps && (
            <button type="button" onClick={() => { setShfForm((f) => ({ ...f, staffId: branchStaff[0]?.id || '' })); setShfErr(''); setShfOpen(true); }} className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
              <Plus className="h-4 w-4" /> إضافة وردية
            </button>
          )}
          {tab === 'attendance' && canWriteOps && (
            <button type="button" onClick={() => { setAttForm((f) => ({ ...f, staffId: session?.uid || branchStaff[0]?.id || '' })); setAttOpen(true); }} className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
              <Clock className="h-4 w-4" /> تسجيل حضور
            </button>
          )}
          {tab === 'leaves' && canWriteOps && (
            <button type="button" onClick={() => { setLvForm((f) => ({ ...f, staffId: session?.uid || branchStaff[0]?.id || '' })); setLvErr(''); setLvOpen(true); }} className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
              <Plus className="h-4 w-4" /> طلب إجازة
            </button>
          )}
          {tab === 'commissions' && canApprove && (
            <button
              type="button"
              onClick={() => {
                setComForm((f) => ({
                  ...f,
                  staffId: branchStaff[0]?.id || '',
                  baseEgp: String(Math.round(monthlyCollectedPiasters / 100)),
                }));
                setComErr('');
                setComOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" /> حساب عمولة شهرية
            </button>
          )}
        </div>
      </div>

      <div className="border-b border-[#E2E7DC] overflow-x-auto">
        <nav className="flex gap-1 min-w-max">
          <button type="button" onClick={() => setTab('shifts')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'shifts' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
            الورديات ({branchShifts.length})
          </button>
          <button type="button" onClick={() => setTab('attendance')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'attendance' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
            الحضور والانصراف ({branchAttendance.length})
          </button>
          <button type="button" onClick={() => setTab('leaves')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'leaves' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
            الإجازات ({branchLeaves.length})
          </button>
          {canApprove && (
            <button type="button" onClick={() => setTab('commissions')} className={`px-4 py-2.5 text-xs font-medium border-b-2 cursor-pointer ${tab === 'commissions' ? 'border-[#0B3F3A] text-[#0B3F3A]' : 'border-transparent text-[#4E615C]'}`}>
              العمولات الشهرية ({branchCommissions.length})
            </button>
          )}
        </nav>
      </div>

      {/* Shifts */}
      {tab === 'shifts' && (
        <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
              <tr>
                <th className="px-4 py-3 font-medium">التاريخ</th>
                <th className="px-4 py-3 font-medium">الموظف</th>
                <th className="px-4 py-3 font-medium">نوع الوردية</th>
                <th className="px-4 py-3 font-medium">الوقت</th>
                <th className="px-4 py-3 font-medium">ملاحظات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5] tabular-nums">
              {branchShifts.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3">{formatArabicDate(s.date)}</td>
                  <td className="px-4 py-3 font-medium text-[#0B3F3A]">{s.staffName}</td>
                  <td className="px-4 py-3">{SHIFT_LABEL[s.shiftType]}</td>
                  <td className="px-4 py-3" dir="ltr">{s.startTime} – {s.endTime}</td>
                  <td className="px-4 py-3 text-[#4E615C]">{s.notes || '—'}</td>
                </tr>
              ))}
              {branchShifts.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-[#8896AA]">لا توجد ورديات مسجلة.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Attendance */}
      {tab === 'attendance' && (
        <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
              <tr>
                <th className="px-4 py-3 font-medium">التاريخ</th>
                <th className="px-4 py-3 font-medium">الموظف</th>
                <th className="px-4 py-3 font-medium">حضور</th>
                <th className="px-4 py-3 font-medium">انصراف</th>
                <th className="px-4 py-3 font-medium">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5] tabular-nums">
              {branchAttendance.map((a) => {
                const st = ATT_LABEL[a.status];
                return (
                  <tr key={a.id}>
                    <td className="px-4 py-3">{formatArabicDate(a.date)}</td>
                    <td className="px-4 py-3 font-medium text-[#0B3F3A]">{a.staffName}</td>
                    <td className="px-4 py-3">{a.checkInTime || '—'}</td>
                    <td className="px-4 py-3">{a.checkOutTime || '—'}</td>
                    <td className="px-4 py-3"><span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>{st.label}</span></td>
                  </tr>
                );
              })}
              {branchAttendance.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-[#8896AA]">لا توجد سجلات حضور.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Leaves */}
      {tab === 'leaves' && (
        <div className="space-y-3">
          {branchLeaves.map((l) => (
            <article key={l.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs">
              <div>
                <div className="font-semibold text-[#0B3F3A]">{l.staffName} — إجازة {LEAVE_TYPE[l.leaveType]}</div>
                <div className="mt-0.5 text-[#4E615C] tabular-nums">من {formatArabicDate(l.startDate)} إلى {formatArabicDate(l.endDate)} · {l.reason}</div>
              </div>
              <div className="flex items-center gap-2">
                {l.status === 'pending' && canApprove ? (
                  <>
                    <button type="button" onClick={() => void reviewLeaveRequest(l.id, 'approved')} className="inline-flex items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 py-1.5 text-white cursor-pointer">
                      <CheckCircle2 className="h-3.5 w-3.5" /> موافقة
                    </button>
                    <button type="button" onClick={() => void reviewLeaveRequest(l.id, 'rejected')} className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#F2C9C5] bg-[#FDF3F2] px-3 py-1.5 text-[#912018] cursor-pointer">
                      <XCircle className="h-3.5 w-3.5" /> رفض
                    </button>
                  </>
                ) : (
                  <span className="rosa-leaf-sm bg-[#F1F4F8] px-2.5 py-1 text-[11px] font-medium text-[#0B3F3A]">
                    {l.status === 'approved' ? 'مقبولة' : l.status === 'rejected' ? 'مرفوضة' : 'قيد المراجعة'}
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Commissions (Management only) */}
      {tab === 'commissions' && canApprove && (
        <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
              <tr>
                <th className="px-4 py-3 font-medium">الشهر</th>
                <th className="px-4 py-3 font-medium">الموظف</th>
                <th className="px-4 py-3 font-medium">الأساس</th>
                <th className="px-4 py-3 font-medium">النسبة</th>
                <th className="px-4 py-3 font-medium">الصافي</th>
                <th className="px-4 py-3 font-medium">الحالة</th>
                <th className="px-4 py-3 font-medium">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5] tabular-nums">
              {branchCommissions.map((c) => {
                const st = COM_STATUS[c.status];
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-3">{c.month}</td>
                    <td className="px-4 py-3 font-medium text-[#0B3F3A]">{c.staffName}</td>
                    <td className="px-4 py-3">{formatEgp(c.baseRevenuePiasters)}</td>
                    <td className="px-4 py-3">{c.ratePct}%</td>
                    <td className="px-4 py-3 font-semibold text-[#0B3F3A]">{formatEgp(c.netPiasters)}</td>
                    <td className="px-4 py-3"><span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>{st.label}</span></td>
                    <td className="px-4 py-3 space-x-2 space-x-reverse">
                      {c.status === 'draft' && (
                        <button type="button" onClick={() => void updateCommissionStatus(c.id, 'approved')} className="text-[#0B3F3A] font-medium hover:underline cursor-pointer">اعتماد</button>
                      )}
                      {c.status === 'approved' && (
                        <button type="button" onClick={() => void updateCommissionStatus(c.id, 'paid')} className="text-[#0B3F3A] font-medium hover:underline cursor-pointer">تسجيل الصرف</button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {branchCommissions.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-10 text-center text-[#8896AA]">لا توجد عمولات مسجلة بعد.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Shift */}
      {shfOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إضافة وردية</h3>
              <button type="button" onClick={() => setShfOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSaveShift} className="mt-4 space-y-3">
              <select value={shfForm.staffId} onChange={(e) => setShfForm({ ...shfForm, staffId: e.target.value })} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs">
                <option value="">اختر الموظف</option>
                {branchStaff.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={shfForm.date} onChange={(e) => setShfForm({ ...shfForm, date: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <select value={shfForm.shiftType} onChange={(e) => setShfForm({ ...shfForm, shiftType: e.target.value as 'morning' | 'evening' | 'full' })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] bg-white px-2 text-xs">
                  <option value="morning">صباحية</option>
                  <option value="evening">مسائية</option>
                  <option value="full">كاملة</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="time" value={shfForm.startTime} onChange={(e) => setShfForm({ ...shfForm, startTime: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input type="time" value={shfForm.endTime} onChange={(e) => setShfForm({ ...shfForm, endTime: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
              </div>
              <input value={shfForm.notes} onChange={(e) => setShfForm({ ...shfForm, notes: e.target.value })} placeholder="ملاحظات" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              {shfErr && <p className="text-xs text-[#B42318]">{shfErr}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShfOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">حفظ</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Attendance */}
      {attOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تسجيل حضور / انصراف</h3>
              <button type="button" onClick={() => setAttOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSaveAttendance} className="mt-4 space-y-3">
              <select value={attForm.staffId} onChange={(e) => setAttForm({ ...attForm, staffId: e.target.value })} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs">
                {branchStaff.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={attForm.date} onChange={(e) => setAttForm({ ...attForm, date: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <select value={attForm.status} onChange={(e) => setAttForm({ ...attForm, status: e.target.value as AttendanceRecord['status'] })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] bg-white px-2 text-xs">
                  <option value="present">حاضر</option>
                  <option value="late">متأخر</option>
                  <option value="absent">غائب</option>
                  <option value="leave">إجازة</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="time" value={attForm.checkInTime} onChange={(e) => setAttForm({ ...attForm, checkInTime: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input type="time" value={attForm.checkOutTime} onChange={(e) => setAttForm({ ...attForm, checkOutTime: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAttOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">تسجيل</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Leave */}
      {lvOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تقديم طلب إجازة</h3>
              <button type="button" onClick={() => setLvOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSaveLeave} className="mt-4 space-y-3">
              <select value={lvForm.staffId} onChange={(e) => setLvForm({ ...lvForm, staffId: e.target.value })} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs">
                {branchStaff.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
              </select>
              <select value={lvForm.leaveType} onChange={(e) => setLvForm({ ...lvForm, leaveType: e.target.value as LeaveRequest['leaveType'] })} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs">
                <option value="annual">سنوية</option>
                <option value="sick">مرضية</option>
                <option value="unpaid">بدون راتب</option>
                <option value="emergency">طارئة</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={lvForm.startDate} onChange={(e) => setLvForm({ ...lvForm, startDate: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input type="date" value={lvForm.endDate} onChange={(e) => setLvForm({ ...lvForm, endDate: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
              </div>
              <textarea rows={2} value={lvForm.reason} onChange={(e) => setLvForm({ ...lvForm, reason: e.target.value })} placeholder="السبب" className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-xs" />
              {lvErr && <p className="text-xs text-[#B42318]">{lvErr}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setLvOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">إرسال الطلب</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Commission */}
      {comOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">حساب عمولة شهرية</h3>
              <button type="button" onClick={() => setComOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSaveCommission} className="mt-4 space-y-3 text-xs">
              <select value={comForm.staffId} onChange={(e) => setComForm({ ...comForm, staffId: e.target.value })} className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3">
                <option value="">اختر الموظف</option>
                {branchStaff.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="month" value={comForm.month} onChange={(e) => setComForm({ ...comForm, month: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 tabular-nums" />
                <input type="number" min={0} max={100} step="0.5" value={comForm.ratePct} onChange={(e) => setComForm({ ...comForm, ratePct: e.target.value })} placeholder="النسبة %" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 tabular-nums" />
              </div>
              <input type="number" min={0} value={comForm.baseEgp} onChange={(e) => setComForm({ ...comForm, baseEgp: e.target.value })} placeholder="أساس الإيراد المحصل (ج.م)" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 tabular-nums" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min={0} value={comForm.bonusEgp} onChange={(e) => setComForm({ ...comForm, bonusEgp: e.target.value })} placeholder="مكافأة (ج.م)" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 tabular-nums" />
                <input type="number" min={0} value={comForm.deductionEgp} onChange={(e) => setComForm({ ...comForm, deductionEgp: e.target.value })} placeholder="خصم (ج.م)" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 tabular-nums" />
              </div>
              <div className="rosa-leaf-sm bg-[#E7F0EC] px-3 py-2 font-semibold text-[#0B3F3A] tabular-nums">
                صافي العمولة المحسوب: {formatEgp(previewNet)}
              </div>
              <input value={comForm.notes} onChange={(e) => setComForm({ ...comForm, notes: e.target.value })} placeholder="ملاحظات" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3" />
              {comErr && <p className="text-[#B42318]">{comErr}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setComOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 font-medium text-white cursor-pointer">حفظ العمولة</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
