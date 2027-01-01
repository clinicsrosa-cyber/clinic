import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type {
  Appointment,
  AppointmentStatus,
  AttendanceRecord,
  AuditLogEntry,
  AuthSession,
  Branch,
  CardBatch,
  CashClosing,
  CashDrawer,
  CenterSettings,
  ClinicalVisit,
  CommissionRecord,
  Consent,
  ConsentTemplateKey,
  Contraindication,
  Coupon,
  DietPlan,
  DiscountApprovalStatus,
  ExercisePlan,
  ExpenseCategory,
  ExpenseRecord,
  InjectionRecord,
  InstallmentRecord,
  Invoice,
  InvoiceItem,
  LabResult,
  Lead,
  LeadStatus,
  LeaveRequest,
  MeasurementRecord,
  MedicalProfile,
  Medication,
  MounjaroBatchRef,
  PackageTemplate,
  Patient,
  PatientCard,
  PatientLedgerEntry,
  PatientPackage,
  PaymentMethod,
  PaymentRecord,
  PhysioAssessment,
  Prescription,
  RefundRecord,
  Role,
  ServiceItem,
  ServiceRating,
  SessionRecord,
  ClinicDevice,
  DeviceMaintenance,
  FridgeLog,
  PurchaseOrder,
  PurchaseOrderLine,
  ShiftRecord,
  SideEffectSeverity,
  StaffUser,
  StockBatch,
  StockCount,
  StockItem,
  StockMovement,
  StockMovementType,
  StockTransfer,
  Supplier,
  WaitlistEntry,
  WaitlistStatus,
  WhatsAppMessageLog,
} from '../types/domain';
import {
  auth,
  createSecondaryStaffAuthUser,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  isStaffInternalEmail,
  normalizeUsername,
  resolveLoginIdentifier,
  USERNAME_REGEX,
  usernameToInternalEmail,
} from '../lib/validation';
import {
  CONSENT_TEMPLATES,
  createSandboxSeed,
  INITIAL_SERVICES,
  PROD_CENTER_ID,
  SANDBOX_CENTER_ID,
  todayYmd,
} from '../lib/seedData';
import { normalizeArabicName, normalizeEgyptPhone, sha256Hex } from '../lib/money';
import { getRoleMeta } from '../lib/rbac';
import {
  buildBookingLocks,
  findAppointmentConflicts,
  generateOpaqueCardToken,
  LOCK_RESOURCE_LABEL,
} from '../lib/scheduling';
import {
  addDaysYmd,
  canDeductFromPackage,
  computeBmi,
  computeExtendedExpiryAfterFreeze,
  isBatchExpired,
  makeDeterministicSessionId,
} from '../lib/clinical';
import {
  buildInstallmentAmounts,
  computeCommissionPiasters,
  computeExpectedDrawerCash,
  computeInvoiceTotals,
  evaluateCoupon,
  needsDiscountApproval,
  validateRefundRule,
} from '../lib/finance';
import {
  canDispenseBatch,
  computeCountVariance,
  computePurchaseOrderTotal,
  isColdChainTempOutOfRange,
  makeDeterministicMovementId,
  pickFefoBatch,
} from '../lib/inventory';

const SANDBOX_STORAGE_KEY = 'rosa_sandbox_v2_state';

interface AppDataState {
  branches: Branch[];
  staff: StaffUser[];
  patients: Patient[];
  medicalProfiles: Record<string, MedicalProfile>;
  consents: Consent[];
  appointments: Appointment[];
  leads: Lead[];
  waitlist: WaitlistEntry[];
  patientCards: PatientCard[];
  cardBatches: CardBatch[];
  membershipCardNextSeq: number;
  patientLedger: PatientLedgerEntry[];
  packageTemplates: PackageTemplate[];
  patientPackages: PatientPackage[];
  sessions: SessionRecord[];
  visits: ClinicalVisit[];
  labResults: LabResult[];
  measurements: MeasurementRecord[];
  dietPlans: DietPlan[];
  physioAssessments: PhysioAssessment[];
  exercisePlans: ExercisePlan[];
  prescriptions: Prescription[];
  injections: InjectionRecord[];
  mounjaroBatches: MounjaroBatchRef[];
  invoices: Invoice[];
  payments: PaymentRecord[];
  installments: InstallmentRecord[];
  coupons: Coupon[];
  refunds: RefundRecord[];
  expenses: ExpenseRecord[];
  cashDrawers: CashDrawer[];
  cashClosings: CashClosing[];
  shifts: ShiftRecord[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  commissions: CommissionRecord[];
  stockItems: StockItem[];
  stockBatches: StockBatch[];
  stockMovements: StockMovement[];
  fridgeLogs: FridgeLog[];
  suppliers: Supplier[];
  purchases: PurchaseOrder[];
  transfers: StockTransfer[];
  stockCounts: StockCount[];
  devices: ClinicDevice[];
  maintenance: DeviceMaintenance[];
  ratings: ServiceRating[];
  services: ServiceItem[];
  messageLogs: WhatsAppMessageLog[];
  auditLog: AuditLogEntry[];
  settings: CenterSettings;
}

export interface DuplicateGroup {
  key: string;
  reason: string;
  patients: Patient[];
}

export interface QrLookupResult {
  status: 'ok' | 'available' | 'revoked' | 'not_found' | 'wrong_branch';
  card?: PatientCard;
  patient?: Patient;
  todayAppointments?: Appointment[];
  message: string;
}

export interface RejectedAuthInfo {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  reason:
    | 'not_registered'
    | 'inactive'
    | 'email_unverified'
    | 'invalid_admin_doc'
    | 'permission_error';
  detail?: string;
  adminDocSnapshot?: {
    roleValue: string;
    roleType: string;
    isActiveValue: string;
    isActiveType: string;
  };
}

interface ItqanContextValue {
  authReady: boolean;
  session: AuthSession | null;
  rejectedAuthInfo: RejectedAuthInfo | null;
  clearRejectedAuthInfo: () => void;
  activeBranchId: string;
  setActiveBranchId: (id: string) => void;
  accessibleBranches: Branch[];
  branches: Branch[];
  staff: StaffUser[];
  patients: Patient[];
  activePatients: Patient[];
  medicalProfiles: Record<string, MedicalProfile>;
  consents: Consent[];
  appointments: Appointment[];
  leads: Lead[];
  waitlist: WaitlistEntry[];
  patientCards: PatientCard[];
  cardBatches: CardBatch[];
  membershipCardNextSeq: number;
  patientLedger: PatientLedgerEntry[];
  packageTemplates: PackageTemplate[];
  patientPackages: PatientPackage[];
  sessions: SessionRecord[];
  visits: ClinicalVisit[];
  labResults: LabResult[];
  measurements: MeasurementRecord[];
  dietPlans: DietPlan[];
  physioAssessments: PhysioAssessment[];
  exercisePlans: ExercisePlan[];
  prescriptions: Prescription[];
  injections: InjectionRecord[];
  mounjaroBatches: MounjaroBatchRef[];
  invoices: Invoice[];
  payments: PaymentRecord[];
  installments: InstallmentRecord[];
  coupons: Coupon[];
  refunds: RefundRecord[];
  expenses: ExpenseRecord[];
  cashDrawers: CashDrawer[];
  cashClosings: CashClosing[];
  shifts: ShiftRecord[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  commissions: CommissionRecord[];
  stockItems: StockItem[];
  stockBatches: StockBatch[];
  stockMovements: StockMovement[];
  fridgeLogs: FridgeLog[];
  suppliers: Supplier[];
  purchases: PurchaseOrder[];
  transfers: StockTransfer[];
  stockCounts: StockCount[];
  devices: ClinicDevice[];
  maintenance: DeviceMaintenance[];
  ratings: ServiceRating[];
  services: ServiceItem[];
  messageLogs: WhatsAppMessageLog[];
  auditLog: AuditLogEntry[];
  settings: CenterSettings;
  duplicateGroups: DuplicateGroup[];
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  clearToast: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  // Auth
  loginSandbox: (role: Role) => void;
  loginWithGoogle: () => Promise<void>;
  loginWithEmailPassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  completeFirstPasswordChange: (
    newPassword: string
  ) => Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }>;
  markTwoFactorVerified: (verifiedToken: string) => void;
  logout: () => Promise<void>;
  // Data mutations
  saveBranch: (data: Omit<Branch, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string) => Promise<void>;
  saveStaff: (data: Omit<StaffUser, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string) => Promise<void>;
  createStaffAccount: (payload: {
    fullName: string;
    username: string;
    tempPassword: string;
    role: Role;
    branchId: string;
    phone: string;
    specialty: string;
    licenseNo: string;
  }) => Promise<{ ok: boolean; errorMessage?: string }>;
  toggleStaffActive: (
    staffId: string,
    nextActive: boolean
  ) => Promise<{ ok: boolean; errorMessage?: string }>;
  savePatient: (data: Omit<Patient, 'id' | 'centerId' | 'fileNo' | 'status' | 'hasActiveContraindication' | 'hasSignedPrivacyConsent' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string, linkCardTokenOrNumber?: string) => Promise<Patient>;
  mergePatients: (primaryId: string, duplicateId: string) => Promise<void>;
  updateMedicalHistory: (patientId: string, patch: Partial<Pick<MedicalProfile, 'bloodType' | 'chronicConditions' | 'surgeries' | 'allergies' | 'familyHistory' | 'lifestyleNotes' | 'chiefComplaint' | 'heightCm' | 'currentWeightKg' | 'targetWeightKg'>>) => Promise<void>;
  addMedication: (patientId: string, med: Omit<Medication, 'id' | 'isActive' | 'createdAt'>) => Promise<void>;
  stopMedication: (patientId: string, medId: string, reason: string) => Promise<void>;
  addContraindication: (patientId: string, item: Omit<Contraindication, 'id' | 'isActive' | 'createdAt' | 'recordedBy'>) => Promise<void>;
  toggleContraindication: (patientId: string, id: string, isActive: boolean) => Promise<void>;
  signConsent: (patientId: string, payload: { templateKey: ConsentTemplateKey; signerName: string; signerRelation: 'self' | 'guardian' | 'spouse'; witnessName: string; signatureDataUrl: string }) => Promise<void>;
  revokeConsent: (consentId: string) => Promise<void>;
  createAppointment: (payload: { branchId: string; patientId: string; serviceId: string; staffId: string; roomName: string; deviceName?: string; date: string; startTime: string; durationMin: number; pricePiasters: number; notes: string; waitlistId?: string }) => Promise<Appointment>;
  updateAppointmentStatus: (id: string, status: AppointmentStatus) => Promise<void>;
  checkInAppointment: (id: string, method: 'manual' | 'qr') => Promise<void>;
  // Phase 2A: Leads, Waitlist, Patient QR Cards
  saveLead: (data: Omit<Lead, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string) => Promise<void>;
  updateLeadStatus: (id: string, status: LeadStatus) => Promise<void>;
  convertLeadToPatient: (leadId: string) => Promise<Patient | null>;
  addWaitlistEntry: (data: Omit<WaitlistEntry, 'id' | 'centerId' | 'patientName' | 'phone' | 'serviceName' | 'status' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  updateWaitlistStatus: (id: string, status: WaitlistStatus, bookedAppointmentId?: string) => Promise<void>;
  issuePatientCard: (patientId: string) => Promise<PatientCard | null>;
  issueCardBatch: (payload: { branchId: string; count: number; notes?: string }) => Promise<{ batch: CardBatch; cards: PatientCard[] }>;
  linkAvailableCardToPatient: (cardTokenOrNumber: string, patientId: string) => Promise<PatientCard>;
  replacePatientCard: (oldCardId: string, newCardTokenOrNumber: string, reason: string) => Promise<PatientCard>;
  revokePatientCard: (cardId: string, reason: string) => Promise<void>;
  lookupCardByQrToken: (rawToken: string) => QrLookupResult;
  getPatientCards: (patientId: string) => PatientCard[];
  // Patient Wallet & Account Statement
  depositPatientWallet: (payload: { patientId: string; method: 'cash' | 'visa'; cardRef?: string; amountPiasters: number; entryDate: string; cashDrawerId?: string; notes?: string }) => Promise<PatientLedgerEntry>;
  refundPatientWallet: (payload: { patientId: string; method: 'cash' | 'visa'; cardRef?: string; amountPiasters: number; entryDate: string; cashDrawerId?: string; notes?: string }) => Promise<PatientLedgerEntry>;
  getPatientLedger: (patientId: string) => PatientLedgerEntry[];
  // Phase 2B: Packages, Sessions, Visits, Labs, Measurements, Diet, Physio, Exercise, Mounjaro
  savePackageTemplate: (data: Omit<PackageTemplate, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string) => Promise<void>;
  assignPackageToPatient: (payload: { patientId: string; templateId: string; startDate: string; notes: string }) => Promise<PatientPackage>;
  freezePatientPackage: (packageId: string, reason: string) => Promise<void>;
  unfreezePatientPackage: (packageId: string) => Promise<void>;
  transferPatientPackage: (packageId: string, toBranchId: string, reason: string) => Promise<void>;
  deductPackageSession: (payload: { patientPackageId: string; idempotencyKey: string; serviceName: string; appointmentId?: string; sessionDate: string; notes: string }) => Promise<SessionRecord>;
  addClinicalVisit: (patientId: string, data: Omit<ClinicalVisit, 'id' | 'centerId' | 'branchId' | 'patientId' | 'clinicianName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  addLabResult: (patientId: string, data: Omit<LabResult, 'id' | 'centerId' | 'branchId' | 'patientId' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  addMeasurement: (patientId: string, data: Omit<MeasurementRecord, 'id' | 'centerId' | 'branchId' | 'patientId' | 'bmi' | 'recordedByName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  addDietPlan: (patientId: string, data: Omit<DietPlan, 'id' | 'centerId' | 'branchId' | 'patientId' | 'status' | 'createdByName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  addPhysioAssessment: (patientId: string, data: Omit<PhysioAssessment, 'id' | 'centerId' | 'branchId' | 'patientId' | 'clinicianName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  addExercisePlan: (patientId: string, data: Omit<ExercisePlan, 'id' | 'centerId' | 'branchId' | 'patientId' | 'status' | 'createdByName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  createPrescription: (patientId: string, data: Omit<Prescription, 'id' | 'centerId' | 'branchId' | 'patientId' | 'status' | 'doctorName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  updatePrescriptionStatus: (rxId: string, status: Prescription['status'], stopReason?: string) => Promise<void>;
  dispenseInjection: (patientId: string, data: Omit<InjectionRecord, 'id' | 'centerId' | 'branchId' | 'patientId' | 'medicationName' | 'doseText' | 'doctorName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => Promise<void>;
  updateInjectionSideEffects: (injId: string, patch: { sideEffects: string[]; sideEffectSeverity: SideEffectSeverity; sideEffectNotes: string }) => Promise<void>;
  // Phase 2C: Invoices, Payments, Installments, Coupons, Refunds, Expenses, Cash Drawers, Closings, HR & Commissions
  createInvoice: (payload: { patientId: string; items: InvoiceItem[]; discountType: 'none' | 'fixed' | 'percent'; discountValue: number; discountReason: string; couponCode: string; notes: string; createInstallmentsCount?: number; downPaymentPiasters?: number; firstDueDate?: string }) => Promise<Invoice>;
  approveInvoiceDiscount: (invoiceId: string, decision: 'approved' | 'rejected') => Promise<void>;
  recordPayment: (payload: { invoiceId: string; method: PaymentMethod; cardRef: string; amountPiasters: number; paidDate: string; cashDrawerId?: string; installmentId?: string; notes: string }) => Promise<void>;
  createRefund: (payload: { invoiceId: string; method: PaymentMethod; amountPiasters: number; reason: string; cashDrawerId?: string; refundDate: string }) => Promise<void>;
  saveCoupon: (data: Omit<Coupon, 'id' | 'centerId' | 'usedCount' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string) => Promise<void>;
  recordExpense: (data: { category: ExpenseCategory; title: string; amountPiasters: number; paymentSource: 'cash_drawer' | 'bank' | 'other'; cashDrawerId?: string; expenseDate: string; notes: string }) => Promise<void>;
  openCashDrawer: (data: { shiftLabel: string; date: string; openingCashPiasters: number; notes: string }) => Promise<CashDrawer>;
  handoverCashDrawer: (drawerId: string, payload: { handedOverToName: string; handoverAmountPiasters: number; handoverNotes: string }) => Promise<void>;
  closeCashDrawer: (drawerId: string, payload: { countedCashPiasters: number; notes: string }) => Promise<void>;
  createDailyClosing: (payload: { closingDate: string; actualCountedCashPiasters: number; notes: string }) => Promise<void>;
  addShift: (data: { staffId: string; date: string; shiftType: 'morning' | 'evening' | 'full'; startTime: string; endTime: string; notes: string }) => Promise<void>;
  recordAttendance: (data: { staffId: string; date: string; checkInTime: string; checkOutTime: string; status: AttendanceRecord['status']; notes: string }) => Promise<void>;
  submitLeaveRequest: (data: { staffId: string; leaveType: LeaveRequest['leaveType']; startDate: string; endDate: string; reason: string }) => Promise<void>;
  reviewLeaveRequest: (leaveId: string, status: 'approved' | 'rejected') => Promise<void>;
  saveCommission: (data: { staffId: string; month: string; baseRevenuePiasters: number; ratePct: number; bonusPiasters: number; deductionPiasters: number; notes: string }) => Promise<void>;
  updateCommissionStatus: (commId: string, status: CommissionRecord['status']) => Promise<void>;
  // Phase 2D: Inventory, Cold-Chain, Suppliers, Purchases, Transfers, Counts & Device Maintenance
  saveStockItem: (data: Omit<StockItem, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string) => Promise<void>;
  addStockBatch: (data: { itemId: string; batchNumber: string; expiryDate: string; quantity: number; unitCostPiasters: number; supplierName: string; storageLocation: string; receivedDate: string; storageTempC?: number }) => Promise<StockBatch>;
  quarantineStockBatch: (batchId: string, quarantined: boolean, reason: string) => Promise<void>;
  dispenseStockBatch: (payload: { batchId: string; quantity: number; movementType: StockMovementType; idempotencyKey?: string; refType?: string; refId?: string; reason: string }) => Promise<StockMovement>;
  autoDeductForServiceCategory: (payload: { serviceCategory: 'nutrition' | 'physio' | 'devices'; idempotencyKey: string; refId: string; reason: string }) => Promise<number>;
  logFridgeTemp: (data: { fridgeName: string; tempC: number; minTempC: number; maxTempC: number; logDate: string; logTime: string; actionTaken: string }) => Promise<void>;
  saveSupplier: (data: Omit<Supplier, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string) => Promise<void>;
  createPurchaseOrder: (data: { supplierId: string; orderDate: string; lines: PurchaseOrderLine[]; invoiceRef: string; notes: string }) => Promise<PurchaseOrder>;
  receivePurchaseOrder: (poId: string, receivedDate: string) => Promise<void>;
  createStockTransfer: (data: { toBranchId: string; batchId: string; quantity: number; notes: string }) => Promise<void>;
  receiveStockTransfer: (transferId: string) => Promise<void>;
  recordStockCount: (data: { batchId: string; countDate: string; countedQty: number; reason: string }) => Promise<void>;
  approveStockCount: (countId: string) => Promise<void>;
  saveClinicDevice: (data: Omit<ClinicDevice, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>, id?: string) => Promise<void>;
  saveDeviceMaintenance: (data: { deviceId: string; maintenanceType: DeviceMaintenance['maintenanceType']; scheduledDate: string; vendorName: string; costPiasters: number; issueDescription: string; resolutionNotes: string }) => Promise<void>;
  updateMaintenanceStatus: (maintId: string, status: DeviceMaintenance['status'], resolutionNotes?: string) => Promise<void>;
  recordServiceRating: (payload: {
    appointmentId: string;
    branchId: string;
    patientId: string;
    patientName: string;
    serviceName: string;
    score: 1 | 2 | 3 | 4 | 5;
    notes: string;
    ratingDate: string;
  }) => Promise<void>;
  saveServiceItem: (
    data: Pick<ServiceItem, 'name' | 'category' | 'durationMin' | 'pricePiasters' | 'description' | 'isActive'>,
    id?: string
  ) => Promise<void>;
  setPatientWhatsAppConsent: (patientId: string, consent: boolean) => Promise<void>;
  logWhatsAppMessage: (payload: {
    patientId: string;
    patientName: string;
    branchId: string;
    phone: string;
    messageType: WhatsAppMessageLog['messageType'];
    appointmentId?: string;
    targetDate?: string;
  }) => Promise<void>;
  saveSettings: (patch: Partial<CenterSettings>) => Promise<void>;
  resetSandbox: () => void;
  getPatientMedicalProfile: (patientId: string) => MedicalProfile | undefined;
  getPatientConsents: (patientId: string) => Consent[];
}

const ItqanContext = createContext<ItqanContextValue | null>(null);

function createEmptyProdState(centerId: string, uid: string): AppDataState {
  const now = new Date().toISOString();
  return {
    branches: [],
    staff: [],
    patients: [],
    medicalProfiles: {},
    consents: [],
    appointments: [],
    leads: [],
    waitlist: [],
    patientCards: [],
    cardBatches: [],
    membershipCardNextSeq: 1,
    patientLedger: [],
    packageTemplates: [],
    patientPackages: [],
    sessions: [],
    visits: [],
    labResults: [],
    measurements: [],
    dietPlans: [],
    physioAssessments: [],
    exercisePlans: [],
    prescriptions: [],
    injections: [],
    mounjaroBatches: [],
    invoices: [],
    payments: [],
    installments: [],
    coupons: [],
    refunds: [],
    expenses: [],
    cashDrawers: [],
    cashClosings: [],
    shifts: [],
    attendance: [],
    leaves: [],
    commissions: [],
    stockItems: [],
    stockBatches: [],
    stockMovements: [],
    fridgeLogs: [],
    suppliers: [],
    purchases: [],
    transfers: [],
    stockCounts: [],
    devices: [],
    maintenance: [],
    ratings: [],
    services: INITIAL_SERVICES,
    messageLogs: [],
    auditLog: [],
    settings: {
      centerId,
      centerName: 'عيادات روزا',
      taxId: '',
      licenseNo: '',
      currency: 'EGP',
      slotDurationMin: 30,
      workDayStart: '10:00',
      workDayEnd: '20:00',
      idleTimeoutMin: 15,
      enforce2FAForManagers: true,
      enforceBranchIsolation: true,
      whatsappSenderName: 'Itqan Clinic',
      updatedAt: now,
      createdBy: uid,
    },
  };
}

function loadSandboxState(): AppDataState {
  const seed = createSandboxSeed();
  try {
    const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppDataState>;
      if (parsed && Array.isArray(parsed.branches) && Array.isArray(parsed.patients)) {
        return {
          ...seed,
          ...parsed,
          leads: Array.isArray(parsed.leads) ? parsed.leads : seed.leads,
          waitlist: Array.isArray(parsed.waitlist) ? parsed.waitlist : seed.waitlist,
          patientCards: Array.isArray(parsed.patientCards) ? parsed.patientCards : seed.patientCards,
          cardBatches: Array.isArray(parsed.cardBatches) ? parsed.cardBatches : seed.cardBatches,
          membershipCardNextSeq:
            typeof parsed.membershipCardNextSeq === 'number' && parsed.membershipCardNextSeq >= 1
              ? parsed.membershipCardNextSeq
              : seed.membershipCardNextSeq,
          patientLedger: Array.isArray(parsed.patientLedger) ? parsed.patientLedger : seed.patientLedger,
          packageTemplates: (() => {
            if (!Array.isArray(parsed.packageTemplates)) return seed.packageTemplates;
            const hasOffers = parsed.packageTemplates.some((t) => t.isOffer);
            if (hasOffers) return parsed.packageTemplates;
            const existingIds = new Set(parsed.packageTemplates.map((t) => t.id));
            return [
              ...parsed.packageTemplates,
              ...seed.packageTemplates.filter((t) => t.isOffer && !existingIds.has(t.id)),
            ];
          })(),
          services: (() => {
            if (!Array.isArray(parsed.services) || parsed.services.length === 0) return seed.services;
            const existingIds = new Set(parsed.services.map((s) => s.id));
            const existingNames = new Set(parsed.services.map((s) => s.name.trim()));
            const missing = seed.services.filter(
              (s) => !existingIds.has(s.id) && !existingNames.has(s.name.trim())
            );
            return missing.length > 0 ? [...parsed.services, ...missing] : parsed.services;
          })(),
          patientPackages: Array.isArray(parsed.patientPackages) ? parsed.patientPackages : seed.patientPackages,
          sessions: Array.isArray(parsed.sessions) ? parsed.sessions : seed.sessions,
          visits: Array.isArray(parsed.visits) ? parsed.visits : seed.visits,
          labResults: Array.isArray(parsed.labResults) ? parsed.labResults : seed.labResults,
          measurements: Array.isArray(parsed.measurements) ? parsed.measurements : seed.measurements,
          dietPlans: Array.isArray(parsed.dietPlans) ? parsed.dietPlans : seed.dietPlans,
          physioAssessments: Array.isArray(parsed.physioAssessments) ? parsed.physioAssessments : seed.physioAssessments,
          exercisePlans: Array.isArray(parsed.exercisePlans) ? parsed.exercisePlans : seed.exercisePlans,
          prescriptions: Array.isArray(parsed.prescriptions) ? parsed.prescriptions : seed.prescriptions,
          injections: Array.isArray(parsed.injections) ? parsed.injections : seed.injections,
          mounjaroBatches: Array.isArray(parsed.mounjaroBatches) ? parsed.mounjaroBatches : seed.mounjaroBatches,
          invoices: Array.isArray(parsed.invoices) ? parsed.invoices : seed.invoices,
          payments: Array.isArray(parsed.payments) ? parsed.payments : seed.payments,
          installments: Array.isArray(parsed.installments) ? parsed.installments : seed.installments,
          coupons: Array.isArray(parsed.coupons) ? parsed.coupons : seed.coupons,
          refunds: Array.isArray(parsed.refunds) ? parsed.refunds : seed.refunds,
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : seed.expenses,
          cashDrawers: Array.isArray(parsed.cashDrawers) ? parsed.cashDrawers : seed.cashDrawers,
          cashClosings: Array.isArray(parsed.cashClosings) ? parsed.cashClosings : seed.cashClosings,
          shifts: Array.isArray(parsed.shifts) ? parsed.shifts : seed.shifts,
          attendance: Array.isArray(parsed.attendance) ? parsed.attendance : seed.attendance,
          leaves: Array.isArray(parsed.leaves) ? parsed.leaves : seed.leaves,
          commissions: Array.isArray(parsed.commissions) ? parsed.commissions : seed.commissions,
          stockItems: Array.isArray(parsed.stockItems) ? parsed.stockItems : seed.stockItems,
          stockBatches: Array.isArray(parsed.stockBatches) ? parsed.stockBatches : seed.stockBatches,
          stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : seed.stockMovements,
          fridgeLogs: Array.isArray(parsed.fridgeLogs) ? parsed.fridgeLogs : seed.fridgeLogs,
          suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : seed.suppliers,
          purchases: Array.isArray(parsed.purchases) ? parsed.purchases : seed.purchases,
          transfers: Array.isArray(parsed.transfers) ? parsed.transfers : seed.transfers,
          stockCounts: Array.isArray(parsed.stockCounts) ? parsed.stockCounts : seed.stockCounts,
          devices: Array.isArray(parsed.devices) ? parsed.devices : seed.devices,
          maintenance: Array.isArray(parsed.maintenance) ? parsed.maintenance : seed.maintenance,
          ratings: Array.isArray(parsed.ratings) ? parsed.ratings : seed.ratings,
          messageLogs: Array.isArray(parsed.messageLogs) ? parsed.messageLogs : [],
        };
      }
    }
  } catch {
    // ignore corrupt local state
  }
  return { ...seed, messageLogs: [] };
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

/**
 * Strip undefined fields AND strip `id` so outgoing Firestore writes strictly satisfy
 * `data.keys().hasOnly(...)` in firestore.rules.
 */
function sanitizeForFirestore<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'id' || v === undefined) continue;
    out[k] = v;
  }
  return out;
}

function normalizeDoc<T>(id: string, raw: Record<string, unknown>): T {
  const copy: Record<string, unknown> = { ...raw, id };
  if ('createdAt' in copy) copy.createdAt = toIso(copy.createdAt);
  if ('updatedAt' in copy) copy.updatedAt = toIso(copy.updatedAt);
  if ('signedAt' in copy) copy.signedAt = toIso(copy.signedAt);
  return copy as T;
}

export function ItqanProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [rejectedAuthInfo, setRejectedAuthInfo] = useState<RejectedAuthInfo | null>(null);
  const inFlightHydrationRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const [state, setState] = useState<AppDataState>(() => loadSandboxState());
  const [activeBranchId, setActiveBranchId] = useState<string>('br-agami');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
  }, []);

