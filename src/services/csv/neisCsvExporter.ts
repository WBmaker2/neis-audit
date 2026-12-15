import Papa from 'papaparse';
import type { AuditConfig, LocalRosterMap, StudentRecordRow } from '../../types/neisAudit';

export const UTF8_BOM = '\uFEFF';

/**
 * 브라우저 로컬 메모리(LocalRosterMap)의 실명·학번·반·번호와 수정 완료된 초안을
 * 클라이언트 내부에서만 재결합하여 UTF-8 BOM NEIS 호환 CSV 문자열을 생성합니다.
 */
export function buildNeisRecombinedCsv(
  records: StudentRecordRow[],
  rosterMap: LocalRosterMap,
  config: AuditConfig
): string {
  const rows = records.map((rec) => {
    const roster = rosterMap[rec.anonId];
    return {
      학년: roster?.grade ?? '',
      반: roster?.className ?? '',
      번호: roster?.studentNumber ?? String(rec.index + 1),
      학번: roster?.studentId ?? '',
      성명: roster?.studentName ?? rec.anonId,
      [config.sectionName]: rec.editedText,
      NEIS바이트: rec.byteCount,
      바이트상한: config.maxBytes,
      점검완료: rec.resolved ? '완료' : '미완료',
    };
  });

  const csvBody = Papa.unparse(rows, {
    quotes: true,
    newline: '\r\n',
  });

  return `${UTF8_BOM}${csvBody}`;
}

export function downloadNeisCsv(
  records: StudentRecordRow[],
  rosterMap: LocalRosterMap,
  config: AuditConfig
): void {
  const csvContent = buildNeisRecombinedCsv(records, rosterMap, config);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });

  const safeTitle = (config.subjectOrTitle || config.sectionName || '생기부')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `${safeTitle}_NEIS업로드용_${dateTag}.csv`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
