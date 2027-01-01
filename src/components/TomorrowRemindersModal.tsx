import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import { useI18n } from '../context/I18nContext';
import { useItqan } from '../context/ItqanContext';
import { addDaysYmd } from '../lib/clinical';
import { formatArabicDate, formatEgyptPhoneDisplay } from '../lib/money';
import { todayYmd } from '../lib/seedData';
import { buildWhatsAppMessage, buildWhatsAppUrl, toWaMeDigits } from '../lib/whatsapp';
import type { Appointment, Patient, WhatsAppMessageLog } from '../types/domain';

export function WhatsAppIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2zm0 18.17c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.264 8.264 0 0 1-1.26-4.4c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.42a8.183 8.183 0 0 1 2.41 5.83c.02 4.54-3.68 8.25-8.22 8.25zm4.52-6.17c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07s.88 2.4 1.01 2.57c.12.17 1.74 2.66 4.22 3.73.59.25 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.23-.17-.47-.29z" />
    </svg>
  );
}

/**
 * Returns tomorrow's active booked appointments along with their sent reminder log (if any).
 */
export function getTomorrowReminderStatus(params: {
  appointments: Appointment[];
  messageLogs: WhatsAppMessageLog[];
  branchIds: string[];
}) {
  const tomorrow = addDaysYmd(todayYmd(), 1);
  const allowed = new Set(params.branchIds);

  const tomorrowAppointments = params.appointments
    .filter(
      (a) =>
        allowed.has(a.branchId) &&
        a.date === tomorrow &&
        a.status === 'booked'
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const logByApt = new Map<string, WhatsAppMessageLog>();
  const logByPatientDate = new Map<string, WhatsAppMessageLog>();

  for (const log of params.messageLogs) {
    if (log.messageType !== 'reminder') continue;
    if (log.appointmentId && !logByApt.has(log.appointmentId)) {
      logByApt.set(log.appointmentId, log);
    }
    if (log.targetDate === tomorrow) {
      const k = `${log.branchId}__${log.patientId}`;
      if (!logByPatientDate.has(k)) {
        logByPatientDate.set(k, log);
      }
    }
  }

  const rows = tomorrowAppointments.map((apt) => {
    const sentLog =
      logByApt.get(apt.id) ||
      logByPatientDate.get(`${apt.branchId}__${apt.patientId}`) ||
      null;
    return { appointment: apt, sentLog };
  });

  const sentCount = rows.filter((r) => Boolean(r.sentLog)).length;
  const pendingCount = rows.length - sentCount;

  return { tomorrow, rows, sentCount, pendingCount };
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export function TomorrowRemindersModal({ open, onClose }: Props) {
  const {
    session,
    accessibleBranches,
    activeBranchId,
    appointments,
    patients,
    messageLogs,
    settings,
    setPatientWhatsAppConsent,
    logWhatsAppMessage,
    showToast,
  } = useItqan();
  const { lang } = useI18n();
  const isEn = lang === 'en';
  const isSysAdmin = session?.role === 'system_admin';

  const [scope, setScope] = useState<string>(isSysAdmin ? 'all' : activeBranchId);
  const [consentBusyId, setConsentBusyId] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const scopedBranchIds = useMemo(() => {
    if (scope === 'all') return accessibleBranches.map((b) => b.id);
    return accessibleBranches.some((b) => b.id === scope) ? [scope] : accessibleBranches.map((b) => b.id);
  }, [scope, accessibleBranches]);

  const { tomorrow, rows, sentCount, pendingCount } = useMemo(
    () =>
      getTomorrowReminderStatus({
        appointments,
        messageLogs,
        branchIds: scopedBranchIds,
      }),
    [appointments, messageLogs, scopedBranchIds]
  );

  const patientMap = useMemo(() => {
    const m = new Map<string, Patient>();
    for (const p of patients) m.set(p.id, p);
    return m;
  }, [patients]);

  const branchName = (id: string) =>
    accessibleBranches.find((b) => b.id === id)?.name || id;

  if (!open) return null;

  const clinicName = settings.centerName || 'عيادات روزا';

  const handleGrantConsent = async (patientId: string) => {
    setConsentBusyId(patientId);
    try {
      await setPatientWhatsAppConsent(patientId, true);
    } finally {
      setConsentBusyId(null);
    }
  };

  const handleSendReminder = async (apt: Appointment, patient: Patient) => {
    setSendingId(apt.id);
    try {
      await logWhatsAppMessage({
        patientId: patient.id,
        patientName: patient.fullName,
        branchId: apt.branchId,
        phone: patient.phone,
        messageType: 'reminder',
        appointmentId: apt.id,
        targetDate: tomorrow,
      });
      showToast(
        isEn
          ? `Reminder logged for ${patient.fullName}.`
          : `تم تجهيز وتسجيل تذكير الموعد للمريض ${patient.fullName}.`,
        'success'
      );
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B3F3A]/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tomorrow-reminders-title"
      onClick={onClose}
    >
      <div
        className="rosa-leaf-card max-h-[90vh] w-full max-w-2xl overflow-hidden border border-[#E2E7DC] bg-white flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Banner */}
        <div className="flex items-start justify-between gap-3 bg-[#0B3F3A] px-6 py-4 text-white border-b-4 border-[#B8CD34]">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#B8CD34] text-[#0B3F3A]">
              <WhatsAppIcon className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <h2 id="tomorrow-reminders-title" className="text-base font-bold sm:text-lg">
                {isEn ? "Tomorrow's WhatsApp Reminders" : 'تذكير مواعيد الغد عبر واتساب'}
              </h2>
              <p className="mt-0.5 text-xs text-[#DCE7E3] tabular-nums">
                {isEn
                  ? `Date: ${tomorrow} · Sent ${sentCount} of ${rows.length}`
                  : `تاريخ الغد: ${formatArabicDate(tomorrow)} (${tomorrow}) · تم إرسال ${sentCount} من ${rows.length}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'إغلاق'}
            className="rosa-leaf-sm flex h-11 w-11 shrink-0 items-center justify-center text-white/80 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Sub-toolbar: branch filter + privacy note + pending pill */}
        <div className="space-y-3 border-b border-[#E2E7DC] bg-[#F8F9F4] px-6 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              {pendingCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FBEAD1] px-3 py-1 text-[#7D4B16] tabular-nums">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isEn
                      ? `${pendingCount} reminder(s) still pending`
                      : `متبقي ${pendingCount} تذكير لم يُرسل بعد`}
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5EEBE] px-3 py-1 text-[#0B3F3A]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {rows.length === 0
                      ? isEn
                        ? 'No bookings for tomorrow'
                        : 'لا توجد حجوزات للغد'
                      : isEn
                        ? 'All tomorrow reminders sent'
                        : 'تم إرسال جميع تذكيرات الغد'}
                  </span>
                </span>
              )}
            </div>

            {isSysAdmin && accessibleBranches.length > 1 && (
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                aria-label={isEn ? 'Branch' : 'الفرع'}
                className="rosa-leaf-sm min-h-[44px] border border-[#C3CCC0] bg-white px-3 text-xs font-bold text-[#0B3F3A]"
              >
                <option value="all">{isEn ? 'All Branches' : 'جميع الفروع'}</option>
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-start gap-2 text-[11px] text-[#4E615C]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B3F3A]" aria-hidden="true" />
            <span>
              {isEn
                ? 'Messages are non-medical (clinic, branch, date, and time only) and require patient WhatsApp consent.'
                : 'تُرسل الرسائل بصيغة إدارية فقط دون أي تفاصيل طبية (العيادة والفرع والتاريخ والوقت فقط)، وبموافقة المريض.'}
            </span>
          </div>
        </div>

        {/* Scrollable Patients List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#E2E7DC] px-4 py-2 sm:px-6">
          {rows.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-bold text-[#0B3F3A]">
                {isEn
                  ? 'There are no booked appointments for tomorrow.'
                  : 'لا توجد مواعيد محجوزة ليوم الغد في هذا النطاق.'}
              </p>
              <p className="mt-1 text-xs text-[#6E7E79]">
                {isEn
                  ? 'Booked appointments for tomorrow will appear here automatically.'
                  : 'ستظهر جميع الحجوزات المؤكدة ليوم الغد هنا تلقائياً لإرسال التذكيرات.'}
              </p>
            </div>
          ) : (
            rows.map(({ appointment: apt, sentLog }) => {
              const patient = patientMap.get(apt.patientId);
              const patientName = patient?.fullName || apt.patientName || 'مريض';
              const phone = patient?.phone || '';
              const waDigits = phone ? toWaMeDigits(phone) : '';
              const validPhone = /^201[0125][0-9]{8}$/.test(waDigits);
              const hasConsent = Boolean(patient?.whatsappConsent);

              const message = patient
                ? buildWhatsAppMessage({
                    type: 'reminder',
                    patientName: patient.fullName,
                    gender: patient.gender,
                    clinicName,
                    branchName: branchName(apt.branchId),
                    date: apt.date,
                    time: apt.startTime,
                  })
                : '';
              const waUrl = patient && validPhone ? buildWhatsAppUrl(patient.phone, message) : '';

              return (
                <div
                  key={apt.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rosa-leaf-sm bg-[#ECEFE3] px-2.5 py-0.5 text-xs font-bold text-[#0B3F3A] tabular-nums">
                        {apt.startTime}
                      </span>
                      <span className="text-sm font-bold text-[#0B3F3A]">{patientName}</span>
                      {sentLog && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E5EEBE] px-2.5 py-0.5 text-[11px] font-bold text-[#0B3F3A]">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>{isEn ? 'Sent' : 'تم الإرسال'}</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4E615C] tabular-nums">
                      {phone ? (
                        <span dir="ltr">{formatEgyptPhoneDisplay(phone)}</span>
                      ) : (
                        <span className="text-[#7D221A]">{isEn ? 'No phone' : 'لا يوجد رقم هاتف'}</span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{branchName(apt.branchId)}</span>
                      {patient && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{patient.gender === 'female' ? (isEn ? 'Female' : 'أستاذة') : (isEn ? 'Male' : 'أستاذ')}</span>
                        </>
                      )}
                    </div>
                    {sentLog && (
                      <div className="mt-1 text-[11px] text-[#6E7E79] tabular-nums">
                        {isEn
                          ? `Logged by ${sentLog.sentByName}`
                          : `سُجّل الإرسال بواسطة ${sentLog.sentByName}`}
                      </div>
                    )}
                  </div>

                  {/* Right actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!patient ? (
                      <span className="text-xs font-bold text-[#7D221A]">
                        {isEn ? 'Patient file unavailable' : 'ملف المريض غير متاح'}
                      </span>
                    ) : !hasConsent ? (
                      <button
                        type="button"
                        disabled={consentBusyId === patient.id}
                        onClick={() => void handleGrantConsent(patient.id)}
                        className="rosa-leaf-sm min-h-[44px] border border-[#0B3F3A] bg-white px-3.5 text-xs font-bold text-[#0B3F3A] hover:bg-[#F5F8E2] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                      >
                        {consentBusyId === patient.id
                          ? isEn
                            ? 'Saving...'
                            : 'جاري التسجيل...'
                          : isEn
                            ? 'Record Consent'
                            : 'تسجيل موافقة واتساب'}
                      </button>
                    ) : !validPhone ? (
                      <span className="text-xs font-bold text-[#7D221A]">
                        {isEn ? 'Invalid phone' : 'رقم غير صالح لواتساب'}
                      </span>
                    ) : (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => void handleSendReminder(apt, patient)}
                        className={`rosa-leaf-btn inline-flex min-h-[44px] items-center justify-center gap-2 px-4 text-xs font-bold whitespace-nowrap transition-colors ${
                          sentLog
                            ? 'border border-[#B8CD34] bg-[#F5F8E2] text-[#0B3F3A] hover:bg-[#E5EEBE]'
                            : 'bg-[#0B3F3A] text-white hover:bg-[#082F2B]'
                        }`}
                      >
                        <WhatsAppIcon
                          className={`h-4 w-4 ${sentLog ? 'text-[#0B3F3A]' : 'text-[#B8CD34]'}`}
                        />
                        <span>
                          {sendingId === apt.id
                            ? isEn
                              ? 'Logging...'
                              : 'جاري التسجيل...'
                            : sentLog
                              ? isEn
                                ? 'Resend'
                                : 'إعادة إرسال'
                              : isEn
                                ? 'Send Reminder'
                                : 'إرسال تذكير'}
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[#E2E7DC] bg-[#F8F9F4] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rosa-leaf-sm min-h-[44px] border border-[#C3CCC0] bg-white px-5 text-xs font-bold text-[#0B3F3A] hover:border-[#0B3F3A] cursor-pointer"
          >
            {isEn ? 'Done' : 'إغلاق'}
          </button>
        </div>
      </div>
    </div>
  );
}
