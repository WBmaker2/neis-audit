import { describe, expect, it } from 'vitest';
import {
  buildLocalFormatFix,
  runLocalAudit,
} from '../services/local/forbiddenRuleEngine';

describe('Allowlist 문맥 완화, 단골 맞춤법 사전 & 로컬 품질 휴리스틱', () => {
  it('"교내 수학 올림피아드"와 "구글 스프레드시트"는 CRITICAL이 아닌 WARNING(문맥 확인)으로 하향한다', () => {
    const text =
      '교내 수학 올림피아드에 참여해 도형 문제를 탐구하였으며 구글 스프레드시트로 실험 데이터를 정리함.';
    const res = runLocalAudit(text, 1500);

    expect(res.regexMatches.length).toBeGreaterThanOrEqual(2);
    for (const m of res.regexMatches) {
      expect(m.severity).toBe('WARNING');
    }

    // 반면 일반 교외 올림피아드와 TOEIC은 CRITICAL 유지
    const hard = runLocalAudit('전국대회 올림피아드에서 수상하고 TOEIC 900점을 기록함.', 1500);
    expect(hard.regexMatches.every((m) => m.severity === 'CRITICAL')).toBe(true);
  });

  it('단골 생기부 맞춤법·외래어 오타(역활, 최대값, 갯수, 컨텐츠, 금새)를 탐지하고 로컬 정리로 자동 교정한다', () => {
    const text =
      '모둠에서 서기 역활을 맡아 함수의 최대값과 갯수를 금새 계산하고 발표 컨텐츠를 제작함.';
    const res = runLocalAudit(text, 1500);

    const matched = res.typoIssues.map((t) => t.matchedText);
    expect(matched).toContain('역활');
    expect(matched).toContain('최대값');
    expect(matched).toContain('갯수');
    expect(matched).toContain('금새');
    expect(matched).toContain('컨텐츠');

    const fixed = buildLocalFormatFix(text);
    expect(fixed.suggestedText).toContain('역할');
    expect(fixed.suggestedText).toContain('최댓값');
    expect(fixed.suggestedText).toContain('개수');
    expect(fixed.suggestedText).toContain('금세');
    expect(fixed.suggestedText).toContain('콘텐츠');
  });

  it('분량 과소(160B 미만), 추상어 과다, 동일 어미 5회 연속 반복을 정확히 진단한다', () => {
    // 1) 과소 기재 + 추상어 과다
    const shortAbstract = '매우 성실하고 열심히 노력함. 우수하고 뛰어난 태도가 훌륭함.';
    const res1 = runLocalAudit(shortAbstract, 1500, [], 450);
    expect(res1.qualityIssues.some((q) => q.kind === 'UNDER_LENGTH')).toBe(true);
    expect(res1.qualityIssues.some((q) => q.kind === 'ABSTRACT_OVERUSE')).toBe(true);

    // 2) 동일 어미("~함.") 5회 연속 반복
    const repetitive =
      '지수함수를 탐구함. 로그함수를 분석함. 그래프를 작성함. 보고서를 제출함. 발표를 진행함.';
    const res2 = runLocalAudit(repetitive, 1500, [], 200);
    expect(res2.qualityIssues.some((q) => q.kind === 'REPETITIVE_ENDING')).toBe(true);
  });
});
