import { useMemo, useState } from 'react';
import { Lock, Plus, Trash2, X, Scale, Utensils, Activity, Dumbbell } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { formatArabicDate } from '../lib/money';
import { computeBmi } from '../lib/clinical';
import {
  dietPlanSchema,
  exercisePlanSchema,
  measurementSchema,
  physioAssessmentSchema,
} from '../lib/validation';
import { todayYmd } from '../lib/seedData';
import type { ExerciseItem, Patient } from '../types/domain';

interface Props {
  patient: Patient;
}

type SubTab = 'measurements' | 'diet' | 'physio' | 'exercise';

const toOptNum = (v: unknown): number | undefined => {
  if (v === '' || v === undefined || v === null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export function PatientSlimmingPhysioTab({ patient }: Props) {
  const {
    session,
    getPatientMedicalProfile,
    measurements,
    dietPlans,
    physioAssessments,
    exercisePlans,
    addMeasurement,
    addDietPlan,
    addPhysioAssessment,
    addExercisePlan,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canViewMedical = Boolean(roleMeta?.canViewMedical);
  const canEditMedical = Boolean(roleMeta?.canEditMedical);
  const profile = getPatientMedicalProfile(patient.id);

  const [subTab, setSubTab] = useState<SubTab>('measurements');

  // Measurements
  const [mOpen, setMOpen] = useState(false);
  const [mForm, setMForm] = useState({
    date: todayYmd(),
    weightKg: '',
    heightCm: profile?.heightCm ? String(profile.heightCm) : '',
    bodyFatPct: '',
    muscleMassKg: '',
    bodyWaterPct: '',
    visceralFatLevel: '',
    bmrKcal: '',
    waistCm: '',
    hipCm: '',
    chestCm: '',
    armCm: '',
    thighCm: '',
    notes: '',
  });
  const [mError, setMError] = useState('');

  // Diet
  const [dOpen, setDOpen] = useState(false);
  const [dForm, setDForm] = useState({
    title: '',
    startDate: todayYmd(),
    endDate: '',
    dailyCalories: '',
    proteinG: '',
    carbsG: '',
    fatsG: '',
    waterLiters: '2.5',
    breakfast: '',
    snack1: '',
    lunch: '',
    snack2: '',
    dinner: '',
    notes: '',
  });
  const [dError, setDError] = useState('');

  // Physio
  const [pOpen, setPOpen] = useState(false);
  const [pForm, setPForm] = useState({
    date: todayYmd(),
    chiefArea: '',
    painScore: '5',
    rangeOfMotion: '',
    postureNotes: '',
    functionalTests: '',
    treatmentGoals: '',
    planNotes: '',
  });
  const [pError, setPError] = useState('');

  // Exercise
  const [exOpen, setExOpen] = useState(false);
  const [exForm, setExForm] = useState({
    title: '',
    startDate: todayYmd(),
    targetArea: '',
    frequencyPerWeek: '4',
    precautions: '',
  });
  const [exRows, setExRows] = useState<ExerciseItem[]>([
    { name: '', sets: '3', reps: '12', notes: '' },
  ]);
  const [exError, setExError] = useState('');

  const myMeasurements = useMemo(
    () =>
      measurements
        .filter((m) => m.patientId === patient.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [measurements, patient.id]
  );

  const myDiets = useMemo(
    () =>
      dietPlans
        .filter((d) => d.patientId === patient.id)
        .sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [dietPlans, patient.id]
  );

  const myPhysio = useMemo(
    () =>
      physioAssessments
        .filter((p) => p.patientId === patient.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [physioAssessments, patient.id]
  );

  const myExercises = useMemo(
    () =>
      exercisePlans
        .filter((e) => e.patientId === patient.id)
        .sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [exercisePlans, patient.id]
  );

  if (!canViewMedical) {
    return (
      <div className="flex flex-col items-center justify-center rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-14 text-center">
        <div className="flex h-11 w-11 items-center justify-center rosa-leaf-sm bg-[#F1F4F8] text-[#4E615C]">
          <Lock className="h-5 w-5" />
        </div>
        <h3 className="mt-4 text-sm font-semibold text-[#0B3F3A]">القياسات والأنظمة العلاجية محمية</h3>
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#4E615C]">
          محتوى InBody والنظام الغذائي وتقييم العلاج الطبيعي والتمارين مخصص للأدوار الطبية فقط.
        </p>
      </div>
    );
  }

  const handleSaveMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    setMError('');
    const parsed = measurementSchema.safeParse(mForm);
    if (!parsed.success) {
      setMError(parsed.error.issues[0]?.message || 'راجع القيم المدخلة.');
      return;
    }
    try {
      await addMeasurement(patient.id, {
        date: parsed.data.date,
        weightKg: parsed.data.weightKg,
        heightCm: toOptNum(parsed.data.heightCm),
        bodyFatPct: toOptNum(parsed.data.bodyFatPct),
        muscleMassKg: toOptNum(parsed.data.muscleMassKg),
        bodyWaterPct: toOptNum(parsed.data.bodyWaterPct),
        visceralFatLevel: toOptNum(parsed.data.visceralFatLevel),
        bmrKcal: toOptNum(parsed.data.bmrKcal),
        waistCm: toOptNum(parsed.data.waistCm),
        hipCm: toOptNum(parsed.data.hipCm),
        chestCm: toOptNum(parsed.data.chestCm),
        armCm: toOptNum(parsed.data.armCm),
        thighCm: toOptNum(parsed.data.thighCm),
        notes: parsed.data.notes,
      });
      setMOpen(false);
    } catch (err) {
      setMError(err instanceof Error ? err.message : 'تعذر حفظ القياس.');
    }
  };

  const handleSaveDiet = async (e: React.FormEvent) => {
    e.preventDefault();
    setDError('');
    const parsed = dietPlanSchema.safeParse(dForm);
    if (!parsed.success) {
      setDError(parsed.error.issues[0]?.message || 'راجع بيانات النظام الغذائي.');
      return;
    }
    try {
      await addDietPlan(patient.id, {
        title: parsed.data.title,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        dailyCalories: toOptNum(parsed.data.dailyCalories),
        proteinG: toOptNum(parsed.data.proteinG),
        carbsG: toOptNum(parsed.data.carbsG),
        fatsG: toOptNum(parsed.data.fatsG),
        waterLiters: toOptNum(parsed.data.waterLiters),
        breakfast: parsed.data.breakfast,
        snack1: parsed.data.snack1,
        lunch: parsed.data.lunch,
        snack2: parsed.data.snack2,
        dinner: parsed.data.dinner,
        notes: parsed.data.notes,
      });
      setDOpen(false);
    } catch (err) {
      setDError(err instanceof Error ? err.message : 'تعذر حفظ النظام الغذائي.');
    }
  };

  const handleSavePhysio = async (e: React.FormEvent) => {
    e.preventDefault();
    setPError('');
    const parsed = physioAssessmentSchema.safeParse(pForm);
    if (!parsed.success) {
      setPError(parsed.error.issues[0]?.message || 'راجع بيانات التقييم.');
      return;
    }
    try {
      await addPhysioAssessment(patient.id, parsed.data);
      setPOpen(false);
    } catch (err) {
      setPError(err instanceof Error ? err.message : 'تعذر حفظ التقييم.');
    }
  };

  const handleSaveExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    setExError('');
    const parsed = exercisePlanSchema.safeParse(exForm);
    if (!parsed.success) {
      setExError(parsed.error.issues[0]?.message || 'راجع بيانات برنامج التمارين.');
      return;
    }
    const cleanRows = exRows
      .map((r) => ({
        name: r.name.trim(),
        sets: r.sets.trim(),
        reps: r.reps.trim(),
        notes: r.notes.trim(),
      }))
      .filter((r) => r.name.length > 0);
    if (cleanRows.length === 0) {
      setExError('أضف تمريناً واحداً على الأقل.');
      return;
    }
    try {
      await addExercisePlan(patient.id, { ...parsed.data, exercises: cleanRows });
      setExOpen(false);
      setExRows([{ name: '', sets: '3', reps: '12', notes: '' }]);
    } catch (err) {
      setExError(err instanceof Error ? err.message : 'تعذر حفظ برنامج التمارين.');
    }
  };

  const previewBmi = computeBmi(Number(mForm.weightKg), Number(mForm.heightCm) || profile?.heightCm);

  const subTabs: { key: SubTab; label: string; icon: typeof Scale; count: number }[] = [
    { key: 'measurements', label: 'قياسات وInBody', icon: Scale, count: myMeasurements.length },
    { key: 'diet', label: 'النظام الغذائي', icon: Utensils, count: myDiets.length },
    { key: 'physio', label: 'تقييم العلاج الطبيعي', icon: Activity, count: myPhysio.length },
    { key: 'exercise', label: 'برنامج التمارين', icon: Dumbbell, count: myExercises.length },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`inline-flex items-center gap-1.5 rosa-leaf-sm border px-3.5 py-2 text-xs font-medium cursor-pointer transition-colors ${
                active
                  ? 'border-[#0B3F3A] bg-[#E7F0EC] text-[#0B3F3A]'
                  : 'border-[#E2E7DC] bg-white text-[#4E615C] hover:text-[#0B3F3A]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
              <span className="tabular-nums opacity-75">({t.count})</span>
            </button>
          );
        })}
      </div>

      {/* Sub-tab: Measurements & InBody */}
      {subTab === 'measurements' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#4E615C]">
              يحسب النظام مؤشر BMI والفرق عن القياس السابق تلقائياً.
            </p>
            {canEditMedical && (
              <button
                type="button"
                onClick={() => {
                  setMError('');
                  setMOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>تسجيل قياس جديد</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto rosa-leaf-card border border-[#E2E7DC] bg-white">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#EDF1F5] bg-[#F8F9F4] text-[#4E615C]">
                <tr>
                  <th className="px-4 py-3 font-medium">التاريخ</th>
                  <th className="px-4 py-3 font-medium">الوزن (كجم)</th>
                  <th className="px-4 py-3 font-medium">BMI</th>
                  <th className="px-4 py-3 font-medium">الدهون %</th>
                  <th className="px-4 py-3 font-medium">العضلات (كجم)</th>
                  <th className="px-4 py-3 font-medium">الخصر (سم)</th>
                  <th className="px-4 py-3 font-medium">المسجّل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5] tabular-nums">
                {myMeasurements.map((m, idx) => {
                  const prev = myMeasurements[idx + 1];
                  const weightDelta = prev ? Math.round((m.weightKg - prev.weightKg) * 10) / 10 : null;
                  const fatDelta =
                    prev && m.bodyFatPct !== undefined && prev.bodyFatPct !== undefined
                      ? Math.round((m.bodyFatPct - prev.bodyFatPct) * 10) / 10
                      : null;
                  return (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-medium text-[#0B3F3A] whitespace-nowrap">
                        {formatArabicDate(m.date)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[#0B3F3A]">{m.weightKg}</span>
                        {weightDelta !== null && (
                          <span
                            className={`mr-1.5 text-[11px] ${
                              weightDelta <= 0 ? 'text-[#0B3F3A]' : 'text-[#8F492C]'
                            }`}
                          >
                            ({weightDelta > 0 ? `+${weightDelta}` : weightDelta} كجم)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#0B3F3A]">{m.bmi ?? '—'}</td>
                      <td className="px-4 py-3">
                        {m.bodyFatPct !== undefined ? `${m.bodyFatPct}%` : '—'}
                        {fatDelta !== null && (
                          <span
                            className={`mr-1.5 text-[11px] ${
                              fatDelta <= 0 ? 'text-[#0B3F3A]' : 'text-[#8F492C]'
                            }`}
                          >
                            ({fatDelta > 0 ? `+${fatDelta}` : fatDelta}%)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#0B3F3A]">
                        {m.muscleMassKg !== undefined ? m.muscleMassKg : '—'}
                      </td>
                      <td className="px-4 py-3 text-[#0B3F3A]">
                        {m.waistCm !== undefined ? m.waistCm : '—'}
                      </td>
                      <td className="px-4 py-3 text-[#4E615C] whitespace-nowrap">{m.recordedByName}</td>
                    </tr>
                  );
                })}
                {myMeasurements.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#8896AA]">
                      لا توجد قياسات مسجلة بعد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab: Diet Plans */}
      {subTab === 'diet' && (
        <div className="space-y-4">
          <div className="flex items-center justify-end">
            {canEditMedical && (
              <button
                type="button"
                onClick={() => {
                  setDError('');
                  setDOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة نظام غذائي</span>
              </button>
            )}
          </div>
          {myDiets.map((d) => (
            <article key={d.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF1F5] pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#0B3F3A]">{d.title}</h3>
                  <div className="mt-0.5 text-[#4E615C] tabular-nums">
                    بدء {formatArabicDate(d.startDate)}
                    {d.endDate ? ` حتى ${formatArabicDate(d.endDate)}` : ''} · {d.createdByName}
                  </div>
                </div>
                <span className="rounded-md bg-[#E7F0EC] px-2 py-0.5 text-[11px] font-medium text-[#0B3F3A]">
                  {d.status === 'active' ? 'ساري' : 'مؤرشف'}
                </span>
              </div>
              <div className="flex flex-wrap gap-4 tabular-nums text-[#0B3F3A]">
                {d.dailyCalories !== undefined && <span>السعرات: <strong>{d.dailyCalories}</strong> ك.س</span>}
                {d.proteinG !== undefined && <span>بروتين: <strong>{d.proteinG}جم</strong></span>}
                {d.carbsG !== undefined && <span>كارب: <strong>{d.carbsG}جم</strong></span>}
                {d.fatsG !== undefined && <span>دهون: <strong>{d.fatsG}جم</strong></span>}
                {d.waterLiters !== undefined && <span>الماء: <strong>{d.waterLiters} لتر</strong></span>}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { label: 'الإفطار', val: d.breakfast },
                  { label: 'سناك 1', val: d.snack1 },
                  { label: 'الغداء', val: d.lunch },
                  { label: 'سناك 2', val: d.snack2 },
                  { label: 'العشاء', val: d.dinner },
                ]
                  .filter((x) => x.val)
                  .map((slot) => (
                    <div key={slot.label} className="rosa-leaf-sm border border-[#EDF1F5] bg-[#F8F9F4] p-3">
                      <div className="font-semibold text-[#0B3F3A]">{slot.label}</div>
                      <p className="mt-1 text-[#0B3F3A] leading-relaxed">{slot.val}</p>
                    </div>
                  ))}
              </div>
              {d.notes && <p className="text-[#4E615C]">{d.notes}</p>}
            </article>
          ))}
          {myDiets.length === 0 && (
            <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-5 py-10 text-center text-xs text-[#8896AA]">
              لا توجد أنظمة غذائية مسجلة بعد.
            </div>
          )}
        </div>
      )}

      {/* Sub-tab: Physio Assessments */}
      {subTab === 'physio' && (
        <div className="space-y-4">
          <div className="flex items-center justify-end">
            {canEditMedical && (
              <button
                type="button"
                onClick={() => {
                  setPError('');
                  setPOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>تقييم علاج طبيعي جديد</span>
              </button>
            )}
          </div>
          {myPhysio.map((p) => (
            <article key={p.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF1F5] pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#0B3F3A]">{p.chiefArea}</h3>
                  <div className="mt-0.5 text-[#4E615C] tabular-nums">
                    {formatArabicDate(p.date)} · {p.clinicianName}
                  </div>
                </div>
                <span className="rosa-leaf-sm bg-[#FDF3F2] px-2.5 py-1 text-xs font-semibold text-[#912018] tabular-nums">
                  درجة الألم: {p.painScore} / 10
                </span>
              </div>
              {p.rangeOfMotion && (
                <div><span className="font-medium text-[#4E615C]">المدى الحركي (ROM): </span>{p.rangeOfMotion}</div>
              )}
              {p.postureNotes && (
                <div><span className="font-medium text-[#4E615C]">القوام: </span>{p.postureNotes}</div>
              )}
              {p.functionalTests && (
                <div><span className="font-medium text-[#4E615C]">الاختبارات الوظيفية: </span>{p.functionalTests}</div>
              )}
              {p.treatmentGoals && (
                <div><span className="font-medium text-[#0B3F3A]">أهداف العلاج: </span>{p.treatmentGoals}</div>
              )}
              {p.planNotes && <p className="text-[#4E615C]">{p.planNotes}</p>}
            </article>
          ))}
          {myPhysio.length === 0 && (
            <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-5 py-10 text-center text-xs text-[#8896AA]">
              لا توجد تقييمات علاج طبيعي مسجلة بعد.
            </div>
          )}
        </div>
      )}

      {/* Sub-tab: Exercise Plans */}
      {subTab === 'exercise' && (
        <div className="space-y-4">
          <div className="flex items-center justify-end">
            {canEditMedical && (
              <button
                type="button"
                onClick={() => {
                  setExError('');
                  setExOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة برنامج تمارين</span>
              </button>
            )}
          </div>
          {myExercises.map((ex) => (
            <article key={ex.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF1F5] pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#0B3F3A]">{ex.title}</h3>
                  <div className="mt-0.5 text-[#4E615C] tabular-nums">
                    {ex.targetArea} · {ex.frequencyPerWeek} مرات/أسبوع · بدء {formatArabicDate(ex.startDate)} · {ex.createdByName}
                  </div>
                </div>
              </div>
              <div className="divide-y divide-[#EDF1F5]">
                {ex.exercises.map((item, i) => (
                  <div key={i} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <span className="font-semibold text-[#0B3F3A]">{item.name}</span>
                      {item.notes && <span className="mr-2 text-[#4E615C]">— {item.notes}</span>}
                    </div>
                    <span className="text-[#0B3F3A] font-medium tabular-nums whitespace-nowrap">
                      {item.sets} مجموعات × {item.reps}
                    </span>
                  </div>
                ))}
              </div>
              {ex.precautions && (
                <div className="rosa-leaf-sm bg-[#FDF3F2] border border-[#F2C9C5] p-2.5 text-[#912018]">
                  <strong>احتياطات: </strong>{ex.precautions}
                </div>
              )}
            </article>
          ))}
          {myExercises.length === 0 && (
            <div className="rosa-leaf-card border border-[#E2E7DC] bg-white px-5 py-10 text-center text-xs text-[#8896AA]">
              لا توجد برامج تمارين مسجلة بعد.
            </div>
          )}
        </div>
      )}

      {/* Modal: Measurement */}
      {mOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تسجيل قياس وInBody</h3>
              <button type="button" onClick={() => setMOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleSaveMeasurement} className="mt-4 space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="date"
                  value={mForm.date}
                  onChange={(e) => setMForm({ ...mForm, date: e.target.value })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums"
                />
                <input
                  type="number"
                  step="0.1"
                  value={mForm.weightKg}
                  onChange={(e) => setMForm({ ...mForm, weightKg: e.target.value })}
                  placeholder="الوزن (كجم) *"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
                <input
                  type="number"
                  value={mForm.heightCm}
                  onChange={(e) => setMForm({ ...mForm, heightCm: e.target.value })}
                  placeholder="الطول (سم)"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              {previewBmi !== null && (
                <div className="rosa-leaf-sm bg-[#E7F0EC] px-3 py-2 text-xs font-medium text-[#0B3F3A] tabular-nums">
                  مؤشر كتلة الجسم المحسوب تلقائياً (BMI): {previewBmi}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <input type="number" step="0.1" value={mForm.bodyFatPct} onChange={(e) => setMForm({ ...mForm, bodyFatPct: e.target.value })} placeholder="الدهون %" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="number" step="0.1" value={mForm.muscleMassKg} onChange={(e) => setMForm({ ...mForm, muscleMassKg: e.target.value })} placeholder="العضلات (كجم)" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="number" step="0.1" value={mForm.bodyWaterPct} onChange={(e) => setMForm({ ...mForm, bodyWaterPct: e.target.value })} placeholder="الماء %" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="number" value={mForm.visceralFatLevel} onChange={(e) => setMForm({ ...mForm, visceralFatLevel: e.target.value })} placeholder="الدهون الحشوية" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="number" value={mForm.bmrKcal} onChange={(e) => setMForm({ ...mForm, bmrKcal: e.target.value })} placeholder="الحرق BMR" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="number" step="0.1" value={mForm.waistCm} onChange={(e) => setMForm({ ...mForm, waistCm: e.target.value })} placeholder="الخصر (سم)" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="number" step="0.1" value={mForm.hipCm} onChange={(e) => setMForm({ ...mForm, hipCm: e.target.value })} placeholder="الأرداف (سم)" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="number" step="0.1" value={mForm.chestCm} onChange={(e) => setMForm({ ...mForm, chestCm: e.target.value })} placeholder="الصدر (سم)" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="number" step="0.1" value={mForm.armCm} onChange={(e) => setMForm({ ...mForm, armCm: e.target.value })} placeholder="الذراع (سم)" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
              </div>
              <input
                value={mForm.notes}
                onChange={(e) => setMForm({ ...mForm, notes: e.target.value })}
                placeholder="ملاحظات"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {mError && <p className="text-xs text-[#B42318]">{mError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">حفظ القياس</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Diet Plan */}
      {dOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إضافة نظام غذائي</h3>
              <button type="button" onClick={() => setDOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSaveDiet} className="mt-4 space-y-3">
              <input value={dForm.title} onChange={(e) => setDForm({ ...dForm, title: e.target.value })} placeholder="عنوان النظام" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm" />
              <div className="grid grid-cols-2 gap-3">
                <input type="date" value={dForm.startDate} onChange={(e) => setDForm({ ...dForm, startDate: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <input type="date" value={dForm.endDate} onChange={(e) => setDForm({ ...dForm, endDate: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
              </div>
              <div className="grid grid-cols-5 gap-2">
                <input type="number" value={dForm.dailyCalories} onChange={(e) => setDForm({ ...dForm, dailyCalories: e.target.value })} placeholder="سعرات" className="min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input type="number" value={dForm.proteinG} onChange={(e) => setDForm({ ...dForm, proteinG: e.target.value })} placeholder="بروتين" className="min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input type="number" value={dForm.carbsG} onChange={(e) => setDForm({ ...dForm, carbsG: e.target.value })} placeholder="كارب" className="min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input type="number" value={dForm.fatsG} onChange={(e) => setDForm({ ...dForm, fatsG: e.target.value })} placeholder="دهون" className="min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input type="number" step="0.1" value={dForm.waterLiters} onChange={(e) => setDForm({ ...dForm, waterLiters: e.target.value })} placeholder="لتر ماء" className="min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
              </div>
              <textarea rows={2} value={dForm.breakfast} onChange={(e) => setDForm({ ...dForm, breakfast: e.target.value })} placeholder="الإفطار" className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-1.5 text-xs" />
              <input value={dForm.snack1} onChange={(e) => setDForm({ ...dForm, snack1: e.target.value })} placeholder="سناك 1" className="min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              <textarea rows={2} value={dForm.lunch} onChange={(e) => setDForm({ ...dForm, lunch: e.target.value })} placeholder="الغداء" className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-1.5 text-xs" />
              <input value={dForm.snack2} onChange={(e) => setDForm({ ...dForm, snack2: e.target.value })} placeholder="سناك 2" className="min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              <textarea rows={2} value={dForm.dinner} onChange={(e) => setDForm({ ...dForm, dinner: e.target.value })} placeholder="العشاء" className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-1.5 text-xs" />
              <input value={dForm.notes} onChange={(e) => setDForm({ ...dForm, notes: e.target.value })} placeholder="ملاحظات عامة" className="min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              {dError && <p className="text-xs text-[#B42318]">{dError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">حفظ النظام</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Physio Assessment */}
      {pOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تقييم علاج طبيعي</h3>
              <button type="button" onClick={() => setPOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSavePhysio} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input type="date" value={pForm.date} onChange={(e) => setPForm({ ...pForm, date: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs tabular-nums" />
                <div>
                  <label className="text-[11px] text-[#4E615C] tabular-nums">درجة الألم: {pForm.painScore} / 10</label>
                  <input type="range" min={0} max={10} value={pForm.painScore} onChange={(e) => setPForm({ ...pForm, painScore: e.target.value })} className="w-full accent-[#0B3F3A]" />
                </div>
              </div>
              <input value={pForm.chiefArea} onChange={(e) => setPForm({ ...pForm, chiefArea: e.target.value })} placeholder="منطقة الشكوى (مثال: أسفل الظهر)" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm" />
              <textarea rows={2} value={pForm.rangeOfMotion} onChange={(e) => setPForm({ ...pForm, rangeOfMotion: e.target.value })} placeholder="المدى الحركي (ROM)" className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-xs" />
              <input value={pForm.postureNotes} onChange={(e) => setPForm({ ...pForm, postureNotes: e.target.value })} placeholder="ملاحظات القوام" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              <input value={pForm.functionalTests} onChange={(e) => setPForm({ ...pForm, functionalTests: e.target.value })} placeholder="الاختبارات الوظيفية" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              <textarea rows={2} value={pForm.treatmentGoals} onChange={(e) => setPForm({ ...pForm, treatmentGoals: e.target.value })} placeholder="أهداف العلاج" className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-xs" />
              <input value={pForm.planNotes} onChange={(e) => setPForm({ ...pForm, planNotes: e.target.value })} placeholder="ملاحظات الخطة" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              {pError && <p className="text-xs text-[#B42318]">{pError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">حفظ التقييم</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Exercise Plan */}
      {exOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إضافة برنامج تمارين</h3>
              <button type="button" onClick={() => setExOpen(false)} className="cursor-pointer"><X className="h-4 w-4 text-[#4E615C]" /></button>
            </div>
            <form onSubmit={handleSaveExercise} className="mt-4 space-y-3">
              <input value={exForm.title} onChange={(e) => setExForm({ ...exForm, title: e.target.value })} placeholder="عنوان البرنامج" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm" />
              <div className="grid grid-cols-3 gap-2">
                <input type="date" value={exForm.startDate} onChange={(e) => setExForm({ ...exForm, startDate: e.target.value })} className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
                <input value={exForm.targetArea} onChange={(e) => setExForm({ ...exForm, targetArea: e.target.value })} placeholder="المنطقة المستهدفة" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs" />
                <input type="number" min={1} max={7} value={exForm.frequencyPerWeek} onChange={(e) => setExForm({ ...exForm, frequencyPerWeek: e.target.value })} placeholder="مرات/أسبوع" className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums" />
              </div>

              <div className="space-y-2 border-t border-[#EDF1F5] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0B3F3A]">التمارين</span>
                  <button
                    type="button"
                    onClick={() => setExRows((r) => [...r, { name: '', sets: '3', reps: '12', notes: '' }])}
                    className="text-xs font-medium text-[#0B3F3A] hover:underline cursor-pointer"
                  >
                    + إضافة تمرين
                  </button>
                </div>
                {exRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      value={row.name}
                      onChange={(e) =>
                        setExRows((r) => r.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                      }
                      placeholder="اسم التمرين"
                      className="col-span-5 min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs"
                    />
                    <input
                      value={row.sets}
                      onChange={(e) =>
                        setExRows((r) => r.map((x, i) => (i === idx ? { ...x, sets: e.target.value } : x)))
                      }
                      placeholder="مجموعات"
                      className="col-span-2 min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs tabular-nums"
                    />
                    <input
                      value={row.reps}
                      onChange={(e) =>
                        setExRows((r) => r.map((x, i) => (i === idx ? { ...x, reps: e.target.value } : x)))
                      }
                      placeholder="تكرار"
                      className="col-span-4 min-h-[44px] rosa-leaf-sm border border-[#C3CCC0] px-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setExRows((r) => (r.length > 1 ? r.filter((_, i) => i !== idx) : r))}
                      className="col-span-1 flex justify-center text-[#8896AA] hover:text-[#B42318] cursor-pointer"
                      aria-label="حذف صف التمرين"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <input value={exForm.precautions} onChange={(e) => setExForm({ ...exForm, precautions: e.target.value })} placeholder="احتياطات وممنوعات التمرين" className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-xs" />
              {exError && <p className="text-xs text-[#B42318]">{exError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setExOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">إلغاء</button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">حفظ البرنامج</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
