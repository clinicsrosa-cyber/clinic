import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Layers,
  Printer,
  Search,
  Ban,
  AlertTriangle,
  X,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { useI18n } from '../context/I18nContext';
import { getRoleMeta } from '../lib/rbac';
import {
  CARD_BLEED_MM,
  CARD_DPI,
  CARD_FULL_H_MM,
  CARD_FULL_W_MM,
  CARD_TRIM_H_MM,
  CARD_TRIM_W_MM,
  exportCardsExcel,
  exportCardsPrintPdf,
  getBranchPhones,
  renderCardBackDataUrl,
  renderCardFrontDataUrl,
} from '../lib/cardRenderer';
import type { CardBatch, MembershipCardStatus, PatientCard } from '../types/domain';

function normalizeCardStatus(status: MembershipCardStatus): 'available' | 'linked' | 'cancelled' {
  if (status === 'available') return 'available';
  if (status === 'linked' || status === 'active') return 'linked';
  return 'cancelled';
}

export function MembershipCardsView() {
  const {
    session,
    accessibleBranches,
    activeBranchId,
    patientCards,
    cardBatches,
    membershipCardNextSeq,
    issueCardBatch,
    revokePatientCard,
    showToast,
  } = useItqan();
  const { lang } = useI18n();
  const isEn = lang === 'en';

  const canIssueBatch = session
    ? session.role === 'system_admin' || session.role === 'branch_manager'
    : false;

  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    activeBranchId || accessibleBranches[0]?.id || ''
  );
  useEffect(() => {
    if (!selectedBranchId && accessibleBranches[0]?.id) {
      setSelectedBranchId(accessibleBranches[0].id);
    }
  }, [accessibleBranches, selectedBranchId]);

  const branch = useMemo(
    () => accessibleBranches.find((b) => b.id === selectedBranchId) || accessibleBranches[0] || null,
    [accessibleBranches, selectedBranchId]
  );

  // Live preview state (re-renders automatically whenever branch data changes!)
  const [frontPreviewUrl, setFrontPreviewUrl] = useState<string>('');
  const [backPreviewUrl, setBackPreviewUrl] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [includeCropMarks, setIncludeCropMarks] = useState(true);
  const [exportMode, setExportMode] = useState<'duplex' | 'front_and_backs'>('duplex');
  const [confirmedData, setConfirmedData] = useState(false);

  // Batch issuance form
  const [batchCount, setBatchCount] = useState<string>('20');
  const [batchNotes, setBatchNotes] = useState<string>('');
  const [issuing, setIssuing] = useState(false);

  // Export progress
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number; label: string } | null>(null);

  // Registry filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'linked' | 'cancelled'>('all');
  const [searchText, setSearchText] = useState('');
  const [cancelTarget, setCancelTarget] = useState<PatientCard | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Reset confirmation whenever branch data changes
  useEffect(() => {
    setConfirmedData(false);
  }, [branch?.id, branch?.address, branch?.phone, branch?.whatsappPhones, branch?.name]);

  const sampleCardNo = useMemo(() => {
    const seq = Math.max(1, membershipCardNextSeq || 1);
    return `ROSA-${String(seq).padStart(4, '0')}`;
  }, [membershipCardNextSeq]);

  const previewCard = useMemo(() => {
    const branchAvail = patientCards.find(
      (c) => c.branchId === branch?.id && c.status === 'available'
    );
    return (
      branchAvail || {
        cardNumber: sampleCardNo,
        token: 'itq_card_preview0000000000000000',
      }
    );
  }, [patientCards, branch?.id, sampleCardNo]);

  useEffect(() => {
    if (!branch) return;
    let cancelled = false;
    setPreviewLoading(true);
    void (async () => {
      try {
        const [fUrl, bUrl] = await Promise.all([
          renderCardFrontDataUrl({ includeCropMarks, format: 'image/png' }),
          renderCardBackDataUrl({
            branch,
            cardNumber: previewCard.cardNumber || sampleCardNo,
            qrToken: previewCard.token,
            includeCropMarks,
            format: 'image/png',
          }),
        ]);
        if (!cancelled) {
          setFrontPreviewUrl(fUrl);
          setBackPreviewUrl(bUrl);
        }
      } catch {
        // Ignore transient canvas errors
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    branch?.id,
    branch?.name,
    branch?.city,
    branch?.address,
    branch?.phone,
    branch?.whatsappPhones,
    includeCropMarks,
    previewCard.cardNumber,
    previewCard.token,
    sampleCardNo,
  ]);

  const branchCards = useMemo(
    () =>
      patientCards
        .filter((c) => !branch || c.branchId === branch.id)
        .sort((a, b) => (b.cardNumber || b.id).localeCompare(a.cardNumber || a.id)),
    [patientCards, branch]
  );

  const stats = useMemo(() => {
    let available = 0;
    let linked = 0;
    let cancelled = 0;
    for (const c of branchCards) {
      const s = normalizeCardStatus(c.status);
      if (s === 'available') available++;
      else if (s === 'linked') linked++;
      else cancelled++;
    }
    return { total: branchCards.length, available, linked, cancelled };
  }, [branchCards]);

  const filteredCards = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return branchCards.filter((c) => {
      if (statusFilter !== 'all' && normalizeCardStatus(c.status) !== statusFilter) return false;
      if (!q) return true;
      return (
        (c.cardNumber || '').toLowerCase().includes(q) ||
        (c.patientName || '').toLowerCase().includes(q) ||
        (c.fileNo || '').toLowerCase().includes(q) ||
        c.token.toLowerCase().includes(q)
      );
    });
  }, [branchCards, statusFilter, searchText]);

  const branchBatches = useMemo(
    () => cardBatches.filter((b) => !branch || b.branchId === branch.id),
    [cardBatches, branch]
  );

  const phones = getBranchPhones(branch);

  const handleIssueBatch = async (autoExportPdf: boolean) => {
    if (!branch) return;
    const count = Math.floor(Number(batchCount));
    if (!Number.isInteger(count) || count < 1 || count > 200) {
      showToast(isEn ? 'Enter a card count between 1 and 200.' : 'أدخل عدد كروت بين 1 و200.', 'error');
      return;
    }
    if (autoExportPdf && !confirmedData) {
      showToast(
        isEn
          ? 'Please confirm the branch address and phone numbers are correct before exporting.'
          : 'يرجى تأكيد صحة بيانات الفرع (العنوان والأرقام) قبل التصدير.',
        'error'
      );
      return;
    }

    setIssuing(true);
    try {
      const { cards } = await issueCardBatch({
        branchId: branch.id,
        count,
        notes: batchNotes,
      });
      setBatchNotes('');
      if (autoExportPdf) {
        setExportProgress({
          done: 0,
          total: cards.length,
          label: isEn ? 'Generating print-shop PDF…' : 'جاري تجهيز ملف PDF للمطبعة…',
        });
        await exportCardsPrintPdf({
          branch,
          cards,
          mode: exportMode,
          includeCropMarks,
          onProgress: (done, total) =>
            setExportProgress({
              done,
              total,
              label: isEn ? 'Generating print-shop PDF…' : 'جاري تجهيز ملف PDF للمطبعة…',
            }),
        });
        showToast(isEn ? 'Batch PDF exported successfully.' : 'تم تصدير ملف PDF للدفعة بنجاح.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تنفيذ العملية.', 'error');
    } finally {
      setIssuing(false);
      setExportProgress(null);
    }
  };

  const handleExportPdfList = async (cards: PatientCard[], label?: string) => {
    if (!branch) return;
    if (!confirmedData) {
      showToast(
        isEn
          ? 'Confirm that branch data is accurate before exporting PDF.'
          : 'أكّد أولاً أن العنوان وأرقام الهاتف والواتساب صحيحة قبل التصدير.',
        'error'
      );
      return;
    }
    if (cards.length === 0) {
      showToast(isEn ? 'No cards to export.' : 'لا توجد كروت للتصدير.', 'error');
      return;
    }
    setExportProgress({
      done: 0,
      total: cards.length,
      label: label || (isEn ? 'Rendering print PDF…' : 'جاري تجهيز ملف PDF للمطبعة…'),
    });
    try {
      await exportCardsPrintPdf({
        branch,
        cards,
        mode: exportMode,
        includeCropMarks,
        onProgress: (done, total) =>
          setExportProgress({
            done,
            total,
            label: label || (isEn ? 'Rendering print PDF…' : 'جاري تجهيز ملف PDF للمطبعة…'),
          }),
      });
      showToast(isEn ? 'PDF downloaded successfully.' : 'تم تحميل ملف PDF بنجاح.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إنشاء ملف PDF.', 'error');
    } finally {
      setExportProgress(null);
    }
  };

  const handleExportBatchExcel = (batch: CardBatch) => {
    const cards = patientCards
      .filter((c) => c.batchId === batch.id)
      .sort((a, b) => (a.cardNumber || a.id).localeCompare(b.cardNumber || b.id));
    exportCardsExcel({
      cards,
      branches: accessibleBranches,
      title: `دفعة كروت ${batch.startCardNumber} إلى ${batch.endCardNumber}`,
      fileName: `rosa-cards-${batch.startCardNumber}-${batch.endCardNumber}.xlsx`,
    });
    showToast(isEn ? 'Excel file exported.' : 'تم تصدير ملف Excel بنجاح.');
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    await revokePatientCard(cancelTarget.id, cancelReason || 'إلغاء كارت مفقود أو تالف');
    setCancelTarget(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0B3F3A]">
            {isEn ? 'Membership Cards Design & Print' : 'تصميم وطباعة الكروت'}
          </h1>
          <p className="mt-1 text-sm text-[#4E615C]">
            {isEn
              ? 'Standard CR80 size (85.6 × 54 mm + 3 mm bleed at 300 DPI) bound live to branch details.'
              : 'مقاس طباعة قياسي 85.6×54 مم مع هامش قص 3 مم بدقة 300 DPI، مربوط مباشرةً ببيانات الفرع.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            aria-label={isEn ? 'Select branch' : 'اختر الفرع'}
            className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-3.5 text-sm font-bold text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
          >
            {accessibleBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              exportCardsExcel({
                cards: filteredCards,
                branches: accessibleBranches,
                title: `كروت عضوية — ${branch?.name || 'عيادات روزا'}`,
              })
            }
            className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-sm font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>{isEn ? 'Export Excel' : 'تصدير Excel'}</span>
          </button>
        </div>
      </div>

      {/* Live Preview: Front & Back */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#E2E7DC] pb-4">
          <div>
            <h2 className="text-base font-bold text-[#0B3F3A]">
              {isEn ? 'Live Print Preview (Front & Back)' : 'معاينة الوجهين قبل الطباعة'}
            </h2>
            <p className="mt-0.5 text-xs text-[#6E7E79] tabular-nums">
              {CARD_TRIM_W_MM}×{CARD_TRIM_H_MM} mm · {isEn ? 'Bleed' : 'هامش قص'} {CARD_BLEED_MM} mm ({CARD_FULL_W_MM}×{CARD_FULL_H_MM} mm) · {CARD_DPI} DPI
            </p>
          </div>
          <label className="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold text-[#0B3F3A] cursor-pointer">
            <input
              type="checkbox"
              checked={includeCropMarks}
              onChange={(e) => setIncludeCropMarks(e.target.checked)}
              className="h-4 w-4 accent-[#0B3F3A]"
            />
            <span>{isEn ? 'Show crop marks (3mm bleed)' : 'إظهار علامات القص (هامش 3 مم)'}</span>
          </label>
        </div>

        {/* Two sides */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#4E615C]">
              <span>{isEn ? 'Front Side' : 'وجه الكارت'}</span>
              <span>#B8CD34 / #0B3F3A</span>
            </div>
            <div className="overflow-hidden rounded-lg border border-[#E2E7DC] bg-[#F8F9F4] aspect-[916/600] flex items-center justify-center">
              {frontPreviewUrl ? (
                <img
                  src={frontPreviewUrl}
                  alt={isEn ? 'Membership card front preview' : 'معاينة وجه كارت العضوية'}
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="text-xs text-[#6E7E79]">
                  {previewLoading ? (isEn ? 'Rendering…' : 'جاري التجهيز…') : '—'}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#4E615C]">
              <span>{isEn ? 'Back Side (Dynamic Branch Data)' : 'ظهر الكارت (بيانات الفرع المباشرة)'}</span>
              <span className="tabular-nums" dir="ltr">{previewCard.cardNumber || sampleCardNo}</span>
            </div>
            <div className="overflow-hidden rounded-lg border border-[#E2E7DC] bg-[#F8F9F4] aspect-[916/600] flex items-center justify-center">
              {backPreviewUrl ? (
                <img
                  src={backPreviewUrl}
                  alt={isEn ? 'Membership card back preview' : 'معاينة ظهر كارت العضوية'}
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="text-xs text-[#6E7E79]">
                  {previewLoading ? (isEn ? 'Rendering…' : 'جاري التجهيز…') : '—'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Live branch summary */}
        {branch && (
          <div className="rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-4 text-xs text-[#4E615C] space-y-1.5">
            <div className="font-bold text-[#0B3F3A]">
              {isEn ? 'Data pulled directly from Branches screen:' : 'البيانات المقروءة تلقائياً من شاشة الفروع:'}
            </div>
            <div>
              <strong className="text-[#0B3F3A]">{isEn ? 'Address:' : 'العنوان:'}</strong>{' '}
              {branch.address || branch.city || (isEn ? 'Missing — edit in Branches' : 'غير مسجل — يرجى تحديثه من شاشة الفروع')}
            </div>
            <div>
              <strong className="text-[#0B3F3A]">{isEn ? 'Booking & WhatsApp:' : 'للحجز وواتساب:'}</strong>{' '}
              {phones.length > 0 ? (
                <span dir="ltr" className="tabular-nums">
                  {phones.join('  |  ')}
                </span>
              ) : (
                <span className="text-[#7D221A]">
                  {isEn ? 'No phone numbers added yet.' : 'لا توجد أرقام مضافة بعد.'}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Confirmation Checkbox */}
        <label className="flex min-h-[44px] items-start gap-3 rosa-leaf-sm border border-[#B8CD34] bg-[#F5F8E2] px-4 py-3 text-sm font-bold text-[#0B3F3A] cursor-pointer">
          <input
            type="checkbox"
            checked={confirmedData}
            onChange={(e) => setConfirmedData(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#0B3F3A]"
          />
          <span>
            {isEn
              ? 'I confirm that the clinic name, branch address, and booking/WhatsApp numbers shown in the preview are accurate and ready for printing.'
              : 'أؤكد أن اسم الفرع والعنوان وأرقام الحجز والواتساب الظاهرة في المعاينة صحيحة ومطابقة وجاهزة للطباعة.'}
          </span>
        </label>
      </section>

      {/* Batch Issuance & Print Export */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Layers className="h-5 w-5 text-[#0B3F3A]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#0B3F3A]">
            {isEn ? 'Issue New Card Batch & Export PDF' : 'إصدار دفعة كروت جديدة وتصدير للمطبعة'}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <label className="mb-1.5 block text-xs font-bold text-[#4E615C]">
              {isEn ? 'Number of cards (1–200)' : 'عدد الكروت في الدفعة (1–200)'}
            </label>
            <input
              type="number"
              min={1}
              max={200}
              value={batchCount}
              onChange={(e) => setBatchCount(e.target.value)}
              disabled={!canIssueBatch || issuing}
              className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-sm font-bold text-[#0B3F3A] tabular-nums focus:border-[#0B3F3A] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-4">
            <label className="mb-1.5 block text-xs font-bold text-[#4E615C]">
              {isEn ? 'PDF page order' : 'ترتيب صفحات ملف PDF'}
            </label>
            <select
              value={exportMode}
              onChange={(e) => setExportMode(e.target.value as 'duplex' | 'front_and_backs')}
              className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-sm font-bold text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
            >
              <option value="duplex">
                {isEn ? 'Front + Back per card (Duplex print)' : 'وجه ثم ظهر لكل كارت (طباعة وجهين)'}
              </option>
              <option value="front_and_backs">
                {isEn ? '1 shared Front + all Backs' : 'وجه واحد ثابت ثم جميع الظهور'}
              </option>
            </select>
          </div>

          <div className="md:col-span-5">
            <label className="mb-1.5 block text-xs font-bold text-[#4E615C]">
              {isEn ? 'Batch notes (optional)' : 'ملاحظات الدفعة (اختياري)'}
            </label>
            <input
              type="text"
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              placeholder={isEn ? 'e.g. Print shop order #4' : 'مثال: طلب مطبعة شهر يناير'}
              disabled={!canIssueBatch || issuing}
              className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-sm text-[#0B3F3A] placeholder:text-[#6E7E79] focus:border-[#0B3F3A] focus:outline-none disabled:opacity-60"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canIssueBatch ? (
            <>
              <button
                type="button"
                disabled={issuing || Boolean(exportProgress)}
                onClick={() => void handleIssueBatch(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-btn bg-[#0B3F3A] px-5 text-sm font-bold text-white hover:bg-[#08302C] disabled:opacity-60 cursor-pointer"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isEn
                    ? `Issue & Export PDF (from ${sampleCardNo})`
                    : `إصدار الدفعة وتصدير PDF (يبدأ من ${sampleCardNo})`}
                </span>
              </button>
              <button
                type="button"
                disabled={issuing || Boolean(exportProgress)}
                onClick={() => void handleIssueBatch(false)}
                className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-sm font-bold text-[#0B3F3A] hover:border-[#0B3F3A] disabled:opacity-60 cursor-pointer"
              >
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                <span>{isEn ? 'Issue Only (No PDF)' : 'إصدار الدفعة فقط دون PDF'}</span>
              </button>
            </>
          ) : (
            <div className="text-xs font-bold text-[#6E7E79]">
              {isEn
                ? 'Issuing new card batches is restricted to management.'
                : 'إصدار دفعات كروت جديدة متاح للإدارة فقط (مدير النظام أو مدير الفرع).'}
            </div>
          )}

          {filteredCards.length > 0 && (
            <button
              type="button"
              disabled={Boolean(exportProgress)}
              onClick={() =>
                void handleExportPdfList(
                  filteredCards,
                  isEn ? 'Exporting filtered cards PDF…' : 'جاري تصدير الكروت الظاهرة إلى PDF…'
                )
              }
              className="inline-flex min-h-[44px] items-center gap-2 rosa-leaf-sm border border-[#0B3F3A] bg-[#F8F9F4] px-4 text-sm font-bold text-[#0B3F3A] hover:bg-[#F5F8E2] disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>
                {isEn
                  ? `Export Filtered PDF (${filteredCards.length})`
                  : `تصدير المعروض PDF (${filteredCards.length})`}
              </span>
            </button>
          )}
        </div>

        {/* Chunked PDF Progress Bar */}
        {exportProgress && (
          <div className="rosa-leaf-sm border border-[#B8CD34] bg-[#F5F8E2] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[#0B3F3A]">
              <span>{exportProgress.label}</span>
              <span className="tabular-nums">
                {exportProgress.done} / {exportProgress.total}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white">
              <div
                className="h-full bg-[#0B3F3A] transition-all duration-150"
                style={{
                  width: `${
                    exportProgress.total > 0
                      ? Math.round((exportProgress.done / exportProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs font-bold text-[#6E7E79]">{isEn ? 'Total Cards' : 'إجمالي الكروت'}</div>
          <div className="mt-1 text-2xl font-bold text-[#0B3F3A] tabular-nums">{stats.total}</div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs font-bold text-[#6E7E79]">{isEn ? 'Available' : 'متاح للربط'}</div>
          <div className="mt-1 text-2xl font-bold text-[#0B3F3A] tabular-nums">{stats.available}</div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs font-bold text-[#6E7E79]">{isEn ? 'Linked' : 'مربوط بمريض'}</div>
          <div className="mt-1 text-2xl font-bold text-[#0B3F3A] tabular-nums">{stats.linked}</div>
        </div>
        <div className="rosa-leaf-card border border-[#E2E7DC] bg-white p-4">
          <div className="text-xs font-bold text-[#6E7E79]">{isEn ? 'Cancelled' : 'ملغي'}</div>
          <div className="mt-1 text-2xl font-bold text-[#7D221A] tabular-nums">{stats.cancelled}</div>
        </div>
      </div>

      {/* Batches History */}
      {branchBatches.length > 0 && (
        <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0B3F3A]">
            {isEn ? 'Issued Batches' : 'سجل الدفعات الصادرة'}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="border-b border-[#E2E7DC] text-start text-xs font-bold text-[#6E7E79]">
                  <th className="pb-2.5 text-start">{isEn ? 'Range' : 'النطاق'}</th>
                  <th className="pb-2.5 text-start">{isEn ? 'Count' : 'العدد'}</th>
                  <th className="pb-2.5 text-start">{isEn ? 'Date' : 'التاريخ'}</th>
                  <th className="pb-2.5 text-start">{isEn ? 'Notes' : 'ملاحظات'}</th>
                  <th className="pb-2.5 text-end">{isEn ? 'Export' : 'تصدير'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E7DC]">
                {branchBatches.map((batch) => {
                  const cardsInBatch = patientCards
                    .filter((c) => c.batchId === batch.id)
                    .sort((a, b) => (a.cardNumber || a.id).localeCompare(b.cardNumber || b.id));
                  return (
                    <tr key={batch.id}>
                      <td className="py-3 font-bold text-[#0B3F3A] tabular-nums" dir="ltr">
                        {batch.startCardNumber} → {batch.endCardNumber}
                      </td>
                      <td className="py-3 tabular-nums text-[#4E615C]">{batch.count}</td>
                      <td className="py-3 tabular-nums text-[#4E615C]">{batch.createdAt.slice(0, 10)}</td>
                      <td className="py-3 text-[#4E615C]">{batch.notes || '—'}</td>
                      <td className="py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={Boolean(exportProgress)}
                            onClick={() => void handleExportPdfList(cardsInBatch)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-3 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportBatchExcel(batch)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-bold text-[#0B3F3A] cursor-pointer"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Excel</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Cards Registry */}
      <section className="rosa-leaf-card border border-[#E2E7DC] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-bold text-[#0B3F3A]">
            {isEn ? 'Cards Registry' : 'سجل الكروت'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7E79]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={isEn ? 'Search ROSA-0001 or patient…' : 'بحث برقم الكارت أو اسم المريض…'}
                className="min-h-[44px] w-60 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] ps-9 pe-3 text-xs text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>

            <div className="flex rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-1">
              {(
                [
                  ['all', isEn ? 'All' : 'الكل'],
                  ['available', isEn ? 'Available' : 'متاح'],
                  ['linked', isEn ? 'Linked' : 'مربوط'],
                  ['cancelled', isEn ? 'Cancelled' : 'ملغي'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`min-h-[44px] rosa-leaf-sm px-3 text-xs font-bold cursor-pointer ${
                    statusFilter === key
                      ? 'bg-[#B8CD34] text-[#0B3F3A]'
                      : 'text-[#4E615C] hover:text-[#0B3F3A]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredCards.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#6E7E79]">
            {isEn ? 'No cards match this filter.' : 'لا توجد كروت مطابقة لهذا الفلتر.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-[#E2E7DC] text-xs font-bold text-[#6E7E79]">
                  <th className="pb-2.5 text-start">{isEn ? 'Card #' : 'رقم الكارت'}</th>
                  <th className="pb-2.5 text-start">{isEn ? 'Status' : 'الحالة'}</th>
                  <th className="pb-2.5 text-start">{isEn ? 'Patient' : 'المريض المرتبط'}</th>
                  <th className="pb-2.5 text-start">{isEn ? 'QR Token' : 'رمز QR'}</th>
                  <th className="pb-2.5 text-end">{isEn ? 'Action' : 'إجراء'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E7DC]">
                {filteredCards.slice(0, 150).map((card) => {
                  const st = normalizeCardStatus(card.status);
                  return (
                    <tr key={card.id}>
                      <td className="py-3 font-bold text-[#0B3F3A] tabular-nums" dir="ltr">
                        {card.cardNumber || card.id}
                      </td>
                      <td className="py-3">
                        <span
                          className={`inline-flex items-center gap-1 rosa-leaf-sm px-2.5 py-1 text-xs font-bold ${
                            st === 'available'
                              ? 'bg-[#F5F8E2] text-[#0B3F3A]'
                              : st === 'linked'
                                ? 'bg-[#0B3F3A] text-white'
                                : 'bg-[#FCF4F3] text-[#7D221A]'
                          }`}
                        >
                          {st === 'available' && (isEn ? 'Available' : 'متاح')}
                          {st === 'linked' && (
                            <>
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              {isEn ? 'Linked' : 'مربوط'}
                            </>
                          )}
                          {st === 'cancelled' && (
                            <>
                              <Ban className="h-3 w-3" aria-hidden="true" />
                              {isEn ? 'Cancelled' : 'ملغي'}
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-3 text-[#4E615C]">
                        {card.patientName ? (
                          <div>
                            <div className="font-bold text-[#0B3F3A]">{card.patientName}</div>
                            <div className="text-[11px] tabular-nums">{card.fileNo}</div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 text-[11px] text-[#6E7E79] font-mono" dir="ltr">
                        {card.token.slice(0, 18)}…
                      </td>
                      <td className="py-3 text-end">
                        {st !== 'cancelled' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelTarget(card);
                              setCancelReason('');
                            }}
                            className="min-h-[44px] rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] px-3 text-xs font-bold text-[#7D221A] cursor-pointer hover:bg-[#f7e7e5]"
                          >
                            {isEn ? 'Cancel' : 'إلغاء الكارت'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#6E7E79]">
                            {card.revokeReason || (isEn ? 'Cancelled' : 'ملغي نهائياً')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Cancel Card Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4"
          onClick={() => setCancelTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#7D221A]">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                <h3 className="text-base font-bold">
                  {isEn ? 'Cancel Membership Card' : 'إلغاء كارت العضوية نهائياً'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="flex h-10 w-10 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm text-[#4E615C]">
              {isEn
                ? `Card ${cancelTarget.cardNumber || cancelTarget.id} will be permanently cancelled and can never be linked again.`
                : `سيتم إلغاء الكارت ${cancelTarget.cardNumber || cancelTarget.id} نهائياً ولن يمكن إعادة ربطه بأي مريض.`}
            </p>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#4E615C]">
                {isEn ? 'Cancellation reason' : 'سبب الإلغاء'}
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder={isEn ? 'e.g. Lost card' : 'مثال: فقدان الكارت / تلف الطباعة'}
                className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              />
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="min-h-[44px] flex-1 rosa-leaf-sm border border-[#E2E7DC] bg-white text-sm font-bold text-[#0B3F3A] cursor-pointer"
              >
                {isEn ? 'Back' : 'تراجع'}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancel()}
                className="min-h-[44px] flex-1 rosa-leaf-btn bg-[#7D221A] text-sm font-bold text-white cursor-pointer"
              >
                {isEn ? 'Confirm Cancel' : 'تأكيد الإلغاء'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
