import type { LocalRosterMap, RosterEntry, StudentRecordRow } from '../../types/neisAudit';
import { countNeisBytes } from './neisByteCounter';

export interface RawImportedStudentRow {
  grade?: string;
  className?: string;
  studentNumber?: string;
  studentId?: string;
  studentName?: string;
  draftText: string;
  extraColumns?: Record<string, string>;
}

export class PiiLeakError extends Error {
  public readonly leakedTokens: string[];

  constructor(leakedTokens: string[]) {
    super(
      `Zero-PII 보안 게이트 차단: API 전송 페이로드에서 개인식별정보(${leakedTokens.length}건)가 감지되었습니다.`
    );
    this.name = 'PiiLeakError';
    this.leakedTokens = leakedTokens;
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatAnonId(indexOneBased: number, totalCount: number): string {
  const digits = totalCount >= 100 ? 3 : 2;
  return `학생 ${String(indexOneBased).padStart(digits, '0')}`;
}

/**
 * 본문 텍스트에 포함된 모든 학생 실명, 학번, 주민번호·전화번호 패턴을 로컬에서 마스킹합니다.
 */
export function maskTextForAi(
  text: string,
  rosterMap: LocalRosterMap
): { maskedText: string; maskedCount: number } {
  let maskedText = text;
  let maskedCount = 0;

  // 1) 모든 학생의 실명 수집 (긴 이름 우선 치환으로 부분 일치 방지)
  const names = Array.from(
    new Set(
      Object.values(rosterMap)
        .map((entry) => entry.studentName.trim())
        .filter((name) => name.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  for (const name of names) {
    const regex = new RegExp(escapeRegExp(name), 'g');
    maskedText = maskedText.replace(regex, () => {
      maskedCount += 1;
      return '[학생]';
    });
  }

  // 2) 모든 학생의 학번 수집 (4자리 이상)
  const studentIds = Array.from(
    new Set(
      Object.values(rosterMap)
        .map((entry) => entry.studentId.trim())
        .filter((sid) => sid.length >= 4)
    )
  ).sort((a, b) => b.length - a.length);

  for (const sid of studentIds) {
    const regex = new RegExp(escapeRegExp(sid), 'g');
    maskedText = maskedText.replace(regex, () => {
      maskedCount += 1;
      return '[학번]';
    });
  }

  // 3) 주민등록번호 패턴 마스킹
  maskedText = maskedText.replace(/\b\d{6}-[1-4]\d{6}\b/g, () => {
    maskedCount += 1;
    return '[식별번호]';
  });

  // 4) 휴대전화번호 패턴 마스킹
  maskedText = maskedText.replace(/\b01[016789]-?\d{3,4}-?\d{4}\b/g, () => {
    maskedCount += 1;
    return '[연락처]';
  });

  return { maskedText, maskedCount };
}

/**
 * 가져온 학생 원자료에서 학번·성명·반·번호를 브라우저 메모리 전용 LocalRosterMap으로 분리하고,
 * 감사 대상 익명 레코드 목록을 생성합니다.
 */
export function anonymizeImportedRows(
  rawRows: RawImportedStudentRow[],
  maxBytes: number
): { records: StudentRecordRow[]; rosterMap: LocalRosterMap } {
  const rosterMap: LocalRosterMap = {};
  const totalCount = rawRows.length;

  rawRows.forEach((raw, idx) => {
    const anonId = formatAnonId(idx + 1, totalCount);
    const entry: RosterEntry = {
      anonId,
      grade: (raw.grade ?? '').trim(),
      className: (raw.className ?? '').trim(),
      studentNumber: (raw.studentNumber ?? '').trim(),
      studentId: (raw.studentId ?? '').trim(),
      studentName: (raw.studentName ?? '').trim(),
      extraColumns: { ...(raw.extraColumns ?? {}) },
    };
    rosterMap[anonId] = entry;
  });

  const records: StudentRecordRow[] = rawRows.map((raw, idx) => {
    const anonId = formatAnonId(idx + 1, totalCount);
    const text = raw.draftText ?? '';
    const { maskedText, maskedCount } = maskTextForAi(text, rosterMap);
    const byteInfo = countNeisBytes(text, { maxBytes });

    return {
      anonId,
      index: idx,
      originalText: text,
      editedText: text,
      maskedForAiText: maskedText,
      maskedNameCount: maskedCount,
      byteCount: byteInfo.totalBytes,
      byteStatus: byteInfo.status,
      resolved: false,
    };
  });

  return { records, rosterMap };
}

/**
 * AI 요청 직전 Zero-PII 최종 단언 검증:
 * 직렬화된 요청 본문에 LocalRosterMap의 실명(2자+) 또는 학번(4자+)이 1건이라도 존재하면 PiiLeakError를 발생시킵니다.
 */
export function assertNoPiiInPayload(
  serializedPayload: string,
  rosterMap: LocalRosterMap
): void {
  const leaked: string[] = [];

  for (const entry of Object.values(rosterMap)) {
    const name = entry.studentName.trim();
    if (name.length >= 2 && serializedPayload.includes(name)) {
      leaked.push(`실명(${entry.anonId})`);
    }
    const sid = entry.studentId.trim();
    if (sid.length >= 4 && serializedPayload.includes(sid)) {
      leaked.push(`학번(${entry.anonId})`);
    }
  }

  if (/\b\d{6}-[1-4]\d{6}\b/.test(serializedPayload)) {
    leaked.push('주민등록번호 패턴');
  }

  if (leaked.length > 0) {
    throw new PiiLeakError(leaked);
  }
}

/**
 * 학생 표시 이름 포맷터 (실명 토글 OFF 시 익명 번호만 표시)
 */
export function formatStudentDisplayLabel(
  anonId: string,
  rosterMap: LocalRosterMap,
  showRealNames: boolean
): string {
  if (!showRealNames) return anonId;
  const entry = rosterMap[anonId];
  if (!entry) return anonId;
  const metaParts: string[] = [];
  if (entry.studentId) {
    metaParts.push(entry.studentId);
  } else {
    const gcn = [
      entry.grade ? `${entry.grade}학년` : '',
      entry.className ? `${entry.className}반` : '',
      entry.studentNumber ? `${entry.studentNumber}번` : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (gcn) metaParts.push(gcn);
  }
  if (entry.studentName) metaParts.push(entry.studentName);
  return metaParts.length > 0 ? `${anonId} · ${metaParts.join(' ')}` : anonId;
}
