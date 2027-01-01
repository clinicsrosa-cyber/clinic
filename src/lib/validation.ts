import { z } from 'zod';
import { normalizeEgyptPhone } from './money';

const idRegex = /^[a-zA-Z0-9_\-]+$/;

export const branchInputSchema = z.object({
  name: z.string().trim().min(2, 'اسم الفرع يجب أن يكون حرفين على الأقل').max(100),
  code: z.string().trim().min(2, 'كود الفرع مطلوب').max(20),
  city: z.string().trim().min(2, 'المدينة مطلوبة').max(80),
  address: z.string().trim().max(240).optional().default(''),
  phone: z.string().trim().min(8, 'رقم الهاتف غير صحيح').max(20),
  whatsappPhones: z.string().trim().max(240).optional().default(''),
  hours: z.string().trim().max(120).optional().default('10:00 ص – 10:00 م'),
  roomsCount: z.coerce.number().int().min(1, 'عدد الغرف 1 على الأقل').max(200),
  isActive: z.boolean().default(true),
});

export const STAFF_INTERNAL_DOMAIN = 'rosa.invalid';
export const USERNAME_REGEX = /^[a-z0-9_\-]{3,32}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function usernameToInternalEmail(username: string): string {
  return `${normalizeUsername(username)}@${STAFF_INTERNAL_DOMAIN}`;
}

export function isStaffInternalEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  if (!lower.endsWith(`@${STAFF_INTERNAL_DOMAIN}`)) return false;
  const localPart = lower.slice(0, -(`@${STAFF_INTERNAL_DOMAIN}`).length);
  return USERNAME_REGEX.test(localPart);
}

export function resolveLoginIdentifier(raw: string): { email: string; isUsername: boolean; username?: string } {
  const clean = raw.trim().toLowerCase();
  if (clean.includes('@')) {
    return {
      email: clean,
      isUsername: isStaffInternalEmail(clean),
      username: isStaffInternalEmail(clean) ? clean.split('@')[0] : undefined,
    };
  }
  return {
    email: usernameToInternalEmail(clean),
    isUsername: true,
    username: clean,
  };
}

export const createStaffAccountSchema = z.object({
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب (حرفان على الأقل)').max(120),
  username: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .refine(
      (v) => USERNAME_REGEX.test(v),
      'اسم المستخدم يجب أن يكون 3 إلى 32 حرفاً إنجليزياً صغيراً أو أرقاماً أو _ أو - دون مسافات'
    ),
  tempPassword: z
    .string()
    .min(8, 'كلمة السر المؤقتة يجب ألا تقل عن 8 أحرف')
    .max(72, 'كلمة السر المؤقتة طويلة جداً'),
  phone: z.string().trim().max(20).optional().default(''),
  role: z.enum(['system_admin', 'branch_manager', 'reception', 'doctor', 'specialist', 'inventory']),
  branchId: z.string().trim().regex(idRegex, 'معرف الفرع غير صالح').max(128),
  specialty: z.string().trim().max(100).optional().default(''),
  licenseNo: z.string().trim().max(60).optional().default(''),
});

export const changePasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'كلمة السر الجديدة يجب ألا تقل عن 8 أحرف')
      .max(72, 'كلمة السر طويلة جداً'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'كلمتا السر غير متطابقتين',
    path: ['confirmPassword'],
  });

