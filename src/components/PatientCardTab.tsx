import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Printer,
  RefreshCw,
  Ban,
  Copy,
  Check,
  ShieldCheck,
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
    settings,
    getPatientCards,
    issuePatientCard,
    revokePatientCard,
    showToast,
  } = useItqan();

  const cards = getPatientCards(patient.id);
  const activeCard = cards.find((c) => c.status === 'active') || null;
  const branchName = branches.find((b) => b.id === patient.branchId)?.name || patient.branchId;

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reissueOpen, setReissueOpen] = useState(false);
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
      color: { dark: '#22304A', light: '#FFFFFF' },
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

  const handleIssue = async () => {
    setBusy(true);
    try {
      await issuePatientCard(patient.id);
      setReissueOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إصدار الكارت.', 'error');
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

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#22304A]">كارت المركز ورمز QR</h2>
          <p className="mt-0.5 text-xs text-[#5C6B82]">
            يحوي الرمز مُعرّفاً عشوائياً فقط دون أي بيانات شخصية أو طبية لحماية خصوصية المريض.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {!activeCard ? (
            <button
              type="button"
              disabled={busy || patient.status !== 'active'}
              onClick={handleIssue}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1F7A70] px-4 py-2 text-xs font-medium text-white hover:bg-[#186259] disabled:opacity-60 cursor-pointer"
            >
              <QrCode className="h-4 w-4" />
              <span>{busy ? 'جاري الإصدار...' : 'إصدار كارت جديد'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1F7A70] px-4 py-2 text-xs font-medium text-white hover:bg-[#186259] cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                <span>طباعة الكارت</span>
              </button>
              <button
                type="button"
                onClick={() => setReissueOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E5EAF0] bg-white px-3.5 py-2 text-xs font-medium text-[#22304A] hover:bg-[#FAFBFC] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>إعادة إصدار</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRevokeError('');
                  setRevokeReason('فقدان الكارت');
                  setRevokeOpen(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#F2C9C5] bg-[#FDF3F2] px-3.5 py-2 text-xs font-medium text-[#912018] hover:bg-[#FAE6E4] cursor-pointer"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>إلغاء الكارت</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Active Printable CR80 Card */}
      {activeCard ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,420px)_1fr] items-start">
          <div className="itqan-print-card mx-auto w-full max-w-[400px] overflow-hidden rounded-2xl border border-[#DCE4EC] bg-white shadow-sm">
            <div className="flex items-center justify-between bg-[#1F7A70] px-5 py-3.5 text-white">
              <div className="min-w-0">
                <div className="text-xs font-medium text-white/80">بطاقة متابعة مريض</div>
                <div className="truncate text-sm font-bold">{settings.centerName || 'مركز إتقان'}</div>
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                <svg className="h-5 w-5" viewBox="0 0 512 512" fill="none" aria-hidden="true">
                  <path
                    d="M168 156C168 142.745 178.745 132 192 132H320C333.255 132 344 142.745 344 156V324C344 352.719 320.719 376 292 376H220C191.281 376 168 352.719 168 324V156Z"
                    stroke="#FFFFFF"
                    strokeWidth="30"
                    strokeLinejoin="round"
                  />
                  <path d="M256 200V304" stroke="#FFFFFF" strokeWidth="32" strokeLinecap="round" />
                  <path d="M204 252H308" stroke="#FFFFFF" strokeWidth="32" strokeLinecap="round" />
                </svg>
              </div>
            </div>

            <div className="flex items-center gap-4 p-5">
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <div className="text-[11px] text-[#8896AA]">اسم المريض</div>
                  <div className="text-sm font-bold text-[#22304A] leading-snug">
                    {patient.fullName}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[11px] text-[#8896AA]">رقم الملف</div>
                    <div className="text-xs font-semibold text-[#22304A] tabular-nums">
                      {patient.fileNo}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#8896AA]">الفرع</div>
                    <div className="truncate text-xs font-medium text-[#22304A]">{branchName}</div>
                  </div>
                </div>
                <div className="pt-1 text-[10px] text-[#8896AA]">
                  امسح الكارت في الاستقبال لتسجيل الحضور
                </div>
              </div>

              <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-xl border border-[#E5EAF0] bg-white p-1.5">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR ${patient.fileNo}`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <QrCode className="h-10 w-10 text-[#CFD8E3]" />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[#E5EAF0] bg-white p-5 print:hidden">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1F7A70]">
              <ShieldCheck className="h-4 w-4" />
              <span>الكارت نشط وقابل للاستخدام</span>
            </div>
            <div className="text-xs text-[#5C6B82] space-y-1.5">
              <div>
                <span className="text-[#8896AA]">تاريخ الإصدار: </span>
                <span className="tabular-nums">{formatArabicDateTime(activeCard.issuedAt)}</span>
              </div>
              <div>
                <span className="text-[#8896AA]">الرمز العشوائي (دون بيانات شخصية):</span>
                <div className="mt-1.5 flex items-center gap-2">
                  <code
                    dir="ltr"
                    className="block flex-1 truncate rounded-lg border border-[#E5EAF0] bg-[#FAFBFC] px-3 py-2 text-[11px] text-[#22304A] tabular-nums"
                  >
                    {activeCard.token}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[#E5EAF0] bg-white px-3 text-xs text-[#5C6B82] hover:text-[#22304A] cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-[#1F7A70]" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-[#8896AA]">
              عند فقدان الكارت أو الاشتباه في تصويره، استخدم «إلغاء الكارت» أو «إعادة إصدار» لإبطال
              الرمز القديم فوراً ومنع تسجيل الحضور به.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#CFD8E3] bg-white px-6 py-12 text-center print:hidden">
          <QrCode className="mx-auto h-9 w-9 text-[#8896AA]" />
          <p className="mt-3 text-sm font-medium text-[#22304A]">لا يوجد كارت QR نشط لهذا المريض</p>
          <p className="mt-1 text-xs text-[#8896AA]">
            أصدر كارتاً قابلاً للطباعة برمز عشوائي آمن لتسجيل الحضور السريع في الاستقبال.
          </p>
        </div>
      )}

      {/* Card History (never hard deleted) */}
      {cards.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-[#E5EAF0] bg-white print:hidden">
          <div className="border-b border-[#EDF1F5] bg-[#FAFBFC] px-5 py-3 text-xs font-semibold text-[#22304A]">
            سجل الكروت الصادرة ({cards.length})
          </div>
          <div className="divide-y divide-[#EDF1F5]">
            {cards.map((c) => (
              <div
                key={c.id}
                className="flex flex-col gap-1.5 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-semibold ${
                        c.status === 'active' ? 'text-[#1F7A70]' : 'text-[#8896AA]'
                      }`}
                    >
                      {c.status === 'active' ? 'نشط' : 'ملغي'}
                    </span>
                    <span className="text-[#8896AA]">·</span>
                    <code dir="ltr" className="text-[11px] text-[#5C6B82] tabular-nums">
                      {c.token}
                    </code>
                  </div>
                  {c.revokeReason && (
                    <div className="text-[11px] text-[#8F492C]">
                      سبب الإلغاء: {c.revokeReason}
                      {c.revokedBy ? ` — ${c.revokedBy}` : ''}
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-[#8896AA] tabular-nums">
                  صدر: {formatArabicDateTime(c.issuedAt)}
                  {c.revokedAt ? ` · أُلغي: ${formatArabicDateTime(c.revokedAt)}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Reissue Confirmation Modal */}
      {reissueOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#22304A]/40 p-4 backdrop-blur-[2px] print:hidden">
          <div className="w-full max-w-sm rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-xl">
            <h3 className="text-sm font-semibold text-[#22304A]">إعادة إصدار كارت QR</h3>
            <p className="mt-2 text-xs leading-relaxed text-[#5C6B82]">
              سيتم إلغاء الكارت النشط الحالي فوراً والاحتفاظ به في السجل، وإصدار رمز QR عشوائي جديد تماماً.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReissueOpen(false)}
                className="rounded-lg border border-[#E5EAF0] px-4 py-2 text-xs text-[#5C6B82] cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleIssue}
                className="rounded-lg bg-[#1F7A70] px-4 py-2 text-xs font-medium text-white hover:bg-[#186259] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'جاري التنفيذ...' : 'تأكيد إعادة الإصدار'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revoke Modal */}
      {revokeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#22304A]/40 p-4 backdrop-blur-[2px] print:hidden">
          <div className="w-full max-w-sm rounded-xl border border-[#E5EAF0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E5EAF0] pb-3">
              <h3 className="text-sm font-semibold text-[#22304A]">إلغاء الكارت النشط</h3>
              <button type="button" onClick={() => setRevokeOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4 text-[#5C6B82]" />
              </button>
            </div>
            <form onSubmit={handleRevoke} className="mt-4 space-y-3">
              <label className="block text-xs font-medium text-[#22304A]">سبب الإلغاء</label>
              <input
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="مثال: فقدان الكارت أو تلف الطباعة"
                className="h-10 w-full rounded-lg border border-[#CFD8E3] px-3 text-sm focus:border-[#1F7A70] focus:outline-none"
              />
              {revokeError && <p className="text-xs text-[#B42318]">{revokeError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRevokeOpen(false)}
                  className="rounded-lg border border-[#E5EAF0] px-4 py-2 text-xs text-[#5C6B82] cursor-pointer"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#B42318] px-4 py-2 text-xs font-medium text-white hover:bg-[#912018] disabled:opacity-60 cursor-pointer"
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
