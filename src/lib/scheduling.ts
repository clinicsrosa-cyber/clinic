import type { Appointment } from '../types/domain';

export const CLINIC_ROOMS = ['عيادة 1 (تغذية)', 'غرفة تأهيل 1', 'غرفة الأجهزة'] as const;

export const CLINIC_DEVICES = [
  '',
  'InBody 570',
  'Cavitation Pro',
  'Cryolipolysis Duo',
  'Shockwave Physio',
  'HIFEM Sculpt',
] as const;

export interface ConflictCandidate {
  branchId: string;
  patientId: string;
  staffId: string;
  roomName: string;
  deviceName?: string;
  date: string;
  startTime: string;
  durationMin: number;
  excludeAppointmentId?: string;
}

export interface AppointmentConflict {
  kind: 'staff' | 'room' | 'patient' | 'device';
  message: string;
  conflicting: Appointment;
}

const ACTIVE_CONFLICT_STATUSES = new Set(['booked', 'arrived', 'in_session']);

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number(n));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function intervalsOverlap(
  startA: number,
  durationA: number,
  startB: number,
  durationB: number
): boolean {
  const endA = startA + Math.max(durationA, 1);
  const endB = startB + Math.max(durationB, 1);
  return startA < endB && startB < endA;
}

export function formatMinutesToTime(totalMin: number): string {
  const clamped = Math.max(0, totalMin);
  const h = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function findAppointmentConflicts(
  appointments: Appointment[],
  candidate: ConflictCandidate
): AppointmentConflict[] {
  const candStart = parseTimeToMinutes(candidate.startTime);
  const candEnd = formatMinutesToTime(candStart + candidate.durationMin);
  const conflicts: AppointmentConflict[] = [];

  for (const apt of appointments) {
    if (candidate.excludeAppointmentId && apt.id === candidate.excludeAppointmentId) continue;
    if (apt.date !== candidate.date) continue;
    if (!ACTIVE_CONFLICT_STATUSES.has(apt.status)) continue;

    const aptStart = parseTimeToMinutes(apt.startTime);
    if (!intervalsOverlap(candStart, candidate.durationMin, aptStart, apt.durationMin)) continue;
    const aptEnd = formatMinutesToTime(aptStart + apt.durationMin);
    const windowLabel = `${apt.startTime}–${aptEnd}`;

    if (apt.staffId && candidate.staffId && apt.staffId === candidate.staffId) {
      conflicts.push({
        kind: 'staff',
        conflicting: apt,
        message: `تعارض في جدول ${apt.staffName || 'الطبيب'}: لديه موعد (${apt.patientName}) من ${windowLabel} (الطلب: ${candidate.startTime}–${candEnd}).`,
      });
    }

    if (apt.branchId === candidate.branchId && apt.roomName === candidate.roomName) {
      conflicts.push({
        kind: 'room',
        conflicting: apt,
        message: `تعارض في الغرفة (${apt.roomName}): محجوزة للمريض ${apt.patientName} من ${windowLabel}.`,
      });
    }

    if (apt.patientId === candidate.patientId) {
      conflicts.push({
        kind: 'patient',
        conflicting: apt,
        message: `تعارض للمريض (${apt.patientName}): لديه موعد آخر (${apt.serviceName}) من ${windowLabel}.`,
      });
    }

    if (
      candidate.deviceName &&
      apt.deviceName &&
      apt.branchId === candidate.branchId &&
      apt.deviceName === candidate.deviceName
    ) {
      conflicts.push({
        kind: 'device',
        conflicting: apt,
        message: `تعارض في الجهاز (${apt.deviceName}): محجوز للمريض ${apt.patientName} من ${windowLabel}.`,
      });
    }
  }

  return conflicts;
}

/** Generate a cryptographically random opaque QR card token containing zero PII. */
export function generateOpaqueCardToken(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `itq_card_${hex}`;
}

export const SLOT_LOCK_BUCKET_MIN = 5;

export type LockResourceType = 'staff' | 'room' | 'device' | 'patient';

export const LOCK_RESOURCE_LABEL: Record<LockResourceType, string> = {
  staff: 'الطبيب / الأخصائي',
  room: 'الغرفة',
  device: 'الجهاز',
  patient: 'المريض',
};

export interface BookingLockSpec {
  id: string;
  resourceType: LockResourceType;
  resourceKey: string;
  date: string; // YYYY-MM-DD
  slot: string; // HH:MM
}

export interface BookingLockInput {
  branchId: string;
  patientId?: string;
  staffId: string;
  roomName: string;
  deviceName?: string;
  date: string;
  startTime: string;
  durationMin: number;
}

/** Deterministic 16-char lowercase hex hash (dual 32-bit FNV-1a) — synchronous, ASCII-safe, zero PII. */
export function hashResourceKey(
  resourceType: LockResourceType,
  scope: string,
  rawValue: string
): string {
  const normalized = `${resourceType}|${scope.trim().toLowerCase()}|${rawValue.trim().toLowerCase()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}`;
}

/** Expand [startTime, startTime + durationMin) into fixed 5-minute bucket labels (HH:MM). */
export function expandIntervalToSlots(
  startTime: string,
  durationMin: number,
  bucketMin: number = SLOT_LOCK_BUCKET_MIN
): string[] {
  const startMin = parseTimeToMinutes(startTime);
  const safeDuration = Math.max(durationMin, 1);
  const endMin = startMin + safeDuration;
  if (startMin < 0 || endMin > 24 * 60) {
    throw new Error('لا يمكن أن يتجاوز وقت الموعد منتصف الليل.');
  }
  const firstBucket = Math.floor(startMin / bucketMin) * bucketMin;
  const endBucketExclusive = Math.ceil(endMin / bucketMin) * bucketMin;
  const slots: string[] = [];
  for (let m = firstBucket; m < endBucketExclusive; m += bucketMin) {
    slots.push(formatMinutesToTime(m));
  }
  return slots;
}

/**
 * Build deterministic Firestore lock document specs for every 5-minute bucket
 * touched by the appointment across staff (center-wide), room (branch-scoped),
 * optional device (branch-scoped), and optional patient (center-wide).
 */
export function buildBookingLocks(input: BookingLockInput): BookingLockSpec[] {
  const slots = expandIntervalToSlots(input.startTime, input.durationMin, SLOT_LOCK_BUCKET_MIN);
  const compactDate = input.date.replace(/-/g, '');
  const resources: Array<{ type: LockResourceType; key: string }> = [];

  if (input.staffId) {
    resources.push({
      type: 'staff',
      key: hashResourceKey('staff', 'center', input.staffId),
    });
  }
  if (input.roomName) {
    resources.push({
      type: 'room',
      key: hashResourceKey('room', input.branchId, input.roomName),
    });
  }
  if (input.deviceName && input.deviceName.trim()) {
    resources.push({
      type: 'device',
      key: hashResourceKey('device', input.branchId, input.deviceName),
    });
  }
  if (input.patientId && input.patientId.trim()) {
    resources.push({
      type: 'patient',
      key: hashResourceKey('patient', 'center', input.patientId),
    });
  }

  const locks: BookingLockSpec[] = [];
  for (const res of resources) {
    for (const slot of slots) {
      const compactSlot = slot.replace(':', '');
      locks.push({
        id: `${res.type}_${compactDate}_${compactSlot}_${res.key}`,
        resourceType: res.type,
        resourceKey: res.key,
        date: input.date,
        slot,
      });
    }
  }
  return locks;
}

