import { describe, expect, it } from 'vitest';
import { anonymizeImportedRows } from '../services/local/localAnonymizer';
import { runLocalAudit } from '../services/local/forbiddenRuleEngine';
import { filterAuditRecords } from '../services/local/auditSelectors';

describe('auditSelectors (통합 필터 및 단축키 탐색 순서 일치)', () => {
  it('치명 위반 / 바이트 초과 / 검색어 필터를 일관되게 적용한다', () => {
    const { records, rosterMap } = anonymizeImportedRows(
      [
        {
          studentName: '김하나',
          draftText: '수업에서 TOEIC 900점을 목표로 공부함.',
        },
        {
          studentName: '박둘',
          draftText: '함수 단원의 개념을 스스로 정리하고 모둠 발표에 성실히 참여함.',
        },
        {
          studentName: '최셋',
          draftText: '가'.repeat(600) + '함.',
        },
      ],
      1500
    );

    const localFlagsByAnonId = Object.fromEntries(
      records.map((r) => [r.anonId, runLocalAudit(r.editedText, 1500)])
    );

    const criticalOnly = filterAuditRecords({
      records,
      rosterMap,
      localFlagsByAnonId,
      aiFindingsByAnonId: {},
      similarityPairsByAnonId: {},
      dismissedKeySet: new Set(),
      activeFilter: 'CRITICAL',
      searchQuery: '',
      showRealNames: false,
    });
    expect(criticalOnly.map((r) => r.anonId)).toEqual(['학생 01']);

    const overByteOnly = filterAuditRecords({
      records,
      rosterMap,
      localFlagsByAnonId,
      aiFindingsByAnonId: {},
      similarityPairsByAnonId: {},
      dismissedKeySet: new Set(),
      activeFilter: 'OVER_BYTE',
      searchQuery: '',
      showRealNames: false,
    });
    expect(overByteOnly.map((r) => r.anonId)).toEqual(['학생 03']);
  });
});
