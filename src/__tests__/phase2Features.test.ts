import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIT_CONFIG } from '../constants/neisPresets';
import { buildNeisRecombinedXlsx } from '../services/csv/neisXlsxExporter';
import { runLocalAudit } from '../services/local/forbiddenRuleEngine';
import { anonymizeImportedRows } from '../services/local/localAnonymizer';
import {
  buildSimilarityClusters,
  computeSimilarityMatrix,
} from '../services/local/similarityMatrix';

describe('Phase 2: 초·중·고 기재요령 · 유연 어미 · 순화어 · 클러스터 · XLSX 내보내기', () => {
  it('초등학교 유연 문체(FLEXIBLE)는 정중체 일관 서술을 허용하고 문체 혼용만 지적한다', () => {
    const politeConsistent = runLocalAudit(
      '수학 놀이 활동에서 규칙을 스스로 찾아 친구들에게 친절하게 설명합니다. 모둠 협력 과정에서 배려하는 태도가 돋보입니다.',
      1500,
      [],
      undefined,
      { schoolLevel: 'ELEMENTARY', sectionId: 'SUBJECT_DETAIL', endingPolicy: 'FLEXIBLE' }
    );
    expect(politeConsistent.endingViolations).toHaveLength(0);

    const mixedStyle = runLocalAudit(
      '수학 놀이 활동에서 규칙을 스스로 찾아 설명합니다. 모둠 협력 과정에서 배려하는 태도가 돋보임. 다음 활동에도 성실히 참여합니다.',
      1500,
      [],
      undefined,
      { schoolLevel: 'ELEMENTARY', sectionId: 'SUBJECT_DETAIL', endingPolicy: 'FLEXIBLE' }
    );
    expect(mixedStyle.endingViolations.length).toBeGreaterThanOrEqual(1);
    expect(mixedStyle.endingViolations[0].reason).toContain('혼용');
  });

  it('초·중·고 학교급별 특화 기재요령과 행발 단점 변화 가능성 휴리스틱이 동작한다', () => {
    const elem = runLocalAudit(
      '방과후 구몬 학습지로 연산 실력을 높임.',
      1500,
      [],
      undefined,
      { schoolLevel: 'ELEMENTARY', sectionId: 'SUBJECT_DETAIL' }
    );
    expect(elem.regexMatches.some((m) => m.category === 'SECTION_POLICY')).toBe(true);
    expect(elem.regexMatches[0].suggestedReplacement).toBeTruthy();

    const middle = runLocalAudit(
      '과학고 진학 대비를 위해 심화 문제를 꾸준히 풀이함.',
      1500,
      [],
      undefined,
      { schoolLevel: 'MIDDLE', sectionId: 'CAREER' }
    );
    expect(middle.regexMatches.some((m) => m.category === 'SECTION_POLICY')).toBe(true);

    const high = runLocalAudit(
      '자율동아리 활동에서 환경 캠페인을 기획함.',
      1500,
      [],
      undefined,
      { schoolLevel: 'HIGH', sectionId: 'CLUB' }
    );
    expect(high.regexMatches.some((m) => m.matchedText.includes('자율동아리'))).toBe(true);

    const behaviorNoGrowth = runLocalAudit(
      '수업 시간 중 다소 산만하며 과제 제출이 미흡함.',
      1500,
      [],
      undefined,
      { schoolLevel: 'ELEMENTARY', sectionId: 'BEHAVIOR' }
    );
    expect(
      behaviorNoGrowth.qualityIssues.some((q) => q.kind === 'NEGATIVE_WITHOUT_GROWTH')
    ).toBe(true);

    const behaviorWithGrowth = runLocalAudit(
      '초기에는 다소 산만하였으나 지속적인 지도와 격려를 통해 점차 집중력이 향상되고 성장함.',
      1500,
      [],
      undefined,
      { schoolLevel: 'ELEMENTARY', sectionId: 'BEHAVIOR' }
    );
    expect(
      behaviorWithGrowth.qualityIssues.some((q) => q.kind === 'NEGATIVE_WITHOUT_GROWTH')
    ).toBe(false);
  });

  it('교내 허용어(ALLOWLIST)는 오탐에서 제외되고, 공통 활동 문구(COMMON_ACTIVITY)는 유사도 비교에서 제외된다', () => {
    const allowed = runLocalAudit(
      '교내 구몬식 표현이 아닌 엔트리와 구글 스프레드시트를 활용해 자료를 정리함.',
      1500,
      [
        {
          id: 'allow-1',
          keyword: '구글 스프레드시트',
          reason: '수업 공식 도구',
          createdAt: '2026-01-01T00:00:00Z',
          kind: 'ALLOWLIST',
        },
      ]
    );
    expect(allowed.regexMatches.some((m) => m.matchedText.includes('구글'))).toBe(false);

    const sharedIntro =
      '기후변화 대응 방안을 주제로 모둠별 탐구 보고서를 작성하고 발표 활동을 수행함.';
    const docs = [
      { anonId: '학생 01', text: `${sharedIntro} 태양광 발전 효율 데이터를 직접 분석함.` },
      { anonId: '학생 02', text: `${sharedIntro} 교내 분리배출 실태를 설문 조사함.` },
      { anonId: '학생 03', text: `${sharedIntro} 지역 하천 수질 변화를 측정함.` },
    ];

    const pairsWithoutExclude = computeSimilarityMatrix(docs);
    expect(pairsWithoutExclude.length).toBe(3);

    const clusters = buildSimilarityClusters(pairsWithoutExclude);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].memberAnonIds).toEqual(['학생 01', '학생 02', '학생 03']);

    const pairsWithExclude = computeSimilarityMatrix(docs, {
      excludedPhrases: [sharedIntro],
    });
    expect(pairsWithExclude).toHaveLength(0);
  });

  it('buildNeisRecombinedXlsx는 원본 추가 열(extraColumns)을 보존한 유효한 2시트 OOXML .xlsx를 생성한다', async () => {
    const { records, rosterMap } = anonymizeImportedRows(
      [
        {
          grade: '2',
          className: '3',
          studentNumber: '1',
          studentId: '20301',
          studentName: '김민수',
          draftText: '이차함수의 최대와 최소를 실생활 문제에 적용해 탐구함.',
          extraColumns: { 과목코드: 'MATH2', 학기: '2학기' },
        },
      ],
      1500
    );

    const bytes = await buildNeisRecombinedXlsx(records, rosterMap, DEFAULT_AUDIT_CONFIG);
    const zip = await JSZip.loadAsync(bytes);

    expect(zip.file('xl/workbook.xml')).toBeTruthy();
    expect(zip.file('xl/worksheets/sheet1.xml')).toBeTruthy();
    expect(zip.file('xl/worksheets/sheet2.xml')).toBeTruthy();

    const sheet1Xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet1Xml).toContain('과목코드');
    expect(sheet1Xml).toContain('MATH2');
    expect(sheet1Xml).toContain('김민수');
  });
});
