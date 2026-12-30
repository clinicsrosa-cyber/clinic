import { formatArabicDate, formatEgp, normalizeEgyptPhone } from './money';

export type WhatsAppMessageType = 'confirmation' | 'reminder' | 'balance';

export interface WhatsAppTemplateInput {
  type: WhatsAppMessageType;
  patientName: string;
  gender: 'female' | 'male';
  clinicName?: string;
  branchName?: string;
  date?: string; // YYYY-MM-DD
  time?: string; // HH:MM
  remainingPiasters?: number;
  invoiceNo?: string;
}

export const WHATSAPP_TYPE_LABEL: Record<WhatsAppMessageType, string> = {
  confirmation: 'تأكيد موعد',
  reminder: 'تذكير بالموعد',
  balance: 'تذكير بالرصيد',
};

/**
 * Returns Egyptian phone digits in international format without leading "+"
 * for wa.me links (e.g. "201012345678").
 */
export function toWaMeDigits(phone: string): string {
  const normalized = normalizeEgyptPhone(phone);
  if (/^\+201[0125][0-9]{8}$/.test(normalized)) {
    return normalized.slice(1);
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('01') && digits.length === 11) {
    return `20${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Builds gender-appropriate, strictly NON-MEDICAL Arabic WhatsApp copy.
 * Never include diagnoses, treatments, medications, weights, lab results, or medical notes.
 */
export function buildWhatsAppMessage(input: WhatsAppTemplateInput): string {
  const isFemale = input.gender === 'female';
  const greeting = isFemale
    ? `أهلاً بحضرتك أستاذة ${input.patientName}،`
    : `أهلاً بحضرتك أستاذ ${input.patientName}،`;
  const clinic = (input.clinicName || 'عيادات روزا').trim();
  const branchText = input.branchName ? ` — ${input.branchName}` : '';
  const dateText = input.date ? formatArabicDate(input.date) : '';
  const timeText = input.time ? `الساعة ${input.time}` : '';
  const whenParts = [dateText && `يوم ${dateText}`, timeText].filter(Boolean).join('، ');

  if (input.type === 'confirmation') {
    const confirmLine = whenParts
      ? `تم تأكيد موعد حضرتك في ${clinic}${branchText} ${whenParts}.`
      : `تم تأكيد موعد حضرتك في ${clinic}${branchText}.`;
    const askLine = isFemale
      ? 'في حال رغبتك في تعديل الموعد، يرجى إبلاغنا مسبقاً. يسعدنا دائماً استقبالك.'
      : 'في حال رغبتك في تعديل الموعد، يرجى إبلاغنا مسبقاً. يسعدنا دائماً استقبالك.';
    return `${greeting}\n${confirmLine}\n${askLine}`;
  }

  if (input.type === 'reminder') {
    const remindLine = whenParts
      ? `نود تذكير حضرتك بموعدك القادم في ${clinic}${branchText} ${whenParts}.`
      : `نود تذكير حضرتك بموعدك القادم في ${clinic}${branchText}.`;
    const arriveLine = isFemale
      ? 'يرجى الحضور قبل الموعد بـ 10 دقائق. نتمنى لكِ يوماً سعيداً.'
      : 'يرجى الحضور قبل الموعد بـ 10 دقائق. نتمنى لكَ يوماً سعيداً.';
    return `${greeting}\n${remindLine}\n${arriveLine}`;
  }

  const amountText =
    typeof input.remainingPiasters === 'number' && input.remainingPiasters > 0
      ? formatEgp(input.remainingPiasters)
      : '';
  const refText = input.invoiceNo ? ` (فاتورة رقم ${input.invoiceNo})` : '';
  const balanceLine = amountText
    ? `نود تذكير حضرتك بوجود رصيد متبقٍ قدره ${amountText}${refText} لدى ${clinic}${branchText}.`
    : `نود تذكير حضرتك بمراجعة الرصيد المتبقي${refText} لدى ${clinic}${branchText}.`;
  const closingLine = isFemale
    ? 'يمكنكِ السداد خلال زيارتكِ القادمة أو التواصل معنا لأي استفسار. شاكرين تعاونكِ.'
    : 'يمكنكَ السداد خلال زيارتكَ القادمة أو التواصل معنا لأي استفسار. شاكرين تعاونكَ.';
  return `${greeting}\n${balanceLine}\n${closingLine}`;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = toWaMeDigits(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
