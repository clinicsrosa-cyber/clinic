import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import type { Branch, PatientCard } from '../types/domain';
import { exportArabicExcel } from './exportArabic';

// CR80 physical card dimensions (mm)
export const CARD_TRIM_W_MM = 85.6;
export const CARD_TRIM_H_MM = 54;
export const CARD_BLEED_MM = 3;
export const CARD_FULL_W_MM = CARD_TRIM_W_MM + CARD_BLEED_MM * 2; // 91.6 mm
export const CARD_FULL_H_MM = CARD_TRIM_H_MM + CARD_BLEED_MM * 2; // 60.0 mm
export const CARD_DPI = 300;

const MM_TO_PX = CARD_DPI / 25.4;
export const CANVAS_W = Math.round(CARD_FULL_W_MM * MM_TO_PX); // 1082 px
export const CANVAS_H = Math.round(CARD_FULL_H_MM * MM_TO_PX); // 709 px
const BLEED_PX = CARD_BLEED_MM * MM_TO_PX; // ~35.43 px
const TRIM_W_PX = CARD_TRIM_W_MM * MM_TO_PX; // ~1011.02 px
const TRIM_H_PX = CARD_TRIM_H_MM * MM_TO_PX; // ~637.80 px

export const ROSA_COLORS = {
  green: '#0B3F3A',
  lime: '#B8CD34',
  bg: '#FAFBF5',
  white: '#FFFFFF',
  border: '#DCE2D8',
};

const LOGO_SRC = '/rosa-logo.jpg';

let cachedLogoImg: HTMLImageElement | null = null;
let fontsLoaded = false;

export async function ensureCardAssetsLoaded(): Promise<HTMLImageElement | null> {
  if (!fontsLoaded && typeof document !== 'undefined' && document.fonts) {
    try {
      await Promise.all([
        document.fonts.load('400 28px Almarai'),
        document.fonts.load('700 42px Almarai'),
        document.fonts.load('800 56px Almarai'),
      ]);
      await document.fonts.ready;
    } catch {
      // Proceed even if webfont loader fails offline
    }
    fontsLoaded = true;
  }

  if (cachedLogoImg && cachedLogoImg.complete && cachedLogoImg.naturalWidth > 0) {
    return cachedLogoImg;
  }

  if (typeof Image === 'undefined') return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedLogoImg = img;
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = LOGO_SRC;
  });
}

/**
 * Parse and deduplicate all branch booking/WhatsApp phone numbers.
 * Always reads dynamically from the Branch record (never hardcoded).
 */
