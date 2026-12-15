import Papa from 'papaparse';
import readXlsxFile from 'read-excel-file/universal-single-thread';
import type {
  ColumnMappingConfig,
  SheetMatrix,
  TabularPreviewData,
} from '../../types/neisAudit';
import type { RawImportedStudentRow } from '../local/localAnonymizer';
import { decodeCsvBuffer } from './neisCsvParser';

const GRADE_KEYS = ['학년', 'grade'];
const CLASS_KEYS = ['반', '학급', 'class'];
const NUMBER_KEYS = ['번호', '출석번호', 'no', 'num', 'number'];
const STUDENT_ID_KEYS = ['학번', '학생번호', 'studentid', 'student_id', 'id'];
const NAME_KEYS = ['성명', '이름', '학생명', '학생이름', 'name', 'student_name'];
const TEXT_KEYS = [
  '세부능력및특기사항',
  '세특',
  '특기사항',
  '행동특성및종합의견',
  '행발',
  '자율활동',
  '동아리활동',
  '진로활동',
  '창체',
  '내용',
  '기록',
  '초안',
  '본문',
  'text',
  'content',
  'draft',
];

function normCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).replace(/^\uFEFF/, '').trim();
}

function normKey(s: string): string {
  return s.replace(/^\uFEFF/, '').replace(/\s+/g, '').toLowerCase();
}

function matchesKey(cell: string, keys: string[]): boolean {
  const n = normKey(cell);
  if (!n) return false;
  return keys.some((k) => {
    const nk = normKey(k);
    return n === nk || n.includes(nk);
  });
}

/**
 * `.xlsx`, `.csv`, `.tsv` 파일을 2차원 시트 행렬(TabularPreviewData)로 읽어옵니다.
 */
export async function loadSpreadsheetOrCsvPreview(file: File): Promise<TabularPreviewData> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.xlsx')) {
    const rawSheets = await readXlsxFile(file);
    const sheets: SheetMatrix[] = rawSheets
      .map((s) => ({
        name: s.sheet || 'Sheet1',
        rows: s.data
          .map((row) => row.map((cell) => normCell(cell)))
          .filter((row) => row.some((c) => c.length > 0)),
      }))
      .filter((s) => s.rows.length > 0);

    if (sheets.length === 0) {
      throw new Error('엑셀 파일에서 읽을 수 있는 데이터 행을 찾지 못했습니다.');
    }

    return {
      fileName: file.name,
      sourceKind: 'XLSX',
      detectedEncoding: 'XLSX',
      sheets,
    };
  }

  // CSV / TSV / TXT
  const buffer = await file.arrayBuffer();
  const { text, encoding } = decodeCsvBuffer(buffer);
  const firstLine = text.split(/\r?\n/)[0] ?? '';
  const hasTabs = firstLine.includes('\t');

  const parsed = Papa.parse<string[]>(text.trim(), {
    delimiter: hasTabs ? '\t' : '',
    skipEmptyLines: 'greedy',
  });

  const rows = parsed.data
    .map((r) => r.map((c) => normCell(c)))
    .filter((r) => r.some((c) => c.length > 0));

  if (rows.length === 0) {
    throw new Error('CSV 파일에서 유효한 행을 찾지 못했습니다.');
  }

  return {
    fileName: file.name,
    sourceKind: 'CSV',
    detectedEncoding: encoding,
    sheets: [{ name: file.name, rows }],
  };
}

/**
 * 상단 안내행(학교명·과목명 등 0~6행)을 건너뛰고 가장 유력한 헤더 행과 열 매핑을 자동 추론합니다.
 */
