import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { useItqan } from '../context/ItqanContext';
import { formatEgyptPhoneDisplay } from '../lib/money';
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  toWaMeDigits,
  WHATSAPP_TYPE_LABEL,
  type WhatsAppMessageType,
} from '../lib/whatsapp';
import type { Patient } from '../types/domain';

interface Props {
  patient: Patient;
  initialType?: WhatsAppMessageType;
  branchName?: string;
  date?: string;
  time?: string;
  remainingPiasters?: number;
  invoiceNo?: string;
  onClose: () => void;
}

export function WhatsAppActionModal({
  patient,
  initialType = 'confirmation',
  branchName,
  date,
  time,
  remainingPiasters,
  invoiceNo,
  onClose,
}: Props) {
  const { settings, branches, setPatientWhatsAppConsent, logWhatsAppMessage, showToast } = useItqan();

  const [msgType, setMsgType] = useState<WhatsAppMessageType>(initialType);
  const [copied, setCopied] = useState(false);
  const [updatingConsent, setUpdatingConsent] = useState(false);

  const resolvedBranchName =
    branchName || branches.find((b) => b.id === patient.branchId)?.name || '';
  const hasConsent = Boolean(patient.whatsappConsent);
  const waDigits = toWaMeDigits(patient.phone);
  const validPhone = /^201[0125][0-9]{8}$/.test(waDigits);

  const message = useMemo(
    () =>
      buildWhatsAppMessage({
        type: msgType,
        patientName: patient.fullName,
        gender: patient.gender,
        clinicName: settings.centerName || 'عيادات روزا',
        branchName: resolvedBranchName,
        date,
        time,
        remainingPiasters,
        invoiceNo,
      }),
    [msgType, patient.fullName, patient.gender, settings.centerName, resolvedBranchName, date, time, remainingPiasters, invoiceNo]
  );

  const waUrl = validPhone ? buildWhatsAppUrl(patient.phone, message) : '';

  const handleToggleConsent = async () => {
    setUpdatingConsent(true);
    try {
      await setPatientWhatsAppConsent(patient.id, !hasConsent);
    } finally {
      setUpdatingConsent(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      showToast('تم نسخ نص الرسالة.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('تعذر النسخ التلقائي. يمكنك تحديد النص ونسخه يدوياً.', 'error');
    }
  };

  const handleLogClick = () => {
    void logWhatsAppMessage({
      patientId: patient.id,
      patientName: patient.fullName,
      branchId: patient.branchId,
      phone: patient.phone,
      messageType: msgType,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B3F3A]/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-xl border border-[#E2E7DC] bg-white p-6 sm:rounded-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E7DC] pb-3.5">
          <div>
            <h2 id="wa-modal-title" className="text-base font-bold text-[#0B3F3A]">
              رسالة واتساب يدوية
            </h2>
            <p className="mt-1 text-xs text-[#4E615C] tabular-nums">
              {patient.fullName} · {patient.gender === 'female' ? 'صيغة مؤنث' : 'صيغة مذكر'} ·{' '}
              <span dir="ltr">{formatEgyptPhoneDisplay(patient.phone)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rosa-leaf-sm text-[#4E615C] hover:text-[#0B3F3A] cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Message Type Tabs */}
        <div
          className="mt-4 flex gap-1 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-1"
          role="tablist"
          aria-label="نوع الرسالة"
        >
          {(['confirmation', 'reminder', 'balance'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={msgType === t}
              onClick={() => setMsgType(t)}
              className={`min-h-[44px] flex-1 rosa-leaf-sm px-2 text-xs font-bold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                msgType === t
                  ? 'bg-[#B8CD34] text-[#0B3F3A]'
                  : 'text-[#4E615C] hover:text-[#0B3F3A]'
              }`}
            >
              {WHATSAPP_TYPE_LABEL[t]}
            </button>
          ))}
        </div>

        {/* Privacy Notice */}
        <div className="mt-4 flex items-start gap-2 rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-3 text-xs text-[#4E615C]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0B3F3A]" aria-hidden="true" />
          <span>
            الرسالة إدارية فقط وتخلو تماماً من أي بيانات طبية أو قياسات أو أدوية، وتُفتح عبر رابط
            واتساب اليدوي.
          </span>
        </div>

        {/* Consent Gate */}
        {!hasConsent ? (
          <div className="mt-4 space-y-3 rosa-leaf-sm border border-[#DFB8B4] bg-[#FCF4F3] p-4">
            <p className="text-xs font-bold text-[#7D221A]">
              لم تُسجل موافقة المريض على استقبال رسائل واتساب بعد. لا يُسمح بفتح الرابط قبل تسجيل
              الموافقة.
            </p>
            <button
              type="button"
              disabled={updatingConsent}
              onClick={handleToggleConsent}
              className="inline-flex min-h-[44px] items-center justify-center rosa-leaf-btn bg-[#0B3F3A] px-4 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B] disabled:opacity-60 cursor-pointer"
            >
              {updatingConsent ? 'جاري التسجيل...' : 'تسجيل موافقة المريض الآن'}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-bold text-[#0B3F3A]">معاينة الرسالة</span>
                <button
                  type="button"
                  disabled={updatingConsent}
                  onClick={handleToggleConsent}
                  className="font-bold text-[#7D221A] hover:underline cursor-pointer"
                >
                  إلغاء الموافقة
                </button>
              </div>
              <div className="whitespace-pre-line rosa-leaf-sm border border-[#E2E7DC] bg-[#F8F9F4] p-4 text-sm leading-relaxed text-[#0B3F3A]">
                {message}
              </div>
            </div>

            {!validPhone && (
              <p className="text-xs font-bold text-[#7D221A]">
                رقم الموبايل المسجل غير صالح لإنشاء رابط واتساب مصري.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E2E7DC] pt-4">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-sm border border-[#E2E7DC] bg-white px-4 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
              >
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                <span>{copied ? 'تم النسخ' : 'نسخ الرسالة'}</span>
              </button>

              {validPhone && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleLogClick}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rosa-leaf-btn bg-[#0B3F3A] px-5 text-xs font-bold text-white transition-colors duration-150 hover:bg-[#082F2B]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>فتح واتساب</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
