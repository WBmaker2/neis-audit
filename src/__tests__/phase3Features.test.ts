import { describe, expect, it } from 'vitest';
import {
  computeDatasetFingerprint,
  computeTextHash,
  estimateAiAuditCost,
} from '../services/gemini/auditBatchQueue';
import { compareCrossSectionRecords } from '../services/local/crossSectionOverlap';
import { anonymizeImportedRows } from '../services/local/localAnonymizer';
import { evaluateRewriteIntegrity } from '../services/local/rewriteIntegrityGuard';

describe('Phase 3: 사실 무결성 검산기 · 증분 해시/비용 추정 · 영역 간 이중 기재', () => {
  it('AI 수정안에 원문에 없던 새 숫자·도서명·영문 약어나 잔존 금지어가 있으면 경고한다', () => {
    const orig =
      '수학 수업에서 지수함수의 실생활 활용 사례를 조사하고 모둠 발표를 통해 원리를 설명함.';
    const hallucinated =
      '수학 수업에서 『코스모스』를 읽고 95% 정확도의 AI 모델로 지수함수를 분석하여 TOEIC 점수 향상에 기여함.';

    const report = evaluateRewriteIntegrity(orig, hallucinated, 1500, {
      rewriteMode: 'MINIMAL_FIX',
    });

    expect(report.passed).toBe(false);
    expect(report.remainingForbiddenCount).toBeGreaterThanOrEqual(1);
    expect(report.addedEntities).toContain('『코스모스』');
    expect(report.addedEntities).toContain('95%');
    expect(report.addedEntities).toContain('AI');

    const clean =
      '수학 수업에서 지수함수의 실생활 활용 사례를 조사하고 모둠 발표를 통해 원리를 명확히 설명함.';
    const cleanReport = evaluateRewriteIntegrity(orig, clean, 1500, {
      rewriteMode: 'MINIMAL_FIX',
    });
    expect(cleanReport.passed).toBe(true);
  });

  it('데이터셋 지문·텍스트 해시 변경 감지 및 AI 배치 비용 추정이 결정론적으로 동작한다', () => {
    const { records } = anonymizeImportedRows(
      [
        { studentName: '김하나', draftText: '확률과 통계 단원에서 조건부 확률을 탐구함.' },
        { studentName: '이둘', draftText: '기하 단원에서 공간좌표 모델을 제작함.' },
      ],
      1500
    );

    const fp1 = computeDatasetFingerprint(records);
    const fp2 = computeDatasetFingerprint(records);
    expect(fp1).toBe(fp2);

    expect(computeTextHash('원문 A')).not.toBe(computeTextHash('수정본 A'));

    const est = estimateAiAuditCost(records);
    expect(est.studentCount).toBe(2);
    expect(est.batchCount).toBe(1);
    expect(est.estimatedInputTokens).toBeGreaterThan(0);
    expect(est.estimatedCostKrw).toBeGreaterThanOrEqual(1);
  });

  it('동일 학생의 교과 세특과 동아리 기록 간 이중 기재(문장 중복)를 로컬에서 적발한다', () => {
    const { records, rosterMap } = anonymizeImportedRows(
      [
        {
          studentId: '20301',
          studentName: '김민수',
          draftText:
            '미세먼지 농도와 호흡기 질환 발생률의 상관관계를 공공 데이터로 분석하여 그래프를 시각화하고 정책 대안을 발표함.',
        },
        {
          studentId: '20302',
          studentName: '이서연',
          draftText: '함수 극한의 성질을 그래프와 표로 비교하여 정리함.',
        },
      ],
      1500
    );

    const clubRows = [
      {
        studentId: '20301',
        studentName: '김민수',
        draftText:
          '환경 동아리에서 미세먼지 농도와 호흡기 질환 발생률의 상관관계를 공공 데이터로 분석하여 그래프를 시각화하고 정책 대안을 발표함.',
      },
      {
        studentId: '20302',
        studentName: '이서연',
        draftText: '밴드 동아리에서 합주 연습 일정을 조율하고 교내 축제 공연을 완주함.',
      },
    ];

    const summary = compareCrossSectionRecords(records, rosterMap, clubRows, '동아리.xlsx');
    expect(summary.matchedStudents).toBe(2);
    expect(summary.flaggedItems).toHaveLength(1);
    expect(summary.flaggedItems[0].anonId).toBe('학생 01');
    expect(summary.flaggedItems[0].matchedBy).toBe('STUDENT_ID');
  });
});
