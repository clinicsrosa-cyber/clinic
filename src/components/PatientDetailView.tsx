import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Lock,
  AlertTriangle,
  Plus,
  FileSignature,
  CheckCircle2,
  X,
  CalendarPlus,
  MessageCircle,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import {
  formatArabicDate,
  formatArabicDateTime,
  formatEgp,
  formatEgyptPhoneDisplay,
} from '../lib/money';
import { getRoleMeta } from '../lib/rbac';
import { CONSENT_TEMPLATES, todayYmd } from '../lib/seedData';
import {
  consentInputSchema,
  contraindicationInputSchema,
  medicationInputSchema,
} from '../lib/validation';
import type { ConsentTemplateKey, Severity } from '../types/domain';
import { SignaturePad } from './SignaturePad';
import { QuickBookingModal } from './QuickBookingModal';
import { PatientCardTab } from './PatientCardTab';
import { PatientWalletTab } from './PatientWalletTab';
import { PatientPackagesTab } from './PatientPackagesTab';
import { PatientClinicalTab } from './PatientClinicalTab';
import { PatientSlimmingPhysioTab } from './PatientSlimmingPhysioTab';
import { PatientMounjaroTab } from './PatientMounjaroTab';
import { WhatsAppActionModal } from './WhatsAppActionModal';

interface Props {
  patientId: string;
  onBack: () => void;
}

type TabKey =
  | 'overview'
  | 'card'
  | 'wallet'
  | 'packages'
  | 'clinical'
  | 'slimming_physio'
  | 'mounjaro'
  | 'history'
  | 'medications'
  | 'contraindications'
  | 'consents'
  | 'activity';

const CONTRA_CATEGORY_LABEL = {
  devices: 'أجهزة ونحت',
  injections: 'حقن علاجية',
  exercise: 'تمارين وتأهيل',
  diet: 'نظام غذائي',
  medication: 'تداخل دوائي',
};

const SEVERITY_LABEL: Record<Severity, { text: string; color: string }> = {
  low: { text: 'منخفضة', color: 'text-[#4E615C]' },
  medium: { text: 'متوسطة', color: 'text-[#8F492C]' },
  high: { text: 'مرتفعة', color: 'text-[#B42318]' },
};

