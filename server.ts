import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  decryptSecret,
  hashValue,
  securityStore,
  SESSION_SECRET,
  type TwoFaEnv,
} from './server/securityStore';
import {
  generateBase32Secret,
  generateOtpAuthUri,
  generateRecoveryCodes,
  normalizeRecoveryCode,
  verifyTotp,
} from './server/totp';

const PORT = Number(process.env.PORT || 3000);

// Strictly OFF by default and ALWAYS disabled in production / deployed Cloud Run builds.
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const IS_DEPLOYED_RUNTIME =
  IS_PRODUCTION ||
  Boolean(process.env.K_SERVICE) ||
  Boolean(process.env.CLOUD_RUN_JOB) ||
  String(process.env.APP_URL || '').includes('ais-pre-');
const ALLOW_DEV_2FA_ECHO = !IS_DEPLOYED_RUNTIME && process.env.ITQAN_2FA_DEV_ECHO === 'true';

const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

// Security headers (iframe-safe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function signVerified2FAToken(uid: string, role: string, env: TwoFaEnv): string {
  const payload = Buffer.from(
    JSON.stringify({ uid, role, env, exp: Date.now() + 12 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const token = `${payload}.${sig}`;
  securityStore.saveVerifiedSession(token, uid, role, env);
  return token;
}

function verify2FAToken(token: string, expectedUid: string, expectedEnv: TwoFaEnv): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid: string;
      env: string;
      exp: number;
    };
    if (parsed.uid !== expectedUid || parsed.env !== expectedEnv || parsed.exp <= Date.now()) {
      return false;
    }
    return securityStore.hasValidVerifiedSession(token, expectedUid, expectedEnv);
  } catch {
    return false;
  }
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  hasSystemAdminClaim: boolean;
  claimRole: string | null;
}

async function verifyFirebaseBearer(authHeader?: string): Promise<VerifiedFirebaseUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    const emailVerified = payload.email_verified === true;
    const claimRole = typeof payload.role === 'string' ? payload.role : null;
    const hasSystemAdminClaim = claimRole === 'system_admin' || payload.admin === true;
    if (!uid || !email) return null;
    return { uid, email, emailVerified, hasSystemAdminClaim, claimRole };
  } catch {
    return null;
  }
}

async function authorize2FARequest(
  req: express.Request,
  uid: string,
  environment: TwoFaEnv
): Promise<{ ok: true; email?: string } | { ok: false; status: number; error: string }> {
  if (environment === 'production') {
    const verified = await verifyFirebaseBearer(req.headers.authorization);
    if (!verified || !verified.emailVerified || verified.uid !== uid) {
      return { ok: false, status: 401, error: 'جلسة الدخول غير موثقة.' };
    }
    return { ok: true, email: verified.email };
  }
  if (!uid.startsWith('demo-')) {
    return { ok: false, status: 403, error: 'معرف المستخدم التجريبي غير صالح.' };
  }
  return { ok: true, email: `${uid}@sandbox.itqan.local` };
}

function consumeRecoveryCode(hashes: string[], rawInput: string): { matched: boolean; remaining: string[] } {
  const normalized = normalizeRecoveryCode(rawInput);
  if (normalized.length < 8) return { matched: false, remaining: hashes };
  const candidate = hashValue('recovery-code', normalized);
  const candBuf = Buffer.from(candidate);
  const idx = hashes.findIndex((h) => {
    const hBuf = Buffer.from(h);
    return hBuf.length === candBuf.length && crypto.timingSafeEqual(hBuf, candBuf);
  });
  if (idx === -1) return { matched: false, remaining: hashes };
  const remaining = hashes.filter((_, i) => i !== idx);
  return { matched: true, remaining };
}

// ---------- API Routes ----------

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'itqan-api',
    stage: 1,
    twoFactorMethod: 'totp',
    devEchoEnabled: ALLOW_DEV_2FA_ECHO,
    persistentStore: securityStore.isPersistent,
    storeMode: securityStore.storeMode,
    timestamp: new Date().toISOString(),
  });
});

const STAFF_USERNAME_EMAIL_REGEX = /^[a-z0-9_-]{3,32}@rosa\.invalid$/;

