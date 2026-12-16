import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIT_CONFIG } from '../constants/neisPresets';
import {
  buildPeerReviewPackageJson,
  parsePeerReviewPackageJson,
} from '../services/export/peerReviewPackage';
import { buildAuditReportHwpx } from '../services/hwpx/auditReportHwpxBuilder';
import { runLocalAudit } from '../services/local/forbiddenRuleEngine';
import { anonymizeImportedRows } from '../services/local/localAnonymizer';

describe('Phase 4: 교차점검 수정 제안 병합 & HWPX 증빙 고도화', () => {
  it('교차점검 패키지의 suggestedText와 note에서도 실명을 자동 마스킹하고 왕복 파싱을 지원한다', () => {
    const { records, rosterMap } = anonymizeImportedRows(
      [
        {
          studentId: '10101',
          studentName: '김민수',
          draftText: '김민수 학생은 수학 시간에 함수의 개념을 발표함.',
        },
      ],
      1500
    );

    const json = buildPeerReviewPackageJson({
      config: { ...DEFAULT_AUDIT_CONFIG, schoolName: '서울한국초' },
      peerReviewerName: '박교차 교사',
      records,
      rosterMap,
      dismissedFindings: [],
      aiFindingsByAnonId: {},
      peerCommentsByAnonId: {
        '학생 01': {
          anonId: '학생 01',
          note: '김민수 표현을 학생 중심 서술로 다듬었습니다.',
          approved: true,
          updatedAt: '2026-12-16T12:00:00Z',
          suggestedText: '서울한국초 수업에서 함수의 개념을 논리적으로 발표함.',
        },
      },
    });

    expect(json).not.toContain('김민수');
    expect(json).not.toContain('서울한국초');

    const parsed = parsePeerReviewPackageJson(json);
    expect(parsed.peerCommentsByAnonId['학생 01'].suggestedText).toContain('[학교]');
    expect(parsed.peerCommentsByAnonId['학생 01'].approved).toBe(true);
  });

  it('HWPX 자체점검 결과서에 바이트 활용 구간 분포 표와 동료 교차점검 증빙 표가 포함된다', async () => {
    const { records } = anonymizeImportedRows(
      [
        {
          studentName: '이하나',
          draftText: '함수 단원의 성취기준을 스스로 탐구하여 원리를 친구들에게 설명함.',
        },
      ],
      1500
    );

    const localFlagsByAnonId = {
      '학생 01': runLocalAudit(records[0].editedText, 1500),
    };

    const bytes = await buildAuditReportHwpx({
      config: {
        ...DEFAULT_AUDIT_CONFIG,
        schoolLevel: 'ELEMENTARY',
        endingPolicy: 'FLEXIBLE',
        peerReviewerName: '김교차 교사',
      },
      records,
      localFlagsByAnonId,
      aiFindingsByAnonId: {},
      similarityPairs: [],
      qualityStats: null,
      dismissedFindings: [],
      peerCommentsByAnonId: {
        '학생 01': {
          anonId: '학생 01',
          note: '어미 일관성 및 분량 확인 완료',
          approved: true,
          updatedAt: '2026-12-16T12:00:00Z',
          suggestedText: '수정 제안 예시 문장임.',
        },
      },
      generatedAtIso: '2026-12-16T12:00:00Z',
    });

    const zip = await JSZip.loadAsync(bytes);
    const sectionXml = await zip.file('Contents/section0.xml')!.async('string');

    expect(sectionXml).toContain('바이트 활용 구간');
    expect(sectionXml).toContain('유연 어미');
    expect(sectionXml).toContain('동료 교차점검 의견 및 2차 확인 증빙 내역');
    expect(sectionXml).toContain('수정 문구 제안 있음');
  });
});