export const staffInputSchema = z.object({
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب').max(120),
  email: z.string().trim().email('البريد الإلكتروني غير صحيح').max(160),
  phone: z.string().trim().max(20).optional().default(''),
  role: z.enum(['system_admin', 'branch_manager', 'reception', 'doctor', 'specialist', 'inventory']),
  branchId: z.string().trim().regex(idRegex, 'معرف الفرع غير صالح').max(128),
  branchIds: z.array(z.string().regex(idRegex)).max(20).optional(),
  specialty: z.string().trim().max(100).optional().default(''),
  licenseNo: z.string().trim().max(60).optional().default(''),
  uid: z
    .string()
    .trim()
    .refine((v) => v === '' || idRegex.test(v), 'معرف Firebase UID غير صالح')
    .max(128)
    .optional()
    .default(''),
  twoFactorEnabled: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const patientInputSchema = z.object({
  branchId: z.string().trim().regex(idRegex, 'الفرع مطلوب').max(128),
  fullName: z.string().trim().min(3, 'الاسم الثلاثي أو الكامل مطلوب').max(120),
  phone: z
    .string()
    .trim()
    .transform((v) => normalizeEgyptPhone(v))
    .refine((v) => /^\+201[0125][0-9]{8}$/.test(v), 'أدخل رقم موبايل مصري صحيح (مثال: 01012345678)'),
  secondaryPhone: z.string().trim().max(20).optional().default(''),
  gender: z.enum(['female', 'male']),
  birthDate: z.string().trim().max(12).optional().default(''),
  city: z.string().trim().max(80).optional().default('القاهرة'),
  source: z.string().trim().max(60).optional().default('زيارة مباشرة'),
  offerId: z.string().trim().max(128).optional().default(''),
  offerName: z.string().trim().max(120).optional().default(''),
  whatsappConsent: z.boolean().optional().default(false),
  whatsappConsentAt: z.string().trim().max(40).optional().default(''),
  emergencyName: z.string().trim().max(120).optional().default(''),
  emergencyPhone: z.string().trim().max(20).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const medicationInputSchema = z.object({
  name: z.string().trim().min(2, 'اسم الدواء مطلوب').max(120),
  dose: z.string().trim().min(1, 'الجرعة مطلوبة').max(60),
  frequency: z.string().trim().min(1, 'التكرار مطلوب').max(80),
  startDate: z.string().trim().max(12).optional().default(''),
  prescribedBy: z.string().trim().max(100).optional().default(''),
  notes: z.string().trim().max(400).optional().default(''),
});

export const contraindicationInputSchema = z.object({
  category: z.enum(['devices', 'injections', 'exercise', 'diet', 'medication']),
  title: z.string().trim().min(2, 'عنوان المانع مطلوب').max(120),
  severity: z.enum(['low', 'medium', 'high']),
  reason: z.string().trim().min(2, 'السبب الطبي مطلوب').max(400),
  affectedServices: z.string().trim().max(200).optional().default(''),
});

export const consentInputSchema = z.object({
  templateKey: z.enum(['privacy', 'slimming', 'physio', 'devices', 'injections']),
  signerName: z.string().trim().min(2, 'اسم الموقّع مطلوب').max(120),
  signerRelation: z.enum(['self', 'guardian', 'spouse']),
  witnessName: z.string().trim().max(120).optional().default(''),
  signatureDataUrl: z
    .string()
    .refine((v) => v.startsWith('data:image/png;base64,') && v.length > 200 && v.length <= 250000, 'يرجى رسم التوقيع داخل الإطار'),
});

export const appointmentInputSchema = z.object({
  branchId: z.string().trim().regex(idRegex).max(128),
  patientId: z.string().trim().regex(idRegex, 'اختر المريض').max(128),
  serviceId: z.string().trim().min(1, 'اختر الخدمة').max(128),
  staffId: z.string().trim().min(1, 'اختر الطبيب أو الأخصائي').max(128),
  roomName: z.string().trim().min(1, 'اختر الغرفة').max(60),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صالح'),
  startTime: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/, 'وقت غير صالح'),
  durationMin: z.coerce.number().int().min(15).max(240),
  pricePiasters: z.coerce.number().int().min(0).max(100000000),
  notes: z.string().trim().max(500).optional().default(''),
});

export const settingsInputSchema = z.object({
  centerName: z.string().trim().min(2, 'اسم المركز مطلوب').max(120),
  taxId: z.string().trim().max(40).optional().default(''),
  licenseNo: z.string().trim().max(60).optional().default(''),
  slotDurationMin: z.coerce.number().int().refine((v) => [15, 30, 45, 60].includes(v), 'المدة يجب أن تكون 15 أو 30 أو 45 أو 60 دقيقة'),
  workDayStart: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/),
  workDayEnd: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/),
  idleTimeoutMin: z.coerce.number().int().min(1).max(120),
  enforce2FAForManagers: z.boolean(),
  enforceBranchIsolation: z.boolean(),
  whatsappSenderName: z.string().trim().max(80).optional().default(''),
});

export const leadInputSchema = z.object({
  branchId: z.string().trim().regex(idRegex, 'الفرع مطلوب').max(128),
  fullName: z.string().trim().min(2, 'الاسم مطلوب').max(120),
  phone: z
    .string()
    .trim()
    .transform((v) => normalizeEgyptPhone(v))
    .refine((v) => /^\+201[0125][0-9]{8}$/.test(v), 'أدخل رقم موبايل مصري صحيح (مثال: 01012345678)'),
  gender: z.enum(['female', 'male']),
  source: z.string().trim().min(1).max(60).default('فيسبوك'),
  interestedService: z.string().trim().max(120).optional().default(''),
  status: z.enum(['new', 'contacted', 'interested', 'booked', 'converted', 'lost']).default('new'),
  followUpDate: z.string().trim().max(12).optional().default(''),
  notes: z.string().trim().max(600).optional().default(''),
});

export const waitlistInputSchema = z.object({
  branchId: z.string().trim().regex(idRegex, 'الفرع مطلوب').max(128),
  patientId: z.string().trim().regex(idRegex, 'اختر المريض').max(128),
  serviceId: z.string().trim().min(1, 'اختر الخدمة').max(128),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صالح'),
  preferredTimeWindow: z.string().trim().max(40).optional().default('أي وقت متاح'),
  preferredStaffId: z.string().trim().max(128).optional().default(''),
  priority: z.enum(['normal', 'high']).default('normal'),
  notes: z.string().trim().max(400).optional().default(''),
});

export const cardTokenSchema = z
  .string()
  .trim()
  .regex(/^itq_card_[a-f0-9]{24}$/, 'صيغة رمز QR غير صالحة');

// ---------- Phase 2B Schemas ----------

const ymdSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صالح (YYYY-MM-DD)');

export const serviceItemSchema = z.object({
  name: z.string().trim().min(2, 'اسم الخدمة مطلوب').max(120),
  category: z.enum(['nutrition', 'physio', 'devices']),
  durationMin: z.coerce.number().int().min(10, 'المدة 10 دقائق على الأقل').max(240),
  pricePiasters: z.coerce.number().int().min(0, 'السعر غير صالح').max(500000000),
  description: z.string().trim().max(300).optional().default(''),
  isActive: z.boolean().default(true),
});

export const packageTemplateSchema = z
  .object({
    branchId: z.string().trim().min(1).max(128).default('all'),
    name: z.string().trim().min(2, 'اسم الباقة أو العرض مطلوب').max(120),
    category: z.enum(['nutrition', 'physio', 'devices', 'mixed']),
    totalSessions: z.coerce.number().int().min(1, 'عدد الجلسات 1 على الأقل').max(200),
    validityDays: z.coerce.number().int().min(7, 'الصلاحية 7 أيام على الأقل').max(730),
    pricePiasters: z.coerce.number().int().min(0, 'السعر غير صالح').max(500000000),
    originalPricePiasters: z.coerce.number().int().min(0).max(500000000).optional().default(0),
    allowFreeze: z.boolean().default(true),
    maxFreezeDays: z.coerce.number().int().min(0).max(180).default(30),
    description: z.string().trim().max(400).optional().default(''),
    isOffer: z.boolean().default(false),
    startDate: z
      .string()
      .trim()
      .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'تاريخ البداية غير صالح')
      .optional()
      .default(''),
    endDate: z
      .string()
      .trim()
      .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'تاريخ النهاية غير صالح')
      .optional()
      .default(''),
    isActive: z.boolean().default(true),
  })
  .refine(
    (data) => !data.startDate || !data.endDate || data.endDate >= data.startDate,
    { message: 'تاريخ النهاية يجب أن يكون بعد أو مساوياً لتاريخ البداية.', path: ['endDate'] }
  );

