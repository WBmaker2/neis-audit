import Papa from 'papaparse';
import type { RawImportedStudentRow } from '../local/localAnonymizer';

export interface CsvParseResult {
  rows: RawImportedStudentRow[];
  detectedEncoding: 'UTF-8' | 'EUC-KR' | 'TEXT';
  detectedHeaders: string[];
  warnings: string[];
}

const GRADE_HEADERS = ['학년', 'grade'];
const CLASS_HEADERS = ['반', '학급', 'class'];
const NUMBER_HEADERS = ['번호', '출석번호', 'no', 'num', 'number'];
const STUDENT_ID_HEADERS = ['학번', '학생번호', 'studentid', 'student_id', 'id'];
const NAME_HEADERS = ['성명', '이름', '학생명', '학생이름', 'name', 'student_name'];
const TEXT_HEADERS = [
  '세부능력 및 특기사항',
  '세부능력및특기사항',
  '세특',
  '특기사항',
  '행동특성 및 종합의견',
  '행동특성및종합의견',
  '행발',
  '창체',
  '자율활동',
  '동아리활동',
  '진로활동',
  '내용',
  '기록',
  '초안',
  '본문',
  'text',
  'content',
  'draft',
];

function normalizeHeader(h: string): string {
  return h.replace(/^\uFEFF/, '').replace(/\s+/g, '').toLowerCase();
}

function matchHeader(header: string, candidates: string[]): boolean {
  const norm = normalizeHeader(header);
  return candidates.some((c) => {
    const nc = normalizeHeader(c);
    return norm === nc || norm.includes(nc);
  });
}

/**
 * ArrayBuffer를 UTF-8 우선 디코딩하고 실패 시 EUC-KR(CP949)로 자동 폴백합니다.
 */
export function decodeCsvBuffer(buffer: ArrayBuffer): {
  text: string;
  encoding: 'UTF-8' | 'EUC-KR';
} {
  const bytes = new Uint8Array(buffer);
  // UTF-8 BOM 감지
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
      encoding: 'UTF-8',
    };
  }

  try {
    const utf8Text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: utf8Text, encoding: 'UTF-8' };
  } catch {
    const eucKrText = new TextDecoder('euc-kr').decode(bytes);
    return { text: eucKrText, encoding: 'EUC-KR' };
  }
}

export async function parseNeisCsvFile(file: File): Promise<CsvParseResult> {
  const buffer = await file.arrayBuffer();
  const { text, encoding } = decodeCsvBuffer(buffer);
  const parsed = parseNeisTabularText(text);
  return {
    ...parsed,
    detectedEncoding: encoding,
  };
}

/**
 * CSV 또는 엑셀/구글시트 복사-붙여넣기(TSV) 문자열을 학생 레코드 목록으로 파싱합니다.
 */
