import type { LocalRosterMap, RosterEntry, StudentRecordRow } from '../../types/neisAudit';
import type { RawImportedStudentRow } from './localAnonymizer';
import { maskTextForAi } from './localAnonymizer';

export interface RosterReattachResult {
  rosterMap: LocalRosterMap;
  matchedCount: number;
  totalCurrent: number;
  totalSource: number;
  textMatchPct: number;
  warningMessage: string | null;
}

function normalizeSnippet(text: string): string {
  return text.replace(/\s+/g, '').slice(0, 60);
}

/**
 * Zero-PII 익명 워크스페이스/임시저장본 복구 세션에 원본 명부 파일(.xlsx/.csv)의
 * 로컬 실명·학번·원본 열(LocalRosterMap)만 안전하게 재결합합니다.
 * - 교사가 이미 다듬어 둔 editedText·resolved·예외승인·교차의견은 100% 보존됩니다.
 */
export function reattachLocalRoster(
  currentRecords: StudentRecordRow[],
  sourceRows: RawImportedStudentRow[],
  schoolName?: string
): RosterReattachResult {
  const rosterMap: LocalRosterMap = {};
  const pairLimit = Math.min(currentRecords.length, sourceRows.length);

  for (let i = 0; i < pairLimit; i += 1) {
    const rec = currentRecords[i];
    const raw = sourceRows[i];
    const entry: RosterEntry = {
      anonId: rec.anonId,
      grade: (raw.grade ?? '').trim(),
      className: (raw.className ?? '').trim(),
      studentNumber: (raw.studentNumber ?? '').trim(),
      studentId: (raw.studentId ?? '').trim(),
      studentName: (raw.studentName ?? '').trim(),
      extraColumns: { ...(raw.extraColumns ?? {}) },
    };
    rosterMap[rec.anonId] = entry;
  }

  // 원문 일치율 검증 (마스킹된 원문 기준 비교)
  let textMatches = 0;
  for (let i = 0; i < pairLimit; i += 1) {
    const rec = currentRecords[i];
    const raw = sourceRows[i];
    const maskedSource = maskTextForAi(raw.draftText ?? '', rosterMap, { schoolName }).maskedText;
    const normCurrent = normalizeSnippet(rec.originalText);
    const normSource = normalizeSnippet(maskedSource);
    if (normCurrent && normSource && (normCurrent === normSource || normSource.includes(normCurrent.slice(0, 20)))) {
      textMatches += 1;
    }
  }

  const textMatchPct =
    pairLimit > 0 ? Math.round((textMatches / pairLimit) * 100) : 0;

  let warningMessage: string | null = null;
  if (currentRecords.length !== sourceRows.length) {
    warningMessage = `현재 세션(${currentRecords.length}명)과 선택한 명부 파일(${sourceRows.length}명)의 인원 수가 다릅니다. 순번이 맞는지 실명 토글로 꼭 확인하세요.`;
  } else if (textMatchPct < 70) {
    warningMessage = `원문 본문 일치율이 ${textMatchPct}%로 낮습니다. 다른 반/과목 명부 파일이 아닌지 실명 토글로 확인하세요.`;
  }

  return {
    rosterMap,
    matchedCount: pairLimit,
    totalCurrent: currentRecords.length,
    totalSource: sourceRows.length,
    textMatchPct,
    warningMessage,
  };
}
