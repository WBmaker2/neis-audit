import type { QualityHeuristicIssue } from '../../types/neisAudit';
import { splitSentencesWithOffsets } from './forbiddenRuleEngine';

const ABSTRACT_WORDS = [
  '성실함',
  '성실한',
  '성실히',
  '열심히',
  '우수함',
  '우수한',
  '뛰어남',
  '뛰어난',
  '탁월함',
  '탁월한',
  '훌륭함',
  '훌륭한',
  '적극적',
  '모범적',
  '긍정적',
  '성실하게',
  '노력함',
];

const CONCRETE_ACTION_VERBS = [
  '탐구',
  '분석',
  '설계',
  '발표',
  '실험',
  '비교',
  '작성',
  '증명',
  '제작',
  '토론',
  '검증',
  '시각화',
  '조사',
  '모델링',
  '구현',
  '실측',
  '추론',
  '도출',
  '적용',
  '정리',
  '출제',
];

export interface QualityHeuristicOptions {
  classMedianBytes?: number;
}

/**
 * 100% 로컬 생기부 교육적 완성도 휴리스틱 진단 (API 호출 0회)
 * 1) 과소 기재 / 학급 평균 대비 분량 불균형
 * 2) 구체적 활동 근거 없이 추상적 칭찬 수식어만 과다 사용
 * 3) 동일 종결어미("~함.") 5문장 이상 연속 단조 반복
 */
export function evaluateQualityHeuristics(
  text: string,
  totalBytes: number,
  options: QualityHeuristicOptions = {}
): QualityHeuristicIssue[] {
  const issues: QualityHeuristicIssue[] = [];
  const trimmed = text.trim();
  if (!trimmed) return issues;

  // 1) 과소 기재 / 분량 불균형
  const median = options.classMedianBytes ?? 0;
  const isTooShortAbsolute = totalBytes < 160;
  const isTooShortRelative = median >= 380 && totalBytes < Math.floor(median * 0.48);

  if (isTooShortAbsolute || isTooShortRelative) {
    issues.push({
      id: 'quality-under-length',
      kind: 'UNDER_LENGTH',
      title: '분량 과소 / 학급 대비 불균형',
      reason: isTooShortRelative
        ? `현재 ${totalBytes}B로 학급 중앙값(${median}B)의 절반 미만입니다. 학생의 구체적 학습 과정과 성장 근거를 보강하는 것을 권장합니다.`
        : `현재 ${totalBytes}B로 기록 분량이 매우 짧습니다(권장 최소 180B 이상). 관찰 근거를 1~2문장 보강하세요.`,
    });
  }

  // 2) 추상어 과다 / 구체적 활동 동사 부족
  let abstractHits = 0;
  for (const w of ABSTRACT_WORDS) {
    const matches = trimmed.match(new RegExp(w, 'g'));
    if (matches) abstractHits += matches.length;
  }

  let concreteHits = 0;
  for (const v of CONCRETE_ACTION_VERBS) {
    if (trimmed.includes(v)) concreteHits += 1;
  }

  if (abstractHits >= 3 && concreteHits <= 1) {
    issues.push({
      id: 'quality-abstract-overuse',
      kind: 'ABSTRACT_OVERUSE',
      title: '관찰 근거 부족 (추상적 수식어 과다)',
      reason: `"성실함·우수함·열심히" 등 추상 평가어가 ${abstractHits}회 반복된 반면 구체적 탐구·활동 서술이 부족합니다. 어떤 활동에서 어떤 역량을 보였는지 사실 근거를 추가하세요.`,
    });
  }

  // 3) 동일 종결어미("~함.") 5문장 연속 반복
  const sentences = splitSentencesWithOffsets(trimmed);
  if (sentences.length >= 5) {
    let maxStreak = 1;
    let currentStreak = 1;
    let streakEnding = '';
    let prevEnding = getLastTwoChars(sentences[0].text);

    for (let i = 1; i < sentences.length; i += 1) {
      const currEnding = getLastTwoChars(sentences[i].text);
      if (currEnding && currEnding === prevEnding) {
        currentStreak += 1;
        if (currentStreak > maxStreak) {
          maxStreak = currentStreak;
          streakEnding = currEnding;
        }
      } else {
        currentStreak = 1;
        prevEnding = currEnding;
      }
    }

    if (maxStreak >= 5) {
      issues.push({
        id: 'quality-repetitive-ending',
        kind: 'REPETITIVE_ENDING',
        title: `동일 종결어미("${streakEnding}") ${maxStreak}회 연속 반복`,
        reason: `문장 끝이 "${streakEnding}"으로 ${maxStreak}회 연속 반복되어 문체가 단조롭습니다. "~보임.", "~드러냄.", "~돋보임.", "~갖춤." 등으로 자연스럽게 변주하세요.`,
      });
    }
  }

  return issues;
}

function getLastTwoChars(sentence: string): string {
  const s = sentence.trim();
  return s.length >= 2 ? s.slice(-2) : s;
}
