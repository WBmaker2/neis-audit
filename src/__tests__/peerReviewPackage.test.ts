import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { DEFAULT_AUDIT_CONFIG } from '../constants/neisPresets';
import { SAMPLE_30_STUDENTS } from '../constants/sampleDataset';
import { anonymizeImportedRows } from '../services/local/localAnonymizer';
import { makeFindingKey, runLocalAudit } from '../services/local/forbiddenRuleEngine';
import {
  buildPeerReviewPackageJson,
  parsePeerReviewPackageJson,
} from '../services/export/peerReviewPackage';
import { buildAuditReportHwpx } from '../services/hwpx/auditReportHwpxBuilder';
import type { LocalAuditFlags } from '../types/neisAudit';

describe('peerReviewPackage & HWPX 예외 승인·교차점검 통합 검증', () => {
  it('교차점검 패키지(.neisaudit.json)는 학생 실명·학번을 100% 제거하고 Zod 왕복 파싱에 성공한다', () => {
    const { records, rosterMap } = anonymizeImportedRows(SAMPLE_30_STUDENTS, 1500);
    const dismissed = [
      {
        findingKey: makeFindingKey('학생 01', 'REGEX', 'TOEIC'),
        anonId: '학생 01',
        categoryLabel: '공인어학시험',
        matchedText: 'TOEIC',
        reason: '테스트 예외 승인 사유',
        dismissedAt: '2026-12-16T08:00:00Z',
      },
    ];
    const peerComments = {
      '학생 02': {
        anonId: '학생 02',
        note: '부모 병원 언급 문장 순화 필요 확인함.',
        approved: false,
        updatedAt: '2026-12-16T08:05:00Z',
      },
    };

    const json = buildPeerReviewPackageJson({
      config: DEFAULT_AUDIT_CONFIG,
      peerReviewerName: '박교차 교사',
      records,
      rosterMap,
      dismissedFindings: dismissed,
      aiFindingsByAnonId: {},
      peerCommentsByAnonId: peerComments,
    });

    // Zero-PII: 30명 실명·학번 0건 포함 확인
    for (const entry of Object.values(rosterMap)) {
      expect(json).not.toContain(entry.studentName);
      expect(json).not.toContain(entry.studentId);
    }

    const parsed = parsePeerReviewPackageJson(json);
    expect(parsed.schemaVersion).toBe('neis-audit-peer-v1');
    expect(parsed.peerReviewerName).toBe('박교차 교사');
    expect(parsed.records).toHaveLength(30);
    expect(parsed.dismissedFindings).toHaveLength(1);
    expect(parsed.peerCommentsByAnonId['학생 02'].note).toContain('부모 병원');
  });

  it('자체 점검 결과서 .hwpx에 예외 승인 증빙 표와 교차점검자 성명·의견이 안전하게 포함된다', async () => {
    const { records } = anonymizeImportedRows(SAMPLE_30_STUDENTS.slice(0, 5), 1500);
    const localFlagsByAnonId: Record<string, LocalAuditFlags> = {};
    for (const r of records) {
      localFlagsByAnonId[r.anonId] = runLocalAudit(r.editedText, 1500);
    }

    const bytes = await buildAuditReportHwpx({
      config: { ...DEFAULT_AUDIT_CONFIG, peerReviewerName: '박교차 교사' },
      records,
      localFlagsByAnonId,
      aiFindingsByAnonId: {},
      similarityPairs: [],
      qualityStats: null,
      dismissedFindings: [
        {
          findingKey: makeFindingKey('학생 01', 'REGEX', 'TOEIC'),
          anonId: '학생 01',
          categoryLabel: '공인어학시험',
          matchedText: 'TOEIC',
          reason: '학교장 확인 예외 사유',
          dismissedAt: '2026-12-16T08:00:00Z',
        },
      ],
      peerCommentsByAnonId: {
        '학생 02': {
          anonId: '학생 02',
          note: '의료 데이터 표현 완화 권고',
          approved: true,
          updatedAt: '2026-12-16T08:05:00Z',
        },
      },
      generatedAtIso: '2026-12-16T08:10:00Z',
    });

    const zip = await JSZip.loadAsync(bytes);
    const sectionXml = await zip.file('Contents/section0.xml')!.async('string');
    expect(sectionXml).toContain('박교차 교사');
    expect(sectionXml).toContain('확인 후 예외 승인(오탐 무시) 증빙 내역');
    expect(sectionXml).toContain('학교장 확인 예외 사유');
    expect(sectionXml).toContain('의료 데이터 표현 완화 권고');
  });
});
