import {
  ALLOWLIST_CONTEXT_PATTERNS,
  BUILTIN_FORBIDDEN_RULES,
  DECORATIVE_SYMBOL_PATTERN,
  FORBIDDEN_CATEGORY_LABELS,
  NON_STANDARD_ENDING_PATTERN,
  isStandardNominalEnding,
} from '../../constants/forbiddenDictionary';
import {
  SECTION_POLICY_RULES,
  findBuiltinReplacement,
} from '../../constants/sectionPolicyRules';
import {
  applyAutoFixableTypos,
  findTypoIssues,
} from '../../constants/koreanTypoDictionary';
import type {
  CustomForbiddenTerm,
  EndingPolicy,
  EndingViolation,
  LocalAuditFlags,
  NeisSectionId,
  RegexMatch,
  SchoolLevel,
  SpecialCharIssue,
} from '../../types/neisAudit';
import { countNeisBytes } from './neisByteCounter';
import { evaluateQualityHeuristics } from './qualityHeuristics';

export interface LocalAuditPolicyOptions {
  schoolLevel?: SchoolLevel;
  sectionId?: NeisSectionId;
  endingPolicy?: EndingPolicy;
}

export interface SentenceSpan {
  text: string;
  start: number;
  end: number;
}

/**
 * 한국어 생기부 본문을 소수점(3.14) 등에 깨지지 않도록 문장 단위로 분리하며 원문 오프셋을 보존합니다.
 */
export function splitSentencesWithOffsets(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  if (!text.trim()) return spans;

  let start = 0;
  const len = text.length;

  const pushSegment = (segStart: number, segEnd: number) => {
    let s = segStart;
    let e = segEnd;
    while (s < e && /\s/.test(text[s])) s += 1;
    while (e > s && /\s/.test(text[e - 1])) e -= 1;
    if (e > s) {
      spans.push({ text: text.slice(s, e), start: s, end: e });
    }
  };

  for (let i = 0; i < len; i += 1) {
    const ch = text[i];
    if (ch === '\n') {
      pushSegment(start, i);
      start = i + 1;
      continue;
    }

    if (ch === '.' || ch === '!' || ch === '?') {
      const prev = i > 0 ? text[i - 1] : '';
      const next = i + 1 < len ? text[i + 1] : '';

      // 숫자 소수점(예: 3.14) 또는 영문 약어 내부 점(예: Dr.) 제외
      if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) {
        continue;
      }

      // 닫는 괄호/따옴표가 바로 뒤따르는 경우 포함
      let endIdx = i + 1;
      while (endIdx < len && /[)"'”’\]」』]/.test(text[endIdx])) {
        endIdx += 1;
      }

      // 문장 끝이거나 공백/줄바꿈이 이어지면 문장 경계로 확정
      if (endIdx >= len || /\s/.test(text[endIdx])) {
        pushSegment(start, endIdx);
        start = endIdx;
        i = endIdx - 1;
      }
    }
  }

  if (start < len) {
    pushSegment(start, len);
  }

  return spans;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 개별 지적 항목의 고유 키를 생성합니다 (예외 승인 / 오탐 무시 매칭용).
 */
export function makeFindingKey(anonId: string, kind: string, token: string): string {
  return `${anonId}::${kind}::${token.trim().toLowerCase()}`;
}

/**
 * Layer 1 결정론적 감사 실행:
 * 1) NEIS 바이트 계산
 * 2) 내장 + 커스텀 1차 금지어 정규식 탐지 (문맥 화이트리스트 WARNING 하향 포함)
 * 3) 명사형 종결어미 혼용 및 마침표 누락 검사
 * 4) 4바이트 이모지·장식 특수문자·괄호 짝 불일치·연속 공백 검사
 * 5) 단골 맞춤법·외래어 오타 탐지 및 로컬 품질 휴리스틱(분량·추상어·단조 반복)
 */
