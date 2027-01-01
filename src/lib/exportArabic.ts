import type * as ExcelJSType from 'exceljs';

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
  align?: 'right' | 'center' | 'left';
  isCurrency?: boolean;
  isNumber?: boolean;
  sumInTotal?: boolean;
}

export interface ArabicExcelOptions {
  filename: string;
  sheetName: string;
  title: string;
  clinicName?: string;
  periodLabel: string;
  branchLabel: string;
  summaryRows?: { label: string; value: string | number }[];
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
}

const BRAND_PRIMARY = 'FF0B3F3A'; // Deep forest green from Rosa logo
const BRAND_PRIMARY_DARK = 'FF082F2B';
const BRAND_LIME = 'FFB8CD34'; // Botanical lime from Rosa logo
const BRAND_SOFT = 'FFE5EFEA'; // Soft sage tint
const BRAND_ZEBRA = 'FFF4F7F0'; // Lightest organic tint
const BRAND_CANVAS = 'FFF8F9F4';
const BRAND_BORDER = 'FFB8C4B6'; // Crisp visible ruling border
const BRAND_BORDER_DARK = 'FF0B3F3A';
const BRAND_MUTED_TEXT = 'FF4E615C';
const BRAND_ALERT_BG = 'FFFCF4F3';
const BRAND_ALERT_TEXT = 'FF7D221A';

const THIN_RULE: ExcelJSType.Border = { style: 'thin', color: { argb: BRAND_BORDER } };
const MEDIUM_BRAND_RULE: ExcelJSType.Border = { style: 'medium', color: { argb: BRAND_BORDER_DARK } };

const FULL_CELL_BORDER: Partial<ExcelJSType.Borders> = {
  top: THIN_RULE,
  bottom: THIN_RULE,
  left: THIN_RULE,
  right: THIN_RULE,
};

let cachedCircularLogoPngBase64: string | null = null;

/**
 * Loads /rosa-logo.jpg verbatim and clips it circularly onto a crisp white disk
 * with a lime ring so it embeds cleanly inside both ExcelJS and jsPDF reports.
 */
export async function loadRosaLogoPngDataUrl(sizePx = 220): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (cachedCircularLogoPngBase64 && sizePx === 220) return cachedCircularLogoPngBase64;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('logo load failed'));
      el.src = '/rosa-logo.jpg';
    });

    const canvas = document.createElement('canvas');
    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const r = sizePx / 2;
    const ringWidth = Math.max(4, Math.round(sizePx * 0.04));

    // Outer white disk
    ctx.beginPath();
    ctx.arc(r, r, r - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // Inner circular clipped logo image (exact original asset, slight scale trims square corner margin)
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - ringWidth - 2, 0, Math.PI * 2);
    ctx.clip();
    const scale = 1.09;
    const drawSize = sizePx * scale;
    const offset = (sizePx - drawSize) / 2;
    ctx.drawImage(img, offset, offset, drawSize, drawSize);
    ctx.restore();

    // Signature lime outer ring
    ctx.beginPath();
    ctx.arc(r, r, r - ringWidth / 2 - 1, 0, Math.PI * 2);
    ctx.strokeStyle = '#B8CD34';
    ctx.lineWidth = ringWidth;
    ctx.stroke();

    const dataUrl = canvas.toDataURL('image/png');
    if (sizePx === 220) cachedCircularLogoPngBase64 = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

function formatIssueDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Generates and downloads a richly styled, fully ruled Arabic RTL .xlsx report
 * with embedded Rosa Clinics logo, brand colors (#0B3F3A & #B8CD34), KPI strip,
 * zebra rows, borders on every cell, optional totals row, and A4 print setup.
 */
export async function exportArabicExcel(options: ArabicExcelOptions): Promise<void> {
  const ExcelJSMod = await import('exceljs');
  const ExcelJS = ExcelJSMod.default ?? ExcelJSMod;
  const wb = new ExcelJS.Workbook();
  const clinicName = (options.clinicName || 'عيادات روزا').trim();
  const issueDate = formatIssueDate();

  wb.creator = clinicName;
  wb.created = new Date();
  wb.modified = new Date();

  const safeSheetName =
    options.sheetName.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 30) || 'تقرير';
  const colCount = Math.max(2, options.columns.length);

  const ws = wb.addWorksheet(safeSheetName, {
    views: [{ rightToLeft: true, showGridLines: true }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: colCount > 6 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
    },
    headerFooter: {
      oddFooter: `&R${clinicName} — تقرير رسمي&Lصفحة &P من &N`,
    },
  });

  // Set column definitions & generous widths
  ws.columns = options.columns.map((c) => ({
    key: c.key,
    width: Math.max(12, c.width ?? Math.max(16, c.header.length + 6)),
  }));

  // ---------- 1. Branded Header Banner (Rows 1-3) ----------
  ws.mergeCells(1, 1, 1, colCount);
  ws.mergeCells(2, 1, 2, colCount);
  ws.mergeCells(3, 1, 3, colCount);

  const r1 = ws.getRow(1);
  r1.height = 30;
  const r2 = ws.getRow(2);
  r2.height = 24;
  const r3 = ws.getRow(3);
  r3.height = 22;

  for (let r = 1; r <= 3; r++) {
    for (let c = 1; c <= colCount; c++) {
      const cell = ws.getCell(r, c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_PRIMARY } };
    }
  }

  const clinicCell = ws.getCell(1, 1);
  clinicCell.value = clinicName;
  clinicCell.font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
  clinicCell.alignment = { horizontal: 'right', vertical: 'bottom', indent: 2 };

  const titleCell = ws.getCell(2, 1);
  titleCell.value = options.title;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: BRAND_LIME } };
  titleCell.alignment = { horizontal: 'right', vertical: 'middle', indent: 2 };

  const metaCell = ws.getCell(3, 1);
  metaCell.value = `الفترة: ${options.periodLabel}   |   الفرع: ${options.branchLabel}   |   تاريخ الإصدار: ${issueDate}`;
  metaCell.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2ECE8' } };
  metaCell.alignment = { horizontal: 'right', vertical: 'top', indent: 2 };

  // Row 4: Signature Lime Accent Bar (#B8CD34)
  ws.mergeCells(4, 1, 4, colCount);
  const accentRow = ws.getRow(4);
  accentRow.height = 6;
  for (let c = 1; c <= colCount; c++) {
    ws.getCell(4, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_LIME } };
  }

  // Embed circular Rosa logo in the opposite (end/left in RTL) side of the dark banner
  const logoDataUrl = await loadRosaLogoPngDataUrl(220);
  if (logoDataUrl) {
    const logoId = wb.addImage({ base64: logoDataUrl, extension: 'png' });
    // In RTL Excel, column index colCount - 1 sits on the far left of the sheet
    ws.addImage(logoId, {
      tl: { col: Math.max(0.15, colCount - 0.92), row: 0.25 },
      ext: { width: 78, height: 78 },
    });
  }

  // Spacer row 5
  ws.getRow(5).height = 10;

  let cursorRow = 6;

  // ---------- 2. KPI Summary Cards Strip (fully ruled) ----------
  if (options.summaryRows && options.summaryRows.length > 0) {
    const sCount = options.summaryRows.length;
    const perRow = Math.min(colCount, sCount);
    const items = options.summaryRows;

    // Header label bar for Summary section
    ws.mergeCells(cursorRow, 1, cursorRow, colCount);
    const sumHead = ws.getCell(cursorRow, 1);
    sumHead.value = 'ملخص المؤشرات الرئيسية';
    sumHead.font = { name: 'Calibri', size: 11, bold: true, color: { argb: BRAND_PRIMARY } };
    sumHead.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
    sumHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_CANVAS } };
    sumHead.border = {
      top: MEDIUM_BRAND_RULE,
      bottom: THIN_RULE,
      left: MEDIUM_BRAND_RULE,
      right: MEDIUM_BRAND_RULE,
    };
    ws.getRow(cursorRow).height = 22;
    cursorRow++;

    // Render summary items cleanly across columns
    for (let i = 0; i < items.length; i += perRow) {
      const chunk = items.slice(i, i + perRow);
      const labelRow = ws.getRow(cursorRow);
      const valRow = ws.getRow(cursorRow + 1);
      labelRow.height = 20;
      valRow.height = 26;

      chunk.forEach((item, idx) => {
        const startCol = Math.floor((idx * colCount) / chunk.length) + 1;
        const endCol = Math.floor(((idx + 1) * colCount) / chunk.length);
        if (endCol > startCol) {
          ws.mergeCells(cursorRow, startCol, cursorRow, endCol);
          ws.mergeCells(cursorRow + 1, startCol, cursorRow + 1, endCol);
        }
        const lc = ws.getCell(cursorRow, startCol);
        lc.value = item.label;
        lc.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: BRAND_MUTED_TEXT } };
        lc.alignment = { horizontal: 'center', vertical: 'middle' };

        const vc = ws.getCell(cursorRow + 1, startCol);
        vc.value = item.value;
        vc.font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: BRAND_PRIMARY } };
        vc.alignment = { horizontal: 'center', vertical: 'middle' };

        for (let c = startCol; c <= endCol; c++) {
          const lCell = ws.getCell(cursorRow, c);
          const vCell = ws.getCell(cursorRow + 1, c);
          lCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_SOFT } };
          vCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
          lCell.border = {
            top: THIN_RULE,
            bottom: THIN_RULE,
            left: c === startCol ? MEDIUM_BRAND_RULE : THIN_RULE,
            right: c === endCol ? MEDIUM_BRAND_RULE : THIN_RULE,
          };
          vCell.border = {
            top: THIN_RULE,
            bottom: MEDIUM_BRAND_RULE,
            left: c === startCol ? MEDIUM_BRAND_RULE : THIN_RULE,
            right: c === endCol ? MEDIUM_BRAND_RULE : THIN_RULE,
          };
        }
      });

      cursorRow += 2;
    }

    // Spacer
    ws.getRow(cursorRow).height = 12;
    cursorRow++;
  }

  // ---------- 3. Ruled Data Table Header ----------
  const headerRowIdx = cursorRow;
  const headerRow = ws.getRow(headerRowIdx);
  headerRow.height = 28;
  options.columns.forEach((col, i) => {
    const c = ws.getCell(headerRowIdx, i + 1);
    c.value = col.header;
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_PRIMARY } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = {
      top: MEDIUM_BRAND_RULE,
      bottom: { style: 'medium', color: { argb: BRAND_LIME } },
      left: i === 0 ? MEDIUM_BRAND_RULE : { style: 'thin', color: { argb: 'FF2E635D' } },
      right:
        i === options.columns.length - 1
          ? MEDIUM_BRAND_RULE
          : { style: 'thin', color: { argb: 'FF2E635D' } },
    };
  });
  cursorRow++;

  // ---------- 4. Ruled Zebra Data Rows ----------
  const dataStartRow = cursorRow;
  if (options.rows.length === 0) {
    ws.mergeCells(cursorRow, 1, cursorRow, colCount);
    const emptyCell = ws.getCell(cursorRow, 1);
    emptyCell.value = 'لا توجد سجلات مطابقة للفترة والفرع المحددين.';
    emptyCell.font = { name: 'Calibri', size: 11, italic: true, color: { argb: BRAND_MUTED_TEXT } };
    emptyCell.alignment = { horizontal: 'center', vertical: 'middle' };
    emptyCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
    ws.getRow(cursorRow).height = 30;
    for (let c = 1; c <= colCount; c++) {
      ws.getCell(cursorRow, c).border = {
        ...FULL_CELL_BORDER,
        bottom: MEDIUM_BRAND_RULE,
        left: c === 1 ? MEDIUM_BRAND_RULE : THIN_RULE,
        right: c === colCount ? MEDIUM_BRAND_RULE : THIN_RULE,
      };
    }
    cursorRow++;
  } else {
    options.rows.forEach((rowObj, rIdx) => {
      const row = ws.getRow(cursorRow);
      row.height = 22;
      const isZebra = rIdx % 2 === 1;

      options.columns.forEach((col, cIdx) => {
        const raw = rowObj[col.key] ?? '';
        const cell = ws.getCell(cursorRow, cIdx + 1);
        const isAlert = raw === 'نقص' || raw === 'غائب' || raw === 'ملغي';

        // Keep numeric columns truly numeric for Excel formulas
        if ((col.isCurrency || col.isNumber || col.sumInTotal) && raw !== '' && !Number.isNaN(Number(raw))) {
          cell.value = Number(raw);
          cell.numFmt = col.isCurrency ? '#,##0.00' : '#,##0.##';
        } else {
          cell.value = raw;
        }

        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: isAlert,
          color: { argb: isAlert ? BRAND_ALERT_TEXT : BRAND_PRIMARY_DARK },
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isAlert ? BRAND_ALERT_BG : isZebra ? BRAND_ZEBRA : 'FFFFFFFF' },
        };
        cell.alignment = {
          horizontal: col.align ?? (col.isCurrency || col.isNumber ? 'center' : 'right'),
          vertical: 'middle',
          wrapText: true,
        };
        cell.border = {
          top: THIN_RULE,
          bottom: THIN_RULE,
          left: cIdx === 0 ? MEDIUM_BRAND_RULE : THIN_RULE,
          right: cIdx === options.columns.length - 1 ? MEDIUM_BRAND_RULE : THIN_RULE,
        };
      });

      cursorRow++;
    });

    // ---------- 5. Totals / Footer Count Row ----------
    const hasSumCol = options.columns.some((c) => c.sumInTotal);
    const totalRow = ws.getRow(cursorRow);
    totalRow.height = 24;
    options.columns.forEach((col, cIdx) => {
      const cell = ws.getCell(cursorRow, cIdx + 1);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_SOFT } };
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: BRAND_PRIMARY } };
      cell.border = {
        top: MEDIUM_BRAND_RULE,
        bottom: MEDIUM_BRAND_RULE,
        left: cIdx === 0 ? MEDIUM_BRAND_RULE : THIN_RULE,
        right: cIdx === options.columns.length - 1 ? MEDIUM_BRAND_RULE : THIN_RULE,
      };
      if (cIdx === 0) {
        cell.value = hasSumCol ? `الإجمالي (${options.rows.length} سجل)` : `عدد السجلات: ${options.rows.length}`;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else if (col.sumInTotal) {
        const colLetter = ws.getColumn(cIdx + 1).letter;
        const sumVal = options.rows.reduce((acc, r) => acc + (Number(r[col.key]) || 0), 0);
        cell.value = {
          formula: `SUM(${colLetter}${dataStartRow}:${colLetter}${cursorRow - 1})`,
          result: sumVal,
        };
        cell.numFmt = col.isCurrency ? '#,##0.00' : '#,##0.##';
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.value = '';
      }
    });
    cursorRow++;
  }

  // ---------- 6. Subtle Signature Footer Row ----------
  ws.getRow(cursorRow).height = 8;
  cursorRow++;
  ws.mergeCells(cursorRow, 1, cursorRow, colCount);
  const footCell = ws.getCell(cursorRow, 1);
  footCell.value = `تم إنشاء هذا التقرير آلياً من نظام ${clinicName} · ${issueDate}`;
  footCell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: BRAND_MUTED_TEXT } };
  footCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // Enable Excel AutoFilter on data header
  if (options.rows.length > 0) {
    ws.autoFilter = {
      from: { row: headerRowIdx, column: 1 },
      to: { row: headerRowIdx, column: colCount },
    };
  }

  const buffer = await wb.xlsx.writeBuffer();
  const safeFile = options.filename.endsWith('.xlsx') ? options.filename : `${options.filename}.xlsx`;
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    safeFile
  );
}