export function getBranchPhones(branch: Pick<Branch, 'phone' | 'whatsappPhones'> | null | undefined): string[] {
  if (!branch) return [];
  const raw: string[] = [];
  if (branch.phone) raw.push(branch.phone);
  if (branch.whatsappPhones) {
    raw.push(...branch.whatsappPhones.split(/[\n,;،]+/));
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCropMarks(ctx: CanvasRenderingContext2D, color: string) {
  const markLen = 18;
  const gap = 8;
  const x0 = BLEED_PX;
  const y0 = BLEED_PX;
  const x1 = BLEED_PX + TRIM_W_PX;
  const y1 = BLEED_PX + TRIM_H_PX;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x0 - gap - markLen, y0);
  ctx.lineTo(x0 - gap, y0);
  ctx.moveTo(x0, y0 - gap - markLen);
  ctx.lineTo(x0, y0 - gap);
  // Top-right
  ctx.moveTo(x1 + gap, y0);
  ctx.lineTo(x1 + gap + markLen, y0);
  ctx.moveTo(x1, y0 - gap - markLen);
  ctx.lineTo(x1, y0 - gap);
  // Bottom-left
  ctx.moveTo(x0 - gap - markLen, y1);
  ctx.lineTo(x0 - gap, y1);
  ctx.moveTo(x0, y1 + gap);
  ctx.lineTo(x0, y1 + gap + markLen);
  // Bottom-right
  ctx.moveTo(x1 + gap, y1);
  ctx.lineTo(x1 + gap + markLen, y1);
  ctx.moveTo(x1, y1 + gap);
  ctx.lineTo(x1, y1 + gap + markLen);

  ctx.stroke();
  ctx.restore();
}

/**
 * Wrap Arabic text into at most `maxLines` lines, shrinking font size smoothly
 * until the text fits cleanly inside `maxWidth` without overflowing.
 */
function drawFittedArabicText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  startFontPx: number,
  minFontPx: number,
  weight: number,
  maxLines: number,
  lineHeightRatio = 1.32
): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return y;

  const wrapWithFont = (fontPx: number): string[] => {
    ctx.font = `${weight} ${fontPx}px Almarai, sans-serif`;
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  let fontPx = startFontPx;
  let lines = wrapWithFont(fontPx);

  while (fontPx > minFontPx) {
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (lines.length <= maxLines && widest <= maxWidth) break;
    fontPx -= 1.5;
    lines = wrapWithFont(fontPx);
  }

  // If still more than maxLines at minFontPx, clamp cleanly with ellipsis
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const lastIdx = kept.length - 1;
    let lastLine = kept[lastIdx];
    while (lastLine.length > 3 && ctx.measureText(`${lastLine}…`).width > maxWidth) {
      lastLine = lastLine.slice(0, -1).trim();
    }
    kept[lastIdx] = `${lastLine}…`;
    lines = kept;
  }

  ctx.font = `${weight} ${fontPx}px Almarai, sans-serif`;
  const stepY = fontPx * lineHeightRatio;
  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * stepY);
  });

  return y + lines.length * stepY;
}

/**
 * Render the FRONT side of a Rosa Clinics Membership Card at 300 DPI.
 * - Full bleed #B8CD34
 * - Thin rounded inner frame #0B3F3A
 * - Original Rosa logo centered inside a crisp circle without redrawing it
 */
