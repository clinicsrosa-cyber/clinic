import { useMemo, useState } from 'react';
import { Lock, Plus, Stethoscope, FlaskConical, X } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { formatArabicDate } from '../lib/money';
import { labResultSchema, visitSchema } from '../lib/validation';
import { todayYmd } from '../lib/seedData';
import type { Patient } from '../types/domain';

interface Props {
  patient: Patient;
}

const LAB_STATUS = {
  normal: { label: 'طبيعي', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  low: { label: 'منخفض', className: 'bg-[#EEF2F8] text-[#0B3F3A]' },
  high: { label: 'مرتفع', className: 'bg-[#FDF3F2] text-[#912018]' },
};

export function PatientClinicalTab({ patient }: Props) {
  const { session, visits, labResults, addClinicalVisit, addLabResult } = useItqan();
  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canViewMedical = Boolean(roleMeta?.canViewMedical);
  const canEditMedical = Boolean(roleMeta?.canEditMedical);

  const [visitOpen, setVisitOpen] = useState(false);
  const [visitForm, setVisitForm] = useState({
    visitType: 'followup' as 'initial' | 'followup',
    visitDate: todayYmd(),
    chiefComplaint: '',
    examNotes: '',
    diagnosis: '',
    plan: '',
    nextFollowUpDate: '',
  });
  const [visitError, setVisitError] = useState('');

  const [labOpen, setLabOpen] = useState(false);
  const [labForm, setLabForm] = useState({
    testName: '',
    value: '',
    unit: '',
    referenceRange: '',
    status: 'normal' as 'normal' | 'low' | 'high',
    testDate: todayYmd(),
    labName: '',
    notes: '',
  });
  const [labError, setLabError] = useState('');

  const myVisits = useMemo(
    () =>
      visits
        .filter((v) => v.patientId === patient.id)
        .sort((a, b) => b.visitDate.localeCompare(a.visitDate)),
    [visits, patient.id]
  );

  const myLabs = useMemo(
    () =>
      labResults
        .filter((l) => l.patientId === patient.id)
        .sort((a, b) => b.testDate.localeCompare(a.testDate)),
    [labResults, patient.id]
  );

  if (!canViewMedical) {
    return (
      <div className="flex flex-col items-center justify-center rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-14 text-center">
        <div className="flex h-11 w-11 items-center justify-center rosa-leaf-sm bg-[#F1F4F8] text-[#4E615C]">
          <Lock className="h-5 w-5" />
        </div>
        <h3 className="mt-4 text-sm font-semibold text-[#0B3F3A]">سجل الكشوفات والتحاليل محمي</h3>
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#4E615C]">
          هذا القسم مخصص للأطباء والأخصائيين ومدير النظام فقط ولا يُعرض للاستقبال أو المخازن.
        </p>
      </div>
    );
  }

  const handleSaveVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVisitError('');
    const parsed = visitSchema.safeParse(visitForm);
    if (!parsed.success) {
      setVisitError(parsed.error.issues[0]?.message || 'راجع بيانات الكشف.');
      return;
    }
    try {
      await addClinicalVisit(patient.id, parsed.data);
      setVisitOpen(false);
      setVisitForm({
        visitType: 'followup',
        visitDate: todayYmd(),
        chiefComplaint: '',
        examNotes: '',
        diagnosis: '',
        plan: '',
        nextFollowUpDate: '',
      });
    } catch (err) {
      setVisitError(err instanceof Error ? err.message : 'تعذر حفظ الكشف.');
    }
  };

  const handleSaveLab = async (e: React.FormEvent) => {
    e.preventDefault();
    setLabError('');
    const parsed = labResultSchema.safeParse(labForm);
    if (!parsed.success) {
      setLabError(parsed.error.issues[0]?.message || 'راجع بيانات التحليل.');
      return;
    }
    try {
      await addLabResult(patient.id, parsed.data);
      setLabOpen(false);
      setLabForm({
        testName: '',
        value: '',
        unit: '',
        referenceRange: '',
        status: 'normal',
        testDate: todayYmd(),
        labName: '',
        notes: '',
      });
    } catch (err) {
      setLabError(err instanceof Error ? err.message : 'تعذر حفظ التحليل.');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Visits */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#EDF1F5] pb-3">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-4 w-4 text-[#0B3F3A]" />
            <h2 className="text-sm font-semibold text-[#0B3F3A]">الكشوفات والمتابعات ({myVisits.length})</h2>
          </div>
          {canEditMedical && (
            <button
              type="button"
              onClick={() => {
                setVisitError('');
                setVisitOpen(true);
              }}
              className="inline-flex items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>تسجيل كشف</span>
            </button>
          )}
        </div>

        <div className="space-y-3">
          {myVisits.map((v) => (
            <article key={v.id} className="rosa-leaf-sm border border-[#EDF1F5] bg-[#F8F9F4] p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#0B3F3A]">
                  {v.visitType === 'initial' ? 'كشف أولي' : 'زيارة متابعة'}
                </span>
                <span className="text-[#4E615C] tabular-nums">
                  {formatArabicDate(v.visitDate)} · {v.clinicianName}
                </span>
              </div>
              <div>
                <span className="text-[#4E615C]">الشكوى: </span>
                <span className="text-[#0B3F3A]">{v.chiefComplaint}</span>
              </div>
              {v.diagnosis && (
                <div>
                  <span className="text-[#4E615C]">التشخيص: </span>
                  <span className="font-medium text-[#0B3F3A]">{v.diagnosis}</span>
                </div>
              )}
              {v.examNotes && <p className="text-[#4E615C] leading-relaxed">{v.examNotes}</p>}
              {v.plan && (
                <div className="rosa-leaf-sm bg-white border border-[#EDF1F5] p-2.5 text-[#0B3F3A]">
                  <span className="font-medium text-[#0B3F3A]">الخطة: </span>
                  {v.plan}
                </div>
              )}
              {v.nextFollowUpDate && (
                <div className="text-[11px] text-[#4E615C] tabular-nums">
                  المتابعة القادمة: {formatArabicDate(v.nextFollowUpDate)}
                </div>
              )}
            </article>
          ))}
          {myVisits.length === 0 && (
            <p className="py-8 text-center text-xs text-[#8896AA]">لا توجد كشوفات مسجلة بعد.</p>
          )}
        </div>
      </section>

      {/* Lab Results */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#EDF1F5] pb-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-[#0B3F3A]" />
            <h2 className="text-sm font-semibold text-[#0B3F3A]">نتائج التحاليل ({myLabs.length})</h2>
          </div>
          {canEditMedical && (
            <button
              type="button"
              onClick={() => {
                setLabError('');
                setLabOpen(true);
              }}
              className="inline-flex items-center gap-1 rosa-leaf-btn bg-[#0B3F3A] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>إضافة تحليل</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-[#EDF1F5]">
          {myLabs.map((l) => {
            const st = LAB_STATUS[l.status];
            return (
              <div key={l.id} className="py-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0B3F3A]">{l.testName}</span>
                  <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>
                    {st.label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 text-[#0B3F3A] tabular-nums">
                  <span className="font-semibold" dir="ltr">
                    {l.value} {l.unit}
                  </span>
                  {l.referenceRange && (
                    <span className="text-[#8896AA]" dir="ltr">
                      Ref: {l.referenceRange}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#4E615C] tabular-nums">
                  {formatArabicDate(l.testDate)}
                  {l.labName ? ` · ${l.labName}` : ''}
                </div>
                {l.notes && <p className="text-[11px] text-[#8896AA]">{l.notes}</p>}
              </div>
            );
          })}
          {myLabs.length === 0 && (
            <p className="py-8 text-center text-xs text-[#8896AA]">لا توجد تحاليل مسجلة بعد.</p>
          )}
        </div>
      </section>

      {/* Modal: Visit */}
      {visitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تسجيل كشف / متابعة</h3>
              <button type="button" onClick={() => setVisitOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleSaveVisit} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={visitForm.visitType}
                  onChange={(e) => setVisitForm({ ...visitForm, visitType: e.target.value as 'initial' | 'followup' })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  <option value="initial">كشف أولي</option>
                  <option value="followup">زيارة متابعة</option>
                </select>
                <input
                  type="date"
                  value={visitForm.visitDate}
                  onChange={(e) => setVisitForm({ ...visitForm, visitDate: e.target.value })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              <input
                value={visitForm.chiefComplaint}
                onChange={(e) => setVisitForm({ ...visitForm, chiefComplaint: e.target.value })}
                placeholder="الشكوى الرئيسية"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              <textarea
                rows={2}
                value={visitForm.examNotes}
                onChange={(e) => setVisitForm({ ...visitForm, examNotes: e.target.value })}
                placeholder="ملاحظات الفحص السريري"
                className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
              />
              <input
                value={visitForm.diagnosis}
                onChange={(e) => setVisitForm({ ...visitForm, diagnosis: e.target.value })}
                placeholder="التشخيص"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              <textarea
                rows={2}
                value={visitForm.plan}
                onChange={(e) => setVisitForm({ ...visitForm, plan: e.target.value })}
                placeholder="الخطة العلاجية"
                className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
              />
              <div>
                <label className="block text-xs text-[#4E615C]">تاريخ المتابعة القادمة (اختياري)</label>
                <input
                  type="date"
                  value={visitForm.nextFollowUpDate}
                  onChange={(e) => setVisitForm({ ...visitForm, nextFollowUpDate: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              {visitError && <p className="text-xs text-[#B42318]">{visitError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setVisitOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  حفظ الكشف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Lab */}
      {labOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إضافة نتيجة تحليل</h3>
              <button type="button" onClick={() => setLabOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleSaveLab} className="mt-4 space-y-3">
              <input
                value={labForm.testName}
                onChange={(e) => setLabForm({ ...labForm, testName: e.target.value })}
                placeholder="اسم التحليل (مثال: HbA1c، TSH، فيتامين د)"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={labForm.value}
                  onChange={(e) => setLabForm({ ...labForm, value: e.target.value })}
                  placeholder="النتيجة"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
                <input
                  value={labForm.unit}
                  onChange={(e) => setLabForm({ ...labForm, unit: e.target.value })}
                  placeholder="الوحدة"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
                <select
                  value={labForm.status}
                  onChange={(e) => setLabForm({ ...labForm, status: e.target.value as 'normal' | 'low' | 'high' })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] bg-white px-2 text-xs"
                >
                  <option value="normal">طبيعي</option>
                  <option value="low">منخفض</option>
                  <option value="high">مرتفع</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  value={labForm.referenceRange}
                  onChange={(e) => setLabForm({ ...labForm, referenceRange: e.target.value })}
                  placeholder="المعدل المرجعي"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
                <input
                  type="date"
                  value={labForm.testDate}
                  onChange={(e) => setLabForm({ ...labForm, testDate: e.target.value })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              <input
                value={labForm.labName}
                onChange={(e) => setLabForm({ ...labForm, labName: e.target.value })}
                placeholder="اسم المعمل"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              <textarea
                rows={2}
                value={labForm.notes}
                onChange={(e) => setLabForm({ ...labForm, notes: e.target.value })}
                placeholder="ملاحظات الطبيب"
                className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
              />
              {labError && <p className="text-xs text-[#B42318]">{labError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setLabOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  حفظ التحليل
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