export function inferColumnMapping(
  rows: string[][],
  sheetIndex = 0
): ColumnMappingConfig {
  const scanLimit = Math.min(rows.length, 8);
  let bestHeaderRow = -1;
  let bestScore = 0;

  for (let r = 0; r < scanLimit; r += 1) {
    const row = rows[r];
    let score = 0;
    for (const cell of row) {
      if (matchesKey(cell, TEXT_KEYS)) score += 3;
      if (matchesKey(cell, NAME_KEYS)) score += 2;
      if (matchesKey(cell, STUDENT_ID_KEYS)) score += 2;
      if (matchesKey(cell, NUMBER_KEYS)) score += 1;
      if (matchesKey(cell, CLASS_KEYS)) score += 1;
      if (matchesKey(cell, GRADE_KEYS)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestHeaderRow = r;
    }
  }

  const hasHeaderRow = bestHeaderRow >= 0 && bestScore >= 2 && rows.length > bestHeaderRow + 1;
  const headerRowIndex = hasHeaderRow ? bestHeaderRow : 0;
  const dataRows = hasHeaderRow ? rows.slice(headerRowIndex + 1) : rows;
  const colCount = Math.max(...rows.slice(0, 30).map((r) => r.length), 1);

  let gradeCol = -1;
  let classCol = -1;
  let numberCol = -1;
  let studentIdCol = -1;
  let nameCol = -1;
  let textCol = -1;

  if (hasHeaderRow) {
    const headerRow = rows[headerRowIndex] ?? [];
    headerRow.forEach((h, idx) => {
      if (textCol === -1 && matchesKey(h, TEXT_KEYS)) textCol = idx;
      else if (nameCol === -1 && matchesKey(h, NAME_KEYS)) nameCol = idx;
      else if (studentIdCol === -1 && matchesKey(h, STUDENT_ID_KEYS)) studentIdCol = idx;
      else if (gradeCol === -1 && matchesKey(h, GRADE_KEYS)) gradeCol = idx;
      else if (classCol === -1 && matchesKey(h, CLASS_KEYS)) classCol = idx;
      else if (numberCol === -1 && matchesKey(h, NUMBER_KEYS)) numberCol = idx;
    });
  }

  // 본문 열 미발견 시 평균 길이가 가장 긴 열 선택
  if (textCol === -1) {
    textCol = findLongestColumn(dataRows, colCount);
  }

  // 헤더 없을 때 성명/학번/번호 보조 추론
  if (!hasHeaderRow && dataRows.length > 0) {
    const sample = dataRows[0];
    for (let c = 0; c < colCount; c += 1) {
      if (c === textCol) continue;
      const val = (sample[c] ?? '').trim();
      if (studentIdCol === -1 && /^\d{4,}$/.test(val)) studentIdCol = c;
      else if (numberCol === -1 && /^\d{1,2}$/.test(val)) numberCol = c;
      else if (nameCol === -1 && /^[가-힣A-Za-z\s]{2,10}$/.test(val)) nameCol = c;
    }
  }

  return {
    sheetIndex,
    hasHeaderRow,
    headerRowIndex,
    gradeCol,
    classCol,
    numberCol,
    studentIdCol,
    nameCol,
    textCol,
  };
}

/**
 * 사용자가 확정(또는 자동 추론)한 ColumnMappingConfig로 RawImportedStudentRow[]를 추출합니다.
 */
export function extractRowsWithColumnMapping(
  rows: string[][],
  mapping: ColumnMappingConfig
): RawImportedStudentRow[] {
  const startRow = mapping.hasHeaderRow ? mapping.headerRowIndex + 1 : 0;
  const headerRow = mapping.hasHeaderRow ? rows[mapping.headerRowIndex] ?? [] : [];
  const dataRows = rows.slice(startRow);

  const result: RawImportedStudentRow[] = [];
  for (const row of dataRows) {
    const draftText = (row[mapping.textCol] ?? '').trim();
    if (!draftText) continue;

    const extraColumns: Record<string, string> = {};
    row.forEach((cell, idx) => {
      if (
        idx !== mapping.gradeCol &&
        idx !== mapping.classCol &&
        idx !== mapping.numberCol &&
        idx !== mapping.studentIdCol &&
        idx !== mapping.nameCol &&
        idx !== mapping.textCol
      ) {
        const val = cell.trim();
        if (val) {
          extraColumns[headerRow[idx] || `열${idx + 1}`] = val;
        }
      }
    });

    result.push({
      grade: mapping.gradeCol >= 0 ? (row[mapping.gradeCol] ?? '').trim() : '',
      className: mapping.classCol >= 0 ? (row[mapping.classCol] ?? '').trim() : '',
      studentNumber: mapping.numberCol >= 0 ? (row[mapping.numberCol] ?? '').trim() : '',
      studentId: mapping.studentIdCol >= 0 ? (row[mapping.studentIdCol] ?? '').trim() : '',
      studentName: mapping.nameCol >= 0 ? (row[mapping.nameCol] ?? '').trim() : '',
      draftText,
      extraColumns,
    });
  }

  return result;
}

function findLongestColumn(rows: string[][], colCount: number): number {
  const sample = rows.slice(0, Math.min(rows.length, 30));
  if (sample.length === 0) return Math.max(0, colCount - 1);
  let bestCol = 0;
  let bestAvg = -1;
  for (let c = 0; c < colCount; c += 1) {
    let sum = 0;
    for (const r of sample) {
      sum += (r[c] ?? '').length;
    }
    const avg = sum / sample.length;
    if (avg > bestAvg) {
      bestAvg = avg;
      bestCol = c;
    }
  }
  return bestCol;
}
