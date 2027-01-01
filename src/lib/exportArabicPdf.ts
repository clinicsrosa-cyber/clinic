import { jsPDF } from 'jspdf';
import { loadRosaLogoPngDataUrl, type ExportColumn } from './exportArabic';

export interface ArabicPdfOptions {
  filename: string;
  title: string;
  clinicName?: string;
  periodLabel: string;
  branchLabel: string;
  issueDate?: string;
  summaryRows?: { label: string; value: string | number }[];
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
}

const FONT_FAMILY = '"IBM Plex Sans Arabic", "Almarai", Arial, sans-serif';
const PRIMARY = '#0B3F3A';
const PRIMARY_DARK = '#082F2B';
const LIME = '#B8CD34';
const SOFT = '#E5EFEA';
const ZEBRA = '#F4F7F0';
const CANVAS = '#F8F9F4';
const BORDER = '#B8C4B6';
const MUTED = '#4E615C';
const ALERT_BG = '#FCF4F3';
const ALERT_TEXT = '#7D221A';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const safe = String(text ?? '');
  if (!safe) return [''];
  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Break overly long tokens (codes/URLs)
      if (ctx.measureText(w).width > maxWidth) {
        let part = '';
        for (const ch of w) {
          if (ctx.measureText(part + ch).width > maxWidth && part) {
            lines.push(part);
            part = ch;
          } else {
            part += ch;
          }
        }
        current = part;
      } else {
        current = w;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function drawRoundedRect(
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
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Generates and directly downloads a multi-page branded Arabic RTL A4 PDF report.
 * Renders via high-DPI HTML5 Canvas so Arabic ligatures, HarfBuzz shaping,
 * English numerals, embedded circular Rosa logo, and ruled tables are 100% crisp
 * and work reliably inside sandboxed iframes (no window.print() dependency).
 */
export async function exportArabicPdf(options: ArabicPdfOptions): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue with available fallback fonts
    }
  }

  const clinicName = (options.clinicName || 'عيادات روزا').trim();
  const now = new Date();
  const issueDate =
    options.issueDate ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const isLandscape = options.columns.length > 6;
  const pageMmW = isLandscape ? 297 : 210;
  const pageMmH = isLandscape ? 210 : 297;

  // Render at crisp ~200 DPI for razor-sharp typography with compact file size
  const pxPerMm = 7.5;
  const pageW = Math.round(pageMmW * pxPerMm);
  const pageH = Math.round(pageMmH * pxPerMm);
  const marginX = Math.round(12 * pxPerMm);
  const marginTop = Math.round(10 * pxPerMm);
  const footerH = Math.round(14 * pxPerMm);
  const contentW = pageW - marginX * 2;
  const contentRight = pageW - marginX;

  // Preload circular Rosa logo
  const logoDataUrl = await loadRosaLogoPngDataUrl(260);
  const logoImg = logoDataUrl
    ? await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = logoDataUrl;
      })
    : null;

  // Compute proportional column widths (ordered RTL: column[0] sits on the RIGHT)
  const rawWeights = options.columns.map((c) => Math.max(10, c.width ?? Math.max(14, c.header.length + 4)));
  const totalWeight = rawWeights.reduce((a, b) => a + b, 0);
  const colWidths = rawWeights.map((w) => (w / totalWeight) * contentW);
  const colRightX: number[] = [];
  let rx = contentRight;
  for (let i = 0; i < colWidths.length; i++) {
    colRightX.push(rx);
    rx -= colWidths[i];
  }

  // Helper to measure row heights consistently using a scratch canvas
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = pageW;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas 2D unavailable');

  const tableFontSize = isLandscape ? 19 : 20;
  const headerFontSize = isLandscape ? 20 : 21;
  const lineHeight = Math.round(tableFontSize * 1.48);
  const padX = 14;
  const padY = 12;

  const measureRow = (row: Record<string, string | number>): { height: number; cells: string[][] } => {
    mCtx.font = `500 ${tableFontSize}px ${FONT_FAMILY}`;
    let maxLines = 1;
    const cells = options.columns.map((col, idx) => {
      const val = row[col.key] ?? '';
      const lines = wrapLines(mCtx, String(val), Math.max(30, colWidths[idx] - padX * 2));
      if (lines.length > maxLines) maxLines = lines.length;
      return lines;
    });
    return { height: Math.max(46, maxLines * lineHeight + padY * 2), cells };
  };

  // Header & KPI geometry
  const bannerH = Math.round(28 * pxPerMm);
  const accentH = Math.round(2 * pxPerMm);
  const kpiH = options.summaryRows && options.summaryRows.length > 0 ? Math.round(22 * pxPerMm) : 0;
  const tableHeaderH = 54;
  const totalRowH = 54;

  // Paginate rows cleanly
  interface PageSpec {
    rows: { raw: Record<string, string | number>; measured: { height: number; cells: string[][] }; idx: number }[];
    isFirst: boolean;
    isLast: boolean;
  }

  const measuredAll = options.rows.map((raw, idx) => ({ raw, measured: measureRow(raw), idx }));
  const pages: PageSpec[] = [];

  if (measuredAll.length === 0) {
    pages.push({ rows: [], isFirst: true, isLast: true });
  } else {
    let cursor = 0;
    let pageNum = 0;
    while (cursor < measuredAll.length) {
      const isFirst = pageNum === 0;
      const topUsed =
        marginTop +
        bannerH +
        accentH +
        (isFirst ? 20 + kpiH + (kpiH > 0 ? 22 : 0) : 22) +
        tableHeaderH;
      const maxTableBodyH = pageH - topUsed - footerH - 18;

      const slice: PageSpec['rows'] = [];
      let usedH = 0;
      while (cursor < measuredAll.length) {
        const item = measuredAll[cursor];
        const needed = item.measured.height + (cursor === measuredAll.length - 1 ? totalRowH : 0);
        if (slice.length > 0 && usedH + needed > maxTableBodyH) break;
        slice.push(item);
        usedH += item.measured.height;
        cursor++;
      }
      pages.push({ rows: slice, isFirst, isLast: cursor >= measuredAll.length });
      pageNum++;
    }
  }

  // Build PDF document
  const pdf = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const drawPage = (page: PageSpec, pageIndex: number, totalPages: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';

    // Full clean white page background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);

    // Subtle top border tint
    let y = marginTop;

    // ---------- 1. Branded Dark Green Header Banner ----------
    drawRoundedRect(ctx, marginX, y, contentW, bannerH, 16);
    ctx.fillStyle = PRIMARY;
    ctx.fill();

    // Lime accent strip directly underneath banner
    ctx.fillStyle = LIME;
    ctx.fillRect(marginX, y + bannerH - 1, contentW, accentH);

    // Logo on left side of banner
    const logoSize = Math.round(bannerH * 0.78);
    const logoX = marginX + 26;
    const logoY = y + Math.round((bannerH - logoSize) / 2);
    if (logoImg) {
      ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
    }

    // Text block on right side (RTL)
    const textRight = contentRight - 32;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isLandscape ? 36 : 34}px ${FONT_FAMILY}`;
    ctx.fillText(clinicName, textRight, y + bannerH * 0.3);

    ctx.fillStyle = LIME;
    ctx.font = `700 ${isLandscape ? 25 : 24}px ${FONT_FAMILY}`;
    ctx.fillText(options.title, textRight, y + bannerH * 0.58);

    ctx.fillStyle = '#DCE7E3';
    ctx.font = `500 ${isLandscape ? 18 : 17}px ${FONT_FAMILY}`;
    ctx.fillText(
      `الفترة: ${options.periodLabel}   ·   الفرع: ${options.branchLabel}   ·   تاريخ الإصدار: ${issueDate}`,
      textRight,
      y + bannerH * 0.82
    );

    y += bannerH + accentH + 20;

    // ---------- 2. KPI Summary Cards (first page) ----------
    if (page.isFirst && options.summaryRows && options.summaryRows.length > 0) {
      const items = options.summaryRows;
      const gap = 14;
      const cardW = (contentW - gap * (items.length - 1)) / items.length;
      const cardH = kpiH;

      items.forEach((item, i) => {
        const cx = contentRight - cardW - i * (cardW + gap);
        drawRoundedRect(ctx, cx, y, cardW, cardH, 12);
        ctx.fillStyle = CANVAS;
        ctx.fill();
        ctx.strokeStyle = BORDER;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Top lime accent line inside KPI card
        ctx.fillStyle = PRIMARY;
        ctx.fillRect(cx + 12, y, cardW - 24, 5);

        ctx.textAlign = 'center';
        ctx.fillStyle = MUTED;
        ctx.font = `700 ${isLandscape ? 17 : 16}px ${FONT_FAMILY}`;
        ctx.fillText(item.label, cx + cardW / 2, y + cardH * 0.34, cardW - 18);

        ctx.fillStyle = PRIMARY;
        ctx.font = `700 ${isLandscape ? 24 : 22}px ${FONT_FAMILY}`;
        ctx.fillText(String(item.value), cx + cardW / 2, y + cardH * 0.68, cardW - 18);
      });

      y += cardH + 22;
    }

    // ---------- 3. Table Header Row ----------
    ctx.fillStyle = PRIMARY;
    ctx.fillRect(marginX, y, contentW, tableHeaderH);
    ctx.fillStyle = LIME;
    ctx.fillRect(marginX, y + tableHeaderH - 4, contentW, 4);

    options.columns.forEach((col, i) => {
      const rightEdge = colRightX[i];
      const w = colWidths[i];
      const leftEdge = rightEdge - w;

      ctx.strokeStyle = '#2E635D';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(leftEdge, y);
      ctx.lineTo(leftEdge, y + tableHeaderH);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${headerFontSize}px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillText(col.header, leftEdge + w / 2, y + (tableHeaderH - 4) / 2, w - 16);
    });

    // Outer table frame top
    ctx.strokeStyle = PRIMARY;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(marginX, y, contentW, tableHeaderH);

    y += tableHeaderH;
    const tableBodyStartY = y;

    // ---------- 4. Ruled Table Rows ----------
    if (page.rows.length === 0) {
      const emptyH = 90;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(marginX, y, contentW, emptyH);
      ctx.strokeStyle = BORDER;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(marginX, y, contentW, emptyH);
      ctx.fillStyle = MUTED;
      ctx.font = `500 ${tableFontSize + 2}px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillText('لا توجد سجلات مطابقة للفترة والفرع المحددين.', marginX + contentW / 2, y + emptyH / 2);
      y += emptyH;
    } else {
      page.rows.forEach((entry, rIdx) => {
        const { height, cells } = entry.measured;
        const isZebra = rIdx % 2 === 1;

        options.columns.forEach((col, cIdx) => {
          const rightEdge = colRightX[cIdx];
          const w = colWidths[cIdx];
          const leftEdge = rightEdge - w;
          const rawVal = entry.raw[col.key] ?? '';
          const isAlert = rawVal === 'نقص' || rawVal === 'غائب' || rawVal === 'ملغي';

          ctx.fillStyle = isAlert ? ALERT_BG : isZebra ? ZEBRA : '#FFFFFF';
          ctx.fillRect(leftEdge, y, w, height);

          ctx.strokeStyle = BORDER;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(leftEdge, y, w, height);

          ctx.fillStyle = isAlert ? ALERT_TEXT : PRIMARY_DARK;
          ctx.font = `${isAlert ? '700' : '500'} ${tableFontSize}px ${FONT_FAMILY}`;

          const lines = cells[cIdx];
          const blockH = lines.length * lineHeight;
          const startTextY = y + (height - blockH) / 2 + lineHeight / 2;

          const align = col.align ?? (col.isCurrency || col.isNumber ? 'center' : 'right');
          ctx.textAlign = align;
          const tx = align === 'center' ? leftEdge + w / 2 : align === 'left' ? leftEdge + padX : rightEdge - padX;

          lines.forEach((ln, li) => {
            ctx.fillText(ln, tx, startTextY + li * lineHeight, w - padX * 1.5);
          });
        });

        y += height;
      });

      // ---------- 5. Totals Row (Last Page Only) ----------
      if (page.isLast) {
        const hasSumCol = options.columns.some((c) => c.sumInTotal);
        ctx.fillStyle = SOFT;
        ctx.fillRect(marginX, y, contentW, totalRowH);
        ctx.strokeStyle = PRIMARY;
        ctx.lineWidth = 2;
        ctx.strokeRect(marginX, y, contentW, totalRowH);

        options.columns.forEach((col, cIdx) => {
          const rightEdge = colRightX[cIdx];
          const w = colWidths[cIdx];
          const leftEdge = rightEdge - w;

          ctx.strokeStyle = BORDER;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(leftEdge, y);
          ctx.lineTo(leftEdge, y + totalRowH);
          ctx.stroke();

          ctx.fillStyle = PRIMARY;
          ctx.font = `700 ${tableFontSize}px ${FONT_FAMILY}`;

          if (cIdx === 0) {
            ctx.textAlign = 'right';
            const label = hasSumCol
              ? `الإجمالي (${options.rows.length} سجل)`
              : `عدد السجلات: ${options.rows.length}`;
            ctx.fillText(label, rightEdge - padX, y + totalRowH / 2, w - padX * 1.5);
          } else if (col.sumInTotal) {
            const sum = options.rows.reduce((acc, r) => acc + (Number(r[col.key]) || 0), 0);
            ctx.textAlign = 'center';
            const formatted = col.isCurrency
              ? sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
              : sum.toLocaleString('en-US');
            ctx.fillText(formatted, leftEdge + w / 2, y + totalRowH / 2, w - padX);
          }
        });
        y += totalRowH;
      }
    }

    // Outer table frame sides
    ctx.strokeStyle = PRIMARY;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(marginX, tableBodyStartY, contentW, y - tableBodyStartY);

    // ---------- 6. Clean Branded Footer ----------
    const fy = pageH - footerH + 14;
    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(marginX, fy - 12);
    ctx.lineTo(contentRight, fy - 12);
    ctx.stroke();

    ctx.fillStyle = MUTED;
    ctx.font = `500 17px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${clinicName} — تقرير رسمي صادر من النظام`, contentRight, fy + 20);

    ctx.textAlign = 'left';
    ctx.fillText(`صفحة ${pageIndex + 1} من ${totalPages}`, marginX, fy + 20);

    return canvas;
  };

  pages.forEach((p, idx) => {
    if (idx > 0) pdf.addPage('a4', isLandscape ? 'landscape' : 'portrait');
    const canvas = drawPage(p, idx, pages.length);
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', 0, 0, pageMmW, pageMmH, undefined, 'FAST');
  });

  const safeName = options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`;
  pdf.save(safeName);
}