export const visitSchema = z.object({
  visitType: z.enum(['initial', 'followup']),
  visitDate: ymdSchema,
  chiefComplaint: z.string().trim().min(2, 'الشكوى الرئيسية مطلوبة').max(500),
  examNotes: z.string().trim().max(1500).optional().default(''),
  diagnosis: z.string().trim().max(600).optional().default(''),
  plan: z.string().trim().max(1500).optional().default(''),
  nextFollowUpDate: z.string().trim().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'تاريخ المتابعة غير صالح').optional().default(''),
});

export const labResultSchema = z.object({
  testName: z.string().trim().min(2, 'اسم التحليل مطلوب').max(120),
  value: z.string().trim().min(1, 'نتيجة التحليل مطلوبة').max(60),
  unit: z.string().trim().max(40).optional().default(''),
  referenceRange: z.string().trim().max(80).optional().default(''),
  status: z.enum(['normal', 'low', 'high']),
  testDate: ymdSchema,
  labName: z.string().trim().max(120).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

export const measurementSchema = z.object({
  date: ymdSchema,
  weightKg: z.coerce.number().min(20, 'الوزن غير صالح').max(400),
  heightCm: z.union([z.literal(''), z.coerce.number().min(50).max(250)]).optional(),
  bodyFatPct: z.union([z.literal(''), z.coerce.number().min(1).max(80)]).optional(),
  muscleMassKg: z.union([z.literal(''), z.coerce.number().min(5).max(200)]).optional(),
  bodyWaterPct: z.union([z.literal(''), z.coerce.number().min(10).max(90)]).optional(),
  visceralFatLevel: z.union([z.literal(''), z.coerce.number().min(1).max(60)]).optional(),
  bmrKcal: z.union([z.literal(''), z.coerce.number().min(500).max(6000)]).optional(),
  waistCm: z.union([z.literal(''), z.coerce.number().min(30).max(250)]).optional(),
  hipCm: z.union([z.literal(''), z.coerce.number().min(30).max(250)]).optional(),
  chestCm: z.union([z.literal(''), z.coerce.number().min(30).max(250)]).optional(),
  armCm: z.union([z.literal(''), z.coerce.number().min(10).max(120)]).optional(),
  thighCm: z.union([z.literal(''), z.coerce.number().min(20).max(150)]).optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const dietPlanSchema = z.object({
  title: z.string().trim().min(2, 'عنوان النظام مطلوب').max(120),
  startDate: ymdSchema,
  endDate: z.string().trim().refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'تاريخ الانتهاء غير صالح').optional().default(''),
  dailyCalories: z.union([z.literal(''), z.coerce.number().int().min(500).max(8000)]).optional(),
  proteinG: z.union([z.literal(''), z.coerce.number().int().min(0).max(600)]).optional(),
  carbsG: z.union([z.literal(''), z.coerce.number().int().min(0).max(1000)]).optional(),
  fatsG: z.union([z.literal(''), z.coerce.number().int().min(0).max(400)]).optional(),
  waterLiters: z.union([z.literal(''), z.coerce.number().min(0.5).max(10)]).optional(),
  breakfast: z.string().trim().max(500).optional().default(''),
  snack1: z.string().trim().max(300).optional().default(''),
  lunch: z.string().trim().max(500).optional().default(''),
  snack2: z.string().trim().max(300).optional().default(''),
  dinner: z.string().trim().max(500).optional().default(''),
  notes: z.string().trim().max(600).optional().default(''),
});

export const physioAssessmentSchema = z.object({
  date: ymdSchema,
  chiefArea: z.string().trim().min(2, 'منطقة الشكوى مطلوبة').max(120),
  painScore: z.coerce.number().int().min(0).max(10),
  rangeOfMotion: z.string().trim().max(400).optional().default(''),
  postureNotes: z.string().trim().max(400).optional().default(''),
  functionalTests: z.string().trim().max(500).optional().default(''),
  treatmentGoals: z.string().trim().max(500).optional().default(''),
  planNotes: z.string().trim().max(600).optional().default(''),
});

export const exercisePlanSchema = z.object({
  title: z.string().trim().min(2, 'عنوان البرنامج مطلوب').max(120),
  startDate: ymdSchema,
  targetArea: z.string().trim().min(2, 'المنطقة المستهدفة مطلوبة').max(120),
  frequencyPerWeek: z.coerce.number().int().min(1).max(7),
  precautions: z.string().trim().max(400).optional().default(''),
});

export const prescriptionSchema = z.object({
  medicationName: z.string().trim().min(2, 'اسم الدواء مطلوب').max(120),
  doseText: z.string().trim().min(1, 'يجب أن يكتب الطبيب الجرعة يدوياً').max(80),
  frequency: z.string().trim().min(2, 'التكرار مطلوب').max(80),
  startDate: ymdSchema,
  durationWeeks: z.union([z.literal(''), z.coerce.number().int().min(1).max(104)]).optional(),
  clinicalIndication: z.string().trim().min(2, 'المسوغ الطبي مطلوب').max(400),
  contraindicationConfirmed: z
    .boolean()
    .refine((v) => v === true, 'يجب تأكيد مراجعة الموانع الطبية قبل إصدار الوصفة.'),
  notes: z.string().trim().max(600).optional().default(''),
});

export const injectionSchema = z.object({
  prescriptionId: z.string().trim().min(1, 'اختر وصفة نشطة').max(128),
  stockBatchId: z.string().trim().min(1, 'اختر تشغيلة مسجلة غير منتهية وغير محجورة').max(128),
  batchNumber: z.string().trim().min(2, 'رقم التشغيلة مطلوب').max(80),
  expiryDate: ymdSchema,
  injectionDate: ymdSchema,
  injectionSite: z.string().trim().min(2, 'موضع الحقن مطلوب').max(100),
  weightKg: z.union([z.literal(''), z.coerce.number().min(20).max(400)]).optional(),
  sideEffects: z.array(z.string().max(80)).max(20).default([]),
  sideEffectSeverity: z.enum(['none', 'mild', 'moderate', 'severe']).default('none'),
  sideEffectNotes: z.string().trim().max(600).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

// ---------- Phase 2C Schemas ----------

export const couponSchema = z.object({
  branchId: z.string().trim().min(1).max(128).default('all'),
  code: z
    .string()
    .trim()
    .min(3, 'كود الكوبون 3 أحرف على الأقل')
    .max(30)
    .transform((v) => v.toUpperCase()),
  title: z.string().trim().min(2, 'اسم الكوبون مطلوب').max(120),
  type: z.enum(['percent', 'fixed']),
  value: z.coerce.number().positive('القيمة يجب أن تكون أكبر من صفر'),
  minInvoicePiasters: z.coerce.number().int().min(0).default(0),
  maxUses: z.coerce.number().int().min(0).max(100000).default(100),
  expiryDate: ymdSchema,
  isActive: z.boolean().default(true),
});

export const expenseSchema = z.object({
  category: z.enum(['rent', 'utilities', 'supplies', 'maintenance', 'payroll', 'marketing', 'other']),
  title: z.string().trim().min(2, 'بيان المصروف مطلوب').max(160),
  amountPiasters: z.coerce.number().int().positive('مبلغ المصروف يجب أن يكون أكبر من صفر').max(500000000),
  paymentSource: z.enum(['cash_drawer', 'bank', 'other']),
  cashDrawerId: z.string().trim().max(128).optional().default(''),
  expenseDate: ymdSchema,
  notes: z.string().trim().max(500).optional().default(''),
});

export const paymentSchema = z.object({
  invoiceId: z.string().trim().min(1, 'اختر الفاتورة').max(128),
  method: z.enum(['cash', 'visa', 'wallet']),
  cardRef: z.string().trim().max(60).optional().default(''),
  amountPiasters: z.coerce.number().int().positive('مبلغ التحصيل يجب أن يكون أكبر من صفر').max(500000000),
  paidDate: ymdSchema,
  cashDrawerId: z.string().trim().max(128).optional().default(''),
  installmentId: z.string().trim().max(128).optional().default(''),
  notes: z.string().trim().max(400).optional().default(''),
});

export const walletDepositSchema = z.object({
  method: z.enum(['cash', 'visa']),
  cardRef: z.string().trim().max(60).optional().default(''),
  amountPiasters: z.coerce.number().int().positive('مبلغ الإيداع يجب أن يكون أكبر من صفر').max(500000000),
  entryDate: ymdSchema,
  cashDrawerId: z.string().trim().max(128).optional().default(''),
  notes: z.string().trim().max(400).optional().default(''),
});

export const walletRefundSchema = z.object({
  method: z.enum(['cash', 'visa']),
  cardRef: z.string().trim().max(60).optional().default(''),
  amountPiasters: z.coerce.number().int().positive('مبلغ الاسترداد يجب أن يكون أكبر من صفر').max(500000000),
  entryDate: ymdSchema,
  cashDrawerId: z.string().trim().max(128).optional().default(''),
  notes: z.string().trim().min(3, 'سبب الاسترداد مطلوب').max(400),
});

export const cardBatchIssueSchema = z.object({
  branchId: z.string().trim().regex(idRegex, 'الفرع مطلوب').max(128),
  count: z.coerce.number().int().min(1, 'العدد لا يقل عن 1').max(200, 'الحد الأقصى للدفعة الواحدة 200 كارت'),
  notes: z.string().trim().max(300).optional().default(''),
});

export const refundSchema = z.object({
  invoiceId: z.string().trim().min(1).max(128),
  method: z.enum(['cash', 'visa']),
  amountPiasters: z.coerce.number().int().positive('مبلغ الاسترداد يجب أن يكون أكبر من صفر'),
  reason: z.string().trim().min(3, 'سبب الاسترداد مطلوب').max(400),
  cashDrawerId: z.string().trim().max(128).optional().default(''),
  refundDate: ymdSchema,
});

export const cashDrawerOpenSchema = z.object({
  shiftLabel: z.string().trim().min(2, 'اسم الوردية مطلوب').max(80),
  date: ymdSchema,
  openingCashPiasters: z.coerce.number().int().min(0).max(500000000),
  notes: z.string().trim().max(400).optional().default(''),
});

export const shiftSchema = z.object({
  staffId: z.string().trim().min(1, 'اختر الموظف').max(128),
  date: ymdSchema,
  shiftType: z.enum(['morning', 'evening', 'full']),
  startTime: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/, 'وقت غير صالح'),
  endTime: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/, 'وقت غير صالح'),
  notes: z.string().trim().max(300).optional().default(''),
});

export const leaveRequestSchema = z.object({
  staffId: z.string().trim().min(1, 'اختر الموظف').max(128),
  leaveType: z.enum(['annual', 'sick', 'unpaid', 'emergency']),
  startDate: ymdSchema,
  endDate: ymdSchema,
  reason: z.string().trim().min(2, 'سبب الإجازة مطلوب').max(400),
});

export const commissionSchema = z.object({
  staffId: z.string().trim().min(1, 'اختر الموظف').max(128),
  month: z.string().regex(/^\d{4}-\d{2}$/, 'الشهر بصيغة YYYY-MM'),
  baseRevenuePiasters: z.coerce.number().int().min(0).max(1000000000),
  ratePct: z.coerce.number().min(0).max(100),
  bonusPiasters: z.coerce.number().int().min(0).max(500000000).default(0),
  deductionPiasters: z.coerce.number().int().min(0).max(500000000).default(0),
  notes: z.string().trim().max(400).optional().default(''),
});

// ---------- Phase 2D Schemas ----------

export const stockItemSchema = z.object({
  branchId: z.string().trim().min(1).max(128).default('all'),
  sku: z.string().trim().min(2, 'كود الصنف مطلوب').max(40),
  name: z.string().trim().min(2, 'اسم الصنف مطلوب').max(120),
  category: z.enum(['injectable', 'consumable', 'topical', 'supplement', 'spare_part', 'other']),
  unit: z.string().trim().min(1, 'الوحدة مطلوبة').max(30),
  minStockLevel: z.coerce.number().int().min(0).max(100000),
  unitCostPiasters: z.coerce.number().int().min(0).max(500000000),
  requiresColdChain: z.boolean().default(false),
  linkedServiceCategory: z.enum(['', 'nutrition', 'physio', 'devices']).default(''),
  autoDeductPerSession: z.coerce.number().int().min(0).max(100).default(0),
  isActive: z.boolean().default(true),
  notes: z.string().trim().max(400).optional().default(''),
});

export const stockBatchSchema = z.object({
  itemId: z.string().trim().min(1, 'اختر الصنف').max(128),
  batchNumber: z.string().trim().min(2, 'رقم التشغيلة مطلوب').max(80),
  expiryDate: ymdSchema,
  quantity: z.coerce.number().int().positive('الكمية يجب أن تكون أكبر من صفر').max(100000),
  unitCostPiasters: z.coerce.number().int().min(0).max(500000000),
  supplierName: z.string().trim().max(120).optional().default(''),
  storageLocation: z.string().trim().min(2, 'موقع التخزين مطلوب').max(100),
  receivedDate: ymdSchema,
});

export const fridgeLogSchema = z.object({
  fridgeName: z.string().trim().min(2, 'اسم الثلاجة مطلوب').max(80),
  tempC: z.coerce.number().min(-40).max(60),
  minTempC: z.coerce.number().min(-40).max(40).default(2),
  maxTempC: z.coerce.number().min(-40).max(60).default(8),
  logDate: ymdSchema,
  logTime: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/, 'الوقت بصيغة HH:MM'),
  actionTaken: z.string().trim().max(300).optional().default(''),
});

export const supplierSchema = z.object({
  branchId: z.string().trim().min(1).max(128).default('all'),
  name: z.string().trim().min(2, 'اسم المورد مطلوب').max(120),
  contactName: z.string().trim().max(100).optional().default(''),
  phone: z.string().trim().min(8, 'رقم هاتف صحيح').max(20),
  email: z.string().trim().max(120).optional().default(''),
  taxId: z.string().trim().max(40).optional().default(''),
  paymentTerms: z.string().trim().max(100).optional().default(''),
  suppliedCategories: z.string().trim().max(160).optional().default(''),
  isActive: z.boolean().default(true),
  notes: z.string().trim().max(400).optional().default(''),
});

export const stockTransferSchema = z.object({
  toBranchId: z.string().trim().min(1, 'اختر الفرع المستلم').max(128),
  batchId: z.string().trim().min(1, 'اختر التشغيلة').max(128),
  quantity: z.coerce.number().int().positive('الكمية يجب أن تكون أكبر من صفر').max(100000),
  notes: z.string().trim().max(300).optional().default(''),
});

export const stockCountSchema = z.object({
  batchId: z.string().trim().min(1, 'اختر التشغيلة').max(128),
  countDate: ymdSchema,
  countedQty: z.coerce.number().int().min(0).max(100000),
  reason: z.string().trim().min(2, 'سبب التسوية أو ملاحظة الجرد مطلوبة').max(300),
});

export const clinicDeviceSchema = z.object({
  name: z.string().trim().min(2, 'اسم الجهاز مطلوب').max(120),
  model: z.string().trim().max(80).optional().default(''),
  serialNo: z.string().trim().min(2, 'الرقم التسلسلي مطلوب').max(80),
  roomName: z.string().trim().max(60).optional().default(''),
  category: z.enum(['slimming', 'physio', 'diagnostic', 'cold_storage']),
  status: z.enum(['active', 'maintenance', 'out_of_service']).default('active'),
  purchaseDate: ymdSchema.optional().or(z.literal('')),
  warrantyUntil: ymdSchema.optional().or(z.literal('')),
  nextMaintenanceDate: ymdSchema.optional().or(z.literal('')),
  notes: z.string().trim().max(400).optional().default(''),
});

export const deviceMaintenanceSchema = z.object({
  deviceId: z.string().trim().min(1, 'اختر الجهاز').max(128),
  maintenanceType: z.enum(['preventive', 'repair', 'calibration']),
  scheduledDate: ymdSchema,
  vendorName: z.string().trim().min(2, 'جهة الصيانة مطلوبة').max(120),
  costPiasters: z.coerce.number().int().min(0).max(500000000),
  issueDescription: z.string().trim().min(2, 'وصف العطل أو الفحص مطلوب').max(400),
  resolutionNotes: z.string().trim().max(400).optional().default(''),
});