export function parseNeisTabularText(rawText: string): CsvParseResult {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return {
      rows: [],
      detectedEncoding: 'TEXT',
      detectedHeaders: [],
      warnings: ['입력된 데이터가 비어 있습니다.'],
    };
  }

  const warnings: string[] = [];
  const firstLine = cleaned.split(/\r?\n/)[0] ?? '';
  const hasTabs = firstLine.includes('\t');

  const papaResult = Papa.parse<string[]>(cleaned, {
    delimiter: hasTabs ? '\t' : '',
    skipEmptyLines: 'greedy',
  });

  const matrix = papaResult.data.filter((row) =>
    row.some((cell) => (cell ?? '').trim().length > 0)
  );

  if (matrix.length === 0) {
    return {
      rows: [],
      detectedEncoding: 'TEXT',
      detectedHeaders: [],
      warnings: ['파싱 가능한 행을 찾지 못했습니다.'],
    };
  }

  // 첫 행이 헤더인지 판별
  const firstRow = matrix[0].map((c) => (c ?? '').trim());
  const looksLikeHeader =
    firstRow.some((cell) => matchHeader(cell, TEXT_HEADERS)) ||
    firstRow.some((cell) => matchHeader(cell, NAME_HEADERS)) ||
    firstRow.some((cell) => matchHeader(cell, STUDENT_ID_HEADERS)) ||
    firstRow.some((cell) => matchHeader(cell, NUMBER_HEADERS));

  let headers: string[] = [];
  let dataRows: string[][] = matrix;

  let gradeIdx = -1;
  let classIdx = -1;
  let numberIdx = -1;
  let studentIdIdx = -1;
  let nameIdx = -1;
  let textIdx = -1;

  if (looksLikeHeader && matrix.length >= 2) {
    headers = firstRow;
    dataRows = matrix.slice(1);

    headers.forEach((h, idx) => {
      if (textIdx === -1 && matchHeader(h, TEXT_HEADERS)) textIdx = idx;
      else if (nameIdx === -1 && matchHeader(h, NAME_HEADERS)) nameIdx = idx;
      else if (studentIdIdx === -1 && matchHeader(h, STUDENT_ID_HEADERS)) studentIdIdx = idx;
      else if (gradeIdx === -1 && matchHeader(h, GRADE_HEADERS)) gradeIdx = idx;
      else if (classIdx === -1 && matchHeader(h, CLASS_HEADERS)) classIdx = idx;
      else if (numberIdx === -1 && matchHeader(h, NUMBER_HEADERS)) numberIdx = idx;
    });

    // 본문 열을 헤더명으로 못 찾았으면 평균 문자열 길이가 가장 긴 열 선택
    if (textIdx === -1) {
      textIdx = findLongestTextColumn(dataRows);
      warnings.push(
        `본문 열 헤더를 자동 추론하여 ${textIdx + 1}번째 열("${headers[textIdx] || '미지정'}")을 생기부 초안으로 매핑했습니다.`
      );
    }
  } else {
    // 헤더 없는 붙여넣기 데이터 자동 추론
    const colCount = Math.max(...matrix.map((r) => r.length));
    if (colCount === 1) {
      textIdx = 0;
    } else if (colCount === 2) {
      nameIdx = 0;
      textIdx = 1;
    } else {
      textIdx = findLongestTextColumn(matrix);
      // 본문 이전 열에서 번호/학번/성명 추론
      for (let c = 0; c < colCount; c += 1) {
        if (c === textIdx) continue;
        const sample = (matrix[0][c] ?? '').trim();
        if (studentIdIdx === -1 && /^\d{4,}$/.test(sample)) {
          studentIdIdx = c;
        } else if (numberIdx === -1 && /^\d{1,2}$/.test(sample)) {
          numberIdx = c;
        } else if (nameIdx === -1 && /^[가-힣A-Za-z\s]{2,10}$/.test(sample)) {
          nameIdx = c;
        }
      }
    }
    headers = Array.from({ length: colCount }, (_, i) => `열 ${i + 1}`);
  }

  const rows: RawImportedStudentRow[] = [];

  for (const rawRow of dataRows) {
    const draftText = (rawRow[textIdx] ?? '').trim();
    if (!draftText) continue;

    const extraColumns: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (
        idx !== gradeIdx &&
        idx !== classIdx &&
        idx !== numberIdx &&
        idx !== studentIdIdx &&
        idx !== nameIdx &&
        idx !== textIdx
      ) {
        const val = (rawRow[idx] ?? '').trim();
        if (val) extraColumns[h] = val;
      }
    });

    rows.push({
      grade: gradeIdx >= 0 ? (rawRow[gradeIdx] ?? '').trim() : '',
      className: classIdx >= 0 ? (rawRow[classIdx] ?? '').trim() : '',
      studentNumber: numberIdx >= 0 ? (rawRow[numberIdx] ?? '').trim() : '',
      studentId: studentIdIdx >= 0 ? (rawRow[studentIdIdx] ?? '').trim() : '',
      studentName: nameIdx >= 0 ? (rawRow[nameIdx] ?? '').trim() : '',
      draftText,
      extraColumns,
    });
  }

  if (rows.length === 0) {
    warnings.push('생기부 본문이 포함된 유효한 학생 행이 없습니다.');
  }

  return {
    rows,
    detectedEncoding: 'TEXT',
    detectedHeaders: headers,
    warnings,
  };
}

function findLongestTextColumn(rows: string[][]): number {
  const sampleRows = rows.slice(0, Math.min(rows.length, 30));
  const colCount = Math.max(...sampleRows.map((r) => r.length), 1);
  let bestIdx = colCount - 1;
  let bestAvg = -1;

  for (let c = 0; c < colCount; c += 1) {
    let totalLen = 0;
    for (const r of sampleRows) {
      totalLen += (r[c] ?? '').trim().length;
    }
    const avg = totalLen / sampleRows.length;
    if (avg > bestAvg) {
      bestAvg = avg;
      bestIdx = c;
    }
  }
  return bestIdx;
}