  const clearToast = useCallback(() => setToast(null), []);
  const clearRejectedAuthInfo = useCallback(() => setRejectedAuthInfo(null), []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Persist ONLY isolated sandbox state to localStorage (never production Firestore data)
  useEffect(() => {
    if (session?.environment === 'production') return;
    if (!session) return;
    try {
      localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state, session]);

  const loadProductionCenter = useCallback(
    async (centerId: string, role: Role, branchId: string, uid: string) => {
      const roleMeta = getRoleMeta(role);
      const next = createEmptyProdState(centerId, uid);
      const isSysAdmin = role === 'system_admin';

      // 1. Branches
      const branchesPath = `centers/${centerId}/branches`;
      try {
        const bSnap = await getDocs(query(collection(db, branchesPath), limit(30)));
        next.branches = bSnap.docs.map((d) => normalizeDoc<Branch>(d.id, d.data()));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, branchesPath);
      }

      const resolvedBranchId =
        next.branches.some((b) => b.id === branchId)
          ? branchId
          : next.branches[0]?.id || branchId;

      // 2. Settings
      const settingsPath = `centers/${centerId}/settings`;
      try {
        const sSnap = await getDoc(doc(db, settingsPath, 'general'));
        if (sSnap.exists()) {
          next.settings = normalizeDoc<CenterSettings>(sSnap.id, sSnap.data());
        }
      } catch {
        // Keep defaults if settings doc not initialized yet
      }

      // 3. Staff Users (system_admin sees all; branch_manager sees own branch; others see self)
      const usersPath = `centers/${centerId}/users`;
      try {
        if (isSysAdmin) {
          const uSnap = await getDocs(query(collection(db, usersPath), limit(100)));
          next.staff = uSnap.docs.map((d) => normalizeDoc<StaffUser>(d.id, d.data()));
        } else if (role === 'branch_manager') {
          const uSnap = await getDocs(
            query(collection(db, usersPath), where('branchId', '==', resolvedBranchId), limit(100))
          );
          next.staff = uSnap.docs.map((d) => normalizeDoc<StaffUser>(d.id, d.data()));
        } else {
          const selfSnap = await getDoc(doc(db, usersPath, uid));
          if (selfSnap.exists()) {
            next.staff = [normalizeDoc<StaffUser>(selfSnap.id, selfSnap.data())];
          }
        }
      } catch {
        // Leave staff empty if denied/missing
      }

      // 4. Patients
      if (roleMeta.canAccessPatients) {
        const patientsPath = `centers/${centerId}/patients`;
        try {
          const pq = isSysAdmin
            ? query(collection(db, patientsPath), limit(200))
            : query(collection(db, patientsPath), where('branchId', '==', resolvedBranchId), limit(200));
          const pSnap = await getDocs(pq);
          next.patients = pSnap.docs.map((d) => normalizeDoc<Patient>(d.id, d.data()));
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, patientsPath);
        }
      }

      // 5. Medical Profiles (strictly medical roles + system_admin)
      if (roleMeta.canViewMedical) {
        const medPath = `centers/${centerId}/medicalProfiles`;
        try {
          const mq = isSysAdmin
            ? query(collection(db, medPath), limit(200))
            : query(collection(db, medPath), where('branchId', '==', resolvedBranchId), limit(200));
          const mSnap = await getDocs(mq);
          const map: Record<string, MedicalProfile> = {};
          mSnap.docs.forEach((d) => {
            map[d.id] = normalizeDoc<MedicalProfile>(d.id, d.data());
          });
          next.medicalProfiles = map;
        } catch {
          // Leave empty if missing
        }
      }

      // 6. Consents
      if (roleMeta.canAccessPatients) {
        const conPath = `centers/${centerId}/consents`;
        try {
          const cq = isSysAdmin
            ? query(collection(db, conPath), limit(200))
            : query(collection(db, conPath), where('branchId', '==', resolvedBranchId), limit(200));
          const cSnap = await getDocs(cq);
          next.consents = cSnap.docs.map((d) => normalizeDoc<Consent>(d.id, d.data()));
        } catch {
          // Leave empty if missing
        }
      }

      // 7. Appointments
      if (roleMeta.canAccessPatients) {
        const aptPath = `centers/${centerId}/appointments`;
        try {
          const aq = isSysAdmin
            ? query(collection(db, aptPath), limit(200))
            : query(collection(db, aptPath), where('branchId', '==', resolvedBranchId), limit(200));
          const aSnap = await getDocs(aq);
          next.appointments = aSnap.docs.map((d) => normalizeDoc<Appointment>(d.id, d.data()));
        } catch {
          // Leave empty if missing
        }
      }

      // 7b. Leads, Waitlist & Patient QR Cards (Phase 2A)
      if (roleMeta.canAccessPatients) {
        const leadPath = `centers/${centerId}/leads`;
        try {
          const lq = isSysAdmin
            ? query(collection(db, leadPath), limit(200))
            : query(collection(db, leadPath), where('branchId', '==', resolvedBranchId), limit(200));
          const lSnap = await getDocs(lq);
          next.leads = lSnap.docs.map((d) => normalizeDoc<Lead>(d.id, d.data()));
        } catch {
          // Leave empty if denied/missing
        }

        const wlPath = `centers/${centerId}/waitlist`;
        try {
          const wq = isSysAdmin
            ? query(collection(db, wlPath), limit(200))
            : query(collection(db, wlPath), where('branchId', '==', resolvedBranchId), limit(200));
          const wSnap = await getDocs(wq);
          next.waitlist = wSnap.docs.map((d) => normalizeDoc<WaitlistEntry>(d.id, d.data()));
        } catch {
          // Leave empty if missing
        }

        const cardPath = `centers/${centerId}/patientCards`;
        try {
          const pq = isSysAdmin
            ? query(collection(db, cardPath), limit(500))
            : query(collection(db, cardPath), where('branchId', '==', resolvedBranchId), limit(500));
          const cSnap = await getDocs(pq);
          next.patientCards = cSnap.docs.map((d) => normalizeDoc<PatientCard>(d.id, d.data()));
        } catch {
          // Leave empty if missing
        }

        const batchPath = `centers/${centerId}/cardBatches`;
        try {
          const bq = isSysAdmin
            ? query(collection(db, batchPath), limit(150))
            : query(collection(db, batchPath), where('branchId', '==', resolvedBranchId), limit(150));
          const bSnap = await getDocs(bq);
          next.cardBatches = bSnap.docs
            .map((d) => normalizeDoc<CardBatch>(d.id, d.data()))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        } catch {
          next.cardBatches = [];
        }

        try {
          const cntSnap = await getDoc(doc(db, `centers/${centerId}/counters`, 'membershipCards'));
          if (cntSnap.exists()) {
            const val = Number(cntSnap.data().nextSeq);
            if (Number.isInteger(val) && val >= 1) next.membershipCardNextSeq = val;
          }
        } catch {
          // Leave default seq = 1
        }

        // 7c. Packages & Sessions (Phase 2B — non-inventory staff)
        const loadBranchCol = async <T,>(colName: string, cap = 200): Promise<T[]> => {
          const p = `centers/${centerId}/${colName}`;
          try {
            const qRef = isSysAdmin
              ? query(collection(db, p), limit(cap))
              : query(collection(db, p), where('branchId', '==', resolvedBranchId), limit(cap));
            const snap = await getDocs(qRef);
            return snap.docs.map((d) => normalizeDoc<T>(d.id, d.data()));
          } catch {
            return [];
          }
        };

        try {
          const tplSnap = await getDocs(query(collection(db, `centers/${centerId}/packageTemplates`), limit(100)));
          next.packageTemplates = tplSnap.docs.map((d) => normalizeDoc<PackageTemplate>(d.id, d.data()));
        } catch {
          next.packageTemplates = [];
        }
        next.patientPackages = await loadBranchCol<PatientPackage>('patientPackages', 250);
        next.sessions = await loadBranchCol<SessionRecord>('sessions', 300);

        // 7d. Clinical Sub-Collections & Mounjaro (Phase 2B — medical roles only)
        if (roleMeta.canViewMedical) {
          next.visits = await loadBranchCol<ClinicalVisit>('visits', 250);
          next.labResults = await loadBranchCol<LabResult>('labResults', 250);
          next.measurements = await loadBranchCol<MeasurementRecord>('measurements', 250);
          next.dietPlans = await loadBranchCol<DietPlan>('dietPlans', 150);
          next.physioAssessments = await loadBranchCol<PhysioAssessment>('physioAssessments', 150);
          next.exercisePlans = await loadBranchCol<ExercisePlan>('exercisePlans', 150);
          next.prescriptions = await loadBranchCol<Prescription>('prescriptions', 150);
          next.injections = await loadBranchCol<InjectionRecord>('injections', 250);
        }
      }

      // 7e. Phase 2C: Finance, Cash Drawers, Coupons, Refunds, Expenses, HR & Commissions
      const loadFinBranchCol = async <T,>(colName: string, cap = 250): Promise<T[]> => {
        const p = `centers/${centerId}/${colName}`;
        try {
          const qRef = isSysAdmin
            ? query(collection(db, p), limit(cap))
            : query(collection(db, p), where('branchId', '==', resolvedBranchId), limit(cap));
          const snap = await getDocs(qRef);
          return snap.docs.map((d) => normalizeDoc<T>(d.id, d.data()));
        } catch {
          return [];
        }
      };

      if (roleMeta.canAccessFinance) {
        next.invoices = await loadFinBranchCol<Invoice>('invoices', 250);
        next.payments = await loadFinBranchCol<PaymentRecord>('payments', 300);
        next.installments = await loadFinBranchCol<InstallmentRecord>('installments', 300);
        next.cashDrawers = await loadFinBranchCol<CashDrawer>('cashDrawers', 150);
        next.patientLedger = await loadFinBranchCol<PatientLedgerEntry>('patientLedger', 400);
      }
      if (roleMeta.canAccessFinance || role === 'doctor') {
        try {
          const cpnSnap = await getDocs(query(collection(db, `centers/${centerId}/coupons`), limit(100)));
          next.coupons = cpnSnap.docs.map((d) => normalizeDoc<Coupon>(d.id, d.data()));
        } catch {
          next.coupons = [];
        }
      }
      if (roleMeta.canApproveFinance) {
        next.refunds = await loadFinBranchCol<RefundRecord>('refunds', 200);
        next.expenses = await loadFinBranchCol<ExpenseRecord>('expenses', 250);
        next.cashClosings = await loadFinBranchCol<CashClosing>('cashClosings', 120);
        next.commissions = await loadFinBranchCol<CommissionRecord>('commissions', 200);
      }
      // HR & ratings ops collections (all active staff can read own branch)
      next.shifts = await loadFinBranchCol<ShiftRecord>('shifts', 200);
      next.attendance = await loadFinBranchCol<AttendanceRecord>('attendance', 250);
      next.leaves = await loadFinBranchCol<LeaveRequest>('leaves', 150);
      next.ratings = await loadFinBranchCol<ServiceRating>('ratings', 300);
      next.messageLogs = await loadFinBranchCol<WhatsAppMessageLog>('messageLog', 350);

      // Services catalog (shared across center; fall back to the 8 seeded services if empty)
      try {
        const svcSnap = await getDocs(query(collection(db, `centers/${centerId}/services`), limit(200)));
        const loadedServices = svcSnap.docs.map((d) => normalizeDoc<ServiceItem>(d.id, d.data()));
        if (loadedServices.length > 0) {
          next.services = loadedServices;
        }
      } catch {
        // Keep INITIAL_SERVICES fallback
      }

      // 7f. Phase 2D: Inventory, Cold-Chain, Suppliers, Purchases, Transfers, Stock Counts, Devices & Maintenance
      try {
        const devSnap = await getDocs(query(collection(db, `centers/${centerId}/devices`), limit(150)));
        next.devices = devSnap.docs.map((d) => normalizeDoc<ClinicDevice>(d.id, d.data()));
      } catch {
        next.devices = [];
      }
      if (roleMeta.canAccessInventory || role === 'doctor' || role === 'specialist' || role === 'reception') {
        try {
          const itmSnap = await getDocs(query(collection(db, `centers/${centerId}/items`), limit(200)));
          next.stockItems = itmSnap.docs.map((d) => normalizeDoc<StockItem>(d.id, d.data()));
        } catch {
          next.stockItems = [];
        }
      }
      if (roleMeta.canAccessInventory || role === 'doctor') {
        next.stockBatches = await loadFinBranchCol<StockBatch>('stockBatches', 300);
        next.stockMovements = await loadFinBranchCol<StockMovement>('stockMovements', 300);
        next.fridgeLogs = await loadFinBranchCol<FridgeLog>('fridgeLogs', 200);
      }
      if (roleMeta.canAccessInventory) {
        try {
          const supSnap = await getDocs(query(collection(db, `centers/${centerId}/suppliers`), limit(150)));
          next.suppliers = supSnap.docs.map((d) => normalizeDoc<Supplier>(d.id, d.data()));
        } catch {
          next.suppliers = [];
        }
        next.purchases = await loadFinBranchCol<PurchaseOrder>('purchases', 200);
        next.stockCounts = await loadFinBranchCol<StockCount>('stockCounts', 200);
        next.maintenance = await loadFinBranchCol<DeviceMaintenance>('maintenance', 200);
        try {
          const trfCol = collection(db, `centers/${centerId}/transfers`);
          if (isSysAdmin) {
            const trfSnap = await getDocs(query(trfCol, limit(200)));
            next.transfers = trfSnap.docs.map((d) => normalizeDoc<StockTransfer>(d.id, d.data()));
          } else {
            const [outSnap, inSnap] = await Promise.all([
              getDocs(query(trfCol, where('fromBranchId', '==', resolvedBranchId), limit(100))),
              getDocs(query(trfCol, where('toBranchId', '==', resolvedBranchId), limit(100))),
            ]);
            const merged = new Map<string, StockTransfer>();
            [...outSnap.docs, ...inSnap.docs].forEach((d) => merged.set(d.id, normalizeDoc<StockTransfer>(d.id, d.data())));
            next.transfers = Array.from(merged.values());
          }
        } catch {
          next.transfers = [];
        }
      }

      // 8. Audit Log (management only)
      if (roleMeta.canViewAuditLog) {
        const audPath = `centers/${centerId}/auditLog`;
        try {
          const lq = isSysAdmin
            ? query(collection(db, audPath), limit(150))
            : query(collection(db, audPath), where('branchId', '==', resolvedBranchId), limit(150));
          const lSnap = await getDocs(lq);
          next.auditLog = lSnap.docs
            .map((d) => normalizeDoc<AuditLogEntry>(d.id, d.data()))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        } catch {
          // Leave empty if missing
        }
      }

      setState(next);
      setActiveBranchId(resolvedBranchId);
    },
    []
  );

