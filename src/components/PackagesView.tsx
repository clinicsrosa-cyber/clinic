import { useMemo, useState } from 'react';
import {
  Package,
  Plus,
  Edit3,
  Snowflake,
  Play,
  ArrowLeftRight,
  X,
  CheckCircle2,
  UserPlus,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { getRoleMeta } from '../lib/rbac';
import { egpToPiasters, formatArabicDate, formatEgp, piastersToEgp } from '../lib/money';
import { packageTemplateSchema } from '../lib/validation';
import { todayYmd } from '../lib/seedData';
import type { PackageCategory, PackageTemplate, PatientPackageStatus } from '../types/domain';

interface Props {
  onOpenPatient: (patientId: string) => void;
}

const CATEGORY_LABEL: Record<PackageCategory, string> = {
  nutrition: 'تغذية وتخسيس',
  physio: 'علاج طبيعي',
  devices: 'أجهزة ونحت',
  mixed: 'شاملة',
};

const STATUS_STYLE: Record<PatientPackageStatus, { label: string; className: string }> = {
  active: { label: 'نشطة', className: 'bg-[#E7F0EC] text-[#0B3F3A]' },
  frozen: { label: 'مجمّدة', className: 'bg-[#EEF2F8] text-[#0B3F3A]' },
  expired: { label: 'منتهية', className: 'bg-[#FDF3F2] text-[#912018]' },
  completed: { label: 'مكتملة', className: 'bg-[#F1F4F8] text-[#4E615C]' },
  cancelled: { label: 'ملغاة', className: 'bg-[#F5F7FA] text-[#8896AA]' },
};

export function PackagesView({ onOpenPatient }: Props) {
  const {
    session,
    activeBranchId,
    branches,
    accessibleBranches,
    activePatients,
    packageTemplates,
    patientPackages,
    savePackageTemplate,
    assignPackageToPatient,
    freezePatientPackage,
    unfreezePatientPackage,
    transferPatientPackage,
  } = useItqan();

  const roleMeta = session ? getRoleMeta(session.role) : null;
  const canManageTemplates = Boolean(roleMeta?.canManagePackageTemplates);
  const canAssign = Boolean(
    session && ['system_admin', 'branch_manager', 'reception', 'doctor'].includes(session.role)
  );

  const [tab, setTab] = useState<'patient' | 'templates' | 'offers'>('patient');
  const [statusFilter, setStatusFilter] = useState<'all' | PatientPackageStatus>('all');

  // Template modal
  const [tplOpen, setTplOpen] = useState(false);
  const [editingTplId, setEditingTplId] = useState<string | undefined>();
  const [tplForm, setTplForm] = useState({
    branchId: 'all',
    name: '',
    category: 'nutrition' as PackageCategory,
    totalSessions: '8',
    validityDays: '60',
    priceEgp: '3200',
    originalPriceEgp: '',
    allowFreeze: true,
    maxFreezeDays: '21',
    description: '',
    isOffer: false,
    startDate: todayYmd(),
    endDate: '',
    isActive: true,
  });
  const [tplError, setTplError] = useState('');
  const [tplBusy, setTplBusy] = useState(false);

  // Assign modal
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    patientId: '',
    templateId: '',
    startDate: todayYmd(),
    notes: '',
  });
  const [assignError, setAssignError] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);

  // Freeze modal
  const [freezeTargetId, setFreezeTargetId] = useState<string | null>(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [freezeError, setFreezeError] = useState('');

  // Transfer modal
  const [transferTargetId, setTransferTargetId] = useState<string | null>(null);
  const [transferBranchId, setTransferBranchId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferError, setTransferError] = useState('');

  const branchName = (id: string) =>
    id === 'all' ? 'جميع الفروع' : branches.find((b) => b.id === id)?.name || id;

  const branchPatients = useMemo(
    () =>
      activePatients.filter(
        (p) => !activeBranchId || p.branchId === activeBranchId
      ),
    [activePatients, activeBranchId]
  );

  const visibleTemplates = useMemo(
    () =>
      packageTemplates.filter(
        (t) => t.branchId === 'all' || !activeBranchId || t.branchId === activeBranchId
      ),
    [packageTemplates, activeBranchId]
  );

  const filteredPatientPackages = useMemo(() => {
    const today = todayYmd();
    return patientPackages
      .filter((p) => !activeBranchId || p.branchId === activeBranchId)
      .map((p) => {
        const effectiveStatus: PatientPackageStatus =
          p.status === 'active' && p.expiryDate < today ? 'expired' : p.status;
        return { ...p, effectiveStatus };
      })
      .filter((p) => statusFilter === 'all' || p.effectiveStatus === statusFilter)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [patientPackages, activeBranchId, statusFilter]);

  const visibleOffers = useMemo(
    () => visibleTemplates.filter((t) => Boolean(t.isOffer)),
    [visibleTemplates]
  );

  const offerPatientCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of activePatients) {
      if (p.offerId) {
        map.set(p.offerId, (map.get(p.offerId) || 0) + 1);
      }
    }
    return map;
  }, [activePatients]);

  const activeTemplates = visibleTemplates.filter((t) => t.isActive);

  const getOfferState = (tpl: PackageTemplate): 'active' | 'upcoming' | 'expired' | 'paused' => {
    if (!tpl.isActive) return 'paused';
    const today = todayYmd();
    if (tpl.startDate && today < tpl.startDate) return 'upcoming';
    if (tpl.endDate && today > tpl.endDate) return 'expired';
    return 'active';
  };

  const openNewTemplate = (asOffer = false) => {
    setEditingTplId(undefined);
    setTplForm({
      branchId: 'all',
      name: '',
      category: asOffer ? 'mixed' : 'nutrition',
      totalSessions: asOffer ? '3' : '8',
      validityDays: asOffer ? '30' : '60',
      priceEgp: '',
      originalPriceEgp: '',
      allowFreeze: !asOffer,
      maxFreezeDays: asOffer ? '0' : '21',
      description: '',
      isOffer: asOffer,
      startDate: asOffer ? todayYmd() : '',
      endDate: '',
      isActive: true,
    });
    setTplError('');
    setTplOpen(true);
  };

  const openEditTemplate = (tpl: PackageTemplate) => {
    setEditingTplId(tpl.id);
    setTplForm({
      branchId: tpl.branchId,
      name: tpl.name,
      category: tpl.category,
      totalSessions: String(tpl.totalSessions),
      validityDays: String(tpl.validityDays),
      priceEgp: String(piastersToEgp(tpl.pricePiasters)),
      originalPriceEgp: tpl.originalPricePiasters ? String(piastersToEgp(tpl.originalPricePiasters)) : '',
      allowFreeze: tpl.allowFreeze,
      maxFreezeDays: String(tpl.maxFreezeDays),
      description: tpl.description,
      isOffer: Boolean(tpl.isOffer),
      startDate: tpl.startDate || '',
      endDate: tpl.endDate || '',
      isActive: tpl.isActive,
    });
    setTplError('');
    setTplOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setTplError('');
    const priceNumber = Number(tplForm.priceEgp);
    if (!Number.isFinite(priceNumber) || priceNumber < 0) {
      setTplError('أدخل سعراً صحيحاً بالجنيه المصري.');
      return;
    }
    const originalPriceNumber = tplForm.originalPriceEgp.trim() ? Number(tplForm.originalPriceEgp) : 0;
    if (!Number.isFinite(originalPriceNumber) || originalPriceNumber < 0) {
      setTplError('أدخل السعر قبل الخصم بشكل صحيح.');
      return;
    }
    const parsed = packageTemplateSchema.safeParse({
      branchId: tplForm.branchId,
      name: tplForm.name,
      category: tplForm.category,
      totalSessions: tplForm.totalSessions,
      validityDays: tplForm.validityDays,
      pricePiasters: egpToPiasters(priceNumber),
      originalPricePiasters: egpToPiasters(originalPriceNumber),
      allowFreeze: tplForm.allowFreeze,
      maxFreezeDays: tplForm.allowFreeze ? tplForm.maxFreezeDays : 0,
      description: tplForm.description,
      isOffer: tplForm.isOffer,
      startDate: tplForm.startDate,
      endDate: tplForm.endDate,
      isActive: tplForm.isActive,
    });
    if (!parsed.success) {
      setTplError(parsed.error.issues[0]?.message || 'راجع بيانات الباقة أو العرض.');
      return;
    }
    setTplBusy(true);
    try {
      await savePackageTemplate(parsed.data, editingTplId);
      setTplOpen(false);
    } catch (err) {
      setTplError(err instanceof Error ? err.message : 'تعذر حفظ القالب.');
    } finally {
      setTplBusy(false);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignError('');
    if (!assignForm.patientId || !assignForm.templateId) {
      setAssignError('اختر المريض وقالب الباقة.');
      return;
    }
    setAssignBusy(true);
    try {
      await assignPackageToPatient(assignForm);
      setAssignOpen(false);
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'تعذر تفعيل الباقة.');
    } finally {
      setAssignBusy(false);
    }
  };

  const handleFreeze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freezeTargetId) return;
    setFreezeError('');
    try {
      await freezePatientPackage(freezeTargetId, freezeReason);
      setFreezeTargetId(null);
      setFreezeReason('');
    } catch (err) {
      setFreezeError(err instanceof Error ? err.message : 'تعذر تجميد الباقة.');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTargetId || !transferBranchId) {
      setTransferError('اختر الفرع المنقول إليه.');
      return;
    }
    setTransferError('');
    try {
      await transferPatientPackage(transferTargetId, transferBranchId, transferReason);
      setTransferTargetId(null);
      setTransferBranchId('');
      setTransferReason('');
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : 'تعذر نقل الباقة.');
    }
  };

  const transferPkg = transferTargetId
    ? patientPackages.find((p) => p.id === transferTargetId)
    : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[#0B3F3A]">الباقات والجلسات</h1>
          <p className="mt-1 text-xs text-[#4E615C]">
            إدارة باقات المرضى، التجميد وتمديد الصلاحية، النقل بين الفروع، وقوالب الباقات القابلة للإضافة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'patient' && canAssign && (
            <button
              type="button"
              onClick={() => {
                setAssignForm({
                  patientId: branchPatients[0]?.id || activePatients[0]?.id || '',
                  templateId: activeTemplates[0]?.id || '',
                  startDate: todayYmd(),
                  notes: '',
                });
                setAssignError('');
                setAssignOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white hover:bg-[#082F2B] cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>تفعيل باقة لمريض</span>
            </button>
          )}
          {tab === 'templates' && canManageTemplates && (
            <button
              type="button"
              onClick={() => openNewTemplate(false)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#082F2B] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة باقة</span>
            </button>
          )}
          {tab === 'offers' && canManageTemplates && (
            <button
              type="button"
              onClick={() => openNewTemplate(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#082F2B] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة عرض بفترة</span>
            </button>
          )}
        </div>
      </div>

      {/* View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E7DC]">
        <nav className="flex gap-1 overflow-x-auto" aria-label="أقسام الباقات والعروض">
          <button
            type="button"
            onClick={() => setTab('patient')}
            className={`min-h-[44px] whitespace-nowrap px-4 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              tab === 'patient'
                ? 'border-[#B8CD34] text-[#0B3F3A]'
                : 'border-transparent text-[#4E615C] hover:text-[#0B3F3A]'
            }`}
          >
            باقات المرضى ({filteredPatientPackages.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('offers')}
            className={`min-h-[44px] whitespace-nowrap px-4 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              tab === 'offers'
                ? 'border-[#B8CD34] text-[#0B3F3A]'
                : 'border-transparent text-[#4E615C] hover:text-[#0B3F3A]'
            }`}
          >
            العروض ({visibleOffers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`min-h-[44px] whitespace-nowrap px-4 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              tab === 'templates'
                ? 'border-[#B8CD34] text-[#0B3F3A]'
                : 'border-transparent text-[#4E615C] hover:text-[#0B3F3A]'
            }`}
          >
            كل القوالب ({visibleTemplates.length})
          </button>
        </nav>

        {tab === 'patient' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | PatientPackageStatus)}
            aria-label="تصفية حسب حالة الباقة"
            className="mb-2 min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-2.5 text-xs text-[#0B3F3A]"
          >
            <option value="all">كل الحالات</option>
            <option value="active">نشطة</option>
            <option value="frozen">مجمّدة</option>
            <option value="completed">مكتملة</option>
            <option value="expired">منتهية</option>
          </select>
        )}
      </div>

      {/* Patient Packages */}
      {tab === 'patient' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredPatientPackages.map((pkg) => {
            const pct = pkg.totalSessions > 0 ? Math.round((pkg.usedSessions / pkg.totalSessions) * 100) : 0;
            const st = STATUS_STYLE[pkg.effectiveStatus];
            return (
              <article key={pkg.id} className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-[#0B3F3A]">{pkg.packageName}</h2>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${st.className}`}>
                        {st.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenPatient(pkg.patientId)}
                      className="mt-1 text-xs font-medium text-[#0B3F3A] hover:underline cursor-pointer"
                    >
                      {pkg.patientName} — فتح الملف وخصم جلسة
                    </button>
                  </div>
                  <div className="text-left text-xs font-semibold text-[#0B3F3A] tabular-nums">
                    {formatEgp(pkg.pricePiasters)}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-[#4E615C] tabular-nums">
                    <span>
                      المتبقي <strong className="text-[#0B3F3A]">{pkg.remainingSessions}</strong> من {pkg.totalSessions} جلسة
                    </span>
                    <span>{pct}% مستهلك</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#EDF1F5]">
                    <div
                      className="h-full rounded-full bg-[#0B3F3A] transition-all"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#4E615C] tabular-nums">
                  <span>{CATEGORY_LABEL[pkg.category]}</span>
                  <span>الفرع: {branchName(pkg.branchId)}</span>
                  <span>الصلاحية حتى: {formatArabicDate(pkg.expiryDate)}</span>
                  {pkg.allowFreeze && (
                    <span>
                      التجميد: {pkg.usedFreezeDays}/{pkg.maxFreezeDays} يوم
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#EDF1F5] pt-3">
                  {pkg.effectiveStatus === 'active' && pkg.allowFreeze && (
                    <button
                      type="button"
                      onClick={() => {
                        setFreezeTargetId(pkg.id);
                        setFreezeReason('');
                        setFreezeError('');
                      }}
                      className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] px-3 py-1.5 text-xs font-medium text-[#0B3F3A] hover:bg-[#F5F7FA] cursor-pointer"
                    >
                      <Snowflake className="h-3.5 w-3.5" />
                      <span>تجميد</span>
                    </button>
                  )}
                  {pkg.effectiveStatus === 'frozen' && (
                    <button
                      type="button"
                      onClick={() => void unfreezePatientPackage(pkg.id)}
                      className="inline-flex items-center gap-1 rosa-leaf-sm border border-[#C6D9D3] bg-[#E7F0EC] px-3 py-1.5 text-xs font-medium text-[#0B3F3A] cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>إلغاء التجميد وتمديد الصلاحية</span>
                    </button>
                  )}
                  {canManageTemplates && pkg.effectiveStatus !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => {
                        setTransferTargetId(pkg.id);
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
                  <button
                    type="button"
                    onClick={() => onOpenPatient(pkg.patientId)}
                    className="mr-auto text-xs font-medium text-[#0B3F3A] hover:underline cursor-pointer"
                  >
                    سجل الجلسات
                  </button>
                </div>
              </article>
            );
          })}

          {filteredPatientPackages.length === 0 && (
            <div className="md:col-span-2 rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-12 text-center">
              <Package className="mx-auto h-7 w-7 text-[#8896AA]" />
              <p className="mt-2 text-sm text-[#4E615C]">لا توجد باقات مطابقة لهذا الفرع أو الفلتر.</p>
            </div>
          )}
        </div>
      )}

      {/* Package Templates & Offers */}
      {(tab === 'templates' || tab === 'offers') && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(tab === 'offers' ? visibleOffers : visibleTemplates).map((tpl) => {
            const offerState = getOfferState(tpl);
            const stateLabel =
              offerState === 'active'
                ? 'ساري'
                : offerState === 'upcoming'
                  ? 'قادم'
                  : offerState === 'expired'
                    ? 'منتهي'
                    : 'متوقف';
            const attributed = offerPatientCount.get(tpl.id) || 0;
            return (
              <article
                key={tpl.id}
                className="flex flex-col justify-between gap-3 rosa-leaf-card border border-[#E2E7DC] bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#0B3F3A]">{tpl.name}</h3>
                      <div className="mt-1 text-xs text-[#4E615C]">
                        {tpl.isOffer ? 'عرض محدد المدة' : 'باقة'} · {CATEGORY_LABEL[tpl.category]} ·{' '}
                        {branchName(tpl.branchId)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-bold ${
                        offerState === 'active'
                          ? 'text-[#0B3F3A]'
                          : offerState === 'expired'
                            ? 'text-[#7D221A]'
                            : 'text-[#6E7E79]'
                      }`}
                    >
                      {stateLabel}
                    </span>
                  </div>

                  {(tpl.startDate || tpl.endDate) && (
                    <div className="mt-2.5 text-xs text-[#4E615C] tabular-nums">
                      الفترة: {tpl.startDate ? formatArabicDate(tpl.startDate) : 'مفتوح'} —{' '}
                      {tpl.endDate ? formatArabicDate(tpl.endDate) : 'مفتوح'}
                    </div>
                  )}

                  {tpl.description && (
                    <p className="mt-2 text-xs leading-relaxed text-[#4E615C]">{tpl.description}</p>
                  )}
                </div>

                <div className="space-y-2 border-t border-[#E2E7DC] pt-3">
                  <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="text-[#4E615C]">
                      {tpl.totalSessions} جلسة · صلاحية {tpl.validityDays} يوم
                    </span>
                    <div className="flex items-baseline gap-2">
                      {tpl.originalPricePiasters && tpl.originalPricePiasters > tpl.pricePiasters ? (
                        <span className="text-[11px] text-[#6E7E79] line-through">
                          {formatEgp(tpl.originalPricePiasters)}
                        </span>
                      ) : null}
                      <span className="text-sm font-bold text-[#0B3F3A]">
                        {formatEgp(tpl.pricePiasters)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#6E7E79]">
                    <span className="tabular-nums">
                      {attributed > 0 ? `${attributed} مريض من هذا العرض` : tpl.allowFreeze ? `تجميد حتى ${tpl.maxFreezeDays} يوم` : 'بدون تجميد'}
                    </span>
                    {canManageTemplates && (
                      <button
                        type="button"
                        onClick={() => openEditTemplate(tpl)}
                        className="inline-flex min-h-[36px] items-center gap-1 font-bold text-[#0B3F3A] hover:underline cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>تعديل</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          {tab === 'offers' && visibleOffers.length === 0 && (
            <div className="md:col-span-2 lg:col-span-3 rosa-leaf-card border border-[#E2E7DC] bg-white px-6 py-12 text-center text-sm text-[#6E7E79]">
              لا توجد عروض محددة المدة حالياً.
            </div>
          )}
        </div>
      )}

      {/* Modal: Save Template */}
      {tplOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">
                {editingTplId ? 'تعديل قالب باقة' : 'إضافة قالب باقة جديد'}
              </h3>
              <button type="button" onClick={() => setTplOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleSaveTemplate} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">اسم الباقة</label>
                <input
                  value={tplForm.name}
                  onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                  placeholder="مثال: باقة نحت القوام 8 جلسات"
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">التصنيف</label>
                  <select
                    value={tplForm.category}
                    onChange={(e) => setTplForm({ ...tplForm, category: e.target.value as PackageCategory })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                  >
                    <option value="nutrition">تغذية وتخسيس</option>
                    <option value="physio">علاج طبيعي</option>
                    <option value="devices">أجهزة ونحت</option>
                    <option value="mixed">شاملة</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">متاحة في</label>
                  <select
                    value={tplForm.branchId}
                    onChange={(e) => setTplForm({ ...tplForm, branchId: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                  >
                    <option value="all">جميع الفروع</option>
                    {accessibleBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">عدد الجلسات</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={tplForm.totalSessions}
                    onChange={(e) => setTplForm({ ...tplForm, totalSessions: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">الصلاحية (يوم)</label>
                  <input
                    type="number"
                    min={7}
                    max={730}
                    value={tplForm.validityDays}
                    onChange={(e) => setTplForm({ ...tplForm, validityDays: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0B3F3A]">السعر (ج.م)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={tplForm.priceEgp}
                    onChange={(e) => setTplForm({ ...tplForm, priceEgp: e.target.value })}
                    className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-end">
                <label className="flex items-center gap-2 rosa-leaf-sm border border-[#EDF1F5] bg-[#F8F9F4] px-3 py-2.5 text-xs text-[#0B3F3A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplForm.allowFreeze}
                    onChange={(e) => setTplForm({ ...tplForm, allowFreeze: e.target.checked })}
                    className="accent-[#0B3F3A]"
                  />
                  <span>السماح بالتجميد</span>
                </label>
                {tplForm.allowFreeze && (
                  <div>
                    <label className="block text-xs font-medium text-[#0B3F3A]">أقصى مدة تجميد (يوم)</label>
                    <input
                      type="number"
                      min={0}
                      max={180}
                      value={tplForm.maxFreezeDays}
                      onChange={(e) => setTplForm({ ...tplForm, maxFreezeDays: e.target.value })}
                      className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm tabular-nums"
                    />
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">وصف مختصر</label>
                <textarea
                  rows={2}
                  value={tplForm.description}
                  onChange={(e) => setTplForm({ ...tplForm, description: e.target.value })}
                  className="mt-1 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-3.5 sm:grid-cols-2">
                <label className="sm:col-span-2 flex min-h-[40px] items-center gap-2 text-xs font-bold text-[#0B3F3A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tplForm.isOffer}
                    onChange={(e) => setTplForm({ ...tplForm, isOffer: e.target.checked })}
                    className="h-4 w-4 accent-[#0B3F3A]"
                  />
                  <span>عرض ترويجي بتاريخ بداية ونهاية</span>
                </label>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">تاريخ البداية</label>
                  <input
                    type="date"
                    value={tplForm.startDate}
                    onChange={(e) => setTplForm({ ...tplForm, startDate: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3F3A]">تاريخ النهاية</label>
                  <input
                    type="date"
                    value={tplForm.endDate}
                    onChange={(e) => setTplForm({ ...tplForm, endDate: e.target.value })}
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0B3F3A]">السعر قبل الخصم (ج.م — اختياري)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={tplForm.originalPriceEgp}
                    onChange={(e) => setTplForm({ ...tplForm, originalPriceEgp: e.target.value })}
                    placeholder="مثال: 900"
                    className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
              <label className="flex min-h-[40px] items-center gap-2 text-xs font-bold text-[#0B3F3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={tplForm.isActive}
                  onChange={(e) => setTplForm({ ...tplForm, isActive: e.target.checked })}
                  className="h-4 w-4 accent-[#0B3F3A]"
                />
                <span>القالب متاح للتفعيل</span>
              </label>
              {tplError && <p className="text-xs font-bold text-[#7D221A]">{tplError}</p>}
              <div className="flex justify-end gap-2 border-t border-[#E2E7DC] pt-3">
                <button type="button" onClick={() => setTplOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={tplBusy}
                  className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
                >
                  {tplBusy ? 'جاري الحفظ...' : 'حفظ القالب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Assign Package */}
      {assignOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تفعيل باقة لمريض</h3>
              <button type="button" onClick={() => setAssignOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleAssign} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">المريض</label>
                <select
                  value={assignForm.patientId}
                  onChange={(e) => setAssignForm({ ...assignForm, patientId: e.target.value })}
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm"
                >
                  <option value="">اختر المريض</option>
                  {(branchPatients.length > 0 ? branchPatients : activePatients).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.fileNo})
                    </option>
                  ))}
                </select>
              </div>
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
                      {t.name} — {t.totalSessions} جلسة ({formatEgp(t.pricePiasters)})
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
              <div>
                <label className="block text-xs font-medium text-[#0B3F3A]">ملاحظات</label>
                <input
                  value={assignForm.notes}
                  onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
                  placeholder="ملاحظة اختيارية"
                  className="mt-1 h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
                />
              </div>
              <div className="flex items-start gap-2 rosa-leaf-sm bg-[#F8F9F4] border border-[#EDF1F5] p-2.5 text-[11px] text-[#4E615C]">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B3F3A]" />
                <span>تُربط الفواتير والأقساط والخزنة بهذا التفعيل في الجزء (ج) القادم.</span>
              </div>
              {assignError && <p className="text-xs text-[#B42318]">{assignError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAssignOpen(false)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={assignBusy}
                  className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white disabled:opacity-60 cursor-pointer"
                >
                  {assignBusy ? 'جاري التفعيل...' : 'تفعيل الباقة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Freeze Package */}
      {freezeTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">تجميد الباقة مؤقتاً</h3>
              <button type="button" onClick={() => setFreezeTargetId(null)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleFreeze} className="mt-4 space-y-3">
              <p className="text-xs text-[#4E615C]">
                يُمنع خصم الجلسات أثناء التجميد، وعند إلغائه يُمدّد تاريخ الانتهاء تلقائياً بعدد أيام التجميد.
              </p>
              <input
                value={freezeReason}
                onChange={(e) => setFreezeReason(e.target.value)}
                placeholder="سبب التجميد (مثال: سفر المريض)"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {freezeError && <p className="text-xs text-[#B42318]">{freezeError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFreezeTargetId(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
                  إلغاء
                </button>
                <button type="submit" className="rosa-leaf-btn bg-[#0B3F3A] px-4 py-2 text-xs font-medium text-white cursor-pointer">
                  تأكيد التجميد
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Transfer Branch */}
      {transferTargetId && transferPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rosa-leaf-card border border-[#E2E7DC] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-semibold text-[#0B3F3A]">نقل باقة بين الفروع</h3>
              <button type="button" onClick={() => setTransferTargetId(null)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#4E615C]" />
              </button>
            </div>
            <form onSubmit={handleTransfer} className="mt-4 space-y-3">
              <p className="text-xs text-[#4E615C]">
                الفرع الحالي: <strong className="text-[#0B3F3A]">{branchName(transferPkg.branchId)}</strong>
              </p>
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
                placeholder="سبب النقل (مثال: انتقال سكن المريض)"
                className="h-10 w-full rosa-leaf-sm border border-[#C3CCC0] px-3 text-sm"
              />
              {transferError && <p className="text-xs text-[#B42318]">{transferError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setTransferTargetId(null)} className="rosa-leaf-sm border border-[#E2E7DC] px-4 py-2 text-xs cursor-pointer">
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
