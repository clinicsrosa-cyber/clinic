/**
 * Money helpers: ALL amounts are stored as integer piasters (قروش).
 * Example: 250.00 EGP === 25000 piasters.
 */
export function egpToPiasters(egp: number): number {
  if (!Number.isFinite(egp) || egp < 0) return 0;
  return Math.round(egp * 100);
}

export function piastersToEgp(piasters: number): number {
  if (!Number.isFinite(piasters)) return 0;
  return piasters / 100;
}

export function formatEgp(piasters: number): string {
  const value = piastersToEgp(piasters);
  return `${value.toLocaleString('ar-EG', {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} ج.م`;
}

/**
 * Normalize Egyptian mobile numbers into E.164 (+201XXXXXXXXX).
 * Accepts: 01012345678, 1012345678, 201012345678, +201012345678, with spaces/dashes.
 */
export function normalizeEgyptPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('01')) {
    return `+20${digits.slice(1)}`;
  }
  if (digits.length === 10 && digits.startsWith('1')) {
    return `+20${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('201')) {
    return `+${digits}`;
  }
  if (digits.length === 13 && digits.startsWith('2001')) {
    return `+20${digits.slice(3)}`;
  }
  return raw.trim();
}

export function isValidEgyptPhone(raw: string): boolean {
  const normalized = normalizeEgyptPhone(raw);
  return /^\+201[0125][0-9]{8}$/.test(normalized);
}

export function formatEgyptPhoneDisplay(phone: string): string {
  if (/^\+201[0125][0-9]{8}$/.test(phone)) {
    const local = `0${phone.slice(3)}`;
    return `${local.slice(0, 3)} ${local.slice(3, 7)} ${local.slice(7)}`;
  }
  return phone;
}

export function normalizeArabicName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/\s+/g, ' ');
}

export function formatArabicDate(isoOrYmd: string): string {
  if (!isoOrYmd) return '—';
  const date = isoOrYmd.length === 10 ? new Date(`${isoOrYmd}T12:00:00`) : new Date(isoOrYmd);
  if (Number.isNaN(date.getTime())) return isoOrYmd;
  return date.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatArabicDateTime(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(8, '0');
}
