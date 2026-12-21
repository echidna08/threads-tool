import type { Row } from './types';
import { showValue } from './time';

/** 썸네일 칸 (fields.ts THUMB_KEY 와 같은 값). 그림이라 CSV·JSON엔 빠진다 */
const THUMB = 'thumbnail';
const textCols = (columns: Column[]) => columns.filter((c) => c.key !== THUMB);

export interface Column {
  key: string;
  label: string;
}

const fmtCell = (v: unknown): string => {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'Y' : 'N';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

/** 가린 칸: 값이 있었다는 것만 보이게 길이만 대충 남긴다 */
const maskCell = (s: string) => (s ? '#'.repeat(Math.min(12, Math.max(3, s.length))) : '');

/**
 * 엑셀에서 한글이 깨지지 않도록 UTF-8 BOM 포함.
 * maskFrom: 이 순번(0부터)부터는 값을 #로 가린다 (무료 플랜: 행 수는 그대로 보여 주고 내용만 가림)
 */
export function toCsv(rows: Row[], allColumns: Column[], maskFrom = Infinity): string {
  const columns = textCols(allColumns);
  const esc = (s: string) => {
    const needs = /[",\n\r]/.test(s);
    const body = s.replace(/"/g, '""');
    return needs ? `"${body}"` : body;
  };
  const lines = [columns.map((c) => esc(c.label)).join(',')];
  rows.forEach((r, i) => {
    const cell = (c: Column) => fmtCell(showValue(c.key, r.data[c.key]));
    lines.push(columns.map((c) => (i >= maskFrom ? maskCell(cell(c)) : esc(cell(c)))).join(','));
  });
  return '﻿' + lines.join('\r\n');
}

export function toJson(rows: Row[], allColumns: Column[]): string {
  const columns = textCols(allColumns);
  const out = rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const c of columns) o[c.key] = showValue(c.key, r.data[c.key]) ?? null;
    return o;
  });
  return JSON.stringify(out, null, 2);
}

const cellValue = (key: string, raw: unknown) => {
  const v = showValue(key, raw);
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'Y' : 'N';
  if (typeof v === 'object') return JSON.stringify(v);
  return v as string | number;
};

/**
 * 엑셀. 썸네일 칸이 켜져 있고 사본이 있으면 ExcelJS로 그림을 칸 안에 넣는다 (SheetJS 무료판은 그림을 못 넣는다).
 * thumbOf: 행 → JPEG data URL (없으면 그 칸은 비움)
 */
export async function toXlsxBlob(rows: Row[], allColumns: Column[], sheetName = 'data', thumbOf?: (r: Row) => string | undefined): Promise<Blob> {
  const withThumbs = !!thumbOf && allColumns.some((c) => c.key === THUMB) && rows.some((r) => thumbOf(r));
  if (withThumbs) return toXlsxWithImages(rows, allColumns, sheetName, thumbOf!);
  const columns = textCols(allColumns);
  const XLSX = await import('xlsx');
  const aoa: unknown[][] = [columns.map((c) => c.label)];
  for (const r of rows) {
    aoa.push(
      columns.map((c) => {
        const v = showValue(c.key, r.data[c.key]);
        if (v == null) return '';
        if (typeof v === 'boolean') return v ? 'Y' : 'N';
        if (typeof v === 'object') return JSON.stringify(v);
        return v;
      }),
    );
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = columns.map((c) => ({ wch: Math.min(60, Math.max(10, c.label.length * 2 + 4)) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([buf], { type: XLSX_TYPE });
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** 칸 안 그림 크기(px). 사본은 가로 160px라 반으로 줄여 넣는다 */
const IMG_W = 80;
const IMG_MAX_H = 142;

async function toXlsxWithImages(rows: Row[], columns: Column[], sheetName: string, thumbOf: (r: Row) => string | undefined): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ') || 'data');
  ws.columns = columns.map((c) => ({
    header: c.label,
    key: c.key,
    // 엑셀 열 너비 1 ≈ 7px
    width: c.key === THUMB ? Math.ceil(IMG_W / 7) + 2 : Math.min(60, Math.max(10, c.label.length * 2 + 4)),
  }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  const thumbCol = columns.findIndex((c) => c.key === THUMB);

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const row = ws.addRow(Object.fromEntries(columns.filter((c) => c.key !== THUMB).map((c) => [c.key, cellValue(c.key, r.data[c.key])])));
    row.alignment = { vertical: 'middle', wrapText: false };
    const d = thumbOf(r);
    const m = d?.match(/^data:image\/(jpeg|png|gif);base64,(.+)$/);
    if (!m) continue;
    const size = await imageSize(d!);
    const h = Math.min(IMG_MAX_H, Math.round((size.h / size.w) * IMG_W));
    const id = wb.addImage({ base64: m[2], extension: m[1] as 'jpeg' | 'png' | 'gif' });
    // 행 높이 단위는 pt (1px = 0.75pt). 위아래 2px 여백
    row.height = (h + 4) * 0.75;
    ws.addImage(id, { tl: { col: thumbCol + 0.05, row: i + 1 + 0.02 }, ext: { width: IMG_W, height: h }, editAs: 'oneCell' });
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: XLSX_TYPE });
}

/** data URL 그림의 크기 */
async function imageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  try {
    const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const out = { w: bmp.width || 1, h: bmp.height || 1 };
    bmp.close();
    return out;
  } catch {
    return { w: 4, h: 5 };
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function safeFilename(s: string) {
  return s.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80) || 'export';
}

export function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