export async function renderCardFrontDataUrl(options?: {
  includeCropMarks?: boolean;
  format?: 'image/png' | 'image/jpeg';
  quality?: number;
}): Promise<string> {
  const logo = await ensureCardAssetsLoaded();
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء لوحة رسم الكارت.');

  // Full bleed lime background
  ctx.fillStyle = ROSA_COLORS.lime;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Inner rounded dark green border inside trim area
  const inset = 34; // ~2.9 mm inside trim edge
  drawRoundedRectPath(
    ctx,
    BLEED_PX + inset,
    BLEED_PX + inset,
    TRIM_W_PX - inset * 2,
    TRIM_H_PX - inset * 2,
    30
  );
  ctx.strokeStyle = ROSA_COLORS.green;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Centered circular logo (drawn untouched as provided)
  const cx = CANVAS_W / 2;
  const cy = CANVAS_H / 2;
  const radius = 212;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (logo) {
    // Cover-fit inside the circle to preserve exact original Rosa artwork
    const scale = Math.max((radius * 2) / logo.naturalWidth, (radius * 2) / logo.naturalHeight);
    const drawW = logo.naturalWidth * scale;
    const drawH = logo.naturalHeight * scale;
    ctx.drawImage(logo, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  } else {
    ctx.fillStyle = ROSA_COLORS.white;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = ROSA_COLORS.green;
    ctx.font = '800 56px Almarai, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('عيادات روزا', cx, cy);
  }
  ctx.restore();

  // Thin crisp dark green ring framing the circle (matches logo ring)
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = ROSA_COLORS.green;
  ctx.lineWidth = 6;
  ctx.stroke();

  if (options?.includeCropMarks) {
    drawCropMarks(ctx, '#0B3F3A');
  }

  return canvas.toDataURL(options?.format || 'image/png', options?.quality ?? 0.96);
}

/**
 * Render the BACK side of a Rosa Clinics Membership Card at 300 DPI.
 * - Background: #FAFBF5, text: #0B3F3A
 * - Left 1/3 panel: #0B3F3A background, white QR square, "كارت العضوية", cardNumber in #B8CD34
 * - Right 2/3 panel: "عيادات روزا", subtitle, "العنوان" + dynamic address, "للحجز وواتساب" + dynamic phones (one per line)
 */
export async function renderCardBackDataUrl(params: {
  branch: Pick<Branch, 'name' | 'address' | 'city' | 'phone' | 'whatsappPhones'>;
  cardNumber: string;
  qrToken: string;
  includeCropMarks?: boolean;
  format?: 'image/png' | 'image/jpeg';
  quality?: number;
}): Promise<string> {
  await ensureCardAssetsLoaded();

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء لوحة رسم ظهر الكارت.');

  // Full bleed light background
  ctx.fillStyle = ROSA_COLORS.bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Left 1/3 panel in dark green (extends cleanly into left/top/bottom bleed)
  const leftPanelTrimW = TRIM_W_PX / 3; // ~337 px
  const leftPanelEndX = BLEED_PX + leftPanelTrimW;
  ctx.fillStyle = ROSA_COLORS.green;
  ctx.fillRect(0, 0, leftPanelEndX, CANVAS_H);

  // Vertical crisp lime accent strip on the dividing edge (2px-wide flat line)
  ctx.fillStyle = ROSA_COLORS.lime;
  ctx.fillRect(leftPanelEndX - 5, 0, 5, CANVAS_H);

  // --- Left panel contents: QR square + label + ROSA-xxxx ---
  const leftCenterX = BLEED_PX + leftPanelTrimW / 2;
  const qrBoxSize = 236;
  const qrBoxX = leftCenterX - qrBoxSize / 2;
  const qrBoxY = BLEED_PX + 128;

  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 18);
  ctx.fillStyle = ROSA_COLORS.white;
  ctx.fill();

  const qrDataUrl = await QRCode.toDataURL(params.qrToken, {
    width: 440,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: ROSA_COLORS.green,
      light: ROSA_COLORS.white,
    },
  });

  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = qrDataUrl;
  });

  const qrPad = 14;
  ctx.drawImage(qrImg, qrBoxX + qrPad, qrBoxY + qrPad, qrBoxSize - qrPad * 2, qrBoxSize - qrPad * 2);

  // "كارت العضوية"
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = ROSA_COLORS.bg;
  ctx.font = '700 28px Almarai, sans-serif';
  ctx.fillText('كارت العضوية', leftCenterX, qrBoxY + qrBoxSize + 36);

  // Sequential card number in #B8CD34 (LTR)
  ctx.direction = 'ltr';
  ctx.fillStyle = ROSA_COLORS.lime;
  ctx.font = '800 34px Almarai, sans-serif';
  ctx.fillText(params.cardNumber || 'ROSA-0001', leftCenterX, qrBoxY + qrBoxSize + 84);

  // --- Right panel (2/3 width): Clinic identity + dynamic branch address + dynamic phones ---
  const rightPaddingX = 54;
  const rightAnchorX = BLEED_PX + TRIM_W_PX - rightPaddingX;
  const rightMaxW = TRIM_W_PX - leftPanelTrimW - rightPaddingX * 2;

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';

  // Brand title
  ctx.fillStyle = ROSA_COLORS.green;
  ctx.font = '800 62px Almarai, sans-serif';
  ctx.fillText('عيادات روزا', rightAnchorX, BLEED_PX + 72);

  // Subtitle
  ctx.font = '700 26px Almarai, sans-serif';
  ctx.fillStyle = ROSA_COLORS.green;
  ctx.fillText('للتخسيس والتجميل والعلاج الطبيعي', rightAnchorX, BLEED_PX + 150);

  // Flat lime divider
  ctx.fillStyle = ROSA_COLORS.lime;
  ctx.fillRect(rightAnchorX - 180, BLEED_PX + 198, 180, 6);

  // Address label & dynamic value (auto-shrink / wrap up to 2 lines)
  let cursorY = BLEED_PX + 230;
  ctx.fillStyle = ROSA_COLORS.green;
  ctx.font = '800 26px Almarai, sans-serif';
  ctx.fillText('العنوان', rightAnchorX, cursorY);
  cursorY += 38;

  const fullAddress = (params.branch.address || '').trim() || params.branch.city || params.branch.name;
  cursorY = drawFittedArabicText(
    ctx,
    fullAddress,
    rightAnchorX,
    cursorY,
    rightMaxW,
    25,
    17,
    400,
    2,
    1.36
  );

  // Phones label & dynamic list (every phone on its own line)
  cursorY = Math.max(cursorY + 26, BLEED_PX + 382);
  ctx.fillStyle = ROSA_COLORS.green;
  ctx.font = '800 26px Almarai, sans-serif';
  ctx.fillText('للحجز وواتساب', rightAnchorX, cursorY);
  cursorY += 40;

  const phones = getBranchPhones(params.branch);
  const phoneFontPx = phones.length > 3 ? 21 : phones.length > 2 ? 23 : 27;
  const phoneStepPx = phones.length > 3 ? 29 : phones.length > 2 ? 33 : 38;

  ctx.direction = 'ltr';
  ctx.textAlign = 'right';
  ctx.font = `700 ${phoneFontPx}px Almarai, sans-serif`;
  ctx.fillStyle = ROSA_COLORS.green;

  const maxPhoneBottom = BLEED_PX + TRIM_H_PX - 38;
  for (const phone of phones) {
    if (cursorY + phoneStepPx > maxPhoneBottom + 10) break;
    ctx.fillText(phone, rightAnchorX, cursorY);
    cursorY += phoneStepPx;
  }

  if (phones.length === 0) {
    ctx.direction = 'rtl';
    ctx.font = '400 22px Almarai, sans-serif';
    ctx.fillText('أضف أرقام الفرع من شاشة الفروع', rightAnchorX, cursorY);
  }

  // Thin outer inner border only along right panel trim? Keep clean minimal back without heavy box.
  if (params.includeCropMarks) {
    drawCropMarks(ctx, '#0B3F3A');
  }

  return canvas.toDataURL(params.format || 'image/png', params.quality ?? 0.96);
}

