import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/** Generate a 160-bit RFC 4648 Base32 secret compatible with Google/Microsoft Authenticator & Authy. */
export function generateBase32Secret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(byteLength));
}

export function generateOtpAuthUri(params: {
  secret: string;
  accountName: string;
  issuer?: string;
  digits?: number;
  period?: number;
}): string {
  const issuer = params.issuer || 'Itqan Clinic';
  const digits = params.digits || 6;
  const period = params.period || 30;
  const label = encodeURIComponent(`${issuer}:${params.accountName}`);
  const qs = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(digits),
    period: String(period),
  });
  return `otpauth://totp/${label}?${qs.toString()}`;
}

/** Compute RFC 6238 TOTP code for a specific 30-second time step. */
export function computeTotp(secretBase32: string, step: number, digits = 6): string {
  const key = base32Decode(secretBase32);
  const counter = Buffer.alloc(8);
  const high = Math.floor(step / 0x100000000);
  const low = step >>> 0;
  counter.writeUInt32BE(high, 0);
  counter.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, '0');
}

export function currentTotpStep(period = 30, nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / period);
}

/**
 * Constant-time RFC 6238 verification with ±window clock-drift tolerance
 * and strict replay protection (`step > lastUsedStep`).
 */
export function verifyTotp(
  secretBase32: string,
  code: string,
  options: { window?: number; period?: number; digits?: number; lastUsedStep?: number; nowMs?: number } = {}
): { valid: boolean; matchedStep: number | null; replayed: boolean } {
  const clean = code.replace(/\s+/g, '');
  const digits = options.digits || 6;
  if (!new RegExp(`^\\d{${digits}}$`).test(clean)) {
    return { valid: false, matchedStep: null, replayed: false };
  }

  const window = options.window ?? 1;
  const period = options.period ?? 30;
  const lastUsedStep = options.lastUsedStep ?? -1;
  const centerStep = currentTotpStep(period, options.nowMs);
  const candBuf = Buffer.from(clean);

  for (let delta = -window; delta <= window; delta++) {
    const step = centerStep + delta;
    if (step < 0) continue;
    const expected = computeTotp(secretBase32, step, digits);
    const expBuf = Buffer.from(expected);
    if (candBuf.length === expBuf.length && crypto.timingSafeEqual(candBuf, expBuf)) {
      if (step <= lastUsedStep) {
        return { valid: false, matchedStep: step, replayed: true };
      }
      return { valid: true, matchedStep: step, replayed: false };
    }
  }

  return { valid: false, matchedStep: null, replayed: false };
}

/** Generate human-readable single-use recovery backup codes (XXXX-XXXX). */
export function generateRecoveryCodes(count = 8): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
