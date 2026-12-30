import * as XLSX from 'xlsx';

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

export interface ArabicExcelOptions {
  filename: string;
  sheetName: string;
  title: string;
  periodLabel: string;
  branchLabel: string;
  summaryRows?: { label: string; value: string | number }[];
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
}

/**
 * Generates and downloads a real Arabic RTL .xlsx workbook using SheetJS.
 */
export function exportArabicExcel(options: ArabicExcelOptions): void {
  const aoa: (string | number)[][] = [
    [options.title],
    [`الفترة: ${options.periodLabel}`, `الفرع: ${options.branchLabel}`],
    [],
  ];

  if (options.summaryRows && options.summaryRows.length > 0) {
    for (const s of options.summaryRows) {
      aoa.push([s.label, s.value]);
    }
    aoa.push([]);
  }

  aoa.push(options.columns.map((c) => c.header));
  for (const row of options.rows) {
    aoa.push(options.columns.map((c) => row[c.key] ?? ''));
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Set RTL reading direction and clean column widths
  ws['!cols'] = options.columns.map((c) => ({ wch: c.width ?? Math.max(16, c.header.length + 6) }));
  if (options.columns.length > 1) {
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: options.columns.length - 1 } }];
  }

  const wb = XLSX.utils.book_new();
  wb.Workbook = {
    Views: [{ RTL: true }],
  };

  const safeSheetName = options.sheetName.slice(0, 30) || 'تقرير';
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  const safeFile = options.filename.endsWith('.xlsx') ? options.filename : `${options.filename}.xlsx`;
  XLSX.writeFile(wb, safeFile);
}