// Verify Firebase ID token & read authoritative role ONLY from custom claims (no hardcoded emails)
app.post('/api/auth/session', async (req, res) => {
  const verified = await verifyFirebaseBearer(req.headers.authorization);
  const isStaffUsernameEmail = verified ? STAFF_USERNAME_EMAIL_REGEX.test(verified.email) : false;
  if (!verified || (!verified.emailVerified && !isStaffUsernameEmail)) {
    res.status(401).json({ error: 'تعذر التحقق من الهوية أو البريد الإلكتروني غير موثق.' });
    return;
  }

  // Never trust system_admin claims on unverified synthetic @rosa.invalid staff accounts
  const hasSystemAdminClaim = verified.emailVerified && verified.hasSystemAdminClaim;
  const role: string = hasSystemAdminClaim ? 'system_admin' : 'pending_staff_lookup';
  const twoFactorHeader = typeof req.headers['x-itqan-2fa'] === 'string' ? req.headers['x-itqan-2fa'] : '';
  const enrollment = securityStore.getEnrollment(verified.uid, 'production');
  const twoFactorRequired = hasSystemAdminClaim;
  const twoFactorVerified = twoFactorRequired
    ? verify2FAToken(twoFactorHeader, verified.uid, 'production')
    : true;

  res.json({
    uid: verified.uid,
    email: verified.email,
    role,
    isStaffUsernameAuth: isStaffUsernameEmail && !verified.emailVerified,
    hasSystemAdminClaim,
    twoFactorMethod: 'totp',
    twoFactorEnrolled: Boolean(enrollment?.enabled),
    twoFactorRequired,
    twoFactorVerified,
  });
});

const identityBodySchema = z.object({
  uid: z.string().min(2).max(128),
  role: z.enum(['system_admin', 'branch_manager', 'reception', 'doctor', 'specialist', 'inventory']),
  environment: z.enum(['sandbox', 'production']),
  email: z.string().email().max(160).optional(),
});

// Check persistent TOTP enrollment status and optionally verify an existing signed session token
app.post('/api/auth/2fa/status', async (req, res) => {
  const { uid, environment, token } = req.body as {
    uid?: string;
    environment?: TwoFaEnv;
    token?: string;
  };
  if (!uid || (environment !== 'sandbox' && environment !== 'production')) {
    res.status(400).json({ verified: false, enrolled: false });
    return;
  }
  const enrollment = securityStore.getEnrollment(uid, environment);
  const now = Date.now();
  const lockedUntil = enrollment?.lockedUntil && enrollment.lockedUntil > now ? enrollment.lockedUntil : null;
  const verified = token ? verify2FAToken(token, uid, environment) : false;

  res.json({
    verified,
    enrolled: Boolean(enrollment?.enabled),
    method: 'totp',
    persistentStore: securityStore.isPersistent,
    storeMode: securityStore.storeMode,
    lockedUntil,
    remainingRecoveryCodes: enrollment?.enabled ? enrollment.recoveryHashes.length : 0,
  });
});

// Step 1 of free TOTP enrollment: generate encrypted pending secret & otpauth:// URI for QR code
app.post('/api/auth/2fa/totp/setup', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (!securityStore.checkRateLimit(`totp-setup:${ip}`, 10, 60_000)) {
    res.status(429).json({ error: 'تم تجاوز عدد المحاولات المسموح به. انتظر دقيقة.' });
    return;
  }

  const parsed = identityBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات إعداد التحقق غير صالحة.' });
    return;
  }

  const { uid, environment, email } = parsed.data;
  const authCheck = await authorize2FARequest(req, uid, environment);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const existing = securityStore.getEnrollment(uid, environment);
  if (existing?.enabled) {
    res.status(409).json({ error: 'تطبيق المصادقة مفعّل بالفعل لهذا الحساب.' });
    return;
  }

  const secret = generateBase32Secret(20);
  securityStore.savePendingSecret(uid, environment, secret);

  const accountName = authCheck.email || email || uid;
  const issuer = environment === 'sandbox' ? 'Itqan Sandbox' : 'Itqan Clinic';
  const otpauthUri = generateOtpAuthUri({ secret, accountName, issuer });

  res.json({
    secret,
    otpauthUri,
    issuer,
    accountName,
    periodSeconds: 30,
    digits: 6,
  });
});

