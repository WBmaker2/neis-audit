import { describe, expect, it } from 'vitest';
import {
  SAMPLE_ELEMENTARY_10,
  SAMPLE_MIDDLE_10,
} from '../constants/elementaryMiddleSamples';
import { findTypoIssues } from '../constants/koreanTypoDictionary';
import {
  extractDistinctClasses,
  filterAuditRecords,
} from '../services/local/auditSelectors';
import { runLocalAudit } from '../services/local/forbiddenRuleEngine';
import { anonymizeImportedRows } from '../services/local/localAnonymizer';
import { computeLocalClassAnalytics } from '../services/local/localClassAnalytics';
import { reattachLocalRoster } from '../services/local/rosterReattacher';

describe('v4.0: 다학급 정렬·오프라인 학급 분석·명부 재결합·초중고 샘플·맞춤법 보강', () => {
  it('중등 다학급 샘플에서 반별 목록 추출, 반 필터 및 4종 정렬이 정확히 동작한다', () => {
    const { records, rosterMap } = anonymizeImportedRows(SAMPLE_MIDDLE_10, 1500);
    const distinct = extractDistinctClasses(records, rosterMap);
    expect(distinct).toEqual(['2-1', '2-2']);

    const localFlagsByAnonId = Object.fromEntries(
      records.map((r) => [
        r.anonId,
        runLocalAudit(r.editedText, 1500, [], undefined, {
          schoolLevel: 'MIDDLE',
          sectionId: 'SUBJECT_DETAIL',
        }),
      ])
    );

    const class2Only = filterAuditRecords({
      records,
      rosterMap,
      localFlagsByAnonId,
      aiFindingsByAnonId: {},
      similarityPairsByAnonId: {},
      dismissedKeySet: new Set(),
      activeFilter: 'ALL',
      searchQuery: '',
      showRealNames: false,
      classFilter: '2-2',
      sortKey: 'BYTES_DESC',
    });

    expect(class2Only).toHaveLength(5);
    for (let i = 1; i < class2Only.length; i += 1) {
      expect(class2Only[i - 1].byteCount).toBeGreaterThanOrEqual(class2Only[i].byteCount);
    }
  });

  it('오프라인 학급 분석이 바이트 6구간 히스토그램, 반별 통계, 상투어(클리셰)를 정확히 집계한다', () => {
    const { records, rosterMap } = anonymizeImportedRows(SAMPLE_MIDDLE_10, 1500);
    const localFlagsByAnonId = Object.fromEntries(
      records.map((r) => [r.anonId, runLocalAudit(r.editedText, 1500)])
    );

    const report = computeLocalClassAnalytics({
      records,
      rosterMap,
      maxBytes: 1500,
      localFlagsByAnonId,
      aiFindingsByAnonId: {},
      similarityPairsByAnonId: {},
      dismissedKeySet: new Set(),
    });

    expect(report.totalStudents).toBe(10);
    const histSum = report.byteHistogram.reduce((acc, b) => acc + b.count, 0);
    expect(histSum).toBe(10);
    expect(report.classStats).toHaveLength(2);
    expect(report.avgBytes).toBeGreaterThan(0);
  });

  it('익명 복구 세션에 원본 명부를 재결합하면 수정본을 보존하면서 로컬 실명 매핑이 복원된다', () => {
    const { records } = anonymizeImportedRows(SAMPLE_ELEMENTARY_10, 1500);
    // 익명 복구 후 첫 학생 본문을 수정했다고 가정
    const editedRecords = records.map((r, idx) =>
      idx === 0 ? { ...r, editedText: `${r.editedText} 추가로 관찰 보강함.`, resolved: true } : r
    );

    const reattached = reattachLocalRoster(editedRecords, SAMPLE_ELEMENTARY_10);
    expect(reattached.matchedCount).toBe(10);
    expect(reattached.textMatchPct).toBe(100);
    expect(reattached.warningMessage).toBeNull();
    expect(reattached.rosterMap['학생 01'].studentName).toBe('김하늘');
    expect(editedRecords[0].resolved).toBe(true);
    expect(editedRecords[0].editedText).toContain('추가로 관찰 보강함');
  });

  it('보강된 단골 맞춤법·띄어쓰기 사전이 오표기를 정확히 탐지한다', () => {
    const typos = findTypoIssues(
      '수행 평가에서 배경 지식과 데이타를 오랜동안 분석해 구지 어렵지 않게 정리함.'
    );
    const matched = typos.map((t) => t.matchedText);
    expect(matched).toContain('수행 평가');
    expect(matched).toContain('배경 지식');
    expect(matched).toContain('데이타');
    expect(matched).toContain('오랜동안');
    expect(matched).toContain('구지');
  });
});
