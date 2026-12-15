import { describe, expect, it } from 'vitest';
import {
  buildLocalFormatFix,
  runLocalAudit,
} from '../services/local/forbiddenRuleEngine';
import { SAMPLE_30_STUDENTS } from '../constants/sampleDataset';

describe('forbiddenRuleEngine (1차 금지어·어미·특수문자 감사 엔진)', () => {
  it('공인어학시험(TOEIC), 특정 대학(S대 연구실), 소논문, 특허 출원, 전교 1등, 교외 올림피아드를 모두 탐지한다', () => {
    const cases = [
      { text: 'TOEIC 920점 수준의 독해력을 보임.', expectedCategory: 'LANGUAGE_TEST' },
      { text: 'S대 연구실 멘토링 캠프에 참여함.', expectedCategory: 'UNIVERSITY_BRAND' },
      { text: '대기오염 분석 소논문을 작성함.', expectedCategory: 'RANK_PAPER_PATENT' },
      { text: '간이 측정 장치로 특허 출원을 진행함.', expectedCategory: 'RANK_PAPER_PATENT' },
      { text: '지필평가에서 전교 1등의 성적을 거둠.', expectedCategory: 'RANK_PAPER_PATENT' },
      { text: '전국대회 수학 올림피아드 기출 유형을 분석함.', expectedCategory: 'EXTERNAL_AWARD' },
    ];

    for (const c of cases) {
      const result = runLocalAudit(c.text, 1500);
      expect(result.regexMatches.length).toBeGreaterThan(0);
      expect(result.regexMatches.some((m) => m.category === c.expectedCategory)).toBe(true);
    }
  });

  it('서술형 어미 혼용(~했다., ~합니다., ~했어요.)과 마침표 누락, 비표준 특수문자(★, 연속 공백, 괄호 불일치)를 정확히 탐지한다', () => {
    const text =
      '삼각함수 풀이 전략을 스스로 찾아냈다. 모둠 토론에서 대안을 제시합니다. 질문이 활발함★  (괄호 미닫힘';
    const result = runLocalAudit(text, 1500);

    expect(result.endingViolations.length).toBeGreaterThanOrEqual(3);
    expect(result.specialCharIssues.some((s) => s.kind === 'DECORATIVE_SYMBOL')).toBe(true);
    expect(result.specialCharIssues.some((s) => s.kind === 'DOUBLE_SPACE')).toBe(true);
    expect(result.specialCharIssues.some((s) => s.kind === 'BRACKET_MISMATCH')).toBe(true);
  });

  it('표준 명사형 어미(~함., ~보임., ~드러냄., ~기대됨.)로 끝나는 정상 문장은 어미 위반으로 오탐하지 않는다', () => {
    const cleanText =
      '지수함수와 로그함수의 성질을 실생활 금융 이자 계산에 적용하여 탐구함. 모둠 활동에서 친구들의 질문을 경청하며 풀이 과정을 체계적으로 안내하는 모습이 돋보임. 향후 심화 학습에서도 우수한 성장이 기대됨.';
    const result = runLocalAudit(cleanText, 1500);

    expect(result.regexMatches).toHaveLength(0);
    expect(result.endingViolations).toHaveLength(0);
    expect(result.specialCharIssues).toHaveLength(0);
  });

  it('교내 커스텀 금지어 사전을 병합하여 탐지한다', () => {
    const text = '방학 중 강남구청 영재캠프 프로그램에 참여하여 탐구함.';
    const result = runLocalAudit(text, 1500, [
      {
        id: 'c1',
        keyword: '강남구청 영재캠프',
        reason: '교외 지자체 캠프 기재 제한',
        createdAt: '2026-12-16T00:00:00Z',
      },
    ]);
    expect(result.regexMatches.some((m) => m.category === 'CUSTOM_RULE')).toBe(true);
  });

  it('로컬 형식·어미 자동 정리(buildLocalFormatFix)가 서술형 어미와 특수기호를 원문 사실 왜곡 없이 정돈한다', () => {
    const dirty = '문제 해결 전략을 스스로 찾아냈다. 모둠에서 대안을  제시합니다. 참여도가 매우 높음★';
    const fixed = buildLocalFormatFix(dirty);
    expect(fixed.suggestedText).not.toContain('★');
    expect(fixed.suggestedText).not.toContain('  ');
    expect(fixed.suggestedText).toContain('제시함.');
    expect(fixed.suggestedText.endsWith('.')).toBe(true);
  });

  it('30명 내장 검증 샘플에서 1차 로컬 규칙 대상 위반(어학·대학·소논문·특허·석차·바이트초과·어미)이 누락 없이 탐지된다', () => {
    const audits = SAMPLE_30_STUDENTS.map((s) => runLocalAudit(s.draftText, 1500));
    // 학생 01 TOEIC, 학생 03 S대 연구실, 학생 04 소논문, 학생 05 특허 출원, 학생 06 전교 1등, 학생 07 바이트 초과, 학생 09 어미·★
    expect(audits[0].regexMatches.some((m) => m.category === 'LANGUAGE_TEST')).toBe(true);
    expect(audits[2].regexMatches.some((m) => m.category === 'UNIVERSITY_BRAND')).toBe(true);
    expect(audits[3].regexMatches.some((m) => m.category === 'RANK_PAPER_PATENT')).toBe(true);
    expect(audits[4].regexMatches.some((m) => m.category === 'RANK_PAPER_PATENT')).toBe(true);
    expect(audits[5].regexMatches.some((m) => m.category === 'RANK_PAPER_PATENT')).toBe(true);
    expect(audits[6].overByteAmount).toBeGreaterThan(0);
    expect(audits[8].endingViolations.length).toBeGreaterThan(0);
    expect(audits[8].specialCharIssues.some((s) => s.kind === 'DECORATIVE_SYMBOL')).toBe(true);
  });
});