  const ensureProductionCenterExists = useCallback(async (fbUser: User, centerId: string) => {
    try {
      const centerRef = doc(db, 'centers', centerId);
      const snap = await getDoc(centerRef);
      if (!snap.exists()) {
        await setDoc(centerRef, {
          name: 'عيادات روزا',
          environment: 'production',
          currency: 'EGP',
          timezone: 'Africa/Cairo',
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: fbUser.uid,
        });
      }
      const userRef = doc(db, `centers/${centerId}/users`, fbUser.uid);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) {
        await setDoc(userRef, {
          centerId,
          branchId: 'br-main',
          branchIds: ['br-main'],
          uid: fbUser.uid,
          fullName: fbUser.displayName || fbUser.email || 'مدير النظام',
          email: fbUser.email || '',
          phone: '',
          role: 'system_admin',
          specialty: 'إدارة النظام',
          licenseNo: '',
          twoFactorEnabled: true,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: fbUser.uid,
        });
      }
    } catch (error) {
      console.error('Bootstrap center check skipped:', error);
    }
  }, []);

  const hydrateProductionSession = useCallback(
    async (fbUser: User) => {
      if (inFlightHydrationRef.current?.uid === fbUser.uid) {
        return inFlightHydrationRef.current.promise;
      }
      const run = async () => {
        setRejectedAuthInfo(null);

      const emailLower = (fbUser.email || '').trim().toLowerCase();
      const isSyntheticStaffAuth = isStaffInternalEmail(emailLower);

      // Exempt email_verified ONLY for internal username@rosa.invalid staff accounts.
      // Real email / Google accounts MUST have email_verified === true.
      if (!fbUser.emailVerified && !isSyntheticStaffAuth) {
        setRejectedAuthInfo({
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName || '',
          emailVerified: false,
          reason: 'email_unverified',
        });
        await signOut(auth).catch(() => undefined);
        throw new Error(
          'البريد الإلكتروني غير مُوثَّق. يرجى توثيقه والمحاولة مرة أخرى.'
        );
      }

      const idToken = await fbUser.getIdToken();
      const resp = await fetch('/api/auth/session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        await signOut(auth).catch(() => undefined);
        throw new Error(body.error || 'تعذر التحقق من الهوية على الخادم.');
      }
      const data = (await resp.json()) as {
        uid: string;
        email: string;
        role: string;
        hasSystemAdminClaim: boolean;
        twoFactorRequired: boolean;
        twoFactorVerified: boolean;
      };

      let resolvedRole: Role = 'reception';
      let branchId = 'br-agami';
      let branchIds: string[] = ['br-agami'];
      let fullName = fbUser.displayName || fbUser.email || 'موظف عيادات روزا';
      let username: string | undefined = isSyntheticStaffAuth ? emailLower.split('@')[0] : undefined;
      let mustChangePassword = false;

      // Synthetic @rosa.invalid accounts can NEVER hold system_admin claim or /systemAdmins doc
      let isSystemAdmin = !isSyntheticStaffAuth && fbUser.emailVerified && data.hasSystemAdminClaim;
      let adminDocSnapshot: RejectedAuthInfo['adminDocSnapshot'] | undefined;
      let adminReadError: string | undefined;

      if (!isSystemAdmin && !isSyntheticStaffAuth && fbUser.emailVerified) {
        // Free-tier alternative to custom claims: Console-only /systemAdmins/{uid} doc (zero client writes)
        try {
          const adminSnap = await getDoc(doc(db, 'systemAdmins', fbUser.uid));
          if (adminSnap.exists()) {
            const ad = adminSnap.data() as { isActive?: unknown; role?: unknown };
            if (ad.isActive === true && ad.role === 'system_admin') {
              isSystemAdmin = true;
            } else {
              adminDocSnapshot = {
                roleValue: ad.role === undefined ? 'غير موجود' : JSON.stringify(ad.role),
                roleType: typeof ad.role,
                isActiveValue: ad.isActive === undefined ? 'غير موجود' : JSON.stringify(ad.isActive),
                isActiveType: typeof ad.isActive,
              };
            }
          }
        } catch (err) {
          isSystemAdmin = false;
          adminReadError = err instanceof Error ? err.message : String(err);
          console.error('Failed reading systemAdmins doc:', err);
        }
      }

      if (isSystemAdmin) {
        resolvedRole = 'system_admin';
        await ensureProductionCenterExists(fbUser, PROD_CENTER_ID);
      } else {
        // Authoritative staff role read directly from Firestore (enforced by firestore.rules)
        let staffSnap;
        try {
          staffSnap = await getDoc(doc(db, `centers/${PROD_CENTER_ID}/users`, fbUser.uid));
        } catch (err) {
          const detail = err instanceof Error ? err.message : adminReadError || String(err);
          setRejectedAuthInfo({
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || '',
            emailVerified: fbUser.emailVerified,
            reason: 'permission_error',
            detail,
          });
          await signOut(auth).catch(() => undefined);
          throw new Error(
            'تعذر قراءة صلاحيات هذا الحساب من Firestore. تأكد من نشر قواعد الأمان واتصال الإنترنت.'
          );
        }

        if (!staffSnap.exists()) {
          if (adminDocSnapshot) {
            setRejectedAuthInfo({
              uid: fbUser.uid,
              email: fbUser.email || '',
              displayName: fbUser.displayName || '',
              emailVerified: fbUser.emailVerified,
              reason: 'invalid_admin_doc',
              adminDocSnapshot,
            });
            await signOut(auth).catch(() => undefined);
            throw new Error(
              `تم العثور على وثيقة systemAdmins/${fbUser.uid} لكن قيم أو أنواع الحقول غير مطابقة للشروط الأمنية.`
            );
          }

          setRejectedAuthInfo({
            uid: fbUser.uid,
            email: isSyntheticStaffAuth ? username || '' : fbUser.email || '',
            displayName: fbUser.displayName || '',
            emailVerified: fbUser.emailVerified,
            reason: 'not_registered',
            detail: adminReadError,
          });
          await signOut(auth).catch(() => undefined);
          throw new Error(
            'هذا الحساب غير مفعّل بعد داخل عيادات روزا. تواصل مع الإدارة لإنشاء ملف الموظف الخاص بك.'
          );
        }

        const staffDoc = staffSnap.data() as StaffUser;
        if (!staffDoc.isActive) {
          setRejectedAuthInfo({
            uid: fbUser.uid,
            email: staffDoc.username || fbUser.email || '',
            displayName: staffDoc.fullName || fbUser.displayName || '',
            emailVerified: fbUser.emailVerified,
            reason: 'inactive',
          });
          await signOut(auth).catch(() => undefined);
          throw new Error('تم إيقاف هذا الحساب من قِبل الإدارة.');
        }
        resolvedRole = staffDoc.role;
        branchId = staffDoc.branchId;
        branchIds = staffDoc.branchIds?.length ? staffDoc.branchIds : [staffDoc.branchId];
        fullName = staffDoc.fullName || fullName;
        username = staffDoc.username || username;
        mustChangePassword = staffDoc.mustChangePassword === true;
      }

      const twoFactorRequired = false;
      setRejectedAuthInfo(null);
      setSession({
        uid: fbUser.uid,
        fullName,
        email: fbUser.email || '',
        username,
        role: resolvedRole,
        branchId,
        branchIds,
        centerId: PROD_CENTER_ID,
        environment: 'production',
        mustChangePassword,
        twoFactorRequired,
        twoFactorVerified: true,
        idToken,
      });

      // Block loading clinic data until the employee sets their personal password on first login
      if (!mustChangePassword) {
        await loadProductionCenter(PROD_CENTER_ID, resolvedRole, branchId, fbUser.uid);
      }
      };

      const promise = run().finally(() => {
        if (inFlightHydrationRef.current?.promise === promise) {
          inFlightHydrationRef.current = null;
        }
      });
      inFlightHydrationRef.current = { uid: fbUser.uid, promise };
      return promise;
    },
    [ensureProductionCenterExists, loadProductionCenter]
  );

  // Restore production Firebase Auth session on page refresh!
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuthReady(true);
        return;
      }
      try {
        await hydrateProductionSession(fbUser);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'تعذر استعادة الجلسة.';
        showToast(msg, 'error');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [hydrateProductionSession, showToast]);

  // Real-time 1-doc watch: if an admin deactivates this staff member, sign them out immediately.
  useEffect(() => {
    if (!session || session.environment !== 'production' || session.role === 'system_admin') {
      return;
    }
    const staffRef = doc(db, `centers/${session.centerId}/users`, session.uid);
    const unsub = onSnapshot(
      staffRef,
      (snap) => {
        if (!snap.exists()) {
          setRejectedAuthInfo({
            uid: session.uid,
            email: session.username || session.email,
            displayName: session.fullName,
            emailVerified: true,
            reason: 'inactive',
          });
          setSession(null);
          void signOut(auth).catch(() => undefined);
          showToast('تم إيقاف هذا الحساب من قِبل الإدارة.', 'error');
          return;
        }
        const data = snap.data() as Partial<StaffUser>;
        if (data.isActive === false) {
          setRejectedAuthInfo({
            uid: session.uid,
            email: data.username || session.username || session.email,
            displayName: data.fullName || session.fullName,
            emailVerified: true,
            reason: 'inactive',
          });
          setSession(null);
          void signOut(auth).catch(() => undefined);
          showToast('تم إيقاف هذا الحساب من قِبل الإدارة.', 'error');
          return;
        }
        if (typeof data.mustChangePassword === 'boolean' && data.mustChangePassword !== session.mustChangePassword) {
          setSession((prev) =>
            prev && prev.uid === session.uid
              ? { ...prev, mustChangePassword: data.mustChangePassword }
              : prev
          );
        }
      },
      () => {
        // Permission errors happen immediately upon deactivation as well — force re-auth cleanly.
        setSession(null);
        void signOut(auth).catch(() => undefined);
        showToast('انتهت صلاحية الجلسة أو تم إيقاف الحساب.', 'error');
      }
    );
    return () => unsub();
  }, [session?.uid, session?.centerId, session?.environment, session?.role, session?.mustChangePassword, session?.username, session?.email, session?.fullName, showToast]);

  const appendAudit = useCallback(
    async (action: string, entityType: string, entityId: string, summary: string, branchId?: string) => {
      if (!session) return;
      const entry: AuditLogEntry = {
        id: makeId('aud'),
        centerId: session.centerId,
        branchId: branchId || activeBranchId,
        actorUid: session.uid,
        actorName: session.fullName,
        actorRole: session.role,
        action,
        entityType,
        entityId,
        summary,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        auditLog: [entry, ...prev.auditLog].slice(0, 250),
      }));

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/auditLog`;
        try {
          await setDoc(doc(db, path, entry.id), {
            centerId: entry.centerId,
            branchId: entry.branchId,
            actorUid: auth.currentUser.uid,
            actorName: entry.actorName,
            actorRole: entry.actorRole,
            action: entry.action,
            entityType: entry.entityType,
            entityId: entry.entityId,
            summary: entry.summary,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          console.error('Audit log write failed:', err);
        }
      }
    },
    [session, activeBranchId]
  );

  // Accessible branches honoring branch isolation
  const accessibleBranches = useMemo(() => {
    if (!session) return state.branches;
    if (session.role === 'system_admin' || !state.settings.enforceBranchIsolation) {
      return state.branches;
    }
    return state.branches.filter(
      (b) => b.id === session.branchId || session.branchIds.includes(b.id)
    );
  }, [state.branches, session, state.settings.enforceBranchIsolation]);

  useEffect(() => {
    if (accessibleBranches.length > 0 && !accessibleBranches.some((b) => b.id === activeBranchId)) {
      setActiveBranchId(accessibleBranches[0].id);
    }
  }, [accessibleBranches, activeBranchId]);

  const loginSandbox = useCallback(
    (role: Role) => {
      setRejectedAuthInfo(null);
      const seedData = loadSandboxState();
      setState(seedData);
      const seed = seedData.staff.find((s) => s.role === role) || seedData.staff[0];
      const twoFactorRequired = false;
      const newSession: AuthSession = {
        uid: seed.id,
        fullName: seed.fullName,
        email: seed.email,
        role,
        branchId: seed.branchId,
        branchIds: seed.branchIds?.length ? seed.branchIds : [seed.branchId],
        centerId: SANDBOX_CENTER_ID,
        environment: 'sandbox',
        twoFactorRequired,
        twoFactorVerified: true,
      };
      setSession(newSession);
      setActiveBranchId(seed.branchId);
      showToast(`تم الدخول في البيئة التجريبية بصلاحية ${getRoleMeta(role).label}`, 'info');
    },
    [showToast]
  );

  const loginWithGoogle = useCallback(async () => {
    setRejectedAuthInfo(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      await hydrateProductionSession(result.user);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      const msg =
        code === 'auth/network-request-failed'
          ? 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.'
          : err instanceof Error
            ? err.message
            : 'تعذر تسجيل الدخول بحساب Google';
      showToast(msg, 'error');
    }
  }, [hydrateProductionSession, showToast]);

  const loginWithEmailPassword = useCallback(
    async (
      identifier: string,
      password: string
    ): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }> => {
      setRejectedAuthInfo(null);
      const resolved = resolveLoginIdentifier(identifier);
      if (resolved.isUsername && (!resolved.username || !USERNAME_REGEX.test(resolved.username))) {
        const msg = 'اسم المستخدم غير صالح (3 إلى 32 حرفاً إنجليزياً أو أرقاماً أو _ أو -).';
        showToast(msg, 'error');
        return { ok: false, errorCode: 'auth/invalid-username', errorMessage: msg };
      }
      try {
        const result = await signInWithEmailAndPassword(auth, resolved.email, password);
        await hydrateProductionSession(result.user);
        return { ok: true };
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code)
            : '';
        let msg: string;
        switch (code) {
          case 'auth/invalid-credential':
          case 'auth/user-not-found':
          case 'auth/wrong-password':
            msg = resolved.isUsername
              ? 'اسم المستخدم أو كلمة السر غير صحيحة.'
              : 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
            break;
          case 'auth/invalid-email':
            msg = resolved.isUsername ? 'صيغة اسم المستخدم غير صحيحة.' : 'صيغة البريد الإلكتروني غير صحيحة.';
            break;
          case 'auth/user-disabled':
            msg = 'تم إيقاف هذا الحساب. تواصل مع إدارة العيادة.';
            break;
          case 'auth/too-many-requests':
            msg = 'تم تجاوز عدد المحاولات المسموح به. انتظر قليلاً ثم أعد المحاولة.';
            break;
          case 'auth/operation-not-allowed':
            msg =
              'الدخول باسم المستخدم وكلمة السر غير مفعّل بعد في إعدادات Firebase. يرجى تفعيله من وحدة التحكم.';
            break;
          case 'auth/network-request-failed':
            msg = 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.';
            break;
          default:
            msg =
              err instanceof Error
                ? err.message
                : 'تعذر تسجيل الدخول. يرجى المحاولة مرة أخرى.';
            break;
        }
        showToast(msg, 'error');
        return { ok: false, errorCode: code, errorMessage: msg };
      }
    },
    [hydrateProductionSession, showToast]
  );

  const requestPasswordReset = useCallback(
    async (identifier: string): Promise<{ ok: boolean; message: string }> => {
      const resolved = resolveLoginIdentifier(identifier);
      if (resolved.isUsername) {
        const message =
          'حسابات الموظفين باسم المستخدم ليس لها بريد إلكتروني للاستعادة الذاتية. يرجى التواصل مع مدير العيادة.';
        showToast(message, 'info');
        return { ok: false, message };
      }
      try {
        await sendPasswordResetEmail(auth, resolved.email);
        const message =
          'إذا كان هذا البريد مسجلاً لدينا، فسيصلك رابط إعادة تعيين كلمة المرور خلال دقائق.';
        showToast(message, 'success');
        return { ok: true, message };
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code)
            : '';
        if (code === 'auth/user-not-found') {
          const message =
            'إذا كان هذا البريد مسجلاً لدينا، فسيصلك رابط إعادة تعيين كلمة المرور خلال دقائق.';
          showToast(message, 'success');
          return { ok: true, message };
        }
        const message =
          code === 'auth/invalid-email'
            ? 'صيغة البريد الإلكتروني غير صحيحة.'
            : code === 'auth/too-many-requests'
              ? 'تم إرسال عدة طلبات مؤخراً. يرجى الانتظار قليلاً.'
              : code === 'auth/operation-not-allowed'
                ? 'استعادة كلمة المرور عبر البريد غير مفعّلة لهذا المشروع حالياً.'
                : 'تعذر إرسال رابط إعادة التعيين حالياً. يرجى المحاولة لاحقاً.';
        showToast(message, 'error');
        return { ok: false, message };
      }
    },
    [showToast]
  );

  const completeFirstPasswordChange = useCallback(
    async (
      newPassword: string
    ): Promise<{ ok: boolean; errorCode?: string; errorMessage?: string }> => {
      if (!session) {
        return { ok: false, errorMessage: 'لا توجد جلسة نشطة.' };
      }
      if (newPassword.length < 8) {
        return { ok: false, errorMessage: 'كلمة السر الجديدة يجب ألا تقل عن 8 أحرف.' };
      }
      const now = new Date().toISOString();

      if (session.environment === 'sandbox') {
        setState((prev) => ({
          ...prev,
          staff: prev.staff.map((s) =>
            s.id === session.uid
              ? { ...s, mustChangePassword: false, passwordChangedAt: now, updatedAt: now }
              : s
          ),
        }));
        setSession((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
        showToast('تم تحديث كلمة السر بنجاح.', 'success');
        return { ok: true };
      }

      const currentUser = auth.currentUser;
      if (!currentUser) {
        return { ok: false, errorMessage: 'انتهت جلسة الدخول. يرجى تسجيل الدخول مرة أخرى.' };
      }

      try {
        await updatePassword(currentUser, newPassword);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code)
            : '';
        const msg =
          code === 'auth/requires-recent-login'
            ? 'لأسباب أمنية يرجى تسجيل الخروج ثم الدخول بكلمة السر المؤقتة وإعادة المحاولة.'
            : code === 'auth/weak-password'
              ? 'كلمة السر الجديدة ضعيفة جداً. اختر كلمة سر أقوى (8 أحرف على الأقل).'
              : code === 'auth/network-request-failed'
                ? 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.'
                : 'تعذر تحديث كلمة السر. حاول مرة أخرى.';
        return { ok: false, errorCode: code, errorMessage: msg };
      }

      try {
        await updateDoc(doc(db, `centers/${session.centerId}/users`, session.uid), {
          mustChangePassword: false,
          passwordChangedAt: now,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Failed clearing mustChangePassword flag:', err);
        return {
          ok: false,
          errorMessage: 'تم تغيير كلمة السر لكن تعذر تحديث حالة الحساب. يرجى تسجيل الدخول من جديد.',
        };
      }

      setSession((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
      await loadProductionCenter(session.centerId, session.role, session.branchId, session.uid);
      showToast('تم تعيين كلمة السر الجديدة بنجاح.', 'success');
      return { ok: true };
    },
    [session, loadProductionCenter, showToast]
  );

  const markTwoFactorVerified = useCallback(
    (verifiedToken: string) => {
      setSession((prev) => {
        if (!prev) return prev;
        return { ...prev, twoFactorVerified: true, twoFactorToken: verifiedToken };
      });
      showToast('تم التحقق بخطوتين بنجاح', 'success');
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    if (session) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session.idToken) headers.Authorization = `Bearer ${session.idToken}`;
      await fetch('/api/auth/2fa/logout', {
        method: 'POST',
        headers,
        body: JSON.stringify({ uid: session.uid, environment: session.environment }),
      }).catch(() => undefined);
    }
    if (session?.environment === 'production') {
      await signOut(auth).catch(() => undefined);
    }
    setSession(null);
  }, [session]);

  // ---------- Branches ----------
  const saveBranch = useCallback(
    async (
      data: Omit<Branch, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      id?: string
    ) => {
      if (!session) return;
      const now = new Date().toISOString();
      const targetId = id || makeId('br');

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/branches`;
        try {
          if (id) {
            await updateDoc(doc(db, path, targetId), {
              ...sanitizeForFirestore(data as unknown as Record<string, unknown>),
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, path, targetId), {
              ...sanitizeForFirestore(data as unknown as Record<string, unknown>),
              centerId: session.centerId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          }
        } catch (error) {
          showToast('تعذر حفظ الفرع في قاعدة البيانات', 'error');
          handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, `${path}/${targetId}`);
        }
      }

      if (id) {
        setState((prev) => ({
          ...prev,
          branches: prev.branches.map((b) =>
            b.id === id ? { ...b, ...data, updatedAt: now } : b
          ),
        }));
        await appendAudit('branch.update', 'branches', targetId, `تحديث بيانات ${data.name}`, targetId);
        showToast('تم تحديث بيانات الفرع');
      } else {
        const record: Branch = {
          ...data,
          id: targetId,
          centerId: session.centerId,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        setState((prev) => ({ ...prev, branches: [...prev.branches, record] }));
        setActiveBranchId((prev) => (prev === 'br-main' || !prev ? targetId : prev));
        await appendAudit('branch.create', 'branches', targetId, `إضافة فرع جديد: ${data.name}`, targetId);
        showToast('تمت إضافة الفرع بنجاح');
      }
    },
    [session, appendAudit, showToast]
  );

  // ---------- Staff ----------
  const saveStaff = useCallback(
    async (
      data: Omit<StaffUser, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      id?: string
    ) => {
      if (!session) return;
      const now = new Date().toISOString();
      const targetId = id || data.uid || makeId('stf');
      const branchIds = data.branchIds?.length ? data.branchIds : [data.branchId];

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/users`;
        try {
          const clean = sanitizeForFirestore({ ...data, branchIds } as unknown as Record<string, unknown>);
          if (id) {
            await updateDoc(doc(db, path, targetId), { ...clean, updatedAt: serverTimestamp() });
          } else {
            await setDoc(doc(db, path, targetId), {
              ...clean,
              centerId: session.centerId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          }
        } catch (error) {
          showToast('تعذر حفظ الموظف في قاعدة البيانات', 'error');
          handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, `${path}/${targetId}`);
        }
      }

      if (id) {
        setState((prev) => ({
          ...prev,
          staff: prev.staff.map((s) => (s.id === id ? { ...s, ...data, branchIds, updatedAt: now } : s)),
        }));
        await appendAudit('staff.update', 'users', targetId, `تحديث حساب الموظف ${data.fullName} (${getRoleMeta(data.role).label})`, data.branchId);
        showToast('تم تحديث بيانات الموظف');
      } else {
        const record: StaffUser = {
          ...data,
          id: targetId,
          centerId: session.centerId,
          branchIds,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        setState((prev) => ({ ...prev, staff: [record, ...prev.staff] }));
        await appendAudit('staff.create', 'users', targetId, `إضافة موظف جديد: ${data.fullName} (${getRoleMeta(data.role).label})`, data.branchId);
        showToast('تمت إضافة الموظف بنجاح');
      }
    },
    [session, appendAudit, showToast]
  );

  const createStaffAccount = useCallback(
    async (payload: {
      fullName: string;
      username: string;
      tempPassword: string;
      role: Role;
      branchId: string;
      phone: string;
      specialty: string;
      licenseNo: string;
    }): Promise<{ ok: boolean; errorMessage?: string }> => {
      if (!session) {
        return { ok: false, errorMessage: 'لا توجد جلسة نشطة.' };
      }
      if (!getRoleMeta(session.role).canManageStaff) {
        return { ok: false, errorMessage: 'ليس لديك صلاحية إنشاء حسابات الموظفين.' };
      }

      const username = normalizeUsername(payload.username);
      if (!USERNAME_REGEX.test(username)) {
        return {
          ok: false,
          errorMessage: 'اسم المستخدم يجب أن يكون 3 إلى 32 حرفاً إنجليزياً صغيراً أو أرقاماً أو _ أو - دون مسافات.',
        };
      }
      if (payload.tempPassword.length < 8) {
        return { ok: false, errorMessage: 'كلمة السر المؤقتة يجب ألا تقل عن 8 أحرف.' };
      }

      // Enforce system_admin / branch_manager rules client-side too (enforced strictly in firestore.rules)
      if (payload.role === 'system_admin') {
        return {
          ok: false,
          errorMessage: 'دور مدير النظام لا يُنشأ باسم مستخدم؛ يتطلب بريداً إلكترونياً موثقاً.',
        };
      }
      if (session.role === 'branch_manager') {
        if (payload.role === 'branch_manager') {
          return { ok: false, errorMessage: 'مدير الفرع لا يمكنه إنشاء مدير نظام أو مدير فرع آخر.' };
        }
        if (payload.branchId !== session.branchId && !session.branchIds.includes(payload.branchId)) {
          return { ok: false, errorMessage: 'مدير الفرع يمكنه إضافة موظفين لفرعه فقط.' };
        }
      }

      const internalEmail = usernameToInternalEmail(username);
      const now = new Date().toISOString();
      const targetBranchId = session.role === 'branch_manager' ? session.branchId : payload.branchId;

      if (session.environment === 'sandbox') {
        if (state.staff.some((s) => (s.username || '').toLowerCase() === username || s.email.toLowerCase() === internalEmail)) {
          return { ok: false, errorMessage: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' };
        }
        const record: StaffUser = {
          id: makeId('stf'),
          centerId: session.centerId,
          branchId: targetBranchId,
          branchIds: [targetBranchId],
          username,
          fullName: payload.fullName.trim(),
          email: internalEmail,
          phone: payload.phone.trim(),
          role: payload.role,
          specialty: payload.specialty.trim(),
          licenseNo: payload.licenseNo.trim(),
          twoFactorEnabled: false,
          mustChangePassword: true,
          isActive: true,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        setState((prev) => ({ ...prev, staff: [record, ...prev.staff] }));
        await appendAudit(
          'staff.create',
          'users',
          record.id,
          `إنشاء حساب موظف (@${username}): ${record.fullName} (${getRoleMeta(record.role).label})`,
          targetBranchId
        );
        showToast('تم إنشاء حساب الموظف بنجاح (سيُطلب منه تغيير كلمة السر عند أول دخول).', 'success');
        return { ok: true };
      }

      if (!auth.currentUser) {
        return { ok: false, errorMessage: 'يرجى تسجيل الدخول أولاً.' };
      }

      // 1. Pre-check unique username lock doc before calling Auth
      const usernameLockRef = doc(db, `centers/${session.centerId}/usernames`, username);
      try {
        const existingLock = await getDoc(usernameLockRef);
        if (existingLock.exists()) {
          return { ok: false, errorMessage: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' };
        }
      } catch (err) {
        console.error('Username availability check failed:', err);
        return { ok: false, errorMessage: 'تعذر التحقق من توفر اسم المستخدم حالياً.' };
      }

      // 2. Create Auth user using a throwaway secondary Firebase App so manager stays signed in
      let createdAuth: Awaited<ReturnType<typeof createSecondaryStaffAuthUser>>;
      try {
        createdAuth = await createSecondaryStaffAuthUser(internalEmail, payload.tempPassword);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code)
            : '';
        if (code === 'auth/email-already-in-use') {
          return { ok: false, errorMessage: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.' };
        }
        if (code === 'auth/weak-password') {
          return { ok: false, errorMessage: 'كلمة السر المؤقتة ضعيفة. اختر 8 أحرف على الأقل.' };
        }
        if (code === 'auth/operation-not-allowed') {
          return {
            ok: false,
            errorMessage: 'يرجى تفعيل الدخول بالبريد وكلمة السر من لوحة Firebase أولاً.',
          };
        }
        if (code === 'auth/network-request-failed') {
          return { ok: false, errorMessage: 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.' };
        }
        return { ok: false, errorMessage: 'تعذر إنشاء حساب الدخول للموظف.' };
      }

      // 3. Atomically write /users/{uid} and /usernames/{username} using the manager's primary session
      const newUid = createdAuth.uid;
      const userDocRef = doc(db, `centers/${session.centerId}/users`, newUid);
      try {
        const batch = writeBatch(db);
        batch.set(userDocRef, {
          centerId: session.centerId,
          branchId: targetBranchId,
          branchIds: [targetBranchId],
          uid: newUid,
          username,
          fullName: payload.fullName.trim(),
          email: internalEmail,
          phone: payload.phone.trim(),
          role: payload.role,
          specialty: payload.specialty.trim(),
          licenseNo: payload.licenseNo.trim(),
          twoFactorEnabled: false,
          mustChangePassword: true,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
        batch.set(usernameLockRef, {
          centerId: session.centerId,
          branchId: targetBranchId,
          uid: newUid,
          username,
          createdAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
        await batch.commit();
      } catch (err) {
        // Roll back the orphaned secondary Auth user if Firestore batch failed
        await createdAuth.rollback();
        console.error('Failed committing staff user + username lock batch:', err);
        const msg =
          err instanceof Error && err.message.includes('already-exists')
            ? 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.'
            : 'تعذر حفظ بيانات الموظف أو حجز اسم المستخدم (تحقق من الصلاحيات).';
        return { ok: false, errorMessage: msg };
      } finally {
        await createdAuth.dispose();
      }

      const record: StaffUser = {
        id: newUid,
        centerId: session.centerId,
        branchId: targetBranchId,
        branchIds: [targetBranchId],
        uid: newUid,
        username,
        fullName: payload.fullName.trim(),
        email: internalEmail,
        phone: payload.phone.trim(),
        role: payload.role,
        specialty: payload.specialty.trim(),
        licenseNo: payload.licenseNo.trim(),
        twoFactorEnabled: false,
        mustChangePassword: true,
        isActive: true,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      setState((prev) => ({ ...prev, staff: [record, ...prev.staff] }));
      await appendAudit(
        'staff.create',
        'users',
        newUid,
        `إنشاء حساب موظف (@${username}): ${record.fullName} (${getRoleMeta(record.role).label})`,
        targetBranchId
      );
      showToast('تم إنشاء حساب الموظف بنجاح. سيُطلب منه تغيير كلمة السر في أول دخول.', 'success');
      return { ok: true };
    },
    [session, state.staff, appendAudit, showToast]
  );

  const toggleStaffActive = useCallback(
    async (
      staffId: string,
      nextActive: boolean
    ): Promise<{ ok: boolean; errorMessage?: string }> => {
      if (!session) return { ok: false, errorMessage: 'لا توجد جلسة نشطة.' };
      if (staffId === session.uid) {
        return { ok: false, errorMessage: 'لا يمكن إيقاف أو تعديل حالة حسابك الحالي.' };
      }
      const target = state.staff.find((s) => s.id === staffId);
      if (!target) return { ok: false, errorMessage: 'لم يتم العثور على سجل الموظف.' };
      if (session.role === 'branch_manager') {
        if (target.role === 'system_admin' || target.role === 'branch_manager') {
          return { ok: false, errorMessage: 'ليس لديك صلاحية تعديل هذا الحساب.' };
        }
        if (target.branchId !== session.branchId && !session.branchIds.includes(target.branchId)) {
          return { ok: false, errorMessage: 'ليس لديك صلاحية تعديل موظف في فرع آخر.' };
        }
      }

      const now = new Date().toISOString();
      if (session.environment === 'production' && auth.currentUser) {
        try {
          await updateDoc(doc(db, `centers/${session.centerId}/users`, staffId), {
            isActive: nextActive,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.error('Failed toggling staff active status:', err);
          return { ok: false, errorMessage: 'تعذر تحديث حالة الحساب.' };
        }
      }

      setState((prev) => ({
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId ? { ...s, isActive: nextActive, updatedAt: now } : s
        ),
      }));
      await appendAudit(
        nextActive ? 'staff.activate' : 'staff.deactivate',
        'users',
        staffId,
        `${nextActive ? 'إعادة تفعيل' : 'إيقاف'} حساب الموظف ${target.fullName}`,
        target.branchId
      );
      showToast(nextActive ? 'تمت إعادة تفعيل الحساب.' : 'تم إيقاف الحساب ومنع دخوله فوراً.', 'success');
      return { ok: true };
    },
    [session, state.staff, appendAudit, showToast]
  );

  // ---------- Patients ----------
  const activePatients = useMemo(
    () => state.patients.filter((p) => p.status === 'active'),
    [state.patients]
  );

  const duplicateGroups = useMemo<DuplicateGroup[]>(() => {
    const groups: DuplicateGroup[] = [];
    const seenIds = new Set<string>();
    const active = state.patients.filter((p) => p.status === 'active');

    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      if (seenIds.has(a.id)) continue;
      const matches: Patient[] = [a];
      let reason = '';
      const normA = normalizeArabicName(a.fullName);

      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        if (seenIds.has(b.id)) continue;
        const normB = normalizeArabicName(b.fullName);
        if (a.phone && a.phone === b.phone) {
          matches.push(b);
          reason = 'تطابق رقم الموبايل';
        } else if (normA && normA === normB) {
          matches.push(b);
          reason = 'تطابق الاسم الكامل';
        }
      }

      if (matches.length > 1) {
        matches.forEach((m) => seenIds.add(m.id));
        groups.push({ key: a.id, reason, patients: matches });
      }
    }
    return groups;
  }, [state.patients]);

  const savePatient = useCallback(
    async (
      data: Omit<
        Patient,
        | 'id'
        | 'centerId'
        | 'fileNo'
        | 'status'
        | 'hasActiveContraindication'
        | 'hasSignedPrivacyConsent'
        | 'createdAt'
        | 'updatedAt'
        | 'createdBy'
      >,
      id?: string,
      linkCardTokenOrNumber?: string
    ): Promise<Patient> => {
      const now = new Date().toISOString();
      const phone = normalizeEgyptPhone(data.phone);
      const centerId = session?.centerId || SANDBOX_CENTER_ID;
      const actorUid = session?.uid || 'system';
      const actorName = session?.fullName || 'النظام';

      if (id) {
        if (session?.environment === 'production' && auth.currentUser) {
          const path = `centers/${centerId}/patients`;
          try {
            const safePatch = sanitizeForFirestore({ ...data, phone } as unknown as Record<string, unknown>);
            delete safePatch.walletBalancePiasters;
            delete safePatch.lastLedgerEntryId;
            await updateDoc(doc(db, path, id), {
              ...safePatch,
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            showToast('تعذر تحديث بيانات المريض في Firestore', 'error');
            handleFirestoreError(error, OperationType.UPDATE, `${path}/${id}`);
          }
        }
        let updated!: Patient;
        setState((prev) => ({
          ...prev,
          patients: prev.patients.map((p) => {
            if (p.id !== id) return p;
            updated = {
              ...p,
              ...data,
              phone,
              walletBalancePiasters: p.walletBalancePiasters ?? 0,
              lastLedgerEntryId: p.lastLedgerEntryId,
              updatedAt: now,
            };
            return updated;
          }),
        }));
        await appendAudit('patient.update', 'patients', id, `تحديث البيانات الأساسية للمريض ${data.fullName}`, data.branchId);
        showToast('تم حفظ بيانات المريض');
        return updated;
      }

      const rawCardInput = (linkCardTokenOrNumber || '').trim();
      const localCard = rawCardInput
        ? state.patientCards.find(
            (c) =>
              c.token === rawCardInput ||
              (c.cardNumber && c.cardNumber.toUpperCase() === rawCardInput.toUpperCase())
          )
        : undefined;

      if (rawCardInput) {
        if (!localCard) {
          throw new Error('كارت العضوية غير موجود. تحقق من الرقم أو رمز QR.');
        }
        if (localCard.status !== 'available' || localCard.patientId !== '') {
          throw new Error(
            localCard.status === 'cancelled' || localCard.status === 'revoked'
              ? 'هذا الكارت ملغى ولا يمكن ربطه.'
              : 'هذا الكارت مربوط بمريض آخر بالفعل.'
          );
        }
        if (localCard.branchId !== data.branchId) {
          throw new Error('هذا الكارت مخصص لفرع آخر.');
        }
      }

      const nextNo = 1001 + state.patients.length;
      const newPatient: Patient = {
        ...data,
        id: makeId('pt'),
        centerId,
        fileNo: `RS-${nextNo}`,
        phone,
        status: 'active',
        walletBalancePiasters: 0,
        hasActiveContraindication: false,
        hasSignedPrivacyConsent: false,
        createdAt: now,
        updatedAt: now,
        createdBy: actorUid,
      };

      if (session?.environment === 'production' && auth.currentUser) {
        const ptRef = doc(db, `centers/${centerId}/patients`, newPatient.id);
        const safeNewPatient = sanitizeForFirestore(newPatient as unknown as Record<string, unknown>);
        delete safeNewPatient.lastLedgerEntryId;

        if (localCard) {
          const cardRef = doc(db, `centers/${centerId}/patientCards`, localCard.id);
          try {
            await runTransaction(db, async (tx) => {
              const cardSnap = await tx.get(cardRef);
              if (!cardSnap.exists()) {
                throw new Error('كارت العضوية غير موجود في قاعدة البيانات.');
              }
              const liveCard = cardSnap.data();
              if (liveCard.status !== 'available' || (liveCard.patientId || '') !== '') {
                throw new Error('لا يمكن ربط هذا الكارت لأنه لم يعد متاحاً.');
              }
              if (liveCard.branchId !== newPatient.branchId) {
                throw new Error('الكارت تابع لفرع مختلف عن فرع المريض.');
              }
              tx.set(ptRef, {
                ...safeNewPatient,
                walletBalancePiasters: 0,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                createdBy: auth.currentUser!.uid,
              });
              tx.update(cardRef, {
                status: 'linked',
                patientId: newPatient.id,
                patientName: newPatient.fullName,
                fileNo: newPatient.fileNo,
                linkedAt: now,
                linkedBy: actorName,
                updatedAt: serverTimestamp(),
              });
            });
          } catch (error) {
            showToast(error instanceof Error ? error.message : 'تعذر تسجيل المريض وربط الكارت.', 'error');
            throw error;
          }
        } else {
          try {
            await setDoc(ptRef, {
              ...safeNewPatient,
              walletBalancePiasters: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          } catch (error) {
            showToast('تعذر حفظ المريض في Firestore', 'error');
            handleFirestoreError(error, OperationType.CREATE, `centers/${centerId}/patients/${newPatient.id}`);
          }
        }
      }

      setState((prev) => ({
        ...prev,
        patients: [newPatient, ...prev.patients],
        patientCards: localCard
          ? prev.patientCards.map((c) =>
              c.id === localCard.id
                ? {
                    ...c,
                    status: 'linked' as const,
                    patientId: newPatient.id,
                    patientName: newPatient.fullName,
                    fileNo: newPatient.fileNo,
                    linkedAt: now,
                    linkedBy: actorName,
                    updatedAt: now,
                  }
                : c
            )
          : prev.patientCards,
      }));
      await appendAudit(
        'patient.create',
        'patients',
        newPatient.id,
        localCard
          ? `تسجيل مريض جديد: ${newPatient.fullName} (${newPatient.fileNo}) وربط كارت ${localCard.cardNumber || localCard.id}`
          : `تسجيل مريض جديد: ${newPatient.fullName} (${newPatient.fileNo})`,
        newPatient.branchId
      );
      showToast(
        localCard
          ? `تم تسجيل المريض (${newPatient.fileNo}) وربط الكارت ${localCard.cardNumber || ''}`
          : `تم تسجيل المريض برقم ملف ${newPatient.fileNo}`
      );
      return newPatient;
    },
    [session, state.patients.length, state.patientCards, appendAudit, showToast]
  );

  const mergePatients = useCallback(
    async (primaryId: string, duplicateId: string) => {
      if (primaryId === duplicateId || !session) return;
      const now = new Date().toISOString();
      const primary = state.patients.find((p) => p.id === primaryId);
      const duplicate = state.patients.find((p) => p.id === duplicateId);
      if (!primary || !duplicate) return;

      const pMed = state.medicalProfiles[primaryId];
      const dMed = state.medicalProfiles[duplicateId];
      const mergedMed: MedicalProfile | undefined =
        pMed || dMed
          ? {
              ...(dMed || pMed!),
              ...(pMed || {}),
              id: primaryId,
              patientId: primaryId,
              chronicConditions: Array.from(
                new Set([...(pMed?.chronicConditions || []), ...(dMed?.chronicConditions || [])])
              ),
              surgeries: Array.from(new Set([...(pMed?.surgeries || []), ...(dMed?.surgeries || [])])),
              allergies: Array.from(new Set([...(pMed?.allergies || []), ...(dMed?.allergies || [])])),
              medications: [...(pMed?.medications || []), ...(dMed?.medications || [])],
              contraindications: [
                ...(pMed?.contraindications || []),
                ...(dMed?.contraindications || []),
              ],
              updatedAt: now,
            }
          : undefined;

      const hasContra = Boolean(mergedMed?.contraindications.some((c) => c.isActive));
      const hasPrivacy = primary.hasSignedPrivacyConsent || duplicate.hasSignedPrivacyConsent;
      const mergedNotes = [primary.notes, duplicate.notes].filter(Boolean).join(' | ');
      const mergedSecondaryPhone =
        primary.secondaryPhone || (duplicate.phone !== primary.phone ? duplicate.phone : '');

      if (session.environment === 'production' && auth.currentUser) {
        const batch = writeBatch(db);
        const centerPath = `centers/${session.centerId}`;
        batch.update(doc(db, `${centerPath}/patients`, primaryId), {
          secondaryPhone: mergedSecondaryPhone,
          notes: mergedNotes,
          hasActiveContraindication: hasContra || primary.hasActiveContraindication,
          hasSignedPrivacyConsent: hasPrivacy,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, `${centerPath}/patients`, duplicateId), {
          status: 'merged',
          mergedIntoId: primaryId,
          updatedAt: serverTimestamp(),
        });
        state.appointments
          .filter((a) => a.patientId === duplicateId)
          .forEach((a) => {
            batch.update(doc(db, `${centerPath}/appointments`, a.id), {
              patientId: primaryId,
              patientName: primary.fullName,
              updatedAt: serverTimestamp(),
            });
          });
        state.consents
          .filter((c) => c.patientId === duplicateId)
          .forEach((c) => {
            batch.update(doc(db, `${centerPath}/consents`, c.id), {
              patientId: primaryId,
              updatedAt: serverTimestamp(),
            });
          });
        if (mergedMed && getRoleMeta(session.role).canEditMedical) {
          const cleanMed = sanitizeForFirestore(mergedMed as unknown as Record<string, unknown>);
          if (pMed) {
            batch.update(doc(db, `${centerPath}/medicalProfiles`, primaryId), {
              ...cleanMed,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(doc(db, `${centerPath}/medicalProfiles`, primaryId), {
              ...cleanMed,
              centerId: session.centerId,
              branchId: primary.branchId,
              patientId: primaryId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          }
        }
        try {
          await batch.commit();
        } catch (error) {
          showToast('تعذر إتمام الدمج في Firestore', 'error');
          handleFirestoreError(error, OperationType.WRITE, `${centerPath}/patients`);
        }
      }

      setState((prev) => {
        const nextProfiles = { ...prev.medicalProfiles };
        if (mergedMed) nextProfiles[primaryId] = mergedMed;
        return {
          ...prev,
          patients: prev.patients.map((p) => {
            if (p.id === primaryId) {
              return {
                ...p,
                secondaryPhone: mergedSecondaryPhone,
                notes: mergedNotes,
                hasActiveContraindication: hasContra || p.hasActiveContraindication,
                hasSignedPrivacyConsent: hasPrivacy,
                updatedAt: now,
              };
            }
            if (p.id === duplicateId) {
              return { ...p, status: 'merged', mergedIntoId: primaryId, updatedAt: now };
            }
            return p;
          }),
          appointments: prev.appointments.map((a) =>
            a.patientId === duplicateId
              ? { ...a, patientId: primaryId, patientName: primary.fullName, updatedAt: now }
              : a
          ),
          consents: prev.consents.map((c) =>
            c.patientId === duplicateId ? { ...c, patientId: primaryId, updatedAt: now } : c
          ),
          medicalProfiles: nextProfiles,
        };
      });

      await appendAudit(
        'patient.merge',
        'patients',
        primaryId,
        `دمج السجل المكرر ${duplicate.fileNo} داخل الملف الأساسي ${primary.fileNo} (أرشفة بدون حذف نهائي).`,
        primary.branchId
      );
      showToast(`تم دمج الملف ${duplicate.fileNo} داخل ${primary.fileNo} بنجاح`);
    },
    [session, state.patients, state.medicalProfiles, state.appointments, state.consents, appendAudit, showToast]
  );

  // ---------- Medical Profile ----------
  const persistMedicalProfile = useCallback(
    async (profile: MedicalProfile, existed: boolean) => {
      if (session?.environment !== 'production' || !auth.currentUser) return;
      const path = `centers/${session.centerId}/medicalProfiles`;
      try {
        const clean = sanitizeForFirestore(profile as unknown as Record<string, unknown>);
        if (existed) {
          await updateDoc(doc(db, path, profile.id), { ...clean, updatedAt: serverTimestamp() });
        } else {
          await setDoc(doc(db, path, profile.id), {
            ...clean,
            centerId: session.centerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser.uid,
          });
        }
      } catch (error) {
        showToast('تعذر حفظ الملف الطبي في Firestore', 'error');
        handleFirestoreError(error, existed ? OperationType.UPDATE : OperationType.CREATE, `${path}/${profile.id}`);
      }
    },
    [session, showToast]
  );

  const buildBaseProfile = useCallback(
    (patientId: string): { profile: MedicalProfile; existed: boolean } => {
      const existing = state.medicalProfiles[patientId];
      if (existing) return { profile: existing, existed: true };
      const patient = state.patients.find((p) => p.id === patientId);
      const now = new Date().toISOString();
      return {
        existed: false,
        profile: {
          id: patientId,
          centerId: session?.centerId || SANDBOX_CENTER_ID,
          branchId: patient?.branchId || activeBranchId,
          patientId,
          bloodType: '',
          chronicConditions: [],
          surgeries: [],
          allergies: [],
          familyHistory: '',
          lifestyleNotes: '',
          chiefComplaint: '',
          medications: [],
          contraindications: [],
          createdAt: now,
          updatedAt: now,
          createdBy: session?.uid || 'system',
        },
      };
    },
    [state.medicalProfiles, state.patients, session, activeBranchId]
  );

  const updateMedicalHistory = useCallback(
    async (
      patientId: string,
      patch: Partial<
        Pick<
          MedicalProfile,
          | 'bloodType'
          | 'chronicConditions'
          | 'surgeries'
          | 'allergies'
          | 'familyHistory'
          | 'lifestyleNotes'
          | 'chiefComplaint'
          | 'heightCm'
          | 'currentWeightKg'
          | 'targetWeightKg'
        >
      >
    ) => {
      const now = new Date().toISOString();
      const { profile, existed } = buildBaseProfile(patientId);
      const nextProfile: MedicalProfile = { ...profile, ...patch, updatedAt: now };
      await persistMedicalProfile(nextProfile, existed);
      setState((prev) => ({
        ...prev,
        medicalProfiles: { ...prev.medicalProfiles, [patientId]: nextProfile },
      }));
      await appendAudit('medical.update', 'medicalProfiles', patientId, 'تحديث التاريخ الطبي والقياسات الأولية');
      showToast('تم حفظ التاريخ الطبي');
    },
    [buildBaseProfile, persistMedicalProfile, appendAudit, showToast]
  );

  const addMedication = useCallback(
    async (patientId: string, med: Omit<Medication, 'id' | 'isActive' | 'createdAt'>) => {
      const now = new Date().toISOString();
      const record: Medication = {
        ...med,
        id: makeId('med'),
        isActive: true,
        createdAt: now,
      };
      const { profile, existed } = buildBaseProfile(patientId);
      const nextProfile: MedicalProfile = {
        ...profile,
        medications: [record, ...profile.medications],
        updatedAt: now,
      };
      await persistMedicalProfile(nextProfile, existed);
      setState((prev) => ({
        ...prev,
        medicalProfiles: { ...prev.medicalProfiles, [patientId]: nextProfile },
      }));
      await appendAudit('medication.add', 'medicalProfiles', patientId, `إضافة دواء حالي: ${med.name} (${med.dose})`);
      showToast('تمت إضافة الدواء للملف');
    },
    [buildBaseProfile, persistMedicalProfile, appendAudit, showToast]
  );

  const stopMedication = useCallback(
    async (patientId: string, medId: string, reason: string) => {
      const now = new Date().toISOString();
      const { profile, existed } = buildBaseProfile(patientId);
      const nextProfile: MedicalProfile = {
        ...profile,
        medications: profile.medications.map((m) =>
          m.id === medId ? { ...m, isActive: false, stoppedReason: reason || 'إيقاف بقرار الطبيب' } : m
        ),
        updatedAt: now,
      };
      await persistMedicalProfile(nextProfile, existed);
      setState((prev) => ({
        ...prev,
        medicalProfiles: { ...prev.medicalProfiles, [patientId]: nextProfile },
      }));
      await appendAudit('medication.stop', 'medicalProfiles', patientId, `إيقاف دواء (بدون حذف نهائي): ${reason || 'قرار طبي'}`);
      showToast('تم تحديث حالة الدواء إلى موقوف');
    },
    [buildBaseProfile, persistMedicalProfile, appendAudit, showToast]
  );

  const addContraindication = useCallback(
    async (
      patientId: string,
      item: Omit<Contraindication, 'id' | 'isActive' | 'createdAt' | 'recordedBy'>
    ) => {
      const now = new Date().toISOString();
      const record: Contraindication = {
        ...item,
        id: makeId('ctr'),
        isActive: true,
        createdAt: now,
        recordedBy: session?.fullName || 'الطبيب',
      };
      const { profile, existed } = buildBaseProfile(patientId);
      const nextProfile: MedicalProfile = {
        ...profile,
        contraindications: [record, ...profile.contraindications],
        updatedAt: now,
      };
      await persistMedicalProfile(nextProfile, existed);
      if (session?.environment === 'production' && auth.currentUser) {
        await updateDoc(doc(db, `centers/${session.centerId}/patients`, patientId), {
          hasActiveContraindication: true,
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `centers/${session.centerId}/patients/${patientId}`));
      }
      setState((prev) => ({
        ...prev,
        medicalProfiles: { ...prev.medicalProfiles, [patientId]: nextProfile },
        patients: prev.patients.map((p) =>
          p.id === patientId ? { ...p, hasActiveContraindication: true, updatedAt: now } : p
        ),
      }));
      await appendAudit('contraindication.add', 'medicalProfiles', patientId, `تسجيل مانع طبي: ${item.title}`);
      showToast('تم تسجيل المانع الطبي وتفعيل التنبيه');
    },
    [session, buildBaseProfile, persistMedicalProfile, appendAudit, showToast]
  );

  const toggleContraindication = useCallback(
    async (patientId: string, id: string, isActive: boolean) => {
      const now = new Date().toISOString();
      const { profile, existed } = buildBaseProfile(patientId);
      const nextContras = profile.contraindications.map((c) =>
        c.id === id ? { ...c, isActive } : c
      );
      const anyActive = nextContras.some((c) => c.isActive);
      const nextProfile: MedicalProfile = {
        ...profile,
        contraindications: nextContras,
        updatedAt: now,
      };
      await persistMedicalProfile(nextProfile, existed);
      if (session?.environment === 'production' && auth.currentUser) {
        await updateDoc(doc(db, `centers/${session.centerId}/patients`, patientId), {
          hasActiveContraindication: anyActive,
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `centers/${session.centerId}/patients/${patientId}`));
      }
      setState((prev) => ({
        ...prev,
        medicalProfiles: { ...prev.medicalProfiles, [patientId]: nextProfile },
        patients: prev.patients.map((p) =>
          p.id === patientId ? { ...p, hasActiveContraindication: anyActive, updatedAt: now } : p
        ),
      }));
      await appendAudit('contraindication.toggle', 'medicalProfiles', patientId, isActive ? 'إعادة تفعيل مانع طبي' : 'رفع/أرشفة مانع طبي');
      showToast(isActive ? 'تم تفعيل المانع الطبي' : 'تمت أرشفة المانع الطبي');
    },
    [session, buildBaseProfile, persistMedicalProfile, appendAudit, showToast]
  );

  // ---------- Consents ----------
  const signConsent = useCallback(
    async (
      patientId: string,
      payload: {
        templateKey: ConsentTemplateKey;
        signerName: string;
        signerRelation: 'self' | 'guardian' | 'spouse';
        witnessName: string;
        signatureDataUrl: string;
      }
    ) => {
      if (!session) return;
      const tpl = CONSENT_TEMPLATES.find((t) => t.key === payload.templateKey) || CONSENT_TEMPLATES[0];
      const patient = state.patients.find((p) => p.id === patientId);
      const now = new Date().toISOString();
      const hash = await sha256Hex(`${patientId}:${payload.templateKey}:${payload.signerName}:${now}:${payload.signatureDataUrl.slice(0, 128)}`);

      const record: Consent = {
        id: makeId('con'),
        centerId: session.centerId,
        branchId: patient?.branchId || activeBranchId,
        patientId,
        templateKey: payload.templateKey,
        title: tpl.title,
        bodyText: tpl.bodyText,
        signerName: payload.signerName,
        signerRelation: payload.signerRelation,
        signatureDataUrl: payload.signatureDataUrl,
        signatureHash: hash.slice(0, 24),
        signedAt: now,
        witnessName: payload.witnessName || session.fullName,
        status: 'signed',
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/consents`;
        try {
          await setDoc(doc(db, path, record.id), {
            ...sanitizeForFirestore(record as unknown as Record<string, unknown>),
            signedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser.uid,
          });
          if (payload.templateKey === 'privacy') {
            await updateDoc(doc(db, `centers/${session.centerId}/patients`, patientId), {
              hasSignedPrivacyConsent: true,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (error) {
          showToast('تعذر توثيق الإقرار في Firestore', 'error');
          handleFirestoreError(error, OperationType.CREATE, `${path}/${record.id}`);
        }
      }

      setState((prev) => ({
        ...prev,
        consents: [record, ...prev.consents],
        patients: prev.patients.map((p) =>
          p.id === patientId && payload.templateKey === 'privacy'
            ? { ...p, hasSignedPrivacyConsent: true, updatedAt: now }
            : p
        ),
      }));

      await appendAudit('consent.sign', 'consents', record.id, `توقيع ${tpl.title} بواسطة ${payload.signerName}`, record.branchId);
      showToast('تم حفظ وتوثيق الإقرار بالتوقيع');
    },
    [session, state.patients, activeBranchId, appendAudit, showToast]
  );

  const revokeConsent = useCallback(
    async (consentId: string) => {
      if (!session) return;
      const now = new Date().toISOString();
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/consents`;
        try {
          await updateDoc(doc(db, path, consentId), {
            status: 'revoked',
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          showToast('تعذر سحب الإقرار في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${consentId}`);
        }
      }
      setState((prev) => ({
        ...prev,
        consents: prev.consents.map((c) =>
          c.id === consentId ? { ...c, status: 'revoked', updatedAt: now } : c
        ),
      }));
      await appendAudit('consent.revoke', 'consents', consentId, 'سحب إقرار موقع مع الاحتفاظ بالأصل في السجل');
      showToast('تم تغيير حالة الإقرار إلى مسحوب');
    },
    [session, appendAudit, showToast]
  );

  // ---------- Appointments (Conflict-Free) ----------
  const createAppointment = useCallback(
    async (payload: {
      branchId: string;
      patientId: string;
      serviceId: string;
      staffId: string;
      roomName: string;
      deviceName?: string;
      date: string;
      startTime: string;
      durationMin: number;
      pricePiasters: number;
      notes: string;
      waitlistId?: string;
    }): Promise<Appointment> => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      const patient = state.patients.find((p) => p.id === payload.patientId);
      const service = state.services.find((s) => s.id === payload.serviceId);
      const staffMember = state.staff.find((s) => s.id === payload.staffId);
      if (!patient || !service) throw new Error('بيانات المريض أو الخدمة غير صالحة.');

      const conflicts = findAppointmentConflicts(state.appointments, {
        branchId: payload.branchId,
        patientId: patient.id,
        staffId: staffMember?.id || session.uid,
        roomName: payload.roomName,
        deviceName: payload.deviceName || '',
        date: payload.date,
        startTime: payload.startTime,
        durationMin: payload.durationMin,
      });
      if (conflicts.length > 0) {
        throw new Error(conflicts[0].message);
      }

      const resolvedStaffId = staffMember?.id || session.uid;
      const lockSpecs = buildBookingLocks({
        branchId: payload.branchId,
        patientId: patient.id,
        staffId: resolvedStaffId,
        roomName: payload.roomName,
        deviceName: payload.deviceName || '',
        date: payload.date,
        startTime: payload.startTime,
        durationMin: payload.durationMin,
      });

      const now = new Date().toISOString();
      const record: Appointment = {
        id: makeId('apt'),
        centerId: session.centerId,
        branchId: payload.branchId,
        patientId: patient.id,
        patientName: patient.fullName,
        serviceId: service.id,
        serviceName: service.name,
        serviceCategory: service.category,
        staffId: resolvedStaffId,
        staffName: staffMember?.fullName || session.fullName,
        roomName: payload.roomName,
        ...(payload.deviceName ? { deviceName: payload.deviceName } : {}),
        date: payload.date,
        startTime: payload.startTime,
        durationMin: payload.durationMin,
        pricePiasters: payload.pricePiasters,
        status: 'booked',
        lockIds: lockSpecs.map((l) => l.id),
        notes: payload.notes,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      if (session.environment === 'production' && auth.currentUser) {
        const uid = auth.currentUser.uid;
        const aptRef = doc(db, `centers/${session.centerId}/appointments`, record.id);
        const locksPath = `centers/${session.centerId}/bookingLocks`;
        try {
          await runTransaction(db, async (tx) => {
            // Firestore requires all reads before any writes inside a transaction.
            const lockSnaps = await Promise.all(
              lockSpecs.map((spec) => tx.get(doc(db, locksPath, spec.id)))
            );
            for (let i = 0; i < lockSpecs.length; i++) {
              const snap = lockSnaps[i];
              const spec = lockSpecs[i];
              if (snap.exists() && snap.data().status === 'locked') {
                throw new Error(
                  `SLOT_CONFLICT:تعارض محجوز بالفعل في ${LOCK_RESOURCE_LABEL[spec.resourceType]} عند الساعة ${spec.slot}. يرجى اختيار وقت آخر.`
                );
              }
            }
            for (let i = 0; i < lockSpecs.length; i++) {
              const spec = lockSpecs[i];
              const snap = lockSnaps[i];
              const lockRef = doc(db, locksPath, spec.id);
              const lockPayload = {
                centerId: session.centerId,
                branchId: payload.branchId,
                appointmentId: record.id,
                resourceType: spec.resourceType,
                resourceKey: spec.resourceKey,
                date: spec.date,
                slot: spec.slot,
                status: 'locked' as const,
                updatedAt: serverTimestamp(),
                createdBy: uid,
              };
              if (snap.exists() && snap.data().status === 'released') {
                tx.update(lockRef, lockPayload);
              } else {
                tx.set(lockRef, { ...lockPayload, createdAt: serverTimestamp() });
              }
            }
            tx.set(aptRef, {
              ...sanitizeForFirestore(record as unknown as Record<string, unknown>),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: uid,
            });
            if (payload.waitlistId) {
              tx.update(doc(db, `centers/${session.centerId}/waitlist`, payload.waitlistId), {
                status: 'booked',
                bookedAppointmentId: record.id,
                updatedAt: serverTimestamp(),
              });
            }
          });
        } catch (error) {
          if (error instanceof Error && error.message.startsWith('SLOT_CONFLICT:')) {
            const cleanMsg = error.message.replace('SLOT_CONFLICT:', '');
            showToast(cleanMsg, 'error');
            throw new Error(cleanMsg);
          }
          const code = (error as { code?: string })?.code || '';
          if (code === 'aborted' || code === 'failed-precondition') {
            const cleanMsg = 'تم حجز نفس الفترة للتو من موظف آخر. يرجى تحديث التقويم واختيار وقت آخر.';
            showToast(cleanMsg, 'error');
            throw new Error(cleanMsg);
          }
          showToast('تعذر حفظ الموعد في Firestore', 'error');
          handleFirestoreError(error, OperationType.CREATE, `centers/${session.centerId}/appointments/${record.id}`);
        }
      }

      setState((prev) => ({
        ...prev,
        appointments: [...prev.appointments, record],
        waitlist: payload.waitlistId
          ? prev.waitlist.map((w) =>
              w.id === payload.waitlistId
                ? { ...w, status: 'booked', bookedAppointmentId: record.id, updatedAt: now }
                : w
            )
          : prev.waitlist,
      }));
      await appendAudit(
        'appointment.create',
        'appointments',
        record.id,
        `حجز ${service.name} للمريض ${patient.fullName} يوم ${payload.date} الساعة ${payload.startTime}${payload.deviceName ? ` (${payload.deviceName})` : ''} (${lockSpecs.length} قفل فترة)`,
        payload.branchId
      );
      showToast('تم تأكيد الحجز بقفل ذري دون تعارض');
      return record;
    },
    [session, state.patients, state.services, state.staff, state.appointments, appendAudit, showToast]
  );

  const updateAppointmentStatus = useCallback(
    async (id: string, status: AppointmentStatus) => {
      if (!session) return;
      const now = new Date().toISOString();
      const target = state.appointments.find((a) => a.id === id);
      const releaseStatuses: AppointmentStatus[] = ['cancelled', 'no_show'];
      const shouldReleaseLocks = releaseStatuses.includes(status);
      const wasReleased = target ? releaseStatuses.includes(target.status) : false;
      const shouldReacquireLocks =
        wasReleased && ['booked', 'arrived', 'in_session'].includes(status);

      if (session.environment === 'production' && auth.currentUser) {
        const uid = auth.currentUser.uid;
        const aptRef = doc(db, `centers/${session.centerId}/appointments`, id);
        const locksPath = `centers/${session.centerId}/bookingLocks`;
        try {
          await runTransaction(db, async (tx) => {
            const aptSnap = await tx.get(aptRef);
            if (!aptSnap.exists()) {
              throw new Error('SLOT_CONFLICT:لم يتم العثور على الموعد.');
            }
            const aptData = aptSnap.data() as Appointment;
            const computedSpecs = buildBookingLocks({
              branchId: aptData.branchId,
              patientId: aptData.patientId,
              staffId: aptData.staffId,
              roomName: aptData.roomName,
              deviceName: aptData.deviceName || '',
              date: aptData.date,
              startTime: aptData.startTime,
              durationMin: aptData.durationMin,
            });
            const candidateLockIds =
              Array.isArray(aptData.lockIds) && aptData.lockIds.length > 0
                ? aptData.lockIds
                : computedSpecs.map((s) => s.id);

            if (shouldReleaseLocks) {
              const lockSnaps = await Promise.all(
                candidateLockIds.map((lid) => tx.get(doc(db, locksPath, lid)))
              );
              for (let i = 0; i < candidateLockIds.length; i++) {
                const snap = lockSnaps[i];
                if (snap.exists() && snap.data().appointmentId === id) {
                  tx.delete(doc(db, locksPath, candidateLockIds[i]));
                }
              }
              tx.update(aptRef, { status, updatedAt: serverTimestamp() });
            } else if (shouldReacquireLocks) {
              const lockSnaps = await Promise.all(
                computedSpecs.map((s) => tx.get(doc(db, locksPath, s.id)))
              );
              for (let i = 0; i < computedSpecs.length; i++) {
                const snap = lockSnaps[i];
                const spec = computedSpecs[i];
                if (snap.exists() && snap.data().status === 'locked' && snap.data().appointmentId !== id) {
                  throw new Error(
                    `SLOT_CONFLICT:تعذر إعادة تفعيل الموعد — ${LOCK_RESOURCE_LABEL[spec.resourceType]} محجوز بالفعل عند ${spec.slot}.`
                  );
                }
              }
              for (let i = 0; i < computedSpecs.length; i++) {
                const spec = computedSpecs[i];
                const snap = lockSnaps[i];
                if (snap.exists() && snap.data().status === 'locked' && snap.data().appointmentId === id) {
                  continue;
                }
                const lockRef = doc(db, locksPath, spec.id);
                const lockPayload = {
                  centerId: session.centerId,
                  branchId: aptData.branchId,
                  appointmentId: id,
                  resourceType: spec.resourceType,
                  resourceKey: spec.resourceKey,
                  date: spec.date,
                  slot: spec.slot,
                  status: 'locked' as const,
                  updatedAt: serverTimestamp(),
                  createdBy: uid,
                };
                if (snap.exists() && snap.data().status === 'released') {
                  tx.update(lockRef, lockPayload);
                } else {
                  tx.set(lockRef, { ...lockPayload, createdAt: serverTimestamp() });
                }
              }
              tx.update(aptRef, {
                status,
                lockIds: computedSpecs.map((s) => s.id),
                updatedAt: serverTimestamp(),
              });
            } else {
              tx.update(aptRef, { status, updatedAt: serverTimestamp() });
            }
          });
        } catch (error) {
          if (error instanceof Error && error.message.startsWith('SLOT_CONFLICT:')) {
            const cleanMsg = error.message.replace('SLOT_CONFLICT:', '');
            showToast(cleanMsg, 'error');
            throw new Error(cleanMsg);
          }
          showToast('تعذر تحديث حالة الموعد في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `centers/${session.centerId}/appointments/${id}`);
        }
      } else if (shouldReacquireLocks && target) {
        const conflicts = findAppointmentConflicts(state.appointments, {
          branchId: target.branchId,
          patientId: target.patientId,
          staffId: target.staffId,
          roomName: target.roomName,
          deviceName: target.deviceName || '',
          date: target.date,
          startTime: target.startTime,
          durationMin: target.durationMin,
          excludeAppointmentId: id,
        });
        if (conflicts.length > 0) {
          showToast(conflicts[0].message, 'error');
          throw new Error(conflicts[0].message);
        }
      }

      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) => (a.id === id ? { ...a, status, updatedAt: now } : a)),
      }));
      await appendAudit(
        'appointment.status',
        'appointments',
        id,
        `تغيير حالة الموعد إلى ${status}${shouldReleaseLocks ? ' (تم تحرير أقفال الفترة)' : ''}`
      );
      showToast(
        shouldReleaseLocks
          ? 'تم تحديث الحالة وتحرير الفترة لإعادة الحجز'
          : 'تم تحديث حالة الموعد'
      );
    },
    [session, state.appointments, appendAudit, showToast]
  );

  const checkInAppointment = useCallback(
    async (id: string, method: 'manual' | 'qr') => {
      if (!session) return;
      const now = new Date().toISOString();
      const apt = state.appointments.find((a) => a.id === id);
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/appointments`;
        try {
          await updateDoc(doc(db, path, id), {
            status: 'arrived',
            checkedInAt: now,
            checkedInMethod: method,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          showToast('تعذر تسجيل الحضور في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${id}`);
        }
      }
      setState((prev) => ({
        ...prev,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? { ...a, status: 'arrived', checkedInAt: now, checkedInMethod: method, updatedAt: now }
            : a
        ),
      }));
      await appendAudit(
        method === 'qr' ? 'appointment.checkin_qr' : 'appointment.checkin_manual',
        'appointments',
        id,
        `تسجيل حضور المريض ${apt?.patientName || id} (${method === 'qr' ? 'مسح كارت QR' : 'يدوي'})`,
        apt?.branchId
      );
      showToast(method === 'qr' ? 'تم تسجيل الحضور عبر مسح كارت QR' : 'تم تسجيل الحضور بنجاح');
    },
    [session, state.appointments, appendAudit, showToast]
  );

  // ---------- Phase 2A: Leads ----------
  const saveLead = useCallback(
    async (
      data: Omit<Lead, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      id?: string
    ) => {
      if (!session) return;
      const now = new Date().toISOString();
      const phone = normalizeEgyptPhone(data.phone);
      const targetId = id || makeId('lead');

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/leads`;
        try {
          const clean = sanitizeForFirestore({ ...data, phone } as unknown as Record<string, unknown>);
          if (id) {
            await updateDoc(doc(db, path, targetId), { ...clean, updatedAt: serverTimestamp() });
          } else {
            await setDoc(doc(db, path, targetId), {
              ...clean,
              centerId: session.centerId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          }
        } catch (error) {
          showToast('تعذر حفظ العميل المحتمل في Firestore', 'error');
          handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, `${path}/${targetId}`);
        }
      }

      if (id) {
        setState((prev) => ({
          ...prev,
          leads: prev.leads.map((l) => (l.id === id ? { ...l, ...data, phone, updatedAt: now } : l)),
        }));
        await appendAudit('lead.update', 'leads', targetId, `تحديث العميل المحتمل: ${data.fullName}`, data.branchId);
        showToast('تم تحديث بيانات العميل المحتمل');
      } else {
        const record: Lead = {
          ...data,
          id: targetId,
          centerId: session.centerId,
          phone,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        setState((prev) => ({ ...prev, leads: [record, ...prev.leads] }));
        await appendAudit('lead.create', 'leads', targetId, `إضافة عميل محتمل: ${data.fullName} (${data.source})`, data.branchId);
        showToast('تمت إضافة العميل المحتمل');
      }
    },
    [session, appendAudit, showToast]
  );

  const updateLeadStatus = useCallback(
    async (id: string, status: LeadStatus) => {
      if (!session) return;
      const now = new Date().toISOString();
      const target = state.leads.find((l) => l.id === id);
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/leads`;
        try {
          await updateDoc(doc(db, path, id), { status, updatedAt: serverTimestamp() });
        } catch (error) {
          showToast('تعذر تحديث حالة العميل في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${id}`);
        }
      }
      setState((prev) => ({
        ...prev,
        leads: prev.leads.map((l) => (l.id === id ? { ...l, status, updatedAt: now } : l)),
      }));
      await appendAudit('lead.status', 'leads', id, `تحديث حالة ${target?.fullName || id} إلى ${status}`, target?.branchId);
      showToast('تم تحديث حالة العميل المحتمل');
    },
    [session, state.leads, appendAudit, showToast]
  );

  const convertLeadToPatient = useCallback(
    async (leadId: string): Promise<Patient | null> => {
      if (!session) return null;
      const lead = state.leads.find((l) => l.id === leadId);
      if (!lead) return null;
      const existingPt = state.patients.find((p) => p.status === 'active' && p.phone === lead.phone);
      const patient =
        existingPt ||
        (await savePatient({
          branchId: lead.branchId,
          fullName: lead.fullName,
          phone: lead.phone,
          secondaryPhone: '',
          gender: lead.gender,
          birthDate: '',
          city: 'القاهرة',
          source: lead.source,
          emergencyName: '',
          emergencyPhone: '',
          notes: lead.notes,
        }));

      const now = new Date().toISOString();
      if (session.environment === 'production' && auth.currentUser) {
        try {
          await updateDoc(doc(db, `centers/${session.centerId}/leads`, leadId), {
            status: 'converted',
            convertedPatientId: patient.id,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `centers/${session.centerId}/leads/${leadId}`);
        }
      }
      setState((prev) => ({
        ...prev,
        leads: prev.leads.map((l) =>
          l.id === leadId ? { ...l, status: 'converted', convertedPatientId: patient.id, updatedAt: now } : l
        ),
      }));
      await appendAudit(
        'lead.convert',
        'leads',
        leadId,
        existingPt
          ? `ربط العميل المحتمل ${lead.fullName} بملف المريض الموجود ${existingPt.fileNo}`
          : `تحويل العميل المحتمل ${lead.fullName} إلى ملف مريض ${patient.fileNo}`,
        lead.branchId
      );
      showToast(
        existingPt
          ? `تم الربط بملف المريض الحالي (${existingPt.fileNo}) دون تكرار`
          : `تم تحويل العميل إلى مريض (${patient.fileNo})`
      );
      return patient;
    },
    [session, state.leads, state.patients, savePatient, appendAudit, showToast]
  );

  // ---------- Phase 2A: Waitlist ----------
  const addWaitlistEntry = useCallback(
    async (
      data: Omit<
        WaitlistEntry,
        'id' | 'centerId' | 'patientName' | 'phone' | 'serviceName' | 'status' | 'createdAt' | 'updatedAt' | 'createdBy'
      >
    ) => {
      if (!session) return;
      const patient = state.patients.find((p) => p.id === data.patientId);
      const service = state.services.find((s) => s.id === data.serviceId);
      if (!patient || !service) {
        showToast('يرجى اختيار المريض والخدمة بشكل صحيح', 'error');
        return;
      }
      const now = new Date().toISOString();
      const record: WaitlistEntry = {
        ...data,
        id: makeId('wl'),
        centerId: session.centerId,
        patientName: patient.fullName,
        phone: patient.phone,
        serviceName: service.name,
        status: 'waiting',
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/waitlist`;
        try {
          await setDoc(doc(db, path, record.id), {
            ...sanitizeForFirestore(record as unknown as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser.uid,
          });
        } catch (error) {
          showToast('تعذر حفظ قائمة الانتظار في Firestore', 'error');
          handleFirestoreError(error, OperationType.CREATE, `${path}/${record.id}`);
        }
      }
      setState((prev) => ({ ...prev, waitlist: [record, ...prev.waitlist] }));
      await appendAudit('waitlist.create', 'waitlist', record.id, `إضافة ${patient.fullName} لقائمة انتظار ${service.name}`, data.branchId);
      showToast('تمت الإضافة لقائمة الانتظار');
    },
    [session, state.patients, state.services, appendAudit, showToast]
  );

  const updateWaitlistStatus = useCallback(
    async (id: string, status: WaitlistStatus, bookedAppointmentId?: string) => {
      if (!session) return;
      const now = new Date().toISOString();
      const patch: Record<string, unknown> = { status, updatedAt: serverTimestamp() };
      if (bookedAppointmentId) patch.bookedAppointmentId = bookedAppointmentId;
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/waitlist`;
        try {
          await updateDoc(doc(db, path, id), patch);
        } catch (error) {
          showToast('تعذر تحديث قائمة الانتظار في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${id}`);
        }
      }
      setState((prev) => ({
        ...prev,
        waitlist: prev.waitlist.map((w) =>
          w.id === id
            ? { ...w, status, ...(bookedAppointmentId ? { bookedAppointmentId } : {}), updatedAt: now }
            : w
        ),
      }));
      await appendAudit('waitlist.status', 'waitlist', id, `تحديث حالة انتظار إلى ${status}`);
      showToast('تم تحديث حالة قائمة الانتظار');
    },
    [session, appendAudit, showToast]
  );

  // ---------- Phase 2A: Patient QR Cards (random opaque token, revocable, no hard delete) ----------
  const issuePatientCard = useCallback(
    async (patientId: string): Promise<PatientCard | null> => {
      if (!session) return null;
      const patient = state.patients.find((p) => p.id === patientId);
      if (!patient) return null;
      const now = new Date().toISOString();
      const token = generateOpaqueCardToken();
      const tokenHash = await sha256Hex(token);
      const activeExisting = state.patientCards.filter(
        (c) => c.patientId === patientId && c.status === 'active'
      );

      const newCard: PatientCard = {
        id: makeId('card'),
        centerId: session.centerId,
        branchId: patient.branchId,
        patientId: patient.id,
        patientName: patient.fullName,
        fileNo: patient.fileNo,
        token,
        tokenHash,
        status: 'active',
        issuedAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      if (session.environment === 'production' && auth.currentUser) {
        const batch = writeBatch(db);
        const cardsPath = `centers/${session.centerId}/patientCards`;
        for (const old of activeExisting) {
          batch.update(doc(db, cardsPath, old.id), {
            status: 'revoked',
            revokedAt: now,
            revokedBy: session.fullName,
            revokeReason: 'تم إصدار كارت بديل جديد',
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, cardsPath, newCard.id), {
          ...sanitizeForFirestore(newCard as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
        try {
          await batch.commit();
        } catch (error) {
          showToast('تعذر إصدار الكارت في Firestore', 'error');
          handleFirestoreError(error, OperationType.WRITE, cardsPath);
        }
      }

      setState((prev) => ({
        ...prev,
        patientCards: [
          newCard,
          ...prev.patientCards.map((c) =>
            c.patientId === patientId && c.status === 'active'
              ? {
                  ...c,
                  status: 'revoked' as const,
                  revokedAt: now,
                  revokedBy: session.fullName,
                  revokeReason: 'تم إصدار كارت بديل جديد',
                  updatedAt: now,
                }
              : c
          ),
        ],
      }));

      await appendAudit(
        'card.issue',
        'patientCards',
        newCard.id,
        `إصدار كارت QR جديد للمريض ${patient.fullName} (${patient.fileNo})${activeExisting.length ? ` وإلغاء ${activeExisting.length} كارت سابق` : ''}`,
        patient.branchId
      );
      showToast('تم إصدار كارت QR عشوائي جديد');
      return newCard;
    },
    [session, state.patients, state.patientCards, appendAudit, showToast]
  );

  const issueCardBatch = useCallback(
    async (payload: { branchId: string; count: number; notes?: string }): Promise<{ batch: CardBatch; cards: PatientCard[] }> => {
      if (!session || (session.role !== 'system_admin' && session.role !== 'branch_manager')) {
        throw new Error('إصدار دفعات الكروت متاح للإدارة فقط.');
      }
      const count = Math.floor(Number(payload.count));
      if (!Number.isInteger(count) || count < 1 || count > 200) {
        throw new Error('عدد الكروت يجب أن يكون بين 1 و200 في الدفعة الواحدة.');
      }
      if (!payload.branchId) {
        throw new Error('يرجى اختيار الفرع أولاً.');
      }

      const formatCardNo = (seq: number) => `ROSA-${String(seq).padStart(4, '0')}`;
      const now = new Date().toISOString();
      const batchId = makeId('batch');

      let startSeq = Math.max(1, state.membershipCardNextSeq || 1);
      // Pre-generate unique tokens and hashes off-transaction for speed
      const draftTokens: { token: string; tokenHash: string }[] = [];
      for (let i = 0; i < count; i++) {
        const token = generateOpaqueCardToken();
        const tokenHash = await sha256Hex(token);
        draftTokens.push({ token, tokenHash });
      }

      let createdBatch!: CardBatch;
      let createdCards: PatientCard[] = [];

      if (session.environment === 'production' && auth.currentUser) {
        const counterRef = doc(db, `centers/${session.centerId}/counters`, 'membershipCards');
        const batchRef = doc(db, `centers/${session.centerId}/cardBatches`, batchId);
        try {
          await runTransaction(db, async (tx) => {
            const cntSnap = await tx.get(counterRef);
            const liveNext = cntSnap.exists() ? Number(cntSnap.data().nextSeq || 1) : 1;
            const txStart = Math.max(1, liveNext);
            const txEnd = txStart + count - 1;
            const txNewNext = txEnd + 1;

            if (cntSnap.exists()) {
              tx.update(counterRef, {
                nextSeq: txNewNext,
                updatedAt: serverTimestamp(),
              });
            } else {
              tx.set(counterRef, {
                centerId: session.centerId,
                nextSeq: txNewNext,
                updatedAt: serverTimestamp(),
                createdBy: auth.currentUser!.uid,
              });
            }

            createdBatch = {
              id: batchId,
              centerId: session.centerId,
              branchId: payload.branchId,
              startSeq: txStart,
              endSeq: txEnd,
              count,
              startCardNumber: formatCardNo(txStart),
              endCardNumber: formatCardNo(txEnd),
              notes: (payload.notes || '').trim(),
              createdByName: session.fullName,
              createdAt: now,
              updatedAt: now,
              createdBy: auth.currentUser!.uid,
            };

            tx.set(batchRef, {
              ...sanitizeForFirestore(createdBatch as unknown as Record<string, unknown>),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser!.uid,
            });

            createdCards = [];
            for (let i = 0; i < count; i++) {
              const cardNo = formatCardNo(txStart + i);
              const cardId = `card_${cardNo}`;
              const card: PatientCard = {
                id: cardId,
                centerId: session.centerId,
                branchId: payload.branchId,
                cardNumber: cardNo,
                batchId,
                patientId: '',
                patientName: '',
                fileNo: '',
                token: draftTokens[i].token,
                tokenHash: draftTokens[i].tokenHash,
                status: 'available',
                issuedAt: now,
                createdAt: now,
                updatedAt: now,
                createdBy: auth.currentUser!.uid,
              };
              createdCards.push(card);
              tx.set(doc(db, `centers/${session.centerId}/patientCards`, cardId), {
                ...sanitizeForFirestore(card as unknown as Record<string, unknown>),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                createdBy: auth.currentUser!.uid,
              });
            }
            startSeq = txNewNext;
          });
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'تعذر إصدار دفعة الكروت.', 'error');
          throw error;
        }
      } else {
        // Sandbox deterministic sequence
        const maxExisting = state.patientCards.reduce((mx, c) => {
          const m = c.cardNumber?.match(/^ROSA-(\d+)$/);
          return m ? Math.max(mx, parseInt(m[1], 10)) : mx;
        }, 0);
        const txStart = Math.max(startSeq, maxExisting + 1);
        const txEnd = txStart + count - 1;
        createdBatch = {
          id: batchId,
          centerId: session.centerId,
          branchId: payload.branchId,
          startSeq: txStart,
          endSeq: txEnd,
          count,
          startCardNumber: formatCardNo(txStart),
          endCardNumber: formatCardNo(txEnd),
          notes: (payload.notes || '').trim(),
          createdByName: session.fullName,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        createdCards = draftTokens.map((pair, i) => {
          const cardNo = formatCardNo(txStart + i);
          return {
            id: `card_${cardNo}`,
            centerId: session.centerId,
            branchId: payload.branchId,
            cardNumber: cardNo,
            batchId,
            patientId: '',
            patientName: '',
            fileNo: '',
            token: pair.token,
            tokenHash: pair.tokenHash,
            status: 'available',
            issuedAt: now,
            createdAt: now,
            updatedAt: now,
            createdBy: session.uid,
          };
        });
        startSeq = txEnd + 1;
      }

      setState((prev) => ({
        ...prev,
        membershipCardNextSeq: startSeq,
        cardBatches: [createdBatch, ...prev.cardBatches],
        patientCards: [...createdCards, ...prev.patientCards],
      }));
      await appendAudit(
        'card.batch_issue',
        'cardBatches',
        createdBatch.id,
        `إصدار دفعة ${createdBatch.count} كارت عضوية (${createdBatch.startCardNumber} إلى ${createdBatch.endCardNumber})`,
        payload.branchId
      );
      showToast(`تم إصدار ${createdBatch.count} كارت (${createdBatch.startCardNumber} – ${createdBatch.endCardNumber})`);
      return { batch: createdBatch, cards: createdCards };
    },
    [session, state.membershipCardNextSeq, state.patientCards, appendAudit, showToast]
  );

  const linkAvailableCardToPatient = useCallback(
    async (cardTokenOrNumber: string, patientId: string): Promise<PatientCard> => {
      if (!session) throw new Error('يرجى تسجيل الدخول أولاً.');
      const cleaned = cardTokenOrNumber.trim();
      const patient = state.patients.find((p) => p.id === patientId);
      if (!patient) throw new Error('ملف المريض غير موجود.');
      const card = state.patientCards.find(
        (c) =>
          c.token === cleaned ||
          (c.cardNumber && c.cardNumber.toUpperCase() === cleaned.toUpperCase())
      );
      if (!card) throw new Error('كارت العضوية غير موجود. تحقق من الرقم أو رمز QR.');
      if (card.status !== 'available' || card.patientId !== '') {
        throw new Error(
          card.status === 'cancelled' || card.status === 'revoked'
            ? 'هذا الكارت ملغى ولا يمكن ربطه.'
            : 'هذا الكارت مربوط بمريض آخر بالفعل.'
        );
      }
      if (card.branchId !== patient.branchId) {
        throw new Error('الكارت تابع لفرع مختلف عن فرع المريض.');
      }

      const now = new Date().toISOString();
      if (session.environment === 'production' && auth.currentUser) {
        const cardRef = doc(db, `centers/${session.centerId}/patientCards`, card.id);
        try {
          await runTransaction(db, async (tx) => {
            const snap = await tx.get(cardRef);
            if (!snap.exists()) throw new Error('الكارت غير موجود.');
            const live = snap.data();
            if (live.status !== 'available' || (live.patientId || '') !== '') {
              throw new Error('لا يمكن ربط هذا الكارت لأنه لم يعد متاحاً.');
            }
            tx.update(cardRef, {
              status: 'linked',
              patientId: patient.id,
              patientName: patient.fullName,
              fileNo: patient.fileNo,
              linkedAt: now,
              linkedBy: session.fullName,
              updatedAt: serverTimestamp(),
            });
          });
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'تعذر ربط الكارت.', 'error');
          throw error;
        }
      }

      const updated: PatientCard = {
        ...card,
        status: 'linked',
        patientId: patient.id,
        patientName: patient.fullName,
        fileNo: patient.fileNo,
        linkedAt: now,
        linkedBy: session.fullName,
        updatedAt: now,
      };
      setState((prev) => ({
        ...prev,
        patientCards: prev.patientCards.map((c) => (c.id === card.id ? updated : c)),
      }));
      await appendAudit(
        'card.link',
        'patientCards',
        card.id,
        `ربط الكارت ${card.cardNumber || card.id} بالمريض ${patient.fullName} (${patient.fileNo})`,
        patient.branchId
      );
      showToast(`تم ربط الكارت ${card.cardNumber || ''} بالمريض ${patient.fullName}`);
      return updated;
    },
    [session, state.patients, state.patientCards, appendAudit, showToast]
  );

  const replacePatientCard = useCallback(
    async (oldCardId: string, newCardTokenOrNumber: string, reason: string): Promise<PatientCard> => {
      if (!session) throw new Error('يرجى تسجيل الدخول أولاً.');
      const oldCard = state.patientCards.find((c) => c.id === oldCardId);
      if (!oldCard) throw new Error('الكارت القديم غير موجود.');
      const patient = state.patients.find((p) => p.id === oldCard.patientId);
      if (!patient) throw new Error('ملف المريض غير موجود.');

      const cleaned = newCardTokenOrNumber.trim();
      const newCard = state.patientCards.find(
        (c) =>
          c.token === cleaned ||
          (c.cardNumber && c.cardNumber.toUpperCase() === cleaned.toUpperCase())
      );
      if (!newCard) throw new Error('الكارت البديل غير موجود.');
      if (newCard.id === oldCard.id) throw new Error('اختر كارتاً بديلاً مختلفاً.');
      if (newCard.status !== 'available' || newCard.patientId !== '') {
        throw new Error('الكارت البديل غير متاح للربط.');
      }
      if (newCard.branchId !== patient.branchId) {
        throw new Error('الكارت البديل تابع لفرع آخر.');
      }

      const now = new Date().toISOString();
      const safeReason = reason.trim() || 'فقدان الكارت وإصدار بديل';

      if (session.environment === 'production' && auth.currentUser) {
        const oldRef = doc(db, `centers/${session.centerId}/patientCards`, oldCard.id);
        const newRef = doc(db, `centers/${session.centerId}/patientCards`, newCard.id);
        try {
          await runTransaction(db, async (tx) => {
            const [oldSnap, newSnap] = await Promise.all([tx.get(oldRef), tx.get(newRef)]);
            if (!newSnap.exists()) throw new Error('الكارت البديل غير موجود.');
            const liveNew = newSnap.data();
            if (liveNew.status !== 'available' || (liveNew.patientId || '') !== '') {
              throw new Error('الكارت البديل لم يعد متاحاً.');
            }
            if (oldSnap.exists() && (oldSnap.data().status === 'linked' || oldSnap.data().status === 'active')) {
              tx.update(oldRef, {
                status: 'cancelled',
                revokedAt: now,
                revokedBy: session.fullName,
                revokeReason: safeReason,
                updatedAt: serverTimestamp(),
              });
            }
            tx.update(newRef, {
              status: 'linked',
              patientId: patient.id,
              patientName: patient.fullName,
              fileNo: patient.fileNo,
              linkedAt: now,
              linkedBy: session.fullName,
              updatedAt: serverTimestamp(),
            });
          });
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'تعذر استبدال الكارت.', 'error');
          throw error;
        }
      }

      const updatedNew: PatientCard = {
        ...newCard,
        status: 'linked',
        patientId: patient.id,
        patientName: patient.fullName,
        fileNo: patient.fileNo,
        linkedAt: now,
        linkedBy: session.fullName,
        updatedAt: now,
      };

      setState((prev) => ({
        ...prev,
        patientCards: prev.patientCards.map((c) => {
          if (c.id === oldCard.id) {
            return {
              ...c,
              status: 'cancelled' as const,
              revokedAt: now,
              revokedBy: session.fullName,
              revokeReason: safeReason,
              updatedAt: now,
            };
          }
          if (c.id === newCard.id) return updatedNew;
          return c;
        }),
      }));
      await appendAudit(
        'card.replace',
        'patientCards',
        newCard.id,
        `إلغاء الكارت ${oldCard.cardNumber || oldCard.id} وربط البديل ${newCard.cardNumber || newCard.id} للمريض ${patient.fullName}`,
        patient.branchId
      );
      showToast(`تم إلغاء الكارت السابق وربط البديل ${newCard.cardNumber || ''}`);
      return updatedNew;
    },
    [session, state.patientCards, state.patients, appendAudit, showToast]
  );

  const revokePatientCard = useCallback(
    async (cardId: string, reason: string) => {
      if (!session) return;
      const card = state.patientCards.find((c) => c.id === cardId);
      if (!card || card.status === 'revoked' || card.status === 'cancelled') return;
      const now = new Date().toISOString();
      const safeReason = reason.trim() || 'إلغاء بطلب الاستقبال أو الإدارة';

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/patientCards`;
        try {
          await updateDoc(doc(db, path, cardId), {
            status: 'cancelled',
            revokedAt: now,
            revokedBy: session.fullName,
            revokeReason: safeReason,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          showToast('تعذر إلغاء الكارت في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${cardId}`);
        }
      }

      setState((prev) => ({
        ...prev,
        patientCards: prev.patientCards.map((c) =>
          c.id === cardId
            ? {
                ...c,
                status: 'cancelled',
                revokedAt: now,
                revokedBy: session.fullName,
                revokeReason: safeReason,
                updatedAt: now,
              }
            : c
        ),
      }));
      await appendAudit(
        'card.revoke',
        'patientCards',
        cardId,
        `إلغاء الكارت ${card.cardNumber || cardId}${card.patientName ? ` للمريض ${card.patientName}` : ''}: ${safeReason}`,
        card.branchId
      );
      showToast('تم إلغاء الكارت نهائياً');
    },
    [session, state.patientCards, appendAudit, showToast]
  );

  const lookupCardByQrToken = useCallback(
    (rawToken: string): QrLookupResult => {
      const cleaned = rawToken.trim();
      const card = state.patientCards.find(
        (c) =>
          c.token === cleaned ||
          (c.cardNumber && c.cardNumber.toUpperCase() === cleaned.toUpperCase())
      );
      if (!card) {
        return {
          status: 'not_found',
          message: 'رمز QR أو رقم الكارت غير مسجل في هذا المركز.',
        };
      }
      if (
        session &&
        session.role !== 'system_admin' &&
        state.settings.enforceBranchIsolation &&
        card.branchId !== activeBranchId &&
        !session.branchIds.includes(card.branchId)
      ) {
        return {
          status: 'wrong_branch',
          card,
          message: 'هذا الكارت تابع لفرع آخر خارج صلاحية حسابك.',
        };
      }
      if (card.status === 'cancelled' || card.status === 'revoked') {
        const patient = card.patientId ? state.patients.find((p) => p.id === card.patientId) : undefined;
        return {
          status: 'revoked',
          card,
          patient,
          message: `هذا الكارت ملغى${card.revokeReason ? ` (${card.revokeReason})` : ''}.`,
        };
      }
      if (card.status === 'available' || !card.patientId) {
        return {
          status: 'available',
          card,
          message: `الكارت ${card.cardNumber || ''} متاح وغير مربوط بمريض بعد — يمكنك ربطه عند تسجيل مريض جديد.`,
        };
      }
      const patient = state.patients.find((p) => p.id === card.patientId);
      const today = todayYmd();
      const todayAppointments = state.appointments
        .filter(
          (a) =>
            a.patientId === card.patientId &&
            a.date === today &&
            a.status !== 'cancelled' &&
            a.branchId === activeBranchId
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

      return {
        status: 'ok',
        card,
        patient,
        todayAppointments,
        message:
          todayAppointments.length > 0
            ? `تم التحقق من الكارت المربوط — يوجد ${todayAppointments.length} موعد اليوم.`
            : 'الكارت مربوط وصالح، لكن لا يوجد موعد مجدول لهذا المريض اليوم في هذا الفرع.',
      };
    },
    [session, state.patientCards, state.patients, state.appointments, state.settings.enforceBranchIsolation, activeBranchId]
  );

  const getPatientCards = useCallback(
    (patientId: string) => state.patientCards.filter((c) => c.patientId === patientId),
    [state.patientCards]
  );

  // ---------- Patient Balance Wallet & Statement ----------
  const depositPatientWallet = useCallback(
    async (payload: {
      patientId: string;
      method: 'cash' | 'visa';
      cardRef?: string;
      amountPiasters: number;
      entryDate: string;
      cashDrawerId?: string;
      notes?: string;
    }): Promise<PatientLedgerEntry> => {
      if (!session || !getRoleMeta(session.role).canAccessFinance) {
        throw new Error('ليس لديك صلاحية تسجيل إيداعات المرضى.');
      }
      const patient = state.patients.find((p) => p.id === payload.patientId);
      if (!patient) throw new Error('ملف المريض غير موجود.');
      if (!Number.isInteger(payload.amountPiasters) || payload.amountPiasters <= 0) {
        throw new Error('أدخل مبلغ إيداع صحيح أكبر من صفر.');
      }

      const drawer = payload.cashDrawerId
        ? state.cashDrawers.find((d) => d.id === payload.cashDrawerId && d.status === 'open')
        : state.cashDrawers.find((d) => d.branchId === patient.branchId && d.status === 'open');
      if (payload.method === 'cash' && !drawer) {
        throw new Error('يرجى فتح خزنة للوردية أولاً قبل إيداع الكاش.');
      }

      const now = new Date().toISOString();
      const entryId = makeId('wlt');
      const year = (payload.entryDate || todayYmd()).slice(0, 4);
      const receiptSeq = String(state.patientLedger.length + 1).padStart(4, '0');
      const receiptNo = `WLT-${year}-${receiptSeq}`;

      let balanceBefore = Math.max(0, Math.round(patient.walletBalancePiasters ?? 0));
      let balanceAfter = balanceBefore + payload.amountPiasters;

      const entry: PatientLedgerEntry = {
        id: entryId,
        centerId: session.centerId,
        branchId: patient.branchId,
        patientId: patient.id,
        patientName: patient.fullName,
        patientFileNo: patient.fileNo,
        receiptNo,
        type: 'deposit',
        method: payload.method,
        cardRef: payload.method === 'visa' ? (payload.cardRef || '').trim() : '',
        amountPiasters: payload.amountPiasters,
        signedDeltaPiasters: payload.amountPiasters,
        balanceBeforePiasters: balanceBefore,
        balanceAfterPiasters: balanceAfter,
        cashDrawerId: drawer?.id || '',
        entryDate: payload.entryDate,
        notes: (payload.notes || '').trim(),
        recordedByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      const nextDrawerCashPay = drawer
        ? drawer.cashPaymentsPiasters + (payload.method === 'cash' ? payload.amountPiasters : 0)
        : 0;
      const nextDrawerVisa = drawer
        ? drawer.visaTotalPiasters + (payload.method === 'visa' ? payload.amountPiasters : 0)
        : 0;
      const nextExpectedCash = drawer
        ? computeExpectedDrawerCash({
            openingCashPiasters: drawer.openingCashPiasters,
            cashPaymentsPiasters: nextDrawerCashPay,
            cashRefundsPiasters: drawer.cashRefundsPiasters,
            cashExpensesPiasters: drawer.cashExpensesPiasters,
          })
        : 0;

      if (session.environment === 'production' && auth.currentUser) {
        const ptRef = doc(db, `centers/${session.centerId}/patients`, patient.id);
        const entryRef = doc(db, `centers/${session.centerId}/patientLedger`, entryId);
        const drwRef = drawer ? doc(db, `centers/${session.centerId}/cashDrawers`, drawer.id) : null;
        try {
          await runTransaction(db, async (tx) => {
            const ptSnap = await tx.get(ptRef);
            if (!ptSnap.exists()) throw new Error('ملف المريض غير موجود.');
            const liveBal = Math.max(0, Math.round(Number(ptSnap.data().walletBalancePiasters || 0)));
            const liveAfter = liveBal + payload.amountPiasters;
            balanceBefore = liveBal;
            balanceAfter = liveAfter;
            entry.balanceBeforePiasters = liveBal;
            entry.balanceAfterPiasters = liveAfter;

            const safeEntry = sanitizeForFirestore(entry as unknown as Record<string, unknown>);
            if (!drawer) delete safeEntry.cashDrawerId;

            tx.set(entryRef, {
              ...safeEntry,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser!.uid,
            });
            tx.update(ptRef, {
              walletBalancePiasters: liveAfter,
              lastLedgerEntryId: entryId,
              updatedAt: serverTimestamp(),
            });
            if (drwRef && drawer) {
              const dSnap = await tx.get(drwRef);
              if (!dSnap.exists() || dSnap.data().status !== 'open') {
                throw new Error('الخزنة المختارة ليست مفتوحة.');
              }
              const dd = dSnap.data();
              const cPay = Number(dd.cashPaymentsPiasters || 0) + (payload.method === 'cash' ? payload.amountPiasters : 0);
              const vPay = Number(dd.visaTotalPiasters || 0) + (payload.method === 'visa' ? payload.amountPiasters : 0);
              tx.update(drwRef, {
                cashPaymentsPiasters: cPay,
                visaTotalPiasters: vPay,
                expectedCashPiasters: computeExpectedDrawerCash({
                  openingCashPiasters: Number(dd.openingCashPiasters || 0),
                  cashPaymentsPiasters: cPay,
                  cashRefundsPiasters: Number(dd.cashRefundsPiasters || 0),
                  cashExpensesPiasters: Number(dd.cashExpensesPiasters || 0),
                }),
                lastMovementId: entryId,
                lastMovementType: 'wallet_deposit',
                updatedAt: serverTimestamp(),
              });
            }
          });
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'تعذر تسجيل الإيداع.', 'error');
          throw error;
        }
      }

      setState((prev) => ({
        ...prev,
        patientLedger: [entry, ...prev.patientLedger],
        patients: prev.patients.map((p) =>
          p.id === patient.id
            ? { ...p, walletBalancePiasters: balanceAfter, lastLedgerEntryId: entryId, updatedAt: now }
            : p
        ),
        cashDrawers: drawer
          ? prev.cashDrawers.map((d) =>
              d.id === drawer.id
                ? {
                    ...d,
                    cashPaymentsPiasters: nextDrawerCashPay,
                    visaTotalPiasters: nextDrawerVisa,
                    expectedCashPiasters: nextExpectedCash,
                    lastMovementId: entryId,
                    lastMovementType: 'wallet_deposit',
                    updatedAt: now,
                  }
                : d
            )
          : prev.cashDrawers,
      }));
      await appendAudit(
        'wallet.deposit',
        'patientLedger',
        entryId,
        `إيداع ${payload.method === 'cash' ? 'كاش' : 'فيزا'} في رصيد المريض ${patient.fullName} (${receiptNo})`,
        patient.branchId
      );
      showToast(`تم تسجيل الإيداع وإصدار الإيصال رقم ${receiptNo}`);
      return entry;
    },
    [session, state.patients, state.cashDrawers, state.patientLedger.length, appendAudit, showToast]
  );

  const refundPatientWallet = useCallback(
    async (payload: {
      patientId: string;
      method: 'cash' | 'visa';
      cardRef?: string;
      amountPiasters: number;
      entryDate: string;
      cashDrawerId?: string;
      notes?: string;
    }): Promise<PatientLedgerEntry> => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) {
        throw new Error('استرداد الرصيد متاح للإدارة فقط.');
      }
      const patient = state.patients.find((p) => p.id === payload.patientId);
      if (!patient) throw new Error('ملف المريض غير موجود.');
      if (!Number.isInteger(payload.amountPiasters) || payload.amountPiasters <= 0) {
        throw new Error('أدخل مبلغ استرداد صحيح أكبر من صفر.');
      }
      let balanceBefore = Math.max(0, Math.round(patient.walletBalancePiasters ?? 0));
      if (payload.amountPiasters > balanceBefore) {
        throw new Error('المبلغ يتجاوز رصيد المريض المتاح.');
      }

      const drawer = payload.method === 'cash'
        ? (payload.cashDrawerId
            ? state.cashDrawers.find((d) => d.id === payload.cashDrawerId && d.status === 'open')
            : state.cashDrawers.find((d) => d.branchId === patient.branchId && d.status === 'open'))
        : undefined;
      if (payload.method === 'cash' && !drawer) {
        throw new Error('يرجى فتح خزنة للوردية أولاً قبل الاسترداد النقدي.');
      }

      const now = new Date().toISOString();
      const entryId = makeId('wlr');
      const year = (payload.entryDate || todayYmd()).slice(0, 4);
      const receiptNo = `WLR-${year}-${String(state.patientLedger.length + 1).padStart(4, '0')}`;
      let balanceAfter = balanceBefore - payload.amountPiasters;

      const entry: PatientLedgerEntry = {
        id: entryId,
        centerId: session.centerId,
        branchId: patient.branchId,
        patientId: patient.id,
        patientName: patient.fullName,
        patientFileNo: patient.fileNo,
        receiptNo,
        type: 'refund',
        method: payload.method,
        cardRef: payload.method === 'visa' ? (payload.cardRef || '').trim() : '',
        amountPiasters: payload.amountPiasters,
        signedDeltaPiasters: -payload.amountPiasters,
        balanceBeforePiasters: balanceBefore,
        balanceAfterPiasters: balanceAfter,
        cashDrawerId: drawer?.id || '',
        entryDate: payload.entryDate,
        notes: (payload.notes || '').trim(),
        recordedByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      const nextCashRefunds = drawer ? drawer.cashRefundsPiasters + payload.amountPiasters : 0;
      const nextExpectedCash = drawer
        ? computeExpectedDrawerCash({
            openingCashPiasters: drawer.openingCashPiasters,
            cashPaymentsPiasters: drawer.cashPaymentsPiasters,
            cashRefundsPiasters: nextCashRefunds,
            cashExpensesPiasters: drawer.cashExpensesPiasters,
          })
        : 0;

      if (session.environment === 'production' && auth.currentUser) {
        const ptRef = doc(db, `centers/${session.centerId}/patients`, patient.id);
        const entryRef = doc(db, `centers/${session.centerId}/patientLedger`, entryId);
        const drwRef = drawer ? doc(db, `centers/${session.centerId}/cashDrawers`, drawer.id) : null;
        try {
          await runTransaction(db, async (tx) => {
            const ptSnap = await tx.get(ptRef);
            if (!ptSnap.exists()) throw new Error('ملف المريض غير موجود.');
            const liveBal = Math.max(0, Math.round(Number(ptSnap.data().walletBalancePiasters || 0)));
            if (payload.amountPiasters > liveBal) {
              throw new Error('المبلغ يتجاوز الرصيد الفعلي المتاح للمريض.');
            }
            balanceBefore = liveBal;
            balanceAfter = liveBal - payload.amountPiasters;
            entry.balanceBeforePiasters = liveBal;
            entry.balanceAfterPiasters = balanceAfter;

            const safeEntry = sanitizeForFirestore(entry as unknown as Record<string, unknown>);
            if (!drawer) delete safeEntry.cashDrawerId;

            tx.set(entryRef, {
              ...safeEntry,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser!.uid,
            });
            tx.update(ptRef, {
              walletBalancePiasters: balanceAfter,
              lastLedgerEntryId: entryId,
              updatedAt: serverTimestamp(),
            });
            if (drwRef && drawer) {
              const dSnap = await tx.get(drwRef);
              if (!dSnap.exists() || dSnap.data().status !== 'open') {
                throw new Error('الخزنة المختارة ليست مفتوحة.');
              }
              const dd = dSnap.data();
              const cRef = Number(dd.cashRefundsPiasters || 0) + payload.amountPiasters;
              tx.update(drwRef, {
                cashRefundsPiasters: cRef,
                expectedCashPiasters: computeExpectedDrawerCash({
                  openingCashPiasters: Number(dd.openingCashPiasters || 0),
                  cashPaymentsPiasters: Number(dd.cashPaymentsPiasters || 0),
                  cashRefundsPiasters: cRef,
                  cashExpensesPiasters: Number(dd.cashExpensesPiasters || 0),
                }),
                lastMovementId: entryId,
                lastMovementType: 'wallet_refund',
                updatedAt: serverTimestamp(),
              });
            }
          });
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'تعذر تسجيل الاسترداد.', 'error');
          throw error;
        }
      }

      setState((prev) => ({
        ...prev,
        patientLedger: [entry, ...prev.patientLedger],
        patients: prev.patients.map((p) =>
          p.id === patient.id
            ? { ...p, walletBalancePiasters: balanceAfter, lastLedgerEntryId: entryId, updatedAt: now }
            : p
        ),
        cashDrawers: drawer
          ? prev.cashDrawers.map((d) =>
              d.id === drawer.id
                ? {
                    ...d,
                    cashRefundsPiasters: nextCashRefunds,
                    expectedCashPiasters: nextExpectedCash,
                    lastMovementId: entryId,
                    lastMovementType: 'wallet_refund',
                    updatedAt: now,
                  }
                : d
            )
          : prev.cashDrawers,
      }));
      await appendAudit(
        'wallet.refund',
        'patientLedger',
        entryId,
        `استرداد ${payload.method === 'cash' ? 'كاش' : 'فيزا'} من رصيد المريض ${patient.fullName} (${receiptNo})`,
        patient.branchId
      );
      showToast(`تم تسجيل الاسترداد وإصدار الإيصال رقم ${receiptNo}`);
      return entry;
    },
    [session, state.patients, state.cashDrawers, state.patientLedger.length, appendAudit, showToast]
  );

  const getPatientLedger = useCallback(
    (patientId: string) =>
      state.patientLedger
        .filter((e) => e.patientId === patientId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.patientLedger]
  );

  // ---------- Phase 2B: Packages, Non-Duplicating Sessions, Clinical & Mounjaro ----------
  const savePackageTemplate = useCallback(
    async (
      data: Omit<PackageTemplate, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      id?: string
    ) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canManagePackageTemplates) {
        throw new Error('إضافة أو تعديل قوالب الباقات مخصص للإدارة فقط.');
      }
      const now = new Date().toISOString();
      const targetId = id || makeId('pkgtpl');
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/packageTemplates`;
        try {
          const clean = sanitizeForFirestore(data as unknown as Record<string, unknown>);
          if (id) {
            await updateDoc(doc(db, path, targetId), { ...clean, updatedAt: serverTimestamp() });
          } else {
            await setDoc(doc(db, path, targetId), {
              ...clean,
              centerId: session.centerId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          }
        } catch (error) {
          showToast('تعذر حفظ قالب الباقة في Firestore', 'error');
          handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, `${path}/${targetId}`);
        }
      }
      if (id) {
        setState((prev) => ({
          ...prev,
          packageTemplates: prev.packageTemplates.map((t) =>
            t.id === id ? { ...t, ...data, updatedAt: now } : t
          ),
        }));
        await appendAudit('package_template.update', 'packageTemplates', targetId, `تعديل قالب الباقة: ${data.name}`);
        showToast('تم تحديث قالب الباقة');
      } else {
        const record: PackageTemplate = {
          ...data,
          id: targetId,
          centerId: session.centerId,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        setState((prev) => ({ ...prev, packageTemplates: [record, ...prev.packageTemplates] }));
        await appendAudit('package_template.create', 'packageTemplates', targetId, `إضافة قالب باقة جديد: ${data.name}`);
        showToast('تم إضافة قالب الباقة');
      }
    },
    [session, appendAudit, showToast]
  );

  const assignPackageToPatient = useCallback(
    async (payload: { patientId: string; templateId: string; startDate: string; notes: string }): Promise<PatientPackage> => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      const patient = state.patients.find((p) => p.id === payload.patientId);
      const tpl = state.packageTemplates.find((t) => t.id === payload.templateId);
      if (!patient || !tpl) throw new Error('يرجى اختيار المريض والباقة.');
      const now = new Date().toISOString();
      const expiryDate = addDaysYmd(payload.startDate, tpl.validityDays);
      const record: PatientPackage = {
        id: makeId('ppkg'),
        centerId: session.centerId,
        branchId: patient.branchId,
        patientId: patient.id,
        patientName: patient.fullName,
        templateId: tpl.id,
        packageName: tpl.name,
        category: tpl.category,
        totalSessions: tpl.totalSessions,
        usedSessions: 0,
        remainingSessions: tpl.totalSessions,
        pricePiasters: tpl.pricePiasters,
        startDate: payload.startDate,
        expiryDate,
        allowFreeze: tpl.allowFreeze,
        maxFreezeDays: tpl.maxFreezeDays,
        usedFreezeDays: 0,
        status: 'active',
        freezeHistory: [],
        transferHistory: [],
        notes: payload.notes,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/patientPackages`;
        try {
          await setDoc(doc(db, path, record.id), {
            ...sanitizeForFirestore(record as unknown as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser.uid,
          });
        } catch (error) {
          showToast('تعذر إسناد الباقة في Firestore', 'error');
          handleFirestoreError(error, OperationType.CREATE, `${path}/${record.id}`);
        }
      }
      setState((prev) => ({ ...prev, patientPackages: [record, ...prev.patientPackages] }));
      await appendAudit('patient_package.assign', 'patientPackages', record.id, `إسناد ${tpl.name} للمريض ${patient.fullName}`, patient.branchId);
      showToast('تم إسناد الباقة للمريض بنجاح');
      return record;
    },
    [session, state.patients, state.packageTemplates, appendAudit, showToast]
  );

  const freezePatientPackage = useCallback(
    async (packageId: string, reason: string) => {
      if (!session) return;
      const pkg = state.patientPackages.find((p) => p.id === packageId);
      if (!pkg) return;
      if (!pkg.allowFreeze) throw new Error('هذه الباقة لا تسمح بالتجميد.');
      if (pkg.status !== 'active') throw new Error('يمكن تجميد الباقات النشطة فقط.');
      const today = todayYmd();
      const now = new Date().toISOString();
      const nextHistory = [
        ...pkg.freezeHistory,
        { startDate: today, reason: reason.trim() || 'طلب تجميد من المريض', byName: session.fullName },
      ];
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/patientPackages`;
        try {
          await updateDoc(doc(db, path, packageId), {
            status: 'frozen',
            activeFreezeStart: today,
            freezeHistory: nextHistory,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          showToast('تعذر تجميد الباقة في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${packageId}`);
        }
      }
      setState((prev) => ({
        ...prev,
        patientPackages: prev.patientPackages.map((p) =>
          p.id === packageId
            ? { ...p, status: 'frozen', activeFreezeStart: today, freezeHistory: nextHistory, updatedAt: now }
            : p
        ),
      }));
      await appendAudit('patient_package.freeze', 'patientPackages', packageId, `تجميد باقة ${pkg.packageName} (${pkg.patientName}): ${reason}`, pkg.branchId);
      showToast('تم تجميد الباقة وإيقاف الخصم مؤقتاً');
    },
    [session, state.patientPackages, appendAudit, showToast]
  );

  const unfreezePatientPackage = useCallback(
    async (packageId: string) => {
      if (!session) return;
      const pkg = state.patientPackages.find((p) => p.id === packageId);
      if (!pkg || pkg.status !== 'frozen') return;
      const today = todayYmd();
      const now = new Date().toISOString();
      const freezeStart = pkg.activeFreezeStart || today;
      const { addedDays, newExpiryDate } = computeExtendedExpiryAfterFreeze(pkg.expiryDate, freezeStart, today);
      const allowedAdd = pkg.maxFreezeDays > 0
        ? Math.min(addedDays, Math.max(0, pkg.maxFreezeDays - pkg.usedFreezeDays))
        : addedDays;
      const finalExpiry = allowedAdd === addedDays
        ? newExpiryDate
        : addDaysYmd(pkg.expiryDate, allowedAdd);
      const nextUsedFreeze = pkg.usedFreezeDays + allowedAdd;
      const nextHistory = pkg.freezeHistory.map((h, i) =>
        i === pkg.freezeHistory.length - 1 && !h.endDate
          ? { ...h, endDate: today, daysAdded: allowedAdd }
          : h
      );
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/patientPackages`;
        try {
          await updateDoc(doc(db, path, packageId), {
            status: 'active',
            activeFreezeStart: '',
            expiryDate: finalExpiry,
            usedFreezeDays: nextUsedFreeze,
            freezeHistory: nextHistory,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          showToast('تعذر إلغاء تجميد الباقة في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${packageId}`);
        }
      }
      setState((prev) => ({
        ...prev,
        patientPackages: prev.patientPackages.map((p) =>
          p.id === packageId
            ? {
                ...p,
                status: 'active',
                activeFreezeStart: '',
                expiryDate: finalExpiry,
                usedFreezeDays: nextUsedFreeze,
                freezeHistory: nextHistory,
                updatedAt: now,
              }
            : p
        ),
      }));
      await appendAudit('patient_package.unfreeze', 'patientPackages', packageId, `فك تجميد باقة ${pkg.packageName} وتمديد الصلاحية ${allowedAdd} يوم حتى ${finalExpiry}`, pkg.branchId);
      showToast(`تم فك التجميد وتمديد الصلاحية حتى ${finalExpiry}`);
    },
    [session, state.patientPackages, appendAudit, showToast]
  );

  const transferPatientPackage = useCallback(
    async (packageId: string, toBranchId: string, reason: string) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canManagePackageTemplates) {
        throw new Error('نقل الباقات بين الفروع مخصص للإدارة فقط.');
      }
      const pkg = state.patientPackages.find((p) => p.id === packageId);
      if (!pkg) return;
      if (pkg.branchId === toBranchId) throw new Error('الباقة موجودة بالفعل في هذا الفرع.');
      const now = new Date().toISOString();
      const nextTransfers = [
        ...pkg.transferHistory,
        {
          fromBranchId: pkg.branchId,
          toBranchId,
          transferredAt: now,
          reason: reason.trim() || 'نقل بطلب المريض',
          byName: session.fullName,
        },
      ];
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/patientPackages`;
        try {
          await updateDoc(doc(db, path, packageId), {
            branchId: toBranchId,
            transferHistory: nextTransfers,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          showToast('تعذر نقل الباقة في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${packageId}`);
        }
      }
      setState((prev) => ({
        ...prev,
        patientPackages: prev.patientPackages.map((p) =>
          p.id === packageId
            ? { ...p, branchId: toBranchId, transferHistory: nextTransfers, updatedAt: now }
            : p
        ),
      }));
      await appendAudit('patient_package.transfer', 'patientPackages', packageId, `نقل باقة ${pkg.packageName} من ${pkg.branchId} إلى ${toBranchId}`, toBranchId);
      showToast('تم نقل الباقة إلى الفرع الجديد مع توثيق السجل');
    },
    [session, state.patientPackages, appendAudit, showToast]
  );

  const deductPackageSession = useCallback(
    async (payload: {
      patientPackageId: string;
      idempotencyKey: string;
      serviceName: string;
      appointmentId?: string;
      sessionDate: string;
      notes: string;
    }): Promise<SessionRecord> => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      const cleanKey = payload.idempotencyKey.trim();
      if (cleanKey.length < 3) throw new Error('مفتاح منع التكرار غير صالح.');
      const pkgLocal = state.patientPackages.find((p) => p.id === payload.patientPackageId);
      if (!pkgLocal) throw new Error('لم يتم العثور على الباقة.');

      const sessionId = makeDeterministicSessionId(pkgLocal.id, cleanKey);
      const now = new Date().toISOString();
      const today = todayYmd();

      if (state.sessions.some((s) => s.id === sessionId)) {
        const msg = 'تم خصم هذه الجلسة مسبقاً — النظام يمنع الخصم المكرر تلقائياً.';
        showToast(msg, 'error');
        throw new Error(msg);
      }

      const eligibility = canDeductFromPackage(pkgLocal, today);
      if (!eligibility.allowed) {
        const msg = eligibility.reason || 'لا يمكن خصم جلسة من هذه الباقة.';
        showToast(msg, 'error');
        throw new Error(msg);
      }

      const newSession: SessionRecord = {
        id: sessionId,
        centerId: session.centerId,
        branchId: pkgLocal.branchId,
        patientId: pkgLocal.patientId,
        patientName: pkgLocal.patientName,
        patientPackageId: pkgLocal.id,
        packageName: pkgLocal.packageName,
        idempotencyKey: cleanKey,
        ...(payload.appointmentId ? { appointmentId: payload.appointmentId } : {}),
        serviceName: payload.serviceName,
        performedByName: session.fullName,
        sessionDate: payload.sessionDate,
        notes: payload.notes,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      let nextUsed = pkgLocal.usedSessions + 1;
      let nextRemaining = Math.max(0, pkgLocal.remainingSessions - 1);
      let nextStatus: PatientPackage['status'] = nextRemaining === 0 ? 'completed' : 'active';

      if (session.environment === 'production' && auth.currentUser) {
        const uid = auth.currentUser.uid;
        const sesRef = doc(db, `centers/${session.centerId}/sessions`, sessionId);
        const pkgRef = doc(db, `centers/${session.centerId}/patientPackages`, pkgLocal.id);
        try {
          await runTransaction(db, async (tx) => {
            const [sesSnap, pkgSnap] = await Promise.all([tx.get(sesRef), tx.get(pkgRef)]);
            if (sesSnap.exists()) {
              throw new Error('DEDUP:تم خصم هذه الجلسة مسبقاً — النظام يمنع الخصم المكرر تلقائياً.');
            }
            if (!pkgSnap.exists()) {
              throw new Error('DEDUP:لم يتم العثور على الباقة في قاعدة البيانات.');
            }
            const pkgData = pkgSnap.data() as PatientPackage;
            const txCheck = canDeductFromPackage(pkgData, today);
            if (!txCheck.allowed) {
              throw new Error(`DEDUP:${txCheck.reason || 'لا يمكن خصم جلسة.'}`);
            }
            nextUsed = pkgData.usedSessions + 1;
            nextRemaining = Math.max(0, pkgData.remainingSessions - 1);
            nextStatus = nextRemaining === 0 ? 'completed' : 'active';

            tx.set(sesRef, {
              ...sanitizeForFirestore(newSession as unknown as Record<string, unknown>),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: uid,
            });
            tx.update(pkgRef, {
              usedSessions: nextUsed,
              remainingSessions: nextRemaining,
              lastSessionId: sessionId,
              status: nextStatus,
              updatedAt: serverTimestamp(),
            });
          });
        } catch (error) {
          if (error instanceof Error && error.message.startsWith('DEDUP:')) {
            const cleanMsg = error.message.replace('DEDUP:', '');
            showToast(cleanMsg, 'error');
            throw new Error(cleanMsg);
          }
          showToast('تعذر خصم الجلسة في Firestore', 'error');
          handleFirestoreError(error, OperationType.WRITE, `centers/${session.centerId}/sessions/${sessionId}`);
        }
      }

      setState((prev) => ({
        ...prev,
        sessions: [newSession, ...prev.sessions],
        patientPackages: prev.patientPackages.map((p) =>
          p.id === pkgLocal.id
            ? {
                ...p,
                usedSessions: nextUsed,
                remainingSessions: nextRemaining,
                lastSessionId: sessionId,
                status: nextStatus,
                updatedAt: now,
              }
            : p
        ),
      }));
      await appendAudit(
        'session.deduct',
        'sessions',
        sessionId,
        `خصم جلسة (${payload.serviceName}) من باقة ${pkgLocal.packageName} — المتبقي: ${nextRemaining}`,
        pkgLocal.branchId
      );
      showToast(`تم خصم الجلسة ذرياً — المتبقي: ${nextRemaining}`);
      return newSession;
    },
    [session, state.patientPackages, state.sessions, appendAudit, showToast]
  );

  // Generic helper for medical sub-collection creates
  const createClinicalRecord = useCallback(
    async <T extends { id: string; centerId: string; branchId: string; patientId: string; createdAt: string; updatedAt: string; createdBy: string }>(
      colName: 'visits' | 'labResults' | 'measurements' | 'dietPlans' | 'physioAssessments' | 'exercisePlans',
      patientId: string,
      prefix: string,
      fields: Record<string, unknown>,
      auditAction: string,
      auditSummary: string,
      toastText: string
    ) => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      if (!getRoleMeta(session.role).canEditMedical) {
        throw new Error('هذه الصلاحية مخصصة للطبيب والأخصائي فقط.');
      }
      const patient = state.patients.find((p) => p.id === patientId);
      if (!patient) throw new Error('لم يتم العثور على المريض.');
      const now = new Date().toISOString();
      const record = {
        ...fields,
        id: makeId(prefix),
        centerId: session.centerId,
        branchId: patient.branchId,
        patientId,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      } as T;

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/${colName}`;
        try {
          await setDoc(doc(db, path, record.id), {
            ...sanitizeForFirestore(record as unknown as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser.uid,
          });
        } catch (error) {
          showToast('تعذر حفظ السجل الطبي في Firestore', 'error');
          handleFirestoreError(error, OperationType.CREATE, `${path}/${record.id}`);
        }
      }
      setState((prev) => ({
        ...prev,
        [colName]: [record, ...(prev[colName] as unknown as T[])],
      }));
      await appendAudit(auditAction, colName, record.id, auditSummary, patient.branchId);
      showToast(toastText);
    },
    [session, state.patients, appendAudit, showToast]
  );

  const addClinicalVisit = useCallback(
    async (patientId: string, data: Omit<ClinicalVisit, 'id' | 'centerId' | 'branchId' | 'patientId' | 'clinicianName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => {
      await createClinicalRecord<ClinicalVisit>(
        'visits',
        patientId,
        'vis',
        { ...data, clinicianName: session?.fullName || '' },
        'visit.create',
        `تسجيل ${data.visitType === 'initial' ? 'كشف مبدئي' : 'متابعة'}: ${data.chiefComplaint}`,
        'تم تسجيل الكشف/المتابعة في الملف الطبي'
      );
    },
    [createClinicalRecord, session?.fullName]
  );

  const addLabResult = useCallback(
    async (patientId: string, data: Omit<LabResult, 'id' | 'centerId' | 'branchId' | 'patientId' | 'createdAt' | 'updatedAt' | 'createdBy'>) => {
      await createClinicalRecord<LabResult>(
        'labResults',
        patientId,
        'lab',
        data as unknown as Record<string, unknown>,
        'lab.create',
        `إضافة نتيجة تحليل: ${data.testName} (${data.value} ${data.unit})`,
        'تم حفظ نتيجة التحليل'
      );
    },
    [createClinicalRecord]
  );

  const addMeasurement = useCallback(
    async (patientId: string, data: Omit<MeasurementRecord, 'id' | 'centerId' | 'branchId' | 'patientId' | 'bmi' | 'recordedByName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => {
      const bmi = computeBmi(data.weightKg, data.heightCm);
      await createClinicalRecord<MeasurementRecord>(
        'measurements',
        patientId,
        'meas',
        { ...data, ...(bmi !== null ? { bmi } : {}), recordedByName: session?.fullName || '' },
        'measurement.create',
        `تسجيل قياس وزن/InBody: ${data.weightKg} كجم${bmi ? ` (BMI ${bmi})` : ''}`,
        'تم تسجيل القياسات وحساب مؤشر الكتلة'
      );
    },
    [createClinicalRecord, session?.fullName]
  );

  const addDietPlan = useCallback(
    async (patientId: string, data: Omit<DietPlan, 'id' | 'centerId' | 'branchId' | 'patientId' | 'status' | 'createdByName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => {
      await createClinicalRecord<DietPlan>(
        'dietPlans',
        patientId,
        'diet',
        { ...data, status: 'active', createdByName: session?.fullName || '' },
        'diet.create',
        `إضافة نظام غذائي: ${data.title}`,
        'تم حفظ النظام الغذائي'
      );
    },
    [createClinicalRecord, session?.fullName]
  );

  const addPhysioAssessment = useCallback(
    async (patientId: string, data: Omit<PhysioAssessment, 'id' | 'centerId' | 'branchId' | 'patientId' | 'clinicianName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => {
      await createClinicalRecord<PhysioAssessment>(
        'physioAssessments',
        patientId,
        'phy',
        { ...data, clinicianName: session?.fullName || '' },
        'physio.create',
        `تقييم علاج طبيعي: ${data.chiefArea} (ألم ${data.painScore}/10)`,
        'تم حفظ تقييم العلاج الطبيعي'
      );
    },
    [createClinicalRecord, session?.fullName]
  );

  const addExercisePlan = useCallback(
    async (patientId: string, data: Omit<ExercisePlan, 'id' | 'centerId' | 'branchId' | 'patientId' | 'status' | 'createdByName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => {
      await createClinicalRecord<ExercisePlan>(
        'exercisePlans',
        patientId,
        'ex',
        { ...data, status: 'active', createdByName: session?.fullName || '' },
        'exercise.create',
        `برنامج تمارين: ${data.title} (${data.exercises.length} تمرين)`,
        'تم حفظ برنامج التمارين'
      );
    },
    [createClinicalRecord, session?.fullName]
  );

  // ---------- Mounjaro (Doctor & System Admin ONLY; ZERO dose suggestions; NO expired batch) ----------
  const createPrescription = useCallback(
    async (patientId: string, data: Omit<Prescription, 'id' | 'centerId' | 'branchId' | 'patientId' | 'status' | 'doctorName' | 'createdAt' | 'updatedAt' | 'createdBy'>) => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      if (!getRoleMeta(session.role).canPrescribeInjections) {
        throw new Error('إصدار وصفات مونجارو مخصص للطبيب المعالج فقط.');
      }
      if (!data.doseText.trim()) throw new Error('يجب على الطبيب كتابة الجرعة يدوياً.');
      if (!data.contraindicationConfirmed) throw new Error('يجب تأكيد مراجعة الموانع الطبية أولاً.');
      const patient = state.patients.find((p) => p.id === patientId);
      if (!patient) throw new Error('لم يتم العثور على المريض.');

      const now = new Date().toISOString();
      const record: Prescription = {
        ...data,
        id: makeId('rx'),
        centerId: session.centerId,
        branchId: patient.branchId,
        patientId,
        status: 'active',
        doctorName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/prescriptions`;
        try {
          await setDoc(doc(db, path, record.id), {
            ...sanitizeForFirestore(record as unknown as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser.uid,
          });
        } catch (error) {
          showToast('تعذر حفظ الوصفة في Firestore', 'error');
          handleFirestoreError(error, OperationType.CREATE, `${path}/${record.id}`);
        }
      }
      setState((prev) => ({ ...prev, prescriptions: [record, ...prev.prescriptions] }));
      await appendAudit('prescription.create', 'prescriptions', record.id, `إصدار وصفة ${data.medicationName} بجرعة يدوية (${data.doseText}) للمريض ${patient.fullName}`, patient.branchId);
      showToast('تم حفظ الوصفة الطبية بنجاح');
    },
    [session, state.patients, appendAudit, showToast]
  );

  const updatePrescriptionStatus = useCallback(
    async (rxId: string, status: Prescription['status'], stopReason?: string) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canPrescribeInjections) {
        throw new Error('تعديل حالة الوصفة مخصص للطبيب فقط.');
      }
      const rx = state.prescriptions.find((r) => r.id === rxId);
      if (!rx) return;
      const now = new Date().toISOString();
      const patch = {
        status,
        ...(stopReason !== undefined ? { stopReason } : {}),
      };
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/prescriptions`;
        try {
          await updateDoc(doc(db, path, rxId), { ...patch, updatedAt: serverTimestamp() });
        } catch (error) {
          showToast('تعذر تحديث الوصفة في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${rxId}`);
        }
      }
      setState((prev) => ({
        ...prev,
        prescriptions: prev.prescriptions.map((r) => (r.id === rxId ? { ...r, ...patch, updatedAt: now } : r)),
      }));
      await appendAudit('prescription.status', 'prescriptions', rxId, `تغيير حالة وصفة ${rx.medicationName} إلى ${status}`, rx.branchId);
      showToast('تم تحديث حالة الوصفة');
    },
    [session, state.prescriptions, appendAudit, showToast]
  );

  const dispenseInjection = useCallback(
    async (
      patientId: string,
      data: Omit<InjectionRecord, 'id' | 'centerId' | 'branchId' | 'patientId' | 'medicationName' | 'doseText' | 'doctorName' | 'createdAt' | 'updatedAt' | 'createdBy'>
    ) => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      if (!getRoleMeta(session.role).canPrescribeInjections) {
        throw new Error('صرف وتسجيل حقن مونجارو مخصص للطبيب المعالج فقط.');
      }
      const patient = state.patients.find((p) => p.id === patientId);
      const rx = state.prescriptions.find((r) => r.id === data.prescriptionId);
      if (!patient || !rx) throw new Error('يرجى اختيار وصفة طبية صالحة.');
      if (rx.patientId !== patientId) throw new Error('الوصفة المختارة لا تخص هذا المريض.');
      if (rx.status !== 'active') throw new Error('لا يمكن الصرف من وصفة موقوفة أو مكتملة.');
      const batchLocal = state.stockBatches.find((b) => b.id === data.stockBatchId);
      if (!batchLocal) throw new Error('يجب اختيار تشغيلة مسجلة في المخزن.');
      if (batchLocal.branchId !== patient.branchId) throw new Error('التشغيلة المختارة لا تتبع هذا الفرع.');
      if (batchLocal.quarantined) throw new Error('ممنوع صرف تشغيلة محجورة.');
      if (batchLocal.quantity <= 0) throw new Error('رصيد التشغيلة المختارة صفر.');
      const today = todayYmd();
      if (isBatchExpired(batchLocal.expiryDate, data.injectionDate) || isBatchExpired(batchLocal.expiryDate, today)) {
        const msg = `ممنوع صرف تشغيلة منتهية الصلاحية (${batchLocal.batchNumber} — انتهت في ${batchLocal.expiryDate}).`;
        showToast(msg, 'error');
        throw new Error(msg);
      }

      const now = new Date().toISOString();
      const record: InjectionRecord = {
        ...data,
        id: makeId('inj'),
        centerId: session.centerId,
        branchId: patient.branchId,
        patientId,
        stockBatchId: batchLocal.id,
        batchNumber: batchLocal.batchNumber,
        expiryDate: batchLocal.expiryDate,
        medicationName: rx.medicationName,
        doseText: rx.doseText,
        doctorName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      if (session.environment === 'production' && auth.currentUser) {
        const uid = auth.currentUser.uid;
        const injRef = doc(db, `centers/${session.centerId}/injections`, record.id);
        const rxRef = doc(db, `centers/${session.centerId}/prescriptions`, rx.id);
        const batchRef = doc(db, `centers/${session.centerId}/stockBatches`, batchLocal.id);
        try {
          await runTransaction(db, async (tx) => {
            const [rxSnap, batchSnap] = await Promise.all([tx.get(rxRef), tx.get(batchRef)]);
            if (!rxSnap.exists() || rxSnap.data().status !== 'active' || rxSnap.data().patientId !== patientId) {
              throw new Error('RX_BLOCK:الوصفة غير نشطة أو لا تخص هذا المريض.');
            }
            if (!batchSnap.exists()) {
              throw new Error('RX_BLOCK:وثيقة التشغيلة غير موجودة في المخزن.');
            }
            const liveBatch = batchSnap.data() as StockBatch;
            if (liveBatch.quarantined) {
              throw new Error('RX_BLOCK:التشغيلة محجورة ولا يجوز صرفها.');
            }
            if (liveBatch.quantity <= 0) {
              throw new Error('RX_BLOCK:رصيد التشغيلة غير كافٍ.');
            }
            if (isBatchExpired(liveBatch.expiryDate, today)) {
              throw new Error(`RX_BLOCK:ممنوع صرف تشغيلة منتهية الصلاحية (${liveBatch.batchNumber} — ${liveBatch.expiryDate}).`);
            }
            tx.set(injRef, {
              ...sanitizeForFirestore({
                ...record,
                doseText: String(rxSnap.data().doseText),
                medicationName: String(rxSnap.data().medicationName),
                batchNumber: liveBatch.batchNumber,
                expiryDate: liveBatch.expiryDate,
              } as unknown as Record<string, unknown>),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: uid,
            });
          });
        } catch (error) {
          if (error instanceof Error && error.message.startsWith('RX_BLOCK:')) {
            const msg = error.message.replace('RX_BLOCK:', '');
            showToast(msg, 'error');
            throw new Error(msg);
          }
          showToast('تعذر تسجيل جرعة مونجارو في Firestore', 'error');
          handleFirestoreError(error, OperationType.CREATE, `centers/${session.centerId}/injections/${record.id}`);
        }
      }

      setState((prev) => ({ ...prev, injections: [record, ...prev.injections] }));
      await appendAudit(
        'injection.dispense',
        'injections',
        record.id,
        `صرف ${rx.medicationName} (${rx.doseText}) — تشغيلة ${batchLocal.batchNumber} صالحة حتى ${batchLocal.expiryDate}`,
        patient.branchId
      );
      showToast('تم تسجيل صرف الجرعة وتوثيق التشغيلة');
    },
    [session, state.patients, state.prescriptions, state.stockBatches, appendAudit, showToast]
  );

  const updateInjectionSideEffects = useCallback(
    async (
      injId: string,
      patch: { sideEffects: string[]; sideEffectSeverity: SideEffectSeverity; sideEffectNotes: string }
    ) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canPrescribeInjections) {
        throw new Error('تحديث الأعراض الجانبية مخصص للطبيب فقط.');
      }
      const inj = state.injections.find((i) => i.id === injId);
      if (!inj) return;
      const now = new Date().toISOString();
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/injections`;
        try {
          await updateDoc(doc(db, path, injId), { ...patch, updatedAt: serverTimestamp() });
        } catch (error) {
          showToast('تعذر تحديث الأعراض الجانبية في Firestore', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${injId}`);
        }
      }
      setState((prev) => ({
        ...prev,
        injections: prev.injections.map((i) => (i.id === injId ? { ...i, ...patch, updatedAt: now } : i)),
      }));
      await appendAudit('injection.side_effects', 'injections', injId, `تحديث الأعراض الجانبية (${patch.sideEffectSeverity}) للتشغيلة ${inj.batchNumber}`, inj.branchId);
      showToast('تم تحديث الأعراض الجانبية');
    },
    [session, state.injections, appendAudit, showToast]
  );

  // ---------- Settings ----------
  // ---------- Phase 2C Mutations: Finance, Cash Drawers, Refunds, Coupons, Expenses, HR & Commissions ----------

  const createInvoice = useCallback(
    async (payload: {
      patientId: string;
      items: InvoiceItem[];
      discountType: 'none' | 'fixed' | 'percent';
      discountValue: number;
      discountReason: string;
      couponCode: string;
      notes: string;
      createInstallmentsCount?: number;
      downPaymentPiasters?: number;
      firstDueDate?: string;
    }): Promise<Invoice> => {
      if (!session) throw new Error('يرجى تسجيل الدخول أولاً.');
      const roleMeta = getRoleMeta(session.role);
      if (!roleMeta.canAccessFinance) {
        showToast('ليس لديك صلاحية إصدار الفواتير.', 'error');
        throw new Error('Unauthorized');
      }
      const patient = state.patients.find((p) => p.id === payload.patientId);
      if (!patient) throw new Error('لم يتم العثور على المريض.');
      const validItems = payload.items.filter((it) => it.description.trim() && it.quantity > 0 && it.unitPricePiasters >= 0);
      if (validItems.length === 0) throw new Error('أضف بنداً واحداً على الأقل للفاتورة.');

      const baseTotals = computeInvoiceTotals(validItems, 'none', 0);
      const today = todayYmd();
      let appliedCoupon: Coupon | undefined;
      let discountType: Invoice['discountType'] = payload.discountType;
      let discountValue = payload.discountValue;
      let discountPiasters = 0;
      let discountReason = payload.discountReason.trim();
      let couponCode = '';

      if (payload.couponCode.trim()) {
        const codeUpper = payload.couponCode.trim().toUpperCase();
        const found = state.coupons.find(
          (c) => c.code === codeUpper && (c.branchId === 'all' || c.branchId === patient.branchId)
        );
        const evalRes = evaluateCoupon(found, baseTotals.subtotalPiasters, today);
        if (!evalRes.valid || !found) {
          throw new Error(evalRes.reason || 'الكوبون غير صالح.');
        }
        appliedCoupon = found;
        couponCode = found.code;
        discountType = found.type;
        discountValue = found.value;
        discountPiasters = evalRes.discountPiasters;
        discountReason = discountReason || `كوبون ${found.code}`;
      } else {
        const manualTotals = computeInvoiceTotals(validItems, payload.discountType, payload.discountValue);
        discountPiasters = manualTotals.discountPiasters;
      }

      const effectivePct =
        baseTotals.subtotalPiasters > 0
          ? Math.round((discountPiasters / baseTotals.subtotalPiasters) * 1000) / 10
          : 0;
      const requiresApproval = needsDiscountApproval(
        session.role,
        Boolean(appliedCoupon),
        effectivePct,
        discountPiasters
      );
      const discountStatus: DiscountApprovalStatus =
        discountPiasters <= 0 ? 'none' : requiresApproval ? 'pending' : 'approved';
      const totalPiasters =
        discountStatus === 'pending'
          ? baseTotals.subtotalPiasters
          : Math.max(0, baseTotals.subtotalPiasters - discountPiasters);

      const now = new Date().toISOString();
      const id = makeId('inv');
      const invoiceNo = `INV-${today.slice(0, 4)}-${String(1000 + state.invoices.length + 1)}`;
      const invoice: Invoice = {
        id,
        centerId: session.centerId,
        branchId: patient.branchId,
        invoiceNo,
        patientId: patient.id,
        patientName: patient.fullName,
        patientFileNo: patient.fileNo,
        issueDate: today,
        items: validItems,
        subtotalPiasters: baseTotals.subtotalPiasters,
        discountType,
        discountValue,
        discountPiasters,
        discountReason,
        couponId: appliedCoupon?.id,
        couponCode,
        discountStatus,
        discountApprovedBy: discountStatus === 'approved' ? session.fullName : undefined,
        totalPiasters,
        paidPiasters: 0,
        refundedPiasters: 0,
        remainingPiasters: totalPiasters,
        status: totalPiasters === 0 ? 'paid' : 'unpaid',
        notes: payload.notes.trim(),
        createdByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      // Optional installment schedule
      const newInstallments: InstallmentRecord[] = [];
      const instCount = Math.floor(payload.createInstallmentsCount || 0);
      if (instCount > 0) {
        const down = Math.max(0, Math.min(totalPiasters, Math.round(payload.downPaymentPiasters || 0)));
        const rem = Math.max(0, totalPiasters - down);
        if (rem > 0) {
          const parts = buildInstallmentAmounts(rem, instCount);
          const firstDue = payload.firstDueDate || addDaysYmd(today, 30);
          parts.forEach((amt, idx) => {
            newInstallments.push({
              id: makeId(`inst${idx + 1}`),
              centerId: session.centerId,
              branchId: patient.branchId,
              invoiceId: id,
              invoiceNo,
              patientId: patient.id,
              patientName: patient.fullName,
              installmentNo: idx + 1,
              totalCount: parts.length,
              dueDate: addDaysYmd(firstDue, idx * 30),
              amountPiasters: amt,
              paidPiasters: 0,
              status: 'pending',
              notes: `قسط ${idx + 1} من ${parts.length} للفاتورة ${invoiceNo}`,
              createdAt: now,
              updatedAt: now,
              createdBy: session.uid,
            });
          });
        }
      }

      if (session.environment === 'production' && auth.currentUser) {
        const batch = writeBatch(db);
        const invRef = doc(db, `centers/${session.centerId}/invoices`, id);
        batch.set(invRef, {
          ...sanitizeForFirestore(invoice as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
        if (appliedCoupon) {
          const cpnRef = doc(db, `centers/${session.centerId}/coupons`, appliedCoupon.id);
          batch.update(cpnRef, {
            usedCount: appliedCoupon.usedCount + 1,
            updatedAt: serverTimestamp(),
          });
        }
        for (const inst of newInstallments) {
          batch.set(doc(db, `centers/${session.centerId}/installments`, inst.id), {
            ...sanitizeForFirestore(inst as unknown as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser.uid,
          });
        }
        try {
          await batch.commit();
        } catch (error) {
          showToast('تعذر حفظ الفاتورة في Firestore', 'error');
          handleFirestoreError(error, OperationType.CREATE, `centers/${session.centerId}/invoices/${id}`);
          throw error;
        }
      }

      setState((prev) => ({
        ...prev,
        invoices: [invoice, ...prev.invoices],
        installments: [...newInstallments, ...prev.installments],
        coupons: appliedCoupon
          ? prev.coupons.map((c) => (c.id === appliedCoupon!.id ? { ...c, usedCount: c.usedCount + 1 } : c))
          : prev.coupons,
      }));
      await appendAudit(
        'invoice.create',
        'invoices',
        id,
        `إصدار فاتورة ${invoiceNo} للمريض ${patient.fullName}${discountStatus === 'pending' ? ' (خصم بانتظار الموافقة)' : ''}`
      );
      showToast(
        discountStatus === 'pending'
          ? 'تم إصدار الفاتورة — الخصم اليدوي بانتظار موافقة مدير الفرع.'
          : 'تم إصدار الفاتورة بنجاح.'
      );
      return invoice;
    },
    [session, state.patients, state.coupons, state.invoices.length, appendAudit, showToast]
  );

  const approveInvoiceDiscount = useCallback(
    async (invoiceId: string, decision: 'approved' | 'rejected') => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) {
        showToast('اعتماد الخصم متاح لمدير الفرع ومدير النظام فقط.', 'error');
        return;
      }
      const inv = state.invoices.find((i) => i.id === invoiceId);
      if (!inv || inv.discountStatus !== 'pending') return;
      const newTotal =
        decision === 'approved' ? Math.max(0, inv.subtotalPiasters - inv.discountPiasters) : inv.subtotalPiasters;
      const newRemaining = Math.max(0, newTotal - inv.paidPiasters);
      const newStatus: Invoice['status'] =
        inv.paidPiasters >= newTotal ? 'paid' : inv.paidPiasters > 0 ? 'partial' : 'unpaid';
      const now = new Date().toISOString();

      if (session.environment === 'production' && auth.currentUser) {
        try {
          await updateDoc(doc(db, `centers/${session.centerId}/invoices`, invoiceId), {
            discountStatus: decision,
            discountApprovedBy: session.fullName,
            totalPiasters: newTotal,
            remainingPiasters: newRemaining,
            status: newStatus,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          showToast('تعذر تحديث حالة الخصم.', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `centers/${session.centerId}/invoices/${invoiceId}`);
          return;
        }
      }

      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((i) =>
          i.id === invoiceId
            ? {
                ...i,
                discountStatus: decision,
                discountApprovedBy: session.fullName,
                totalPiasters: newTotal,
                remainingPiasters: newRemaining,
                status: newStatus,
                updatedAt: now,
              }
            : i
        ),
      }));
      await appendAudit(
        `invoice.discount_${decision}`,
        'invoices',
        invoiceId,
        `${decision === 'approved' ? 'اعتماد' : 'رفض'} خصم الفاتورة ${inv.invoiceNo}`
      );
      showToast(decision === 'approved' ? 'تم اعتماد الخصم وتحديث صافي الفاتورة.' : 'تم رفض الخصم اليدوي.');
    },
    [session, state.invoices, appendAudit, showToast]
  );

  const recordPayment = useCallback(
    async (payload: {
      invoiceId: string;
      method: PaymentMethod;
      cardRef: string;
      amountPiasters: number;
      paidDate: string;
      cashDrawerId?: string;
      installmentId?: string;
      notes: string;
    }) => {
      if (!session || !getRoleMeta(session.role).canAccessFinance) {
        throw new Error('ليس لديك صلاحية تسجيل المدفوعات.');
      }
      const inv = state.invoices.find((i) => i.id === payload.invoiceId);
      if (!inv) throw new Error('الفاتورة غير موجودة.');
      if (inv.status === 'cancelled') throw new Error('لا يمكن التحصيل على فاتورة ملغاة.');
      if (inv.discountStatus === 'pending') {
        throw new Error('الخصم اليدوي بانتظار موافقة مدير الفرع قبل التحصيل.');
      }
      if (!Number.isInteger(payload.amountPiasters) || payload.amountPiasters <= 0) {
        throw new Error('مبلغ التحصيل غير صحيح.');
      }
      if (payload.amountPiasters > inv.remainingPiasters) {
        throw new Error('المبلغ يتجاوز المتبقي على الفاتورة.');
      }

      const isWallet = payload.method === 'wallet';
      const targetPatient = state.patients.find((p) => p.id === inv.patientId);
      if (isWallet) {
        if (!targetPatient) throw new Error('ملف المريض غير موجود.');
        const currentWallet = Math.max(0, Math.round(targetPatient.walletBalancePiasters ?? 0));
        if (payload.amountPiasters > currentWallet) {
          throw new Error('رصيد المريض غير كافٍ لسداد هذا المبلغ.');
        }
      }

      const drawer = isWallet
        ? undefined
        : payload.cashDrawerId
          ? state.cashDrawers.find((d) => d.id === payload.cashDrawerId && d.status === 'open')
          : state.cashDrawers.find((d) => d.branchId === inv.branchId && d.status === 'open');
      if (payload.method === 'cash' && !drawer) {
        throw new Error('يرجى فتح خزنة للوردية أولاً قبل تحصيل الكاش.');
      }

      const now = new Date().toISOString();
      const payId = makeId('pay');
      const walletLedgerId = isWallet ? makeId('wld') : undefined;
      const walletBefore = targetPatient ? Math.max(0, Math.round(targetPatient.walletBalancePiasters ?? 0)) : 0;
      let walletAfter = isWallet ? walletBefore - payload.amountPiasters : walletBefore;

      const ledgerEntry: PatientLedgerEntry | undefined =
        isWallet && targetPatient && walletLedgerId
          ? {
              id: walletLedgerId,
              centerId: session.centerId,
              branchId: inv.branchId,
              patientId: targetPatient.id,
              patientName: targetPatient.fullName,
              patientFileNo: targetPatient.fileNo,
              receiptNo: `WLD-${(payload.paidDate || todayYmd()).slice(0, 4)}-${String(state.patientLedger.length + 1).padStart(4, '0')}`,
              type: 'invoice_deduction',
              method: 'wallet',
              amountPiasters: payload.amountPiasters,
              signedDeltaPiasters: -payload.amountPiasters,
              balanceBeforePiasters: walletBefore,
              balanceAfterPiasters: walletAfter,
              invoiceId: inv.id,
              invoiceNo: inv.invoiceNo,
              entryDate: payload.paidDate,
              notes: payload.notes.trim() || `خصم تلقائي لسداد فاتورة ${inv.invoiceNo}`,
              recordedByName: session.fullName,
              createdAt: now,
              updatedAt: now,
              createdBy: session.uid,
            }
          : undefined;

      const payment: PaymentRecord = {
        id: payId,
        centerId: session.centerId,
        branchId: inv.branchId,
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNo,
        patientId: inv.patientId,
        patientName: inv.patientName,
        installmentId: payload.installmentId || undefined,
        cashDrawerId: drawer?.id,
        walletLedgerId,
        method: payload.method,
        cardRef: payload.method === 'visa' ? payload.cardRef.trim() : '',
        amountPiasters: payload.amountPiasters,
        paidDate: payload.paidDate,
        receivedByName: session.fullName,
        notes: payload.notes.trim(),
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      const nextPaid = inv.paidPiasters + payload.amountPiasters;
      const nextRemaining = Math.max(0, inv.totalPiasters - nextPaid);
      const nextInvStatus: Invoice['status'] = nextRemaining === 0 ? 'paid' : 'partial';

      const targetInst = payload.installmentId
        ? state.installments.find((x) => x.id === payload.installmentId)
        : undefined;
      const nextInstPaid = targetInst ? targetInst.paidPiasters + payload.amountPiasters : 0;
      const nextInstStatus: InstallmentRecord['status'] =
        targetInst && nextInstPaid >= targetInst.amountPiasters ? 'paid' : 'partial';

      const nextDrawerCashPay =
        drawer && payload.method === 'cash'
          ? drawer.cashPaymentsPiasters + payload.amountPiasters
          : drawer?.cashPaymentsPiasters || 0;
      const nextDrawerVisa =
        drawer && payload.method === 'visa'
          ? drawer.visaTotalPiasters + payload.amountPiasters
          : drawer?.visaTotalPiasters || 0;
      const nextExpectedCash = drawer
        ? computeExpectedDrawerCash({
            openingCashPiasters: drawer.openingCashPiasters,
            cashPaymentsPiasters: nextDrawerCashPay,
            cashRefundsPiasters: drawer.cashRefundsPiasters,
            cashExpensesPiasters: drawer.cashExpensesPiasters,
          })
        : 0;

      if (session.environment === 'production' && auth.currentUser) {
        const invRef = doc(db, `centers/${session.centerId}/invoices`, inv.id);
        const payRef = doc(db, `centers/${session.centerId}/payments`, payId);
        const drwRef = drawer ? doc(db, `centers/${session.centerId}/cashDrawers`, drawer.id) : null;
        const instRef = targetInst ? doc(db, `centers/${session.centerId}/installments`, targetInst.id) : null;
        const ptRef = isWallet && targetPatient ? doc(db, `centers/${session.centerId}/patients`, targetPatient.id) : null;
        const ledRef = isWallet && walletLedgerId ? doc(db, `centers/${session.centerId}/patientLedger`, walletLedgerId) : null;
        try {
          await runTransaction(db, async (tx) => {
            const invSnap = await tx.get(invRef);
            if (!invSnap.exists()) throw new Error('الفاتورة غير موجودة.');
            const live = invSnap.data();
            const livePaid = Number(live.paidPiasters || 0);
            const liveTotal = Number(live.totalPiasters || 0);
            if (livePaid + payload.amountPiasters > liveTotal) {
              throw new Error('المبلغ يتجاوز المتبقي الفعلي على الفاتورة.');
            }
            const txPaid = livePaid + payload.amountPiasters;
            const txRem = Math.max(0, liveTotal - txPaid);

            if (isWallet && ptRef && ledRef && ledgerEntry) {
              const ptSnap = await tx.get(ptRef);
              if (!ptSnap.exists()) throw new Error('ملف المريض غير موجود.');
              const liveWallet = Math.max(0, Math.round(Number(ptSnap.data().walletBalancePiasters || 0)));
              if (payload.amountPiasters > liveWallet) {
                throw new Error('رصيد المريض غير كافٍ لسداد هذا المبلغ.');
              }
              walletAfter = liveWallet - payload.amountPiasters;
              ledgerEntry.balanceBeforePiasters = liveWallet;
              ledgerEntry.balanceAfterPiasters = walletAfter;
              tx.set(ledRef, {
                ...sanitizeForFirestore(ledgerEntry as unknown as Record<string, unknown>),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                createdBy: auth.currentUser!.uid,
              });
              tx.update(ptRef, {
                walletBalancePiasters: walletAfter,
                lastLedgerEntryId: walletLedgerId,
                updatedAt: serverTimestamp(),
              });
            }

            tx.set(payRef, {
              ...sanitizeForFirestore(payment as unknown as Record<string, unknown>),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser!.uid,
            });
            tx.update(invRef, {
              paidPiasters: txPaid,
              remainingPiasters: txRem,
              lastPaymentId: payId,
              status: txRem === 0 ? 'paid' : 'partial',
              updatedAt: serverTimestamp(),
            });
            if (drwRef && drawer) {
              const dSnap = await tx.get(drwRef);
              if (!dSnap.exists() || dSnap.data().status !== 'open') {
                throw new Error('الخزنة المختارة ليست مفتوحة.');
              }
              const dd = dSnap.data();
              const cPay = Number(dd.cashPaymentsPiasters || 0) + (payload.method === 'cash' ? payload.amountPiasters : 0);
              const vPay = Number(dd.visaTotalPiasters || 0) + (payload.method === 'visa' ? payload.amountPiasters : 0);
              tx.update(drwRef, {
                cashPaymentsPiasters: cPay,
                visaTotalPiasters: vPay,
                expectedCashPiasters: computeExpectedDrawerCash({
                  openingCashPiasters: Number(dd.openingCashPiasters || 0),
                  cashPaymentsPiasters: cPay,
                  cashRefundsPiasters: Number(dd.cashRefundsPiasters || 0),
                  cashExpensesPiasters: Number(dd.cashExpensesPiasters || 0),
                }),
                lastMovementId: payId,
                lastMovementType: 'payment',
                updatedAt: serverTimestamp(),
              });
            }
            if (instRef && targetInst) {
              const iSnap = await tx.get(instRef);
              if (iSnap.exists()) {
                const ii = iSnap.data();
                const iPaid = Number(ii.paidPiasters || 0) + payload.amountPiasters;
                tx.update(instRef, {
                  paidPiasters: iPaid,
                  lastPaymentId: payId,
                  status: iPaid >= Number(ii.amountPiasters || 0) ? 'paid' : 'partial',
                  paidDate: payload.paidDate,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          });
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'تعذر تسجيل الدفعة.', 'error');
          throw error;
        }
      }

      setState((prev) => ({
        ...prev,
        payments: [payment, ...prev.payments],
        patientLedger: ledgerEntry ? [ledgerEntry, ...prev.patientLedger] : prev.patientLedger,
        patients:
          isWallet && targetPatient && walletLedgerId
            ? prev.patients.map((p) =>
                p.id === targetPatient.id
                  ? { ...p, walletBalancePiasters: walletAfter, lastLedgerEntryId: walletLedgerId, updatedAt: now }
                  : p
              )
            : prev.patients,
        invoices: prev.invoices.map((i) =>
          i.id === inv.id
            ? {
                ...i,
                paidPiasters: nextPaid,
                remainingPiasters: nextRemaining,
                lastPaymentId: payId,
                status: nextInvStatus,
                updatedAt: now,
              }
            : i
        ),
        cashDrawers: drawer
          ? prev.cashDrawers.map((d) =>
              d.id === drawer.id
                ? {
                    ...d,
                    cashPaymentsPiasters: nextDrawerCashPay,
                    visaTotalPiasters: nextDrawerVisa,
                    expectedCashPiasters: nextExpectedCash,
                    updatedAt: now,
                  }
                : d
            )
          : prev.cashDrawers,
        installments: targetInst
          ? prev.installments.map((x) =>
              x.id === targetInst.id
                ? { ...x, paidPiasters: nextInstPaid, status: nextInstStatus, paidDate: payload.paidDate, updatedAt: now }
                : x
            )
          : prev.installments,
      }));
      await appendAudit(
        'payment.create',
        'payments',
        payId,
        `تحصيل ${payload.method === 'cash' ? 'كاش' : payload.method === 'visa' ? 'فيزا' : 'من رصيد المريض'} للفاتورة ${inv.invoiceNo}`
      );
      showToast(
        isWallet
          ? 'تم خصم الدفعة من رصيد المريض وتحديث الفاتورة.'
          : 'تم تسجيل الدفعة وتحديث الفاتورة والخزنة.'
      );
    },
    [session, state.invoices, state.patients, state.patientLedger.length, state.cashDrawers, state.installments, appendAudit, showToast]
  );

  const createRefund = useCallback(
    async (payload: {
      invoiceId: string;
      method: PaymentMethod;
      amountPiasters: number;
      reason: string;
      cashDrawerId?: string;
      refundDate: string;
    }) => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) {
        throw new Error('تنفيذ الاسترداد متاح لمدير الفرع ومدير النظام فقط.');
      }
      const inv = state.invoices.find((i) => i.id === payload.invoiceId);
      if (!inv) throw new Error('الفاتورة غير موجودة.');
      const check = validateRefundRule(inv, payload.amountPiasters, payload.refundDate, 30);
      if (!check.allowed) throw new Error(check.reason || 'الاسترداد غير مسموح.');

      const drawer =
        payload.method === 'cash'
          ? state.cashDrawers.find((d) => d.id === payload.cashDrawerId && d.status === 'open') ||
            state.cashDrawers.find((d) => d.branchId === inv.branchId && d.status === 'open')
          : undefined;
      if (payload.method === 'cash' && !drawer) {
        throw new Error('يجب فتح خزنة نشطة قبل تسجيل استرداد نقدي.');
      }

      const now = new Date().toISOString();
      const refId = makeId('ref');
      const refund: RefundRecord = {
        id: refId,
        centerId: session.centerId,
        branchId: inv.branchId,
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNo,
        patientId: inv.patientId,
        patientName: inv.patientName,
        cashDrawerId: drawer?.id,
        method: payload.method,
        amountPiasters: payload.amountPiasters,
        reason: payload.reason.trim(),
        policyNote: 'ضمن نافذة الاسترداد (30 يوماً) ولا يتجاوز المدفوع المتاح.',
        refundDate: payload.refundDate,
        approvedByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };

      const nextRefunded = inv.refundedPiasters + payload.amountPiasters;
      const nextStatus: Invoice['status'] = nextRefunded >= inv.paidPiasters ? 'refunded' : inv.status;

      if (session.environment === 'production' && auth.currentUser) {
        const batch = writeBatch(db);
        batch.set(doc(db, `centers/${session.centerId}/refunds`, refId), {
          ...sanitizeForFirestore(refund as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
        batch.update(doc(db, `centers/${session.centerId}/invoices`, inv.id), {
          refundedPiasters: nextRefunded,
          lastRefundId: refId,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        if (drawer) {
          const nextRefCash = drawer.cashRefundsPiasters + payload.amountPiasters;
          batch.update(doc(db, `centers/${session.centerId}/cashDrawers`, drawer.id), {
            cashRefundsPiasters: nextRefCash,
            expectedCashPiasters: computeExpectedDrawerCash({
              openingCashPiasters: drawer.openingCashPiasters,
              cashPaymentsPiasters: drawer.cashPaymentsPiasters,
              cashRefundsPiasters: nextRefCash,
              cashExpensesPiasters: drawer.cashExpensesPiasters,
            }),
            lastMovementId: refId,
            lastMovementType: 'refund',
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (error) {
          showToast('تعذر حفظ الاسترداد.', 'error');
          handleFirestoreError(error, OperationType.WRITE, `centers/${session.centerId}/refunds/${refId}`);
          throw error;
        }
      }

      setState((prev) => ({
        ...prev,
        refunds: [refund, ...prev.refunds],
        invoices: prev.invoices.map((i) =>
          i.id === inv.id ? { ...i, refundedPiasters: nextRefunded, status: nextStatus, updatedAt: now } : i
        ),
        cashDrawers: drawer
          ? prev.cashDrawers.map((d) => {
              if (d.id !== drawer.id) return d;
              const nextRefCash = d.cashRefundsPiasters + payload.amountPiasters;
              return {
                ...d,
                cashRefundsPiasters: nextRefCash,
                expectedCashPiasters: computeExpectedDrawerCash({
                  openingCashPiasters: d.openingCashPiasters,
                  cashPaymentsPiasters: d.cashPaymentsPiasters,
                  cashRefundsPiasters: nextRefCash,
                  cashExpensesPiasters: d.cashExpensesPiasters,
                }),
                updatedAt: now,
              };
            })
          : prev.cashDrawers,
      }));
      await appendAudit('refund.create', 'refunds', refId, `استرداد على فاتورة ${inv.invoiceNo}`);
      showToast('تم تنفيذ الاسترداد وفق القواعد وتسجيله بالخزنة.');
    },
    [session, state.invoices, state.cashDrawers, appendAudit, showToast]
  );

  const saveCoupon = useCallback(
    async (
      data: Omit<Coupon, 'id' | 'centerId' | 'usedCount' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      id?: string
    ) => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) {
        throw new Error('إدارة الكوبونات متاحة للإدارة فقط.');
      }
      const now = new Date().toISOString();
      const targetId = id || makeId('cpn');
      const existing = id ? state.coupons.find((c) => c.id === id) : undefined;
      const record: Coupon = {
        ...data,
        code: data.code.trim().toUpperCase(),
        id: targetId,
        centerId: session.centerId,
        usedCount: existing?.usedCount || 0,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        createdBy: existing?.createdBy || session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        const ref = doc(db, `centers/${session.centerId}/coupons`, targetId);
        const clean = sanitizeForFirestore(record as unknown as Record<string, unknown>);
        if (existing) {
          delete clean.createdBy;
          delete clean.createdAt;
          await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, { ...clean, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), createdBy: auth.currentUser.uid });
        }
      }
      setState((prev) => ({
        ...prev,
        coupons: existing
          ? prev.coupons.map((c) => (c.id === targetId ? record : c))
          : [record, ...prev.coupons],
      }));
      await appendAudit(existing ? 'coupon.update' : 'coupon.create', 'coupons', targetId, `حفظ كوبون ${record.code}`);
      showToast('تم حفظ الكوبون.');
    },
    [session, state.coupons, appendAudit, showToast]
  );

  const recordExpense = useCallback(
    async (data: {
      category: ExpenseCategory;
      title: string;
      amountPiasters: number;
      paymentSource: 'cash_drawer' | 'bank' | 'other';
      cashDrawerId?: string;
      expenseDate: string;
      notes: string;
    }) => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) {
        throw new Error('تسجيل المصروفات متاح للإدارة فقط.');
      }
      const drawer =
        data.paymentSource === 'cash_drawer'
          ? state.cashDrawers.find((d) => d.id === data.cashDrawerId && d.status === 'open') ||
            state.cashDrawers.find((d) => d.branchId === activeBranchId && d.status === 'open')
          : undefined;
      if (data.paymentSource === 'cash_drawer' && !drawer) {
        throw new Error('لا توجد خزنة مفتوحة لخصم المصروف النقدي.');
      }
      const now = new Date().toISOString();
      const id = makeId('exp');
      const expense: ExpenseRecord = {
        id,
        centerId: session.centerId,
        branchId: activeBranchId,
        category: data.category,
        title: data.title.trim(),
        amountPiasters: data.amountPiasters,
        paymentSource: data.paymentSource,
        cashDrawerId: drawer?.id,
        expenseDate: data.expenseDate,
        notes: data.notes.trim(),
        recordedByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        const batch = writeBatch(db);
        batch.set(doc(db, `centers/${session.centerId}/expenses`, id), {
          ...sanitizeForFirestore(expense as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
        if (drawer) {
          const nextExp = drawer.cashExpensesPiasters + data.amountPiasters;
          batch.update(doc(db, `centers/${session.centerId}/cashDrawers`, drawer.id), {
            cashExpensesPiasters: nextExp,
            expectedCashPiasters: computeExpectedDrawerCash({
              openingCashPiasters: drawer.openingCashPiasters,
              cashPaymentsPiasters: drawer.cashPaymentsPiasters,
              cashRefundsPiasters: drawer.cashRefundsPiasters,
              cashExpensesPiasters: nextExp,
            }),
            lastMovementId: id,
            lastMovementType: 'expense',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      setState((prev) => ({
        ...prev,
        expenses: [expense, ...prev.expenses],
        cashDrawers: drawer
          ? prev.cashDrawers.map((d) => {
              if (d.id !== drawer.id) return d;
              const nextExp = d.cashExpensesPiasters + data.amountPiasters;
              return {
                ...d,
                cashExpensesPiasters: nextExp,
                expectedCashPiasters: computeExpectedDrawerCash({
                  openingCashPiasters: d.openingCashPiasters,
                  cashPaymentsPiasters: d.cashPaymentsPiasters,
                  cashRefundsPiasters: d.cashRefundsPiasters,
                  cashExpensesPiasters: nextExp,
                }),
                updatedAt: now,
              };
            })
          : prev.cashDrawers,
      }));
      await appendAudit('expense.create', 'expenses', id, `تسجيل مصروف: ${expense.title}`);
      showToast('تم تسجيل المصروف.');
    },
    [session, activeBranchId, state.cashDrawers, appendAudit, showToast]
  );

  const openCashDrawer = useCallback(
    async (data: { shiftLabel: string; date: string; openingCashPiasters: number; notes: string }): Promise<CashDrawer> => {
      if (!session || !getRoleMeta(session.role).canAccessFinance) {
        throw new Error('فتح الخزنة متاح للاستقبال والإدارة فقط.');
      }
      const now = new Date().toISOString();
      const id = makeId('drw');
      const drawer: CashDrawer = {
        id,
        centerId: session.centerId,
        branchId: activeBranchId,
        staffId: session.uid,
        staffName: session.fullName,
        shiftLabel: data.shiftLabel.trim(),
        date: data.date,
        openingCashPiasters: data.openingCashPiasters,
        expectedCashPiasters: data.openingCashPiasters,
        visaTotalPiasters: 0,
        cashPaymentsPiasters: 0,
        cashRefundsPiasters: 0,
        cashExpensesPiasters: 0,
        status: 'open',
        notes: data.notes.trim(),
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        await setDoc(doc(db, `centers/${session.centerId}/cashDrawers`, id), {
          ...sanitizeForFirestore(drawer as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
      }
      setState((prev) => ({ ...prev, cashDrawers: [drawer, ...prev.cashDrawers] }));
      await appendAudit('drawer.open', 'cashDrawers', id, `فتح خزنة: ${drawer.shiftLabel}`);
      showToast('تم فتح الخزنة بنجاح.');
      return drawer;
    },
    [session, activeBranchId, appendAudit, showToast]
  );

  const handoverCashDrawer = useCallback(
    async (
      drawerId: string,
      payload: { handedOverToName: string; handoverAmountPiasters: number; handoverNotes: string }
    ) => {
      if (!session || !getRoleMeta(session.role).canAccessFinance) return;
      const drawer = state.cashDrawers.find((d) => d.id === drawerId);
      if (!drawer || drawer.status === 'closed') return;
      const now = new Date().toISOString();
      const variance = payload.handoverAmountPiasters - drawer.expectedCashPiasters;
      if (session.environment === 'production' && auth.currentUser) {
        await updateDoc(doc(db, `centers/${session.centerId}/cashDrawers`, drawerId), {
          status: 'handed_over',
          handedOverToName: payload.handedOverToName.trim(),
          handoverAmountPiasters: payload.handoverAmountPiasters,
          handoverNotes: payload.handoverNotes.trim(),
          handedOverAt: now,
          variancePiasters: variance,
          updatedAt: serverTimestamp(),
        });
      }
      setState((prev) => ({
        ...prev,
        cashDrawers: prev.cashDrawers.map((d) =>
          d.id === drawerId
            ? {
                ...d,
                status: 'handed_over',
                handedOverToName: payload.handedOverToName.trim(),
                handoverAmountPiasters: payload.handoverAmountPiasters,
                handoverNotes: payload.handoverNotes.trim(),
                handedOverAt: now,
                variancePiasters: variance,
                updatedAt: now,
              }
            : d
        ),
      }));
      await appendAudit('drawer.handover', 'cashDrawers', drawerId, `تسليم عهدة إلى ${payload.handedOverToName}`);
      showToast('تم تسجيل تسليم العهدة.');
    },
    [session, state.cashDrawers, appendAudit, showToast]
  );

  const closeCashDrawer = useCallback(
    async (drawerId: string, payload: { countedCashPiasters: number; notes: string }) => {
      if (!session || !getRoleMeta(session.role).canAccessFinance) return;
      const drawer = state.cashDrawers.find((d) => d.id === drawerId);
      if (!drawer || drawer.status === 'closed') return;
      const now = new Date().toISOString();
      const variance = payload.countedCashPiasters - drawer.expectedCashPiasters;
      if (session.environment === 'production' && auth.currentUser) {
        await updateDoc(doc(db, `centers/${session.centerId}/cashDrawers`, drawerId), {
          status: 'closed',
          countedCashPiasters: payload.countedCashPiasters,
          variancePiasters: variance,
          closedAt: now,
          notes: payload.notes.trim() || drawer.notes,
          updatedAt: serverTimestamp(),
        });
      }
      setState((prev) => ({
        ...prev,
        cashDrawers: prev.cashDrawers.map((d) =>
          d.id === drawerId
            ? {
                ...d,
                status: 'closed',
                countedCashPiasters: payload.countedCashPiasters,
                variancePiasters: variance,
                closedAt: now,
                notes: payload.notes.trim() || d.notes,
                updatedAt: now,
              }
            : d
        ),
      }));
      await appendAudit('drawer.close', 'cashDrawers', drawerId, `إغلاق خزنة ${drawer.shiftLabel}`);
      showToast('تم إغلاق الخزنة وتوثيق الفرق.');
    },
    [session, state.cashDrawers, appendAudit, showToast]
  );

  const createDailyClosing = useCallback(
    async (payload: { closingDate: string; actualCountedCashPiasters: number; notes: string }) => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) {
        throw new Error('الإغلاق اليومي متاح للإدارة فقط.');
      }
      const dayDrawers = state.cashDrawers.filter(
        (d) => d.branchId === activeBranchId && d.date === payload.closingDate
      );
      const dayPayments = state.payments.filter(
        (p) => p.branchId === activeBranchId && p.paidDate === payload.closingDate
      );
      const dayRefunds = state.refunds.filter(
        (r) => r.branchId === activeBranchId && r.refundDate === payload.closingDate
      );
      const dayExpenses = state.expenses.filter(
        (e) => e.branchId === activeBranchId && e.expenseDate === payload.closingDate
      );

      const totalOpeningPiasters = dayDrawers.reduce((s, d) => s + d.openingCashPiasters, 0);
      const totalCashInPiasters = dayPayments
        .filter((p) => p.method === 'cash')
        .reduce((s, p) => s + p.amountPiasters, 0);
      const totalVisaInPiasters = dayPayments
        .filter((p) => p.method === 'visa')
        .reduce((s, p) => s + p.amountPiasters, 0);
      const totalRefundsPiasters = dayRefunds
        .filter((r) => r.method === 'cash')
        .reduce((s, r) => s + r.amountPiasters, 0);
      const totalExpensesPiasters = dayExpenses
        .filter((e) => e.paymentSource === 'cash_drawer')
        .reduce((s, e) => s + e.amountPiasters, 0);
      const expectedNetCashPiasters = computeExpectedDrawerCash({
        openingCashPiasters: totalOpeningPiasters,
        cashPaymentsPiasters: totalCashInPiasters,
        cashRefundsPiasters: totalRefundsPiasters,
        cashExpensesPiasters: totalExpensesPiasters,
      });

      const now = new Date().toISOString();
      const id = makeId('cls');
      const closing: CashClosing = {
        id,
        centerId: session.centerId,
        branchId: activeBranchId,
        closingDate: payload.closingDate,
        drawersCount: dayDrawers.length,
        totalOpeningPiasters,
        totalCashInPiasters,
        totalVisaInPiasters,
        totalRefundsPiasters,
        totalExpensesPiasters,
        expectedNetCashPiasters,
        actualCountedCashPiasters: payload.actualCountedCashPiasters,
        variancePiasters: payload.actualCountedCashPiasters - expectedNetCashPiasters,
        closedByName: session.fullName,
        notes: payload.notes.trim(),
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        await setDoc(doc(db, `centers/${session.centerId}/cashClosings`, id), {
          ...sanitizeForFirestore(closing as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
      }
      setState((prev) => ({ ...prev, cashClosings: [closing, ...prev.cashClosings] }));
      await appendAudit('cash.daily_close', 'cashClosings', id, `إغلاق يومي ${payload.closingDate}`);
      showToast('تم حفظ الإغلاق اليومي بنجاح (غير قابل للتعديل أو الحذف).');
    },
    [session, activeBranchId, state.cashDrawers, state.payments, state.refunds, state.expenses, appendAudit, showToast]
  );

  const addShift = useCallback(
    async (data: {
      staffId: string;
      date: string;
      shiftType: 'morning' | 'evening' | 'full';
      startTime: string;
      endTime: string;
      notes: string;
    }) => {
      if (!session) return;
      const member = state.staff.find((s) => s.id === data.staffId);
      const now = new Date().toISOString();
      const id = makeId('shf');
      const shift: ShiftRecord = {
        id,
        centerId: session.centerId,
        branchId: activeBranchId,
        staffId: data.staffId,
        staffName: member?.fullName || session.fullName,
        date: data.date,
        shiftType: data.shiftType,
        startTime: data.startTime,
        endTime: data.endTime,
        notes: data.notes.trim(),
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        await setDoc(doc(db, `centers/${session.centerId}/shifts`, id), {
          ...sanitizeForFirestore(shift as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
      }
      setState((prev) => ({ ...prev, shifts: [shift, ...prev.shifts] }));
      showToast('تمت إضافة الوردية.');
    },
    [session, activeBranchId, state.staff, showToast]
  );

  const recordAttendance = useCallback(
    async (data: {
      staffId: string;
      date: string;
      checkInTime: string;
      checkOutTime: string;
      status: AttendanceRecord['status'];
      notes: string;
    }) => {
      if (!session) return;
      const member = state.staff.find((s) => s.id === data.staffId);
      const now = new Date().toISOString();
      const id = makeId('att');
      const rec: AttendanceRecord = {
        id,
        centerId: session.centerId,
        branchId: activeBranchId,
        staffId: data.staffId,
        staffName: member?.fullName || session.fullName,
        date: data.date,
        checkInTime: data.checkInTime,
        checkOutTime: data.checkOutTime,
        status: data.status,
        notes: data.notes.trim(),
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        await setDoc(doc(db, `centers/${session.centerId}/attendance`, id), {
          ...sanitizeForFirestore(rec as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
      }
      setState((prev) => ({ ...prev, attendance: [rec, ...prev.attendance] }));
      showToast('تم تسجيل الحضور.');
    },
    [session, activeBranchId, state.staff, showToast]
  );

  const submitLeaveRequest = useCallback(
    async (data: {
      staffId: string;
      leaveType: LeaveRequest['leaveType'];
      startDate: string;
      endDate: string;
      reason: string;
    }) => {
      if (!session) return;
      const member = state.staff.find((s) => s.id === data.staffId);
      const now = new Date().toISOString();
      const id = makeId('lv');
      const req: LeaveRequest = {
        id,
        centerId: session.centerId,
        branchId: activeBranchId,
        staffId: data.staffId,
        staffName: member?.fullName || session.fullName,
        leaveType: data.leaveType,
        startDate: data.startDate,
        endDate: data.endDate,
        reason: data.reason.trim(),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        await setDoc(doc(db, `centers/${session.centerId}/leaves`, id), {
          ...sanitizeForFirestore(req as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
      }
      setState((prev) => ({ ...prev, leaves: [req, ...prev.leaves] }));
      showToast('تم تقديم طلب الإجازة.');
    },
    [session, activeBranchId, state.staff, showToast]
  );

  const reviewLeaveRequest = useCallback(
    async (leaveId: string, status: 'approved' | 'rejected') => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) {
        showToast('مراجعة الإجازات متاحة للإدارة فقط.', 'error');
        return;
      }
      const now = new Date().toISOString();
      if (session.environment === 'production' && auth.currentUser) {
        await updateDoc(doc(db, `centers/${session.centerId}/leaves`, leaveId), {
          status,
          reviewedByName: session.fullName,
          updatedAt: serverTimestamp(),
        });
      }
      setState((prev) => ({
        ...prev,
        leaves: prev.leaves.map((l) =>
          l.id === leaveId ? { ...l, status, reviewedByName: session.fullName, updatedAt: now } : l
        ),
      }));
      showToast(status === 'approved' ? 'تمت الموافقة على الإجازة.' : 'تم رفض الإجازة.');
    },
    [session, showToast]
  );

  const recordServiceRating = useCallback(
    async (payload: {
      appointmentId: string;
      branchId: string;
      patientId: string;
      patientName: string;
      serviceName: string;
      score: 1 | 2 | 3 | 4 | 5;
      notes: string;
      ratingDate: string;
    }) => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      if (!getRoleMeta(session.role).canAccessPatients) {
        throw new Error('غير مصرح بتسجيل تقييم الخدمة.');
      }
      const cleanScore = Math.min(5, Math.max(1, Math.round(payload.score))) as 1 | 2 | 3 | 4 | 5;
      const safeAptId = payload.appointmentId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
      const id = `rat_${safeAptId}`;
      const existing = state.ratings.find((r) => r.id === id);
      const now = new Date().toISOString();

      const record: ServiceRating = {
        id,
        centerId: session.centerId,
        branchId: payload.branchId,
        appointmentId: payload.appointmentId,
        patientId: payload.patientId,
        patientName: payload.patientName,
        serviceName: payload.serviceName,
        score: cleanScore,
        notes: payload.notes.trim().slice(0, 400),
        ratingDate: payload.ratingDate || todayYmd(),
        recordedByName: session.fullName,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        createdBy: existing?.createdBy || session.uid,
      };

      if (session.environment === 'production' && auth.currentUser) {
        const ref = doc(db, `centers/${session.centerId}/ratings`, id);
        try {
          if (existing) {
            await updateDoc(ref, {
              score: cleanScore,
              notes: record.notes,
              recordedByName: session.fullName,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(ref, {
              ...sanitizeForFirestore(record as unknown as Record<string, unknown>),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          }
        } catch (error) {
          showToast('تعذر حفظ التقييم حالياً.', 'error');
          handleFirestoreError(
            error,
            existing ? OperationType.UPDATE : OperationType.CREATE,
            `centers/${session.centerId}/ratings/${id}`
          );
        }
      }

      setState((prev) => {
        const exists = prev.ratings.some((r) => r.id === id);
        return {
          ...prev,
          ratings: exists
            ? prev.ratings.map((r) => (r.id === id ? record : r))
            : [record, ...prev.ratings],
        };
      });
      await appendAudit(
        'rating.record',
        'ratings',
        id,
        `تقييم خدمة ${payload.serviceName} للمريض ${payload.patientName}: ${cleanScore} من 5`,
        payload.branchId
      );
      showToast(`تم حفظ تقييم الخدمة (${cleanScore} من 5).`);
    },
    [session, state.ratings, appendAudit, showToast]
  );

  const saveCommission = useCallback(
    async (data: {
      staffId: string;
      month: string;
      baseRevenuePiasters: number;
      ratePct: number;
      bonusPiasters: number;
      deductionPiasters: number;
      notes: string;
    }) => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) {
        throw new Error('حساب العمولات متاح للإدارة فقط.');
      }
      const member = state.staff.find((s) => s.id === data.staffId);
      const calculated = computeCommissionPiasters(data.baseRevenuePiasters, data.ratePct);
      const net = Math.max(0, calculated + data.bonusPiasters - data.deductionPiasters);
      const now = new Date().toISOString();
      const id = makeId('com');
      const rec: CommissionRecord = {
        id,
        centerId: session.centerId,
        branchId: activeBranchId,
        staffId: data.staffId,
        staffName: member?.fullName || data.staffId,
        month: data.month,
        baseRevenuePiasters: data.baseRevenuePiasters,
        ratePct: data.ratePct,
        calculatedPiasters: calculated,
        bonusPiasters: data.bonusPiasters,
        deductionPiasters: data.deductionPiasters,
        netPiasters: net,
        status: 'draft',
        notes: data.notes.trim(),
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production' && auth.currentUser) {
        await setDoc(doc(db, `centers/${session.centerId}/commissions`, id), {
          ...sanitizeForFirestore(rec as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser.uid,
        });
      }
      setState((prev) => ({ ...prev, commissions: [rec, ...prev.commissions] }));
      await appendAudit('commission.create', 'commissions', id, `حساب عمولة شهر ${data.month} للموظف ${rec.staffName}`);
      showToast('تم حفظ العمولة الشهرية.');
    },
    [session, activeBranchId, state.staff, appendAudit, showToast]
  );

  const updateCommissionStatus = useCallback(
    async (commId: string, status: CommissionRecord['status']) => {
      if (!session || !getRoleMeta(session.role).canApproveFinance) return;
      const now = new Date().toISOString();
      if (session.environment === 'production' && auth.currentUser) {
        await updateDoc(doc(db, `centers/${session.centerId}/commissions`, commId), {
          status,
          updatedAt: serverTimestamp(),
        });
      }
      setState((prev) => ({
        ...prev,
        commissions: prev.commissions.map((c) => (c.id === commId ? { ...c, status, updatedAt: now } : c)),
      }));
      showToast('تم تحديث حالة العمولة.');
    },
    [session, showToast]
  );

  const saveSettings = useCallback(
    async (patch: Partial<CenterSettings>) => {
      if (!session) return;
      const now = new Date().toISOString();
      const nextSettings: CenterSettings = {
        ...state.settings,
        ...patch,
        centerId: session.centerId,
        currency: 'EGP',
        updatedAt: now,
      };
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/settings`;
        const settingsRef = doc(db, path, 'general');
        try {
          const existingSnap = await getDoc(settingsRef);
          const clean = sanitizeForFirestore(nextSettings as unknown as Record<string, unknown>);
          if (existingSnap.exists()) {
            delete clean.createdBy;
            await updateDoc(settingsRef, {
              ...clean,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(settingsRef, {
              ...clean,
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          }
        } catch (error) {
          showToast('تعذر حفظ الإعدادات في Firestore', 'error');
          handleFirestoreError(error, OperationType.WRITE, `${path}/general`);
        }
      }
      setState((prev) => ({ ...prev, settings: nextSettings }));
      await appendAudit('settings.update', 'settings', 'general', 'تحديث إعدادات المركز وسياسات الأمان');
      showToast('تم حفظ إعدادات المركز');
    },
    [session, state.settings, appendAudit, showToast]
  );

  // ==================== Phase 2D: Inventory, Cold-Chain, Suppliers, POs, Transfers, Counts & Devices ====================

  const saveStockItem = useCallback(
    async (
      data: Omit<StockItem, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      id?: string
    ) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) {
        showToast('إدارة أصناف المخزون متاحة لأمين المخزن والإدارة فقط.', 'error');
        return;
      }
      const now = new Date().toISOString();
      const docId = id || makeId('itm');
      const existing = id ? state.stockItems.find((i) => i.id === id) : undefined;
      const record: StockItem = {
        ...data,
        id: docId,
        centerId: session.centerId,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        createdBy: existing?.createdBy || session.uid,
      };
      if (session.environment === 'production') {
        const colPath = `centers/${session.centerId}/items`;
        const ref = doc(db, colPath, docId);
        const payload = sanitizeForFirestore({ ...record } as Record<string, unknown>);
        if (existing) {
          await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser?.uid || session.uid,
          });
        }
      }
      setState((prev) => ({
        ...prev,
        stockItems: existing
          ? prev.stockItems.map((i) => (i.id === docId ? record : i))
          : [record, ...prev.stockItems],
      }));
      await appendAudit(existing ? 'stockItem.update' : 'stockItem.create', 'items', docId, `${existing ? 'تعديل' : 'إضافة'} صنف: ${record.name}`);
      showToast(existing ? 'تم تحديث الصنف.' : 'تمت إضافة الصنف بنجاح.');
    },
    [session, state.stockItems, appendAudit, showToast]
  );

  const addStockBatch = useCallback(
    async (data: {
      itemId: string;
      batchNumber: string;
      expiryDate: string;
      quantity: number;
      unitCostPiasters: number;
      supplierName: string;
      storageLocation: string;
      receivedDate: string;
      storageTempC?: number;
    }): Promise<StockBatch> => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      if (!getRoleMeta(session.role).canAccessInventory) {
        throw new Error('إضافة التشغيلات متاحة لأمين المخزن والإدارة فقط.');
      }
      const item = state.stockItems.find((i) => i.id === data.itemId);
      if (!item) throw new Error('الصنف المحدد غير موجود.');
      const now = new Date().toISOString();
      const batchId = makeId('bat');
      const movId = makeId('mov');
      const expired = data.expiryDate < todayYmd();
      const batch: StockBatch = {
        id: batchId,
        centerId: session.centerId,
        branchId: activeBranchId,
        itemId: item.id,
        itemName: item.name,
        batchNumber: data.batchNumber.trim(),
        expiryDate: data.expiryDate,
        quantity: data.quantity,
        initialQuantity: data.quantity,
        unitCostPiasters: data.unitCostPiasters,
        supplierName: data.supplierName.trim(),
        storageLocation: data.storageLocation.trim(),
        storageTempC: data.storageTempC,
        quarantined: expired,
        quarantineReason: expired ? 'منتهي الصلاحية عند الإدخال — محظور الصرف' : '',
        receivedDate: data.receivedDate,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      const mov: StockMovement = {
        id: movId,
        centerId: session.centerId,
        branchId: activeBranchId,
        itemId: item.id,
        itemName: item.name,
        batchId,
        batchNumber: batch.batchNumber,
        movementType: 'manual_in',
        qtyDelta: data.quantity,
        refType: 'manual',
        refId: batchId,
        reason: `إضافة تشغيلة جديدة (${batch.batchNumber})`,
        performedByName: session.fullName,
        movementDate: data.receivedDate,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production') {
        const wb = writeBatch(db);
        const uid = auth.currentUser?.uid || session.uid;
        wb.set(doc(db, `centers/${session.centerId}/stockBatches`, batchId), {
          ...sanitizeForFirestore({ ...batch } as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
        });
        wb.set(doc(db, `centers/${session.centerId}/stockMovements`, movId), {
          ...sanitizeForFirestore({ ...mov } as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
        });
        await wb.commit();
      }
      setState((prev) => ({
        ...prev,
        stockBatches: [batch, ...prev.stockBatches],
        stockMovements: [mov, ...prev.stockMovements],
      }));
      await appendAudit('stockBatch.create', 'stockBatches', batchId, `إضافة تشغيلة ${batch.batchNumber} (${data.quantity} ${item.unit})`);
      showToast(expired ? 'تم تسجيل التشغيلة وعزلها تلقائياً لانتهاء الصلاحية.' : 'تمت إضافة التشغيلة وتسجيل حركة الوارد.');
      return batch;
    },
    [session, state.stockItems, activeBranchId, appendAudit, showToast]
  );

  const quarantineStockBatch = useCallback(
    async (batchId: string, quarantined: boolean, reason: string) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) {
        showToast('غير مصرح لك بتعديل حالة الحجر للتشغيلة.', 'error');
        return;
      }
      const existing = state.stockBatches.find((b) => b.id === batchId);
      if (!existing) return;
      const now = new Date().toISOString();
      const updated: StockBatch = {
        ...existing,
        quarantined,
        quarantineReason: quarantined ? reason.trim() || 'حجر احترازي' : '',
        updatedAt: now,
      };
      if (session.environment === 'production') {
        await updateDoc(doc(db, `centers/${session.centerId}/stockBatches`, batchId), {
          quarantined: updated.quarantined,
          quarantineReason: updated.quarantineReason,
          updatedAt: serverTimestamp(),
        });
      }
      setState((prev) => ({
        ...prev,
        stockBatches: prev.stockBatches.map((b) => (b.id === batchId ? updated : b)),
      }));
      await appendAudit('stockBatch.quarantine', 'stockBatches', batchId, quarantined ? `عزل التشغيلة ${existing.batchNumber}` : `رفع العزل عن ${existing.batchNumber}`);
      showToast(quarantined ? 'تم عزل التشغيلة ومنع صرفها.' : 'تم رفع العزل عن التشغيلة.');
    },
    [session, state.stockBatches, appendAudit, showToast]
  );

  const dispenseStockBatch = useCallback(
    async (payload: {
      batchId: string;
      quantity: number;
      movementType: StockMovementType;
      idempotencyKey?: string;
      refType?: string;
      refId?: string;
      reason: string;
    }): Promise<StockMovement> => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      const canDisp = getRoleMeta(session.role).canAccessInventory || session.role === 'doctor';
      if (!canDisp) throw new Error('غير مصرح لك بصرف المخزون.');
      const today = todayYmd();
      const localBatch = state.stockBatches.find((b) => b.id === payload.batchId);
      if (!localBatch) throw new Error('التشغيلة غير موجودة.');
      if (payload.movementType !== 'expired_dispose' && payload.movementType !== 'damage') {
        const check = canDispenseBatch(localBatch, payload.quantity, today);
        if (!check.allowed) throw new Error(check.reason || 'تعذر الصرف.');
      } else if (payload.quantity <= 0 || payload.quantity > localBatch.quantity) {
        throw new Error('الكمية غير صالحة أو تتجاوز الرصيد المتاح.');
      }
      const movId =
        payload.movementType === 'auto_deduct' && payload.idempotencyKey
          ? makeDeterministicMovementId(payload.batchId, payload.idempotencyKey)
          : makeId('mov');
      if (state.stockMovements.some((m) => m.id === movId)) {
        throw new Error('تم خصم هذه الحركة مسبقاً (حماية ضد تكرار الخصم).');
      }
      const now = new Date().toISOString();
      const mov: StockMovement = {
        id: movId,
        centerId: session.centerId,
        branchId: localBatch.branchId,
        itemId: localBatch.itemId,
        itemName: localBatch.itemName,
        batchId: localBatch.id,
        batchNumber: localBatch.batchNumber,
        movementType: payload.movementType,
        qtyDelta: -Math.abs(payload.quantity),
        idempotencyKey: payload.idempotencyKey,
        refType: payload.refType || 'manual',
        refId: payload.refId || localBatch.id,
        reason: payload.reason.trim(),
        performedByName: session.fullName,
        movementDate: today,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production') {
        const batchRef = doc(db, `centers/${session.centerId}/stockBatches`, localBatch.id);
        const movRef = doc(db, `centers/${session.centerId}/stockMovements`, movId);
        const uid = auth.currentUser?.uid || session.uid;
        await runTransaction(db, async (tx) => {
          const [bSnap, mSnap] = await Promise.all([tx.get(batchRef), tx.get(movRef)]);
          if (mSnap.exists()) throw new Error('تم خصم هذه الحركة مسبقاً (حماية ضد تكرار الخصم).');
          if (!bSnap.exists()) throw new Error('التشغيلة غير موجودة.');
          const cur = bSnap.data() as StockBatch;
          if (cur.quantity < payload.quantity) throw new Error('الرصيد غير كافٍ في التشغيلة.');
          if (payload.movementType !== 'expired_dispose' && payload.movementType !== 'damage') {
            if (cur.quarantined) throw new Error('هذه التشغيلة معزولة.');
            if (cur.expiryDate < today) throw new Error('ممنوع صرف تشغيلة منتهية الصلاحية.');
          }
          tx.update(batchRef, { quantity: cur.quantity - payload.quantity, updatedAt: serverTimestamp() });
          tx.set(movRef, {
            ...sanitizeForFirestore({ ...mov } as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
          });
        });
      }
      setState((prev) => ({
        ...prev,
        stockBatches: prev.stockBatches.map((b) =>
          b.id === localBatch.id ? { ...b, quantity: b.quantity - payload.quantity, updatedAt: now } : b
        ),
        stockMovements: [mov, ...prev.stockMovements],
      }));
      await appendAudit(`stock.${payload.movementType}`, 'stockMovements', movId, `خصم ${payload.quantity} من ${localBatch.batchNumber}`);
      showToast('تم تسجيل حركة الصرف وتحديث رصيد التشغيلة.');
      return mov;
    },
    [session, state.stockBatches, state.stockMovements, appendAudit, showToast]
  );

  const autoDeductForServiceCategory = useCallback(
    async (payload: {
      serviceCategory: 'nutrition' | 'physio' | 'devices';
      idempotencyKey: string;
      refId: string;
      reason: string;
    }): Promise<number> => {
      const today = todayYmd();
      const linked = state.stockItems.filter(
        (i) => i.isActive && i.linkedServiceCategory === payload.serviceCategory && (i.autoDeductPerSession || 0) > 0
      );
      let deducted = 0;
      for (const item of linked) {
        const qty = item.autoDeductPerSession || 0;
        const fefo = pickFefoBatch(item.id, activeBranchId, qty, state.stockBatches, today);
        if (!fefo) continue;
        try {
          await dispenseStockBatch({
            batchId: fefo.id,
            quantity: qty,
            movementType: 'auto_deduct',
            idempotencyKey: `${payload.idempotencyKey}_${item.id}`,
            refType: 'session',
            refId: payload.refId,
            reason: payload.reason,
          });
          deducted += 1;
        } catch {
          // Ignore already-deducted idempotent calls
        }
      }
      return deducted;
    },
    [state.stockItems, state.stockBatches, activeBranchId, dispenseStockBatch]
  );

  const logFridgeTemp = useCallback(
    async (data: {
      fridgeName: string;
      tempC: number;
      minTempC: number;
      maxTempC: number;
      logDate: string;
      logTime: string;
      actionTaken: string;
    }) => {
      if (!session) return;
      const now = new Date().toISOString();
      const logId = makeId('frg');
      const isOutOfRange = isColdChainTempOutOfRange(data.tempC, data.minTempC, data.maxTempC);
      const record: FridgeLog = {
        id: logId,
        centerId: session.centerId,
        branchId: activeBranchId,
        fridgeName: data.fridgeName.trim(),
        tempC: data.tempC,
        minTempC: data.minTempC,
        maxTempC: data.maxTempC,
        isOutOfRange,
        logDate: data.logDate,
        logTime: data.logTime,
        actionTaken: data.actionTaken.trim(),
        recordedByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production') {
        await setDoc(doc(db, `centers/${session.centerId}/fridgeLogs`, logId), {
          ...sanitizeForFirestore({ ...record } as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser?.uid || session.uid,
        });
      }
      setState((prev) => ({ ...prev, fridgeLogs: [record, ...prev.fridgeLogs] }));
      await appendAudit('fridgeLog.create', 'fridgeLogs', logId, `قراءة حرارة ${record.fridgeName}: ${record.tempC}°C${isOutOfRange ? ' (خارج النطاق!)' : ''}`);
      showToast(isOutOfRange ? 'تنبيه: درجة الحرارة خارج النطاق المسموح! تم التوثيق.' : 'تم تسجيل قراءة الثلاجة.', isOutOfRange ? 'error' : 'success');
    },
    [session, activeBranchId, appendAudit, showToast]
  );

  const saveSupplier = useCallback(
    async (
      data: Omit<Supplier, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      id?: string
    ) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) {
        showToast('إدارة الموردين متاحة لأمين المخزن والإدارة فقط.', 'error');
        return;
      }
      const now = new Date().toISOString();
      const supId = id || makeId('sup');
      const existing = id ? state.suppliers.find((s) => s.id === id) : undefined;
      const record: Supplier = {
        ...data,
        id: supId,
        centerId: session.centerId,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        createdBy: existing?.createdBy || session.uid,
      };
      if (session.environment === 'production') {
        const ref = doc(db, `centers/${session.centerId}/suppliers`, supId);
        const payload = sanitizeForFirestore({ ...record } as Record<string, unknown>);
        if (existing) {
          await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser?.uid || session.uid,
          });
        }
      }
      setState((prev) => ({
        ...prev,
        suppliers: existing
          ? prev.suppliers.map((s) => (s.id === supId ? record : s))
          : [record, ...prev.suppliers],
      }));
      await appendAudit(existing ? 'supplier.update' : 'supplier.create', 'suppliers', supId, `${existing ? 'تعديل' : 'إضافة'} مورد: ${record.name}`);
      showToast(existing ? 'تم تحديث بيانات المورد.' : 'تمت إضافة المورد.');
    },
    [session, state.suppliers, appendAudit, showToast]
  );

  const createPurchaseOrder = useCallback(
    async (data: {
      supplierId: string;
      orderDate: string;
      lines: PurchaseOrderLine[];
      invoiceRef: string;
      notes: string;
    }): Promise<PurchaseOrder> => {
      if (!session) throw new Error('يجب تسجيل الدخول أولاً.');
      if (!getRoleMeta(session.role).canAccessInventory) throw new Error('غير مصرح بإنشاء أوامر شراء.');
      const supplier = state.suppliers.find((s) => s.id === data.supplierId);
      if (!supplier) throw new Error('اختر مورداً صحيحاً.');
      if (data.lines.length === 0) throw new Error('أضف بنداً واحداً على الأقل.');
      const now = new Date().toISOString();
      const poId = makeId('po');
      const totalPiasters = computePurchaseOrderTotal(data.lines);
      const poNumber = `PO-${data.orderDate.slice(0, 4)}-${String(state.purchases.length + 101).padStart(3, '0')}`;
      const record: PurchaseOrder = {
        id: poId,
        centerId: session.centerId,
        branchId: activeBranchId,
        poNumber,
        supplierId: supplier.id,
        supplierName: supplier.name,
        orderDate: data.orderDate,
        lines: data.lines,
        totalPiasters,
        status: 'ordered',
        invoiceRef: data.invoiceRef.trim(),
        notes: data.notes.trim(),
        createdByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production') {
        await setDoc(doc(db, `centers/${session.centerId}/purchases`, poId), {
          ...sanitizeForFirestore({ ...record } as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser?.uid || session.uid,
        });
      }
      setState((prev) => ({ ...prev, purchases: [record, ...prev.purchases] }));
      await appendAudit('purchase.create', 'purchases', poId, `إنشاء أمر شراء ${poNumber} من ${supplier.name}`);
      showToast(`تم إنشاء أمر الشراء ${poNumber}.`);
      return record;
    },
    [session, state.suppliers, state.purchases.length, activeBranchId, appendAudit, showToast]
  );

  const receivePurchaseOrder = useCallback(
    async (poId: string, receivedDate: string) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) return;
      const po = state.purchases.find((p) => p.id === poId);
      if (!po || po.status === 'received' || po.status === 'cancelled') return;
      const now = new Date().toISOString();
      const newBatches: StockBatch[] = [];
      const newMovs: StockMovement[] = [];
      const uid = auth.currentUser?.uid || session.uid;
      for (const line of po.lines) {
        const bId = makeId('bat');
        const mId = makeId('mov');
        const expired = line.expiryDate < receivedDate;
        const b: StockBatch = {
          id: bId,
          centerId: session.centerId,
          branchId: po.branchId,
          itemId: line.itemId,
          itemName: line.itemName,
          batchNumber: line.batchNumber,
          expiryDate: line.expiryDate,
          quantity: line.quantity,
          initialQuantity: line.quantity,
          unitCostPiasters: line.unitCostPiasters,
          supplierName: po.supplierName,
          storageLocation: line.storageLocation || 'المخزن الرئيسي',
          quarantined: expired,
          quarantineReason: expired ? 'منتهي الصلاحية عند الاستلام' : '',
          receivedDate,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        const m: StockMovement = {
          id: mId,
          centerId: session.centerId,
          branchId: po.branchId,
          itemId: line.itemId,
          itemName: line.itemName,
          batchId: bId,
          batchNumber: line.batchNumber,
          movementType: 'purchase_in',
          qtyDelta: line.quantity,
          refType: 'purchase',
          refId: po.id,
          reason: `استلام أمر شراء ${po.poNumber}`,
          performedByName: session.fullName,
          movementDate: receivedDate,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        newBatches.push(b);
        newMovs.push(m);
      }
      if (session.environment === 'production') {
        const wb = writeBatch(db);
        wb.update(doc(db, `centers/${session.centerId}/purchases`, po.id), {
          status: 'received',
          receivedDate,
          updatedAt: serverTimestamp(),
        });
        newBatches.forEach((b) => {
          wb.set(doc(db, `centers/${session.centerId}/stockBatches`, b.id), {
            ...sanitizeForFirestore({ ...b } as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
          });
        });
        newMovs.forEach((m) => {
          wb.set(doc(db, `centers/${session.centerId}/stockMovements`, m.id), {
            ...sanitizeForFirestore({ ...m } as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
          });
        });
        await wb.commit();
      }
      setState((prev) => ({
        ...prev,
        purchases: prev.purchases.map((p) => (p.id === po.id ? { ...p, status: 'received', receivedDate, updatedAt: now } : p)),
        stockBatches: [...newBatches, ...prev.stockBatches],
        stockMovements: [...newMovs, ...prev.stockMovements],
      }));
      await appendAudit('purchase.receive', 'purchases', po.id, `استلام أمر شراء ${po.poNumber} وإضافة ${newBatches.length} تشغيلة`);
      showToast('تم استلام أمر الشراء وإضافة التشغيلات للمخزن.');
    },
    [session, state.purchases, appendAudit, showToast]
  );

  const createStockTransfer = useCallback(
    async (data: { toBranchId: string; batchId: string; quantity: number; notes: string }) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) {
        showToast('التحويل بين الفروع متاح لأمين المخزن والإدارة فقط.', 'error');
        return;
      }
      const batch = state.stockBatches.find((b) => b.id === data.batchId);
      if (!batch) throw new Error('التشغيلة غير موجودة.');
      if (data.toBranchId === batch.branchId) throw new Error('اختر فرعاً مختلفاً عن الفرع المصدر.');
      const check = canDispenseBatch(batch, data.quantity, todayYmd());
      if (!check.allowed) throw new Error(check.reason || 'لا يمكن تحويل هذه التشغيلة.');
      const fromBr = state.branches.find((b) => b.id === batch.branchId);
      const toBr = state.branches.find((b) => b.id === data.toBranchId);
      if (!toBr) throw new Error('الفرع المستلم غير موجود.');
      const now = new Date().toISOString();
      const trfId = makeId('trf');
      const movId = makeId('mov');
      const transfer: StockTransfer = {
        id: trfId,
        centerId: session.centerId,
        branchId: batch.branchId,
        fromBranchId: batch.branchId,
        fromBranchName: fromBr?.name || batch.branchId,
        toBranchId: toBr.id,
        toBranchName: toBr.name,
        itemId: batch.itemId,
        itemName: batch.itemName,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        quantity: data.quantity,
        status: 'in_transit',
        requestedByName: session.fullName,
        notes: data.notes.trim(),
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      const movOut: StockMovement = {
        id: movId,
        centerId: session.centerId,
        branchId: batch.branchId,
        itemId: batch.itemId,
        itemName: batch.itemName,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        movementType: 'transfer_out',
        qtyDelta: -data.quantity,
        refType: 'transfer',
        refId: trfId,
        reason: `تحويل صادر إلى ${toBr.name}`,
        performedByName: session.fullName,
        movementDate: todayYmd(),
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production') {
        const uid = auth.currentUser?.uid || session.uid;
        await runTransaction(db, async (tx) => {
          const bRef = doc(db, `centers/${session.centerId}/stockBatches`, batch.id);
          const bSnap = await tx.get(bRef);
          if (!bSnap.exists()) throw new Error('التشغيلة غير موجودة.');
          const cur = bSnap.data() as StockBatch;
          if (cur.quantity < data.quantity) throw new Error('الرصيد غير كافٍ للتحويل.');
          tx.update(bRef, { quantity: cur.quantity - data.quantity, updatedAt: serverTimestamp() });
          tx.set(doc(db, `centers/${session.centerId}/transfers`, trfId), {
            ...sanitizeForFirestore({ ...transfer } as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
          });
          tx.set(doc(db, `centers/${session.centerId}/stockMovements`, movId), {
            ...sanitizeForFirestore({ ...movOut } as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
          });
        });
      }
      setState((prev) => ({
        ...prev,
        stockBatches: prev.stockBatches.map((b) =>
          b.id === batch.id ? { ...b, quantity: b.quantity - data.quantity, updatedAt: now } : b
        ),
        transfers: [transfer, ...prev.transfers],
        stockMovements: [movOut, ...prev.stockMovements],
      }));
      await appendAudit('transfer.create', 'transfers', trfId, `تحويل ${data.quantity} من ${batch.batchNumber} إلى ${toBr.name}`);
      showToast(`تم إرسال التحويل إلى ${toBr.name}.`);
    },
    [session, state.stockBatches, state.branches, appendAudit, showToast]
  );

  const receiveStockTransfer = useCallback(
    async (transferId: string) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) return;
      const trf = state.transfers.find((t) => t.id === transferId);
      if (!trf || trf.status === 'received' || trf.status === 'cancelled') return;
      const now = new Date().toISOString();
      const today = todayYmd();
      const newBatchId = makeId('bat');
      const movId = makeId('mov');
      const expired = trf.expiryDate < today;
      const destBatch: StockBatch = {
        id: newBatchId,
        centerId: session.centerId,
        branchId: trf.toBranchId,
        itemId: trf.itemId,
        itemName: trf.itemName,
        batchNumber: trf.batchNumber,
        expiryDate: trf.expiryDate,
        quantity: trf.quantity,
        initialQuantity: trf.quantity,
        unitCostPiasters: 0,
        supplierName: `تحويل من ${trf.fromBranchName}`,
        storageLocation: 'مخزن الاستلام',
        quarantined: expired,
        quarantineReason: expired ? 'منتهي الصلاحية عند الاستلام' : '',
        receivedDate: today,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      const movIn: StockMovement = {
        id: movId,
        centerId: session.centerId,
        branchId: trf.toBranchId,
        itemId: trf.itemId,
        itemName: trf.itemName,
        batchId: newBatchId,
        batchNumber: trf.batchNumber,
        movementType: 'transfer_in',
        qtyDelta: trf.quantity,
        refType: 'transfer',
        refId: trf.id,
        reason: `استلام تحويل من ${trf.fromBranchName}`,
        performedByName: session.fullName,
        movementDate: today,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production') {
        const uid = auth.currentUser?.uid || session.uid;
        const wb = writeBatch(db);
        wb.update(doc(db, `centers/${session.centerId}/transfers`, trf.id), {
          status: 'received',
          receivedByName: session.fullName,
          receivedDate: today,
          updatedAt: serverTimestamp(),
        });
        wb.set(doc(db, `centers/${session.centerId}/stockBatches`, newBatchId), {
          ...sanitizeForFirestore({ ...destBatch } as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
        });
        wb.set(doc(db, `centers/${session.centerId}/stockMovements`, movId), {
          ...sanitizeForFirestore({ ...movIn } as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
        });
        await wb.commit();
      }
      setState((prev) => ({
        ...prev,
        transfers: prev.transfers.map((t) =>
          t.id === trf.id ? { ...t, status: 'received', receivedByName: session.fullName, receivedDate: today, updatedAt: now } : t
        ),
        stockBatches: [destBatch, ...prev.stockBatches],
        stockMovements: [movIn, ...prev.stockMovements],
      }));
      await appendAudit('transfer.receive', 'transfers', trf.id, `استلام تحويل ${trf.batchNumber} بفرع ${trf.toBranchName}`);
      showToast('تم استلام التحويل وإضافة الرصيد للفرع.');
    },
    [session, state.transfers, appendAudit, showToast]
  );

  const recordStockCount = useCallback(
    async (data: { batchId: string; countDate: string; countedQty: number; reason: string }) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) return;
      const batch = state.stockBatches.find((b) => b.id === data.batchId);
      if (!batch) throw new Error('التشغيلة غير موجودة.');
      const now = new Date().toISOString();
      const countId = makeId('cnt');
      const varianceQty = computeCountVariance(batch.quantity, data.countedQty);
      const record: StockCount = {
        id: countId,
        centerId: session.centerId,
        branchId: batch.branchId,
        countDate: data.countDate,
        itemId: batch.itemId,
        itemName: batch.itemName,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        systemQty: batch.quantity,
        countedQty: data.countedQty,
        varianceQty,
        status: 'draft',
        reason: data.reason.trim(),
        countedByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production') {
        await setDoc(doc(db, `centers/${session.centerId}/stockCounts`, countId), {
          ...sanitizeForFirestore({ ...record } as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser?.uid || session.uid,
        });
      }
      setState((prev) => ({ ...prev, stockCounts: [record, ...prev.stockCounts] }));
      await appendAudit('stockCount.create', 'stockCounts', countId, `تسجيل جرد للتشغيلة ${batch.batchNumber} (فرق: ${varianceQty})`);
      showToast('تم حفظ مسودة الجرد بانتظار الاعتماد.');
    },
    [session, state.stockBatches, appendAudit, showToast]
  );

  const approveStockCount = useCallback(
    async (countId: string) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) return;
      const cnt = state.stockCounts.find((c) => c.id === countId);
      if (!cnt || cnt.status === 'approved') return;
      const now = new Date().toISOString();
      const movId = makeId('mov');
      const mov: StockMovement | null =
        cnt.varianceQty !== 0
          ? {
              id: movId,
              centerId: session.centerId,
              branchId: cnt.branchId,
              itemId: cnt.itemId,
              itemName: cnt.itemName,
              batchId: cnt.batchId,
              batchNumber: cnt.batchNumber,
              movementType: 'count_adjust',
              qtyDelta: cnt.varianceQty,
              refType: 'count',
              refId: cnt.id,
              reason: `تسوية جرد: ${cnt.reason}`,
              performedByName: session.fullName,
              movementDate: cnt.countDate,
              createdAt: now,
              updatedAt: now,
              createdBy: session.uid,
            }
          : null;
      if (session.environment === 'production') {
        const uid = auth.currentUser?.uid || session.uid;
        const wb = writeBatch(db);
        wb.update(doc(db, `centers/${session.centerId}/stockCounts`, cnt.id), {
          status: 'approved',
          approvedByName: session.fullName,
          updatedAt: serverTimestamp(),
        });
        wb.update(doc(db, `centers/${session.centerId}/stockBatches`, cnt.batchId), {
          quantity: cnt.countedQty,
          updatedAt: serverTimestamp(),
        });
        if (mov) {
          wb.set(doc(db, `centers/${session.centerId}/stockMovements`, movId), {
            ...sanitizeForFirestore({ ...mov } as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
          });
        }
        await wb.commit();
      }
      setState((prev) => ({
        ...prev,
        stockCounts: prev.stockCounts.map((c) =>
          c.id === cnt.id ? { ...c, status: 'approved', approvedByName: session.fullName, updatedAt: now } : c
        ),
        stockBatches: prev.stockBatches.map((b) =>
          b.id === cnt.batchId ? { ...b, quantity: cnt.countedQty, updatedAt: now } : b
        ),
        stockMovements: mov ? [mov, ...prev.stockMovements] : prev.stockMovements,
      }));
      await appendAudit('stockCount.approve', 'stockCounts', cnt.id, `اعتماد جرد وتسوية رصيد ${cnt.batchNumber} إلى ${cnt.countedQty}`);
      showToast('تم اعتماد الجرد وتحديث رصيد التشغيلة.');
    },
    [session, state.stockCounts, appendAudit, showToast]
  );

  const saveClinicDevice = useCallback(
    async (
      data: Omit<ClinicDevice, 'id' | 'centerId' | 'createdAt' | 'updatedAt' | 'createdBy'>,
      id?: string
    ) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) {
        showToast('إدارة الأجهزة متاحة لأمين المخزن والإدارة فقط.', 'error');
        return;
      }
      const now = new Date().toISOString();
      const devId = id || makeId('dev');
      const existing = id ? state.devices.find((d) => d.id === id) : undefined;
      const record: ClinicDevice = {
        ...data,
        id: devId,
        centerId: session.centerId,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        createdBy: existing?.createdBy || session.uid,
      };
      if (session.environment === 'production') {
        const ref = doc(db, `centers/${session.centerId}/devices`, devId);
        const payload = sanitizeForFirestore({ ...record } as Record<string, unknown>);
        if (existing) {
          await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser?.uid || session.uid,
          });
        }
      }
      setState((prev) => ({
        ...prev,
        devices: existing
          ? prev.devices.map((d) => (d.id === devId ? record : d))
          : [record, ...prev.devices],
      }));
      await appendAudit(existing ? 'device.update' : 'device.create', 'devices', devId, `${existing ? 'تعديل' : 'إضافة'} جهاز: ${record.name}`);
      showToast(existing ? 'تم تحديث بيانات الجهاز.' : 'تمت إضافة الجهاز.');
    },
    [session, state.devices, appendAudit, showToast]
  );

  const saveDeviceMaintenance = useCallback(
    async (data: {
      deviceId: string;
      maintenanceType: DeviceMaintenance['maintenanceType'];
      scheduledDate: string;
      vendorName: string;
      costPiasters: number;
      issueDescription: string;
      resolutionNotes: string;
    }) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) return;
      const dev = state.devices.find((d) => d.id === data.deviceId);
      if (!dev) throw new Error('الجهاز غير موجود.');
      const now = new Date().toISOString();
      const mntId = makeId('mnt');
      const record: DeviceMaintenance = {
        id: mntId,
        centerId: session.centerId,
        branchId: dev.branchId,
        deviceId: dev.id,
        deviceName: dev.name,
        maintenanceType: data.maintenanceType,
        scheduledDate: data.scheduledDate,
        vendorName: data.vendorName.trim(),
        costPiasters: data.costPiasters,
        status: 'scheduled',
        issueDescription: data.issueDescription.trim(),
        resolutionNotes: data.resolutionNotes.trim(),
        recordedByName: session.fullName,
        createdAt: now,
        updatedAt: now,
        createdBy: session.uid,
      };
      if (session.environment === 'production') {
        await setDoc(doc(db, `centers/${session.centerId}/maintenance`, mntId), {
          ...sanitizeForFirestore({ ...record } as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: auth.currentUser?.uid || session.uid,
        });
      }
      setState((prev) => ({ ...prev, maintenance: [record, ...prev.maintenance] }));
      await appendAudit('maintenance.create', 'maintenance', mntId, `جدولة صيانة للجهاز ${dev.name}`);
      showToast('تمت جدولة سجل الصيانة.');
    },
    [session, state.devices, appendAudit, showToast]
  );

  const updateMaintenanceStatus = useCallback(
    async (maintId: string, status: DeviceMaintenance['status'], resolutionNotes?: string) => {
      if (!session) return;
      if (!getRoleMeta(session.role).canAccessInventory) return;
      const mnt = state.maintenance.find((m) => m.id === maintId);
      if (!mnt) return;
      const now = new Date().toISOString();
      const today = todayYmd();
      const nextDevStatus: ClinicDevice['status'] =
        status === 'in_progress' ? 'maintenance' : 'active';
      const patch: Partial<DeviceMaintenance> = {
        status,
        completedDate: status === 'completed' ? today : mnt.completedDate,
        resolutionNotes: resolutionNotes !== undefined ? resolutionNotes : mnt.resolutionNotes,
        updatedAt: now,
      };
      if (session.environment === 'production') {
        const wb = writeBatch(db);
        wb.update(doc(db, `centers/${session.centerId}/maintenance`, mnt.id), {
          ...sanitizeForFirestore(patch as Record<string, unknown>),
          updatedAt: serverTimestamp(),
        });
        const devPatch: Record<string, unknown> = { status: nextDevStatus, updatedAt: serverTimestamp() };
        if (status === 'completed') devPatch.lastMaintenanceDate = today;
        wb.update(doc(db, `centers/${session.centerId}/devices`, mnt.deviceId), devPatch);
        await wb.commit();
      }
      setState((prev) => ({
        ...prev,
        maintenance: prev.maintenance.map((m) => (m.id === mnt.id ? { ...m, ...patch } : m)),
        devices: prev.devices.map((d) =>
          d.id === mnt.deviceId
            ? { ...d, status: nextDevStatus, lastMaintenanceDate: status === 'completed' ? today : d.lastMaintenanceDate, updatedAt: now }
            : d
        ),
      }));
      await appendAudit('maintenance.status', 'maintenance', mnt.id, `تحديث صيانة ${mnt.deviceName} إلى ${status}`);
      showToast('تم تحديث حالة الصيانة والجهاز.');
    },
    [session, state.maintenance, appendAudit, showToast]
  );

  const saveServiceItem = useCallback(
    async (
      data: Pick<ServiceItem, 'name' | 'category' | 'durationMin' | 'pricePiasters' | 'description' | 'isActive'>,
      id?: string
    ) => {
      if (!session) return;
      if (session.role !== 'system_admin' && session.role !== 'branch_manager') {
        throw new Error('إضافة أو تعديل الخدمات مخصص للإدارة فقط.');
      }
      const now = new Date().toISOString();
      const targetId = id || makeId('svc');
      const targetBranchId = activeBranchId || session.branchId;
      const existing = id ? state.services.find((s) => s.id === id) : undefined;
      const existsInFirestore = Boolean(existing?.createdAt);

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/services`;
        try {
          const clean = sanitizeForFirestore({
            name: data.name.trim(),
            category: data.category,
            durationMin: data.durationMin,
            pricePiasters: data.pricePiasters,
            description: (data.description || '').trim(),
            isActive: data.isActive,
          } as Record<string, unknown>);
          if (id && existsInFirestore) {
            await updateDoc(doc(db, path, targetId), { ...clean, updatedAt: serverTimestamp() });
          } else {
            await setDoc(doc(db, path, targetId), {
              ...clean,
              centerId: session.centerId,
              branchId: existing?.branchId || targetBranchId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: auth.currentUser.uid,
            });
          }
        } catch (error) {
          showToast('تعذر حفظ الخدمة في قاعدة البيانات', 'error');
          handleFirestoreError(
            error,
            id && existsInFirestore ? OperationType.UPDATE : OperationType.CREATE,
            `${path}/${targetId}`
          );
        }
      }

      if (existing) {
        setState((prev) => ({
          ...prev,
          services: prev.services.map((s) =>
            s.id === targetId
              ? {
                  ...s,
                  ...data,
                  name: data.name.trim(),
                  description: (data.description || '').trim(),
                  updatedAt: now,
                  createdAt: s.createdAt || now,
                }
              : s
          ),
        }));
        await appendAudit('service.update', 'services', targetId, `تعديل الخدمة: ${data.name.trim()}`);
        showToast('تم تحديث الخدمة بنجاح');
      } else {
        const record: ServiceItem = {
          id: targetId,
          centerId: session.centerId,
          branchId: targetBranchId,
          name: data.name.trim(),
          category: data.category,
          durationMin: data.durationMin,
          pricePiasters: data.pricePiasters,
          description: (data.description || '').trim(),
          isActive: data.isActive,
          createdAt: now,
          updatedAt: now,
          createdBy: session.uid,
        };
        setState((prev) => ({ ...prev, services: [record, ...prev.services] }));
        await appendAudit('service.create', 'services', targetId, `إضافة خدمة جديدة: ${record.name}`);
        showToast('تم إضافة الخدمة بنجاح');
      }
    },
    [session, activeBranchId, state.services, appendAudit, showToast]
  );

  const setPatientWhatsAppConsent = useCallback(
    async (patientId: string, consent: boolean) => {
      if (!session) return;
      const patient = state.patients.find((p) => p.id === patientId);
      if (!patient) return;
      const now = new Date().toISOString();
      const consentAt = consent ? now : '';
      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/patients`;
        try {
          await updateDoc(doc(db, path, patientId), {
            whatsappConsent: consent,
            whatsappConsentAt: consentAt,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          showToast('تعذر تحديث موافقة واتساب للمريض', 'error');
          handleFirestoreError(error, OperationType.UPDATE, `${path}/${patientId}`);
        }
      }
      setState((prev) => ({
        ...prev,
        patients: prev.patients.map((p) =>
          p.id === patientId
            ? { ...p, whatsappConsent: consent, whatsappConsentAt: consentAt, updatedAt: now }
            : p
        ),
      }));
      await appendAudit(
        'patient.whatsapp_consent',
        'patients',
        patientId,
        consent
          ? `تسجيل موافقة واتساب للمريض ${patient.fullName}`
          : `سحب موافقة واتساب للمريض ${patient.fullName}`,
        patient.branchId
      );
      showToast(consent ? 'تم تسجيل موافقة المريض على رسائل واتساب.' : 'تم إيقاف رسائل واتساب لهذا المريض.');
    },
    [session, state.patients, appendAudit, showToast]
  );

  const logWhatsAppMessage = useCallback(
    async (payload: {
      patientId: string;
      patientName: string;
      branchId: string;
      phone: string;
      messageType: WhatsAppMessageLog['messageType'];
      appointmentId?: string;
      targetDate?: string;
    }) => {
      if (!session) return;
      const now = new Date().toISOString();
      const logId = makeId('wamsg');
      const newEntry: WhatsAppMessageLog = {
        id: logId,
        centerId: session.centerId,
        branchId: payload.branchId,
        patientId: payload.patientId,
        patientName: payload.patientName,
        phone: payload.phone,
        messageType: payload.messageType,
        channel: 'wa_me_manual',
        ...(payload.appointmentId ? { appointmentId: payload.appointmentId } : {}),
        ...(payload.targetDate ? { targetDate: payload.targetDate } : {}),
        sentByName: session.fullName,
        sentAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: auth.currentUser?.uid || session.uid,
      };

      // Immediately update local state so reminder banners & badges reflect sent state right away
      setState((prev) => ({
        ...prev,
        messageLogs: [newEntry, ...prev.messageLogs],
      }));

      if (session.environment === 'production' && auth.currentUser) {
        const path = `centers/${session.centerId}/messageLog`;
        try {
          await setDoc(doc(db, path, logId), {
            centerId: session.centerId,
            branchId: payload.branchId,
            patientId: payload.patientId,
            patientName: payload.patientName,
            phone: payload.phone,
            messageType: payload.messageType,
            channel: 'wa_me_manual',
            ...(payload.appointmentId ? { appointmentId: payload.appointmentId } : {}),
            ...(payload.targetDate ? { targetDate: payload.targetDate } : {}),
            sentByName: session.fullName,
            sentAt: now,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: auth.currentUser.uid,
          });
        } catch (err) {
          console.error('Failed to persist WhatsApp message log', err);
        }
      }
      await appendAudit(
        'whatsapp.manual_link',
        'messageLog',
        logId,
        `تجهيز رابط واتساب (${payload.messageType}) للمريض ${payload.patientName}`,
        payload.branchId
      );
    },
    [session, appendAudit]
  );

  const resetSandbox = useCallback(() => {
    const fresh = { ...createSandboxSeed(), messageLogs: [] };
    setState(fresh);
    localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(fresh));
    showToast('تمت إعادة ضبط البيانات التجريبية', 'info');
  }, [showToast]);

  const getPatientMedicalProfile = useCallback(
    (patientId: string) => state.medicalProfiles[patientId],
    [state.medicalProfiles]
  );

  const getPatientConsents = useCallback(
    (patientId: string) => state.consents.filter((c) => c.patientId === patientId),
    [state.consents]
  );

  const value: ItqanContextValue = {
    authReady,
    session,
    activeBranchId,
    setActiveBranchId,
    accessibleBranches,
    branches: state.branches,
    staff: state.staff,
    patients: state.patients,
    activePatients,
    medicalProfiles: state.medicalProfiles,
    consents: state.consents,
    appointments: state.appointments,
    leads: state.leads,
    waitlist: state.waitlist,
    patientCards: state.patientCards,
    cardBatches: state.cardBatches,
    membershipCardNextSeq: state.membershipCardNextSeq,
    patientLedger: state.patientLedger,
    packageTemplates: state.packageTemplates,
    patientPackages: state.patientPackages,
    sessions: state.sessions,
    visits: state.visits,
    labResults: state.labResults,
    measurements: state.measurements,
    dietPlans: state.dietPlans,
    physioAssessments: state.physioAssessments,
    exercisePlans: state.exercisePlans,
    prescriptions: state.prescriptions,
    injections: state.injections,
    mounjaroBatches: state.mounjaroBatches,
    invoices: state.invoices,
    payments: state.payments,
    installments: state.installments,
    coupons: state.coupons,
    refunds: state.refunds,
    expenses: state.expenses,
    cashDrawers: state.cashDrawers,
    cashClosings: state.cashClosings,
    shifts: state.shifts,
    attendance: state.attendance,
    leaves: state.leaves,
    commissions: state.commissions,
    stockItems: state.stockItems,
    stockBatches: state.stockBatches,
    stockMovements: state.stockMovements,
    fridgeLogs: state.fridgeLogs,
    suppliers: state.suppliers,
    purchases: state.purchases,
    transfers: state.transfers,
    stockCounts: state.stockCounts,
    devices: state.devices,
    maintenance: state.maintenance,
    ratings: state.ratings,
    services: state.services,
    messageLogs: state.messageLogs,
    auditLog: state.auditLog,
    settings: state.settings,
    duplicateGroups,
    rejectedAuthInfo,
    clearRejectedAuthInfo,
    toast,
    clearToast,
    showToast,
    loginSandbox,
    loginWithGoogle,
    loginWithEmailPassword,
    requestPasswordReset,
    completeFirstPasswordChange,
    markTwoFactorVerified,
    logout,
    saveBranch,
    saveStaff,
    createStaffAccount,
    toggleStaffActive,
    savePatient,
    mergePatients,
    updateMedicalHistory,
    addMedication,
    stopMedication,
    addContraindication,
    toggleContraindication,
    signConsent,
    revokeConsent,
    createAppointment,
    updateAppointmentStatus,
    checkInAppointment,
    saveLead,
    updateLeadStatus,
    convertLeadToPatient,
    addWaitlistEntry,
    updateWaitlistStatus,
    issuePatientCard,
    issueCardBatch,
    linkAvailableCardToPatient,
    replacePatientCard,
    revokePatientCard,
    lookupCardByQrToken,
    getPatientCards,
    depositPatientWallet,
    refundPatientWallet,
    getPatientLedger,
    savePackageTemplate,
    assignPackageToPatient,
    freezePatientPackage,
    unfreezePatientPackage,
    transferPatientPackage,
    deductPackageSession,
    addClinicalVisit,
    addLabResult,
    addMeasurement,
    addDietPlan,
    addPhysioAssessment,
    addExercisePlan,
    createPrescription,
    updatePrescriptionStatus,
    dispenseInjection,
    updateInjectionSideEffects,
    createInvoice,
    approveInvoiceDiscount,
    recordPayment,
    createRefund,
    saveCoupon,
    recordExpense,
    openCashDrawer,
    handoverCashDrawer,
    closeCashDrawer,
    createDailyClosing,
    addShift,
    recordAttendance,
    submitLeaveRequest,
    reviewLeaveRequest,
    saveCommission,
    updateCommissionStatus,
    saveStockItem,
    addStockBatch,
    quarantineStockBatch,
    dispenseStockBatch,
    autoDeductForServiceCategory,
    logFridgeTemp,
    saveSupplier,
    createPurchaseOrder,
    receivePurchaseOrder,
    createStockTransfer,
    receiveStockTransfer,
    recordStockCount,
    approveStockCount,
    saveClinicDevice,
    saveDeviceMaintenance,
    updateMaintenanceStatus,
    recordServiceRating,
    saveServiceItem,
    setPatientWhatsAppConsent,
    logWhatsAppMessage,
    saveSettings,
    resetSandbox,
    getPatientMedicalProfile,
    getPatientConsents,
  };

  return <ItqanContext.Provider value={value}>{children}</ItqanContext.Provider>;
}

export function useItqan() {
  const ctx = useContext(ItqanContext);
  if (!ctx) throw new Error('useItqan must be used inside ItqanProvider');
  return ctx;
}