const confirmBodySchema = identityBodySchema.extend({
  code: z.string().regex(/^\d{6}$/, 'رمز المصادقة يجب أن يكون 6 أرقام'),
});

// Step 2 of TOTP enrollment: verify first 6-digit code from Authenticator app, persist secret & issue 8 recovery codes
app.post('/api/auth/2fa/totp/confirm', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (!securityStore.checkRateLimit(`totp-confirm:${ip}`, 15, 60_000)) {
    res.status(429).json({ error: 'محاولات كثيرة. انتظر دقيقة.' });
    return;
  }

  const parsed = confirmBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'أدخل رمزاً مكوناً من 6 أرقام من تطبيق المصادقة.' });
    return;
  }

  const { uid, role, environment, code } = parsed.data;
  const authCheck = await authorize2FARequest(req, uid, environment);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const enrollment = securityStore.getEnrollment(uid, environment);
  if (enrollment?.enabled) {
    res.status(409).json({ error: 'تطبيق المصادقة مفعّل بالفعل.' });
    return;
  }
  if (!enrollment?.pendingSecretEnc) {
    res.status(400).json({ error: 'ابدأ إعداد تطبيق المصادقة أولاً.' });
    return;
  }

  const secret = decryptSecret(enrollment.pendingSecretEnc);
  if (!secret) {
    res.status(500).json({ error: 'تعذر فك تشفير المفتاح المؤقت. أعد بدء الإعداد.' });
    return;
  }

  const check = verifyTotp(secret, code, { window: 1, lastUsedStep: -1 });
  if (!check.valid || check.matchedStep === null) {
    res.status(401).json({ error: 'الرمز غير صحيح. تأكد من مزامنة وقت الهاتف وأعد المحاولة.' });
    return;
  }

  const recoveryCodes = generateRecoveryCodes(8);
  const recoveryHashes = recoveryCodes.map((c) => hashValue('recovery-code', normalizeRecoveryCode(c)));
  securityStore.activateEnrollment(uid, environment, secret, recoveryHashes, check.matchedStep);

  const verifiedToken = signVerified2FAToken(uid, role, environment);
  res.json({
    verified: true,
    verifiedToken,
    recoveryCodes,
    environment,
  });
});

const totpVerifySchema = identityBodySchema.extend({
  code: z.string().trim().min(6).max(20),
});