/**
 * Chunked async print-shop PDF export (91.6 × 60 mm including 3 mm bleed).
 * Yields to the event loop between cards so large batches never freeze the UI.
 */
export async function exportCardsPrintPdf(params: {
  branch: Pick<Branch, 'name' | 'address' | 'city' | 'phone' | 'whatsappPhones'>;
  cards: PatientCard[];
  mode?: 'duplex' | 'front_and_backs';
  includeCropMarks?: boolean;
  onProgress?: (done: number, total: number) => void;
  fileName?: string;
}): Promise<void> {
  const { branch, cards, includeCropMarks = true, mode = 'duplex', onProgress } = params;
  if (cards.length === 0) throw new Error('لا توجد كروت للتصدير.');

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [CARD_FULL_W_MM, CARD_FULL_H_MM],
    compress: true,
  });

  // Render Front ONCE at 300 DPI and reuse on every front page (huge perf & size win)
  const frontDataUrl = await renderCardFrontDataUrl({
    includeCropMarks,
    format: 'image/jpeg',
    quality: 0.95,
  });

  const totalSteps = cards.length;
  onProgress?.(0, totalSteps);

  if (mode === 'front_and_backs') {
    pdf.addImage(frontDataUrl, 'JPEG', 0, 0, CARD_FULL_W_MM, CARD_FULL_H_MM, 'rosa-front', 'FAST');
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const backDataUrl = await renderCardBackDataUrl({
        branch,
        cardNumber: card.cardNumber || card.id,
        qrToken: card.token,
        includeCropMarks,
        format: 'image/jpeg',
        quality: 0.94,
      });
      pdf.addPage([CARD_FULL_W_MM, CARD_FULL_H_MM], 'landscape');
      pdf.addImage(backDataUrl, 'JPEG', 0, 0, CARD_FULL_W_MM, CARD_FULL_H_MM, undefined, 'FAST');
      onProgress?.(i + 1, totalSteps);
      // Yield every card to keep UI responsive
      await new Promise((r) => setTimeout(r, 0));
    }
  } else {
    // Duplex: Page 1 Front, Page 2 Back #1, Page 3 Front, Page 4 Back #2...
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      if (i > 0) pdf.addPage([CARD_FULL_W_MM, CARD_FULL_H_MM], 'landscape');
      pdf.addImage(frontDataUrl, 'JPEG', 0, 0, CARD_FULL_W_MM, CARD_FULL_H_MM, 'rosa-front', 'FAST');

      const backDataUrl = await renderCardBackDataUrl({
        branch,
        cardNumber: card.cardNumber || card.id,
        qrToken: card.token,
        includeCropMarks,
        format: 'image/jpeg',
        quality: 0.94,
      });
      pdf.addPage([CARD_FULL_W_MM, CARD_FULL_H_MM], 'landscape');
      pdf.addImage(backDataUrl, 'JPEG', 0, 0, CARD_FULL_W_MM, CARD_FULL_H_MM, undefined, 'FAST');
      onProgress?.(i + 1, totalSteps);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const safeBranch = (branch.name || 'rosa').replace(/\s+/g, '-');
  const firstNo = cards[0].cardNumber || 'batch';
  const lastNo = cards[cards.length - 1].cardNumber || '';
  const name =
    params.fileName ||
    `rosa-cards-${safeBranch}-${firstNo}${lastNo && lastNo !== firstNo ? `-${lastNo}` : ''}.pdf`;
  pdf.save(name);
}