export function runLocalAudit(
  text: string,
  maxBytes: number,
  customTerms: CustomForbiddenTerm[] = [],
  classMedianBytes?: number,
  policyOptions: LocalAuditPolicyOptions = {}
): LocalAuditFlags {
  const byteInfo = countNeisBytes(text, { maxBytes });
  const regexMatches = findForbiddenMatches(text, customTerms, policyOptions);
  const endingViolations = findEndingViolations(text, policyOptions.endingPolicy ?? 'NOMINAL_ONLY');
  const specialCharIssues = findSpecialCharIssues(text);
  const typoIssues = findTypoIssues(text);
  const qualityIssues = evaluateQualityHeuristics(text, byteInfo.totalBytes, {
    classMedianBytes,
    sectionId: policyOptions.sectionId,
  });

  return {
    byteInfo,
    overByteAmount: byteInfo.overByteAmount,
    regexMatches,
    endingViolations,
    specialCharIssues,
    typoIssues,
    qualityIssues,
  };
}

function findAllowlistNoteForSpan(text: string, start: number, end: number): string | null {
  for (const rule of ALLOWLIST_CONTEXT_PATTERNS) {
    const regex = new RegExp(
      rule.pattern.source,
      rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`
    );
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const mStart = m.index;
      const mEnd = m.index + m[0].length;
      if (mStart <= start && mEnd >= end) {
        return rule.note;
      }
      if (!m[0]) regex.lastIndex += 1;
    }
  }
  return null;
}

export function findForbiddenMatches(
  text: string,
  customTerms: CustomForbiddenTerm[] = [],
  policyOptions: LocalAuditPolicyOptions = {}
): RegexMatch[] {
  const matches: RegexMatch[] = [];
  let seq = 0;

  // 교내 허용어 사전(ALLOWLIST): 정확히 포함되는 스팬은 경고에서 제외
  const customAllowlist = customTerms
    .filter((t) => t.kind === 'ALLOWLIST' && t.keyword.trim())
    .map((t) => t.keyword.trim().toLowerCase());

  const isCustomAllowed = (matchedText: string, start: number, end: number): boolean => {
    const lowerMatched = matchedText.toLowerCase();
    for (const allow of customAllowlist) {
      if (lowerMatched === allow) return true;
      // 주변 문맥에 허용어 구절이 스팬을 완전히 감싸는 경우
      const idx = text.toLowerCase().indexOf(allow, Math.max(0, start - allow.length));
      if (idx >= 0 && idx <= start && idx + allow.length >= end) {
        return true;
      }
    }
    return false;
  };

  for (const rule of BUILTIN_FORBIDDEN_RULES) {
    const flags = rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`;
    const regex = new RegExp(rule.pattern.source, flags);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (!m[0]) {
        regex.lastIndex += 1;
        continue;
      }
      const start = m.index;
      const end = m.index + m[0].length;
      if (isCustomAllowed(m[0], start, end)) continue;

      seq += 1;
      const allowlistNote = findAllowlistNoteForSpan(text, start, end);
      matches.push({
        id: `regex-${rule.category}-${seq}`,
        category: rule.category,
        categoryLabel: rule.categoryLabel,
        severity: allowlistNote ? 'WARNING' : 'CRITICAL',
        matchedText: m[0],
        start,
        end,
        reason: allowlistNote ? `${allowlistNote} (${rule.reason})` : rule.reason,
        policyReference: rule.policyReference,
        suggestedReplacement: findBuiltinReplacement(m[0]),
      });
    }
  }

  // 초·중·고 학교급 및 영역별 특화 기재요령 규칙
  if (policyOptions.schoolLevel || policyOptions.sectionId) {
    const level = policyOptions.schoolLevel ?? 'HIGH';
    const section = policyOptions.sectionId ?? 'SUBJECT_DETAIL';

    for (const rule of SECTION_POLICY_RULES) {
      if (!rule.schoolLevels.includes(level) || !rule.sections.includes(section)) {
        continue;
      }
      const flags = rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`;
      const regex = new RegExp(rule.pattern.source, flags);
      let m: RegExpExecArray | null;
      while ((m = regex.exec(text)) !== null) {
        if (!m[0]) {
          regex.lastIndex += 1;
          continue;
        }
        const start = m.index;
        const end = m.index + m[0].length;
        if (isCustomAllowed(m[0], start, end)) continue;

        seq += 1;
        matches.push({
          id: `policy-${rule.id}-${seq}`,
          category: 'SECTION_POLICY',
          categoryLabel: FORBIDDEN_CATEGORY_LABELS.SECTION_POLICY,
          severity: rule.severity,
          matchedText: m[0],
          start,
          end,
          reason: rule.reason,
          policyReference: rule.policyReference,
          suggestedReplacement: rule.suggestedReplacement ?? findBuiltinReplacement(m[0]),
        });
      }
    }
  }

  for (const custom of customTerms) {
    if (custom.kind === 'ALLOWLIST' || custom.kind === 'COMMON_ACTIVITY') continue;
    const kw = custom.keyword.trim();
    if (!kw) continue;
    const regex = new RegExp(escapeRegExp(kw), 'gi');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (!m[0]) {
        regex.lastIndex += 1;
        continue;
      }
      seq += 1;
      matches.push({
        id: `custom-${custom.id}-${seq}`,
        category: 'CUSTOM_RULE',
        categoryLabel: FORBIDDEN_CATEGORY_LABELS.CUSTOM_RULE,
        severity: 'CRITICAL',
        matchedText: m[0],
        start: m.index,
        end: m.index + m[0].length,
        reason: custom.reason || `교내 커스텀 금지어("${kw}")가 포함되어 있습니다.`,
        policyReference: '교내 자체 생기부 기재 점검 기준',
        suggestedReplacement: custom.replacement?.trim() || undefined,
      });
    }
  }

  // 시작 위치 기준 정렬 후 동일 범위 중복 제거
  matches.sort((a, b) => a.start - b.start || b.end - a.end);
  const deduped: RegexMatch[] = [];
  for (const item of matches) {
    const overlap = deduped.some(
      (prev) => prev.start <= item.start && prev.end >= item.end
    );
    if (!overlap) {
      deduped.push(item);
    }
  }
  return deduped;
}

export function findEndingViolations(
  text: string,
  endingPolicy: EndingPolicy = 'NOMINAL_ONLY'
): EndingViolation[] {
  const spans = splitSentencesWithOffsets(text);
  const violations: EndingViolation[] = [];
  let seq = 0;

  // 초등학교 등 유연 문체(FLEXIBLE) 모드:
  // 정중체(~합니다./~습니다./~입니다.) 또는 명사형(~함./~임.) 일관 사용은 허용하되,
  // 마침표 누락, 느낌표/물음표, 그리고 한 학생 본문 내 문체 혼용(~함. + ~합니다.)만 지적합니다.
  if (endingPolicy === 'FLEXIBLE') {
    let nominalCount = 0;
    let politeCount = 0;
    const styles: Array<'NOMINAL' | 'POLITE' | 'PLAIN' | 'OTHER'> = [];

    for (const span of spans) {
      const sentence = span.text.trim();
      if (sentence.length < 3) {
        styles.push('OTHER');
        continue;
      }
      if (!sentence.endsWith('.')) {
        styles.push('OTHER');
        seq += 1;
        const isExclOrQuest = /[!?]$/.test(sentence);
        violations.push({
          id: `ending-${seq}`,
          sentence,
          start: span.start,
          end: span.end,
          matchedEnding: sentence.slice(-6),
          reason: isExclOrQuest
            ? '생기부 본문에는 느낌표(!)나 물음표(?) 대신 마침표(.)로 문장을 마무리하세요.'
            : '문장 끝 마침표(.)가 누락되었습니다.',
        });
        continue;
      }

      if (isStandardNominalEnding(sentence)) {
        nominalCount += 1;
        styles.push('NOMINAL');
      } else if (/(?:합니다|습니다|입니다|됩니다|보입니다|기대됩니다|드러냅니다)\.$/.test(sentence)) {
        politeCount += 1;
        styles.push('POLITE');
      } else if (/(?:했다|한다|하였다|이다|였다|보였다|보인다|드러냈다|나타냈다)\.$/.test(sentence)) {
        styles.push('PLAIN');
      } else {
        styles.push('OTHER');
      }
    }

    // 명사형과 정중체/평서체가 혼용된 경우 소수 문체 문장 지적
    const hasMixedStyles = nominalCount > 0 && politeCount > 0;
    const dominantStyle = nominalCount >= politeCount ? 'NOMINAL' : 'POLITE';

    spans.forEach((span, idx) => {
      const sentence = span.text.trim();
      if (sentence.length < 3 || !sentence.endsWith('.')) return;
      const st = styles[idx];
      if (st === 'PLAIN') {
        seq += 1;
        violations.push({
          id: `ending-${seq}`,
          sentence,
          start: span.start,
          end: span.end,
          matchedEnding: sentence.slice(-5),
          reason:
            '반말 평서형 어미(~했다./~한다.)보다 명사형(~함.) 또는 정중체(~합니다.)로 일관되게 서술하는 것을 권장합니다.',
        });
      } else if (hasMixedStyles && st !== dominantStyle && (st === 'NOMINAL' || st === 'POLITE')) {
        seq += 1;
        violations.push({
          id: `ending-${seq}`,
          sentence,
          start: span.start,
          end: span.end,
          matchedEnding: sentence.slice(-5),
          reason: `한 학생의 본문 내에서 명사형(~함.)과 정중체(~합니다.) 문체가 혼용되었습니다. ${
            dominantStyle === 'NOMINAL' ? '명사형(~함.)' : '정중체(~합니다.)'
          }으로 통일하세요.`,
        });
      }
    });

    return violations;
  }

  for (const span of spans) {
    const sentence = span.text.trim();
    if (sentence.length < 3) continue;

    // 1) 명시적 비표준 서술어 어미(~했다., ~합니다., ~했어요. 등)
    const nonStdMatch = sentence.match(NON_STANDARD_ENDING_PATTERN);
    if (nonStdMatch) {
      seq += 1;
      violations.push({
        id: `ending-${seq}`,
        sentence,
        start: span.start,
        end: span.end,
        matchedEnding: nonStdMatch[0],
        reason: `서술형 어미("${nonStdMatch[0]}")가 사용되었습니다. 생기부 표준 명사형 종결어미(~함., ~임., ~음.)로 통일하세요.`,
      });
      continue;
    }

    // 2) 마침표 누락 또는 느낌표/물음표 종결
    if (!sentence.endsWith('.')) {
      seq += 1;
      const tail = sentence.slice(-6);
      const isExclOrQuest = /[!?]$/.test(sentence);
      violations.push({
        id: `ending-${seq}`,
        sentence,
        start: span.start,
        end: span.end,
        matchedEnding: tail,
        reason: isExclOrQuest
          ? '생기부 본문에는 느낌표(!)나 물음표(?) 대신 마침표(.)와 명사형 종결어미를 사용해야 합니다.'
          : '문장 끝 마침표(.)가 누락되었거나 종결 어미가 완성되지 않았습니다.',
      });
      continue;
    }

    // 3) 마침표로 끝나지만 명사형(ㅁ받침) 종결어미가 아닌 일반 평서형(~다., ~요., ~네. 등)
    if (!isStandardNominalEnding(sentence)) {
      const beforeDot = sentence.slice(0, -1).trim();
      const tailChar = beforeDot.slice(-1);
      // 괄호나 따옴표로 닫힌 경우 내부 마지막 글자 확인
      const strippedTail = beforeDot.replace(/[)"'”’\]」』]+$/, '');
      if (strippedTail && isStandardNominalEnding(`${strippedTail}.`)) {
        continue;
      }

      if (/[다요네지까군]$/.test(tailChar) || /[가-힣]$/.test(tailChar)) {
        seq += 1;
        violations.push({
          id: `ending-${seq}`,
          sentence,
          start: span.start,
          end: span.end,
          matchedEnding: sentence.slice(-5),
          reason: `표준 명사형 종결어미(~함., ~임., ~음., ~보임., ~드러냄.)가 아닌 종결 표현("${sentence.slice(-5)}")입니다.`,
        });
      }
    }
  }

  return violations;
}

export function findSpecialCharIssues(text: string): SpecialCharIssue[] {
  const issues: SpecialCharIssue[] = [];
  let seq = 0;

  // 1) 4바이트 이모지 및 확장 유니코드
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)!;
    const step = cp > 0xffff ? 2 : 1;
    if (cp > 0xffff) {
      seq += 1;
      issues.push({
        id: `special-emoji-${seq}`,
        kind: 'EMOJI',
        matchedText: text.slice(i, i + step),
        start: i,
        end: i + step,
        reason: '4바이트 이모지/확장 유니코드는 NEIS 입력 시 깨지거나 기재 부적합 기호로 지적됩니다.',
      });
    }
    i += step;
  }

  // 2) 비표준 장식 특수기호
  const decoRegex = new RegExp(DECORATIVE_SYMBOL_PATTERN.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = decoRegex.exec(text)) !== null) {
    seq += 1;
    issues.push({
      id: `special-deco-${seq}`,
      kind: 'DECORATIVE_SYMBOL',
      matchedText: m[0],
      start: m.index,
      end: m.index + m[0].length,
      reason: `비표준 특수기호("${m[0]}")는 공식 생기부 문체에 부적합합니다.`,
    });
  }

  // 3) 연속 공백
  const spaceRegex = / {2,}/g;
  while ((m = spaceRegex.exec(text)) !== null) {
    seq += 1;
    issues.push({
      id: `special-space-${seq}`,
      kind: 'DOUBLE_SPACE',
      matchedText: m[0],
      start: m.index,
      end: m.index + m[0].length,
      reason: `연속 공백(${m[0].length}칸)이 불필요한 NEIS 바이트를 차지합니다.`,
    });
  }

  // 4) 괄호 짝 불일치 검사
  const pairs: Array<[string, string]> = [
    ['(', ')'],
    ['[', ']'],
    ['「', '」'],
    ['『', '』'],
  ];

  for (const [openCh, closeCh] of pairs) {
    const stack: number[] = [];
    for (let i = 0; i < text.length; i += 1) {
      if (text[i] === openCh) {
        stack.push(i);
      } else if (text[i] === closeCh) {
        if (stack.length === 0) {
          seq += 1;
          issues.push({
            id: `special-bracket-${seq}`,
            kind: 'BRACKET_MISMATCH',
            matchedText: closeCh,
            start: i,
            end: i + 1,
            reason: `여는 괄호("${openCh}") 없이 닫는 괄호("${closeCh}")가 사용되었습니다.`,
          });
        } else {
          stack.pop();
        }
      }
    }
    for (const unmatchedIdx of stack) {
      seq += 1;
      issues.push({
        id: `special-bracket-${seq}`,
        kind: 'BRACKET_MISMATCH',
        matchedText: openCh,
        start: unmatchedIdx,
        end: unmatchedIdx + 1,
        reason: `여는 괄호("${openCh}")에 대응하는 닫는 괄호("${closeCh}")가 누락되었습니다.`,
      });
    }
  }

  issues.sort((a, b) => a.start - b.start);
  return issues;
}

/**
 * 오프라인 단독 모드용 로컬 형식·어미 자동 정리 도우미 (원문 사실 변경 없음)
 */
export function buildLocalFormatFix(text: string): {
  suggestedText: string;
  changeSummary: string[];
} {
  let next = text;
  const changes: string[] = [];

  // 1) 4바이트 이모지 제거
  const withoutEmoji = Array.from(next)
    .filter((ch) => (ch.codePointAt(0) ?? 0) <= 0xffff)
    .join('');
  if (withoutEmoji !== next) {
    next = withoutEmoji;
    changes.push('NEIS 비호환 4바이트 이모지 제거');
  }

  // 2) 장식 특수기호 제거
  const withoutDeco = next.replace(new RegExp(DECORATIVE_SYMBOL_PATTERN.source, 'g'), '');
  if (withoutDeco !== next) {
    next = withoutDeco;
    changes.push('비표준 장식 특수기호(★, ♥, ^^ 등) 제거');
  }

  // 3) 흔한 서술형 어미를 표준 명사형 어미로 변환
  const endingReplacements: Array<[RegExp, string]> = [
    [/참여했다\./g, '참여함.'],
    [/발표했다\./g, '발표함.'],
    [/작성했다\./g, '작성함.'],
    [/제시했다\./g, '제시함.'],
    [/성장했다\./g, '성장함.'],
    [/노력했다\./g, '노력함.'],
    [/향상되었다\./g, '향상됨.'],
    [/보여주었다\./g, '보여줌.'],
    [/보여준다\./g, '보여줌.'],
    [/드러냈다\./g, '드러냄.'],
    [/드러낸다\./g, '드러냄.'],
    [/나타냈다\./g, '나타냄.'],
    [/나타낸다\./g, '나타냄.'],
    [/돋보였다\./g, '돋보임.'],
    [/돋보인다\./g, '돋보임.'],
    [/보였다\./g, '보임.'],
    [/보인다\./g, '보임.'],
    [/보입니다\./g, '보임.'],
    [/기대된다\./g, '기대됨.'],
    [/기대됩니다\./g, '기대됨.'],
    [/평가된다\./g, '평가됨.'],
    [/판단된다\./g, '판단됨.'],
    [/이끌었다\./g, '이끌어냄.'],
    [/갖추었다\./g, '갖춤.'],
    [/이루었다\./g, '이룸.'],
    [/키웠다\./g, '키움.'],
    [/높였다\./g, '높임.'],
    [/넓혔다\./g, '넓힘.'],
    [/하였습니다\./g, '함.'],
    [/했습니다\./g, '함.'],
    [/합니다\./g, '함.'],
    [/했어요\./g, '함.'],
    [/하였다\./g, '함.'],
    [/했다\./g, '함.'],
    [/한다\./g, '함.'],
    [/입니다\./g, '임.'],
    [/이다\./g, '임.'],
    [/였다\./g, '이었음.'],
    [/이었다\./g, '이었음.'],
  ];

  let endingChanged = false;
  for (const [pattern, replacement] of endingReplacements) {
    if (pattern.test(next)) {
      next = next.replace(pattern, replacement);
      endingChanged = true;
    }
  }
  if (endingChanged) {
    changes.push('서술형 어미(~했다., ~합니다. 등)를 표준 명사형 어미(~함., ~임., ~보임.)로 통일');
  }

  // 3.5) 명확한 단골 맞춤법 오타 자동 보정 (역활→역할, 최대값→최댓값 등)
  const typoFixed = applyAutoFixableTypos(next);
  if (typoFixed.fixedCount > 0) {
    next = typoFixed.text;
    changes.push(`명확한 단골 맞춤법·표준어 오타 ${typoFixed.fixedCount}건 교정`);
  }

  // 4) 연속 공백 및 앞뒤 여백 정리
  const collapsed = next
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +\./g, '.')
    .trim();
  if (collapsed !== next) {
    next = collapsed;
    changes.push('불필요한 연속 공백 정리로 NEIS 바이트 절감');
  }

  // 5) 마지막 마침표 보정
  if (next && !/[.]$/.test(next)) {
    const cleanedEnd = next.replace(/[!?]+$/, '');
    next = `${cleanedEnd}.`;
    changes.push('문장 끝 마침표(.) 보완');
  }

  if (changes.length === 0) {
    changes.push('로컬 형식·어미 규칙상 추가 자동 수정 항목이 없습니다.');
  }

  return {
    suggestedText: next,
    changeSummary: changes,
  };
}