// Verify TOTP 6-digit code OR single-use XXXX-XXXX recovery code with replay protection & persistent lockout
app.post('/api/auth/2fa/totp/verify', async (req, res) => {
  const ip = req.ip || 'unknown';
  if (!securityStore.checkRateLimit(`totp-verify:${ip}`, 20, 60_000)) {
    res.status(429).json({ error: 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.' });
    return;
  }

  const parsed = totpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'أدخل رمز المصادقة (6 أرقام) أو رمز الاسترداد.' });
    return;
  }

  const { uid, role, environment, code } = parsed.data;
  const authCheck = await authorize2FARequest(req, uid, environment);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }

  const enrollment = securityStore.getEnrollment(uid, environment);
  if (!enrollment?.enabled || !enrollment.secretEnc) {
    res.status(400).json({ error: 'لم يتم تفعيل تطبيق المصادقة لهذا الحساب بعد.' });
    return;
  }

  const now = Date.now();
  if (enrollment.lockedUntil && enrollment.lockedUntil > now) {
    res.status(429).json({
      error: 'تم قفل التحقق مؤقتاً بعد 5 محاولات خاطئة. حاول بعد انتهاء المدة.',
      lockedUntil: enrollment.lockedUntil,
    });
    return;
  }

  const cleanDigits = code.replace(/\s+/g, '');
  let usedRecovery = false;
  let remainingRecoveryHashes: string[] | undefined;

  if (/^\d{6}$/.test(cleanDigits)) {
    const secret = decryptSecret(enrollment.secretEnc);
    if (!secret) {
      res.status(500).json({ error: 'تعذر قراءة مفتاح المصادقة المحفوظ.' });
      return;
    }
    const check = verifyTotp(secret, cleanDigits, {
      window: 1,
      lastUsedStep: enrollment.lastUsedStep,
    });
    if (check.replayed) {
      res.status(401).json({ error: 'هذا الرمز استُخدم للتو. انتظر الرمز التالي بعد 30 ثانية.' });
      return;
    }
    if (!check.valid || check.matchedStep === null) {
      const fail = securityStore.recordFailure(uid, environment, 5, 15 * 60_000);
      if (fail.lockedUntil) {
        res.status(429).json({
          error: 'تم قفل التحقق لمدة 15 دقيقة بعد 5 محاولات خاطئة.',
          lockedUntil: fail.lockedUntil,
        });
        return;
      }
      res.status(401).json({
        error: `رمز المصادقة غير صحيح. (${5 - fail.failedAttempts} محاولات متبقية)`,
      });
      return;
    }
    securityStore.recordSuccess(uid, environment, check.matchedStep);
  } else {
    const rec = consumeRecoveryCode(enrollment.recoveryHashes, code);
    if (!rec.matched) {
      const fail = securityStore.recordFailure(uid, environment, 5, 15 * 60_000);
      if (fail.lockedUntil) {
        res.status(429).json({
          error: 'تم قفل التحقق لمدة 15 دقيقة بعد 5 محاولات خاطئة.',
          lockedUntil: fail.lockedUntil,
        });
        return;
      }
      res.status(401).json({
        error: `رمز الاسترداد غير صحيح أو سبق استخدامه. (${5 - fail.failedAttempts} محاولات متبقية)`,
      });
      return;
    }
    usedRecovery = true;
    remainingRecoveryHashes = rec.remaining;
    securityStore.recordSuccess(uid, environment, undefined, rec.remaining);
  }

  const verifiedToken = signVerified2FAToken(uid, role, environment);
  res.json({
    verified: true,
    verifiedToken,
    environment,
    usedRecoveryCode: usedRecovery,
    remainingRecoveryCodes: remainingRecoveryHashes
      ? remainingRecoveryHashes.length
      : enrollment.recoveryHashes.length,
  });
});

// Reset TOTP enrollment (only after proving possession of current TOTP or recovery code)
app.post('/api/auth/2fa/totp/reset', async (req, res) => {
  const parsed = totpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'أدخل الرمز الحالي لتأكيد إعادة التعيين.' });
    return;
  }
  const { uid, environment, code } = parsed.data;
  const authCheck = await authorize2FARequest(req, uid, environment);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }
  const enrollment = securityStore.getEnrollment(uid, environment);
  if (!enrollment?.enabled || !enrollment.secretEnc) {
    res.status(400).json({ error: 'لا يوجد تحقق مفعّل لإعادة تعيينه.' });
    return;
  }
  const secret = decryptSecret(enrollment.secretEnc);
  const totpOk = secret
    ? verifyTotp(secret, code.replace(/\s+/g, ''), { window: 1, lastUsedStep: enrollment.lastUsedStep }).valid
    : false;
  const recOk = !totpOk && consumeRecoveryCode(enrollment.recoveryHashes, code).matched;
  if (!totpOk && !recOk) {
    res.status(401).json({ error: 'رمز التحقق الحالي غير صحيح.' });
    return;
  }
  securityStore.resetEnrollment(uid, environment);
  res.json({ reset: true });
});

app.post('/api/auth/2fa/logout', async (req, res) => {
  const { uid, environment } = req.body as { uid?: string; environment?: TwoFaEnv };
  if (!uid || (environment !== 'sandbox' && environment !== 'production')) {
    res.status(400).json({ ok: false });
    return;
  }
  const authCheck = await authorize2FARequest(req, uid, environment);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }
  securityStore.revokeVerifiedSessions(uid, environment);
  res.json({ ok: true });
});

