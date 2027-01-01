export type EnvironmentMode = 'sandbox' | 'production';

export type Role =
  | 'system_admin'
  | 'branch_manager'
  | 'reception'
  | 'doctor'
  | 'specialist'
  | 'inventory';

export type ServiceCategory = 'nutrition' | 'physio' | 'devices';

export type AppointmentStatus =
  | 'booked'
  | 'arrived'
  | 'in_session'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type PatientStatus = 'active' | 'merged' | 'archived';

export type ConsentTemplateKey =
  | 'privacy'
  | 'slimming'
  | 'physio'
  | 'devices'
  | 'injections';

export type Severity = 'low' | 'medium' | 'high';

export interface Branch {
  id: string;
  centerId: string;
  name: string;
  code: string;
  city: string;
  address: string;
  phone: string;
  /** Additional booking & WhatsApp numbers (newline or comma separated) shown one per line on membership cards. */
  whatsappPhones?: string;
  hours: string;
  roomsCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface StaffUser {
  id: string;
  centerId: string;
  branchId: string;
  branchIds: string[];
  uid?: string;
  username?: string;
  fullName: string;
  email: string;
  phone: string;
  role: Role;
  specialty: string;
  licenseNo: string;
  twoFactorEnabled: boolean;
  mustChangePassword?: boolean;
  passwordChangedAt?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Medication {
  id: string;
  name: string;
  dose: string;
  frequency: string;
  startDate: string;
  prescribedBy: string;
  notes: string;
  isActive: boolean;
  stoppedReason?: string;
  createdAt: string;
}

export interface Contraindication {
  id: string;
  category: 'devices' | 'injections' | 'exercise' | 'diet' | 'medication';
  title: string;
  severity: Severity;
  reason: string;
  affectedServices: string;
  isActive: boolean;
  createdAt: string;
  recordedBy: string;
}

export interface MedicalProfile {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  bloodType: string;
  chronicConditions: string[];
  surgeries: string[];
  allergies: string[];
  familyHistory: string;
  lifestyleNotes: string;
  chiefComplaint: string;
  heightCm?: number;
  currentWeightKg?: number;
  targetWeightKg?: number;
  medications: Medication[];
  contraindications: Contraindication[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Patient {
  id: string;
  centerId: string;
  branchId: string;
  fileNo: string;
  fullName: string;
  phone: string; // Normalized +201...
  secondaryPhone: string;
  gender: 'female' | 'male';
  birthDate: string;
  city: string;
  source: string;
  offerId?: string;
  offerName?: string;
  whatsappConsent?: boolean;
  whatsappConsentAt?: string;
  emergencyName: string;
  emergencyPhone: string;
  notes: string;
  status: PatientStatus;
  mergedIntoId?: string;
  hasActiveContraindication: boolean;
  hasSignedPrivacyConsent: boolean;
  /** Wallet balance in integer piasters. NEVER negative; mutated ONLY atomically with a patientLedger doc. */
  walletBalancePiasters?: number;
  lastLedgerEntryId?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Consent {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  templateKey: ConsentTemplateKey;
  title: string;
  bodyText: string;
  signerName: string;
  signerRelation: 'self' | 'guardian' | 'spouse';
  signatureDataUrl: string;
  signatureHash: string;
  signedAt: string;
  witnessName: string;
  status: 'signed' | 'revoked';
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ConsentTemplate {
  key: ConsentTemplateKey;
  title: string;
  category: string;
  bodyText: string;
}

export interface ServiceItem {
  id: string;
  centerId?: string;
  branchId?: string;
  name: string;
  category: ServiceCategory;
  durationMin: number;
  pricePiasters: number;
  description?: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

export interface Appointment {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  patientName: string;
  serviceId: string;
  serviceName: string;
  serviceCategory: ServiceCategory;
  staffId: string;
  staffName: string;
  roomName: string;
  deviceName?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  durationMin: number;
  pricePiasters: number;
  status: AppointmentStatus;
  checkedInAt?: string;
  checkedInMethod?: 'manual' | 'qr';
  lockIds?: string[];
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface BookingLock {
  id: string;
  centerId: string;
  branchId: string;
  appointmentId: string;
  resourceType: 'staff' | 'room' | 'device' | 'patient';
  resourceKey: string;
  date: string;
  slot: string;
  status: 'locked' | 'released';
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'interested'
  | 'booked'
  | 'converted'
  | 'lost';

export interface Lead {
  id: string;
  centerId: string;
  branchId: string;
  fullName: string;
  phone: string;
  gender: 'female' | 'male';
  source: string;
  interestedService: string;
  status: LeadStatus;
  followUpDate: string; // YYYY-MM-DD or ''
  notes: string;
  convertedPatientId?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type WaitlistStatus = 'waiting' | 'notified' | 'booked' | 'cancelled';
export type WaitlistPriority = 'normal' | 'high';

export interface WaitlistEntry {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  patientName: string;
  phone: string;
  serviceId: string;
  serviceName: string;
  preferredDate: string; // YYYY-MM-DD
  preferredTimeWindow: string;
  preferredStaffId: string;
  priority: WaitlistPriority;
  status: WaitlistStatus;
  notes: string;
  bookedAppointmentId?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type MembershipCardStatus = 'available' | 'linked' | 'cancelled' | 'active' | 'revoked';

export interface PatientCard {
  id: string;
  centerId: string;
  branchId: string;
  /** Sequential printed card number, e.g. ROSA-0001 */
  cardNumber?: string;
  batchId?: string;
  patientId: string; // '' when status === 'available'
  patientName: string;
  fileNo: string;
  token: string;
  tokenHash: string;
  status: MembershipCardStatus;
  issuedAt: string;
  linkedAt?: string;
  linkedBy?: string;
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface CardBatch {
  id: string;
  centerId: string;
  branchId: string;
  batchCode?: string;
  count: number;
  startSeq: number;
  endSeq: number;
  startCardNumber: string;
  endCardNumber: string;
  createdByName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type PatientLedgerType = 'deposit' | 'invoice_deduction' | 'refund';

export interface PatientLedgerEntry {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  patientName: string;
  patientFileNo: string;
  type: PatientLedgerType;
  amountPiasters: number;
  signedDeltaPiasters: number;
  balanceBeforePiasters: number;
  balanceAfterPiasters: number;
  method: PaymentMethod;
  cardRef?: string;
  receiptNo: string;
  invoiceId?: string;
  invoiceNo?: string;
  cashDrawerId?: string;
  notes: string;
  recordedByName: string;
  entryDate: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface AuditLogEntry {
  id: string;
  centerId: string;
  branchId: string;
  actorUid: string;
  actorName: string;
  actorRole: Role;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface CenterSettings {
  centerId: string;
  centerName: string;
  taxId: string;
  licenseNo: string;
  currency: 'EGP';
  slotDurationMin: number;
  workDayStart: string;
  workDayEnd: string;
  idleTimeoutMin: number;
  enforce2FAForManagers: boolean;
  enforceBranchIsolation: boolean;
  whatsappSenderName: string;
  updatedAt: string;
  createdBy: string;
}

export interface AuthSession {
  uid: string;
  fullName: string;
  email: string;
  username?: string;
  role: Role;
  branchId: string;
  branchIds: string[];
  centerId: string;
  environment: EnvironmentMode;
  mustChangePassword?: boolean;
  twoFactorVerified: boolean;
  twoFactorRequired: boolean;
  twoFactorToken?: string;
  idToken?: string;
}

export type AppView =
  | 'dashboard'
  | 'calendar'
  | 'checkin'
  | 'cards'
  | 'services'
  | 'packages'
  | 'finance'
  | 'cash'
  | 'hr'
  | 'inventory'
  | 'devices'
  | 'leads'
  | 'waitlist'
  | 'patients'
  | 'patient_detail'
  | 'reports'
  | 'branches'
  | 'staff'
  | 'audit'
  | 'settings'
  | 'guide';

// ---------- Phase 2B: Packages, Sessions, Clinical & Mounjaro ----------

export type PackageCategory = 'nutrition' | 'physio' | 'devices' | 'mixed';

export interface PackageTemplate {
  id: string;
  centerId: string;
  branchId: string; // 'all' or specific branchId
  name: string;
  category: PackageCategory;
  totalSessions: number;
  validityDays: number;
  pricePiasters: number;
  allowFreeze: boolean;
  maxFreezeDays: number;
  description: string;
  isOffer?: boolean;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  originalPricePiasters?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface WhatsAppMessageLog {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  patientName: string;
  phone: string;
  messageType: 'confirmation' | 'reminder' | 'balance';
  channel: 'wa_me_manual';
  appointmentId?: string;
  targetDate?: string; // YYYY-MM-DD
  sentByName: string;
  sentAt: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type PatientPackageStatus = 'active' | 'frozen' | 'expired' | 'completed' | 'cancelled';

export interface PackageFreezeRecord {
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  daysAdded?: number;
  reason: string;
  byName: string;
}

export interface PackageTransferRecord {
  fromBranchId: string;
  toBranchId: string;
  transferredAt: string;
  reason: string;
  byName: string;
}

export interface PatientPackage {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  patientName: string;
  templateId: string;
  packageName: string;
  category: PackageCategory;
  totalSessions: number;
  usedSessions: number;
  remainingSessions: number;
  lastSessionId?: string;
  pricePiasters: number;
  startDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  allowFreeze: boolean;
  maxFreezeDays: number;
  usedFreezeDays: number;
  status: PatientPackageStatus;
  activeFreezeStart?: string;
  freezeHistory: PackageFreezeRecord[];
  transferHistory: PackageTransferRecord[];
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ServiceRating {
  id: string;
  centerId: string;
  branchId: string;
  appointmentId: string;
  patientId: string;
  patientName: string;
  serviceName: string;
  score: 1 | 2 | 3 | 4 | 5;
  notes: string;
  ratingDate: string; // YYYY-MM-DD
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface SessionRecord {
  id: string; // deterministic ses_<hash> for idempotent deduction
  centerId: string;
  branchId: string;
  patientId: string;
  patientName: string;
  patientPackageId: string;
  packageName: string;
  idempotencyKey: string;
  appointmentId?: string;
  serviceName: string;
  performedByName: string;
  sessionDate: string; // YYYY-MM-DD
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ClinicalVisit {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  visitType: 'initial' | 'followup';
  visitDate: string; // YYYY-MM-DD
  chiefComplaint: string;
  examNotes: string;
  diagnosis: string;
  plan: string;
  nextFollowUpDate: string;
  clinicianName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface LabResult {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: 'normal' | 'low' | 'high';
  testDate: string; // YYYY-MM-DD
  labName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface MeasurementRecord {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  heightCm?: number;
  bmi?: number;
  bodyFatPct?: number;
  muscleMassKg?: number;
  bodyWaterPct?: number;
  visceralFatLevel?: number;
  bmrKcal?: number;
  waistCm?: number;
  hipCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;
  notes: string;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface DietPlan {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  title: string;
  startDate: string;
  endDate: string;
  dailyCalories?: number;
  proteinG?: number;
  carbsG?: number;
  fatsG?: number;
  waterLiters?: number;
  breakfast: string;
  snack1: string;
  lunch: string;
  snack2: string;
  dinner: string;
  notes: string;
  status: 'active' | 'archived';
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface PhysioAssessment {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  date: string;
  chiefArea: string;
  painScore: number; // 0..10
  rangeOfMotion: string;
  postureNotes: string;
  functionalTests: string;
  treatmentGoals: string;
  planNotes: string;
  clinicianName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ExerciseItem {
  name: string;
  sets: string;
  reps: string;
  notes: string;
}

export interface ExercisePlan {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  title: string;
  startDate: string;
  targetArea: string;
  frequencyPerWeek: number;
  exercises: ExerciseItem[];
  precautions: string;
  status: 'active' | 'archived';
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Prescription {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  medicationName: string;
  /** Manually prescribed by doctor ONLY — never suggested or calculated by the system. */
  doseText: string;
  frequency: string;
  startDate: string;
  durationWeeks?: number;
  clinicalIndication: string;
  contraindicationConfirmed: boolean;
  notes: string;
  status: 'active' | 'paused' | 'completed' | 'stopped';
  stopReason?: string;
  doctorName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type SideEffectSeverity = 'none' | 'mild' | 'moderate' | 'severe';

export interface InjectionRecord {
  id: string;
  centerId: string;
  branchId: string;
  patientId: string;
  prescriptionId: string;
  stockBatchId: string;
  medicationName: string;
  doseText: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD — strictly verified >= injectionDate
  injectionDate: string; // YYYY-MM-DD
  injectionSite: string;
  weightKg?: number;
  sideEffects: string[];
  sideEffectSeverity: SideEffectSeverity;
  sideEffectNotes: string;
  doctorName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface MounjaroBatchRef {
  id: string;
  branchId: string;
  label: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  storageNote: string;
}

// ---------- Phase 2C: Finance, Installments, Cash Drawers, Expenses, HR & Commissions ----------

export type PaymentMethod = 'cash' | 'visa' | 'wallet';

export interface InvoiceItem {
  description: string;
  category: 'service' | 'package' | 'product' | 'other';
  quantity: number;
  unitPricePiasters: number;
}

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'refunded' | 'cancelled';
export type DiscountApprovalStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface Invoice {
  id: string;
  centerId: string;
  branchId: string;
  invoiceNo: string;
  patientId: string;
  patientName: string;
  patientFileNo: string;
  issueDate: string; // YYYY-MM-DD
  items: InvoiceItem[];
  subtotalPiasters: number;
  discountType: 'none' | 'fixed' | 'percent';
  discountValue: number;
  discountPiasters: number;
  discountReason: string;
  couponId?: string;
  couponCode: string;
  discountStatus: DiscountApprovalStatus;
  discountApprovedBy?: string;
  totalPiasters: number;
  paidPiasters: number;
  refundedPiasters: number;
  remainingPiasters: number;
  lastPaymentId?: string;
  lastRefundId?: string;
  status: InvoiceStatus;
  notes: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface PaymentRecord {
  id: string;
  centerId: string;
  branchId: string;
  invoiceId: string;
  invoiceNo: string;
  patientId: string;
  patientName: string;
  installmentId?: string;
  cashDrawerId?: string;
  walletLedgerId?: string;
  method: PaymentMethod;
  /** Last 4 digits or POS slip reference — accounting record only, no online charging. */
  cardRef: string;
  amountPiasters: number;
  paidDate: string; // YYYY-MM-DD
  receivedByName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface InstallmentRecord {
  id: string;
  centerId: string;
  branchId: string;
  invoiceId: string;
  invoiceNo: string;
  patientId: string;
  patientName: string;
  installmentNo: number;
  totalCount: number;
  dueDate: string; // YYYY-MM-DD
  amountPiasters: number;
  paidPiasters: number;
  lastPaymentId?: string;
  status: 'pending' | 'partial' | 'paid' | 'overdue' | 'cancelled';
  paidDate?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Coupon {
  id: string;
  centerId: string;
  branchId: string; // 'all' or specific branch
  code: string;
  title: string;
  type: 'percent' | 'fixed';
  value: number; // percent (1..100) or piasters
  minInvoicePiasters: number;
  maxUses: number;
  usedCount: number;
  expiryDate: string; // YYYY-MM-DD
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface RefundRecord {
  id: string;
  centerId: string;
  branchId: string;
  invoiceId: string;
  invoiceNo: string;
  patientId: string;
  patientName: string;
  cashDrawerId?: string;
  method: PaymentMethod;
  amountPiasters: number;
  reason: string;
  policyNote: string;
  refundDate: string; // YYYY-MM-DD
  approvedByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type ExpenseCategory =
  | 'rent'
  | 'utilities'
  | 'supplies'
  | 'maintenance'
  | 'payroll'
  | 'marketing'
  | 'other';

export interface ExpenseRecord {
  id: string;
  centerId: string;
  branchId: string;
  category: ExpenseCategory;
  title: string;
  amountPiasters: number;
  paymentSource: 'cash_drawer' | 'bank' | 'other';
  cashDrawerId?: string;
  expenseDate: string; // YYYY-MM-DD
  notes: string;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface CashDrawer {
  id: string;
  centerId: string;
  branchId: string;
  staffId: string;
  staffName: string;
  shiftLabel: string;
  date: string; // YYYY-MM-DD
  openingCashPiasters: number;
  expectedCashPiasters: number;
  countedCashPiasters?: number;
  variancePiasters?: number;
  visaTotalPiasters: number;
  cashPaymentsPiasters: number;
  cashRefundsPiasters: number;
  cashExpensesPiasters: number;
  lastMovementId?: string;
  lastMovementType?: 'payment' | 'refund' | 'expense' | 'wallet_deposit' | 'wallet_refund';
  status: 'open' | 'handed_over' | 'closed';
  handedOverToName?: string;
  handoverAmountPiasters?: number;
  handoverNotes?: string;
  handedOverAt?: string;
  closedAt?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface CashClosing {
  id: string;
  centerId: string;
  branchId: string;
  closingDate: string; // YYYY-MM-DD
  drawersCount: number;
  totalOpeningPiasters: number;
  totalCashInPiasters: number;
  totalVisaInPiasters: number;
  totalRefundsPiasters: number;
  totalExpensesPiasters: number;
  expectedNetCashPiasters: number;
  actualCountedCashPiasters: number;
  variancePiasters: number;
  closedByName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ShiftRecord {
  id: string;
  centerId: string;
  branchId: string;
  staffId: string;
  staffName: string;
  date: string; // YYYY-MM-DD
  shiftType: 'morning' | 'evening' | 'full';
  startTime: string;
  endTime: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface AttendanceRecord {
  id: string;
  centerId: string;
  branchId: string;
  staffId: string;
  staffName: string;
  date: string; // YYYY-MM-DD
  checkInTime: string;
  checkOutTime: string;
  status: 'present' | 'late' | 'absent' | 'leave';
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface LeaveRequest {
  id: string;
  centerId: string;
  branchId: string;
  staffId: string;
  staffName: string;
  leaveType: 'annual' | 'sick' | 'unpaid' | 'emergency';
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedByName?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface CommissionRecord {
  id: string;
  centerId: string;
  branchId: string;
  staffId: string;
  staffName: string;
  month: string; // YYYY-MM
  baseRevenuePiasters: number;
  ratePct: number;
  calculatedPiasters: number;
  bonusPiasters: number;
  deductionPiasters: number;
  netPiasters: number;
  status: 'draft' | 'approved' | 'paid';
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

// ---------- Phase 2D: Inventory, Cold-Chain, Suppliers, Purchases, Transfers, Counts & Device Maintenance ----------

export type StockCategory = 'injectable' | 'consumable' | 'topical' | 'supplement' | 'spare_part' | 'other';

export interface StockItem {
  id: string;
  centerId: string;
  branchId: string; // 'all' or specific branch
  sku: string;
  name: string;
  category: StockCategory;
  unit: string; // e.g. قلم، علبة، عبوة، قطعة
  minStockLevel: number;
  unitCostPiasters: number;
  requiresColdChain: boolean;
  minTempC?: number;
  maxTempC?: number;
  linkedServiceCategory?: ServiceCategory | '';
  autoDeductPerSession?: number;
  isActive: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface StockBatch {
  id: string;
  centerId: string;
  branchId: string;
  itemId: string;
  itemName: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
  initialQuantity: number;
  unitCostPiasters: number;
  supplierName: string;
  storageLocation: string;
  storageTempC?: number;
  quarantined: boolean;
  quarantineReason: string;
  receivedDate: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type StockMovementType =
  | 'purchase_in'
  | 'manual_in'
  | 'dispense'
  | 'auto_deduct'
  | 'transfer_out'
  | 'transfer_in'
  | 'count_adjust'
  | 'expired_dispose'
  | 'damage';

export interface StockMovement {
  id: string;
  centerId: string;
  branchId: string;
  itemId: string;
  itemName: string;
  batchId: string;
  batchNumber: string;
  movementType: StockMovementType;
  qtyDelta: number; // positive = in, negative = out
  idempotencyKey?: string;
  refType?: string; // 'session' | 'injection' | 'purchase' | 'transfer' | 'count' | 'manual'
  refId?: string;
  reason: string;
  performedByName: string;
  movementDate: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface FridgeLog {
  id: string;
  centerId: string;
  branchId: string;
  fridgeName: string;
  tempC: number;
  minTempC: number;
  maxTempC: number;
  isOutOfRange: boolean;
  logDate: string; // YYYY-MM-DD
  logTime: string; // HH:MM
  actionTaken: string;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Supplier {
  id: string;
  centerId: string;
  branchId: string; // 'all' or branchId
  name: string;
  contactName: string;
  phone: string;
  email: string;
  taxId: string;
  paymentTerms: string;
  suppliedCategories: string;
  isActive: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface PurchaseOrderLine {
  itemId: string;
  itemName: string;
  quantity: number;
  unitCostPiasters: number;
  batchNumber: string;
  expiryDate: string;
  storageLocation: string;
}

export interface PurchaseOrder {
  id: string;
  centerId: string;
  branchId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  orderDate: string; // YYYY-MM-DD
  lines: PurchaseOrderLine[];
  totalPiasters: number;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  receivedDate?: string;
  invoiceRef: string;
  notes: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface StockTransfer {
  id: string;
  centerId: string;
  branchId: string; // origin branchId (for isolation rule matching)
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  itemId: string;
  itemName: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  status: 'pending' | 'in_transit' | 'received' | 'cancelled';
  requestedByName: string;
  receivedByName?: string;
  receivedDate?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface StockCount {
  id: string;
  centerId: string;
  branchId: string;
  countDate: string; // YYYY-MM-DD
  itemId: string;
  itemName: string;
  batchId: string;
  batchNumber: string;
  systemQty: number;
  countedQty: number;
  varianceQty: number;
  status: 'draft' | 'approved';
  reason: string;
  countedByName: string;
  approvedByName?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ClinicDevice {
  id: string;
  centerId: string;
  branchId: string;
  name: string;
  model: string;
  serialNo: string;
  roomName: string;
  category: 'slimming' | 'physio' | 'diagnostic' | 'cold_storage';
  status: 'active' | 'maintenance' | 'out_of_service';
  purchaseDate: string;
  warrantyUntil: string;
  lastMaintenanceDate: string;
  nextMaintenanceDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface DeviceMaintenance {
  id: string;
  centerId: string;
  branchId: string;
  deviceId: string;
  deviceName: string;
  maintenanceType: 'preventive' | 'repair' | 'calibration';
  scheduledDate: string; // YYYY-MM-DD
  completedDate?: string;
  vendorName: string;
  costPiasters: number;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  issueDescription: string;
  resolutionNotes: string;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}
