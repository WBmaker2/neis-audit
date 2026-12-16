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

export interface MaskTextOptions {
  schoolName?: string;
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

/**
 * 일반 국어 어휘와 겹치기 쉬운 2글자 실명(예: "지원", "민주", "하늘", "이수" 등)은
 * "진로 지원", "민주 시민" 같은 일반 문장을 훼손하지 않도록 호칭/조사 경계 문맥에서만 치환합니다.
 */
const COMMON_NOUN_TWO_CHAR_NAMES = new Set([
  '지원',
  '민주',
  '하늘',
  '이수',
  '태양',
  '미래',
  '가을',
  '사랑',
  '희망',
  '평화',
  '자유',
  '정의',
  '보람',
  '우리',
  '나라',
  '하나',
  '도전',
  '성장',
  '탐구',
  '지혜',
  '소망',
  '기쁨',
  '시원',
  '바다',
  '정원',
  '진로',
  '수업',
  '현실',
  '성실',
  '진리',
  '우주',
  '여명',
  '아름',
  '다솜',
  '새벽',
  '별빛',
]);

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildNameRegex(name: string): RegExp {
  const escaped = escapeRegExp(name);
  if (name.length === 2 && COMMON_NOUN_TWO_CHAR_NAMES.has(name)) {
    // 문장 시작/공백/따옴표 뒤 + 이름 + 한국어 조사·호칭 경계
    return new RegExp(
      `(^|[\\s"'(\\[「『])(${escaped})(?=(?:은|는|이|가|을|를|의|에게|한테|와|과|도|만|처럼|보다|라고|\\s*(?:학생|군|양|어린이)|[)\\]"'」』,:]))`,
      'g'
    );
  }
  return new RegExp(escaped, 'g');
}

export function formatAnonId(indexOneBased: number, totalCount: number): string {
  const digits = totalCount >= 100 ? 3 : 2;
  return `학생 ${String(indexOneBased).padStart(digits, '0')}`;
}

/**
 * 본문 텍스트에 포함된 학생 실명, 학번, 주민번호·전화번호·이메일·생년월일·학교명을 로컬에서 마스킹합니다.
 */
export function maskTextForAi(
  text: string,
  rosterMap: LocalRosterMap,
  options: MaskTextOptions = {}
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
    const isContextualTwoChar = name.length === 2 && COMMON_NOUN_TWO_CHAR_NAMES.has(name);
    const regex = buildNameRegex(name);
    if (isContextualTwoChar) {
      maskedText = maskedText.replace(regex, (_full, prefix: string) => {
        maskedCount += 1;
        return `${prefix}[학생]`;
      });
    } else {
      maskedText = maskedText.replace(regex, () => {
        maskedCount += 1;
        return '[학생]';
      });
    }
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

  // 3) 설정에 입력된 학교명 마스킹
  const schoolName = options.schoolName?.trim();
  if (schoolName && schoolName.length >= 2) {
    const schoolRegex = new RegExp(escapeRegExp(schoolName), 'g');
    maskedText = maskedText.replace(schoolRegex, () => {
      maskedCount += 1;
      return '[학교]';
    });
  }

  // 4) 주민등록번호 패턴 마스킹
  maskedText = maskedText.replace(/\b\d{6}-[1-4]\d{6}\b/g, () => {
    maskedCount += 1;
    return '[식별번호]';
  });

  // 5) 휴대전화번호 패턴 마스킹
  maskedText = maskedText.replace(/\b01[016789]-?\d{3,4}-?\d{4}\b/g, () => {
    maskedCount += 1;
    return '[연락처]';
  });

  // 6) 이메일 주소 마스킹
  maskedText = maskedText.replace(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    () => {
      maskedCount += 1;
      return '[이메일]';
    }
  );

  // 7) 생년월일 형태(예: 2008.05.14, 2008-05-14) 마스킹
  maskedText = maskedText.replace(
    /(?<![\d])(?:19\d{2}|20[0-2]\d)[.\-/]\s*(?:0?[1-9]|1[0-2])[.\-/]\s*(?:0?[1-9]|[12]\d|3[01])\.?(?!\d)/g,
    () => {
      maskedCount += 1;
      return '[생년월일]';
    }
  );

  return { maskedText, maskedCount };
}

/**
 * 가져온 학생 원자료에서 학번·성명·반·번호를 브라우저 메모리 전용 LocalRosterMap으로 분리하고,
 * 감사 대상 익명 레코드 목록을 생성합니다.
 */
export function anonymizeImportedRows(
  rawRows: RawImportedStudentRow[],
  maxBytes: number,
  options: MaskTextOptions = {}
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
    const { maskedText, maskedCount } = maskTextForAi(text, rosterMap, options);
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
 * 직렬화된 요청 본문에 LocalRosterMap의 실명/학번 또는 주민번호·이메일이 남아 있으면 PiiLeakError를 발생시킵니다.
 */
export function assertNoPiiInPayload(
  serializedPayload: string,
  rosterMap: LocalRosterMap,
  options: MaskTextOptions = {}
): void {
  const leaked: string[] = [];

  for (const entry of Object.values(rosterMap)) {
    const name = entry.studentName.trim();
    if (name.length >= 2) {
      if (name.length === 2 && COMMON_NOUN_TWO_CHAR_NAMES.has(name)) {
        const contextualRegex = buildNameRegex(name);
        if (contextualRegex.test(serializedPayload)) {
          leaked.push(`실명(${entry.anonId})`);
        }
      } else if (serializedPayload.includes(name)) {
        leaked.push(`실명(${entry.anonId})`);
      }
    }
    const sid = entry.studentId.trim();
    if (sid.length >= 4 && serializedPayload.includes(sid)) {
      leaked.push(`학번(${entry.anonId})`);
    }
  }

  const schoolName = options.schoolName?.trim();
  if (schoolName && schoolName.length >= 2 && serializedPayload.includes(schoolName)) {
    leaked.push('학교명');
  }

  if (/\b\d{6}-[1-4]\d{6}\b/.test(serializedPayload)) {
    leaked.push('주민등록번호 패턴');
  }

  if (/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(serializedPayload)) {
    leaked.push('이메일 패턴');
  }

  if (leaked.length > 0) {
    throw new PiiLeakError(leaked);
  }
}

/**
 * 교사가 AI 전송 전 실제 외부로 전송되는 익명 JSON 페이로드를 직접 육안 확인할 수 있는 미리보기 생성기
 */
export function buildAnonymizedPayloadPreview(
  records: StudentRecordRow[],
  rosterMap: LocalRosterMap,
  options: MaskTextOptions & { maxSamples?: number } = {}
): {
  sampleJson: string;
  totalMaskedCount: number;
  passedAssertion: boolean;
  errorMessage: string | null;
} {
  const limit = options.maxSamples ?? 5;
  const slice = records.slice(0, limit);
  let totalMaskedCount = 0;

  const batch = slice.map((rec) => {
    const { maskedText, maskedCount } = maskTextForAi(rec.editedText, rosterMap, options);
    totalMaskedCount += maskedCount;
    return {
      anonId: rec.anonId,
      text: maskedText,
    };
  });

  const sampleJson = JSON.stringify(batch, null, 2);
  try {
    assertNoPiiInPayload(sampleJson, rosterMap, options);
    return {
      sampleJson,
      totalMaskedCount,
      passedAssertion: true,
      errorMessage: null,
    };
  } catch (err) {
    return {
      sampleJson,
      totalMaskedCount,
      passedAssertion: false,
      errorMessage: err instanceof Error ? err.message : 'PII 검증 오류',
    };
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