/**
 * Export membership card batch/registry to RTL Arabic Excel.
 */
export function exportCardsExcel(params: {
  cards: PatientCard[];
  branches: Branch[];
  title?: string;
  fileName?: string;
}): void {
  const statusLabel = (s: PatientCard['status']) => {
    if (s === 'available') return 'متاح';
    if (s === 'linked' || s === 'active') return 'مربوط';
    return 'ملغي';
  };
  const branchMap = new Map(params.branches.map((b) => [b.id, b.name]));

  exportArabicExcel({
    title: params.title || 'قائمة كروت عضوية عيادات روزا',
    sheetName: 'كروت العضوية',
    filename: params.fileName || `rosa-cards-${new Date().toISOString().slice(0, 10)}.xlsx`,
    periodLabel: new Date().toISOString().slice(0, 10),
    branchLabel:
      params.cards.length > 0
        ? branchMap.get(params.cards[0].branchId) || 'كل الفروع'
        : 'كل الفروع',
    columns: [
      { header: 'رقم الكارت', key: 'cardNumber', width: 16 },
      { header: 'الحالة', key: 'status', width: 12 },
      { header: 'الفرع', key: 'branch', width: 18 },
      { header: 'كود QR', key: 'token', width: 36 },
      { header: 'رقم الدفعة', key: 'batchId', width: 20 },
      { header: 'المريض المرتبط', key: 'patientName', width: 22 },
      { header: 'رقم الملف', key: 'fileNo', width: 14 },
      { header: 'تاريخ الإصدار', key: 'issuedAt', width: 14 },
      { header: 'تاريخ الربط', key: 'linkedAt', width: 14 },
      { header: 'سبب الإلغاء', key: 'revokeReason', width: 24 },
    ],
    rows: params.cards.map((c) => ({
      cardNumber: c.cardNumber || c.id,
      status: statusLabel(c.status),
      branch: branchMap.get(c.branchId) || c.branchId,
      token: c.token,
      batchId: c.batchId || '—',
      patientName: c.patientName || '—',
      fileNo: c.fileNo || '—',
      issuedAt: c.issuedAt ? c.issuedAt.slice(0, 10) : '—',
      linkedAt: c.linkedAt ? c.linkedAt.slice(0, 10) : '—',
      revokeReason: c.revokeReason || '—',
    })),
  });
}
