import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Printer,
  RefreshCw,
  Ban,
  Copy,
  Check,
  ShieldCheck,
  Link2,
  X,
} from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { formatArabicDateTime } from '../lib/money';
import type { Patient } from '../types/domain';

interface Props {
  patient: Patient;
}

export function PatientCardTab({ patient }: Props) {
  const {
    branches,
    patientCards,
    getPatientCards,
    issuePatientCard,
    linkAvailableCardToPatient,
    replacePatientCard,
    revokePatientCard,
    showToast,
  } = useItqan();

  const cards = getPatientCards(patient.id);
  const activeCard =
    cards.find((c) => c.status === 'linked' || c.status === 'active') || null;
  const branchName = branches.find((b) => b.id === patient.branchId)?.name || patient.branchId;

  const availableBranchCards = useMemo(
    () =>
      patientCards
        .filter((c) => c.branchId === patient.branchId && c.status === 'available' && c.patientId === '')
        .sort((a, b) => (a.cardNumber || a.id).localeCompare(b.cardNumber || b.id)),
    [patientCards, patient.branchId]
  );

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Link available card modal
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState('');

  // Replace lost card modal
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replaceInput, setReplaceInput] = useState('');
  const [replaceReason, setReplaceReason] = useState('فقدان الكارت');
  const [replaceError, setReplaceError] = useState('');

  // Cancel card modal
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState('فقدان الكارت');
  const [revokeError, setRevokeError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!activeCard?.token) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(activeCard.token, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B3F3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activeCard?.token]);

  const handleIssueLegacy = async () => {
    setBusy(true);
    try {
      await issuePatientCard(patient.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إصدار الكارت.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkAvailable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkInput.trim()) {
      setLinkError('امسح كود QR أو اختر كارتاً متاحاً.');
      return;
    }
    setBusy(true);
    setLinkError('');
    try {
      await linkAvailableCardToPatient(linkInput.trim(), patient.id);
      setLinkInput('');
      setLinkOpen(false);
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'تعذر ربط الكارت.');
    } finally {
      setBusy(false);
    }
  };

  const handleReplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCard) return;
    if (!replaceInput.trim()) {
      setReplaceError('اختر الكارت البديل المتاح أو امسح رمزه.');
      return;
    }
    setBusy(true);
    setReplaceError('');
    try {
      await replacePatientCard(activeCard.id, replaceInput.trim(), replaceReason);
      setReplaceInput('');
      setReplaceOpen(false);
    } catch (err) {
      setReplaceError(err instanceof Error ? err.message : 'تعذر استبدال الكارت.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCard) return;
    if (revokeReason.trim().length < 3) {
      setRevokeError('اكتب سبب إلغاء الكارت (3 أحرف على الأقل).');
      return;
    }
    setBusy(true);
    setRevokeError('');
    try {
      await revokePatientCard(activeCard.id, revokeReason.trim());
      setRevokeOpen(false);
    } catch (err) {
      setRevokeError(err instanceof Error ? err.message : 'تعذر إلغاء الكارت.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyToken = async () => {
    if (!activeCard?.token) return;
    try {
      await navigator.clipboard.writeText(activeCard.token);
      setCopied(true);
      showToast('تم نسخ رمز الكارت لاختباره في شاشة الاستقبال.', 'info');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('تعذر النسخ التلقائي — يمكنك نسخ الرمز يدوياً.', 'error');
    }
  };

  const statusLabel = (s: string) => {
    if (s === 'linked' || s === 'active') return 'مربوط';
    if (s === 'available') return 'متاح';
    return 'ملغي';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-[#0B3F3A]">كارت عضوية المريض</h2>
          <p className="mt-0.5 text-xs text-[#4E615C]">
            يحمل رمز QR مُعرّفاً عشوائياً فقط دون أي بيانات شخصية أو طبية لحماية الخصوصية. لا يُربط كارت واحد بمريضين.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {!activeCard ? (
            <>
              <button
                type="button"
                disabled={busy || patient.status !== 'active'}
                onClick={() => {
                  setLinkError('');
                  setLinkInput('');
                  setLinkOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
              >
                <Link2 className="h-4 w-4 text-[#B8CD34]" aria-hidden="true" />
                <span>ربط كارت متاح</span>
              </button>
              <button
                type="button"
                disabled={busy || patient.status !== 'active'}
                onClick={handleIssueLegacy}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] disabled:opacity-60 cursor-pointer"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? 'جاري الإصدار...' : 'إصدار رمز فردي'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white hover:bg-[#082F2B] cursor-pointer"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>طباعة الكارت</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setReplaceError('');
                  setReplaceInput('');
                  setReplaceReason('فقدان الكارت');
                  setReplaceOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3.5 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>استبدال بكارت متاح</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRevokeError('');
                  setRevokeReason('فقدان الكارت');
                  setRevokeOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] px-3.5 text-xs font-bold text-[#7D221A] hover:bg-[#f7e7e5] cursor-pointer"
              >
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                <span>إلغاء الكارت</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Linked Rosa Membership Card Preview */}
      {activeCard ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,440px)_1fr] items-start">
          <div className="itqan-print-card mx-auto w-full max-w-[430px] overflow-hidden rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] flex aspect-[85.6/54]">
            {/* Right 2/3 Section */}
            <div className="flex-1 p-5 flex flex-col justify-between text-[#0B3F3A]">
              <div>
                <div className="text-lg font-bold leading-tight">عيادات روزا</div>
                <div className="text-[11px] font-bold mt-0.5">للتخسيس والتجميل والعلاج الطبيعي</div>
                <div className="mt-2 h-1 w-16 bg-[#B8CD34]" />
              </div>

              <div className="space-y-1.5 text-xs">
                <div>
                  <div className="text-[10px] font-bold text-[#6E7E79]">المريض</div>
                  <div className="font-bold text-[#0B3F3A]">{patient.fullName}</div>
                </div>
                <div className="flex items-center gap-4 text-[11px] tabular-nums text-[#4E615C]">
                  <span>{patient.fileNo}</span>
                  <span>{branchName}</span>
                </div>
              </div>
            </div>

            {/* Left 1/3 Dark Green Section */}
            <div className="w-[34%] shrink-0 bg-[#0B3F3A] border-s-2 border-[#B8CD34] p-3 flex flex-col items-center justify-center text-center gap-2">
              <div className="h-24 w-24 rosa-leaf-sm bg-white p-1.5 flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR ${activeCard.cardNumber || patient.fileNo}`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <QrCode className="h-10 w-10 text-[#E2E7DC]" aria-hidden="true" />
                )}
              </div>
              <div className="text-[10px] font-bold text-[#F8F9F4]">كارت العضوية</div>
              <div className="text-xs font-bold text-[#B8CD34] tabular-nums" dir="ltr">
                {activeCard.cardNumber || 'QR'}
              </div>
            </div>
          </div>

          <div className="space-y-3 rosa-leaf-card border border-[#E2E7DC] bg-white p-5 print:hidden">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3F3A]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>الكارت مربوط ونشط</span>
            </div>
            <div className="text-xs text-[#4E615C] space-y-2">
              {activeCard.cardNumber && (
                <div>
                  <span className="text-[#6E7E79]">رقم الكارت: </span>
                  <strong dir="ltr" className="text-[#0B3F3A] tabular-nums">{activeCard.cardNumber}</strong>
                </div>
              )}
              <div>
                <span className="text-[#6E7E79]">تاريخ الإصدار: </span>
                <span className="tabular-nums">{formatArabicDateTime(activeCard.issuedAt)}</span>
              </div>
              <div>
                <span className="text-[#6E7E79]">رمز QR العشوائي:</span>
                <div className="mt-1.5 flex items-center gap-2">
                  <code
                    dir="ltr"
                    className="block flex-1 truncate rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] px-3 py-2 text-[11px] text-[#0B3F3A] tabular-nums"
                  >
                    {activeCard.token}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    <span>{copied ? 'تم' : 'نسخ'}</span>
                  </button>
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-[#6E7E79]">
              عند فقدان الكارت استخدم «استبدال بكارت متاح» لإلغاء الكارت القديم وربط كارت جديد في نفس العملية.
            </p>
          </div>
        </div>
      ) : (
        <div className="rosa-leaf-card border border-dashed border-[#E2E7DC] bg-white px-6 py-12 text-center print:hidden">
          <QrCode className="mx-auto h-9 w-9 text-[#C3CCC0]" aria-hidden="true" />
          <p className="mt-3 text-sm font-bold text-[#0B3F3A]">لا يوجد كارت عضوية مربوط بهذا المريض</p>
          <p className="mt-1 text-xs text-[#6E7E79]">
            اربط كارتاً مطبوعاً متاحاً من مخزون الفرع ({availableBranchCards.length} متاح) لتسجيل الحضور السريع.
          </p>
        </div>
      )}

      {/* Card History */}
      {cards.length > 0 && (
        <div className="overflow-hidden rosa-leaf-card border border-[#E2E7DC] bg-white print:hidden">
          <div className="border-b border-[#E2E7DC] bg-[#F8F9F4] px-5 py-3 text-xs font-bold text-[#0B3F3A]">
            سجل الكروت ({cards.length})
          </div>
          <div className="divide-y divide-[#E2E7DC]">
            {cards.map((c) => (
              <div
                key={c.id}
                className="flex flex-col gap-1.5 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-bold ${
                        c.status === 'linked' || c.status === 'active'
                          ? 'text-[#0B3F3A]'
                          : 'text-[#7D221A]'
                      }`}
                    >
                      {statusLabel(c.status)}
                    </span>
                    {c.cardNumber && (
                      <>
                        <span className="text-[#6E7E79]">·</span>
                        <span dir="ltr" className="font-bold text-[#0B3F3A] tabular-nums">
                          {c.cardNumber}
                        </span>
                      </>
                    )}
                  </div>
                  {c.revokeReason && (
                    <div className="text-[11px] text-[#7D221A]">
                      سبب الإلغاء: {c.revokeReason}
                      {c.revokedBy ? ` — ${c.revokedBy}` : ''}
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-[#6E7E79] tabular-nums">
                  صدر: {formatArabicDateTime(c.issuedAt)}
                  {c.revokedAt ? ` · أُلغي: ${formatArabicDateTime(c.revokedAt)}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Link Available Card Modal */}
      {linkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 print:hidden"
          onClick={() => setLinkOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-bold text-[#0B3F3A]">ربط كارت عضوية متاح</h3>
              <button
                type="button"
                onClick={() => setLinkOpen(false)}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4 text-[#4E615C]" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleLinkAvailable} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">
                  امسح QR أو أدخل رقم الكارت (مثل ROSA-0002)
                </label>
                <input
                  dir="ltr"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="ROSA-0002"
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>
              {availableBranchCards.length > 0 && (
                <select
                  value={
                    availableBranchCards.find(
                      (c) =>
                        c.token === linkInput.trim() ||
                        (c.cardNumber && c.cardNumber.toUpperCase() === linkInput.trim().toUpperCase())
                    )?.token || ''
                  }
                  onChange={(e) => setLinkInput(e.target.value)}
                  className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-bold text-[#0B3F3A]"
                >
                  <option value="">أو اختر من الكروت المتاحة ({availableBranchCards.length})</option>
                  {availableBranchCards.map((c) => (
                    <option key={c.id} value={c.token}>
                      {c.cardNumber || c.id}
                    </option>
                  ))}
                </select>
              )}
              {linkError && <p className="text-xs font-bold text-[#7D221A]">{linkError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLinkOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-xs font-bold text-[#4E615C] cursor-pointer"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-5 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'جاري الربط...' : 'تأكيد الربط'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Replace Lost Card Modal */}
      {replaceOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 print:hidden"
          onClick={() => setReplaceOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-bold text-[#0B3F3A]">إلغاء الكارت المفقود وربط بديل</h3>
              <button
                type="button"
                onClick={() => setReplaceOpen(false)}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4 text-[#4E615C]" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleReplace} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">الكارت البديل المتاح</label>
                <input
                  dir="ltr"
                  value={replaceInput}
                  onChange={(e) => setReplaceInput(e.target.value)}
                  placeholder="ROSA-0003"
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm tabular-nums text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
                />
              </div>
              {availableBranchCards.length > 0 && (
                <select
                  value={
                    availableBranchCards.find(
                      (c) =>
                        c.token === replaceInput.trim() ||
                        (c.cardNumber && c.cardNumber.toUpperCase() === replaceInput.trim().toUpperCase())
                    )?.token || ''
                  }
                  onChange={(e) => setReplaceInput(e.target.value)}
                  className="min-h-[44px] w-full rosa-leaf-sm border border-[#E2E7DC] bg-white px-3 text-xs font-bold text-[#0B3F3A]"
                >
                  <option value="">أو اختر من الكروت المتاحة ({availableBranchCards.length})</option>
                  {availableBranchCards.map((c) => (
                    <option key={c.id} value={c.token}>
                      {c.cardNumber || c.id}
                    </option>
                  ))}
                </select>
              )}
              <div>
                <label className="block text-xs font-bold text-[#0B3F3A]">سبب إلغاء الكارت القديم</label>
                <input
                  value={replaceReason}
                  onChange={(e) => setReplaceReason(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A]"
                />
              </div>
              {replaceError && <p className="text-xs font-bold text-[#7D221A]">{replaceError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReplaceOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-xs font-bold text-[#4E615C] cursor-pointer"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] rosa-leaf-btn bg-[#0B3F3A] px-5 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'جاري الاستبدال...' : 'تأكيد الاستبدال'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revoke Modal */}
      {revokeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3F3A]/40 p-4 print:hidden"
          onClick={() => setRevokeOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-[#E2E7DC] bg-[#F8F9F4] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E7DC] pb-3">
              <h3 className="text-sm font-bold text-[#0B3F3A]">إلغاء الكارت نهائياً</h3>
              <button
                type="button"
                onClick={() => setRevokeOpen(false)}
                className="flex h-11 w-11 items-center justify-center rosa-leaf-sm cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4 text-[#4E615C]" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleRevoke} className="mt-4 space-y-3">
              <label className="block text-xs font-bold text-[#0B3F3A]">سبب الإلغاء</label>
              <input
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="مثال: فقدان الكارت أو تلف الطباعة"
                className="min-h-[44px] w-full rosa-leaf-sm border border-[#C3CCC0] bg-white px-3 text-sm text-[#0B3F3A] focus:border-[#0B3F3A] focus:outline-none"
              />
              {revokeError && <p className="text-xs font-bold text-[#7D221A]">{revokeError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRevokeOpen(false)}
                  className="min-h-[44px] rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-xs font-bold text-[#4E615C] cursor-pointer"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] rosa-leaf-btn bg-[#7D221A] px-4 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'جاري الإلغاء...' : 'تأكيد الإلغاء'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
