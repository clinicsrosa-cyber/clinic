import crypto from 'crypto';

export type TwoFaEnv = 'sandbox' | 'production';

export interface TotpEnrollmentRecord {
  userKey: string;
  uid: string;
  environment: TwoFaEnv;
  secretEnc: string | null;
  pendingSecretEnc: string | null;
  recoveryHashes: string[];
  enabled: boolean;
  lastUsedStep: number;
  failedAttempts: number;
  lockedUntil: number | null;
  enrolledAt: string | null;
  updatedAt: string;
}

export interface DevChallengeRecord {
  challengeId: string;
  uid: string;
  codeHash: string;
  role: string;
  environment: TwoFaEnv;
  attempts: number;
  expiresAt: number;
}

/**
 * Free Starter Tier reality:
 * - Zero SQLite files and zero local disk files.
 * - Server-side Admin SDK access to Firestore is unavailable on Google-hosted Starter Tier projects,
 *   so there is NO built-in free persistent store that is unreadable/unwritable by clients.
 * - This store therefore runs strictly in process memory (`isPersistent: false`) and resets on restart.
 * - For persistent server-only storage later, swap this adapter with an external DB (e.g. Postgres/Redis)
 *   or Firebase Admin SDK on an upgraded project.
 */
function resolveSessionSecret(): string {
  const envSecret = process.env.ITQAN_SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[Itqan Security] ITQAN_SESSION_SECRET is missing or <16 chars; generating ephemeral secret for this process only.'
    );
  }
  return crypto.randomBytes(32).toString('hex');
}

export const SESSION_SECRET = resolveSessionSecret();

const TOTP_KEY_SOURCE =
  process.env.ITQAN_TOTP_ENCRYPTION_KEY && process.env.ITQAN_TOTP_ENCRYPTION_KEY.length >= 16
    ? process.env.ITQAN_TOTP_ENCRYPTION_KEY
    : SESSION_SECRET;

const AES_KEY = crypto.scryptSync(TOTP_KEY_SOURCE, 'itqan-totp-aes256-gcm-v1', 32);

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', AES_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(encoded: string): string | null {
  const parts = encoded.split('.');
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', AES_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function hashValue(namespace: string, value: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(`${namespace}:${value}`).digest('hex');
}

export function userKeyOf(uid: string, env: TwoFaEnv): string {
  return `${env}:${uid}`;
}

const enrollments = new Map<string, TotpEnrollmentRecord>();
const rateLimits = new Map<string, { count: number; resetAt: number }>();
const verifiedSessions = new Map<string, { uid: string; role: string; environment: TwoFaEnv; expiresAt: number }>();
const devChallenges = new Map<string, DevChallengeRecord>();

export const securityStore = {
  isPersistent: false as const,
  storeMode: 'ephemeral-memory' as const,

  checkRateLimit(key: string, maxRequests = 12, windowMs = 60_000): boolean {
    const now = Date.now();
    const entry = rateLimits.get(key);
    if (!entry || now > entry.resetAt) {
      rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (entry.count >= maxRequests) return false;
    entry.count += 1;
    return true;
  },

  getEnrollment(uid: string, env: TwoFaEnv): TotpEnrollmentRecord | null {
    return enrollments.get(userKeyOf(uid, env)) ?? null;
  },

  savePendingSecret(uid: string, env: TwoFaEnv, secretBase32: string): void {
    const now = new Date().toISOString();
    const key = userKeyOf(uid, env);
    const existing = enrollments.get(key);
    enrollments.set(key, {
      userKey: key,
      uid,
      environment: env,
      secretEnc: existing?.secretEnc ?? null,
      pendingSecretEnc: encryptSecret(secretBase32),
      recoveryHashes: existing?.recoveryHashes ?? [],
      enabled: false,
      lastUsedStep: -1,
      failedAttempts: 0,
      lockedUntil: null,
      enrolledAt: null,
      updatedAt: now,
    });
  },

  activateEnrollment(
    uid: string,
    env: TwoFaEnv,
    secretBase32: string,
    recoveryHashes: string[],
    matchedStep: number
  ): void {
    const now = new Date().toISOString();
    const key = userKeyOf(uid, env);
    enrollments.set(key, {
      userKey: key,
      uid,
      environment: env,
      secretEnc: encryptSecret(secretBase32),
      pendingSecretEnc: null,
      recoveryHashes,
      enabled: true,
      lastUsedStep: matchedStep,
      failedAttempts: 0,
      lockedUntil: null,
      enrolledAt: now,
      updatedAt: now,
    });
  },

  recordSuccess(uid: string, env: TwoFaEnv, matchedStep?: number, remainingRecoveryHashes?: string[]): void {
    const key = userKeyOf(uid, env);
    const existing = enrollments.get(key);
    if (!existing) return;
    existing.failedAttempts = 0;
    existing.lockedUntil = null;
    existing.updatedAt = new Date().toISOString();
    if (remainingRecoveryHashes) {
      existing.recoveryHashes = remainingRecoveryHashes;
    } else if (typeof matchedStep === 'number') {
      existing.lastUsedStep = matchedStep;
    }
  },

  recordFailure(
    uid: string,
    env: TwoFaEnv,
    maxAttempts = 5,
    lockMs = 15 * 60_000
  ): { failedAttempts: number; lockedUntil: number | null } {
    const key = userKeyOf(uid, env);
    const existing = enrollments.get(key);
    const attempts = (existing?.failedAttempts ?? 0) + 1;
    const lockedUntil = attempts >= maxAttempts ? Date.now() + lockMs : null;
    if (existing) {
      existing.failedAttempts = lockedUntil ? 0 : attempts;
      existing.lockedUntil = lockedUntil;
      existing.updatedAt = new Date().toISOString();
    }
    return { failedAttempts: attempts, lockedUntil };
  },

  resetEnrollment(uid: string, env: TwoFaEnv): void {
    enrollments.delete(userKeyOf(uid, env));
    this.revokeVerifiedSessions(uid, env);
  },

  saveVerifiedSession(token: string, uid: string, role: string, env: TwoFaEnv, ttlMs = 12 * 60 * 60 * 1000): void {
    const tokenHash = hashValue('2fa-session', token);
    verifiedSessions.set(tokenHash, { uid, role, environment: env, expiresAt: Date.now() + ttlMs });
    const now = Date.now();
    for (const [k, v] of verifiedSessions.entries()) {
      if (v.expiresAt <= now) verifiedSessions.delete(k);
    }
  },

  hasValidVerifiedSession(token: string, uid: string, env: TwoFaEnv): boolean {
    const tokenHash = hashValue('2fa-session', token);
    const row = verifiedSessions.get(tokenHash);
    if (!row) return false;
    if (row.expiresAt <= Date.now()) {
      verifiedSessions.delete(tokenHash);
      return false;
    }
    return row.uid === uid && row.environment === env;
  },

  revokeVerifiedSessions(uid: string, env: TwoFaEnv): void {
    for (const [k, v] of verifiedSessions.entries()) {
      if (v.uid === uid && v.environment === env) verifiedSessions.delete(k);
    }
  },

  saveDevChallenge(record: DevChallengeRecord): void {
    devChallenges.set(record.challengeId, record);
  },

  getDevChallenge(challengeId: string): DevChallengeRecord | null {
    return devChallenges.get(challengeId) ?? null;
  },

  incrementDevChallengeAttempts(challengeId: string): number {
    const rec = devChallenges.get(challengeId);
    if (!rec) return 5;
    rec.attempts += 1;
    return rec.attempts;
  },

  deleteDevChallenge(challengeId: string): void {
    devChallenges.delete(challengeId);
  },
};
