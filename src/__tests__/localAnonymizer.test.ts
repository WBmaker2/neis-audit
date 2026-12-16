import { describe, expect, it } from 'vitest';
import { SAMPLE_30_STUDENTS } from '../constants/sampleDataset';
import {
  PiiLeakError,
  anonymizeImportedRows,
  assertNoPiiInPayload,
  maskTextForAi,
} from '../services/local/localAnonymizer';

describe('localAnonymizer (Zero-PII 로컬 익명화 게이트)', () => {
  it('30명 CSV의 실명·학번 및 본문 속 "김민수 학생은" 문자열이 API 페이로드에서 100% 제거·치환된다', () => {
    const { records, rosterMap } = anonymizeImportedRows(SAMPLE_30_STUDENTS, 1500);

    expect(records).toHaveLength(30);
    expect(Object.keys(rosterMap)).toHaveLength(30);

    // 학생 01 본문 속 "김민수 학생은" 마스킹 확인
    expect(records[0].originalText).toContain('김민수 학생은');
    expect(records[0].maskedForAiText).not.toContain('김민수');
    expect(records[0].maskedForAiText).toContain('[학생] 학생은');
    expect(records[0].maskedNameCount).toBeGreaterThanOrEqual(1);

    // 전체 AI 전송 페이로드 직렬화 시 30명 실명·학번 0건 단언
    const payload = JSON.stringify(
      records.map((r) => ({ anonId: r.anonId, text: r.maskedForAiText }))
    );

    expect(() => assertNoPiiInPayload(payload, rosterMap)).not.toThrow();

    for (const entry of Object.values(rosterMap)) {
      expect(payload).not.toContain(entry.studentName);
      expect(payload).not.toContain(entry.studentId);
    }
  });

  it('실명이나 학번이 페이로드에 1건이라도 남아 있으면 assertNoPiiInPayload가 PiiLeakError를 던져 전송을 차단한다', () => {
    const { rosterMap } = anonymizeImportedRows(SAMPLE_30_STUDENTS.slice(0, 5), 1500);

    expect(() =>
      assertNoPiiInPayload('{"anonId":"학생 01","text":"이서연 학생의 탐구"}', rosterMap)
    ).toThrow(PiiLeakError);

    expect(() =>
      assertNoPiiInPayload('{"anonId":"학생 01","text":"학번 20302 기록"}', rosterMap)
    ).toThrow(PiiLeakError);
  });

  it('본문에 포함된 주민등록번호 및 휴대전화번호 패턴도 자동으로 마스킹한다', () => {
    const { rosterMap } = anonymizeImportedRows(SAMPLE_30_STUDENTS.slice(0, 2), 1500);
    const { maskedText, maskedCount } = maskTextForAi(
      '김민수(010-1234-5678, 080101-3123456) 학생과 이서연이 함께 탐구함.',
      rosterMap
    );

    expect(maskedText).not.toContain('김민수');
    expect(maskedText).not.toContain('이서연');
    expect(maskedText).not.toContain('010-1234-5678');
    expect(maskedText).not.toContain('080101-3123456');
    expect(maskedCount).toBe(4);
  });

  it('일반명사형 2자 실명("지원", "민주")은 일반 문맥을 훼손하지 않고 호칭·조사 문맥에서만 치환하며, 이메일·생년월일·학교명도 마스킹한다', () => {
    const { rosterMap } = anonymizeImportedRows(
      [
        { studentName: '지원', studentId: '10101', draftText: '초안' },
        { studentName: '민주', studentId: '10102', draftText: '초안' },
      ],
      1500
    );

    const sample =
      '지원 학생은 진로 지원 프로그램과 민주 시민 토론에 참여함. 민주가 한국중학교(2011.04.12, test@school.kr) 활동 소감을 발표함.';
    const { maskedText, maskedCount } = maskTextForAi(sample, rosterMap, {
      schoolName: '한국중학교',
    });

    expect(maskedText).toContain('[학생] 학생은');
    expect(maskedText).toContain('진로 지원 프로그램');
    expect(maskedText).toContain('민주 시민 토론');
    expect(maskedText).toContain('[학생]가');
    expect(maskedText).toContain('[학교]');
    expect(maskedText).toContain('[생년월일]');
    expect(maskedText).toContain('[이메일]');
    expect(maskedCount).toBe(5);
    expect(() => assertNoPiiInPayload(maskedText, rosterMap, { schoolName: '한국중학교' })).not.toThrow();
  });
});