// Legacy dev OTP echo endpoints — strictly disabled by default AND blocked in production.
app.post('/api/auth/2fa/challenge', async (req, res) => {
  if (!ALLOW_DEV_2FA_ECHO) {
    res.status(403).json({
      error: 'رموز الاختبار المؤقتة معطلة. استخدم تطبيق المصادقة (TOTP) عبر /api/auth/2fa/totp/*.',
    });
    return;
  }
  const parsed = identityBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات طلب التحقق غير صالحة.' });
    return;
  }
  const { uid, role, environment } = parsed.data;
  const authCheck = await authorize2FARequest(req, uid, environment);
  if (!authCheck.ok) {
    res.status(authCheck.status).json({ error: authCheck.error });
    return;
  }
  const code = String(crypto.randomInt(100000, 999999));
  const challengeId = crypto.randomBytes(16).toString('hex');
  securityStore.saveDevChallenge({
    challengeId,
    uid,
    codeHash: hashValue(`dev-otp:${challengeId}`, code),
    role,
    environment,
    attempts: 0,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });
  res.json({ challengeId, expiresInSeconds: 300, previewCode: code });
});

app.post('/api/auth/2fa/verify', (req, res) => {
  if (!ALLOW_DEV_2FA_ECHO) {
    res.status(403).json({ error: 'رموز الاختبار المؤقتة معطلة. استخدم تطبيق المصادقة (TOTP).' });
    return;
  }
  const parsed = z
    .object({
      challengeId: z.string().min(10).max(64),
      code: z.string().regex(/^\d{6}$/),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'أدخل رمزاً مكوناً من 6 أرقام.' });
    return;
  }
  const rec = securityStore.getDevChallenge(parsed.data.challengeId);
  if (!rec || rec.expiresAt < Date.now()) {
    securityStore.deleteDevChallenge(parsed.data.challengeId);
    res.status(400).json({ error: 'انتهت صلاحية الرمز.' });
    return;
  }
  const cand = Buffer.from(hashValue(`dev-otp:${rec.challengeId}`, parsed.data.code));
  const exp = Buffer.from(rec.codeHash);
  if (cand.length !== exp.length || !crypto.timingSafeEqual(cand, exp)) {
    const attempts = securityStore.incrementDevChallengeAttempts(rec.challengeId);
    if (attempts >= 5) {
      securityStore.deleteDevChallenge(rec.challengeId);
      res.status(429).json({ error: 'تم قفل الرمز بعد 5 محاولات خاطئة.' });
      return;
    }
    res.status(401).json({ error: 'رمز التحقق غير صحيح.' });
    return;
  }
  securityStore.deleteDevChallenge(rec.challengeId);
  const verifiedToken = signVerified2FAToken(rec.uid, rec.role, rec.environment);
  res.json({ verified: true, verifiedToken, environment: rec.environment });
});

// Server-side input validation endpoint for mutations
const validationSchemas: Record<string, z.ZodTypeAny> = {
  branch: z.object({
    name: z.string().trim().min(2).max(100),
    code: z.string().trim().min(2).max(20),
    city: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(8).max(20),
    roomsCount: z.number().int().min(1).max(200),
  }),
  patient: z.object({
    fullName: z.string().trim().min(3).max(120),
    phone: z.string().regex(/^\+201[0125][0-9]{8}$/),
    gender: z.enum(['female', 'male']),
    branchId: z.string().regex(/^[a-zA-Z0-9_\-]+$/).max(128),
  }),
  appointment: z.object({
    branchId: z.string().regex(/^[a-zA-Z0-9_\-]+$/).max(128),
    patientId: z.string().regex(/^[a-zA-Z0-9_\-]+$/).max(128),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: z.string().regex(/^[0-2][0-9]:[0-5][0-9]$/),
    durationMin: z.number().int().min(15).max(240),
    pricePiasters: z.number().int().min(0).max(100000000),
  }),
};

app.post('/api/validate/:entity', (req, res) => {
  const schema = validationSchemas[req.params.entity];
  if (!schema) {
    res.status(404).json({ error: 'نوع السجل غير معروف.' });
    return;
  }
  const result = schema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ error: 'البيانات المدخلة غير صالحة.', issues: result.error.issues });
    return;
  }
  res.json({ valid: true, data: result.data });
});

async function startServer() {
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Itqan server listening on http://localhost:${PORT} (2FA=TOTP, storeMode=${securityStore.storeMode}, devEcho=${ALLOW_DEV_2FA_ECHO})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