export function PatientDetailView({ patientId, onBack }: Props) {
  const {
    session,
    patients,
    branches,
    appointments,
    packageTemplates,
    invoices,
    auditLog,
    getPatientMedicalProfile,
    getPatientConsents,
    savePatient,
    updateMedicalHistory,
    addMedication,
    stopMedication,
    addContraindication,
    toggleContraindication,
    signConsent,
    revokeConsent,
  } = useItqan();

  const patient = patients.find((p) => p.id === patientId);
  const profile = getPatientMedicalProfile(patientId);
  const patientConsents = getPatientConsents(patientId);
  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canViewMedical = Boolean(roleMeta?.canViewMedical);
  const canEditMedical = Boolean(roleMeta?.canEditMedical);
  const canSignConsents = Boolean(roleMeta?.canSignConsents);
  const canBook = Boolean(roleMeta?.canBookAppointments);

  const [tab, setTab] = useState<TabKey>('overview');
  const [bookingOpen, setBookingOpen] = useState(false);
  const [waOpen, setWaOpen] = useState(false);

  // Edit demographics
  const [editingBio, setEditingBio] = useState(false);
  const [bioForm, setBioForm] = useState({
    fullName: patient?.fullName || '',
    phone: patient?.phone || '',
    city: patient?.city || '',
    offerId: patient?.offerId || '',
    whatsappConsent: Boolean(patient?.whatsappConsent),
    emergencyName: patient?.emergencyName || '',
    emergencyPhone: patient?.emergencyPhone || '',
    notes: patient?.notes || '',
  });

  // History form
  const [historyForm, setHistoryForm] = useState({
    bloodType: profile?.bloodType || '',
    chronicText: (profile?.chronicConditions || []).join('، '),
    surgeriesText: (profile?.surgeries || []).join('، '),
    allergiesText: (profile?.allergies || []).join('، '),
    familyHistory: profile?.familyHistory || '',
    lifestyleNotes: profile?.lifestyleNotes || '',
    chiefComplaint: profile?.chiefComplaint || '',
    heightCm: profile?.heightCm ? String(profile.heightCm) : '',
    currentWeightKg: profile?.currentWeightKg ? String(profile.currentWeightKg) : '',
    targetWeightKg: profile?.targetWeightKg ? String(profile.targetWeightKg) : '',
  });

  // Add Medication modal
  const [medOpen, setMedOpen] = useState(false);
  const [medForm, setMedForm] = useState({
    name: '',
    dose: '',
    frequency: '',
    startDate: todayYmd(),
    prescribedBy: session?.fullName || '',
    notes: '',
  });
  const [medError, setMedError] = useState('');

  // Add Contraindication modal
  const [contraOpen, setContraOpen] = useState(false);
  const [contraForm, setContraForm] = useState({
    category: 'devices' as 'devices' | 'injections' | 'exercise' | 'diet' | 'medication',
    title: '',
    severity: 'high' as Severity,
    reason: '',
    affectedServices: '',
  });
  const [contraError, setContraError] = useState('');

  // Sign Consent modal
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentForm, setConsentForm] = useState({
    templateKey: 'privacy' as ConsentTemplateKey,
    signerName: patient?.fullName || '',
    signerRelation: 'self' as 'self' | 'guardian' | 'spouse',
    witnessName: session?.fullName || '',
    signatureDataUrl: '',
  });
  const [consentError, setConsentError] = useState('');

  const patientAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.patientId === patientId)
        .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`)),
    [appointments, patientId]
  );

  const patientAudit = useMemo(
    () => auditLog.filter((l) => l.entityId === patientId).slice(0, 20),
    [auditLog, patientId]
  );

  if (!patient) {
    return (
      <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-10 text-center">
        <p className="text-sm text-[#4E615C]">لم يتم العثور على ملف المريض.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer"
        >
          العودة لقائمة المرضى
        </button>
      </div>
    );
  }

  const branchName = branches.find((b) => b.id === patient.branchId)?.name || patient.branchId;
  const activeContras = (profile?.contraindications || []).filter((c) => c.isActive);
  const selectedTemplate = CONSENT_TEMPLATES.find((t) => t.key === consentForm.templateKey) || CONSENT_TEMPLATES[0];

  const splitList = (text: string) =>
    text
      .split(/[،,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSaveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedOffer = packageTemplates.find((t) => t.id === bioForm.offerId);
    await savePatient(
      {
        branchId: patient.branchId,
        fullName: bioForm.fullName,
        phone: bioForm.phone,
        secondaryPhone: patient.secondaryPhone,
        gender: patient.gender,
        birthDate: patient.birthDate,
        city: bioForm.city,
        source: patient.source,
        offerId: bioForm.offerId || '',
        offerName: selectedOffer?.name || '',
        whatsappConsent: bioForm.whatsappConsent,
        whatsappConsentAt: bioForm.whatsappConsent
          ? patient.whatsappConsentAt || new Date().toISOString()
          : '',
        emergencyName: bioForm.emergencyName,
        emergencyPhone: bioForm.emergencyPhone,
        notes: bioForm.notes,
      },
      patient.id
    );
    setEditingBio(false);
  };

  const handleSaveHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateMedicalHistory(patient.id, {
      bloodType: historyForm.bloodType,
      chronicConditions: splitList(historyForm.chronicText),
      surgeries: splitList(historyForm.surgeriesText),
      allergies: splitList(historyForm.allergiesText),
      familyHistory: historyForm.familyHistory,
      lifestyleNotes: historyForm.lifestyleNotes,
      chiefComplaint: historyForm.chiefComplaint,
      heightCm: historyForm.heightCm ? Number(historyForm.heightCm) : undefined,
      currentWeightKg: historyForm.currentWeightKg ? Number(historyForm.currentWeightKg) : undefined,
      targetWeightKg: historyForm.targetWeightKg ? Number(historyForm.targetWeightKg) : undefined,
    });
  };

  const handleAddMed = async (e: React.FormEvent) => {
    e.preventDefault();
    setMedError('');
    const parsed = medicationInputSchema.safeParse(medForm);
    if (!parsed.success) {
      setMedError(parsed.error.issues[0]?.message || 'راجع بيانات الدواء.');
      return;
    }
    await addMedication(patient.id, parsed.data);
    setMedOpen(false);
    setMedForm({
      name: '',
      dose: '',
      frequency: '',
      startDate: todayYmd(),
      prescribedBy: session?.fullName || '',
      notes: '',
    });
  };

  const handleAddContra = async (e: React.FormEvent) => {
    e.preventDefault();
    setContraError('');
    const parsed = contraindicationInputSchema.safeParse(contraForm);
    if (!parsed.success) {
      setContraError(parsed.error.issues[0]?.message || 'راجع بيانات المانع.');
      return;
    }
    await addContraindication(patient.id, parsed.data);
    setContraOpen(false);
    setContraForm({
      category: 'devices',
      title: '',
      severity: 'high',
      reason: '',
      affectedServices: '',
    });
  };

  const handleSignConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    setConsentError('');
    const parsed = consentInputSchema.safeParse(consentForm);
    if (!parsed.success) {
      setConsentError(parsed.error.issues[0]?.message || 'يرجى استكمال التوقيع وبيانات الموقّع.');
      return;
    }
    await signConsent(patient.id, parsed.data);
    setConsentOpen(false);
    setConsentForm((f) => ({ ...f, signatureDataUrl: '' }));
  };

  const tabs: { key: TabKey; label: string; restricted?: boolean }[] = [
    { key: 'overview', label: 'البيانات الأساسية' },
    { key: 'card', label: 'كارت العضوية' },
    { key: 'wallet', label: 'الرصيد وكشف الحساب' },
    { key: 'packages', label: 'الباقات' },
    { key: 'clinical', label: 'الزيارات والتحاليل', restricted: !canViewMedical },
    { key: 'slimming_physio', label: 'القياسات والأنظمة', restricted: !canViewMedical },
    { key: 'mounjaro', label: 'مونجارو', restricted: !canViewMedical },
    { key: 'history', label: 'التاريخ الطبي', restricted: !canViewMedical },
    { key: 'medications', label: 'الأدوية الحالية', restricted: !canViewMedical },
    { key: 'contraindications', label: 'الموانع الطبية', restricted: !canViewMedical },
    { key: 'consents', label: 'الإقرارات والتوقيع' },
    { key: 'activity', label: 'المواعيد والسجل' },
  ];

  const RestrictedNotice = () => (
    <div className="flex flex-col items-center justify-center rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-14 text-center">
      <div className="flex h-11 w-11 items-center justify-center rosa-leaf-sm bg-[#F1F4F8] text-[#4E615C]">
        <Lock className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-[#0B3F3A]">محتوى طبي محمي</h3>
      <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#4E615C]">
        صلاحية عرض وتعديل التاريخ الطبي والأدوية الحالية والموانع مخصصة لدور الطبيب والأخصائي ومدير
        النظام فقط لحماية خصوصية المرضى.
      </p>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Top Patient Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>العودة إلى قائمة المرضى</span>
          </button>
          <h1 className="mt-2 text-xl font-semibold text-[#0B3F3A]">{patient.fullName}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4E615C] tabular-nums">
            <span>{patient.fileNo}</span>
            <span aria-hidden="true">·</span>
            <span dir="ltr">{formatEgyptPhoneDisplay(patient.phone)}</span>
            <span aria-hidden="true">·</span>
            <span>{branchName}</span>
            <span aria-hidden="true">·</span>
            <span>{patient.gender === 'female' ? 'أنثى' : 'ذكر'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-bold text-[#0B3F3A]">
              الرصيد: {formatEgp(Math.max(0, Math.round(patient.walletBalancePiasters ?? 0)))}
            </span>
            {patient.status === 'merged' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#8F492C]">سجل مدموج ومؤرشف</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {patient.status === 'active' && (
            <button
              type="button"
              onClick={() => setWaOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>واتساب</span>
            </button>
          )}
          {canBook && patient.status === 'active' && (
            <button
              type="button"
              onClick={() => setBookingOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white hover:bg-[#082F2B] whitespace-nowrap cursor-pointer"
            >
              <CalendarPlus className="h-4 w-4" />
              <span>حجز موعد</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Contraindication Alert */}
      {patient.hasActiveContraindication && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#F2C9C5] bg-[#FDF3F2] px-4 py-3 text-xs text-[#912018]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-semibold">تنبيه مانع طبي نشط: </span>
            <span>
              {canViewMedical && activeContras.length > 0
                ? activeContras.map((c) => c.title).join(' — ')
                : 'يوجد مانع طبي مسجل لهذا المريض. يرجى تأكيد مراجعة الطبيب قبل أجهزة النحت أو الحقن.'}
            </span>
          </div>
        </div>
      )}

      {/* Tabs Bar */}
      <div className="border-b border-[#E2E7DC] overflow-x-auto">
        <nav className="flex gap-1 min-w-max" aria-label="تبويبات ملف المريض">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`relative flex items-center gap-1.5 whitespace-nowrap px-4 py-3 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-[#0B3F3A] border-b-2 border-[#0B3F3A]'
                    : 'text-[#4E615C] hover:text-[#0B3F3A] border-b-2 border-transparent'
                }`}
              >
                {t.restricted && <Lock className="h-3 w-3 text-[#8896AA]" />}
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab 1: Overview */}
      {tab === 'overview' && (
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-6">
          <div className="flex items-center justify-between border-b border-[#EDF1F5] pb-4">
            <h2 className="text-sm font-semibold text-[#0B3F3A]">البيانات الشخصية والتواصل</h2>
            <button
              type="button"
              onClick={() => {
                setBioForm({
                  fullName: patient.fullName,
                  phone: patient.phone,
                  city: patient.city,
                  offerId: patient.offerId || '',
                  whatsappConsent: Boolean(patient.whatsappConsent),
                  emergencyName: patient.emergencyName,
                  emergencyPhone: patient.emergencyPhone,
                  notes: patient.notes,
                });
                setEditingBio(!editingBio);
              }}
              className="text-xs font-medium text-[#0B3F3A] hover:underline cursor-pointer"
            >
              {editingBio ? 'إلغاء' : 'تعديل'}
            </button>
          </div>

          {!editingBio ? (
            <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs text-[#4E615C]">الاسم الكامل</dt>
                <dd className="mt-1 font-medium text-[#0B3F3A]">{patient.fullName}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#4E615C]">رقم الموبايل</dt>
                <dd className="mt-1 font-medium text-[#0B3F3A] tabular-nums" dir="ltr">
                  {formatEgyptPhoneDisplay(patient.phone)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#4E615C]">تاريخ الميلاد</dt>
                <dd className="mt-1 text-[#0B3F3A] tabular-nums">
                  {patient.birthDate ? formatArabicDate(patient.birthDate) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#4E615C]">المدينة / المصدر</dt>
                <dd className="mt-1 text-[#0B3F3A]">
                  {patient.city || '—'} · {patient.source || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#4E615C]">جهة اتصال الطوارئ</dt>
                <dd className="mt-1 text-[#0B3F3A]">
                  {patient.emergencyName || '—'}
                  {patient.emergencyPhone && (
                    <span className="mr-1 text-xs text-[#4E615C] tabular-nums" dir="ltr">
                      ({patient.emergencyPhone})
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#4E615C]">العرض الذي جاء منه</dt>
                <dd className="mt-1 font-medium text-[#0B3F3A]">
                  {patient.offerName || 'بدون عرض محدد'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#4E615C]">موافقة رسائل واتساب</dt>
                <dd className="mt-1 font-medium text-[#0B3F3A]">
                  {patient.whatsappConsent ? 'موافق' : 'غير موافق'}
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-xs text-[#4E615C]">ملاحظات إدارية</dt>
                <dd className="mt-1 text-[#0B3F3A]">{patient.notes || 'لا توجد ملاحظات.'}</dd>
              </div>
            </dl>
          ) : (
            <form onSubmit={handleSaveBio} className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">الاسم الكامل</label>
                <input
                  value={bioForm.fullName}
                  onChange={(e) => setBioForm({ ...bioForm, fullName: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">رقم الموبايل</label>
                <input
                  dir="ltr"
                  value={bioForm.phone}
                  onChange={(e) => setBioForm({ ...bioForm, phone: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">المدينة</label>
                <input
                  value={bioForm.city}
                  onChange={(e) => setBioForm({ ...bioForm, city: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">اسم جهة الطوارئ</label>
                <input
                  value={bioForm.emergencyName}
                  onChange={(e) => setBioForm({ ...bioForm, emergencyName: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">رقم الطوارئ</label>
                <input
                  dir="ltr"
                  value={bioForm.emergencyPhone}
                  onChange={(e) => setBioForm({ ...bioForm, emergencyPhone: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">العرض الذي جاء منه</label>
                <select
                  value={bioForm.offerId}
                  onChange={(e) => setBioForm({ ...bioForm, offerId: e.target.value })}
                  className="mt-1 h-11 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  <option value="">بدون عرض محدد</option>
                  {packageTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.isOffer ? ' (عرض)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex min-h-[44px] items-center gap-2 self-end rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-3 text-xs font-semibold text-[#0B3F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bioForm.whatsappConsent}
                  onChange={(e) => setBioForm({ ...bioForm, whatsappConsent: e.target.checked })}
                  className="h-4 w-4 accent-[#0B3F3A]"
                />
                <span>موافقة رسائل واتساب الإدارية</span>
              </label>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#0B3F3A]">ملاحظات</label>
                <textarea
                  rows={2}
                  value={bioForm.notes}
                  onChange={(e) => setBioForm({ ...bioForm, notes: e.target.value })}
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="submit"
                  className="rosa-leaf-btn bg-[#0B3F3A] px-5 py-2 text-sm font-medium text-white hover:bg-[#082F2B] cursor-pointer"
                >
                  حفظ التعديلات
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Tab: Patient QR Card */}
      {tab === 'card' && <PatientCardTab patient={patient} />}

      {/* Tab: Patient Wallet & Account Statement */}
      {tab === 'wallet' && <PatientWalletTab patient={patient} />}

      {/* Tab: Patient Packages & Sessions */}
      {tab === 'packages' && <PatientPackagesTab patient={patient} />}

      {/* Tab: Clinical Visits & Lab Results */}
      {tab === 'clinical' && <PatientClinicalTab patient={patient} />}

      {/* Tab: Slimming, InBody, Diet, Physio & Exercise */}
      {tab === 'slimming_physio' && <PatientSlimmingPhysioTab patient={patient} />}

      {/* Tab: Mounjaro Prescriptions & Injections */}
      {tab === 'mounjaro' && <PatientMounjaroTab patient={patient} />}

      {/* Tab 2: Medical History */}
      {tab === 'history' &&
        (!canViewMedical ? (
          <RestrictedNotice />
        ) : (
          <form onSubmit={handleSaveHistory} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#EDF1F5] pb-3.5">
              <div>
                <h2 className="text-sm font-semibold text-[#0B3F3A]">الملف والتاريخ الطبي</h2>
                <p className="mt-0.5 text-xs text-[#4E615C]">يُحفظ دون حذف نهائي مع تسجيل كل تعديل في سجل العمليات.</p>
              </div>
              {canEditMedical && (
                <button
                  type="submit"
                  className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] cursor-pointer"
                >
                  حفظ التاريخ الطبي
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="block text-xs text-[#4E615C]">فصيلة الدم</label>
                <select
                  value={historyForm.bloodType}
                  onChange={(e) => setHistoryForm({ ...historyForm, bloodType: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  <option value="">غير محدد</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#4E615C]">الطول (سم)</label>
                <input
                  type="number"
                  value={historyForm.heightCm}
                  onChange={(e) => setHistoryForm({ ...historyForm, heightCm: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-[#4E615C]">الوزن الحالي (كجم)</label>
                <input
                  type="number"
                  step="0.1"
                  value={historyForm.currentWeightKg}
                  onChange={(e) => setHistoryForm({ ...historyForm, currentWeightKg: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-[#4E615C]">الوزن المستهدف (كجم)</label>
                <input
                  type="number"
                  step="0.1"
                  value={historyForm.targetWeightKg}
                  onChange={(e) => setHistoryForm({ ...historyForm, targetWeightKg: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">الأمراض المزمنة (افصل بفاصلة)</label>
                <textarea
                  rows={2}
                  value={historyForm.chronicText}
                  onChange={(e) => setHistoryForm({ ...historyForm, chronicText: e.target.value })}
                  placeholder="مثال: ضغط دم، مقاومة أنسولين"
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">الحساسية (أدوية / أطعمة)</label>
                <textarea
                  rows={2}
                  value={historyForm.allergiesText}
                  onChange={(e) => setHistoryForm({ ...historyForm, allergiesText: e.target.value })}
                  placeholder="مثال: البنسلين، اللاكتوز"
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">العمليات الجراحية السابقة</label>
                <textarea
                  rows={2}
                  value={historyForm.surgeriesText}
                  onChange={(e) => setHistoryForm({ ...historyForm, surgeriesText: e.target.value })}
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">التاريخ المرضي العائلي</label>
                <textarea
                  rows={2}
                  value={historyForm.familyHistory}
                  onChange={(e) => setHistoryForm({ ...historyForm, familyHistory: e.target.value })}
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">الشكوى الرئيسية / الهدف</label>
                <textarea
                  rows={2}
                  value={historyForm.chiefComplaint}
                  onChange={(e) => setHistoryForm({ ...historyForm, chiefComplaint: e.target.value })}
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">نمط الحياة والنشاط</label>
                <textarea
                  rows={2}
                  value={historyForm.lifestyleNotes}
                  onChange={(e) => setHistoryForm({ ...historyForm, lifestyleNotes: e.target.value })}
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </form>
        ))}

      {/* Tab 3: Current Medications */}
      {tab === 'medications' &&
        (!canViewMedical ? (
          <RestrictedNotice />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#4E615C]">
                إيقاف الدواء يحفظه في التاريخ الطبي ولا يحذفه نهائياً.
              </p>
              {canEditMedical && (
                <button
                  type="button"
                  onClick={() => setMedOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة دواء</span>
                </button>
              )}
            </div>

            <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
              <div className="divide-y divide-[#EDF1F5]">
                {(profile?.medications || []).map((m) => (
                  <div key={m.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-semibold ${m.isActive ? 'text-[#0B3F3A]' : 'text-[#8896AA] line-through'}`}>
                          {m.name}
                        </span>
                        <span className={`text-xs ${m.isActive ? 'text-[#0B3F3A]' : 'text-[#8896AA]'}`}>
                          {m.isActive ? 'حالي' : 'موقوف'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[#4E615C]">
                        {m.dose} · {m.frequency}
                        {m.startDate && ` · بدء ${formatArabicDate(m.startDate)}`}
                        {m.prescribedBy && ` · ${m.prescribedBy}`}
                      </div>
                      {m.notes && <div className="mt-1 text-xs text-[#8896AA]">{m.notes}</div>}
                    </div>
                    {canEditMedical && m.isActive && (
                      <button
                        type="button"
                        onClick={() => stopMedication(patient.id, m.id, 'إيقاف بواسطة الطبيب')}
                        className="text-xs font-medium text-[#B42318] hover:underline self-start sm:self-center cursor-pointer"
                      >
                        إيقاف الدواء
                      </button>
                    )}
                  </div>
                ))}
                {(profile?.medications || []).length === 0 && (
                  <div className="px-5 py-10 text-center text-sm text-[#8896AA]">
                    لا توجد أدوية مسجلة حالياً.
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}

      {/* Tab 4: Contraindications */}
      {tab === 'contraindications' &&
        (!canViewMedical ? (
          <RestrictedNotice />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[#4E615C]">
                الموانع النشطة تُظهر تنبيهاً تلقائياً في التقويم وأثناء الحجز.
              </p>
              {canEditMedical && (
                <button
                  type="button"
                  onClick={() => setContraOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة مانع طبي</span>
                </button>
              )}
            </div>

            <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white">
              <div className="divide-y divide-[#EDF1F5]">
                {(profile?.contraindications || []).map((c) => (
                  <div key={c.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium text-[#4E615C]">
                          {CONTRA_CATEGORY_LABEL[c.category]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${SEVERITY_LABEL[c.severity].color}`}>
                          خطورة {SEVERITY_LABEL[c.severity].text}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={c.isActive ? 'text-[#B42318]' : 'text-[#8896AA]'}>
                          {c.isActive ? 'نشط' : 'مؤرشف'}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-[#0B3F3A]">{c.title}</div>
                      <p className="mt-1 text-xs text-[#4E615C]">{c.reason}</p>
                      {c.affectedServices && (
                        <p className="mt-1 text-[11px] text-[#8896AA]">
                          الخدمات المتأثرة: {c.affectedServices}
                        </p>
                      )}
                    </div>
                    {canEditMedical && (
                      <button
                        type="button"
                        onClick={() => toggleContraindication(patient.id, c.id, !c.isActive)}
                        className="text-xs font-medium text-[#0B3F3A] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        {c.isActive ? 'أرشفة المانع' : 'إعادة تفعيل'}
                      </button>
                    )}
                  </div>
                ))}
                {(profile?.contraindications || []).length === 0 && (
                  <div className="px-5 py-10 text-center text-sm text-[#8896AA]">
                    لا توجد موانع طبية مسجلة لهذا المريض.
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}

      {/* Tab 5: Digital Consents */}
      {tab === 'consents' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#4E615C]">
              الإقرارات الموقعة محمية ببصمة SHA-256 ولا تُحذف نهائياً من السجل.
            </p>
            {canSignConsents && (
              <button
                type="button"
                onClick={() => {
                  setConsentForm((f) => ({ ...f, signerName: patient.fullName, signatureDataUrl: '' }));
                  setConsentError('');
                  setConsentOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] cursor-pointer"
              >
                <FileSignature className="h-4 w-4" />
                <span>توقيع إقرار جديد</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {patientConsents.map((c) => (
              <article key={c.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#0B3F3A]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{c.status === 'signed' ? 'موقّع وموثّق' : 'مسحوب (محتفظ بالأصل)'}</span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-[#0B3F3A]">{c.title}</h3>
                  </div>
                  {session && (session.role === 'system_admin' || session.role === 'branch_manager') && c.status === 'signed' && (
                    <button
                      type="button"
                      onClick={() => revokeConsent(c.id)}
                      className="text-xs text-[#B42318] hover:underline cursor-pointer"
                    >
                      سحب
                    </button>
                  )}
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-[#4E615C] line-clamp-3">
                  {c.bodyText}
                </p>

                {c.signatureDataUrl ? (
                  <div className="mt-3 rosa-leaf-sm border border-[#EDF1F5] bg-[#F8F9F4] p-2">
                    <img
                      src={c.signatureDataUrl}
                      alt={`توقيع ${c.signerName}`}
                      className="h-16 w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="mt-3 rosa-leaf-sm border border-[#EDF1F5] bg-[#F8F9F4] px-3 py-2 text-[11px] text-[#4E615C]">
                    توقيع إلكتروني موثق بالبصمة الرقمية
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1F5] pt-3 text-[11px] text-[#4E615C] tabular-nums">
                  <span>الموقّع: {c.signerName}</span>
                  <span>{formatArabicDateTime(c.signedAt)}</span>
                </div>
                <div className="mt-1 text-[10px] text-[#8896AA] tabular-nums" dir="ltr">
                  Hash: {c.signatureHash}
                </div>
              </article>
            ))}
            {patientConsents.length === 0 && (
              <div className="md:col-span-2 rosa-leaf-card border border-[#E2E7DC] bg-white px-5 py-10 text-center text-sm text-[#8896AA]">
                لا توجد إقرارات موقعة لهذا المريض حتى الآن.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 6: Appointments & Audit */}
      {tab === 'activity' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#0B3F3A]">المواعيد المرتبطة</h2>
            <div className="mt-3 divide-y divide-[#EDF1F5]">
              {patientAppointments.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <div className="font-medium text-[#0B3F3A]">{a.serviceName}</div>
                    <div className="mt-0.5 text-[#4E615C] tabular-nums">
                      {a.date} · {a.startTime} · {a.staffName}
                    </div>
                  </div>
                  <div className="font-medium text-[#0B3F3A] tabular-nums">
                    {formatEgp(a.pricePiasters)}
                  </div>
                </div>
              ))}
              {patientAppointments.length === 0 && (
                <p className="py-6 text-center text-xs text-[#8896AA]">لا توجد مواعيد مسجلة.</p>
              )}
            </div>
          </div>

          <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#0B3F3A]">سجل تعديلات الملف</h2>
            <div className="mt-3 divide-y divide-[#EDF1F5]">
              {patientAudit.map((l) => (
                <div key={l.id} className="py-3 text-xs">
                  <div className="text-[#0B3F3A]">{l.summary}</div>
                  <div className="mt-0.5 text-[#8896AA] tabular-nums">
                    {l.actorName} · {formatArabicDateTime(l.createdAt)}
                  </div>
                </div>
              ))}
              {patientAudit.length === 0 && (
                <p className="py-6 text-center text-xs text-[#8896AA]">لا توجد أحداث مسجلة بعد.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Medication */}
      {medOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">إضافة دواء حالي</h3>
              <button type="button" onClick={() => setMedOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleAddMed} className="mt-4 space-y-3">
              <input
                value={medForm.name}
                onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                placeholder="اسم الدواء (مثال: Concor 5 mg)"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  value={medForm.dose}
                  onChange={(e) => setMedForm({ ...medForm, dose: e.target.value })}
                  placeholder="الجرعة"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
                <input
                  value={medForm.frequency}
                  onChange={(e) => setMedForm({ ...medForm, frequency: e.target.value })}
                  placeholder="مثال: مرة يومياً"
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
              </div>
              <input
                value={medForm.notes}
                onChange={(e) => setMedForm({ ...medForm, notes: e.target.value })}
                placeholder="ملاحظات الطبيب"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {medError && <p className="text-xs text-[#B42318]">{medError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMedOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  حفظ الدواء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Contraindication */}
      {contraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تسجيل مانع طبي</h3>
              <button type="button" onClick={() => setContraOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleAddContra} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={contraForm.category}
                  onChange={(e) => setContraForm({ ...contraForm, category: e.target.value as typeof contraForm.category })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  <option value="devices">أجهزة ونحت</option>
                  <option value="injections">حقن علاجية</option>
                  <option value="exercise">تمارين وتأهيل</option>
                  <option value="diet">نظام غذائي</option>
                  <option value="medication">تداخل دوائي</option>
                </select>
                <select
                  value={contraForm.severity}
                  onChange={(e) => setContraForm({ ...contraForm, severity: e.target.value as Severity })}
                  className="h-10 rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  <option value="high">خطورة مرتفعة</option>
                  <option value="medium">خطورة متوسطة</option>
                  <option value="low">خطورة منخفضة</option>
                </select>
              </div>
              <input
                value={contraForm.title}
                onChange={(e) => setContraForm({ ...contraForm, title: e.target.value })}
                placeholder="عنوان المانع (مثال: وجود شريحة معدنية)"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              <textarea
                rows={2}
                value={contraForm.reason}
                onChange={(e) => setContraForm({ ...contraForm, reason: e.target.value })}
                placeholder="السبب الطبي والاحتياطات المطلوبة"
                className="w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
              />
              <input
                value={contraForm.affectedServices}
                onChange={(e) => setContraForm({ ...contraForm, affectedServices: e.target.value })}
                placeholder="الخدمات المتأثرة"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {contraError && <p className="text-xs text-[#B42318]">{contraError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setContraOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  حفظ المانع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Sign Consent */}
      {consentOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B3F3A]/40 p-0 sm:items-center sm:p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[94vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3.5">
              <h3 className="text-base font-semibold text-[#0B3F3A]">توقيع إقرار إلكتروني</h3>
              <button type="button" onClick={() => setConsentOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleSignConsent} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">نموذج الإقرار</label>
                <select
                  value={consentForm.templateKey}
                  onChange={(e) =>
                    setConsentForm({ ...consentForm, templateKey: e.target.value as ConsentTemplateKey })
                  }
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  {CONSENT_TEMPLATES.map((tpl) => (
                    <option key={tpl.key} value={tpl.key}>
                      {tpl.title} ({tpl.category})
                    </option>
                  ))}
                </select>
              </div>

              <div className="rosa-leaf-sm bg-[#F8F9F4] border border-[#EDF1F5] p-3.5 text-xs leading-relaxed text-[#0B3F3A]">
                {selectedTemplate.bodyText}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">اسم الموقّع</label>
                  <input
                    value={consentForm.signerName}
                    onChange={(e) => setConsentForm({ ...consentForm, signerName: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">صفة الموقّع</label>
                  <select
                    value={consentForm.signerRelation}
                    onChange={(e) =>
                      setConsentForm({
                        ...consentForm,
                        signerRelation: e.target.value as 'self' | 'guardian' | 'spouse',
                      })
                    }
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                  >
                    <option value="self">المريض نفسه</option>
                    <option value="guardian">ولي الأمر</option>
                    <option value="spouse">الزوج / الزوجة</option>
                  </select>
                </div>
              </div>

              <SignaturePad
                onChange={(url) => setConsentForm((f) => ({ ...f, signatureDataUrl: url }))}
              />

              {consentError && <p className="text-xs font-medium text-[#B42318]">{consentError}</p>}

              <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-4">
                <button type="button" onClick={() => setConsentOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-sm cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-5 py-2 text-sm font-medium text-white hover:bg-[#082F2B] cursor-pointer">
                  اعتماد وحفظ التوقيع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {bookingOpen && (
        <QuickBookingModal
          date={todayYmd()}
          startTime="12:00"
          roomName="عيادة 1 (تغذية)"
          initialPatientId={patient.id}
          onClose={() => setBookingOpen(false)}
        />
      )}

      {waOpen && (() => {
        const nextApt = patientAppointments.find((a) => a.status === 'booked');
        const unpaidInv = invoices.find(
          (i) => i.patientId === patient.id && i.remainingPiasters > 0 && i.status !== 'cancelled' && i.status !== 'refunded'
        );
        return (
          <WhatsAppActionModal
            patient={patient}
            initialType={nextApt ? 'reminder' : unpaidInv ? 'balance' : 'confirmation'}
            branchName={branchName}
            date={nextApt?.date}
            time={nextApt?.startTime}
            remainingPiasters={unpaidInv?.remainingPiasters}
            invoiceNo={unpaidInv?.invoiceNo}
            onClose={() => setWaOpen(false)}
          />
        );
      })()}
    </div>
  );
}
