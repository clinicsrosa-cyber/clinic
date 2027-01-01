import { useMemo, useState } from 'react';
import { Lock, Plus, Syringe, AlertTriangle, ShieldAlert, X, Edit3 } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { formatArabicDate } from '../lib/money';
import { isBatchExpired } from '../lib/clinical';
import { injectionSchema, prescriptionSchema } from '../lib/validation';
import { todayYmd } from '../lib/seedData';
import type { InjectionRecord, Patient, Prescription, SideEffectSeverity } from '../types/domain';

interface Props {
  patient: Patient;
}

const SIDE_EFFECT_OPTIONS = [
  'غثيان خفيف',
  'قيء',
  'إمساك',
  'إسهال',
  'فقدان شهية',
  'دوخة',
  'ألم موضع الحقن',
];

const SEVERITY_LABEL: Record<SideEffectSeverity, { label: string; className: string }> = {
  none: { label: 'لا توجد', className: 'bg-[#F1F4F8] text-[#4E615C]' },
  mild: { label: 'خفيفة', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  moderate: { label: 'متوسطة', className: 'bg-[#FDF6EE] text-[#8F492C]' },
  severe: { label: 'شديدة', className: 'bg-[#FDF3F2] text-[#912018]' },
};

const RX_STATUS_LABEL: Record<Prescription['status'], { label: string; className: string }> = {
  active: { label: 'نشطة', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  paused: { label: 'موقوفة مؤقتاً', className: 'bg-[#FDF6EE] text-[#8F492C]' },
  completed: { label: 'مكتملة', className: 'bg-[#F1F4F8] text-[#4E615C]' },
  stopped: { label: 'متوقفة', className: 'bg-[#FDF3F2] text-[#912018]' },
};

export function PatientMounjaroTab({ patient }: Props) {
  const {
    session,
    prescriptions,
    injections,
    stockBatches,
    createPrescription,
    updatePrescriptionStatus,
    dispenseInjection,
    updateInjectionSideEffects,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canViewMedical = Boolean(roleMeta?.canViewMedical);
  // STRICT: Only doctor & system_admin may prescribe or dispense Mounjaro injections.
  const canPrescribe = Boolean(roleMeta?.canPrescribeInjections);

  const today = todayYmd();

  const myRx = useMemo(
    () =>
      prescriptions
        .filter((r) => r.patientId === patient.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [prescriptions, patient.id]
  );

  const activeRx = useMemo(() => myRx.filter((r) => r.status === 'active'), [myRx]);

  const myInjections = useMemo(
    () =>
      injections
        .filter((i) => i.patientId === patient.id)
        .sort((a, b) => b.injectionDate.localeCompare(a.injectionDate) || b.createdAt.localeCompare(a.createdAt)),
    [injections, patient.id]
  );

  const branchBatches = useMemo(
    () => stockBatches.filter((b) => b.branchId === patient.branchId),
    [stockBatches, patient.branchId]
  );

  // Prescription modal — doseText MUST start strictly blank with zero suggestions/presets
  const [rxOpen, setRxOpen] = useState(false);
  const [rxForm, setRxForm] = useState({
    medicationName: 'Mounjaro (Tirzepatide)',
    doseText: '',
    frequency: 'أسبوعياً',
    startDate: today,
    durationWeeks: '',
    clinicalIndication: '',
    contraindicationConfirmed: false,
    notes: '',
  });
  const [rxError, setRxError] = useState('');
  const [rxBusy, setRxBusy] = useState(false);

  // Dispense injection modal
  const [injOpen, setInjOpen] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [injForm, setInjForm] = useState({
    prescriptionId: '',
    batchNumber: '',
    expiryDate: '',
    injectionDate: today,
    injectionSite: 'البطن',
    weightKg: '',
    sideEffects: [] as string[],
    sideEffectSeverity: 'none' as SideEffectSeverity,
    sideEffectNotes: '',
    notes: '',
  });
  const [injError, setInjError] = useState('');
  const [injBusy, setInjBusy] = useState(false);

  // Edit side effects only (dose/batch/expiry strictly immutable)
  const [editSeInj, setEditSeInj] = useState<InjectionRecord | null>(null);
  const [seForm, setSeForm] = useState({
    sideEffects: [] as string[],
    sideEffectSeverity: 'none' as SideEffectSeverity,
    sideEffectNotes: '',
  });
  const [seError, setSeError] = useState('');

  if (!canViewMedical) {
    return (
      <div className="flex flex-col items-center justify-center rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-14 text-center">
        <div className="flex h-11 w-11 items-center justify-center rosa-leaf-sm bg-[#F1F4F8] text-[#4E615C]">
          <Lock className="h-5 w-5" />
        </div>
        <h3 className="mt-4 text-sm font-semibold text-[#0B3F3A]">ملف مونجارو والحقن محمي</h3>
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#4E615C]">
          الاطلاع على الوصفات الطبية والحقن مخصص للأدوار الطبية فقط، والوصف والصرف للطبيب ومدير النظام حصراً.
        </p>
      </div>
    );
  }

  const toggleEffect = (list: string[], label: string) =>
    list.includes(label) ? list.filter((x) => x !== label) : [...list, label];

  const handleCreateRx = async (e: React.FormEvent) => {
    e.preventDefault();
    setRxError('');
    const parsed = prescriptionSchema.safeParse(rxForm);
    if (!parsed.success) {
      setRxError(parsed.error.issues[0]?.message || 'راجع بيانات الوصفة الطبية.');
      return;
    }
    setRxBusy(true);
    try {
      await createPrescription(patient.id, {
        medicationName: parsed.data.medicationName,
        doseText: parsed.data.doseText,
        frequency: parsed.data.frequency,
        startDate: parsed.data.startDate,
        durationWeeks:
          parsed.data.durationWeeks === '' || parsed.data.durationWeeks === undefined
            ? undefined
            : Number(parsed.data.durationWeeks),
        clinicalIndication: parsed.data.clinicalIndication,
        contraindicationConfirmed: parsed.data.contraindicationConfirmed,
        notes: parsed.data.notes,
      });
      setRxOpen(false);
      setRxForm({
        medicationName: 'Mounjaro (Tirzepatide)',
        doseText: '',
        frequency: 'أسبوعياً',
        startDate: today,
        durationWeeks: '',
        clinicalIndication: '',
        contraindicationConfirmed: false,
        notes: '',
      });
    } catch (err) {
      setRxError(err instanceof Error ? err.message : 'تعذر إصدار الوصفة.');
    } finally {
      setRxBusy(false);
    }
  };

  const handleDispense = async (e: React.FormEvent) => {
    e.preventDefault();
    setInjError('');
    const parsed = injectionSchema.safeParse({
      ...injForm,
      stockBatchId: selectedBatchId,
    });
    if (!parsed.success) {
      setInjError(parsed.error.issues[0]?.message || 'راجع بيانات الحقنة.');
      return;
    }
    const chosenBatch = branchBatches.find((b) => b.id === selectedBatchId);
    if (!chosenBatch) {
      setInjError('يجب اختيار تشغيلة مسجلة في مخزن الفرع.');
      return;
    }
    if (chosenBatch.quarantined) {
      setInjError(`تم منع الصرف: التشغيلة ${chosenBatch.batchNumber} محجورة.`);
      return;
    }
    // Hard expiry guard read from stockBatch document in addition to context + firestore.rules
    if (
      isBatchExpired(chosenBatch.expiryDate, parsed.data.injectionDate) ||
      isBatchExpired(chosenBatch.expiryDate, today)
    ) {
      setInjError(
        `تم منع الصرف: التشغيلة ${chosenBatch.batchNumber} منتهية الصلاحية بتاريخ ${chosenBatch.expiryDate}. لا يُسمح بصرف أي تشغيلة منتهية.`
      );
      return;
    }
    setInjBusy(true);
    try {
      await dispenseInjection(patient.id, {
        prescriptionId: parsed.data.prescriptionId,
        stockBatchId: chosenBatch.id,
        batchNumber: chosenBatch.batchNumber,
        expiryDate: chosenBatch.expiryDate,
        injectionDate: parsed.data.injectionDate,
        injectionSite: parsed.data.injectionSite,
        weightKg:
          parsed.data.weightKg === '' || parsed.data.weightKg === undefined
            ? undefined
            : Number(parsed.data.weightKg),
        sideEffects: parsed.data.sideEffects,
        sideEffectSeverity: parsed.data.sideEffectSeverity,
        sideEffectNotes: parsed.data.sideEffectNotes,
        notes: parsed.data.notes,
      });
      setInjOpen(false);
    } catch (err) {
      setInjError(err instanceof Error ? err.message : 'تعذر تسجيل الحقنة.');
    } finally {
      setInjBusy(false);
    }
  };

  const handleSaveSideEffects = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSeInj) return;
    setSeError('');
    try {
      await updateInjectionSideEffects(editSeInj.id, seForm);
      setEditSeInj(null);
    } catch (err) {
      setSeError(err instanceof Error ? err.message : 'تعذر تحديث الأعراض الجانبية.');
    }
  };

  const chosenBatchExpired =
    Boolean(injForm.expiryDate) &&
    (isBatchExpired(injForm.expiryDate, injForm.injectionDate || today) ||
      isBatchExpired(injForm.expiryDate, today));

  return (
    <div className="space-y-5">
      {/* Strict Safety Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#F2C9C5] bg-[#FDF3F2] px-4 py-3 text-xs text-[#912018]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-0.5">
          <div className="font-semibold">
            الجرعة يحددها الطبيب المعالج فقط — لا يقدم النظام أي اقتراح جرعات أو حاسبة.
          </div>
          <div>
            صرف أي تشغيلة منتهية الصلاحية محظور تلقائياً في الشاشة وطبقة البيانات وقواعد أمان Firestore.
          </div>
        </div>
      </div>

      {/* Prescriptions */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF1F5] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0B3F3A]">الوصفات الطبية ({myRx.length})</h2>
            {!canPrescribe && (
              <p className="mt-0.5 text-[11px] text-[#8896AA]">
                عرض للقراءة فقط — إصدار الوصفة وتعديلها متاحان للطبيب ومدير النظام حصراً.
              </p>
            )}
          </div>
          {canPrescribe && (
            <button
              type="button"
              onClick={() => {
                setRxError('');
                setRxForm((f) => ({ ...f, doseText: '', contraindicationConfirmed: false }));
                setRxOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>إصدار وصفة طبيب</span>
            </button>
          )}
        </div>

        <div className="space-y-3">
          {myRx.map((rx) => {
            const st = RX_STATUS_LABEL[rx.status];
            return (
              <article key={rx.id} className="rosa-leaf-sm border border-[#EDF1F5] bg-[#F8F9F4] p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#0B3F3A]">{rx.medicationName}</span>
                      <span className="rounded-md bg-white border border-[#E2E7DC] px-2 py-0.5 font-semibold text-[#0B3F3A]">
                        الجرعة المحددة طبياً: {rx.doseText}
                      </span>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="mt-1 text-[#4E615C] tabular-nums">
                      {rx.frequency} · بدء {formatArabicDate(rx.startDate)}
                      {rx.durationWeeks ? ` · لمدة ${rx.durationWeeks} أسبوع` : ''} · {rx.doctorName}
                    </div>
                  </div>
                  {canPrescribe && rx.status === 'active' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void updatePrescriptionStatus(rx.id, 'paused')}
                        className="text-[#8F492C] hover:underline cursor-pointer"
                      >
                        إيقاف مؤقت
                      </button>
                      <button
                        type="button"
                        onClick={() => void updatePrescriptionStatus(rx.id, 'stopped', 'إيقاف بواسطة الطبيب')}
                        className="text-[#B42318] hover:underline cursor-pointer"
                      >
                        إنهاء الوصفة
                      </button>
                    </div>
                  )}
                  {canPrescribe && rx.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => void updatePrescriptionStatus(rx.id, 'active')}
                      className="text-[#0B3F3A] hover:underline cursor-pointer"
                    >
                      استئناف
                    </button>
                  )}
                </div>
                <div>
                  <span className="text-[#4E615C]">المسوغ الطبي: </span>
                  <span className="text-[#0B3F3A]">{rx.clinicalIndication}</span>
                </div>
                {rx.notes && <p className="text-[#8896AA]">{rx.notes}</p>}
              </article>
            );
          })}
          {myRx.length === 0 && (
            <p className="py-6 text-center text-xs text-[#8896AA]">لا توجد وصفات مسجلة لهذا المريض.</p>
          )}
        </div>
      </section>

      {/* Injections & Side Effects */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF1F5] pb-3">
          <div className="flex items-center gap-2">
            <Syringe className="h-4 w-4 text-[#0B3F3A]" />
            <h2 className="text-sm font-semibold text-[#0B3F3A]">سجل الحقن والتشغيلات والأعراض الجانبية ({myInjections.length})</h2>
          </div>
          {canPrescribe && activeRx.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setInjError('');
                setSelectedBatchId('');
                setInjForm({
                  prescriptionId: activeRx[0].id,
                  batchNumber: '',
                  expiryDate: '',
                  injectionDate: today,
                  injectionSite: 'البطن',
                  weightKg: '',
                  sideEffects: [],
                  sideEffectSeverity: 'none',
                  sideEffectNotes: '',
                  notes: '',
                });
                setInjOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>صرف وتسجيل حقنة</span>
            </button>
          )}
        </div>

        <div className="space-y-3">
          {myInjections.map((inj) => {
            const sev = SEVERITY_LABEL[inj.sideEffectSeverity];
            return (
              <article key={inj.id} className="rosa-leaf-sm border border-[#EDF1F5] bg-[#F8F9F4] p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#0B3F3A]">{inj.medicationName}</span>
                      <span className="text-[#0B3F3A] font-medium">({inj.doseText})</span>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${sev.className}`}>
                        الأعراض الجانبية: {sev.label}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[#4E615C] tabular-nums">
                      <span>تاريخ الحقن: {formatArabicDate(inj.injectionDate)}</span>
                      <span>التشغيلة: <strong dir="ltr">{inj.batchNumber}</strong></span>
                      <span>الصلاحية: {formatArabicDate(inj.expiryDate)}</span>
                      <span>الموضع: {inj.injectionSite}</span>
                      {inj.weightKg !== undefined && <span>الوزن: {inj.weightKg} كجم</span>}
                    </div>
                  </div>
                  {canPrescribe && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditSeInj(inj);
                        setSeForm({
                          sideEffects: inj.sideEffects || [],
                          sideEffectSeverity: inj.sideEffectSeverity,
                          sideEffectNotes: inj.sideEffectNotes || '',
                        });
                        setSeError('');
                      }}
                      className="inline-flex items-center gap-1 text-[#0B3F3A] hover:underline cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" />
                      <span>تحديث الأعراض</span>
                    </button>
                  )}
                </div>

                {inj.sideEffects.length > 0 && (
                  <div className="text-[#0B3F3A]">
                    الأعراض المسجلة: {inj.sideEffects.join('، ')}
                  </div>
                )}
                {inj.sideEffectNotes && <div className="text-[#4E615C]">{inj.sideEffectNotes}</div>}
                {inj.notes && <div className="text-[#8896AA]">{inj.notes}</div>}
              </article>
            );
          })}
          {myInjections.length === 0 && (
            <p className="py-6 text-center text-xs text-[#8896AA]">لا توجد حقن مسجلة بعد.</p>
          )}
        </div>
      </section>

      {/* Modal: Create Prescription (NO dose presets or defaults) */}
      {rxOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إصدار وصفة طبية (بواسطة الطبيب فقط)</h3>
              <button type="button" onClick={() => setRxOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleCreateRx} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">اسم الدواء</label>
                <input
                  value={rxForm.medicationName}
                  onChange={(e) => setRxForm({ ...rxForm, medicationName: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">
                  الجرعة (إدخال يدوي من الطبيب فقط) *
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  value={rxForm.doseText}
                  onChange={(e) => setRxForm({ ...rxForm, doseText: e.target.value })}
                  placeholder="يكتبه الطبيب يدوياً"
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={rxForm.frequency}
                  onChange={(e) => setRxForm({ ...rxForm, frequency: e.target.value })}
                  placeholder="التكرار"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs"
                />
                <input
                  type="date"
                  value={rxForm.startDate}
                  onChange={(e) => setRxForm({ ...rxForm, startDate: e.target.value })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  max={104}
                  value={rxForm.durationWeeks}
                  onChange={(e) => setRxForm({ ...rxForm, durationWeeks: e.target.value })}
                  placeholder="المدة (أسبوع)"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums"
                />
              </div>
              <textarea
                rows={2}
                value={rxForm.clinicalIndication}
                onChange={(e) => setRxForm({ ...rxForm, clinicalIndication: e.target.value })}
                placeholder="المسوغ الطبي / التقييم السريري *"
                className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                value={rxForm.notes}
                onChange={(e) => setRxForm({ ...rxForm, notes: e.target.value })}
                placeholder="تعليمات الطبيب للمريض"
                className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-xs"
              />
              <label className="flex items-start gap-2 rosa-leaf-sm border border-[#F2C9C5] bg-[#FDF3F2] p-3 text-xs text-[#912018] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rxForm.contraindicationConfirmed}
                  onChange={(e) =>
                    setRxForm({ ...rxForm, contraindicationConfirmed: e.target.checked })
                  }
                  className="mt-0.5 accent-[#912018]"
                />
                <span>أؤكد مراجعة الموانع الطبية والتاريخ المرضي والأدوية الحالية للمريض قبل إصدار هذه الوصفة.</span>
              </label>
              {rxError && <p className="text-xs font-medium text-[#B42318]">{rxError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRxOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" disabled={rxBusy} className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white disabled:opacity-60 cursor-pointer">
                  {rxBusy ? 'جاري الحفظ...' : 'اعتماد الوصفة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Dispense Injection */}
      {injOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">صرف وتسجيل حقنة</h3>
              <button type="button" onClick={() => setInjOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleDispense} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">الوصفة النشطة</label>
                <select
                  value={injForm.prescriptionId}
                  onChange={(e) => setInjForm({ ...injForm, prescriptionId: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs"
                >
                  {activeRx.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.medicationName} — {r.doseText} ({r.frequency})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">
                  التشغيلة المسجلة في المخزن * (تُقرأ الصلاحية من وثيقة التشغيلة)
                </label>
                <select
                  required
                  value={selectedBatchId}
                  onChange={(e) => {
                    const bid = e.target.value;
                    setSelectedBatchId(bid);
                    const batch = branchBatches.find((b) => b.id === bid);
                    setInjForm((f) => ({
                      ...f,
                      batchNumber: batch ? batch.batchNumber : '',
                      expiryDate: batch ? batch.expiryDate : '',
                    }));
                  }}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs"
                >
                  <option value="">اختر تشغيلة من مخزن الفرع</option>
                  {branchBatches.map((b) => {
                    const exp = isBatchExpired(b.expiryDate, today);
                    return (
                      <option key={b.id} value={b.id}>
                        {b.itemName} — {b.batchNumber} (صلاحية {b.expiryDate} · رصيد {b.quantity})
                        {b.quarantined ? ' — محجورة' : exp ? ' — منتهية الصلاحية' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">رقم التشغيلة (من المخزن)</label>
                  <input
                    dir="ltr"
                    readOnly
                    value={injForm.batchNumber}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#E2E7DC] bg-[#F5F7FA] px-3 text-xs tabular-nums text-[#4E615C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">تاريخ الانتهاء (من المخزن)</label>
                  <input
                    type="date"
                    readOnly
                    value={injForm.expiryDate}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#E2E7DC] bg-[#F5F7FA] px-3 text-xs tabular-nums text-[#4E615C]"
                  />
                </div>
              </div>

              {chosenBatchExpired && (
                <div className="flex items-start gap-2 rosa-leaf-sm border border-[#F2C9C5] bg-[#FDF3F2] px-3 py-2.5 text-xs font-medium text-[#912018]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>هذه التشغيلة منتهية الصلاحية — سيتم رفض الصرف لحماية سلامة المريض.</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  value={injForm.injectionDate}
                  onChange={(e) => setInjForm({ ...injForm, injectionDate: e.target.value })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums"
                />
                <input
                  value={injForm.injectionSite}
                  onChange={(e) => setInjForm({ ...injForm, injectionSite: e.target.value })}
                  placeholder="موضع الحقن"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs"
                />
                <input
                  type="number"
                  step="0.1"
                  value={injForm.weightKg}
                  onChange={(e) => setInjForm({ ...injForm, weightKg: e.target.value })}
                  placeholder="الوزن (كجم)"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums"
                />
              </div>

              <div className="space-y-2 border-t border-[#EDF1F5] pt-3">
                <div className="text-xs font-medium text-[#0B3F3A]">الأعراض الجانبية (اختياري)</div>
                <div className="flex flex-wrap gap-2">
                  {SIDE_EFFECT_OPTIONS.map((eff) => {
                    const checked = injForm.sideEffects.includes(eff);
                    return (
                      <label
                        key={eff}
                        className={`inline-flex items-center gap-1.5 rosa-leaf-sm border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                          checked
                            ? 'border-[#0B3F3A] bg-[#E7F0EC] text-[#0B3F3A]'
                            : 'border-[#E2E7DC] bg-white text-[#4E615C]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setInjForm((f) => ({
                              ...f,
                              sideEffects: toggleEffect(f.sideEffects, eff),
                            }))
                          }
                          className="accent-[#0B3F3A]"
                        />
                        <span>{eff}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={injForm.sideEffectSeverity}
                    onChange={(e) =>
                      setInjForm({ ...injForm, sideEffectSeverity: e.target.value as SideEffectSeverity })
                    }
                    className="min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] bg-white px-2 text-xs"
                  >
                    <option value="none">شدة: لا توجد</option>
                    <option value="mild">شدة: خفيفة</option>
                    <option value="moderate">شدة: متوسطة</option>
                    <option value="severe">شدة: شديدة</option>
                  </select>
                  <input
                    value={injForm.sideEffectNotes}
                    onChange={(e) => setInjForm({ ...injForm, sideEffectNotes: e.target.value })}
                    placeholder="تفاصيل الأعراض"
                    className="col-span-2 min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs"
                  />
                </div>
              </div>

              <input
                value={injForm.notes}
                onChange={(e) => setInjForm({ ...injForm, notes: e.target.value })}
                placeholder="ملاحظات الجلسة"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs"
              />

              {injError && (
                <div className="rosa-leaf-sm border border-[#F2C9C5] bg-[#FDF3F2] px-3 py-2 text-xs font-medium text-[#912018]">
                  {injError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setInjOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={injBusy}
                  className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
                >
                  {injBusy ? 'جاري التحقق والصرف...' : 'تأكيد صرف الحقنة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Update Side Effects ONLY (dose/batch/expiry read-only) */}
      {editSeInj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تحديث الأعراض الجانبية</h3>
              <button type="button" onClick={() => setEditSeInj(null)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleSaveSideEffects} className="mt-4 space-y-3">
              <div className="rosa-leaf-sm bg-[#F8F9F4] border border-[#EDF1F5] p-3 text-[11px] text-[#4E615C] tabular-nums">
                الجرعة (<strong className="text-[#0B3F3A]">{editSeInj.doseText}</strong>) والتشغيلة (
                <strong dir="ltr" className="text-[#0B3F3A]">{editSeInj.batchNumber}</strong>) وتاريخ الصلاحية (
                <strong className="text-[#0B3F3A]">{editSeInj.expiryDate}</strong>) غير قابلة للتعديل بعد الصرف.
              </div>
              <div className="flex flex-wrap gap-2">
                {SIDE_EFFECT_OPTIONS.map((eff) => {
                  const checked = seForm.sideEffects.includes(eff);
                  return (
                    <label
                      key={eff}
                      className={`inline-flex items-center gap-1.5 rosa-leaf-sm border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                        checked
                          ? 'border-[#0B3F3A] bg-[#E7F0EC] text-[#0B3F3A]'
                          : 'border-[#E2E7DC] bg-white text-[#4E615C]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSeForm((f) => ({
                            ...f,
                            sideEffects: toggleEffect(f.sideEffects, eff),
                          }))
                        }
                        className="accent-[#0B3F3A]"
                      />
                      <span>{eff}</span>
                    </label>
                  );
                })}
              </div>
              <select
                value={seForm.sideEffectSeverity}
                onChange={(e) =>
                  setSeForm({ ...seForm, sideEffectSeverity: e.target.value as SideEffectSeverity })
                }
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-xs"
              >
                <option value="none">شدة: لا توجد</option>
                <option value="mild">شدة: خفيفة</option>
                <option value="moderate">شدة: متوسطة</option>
                <option value="severe">شدة: شديدة</option>
              </select>
              <textarea
                rows={2}
                value={seForm.sideEffectNotes}
                onChange={(e) => setSeForm({ ...seForm, sideEffectNotes: e.target.value })}
                placeholder="ملاحظات الأعراض الجانبية والمتابعة"
                className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-xs"
              />
              {seError && <p className="text-xs text-[#B42318]">{seError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditSeInj(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  حفظ الأعراض
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
