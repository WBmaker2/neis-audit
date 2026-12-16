import type {
  AiAuditFinding,
  LocalAuditFlags,
  LocalRosterMap,
  QualityHeuristicIssue,
  RegexMatch,
  SimilarityPair,
  StudentFilterKey,
  StudentRecordRow,
  StudentSortKey,
  TypoIssue,
} from '../../types/neisAudit';
import { makeFindingKey } from './forbiddenRuleEngine';
import { formatStudentDisplayLabel } from './localAnonymizer';

export interface ActiveStudentFindings {
  activeRegex: RegexMatch[];
  activeAi: AiAuditFinding[];
  activeTypos: TypoIssue[];
  activeQuality: QualityHeuristicIssue[];
  endingCount: number;
  specialCount: number;
  isOverByte: boolean;
  overByteAmount: number;
  simCount: number;
  hasCritical: boolean;
  hasFormatEnding: boolean;
  hasQualityTypo: boolean;
  hasAnyIssue: boolean;
  totalFindingsCount: number;
}

/**
 * 예외 승인(dismissedKeySet)을 반영한 학생 1명의 활성 지적 사항을 일관되게 계산합니다.
 * KPI 요약, 좌측 필터 리스트, 우측 에디터, 키보드 단축키가 모두 동일한 판정 기준을 공유합니다.
 */
export function getActiveStudentFindings(
  anonId: string,
  localFlags: LocalAuditFlags | undefined,
  aiFindings: AiAuditFinding[] | undefined,
  similarityPairs: SimilarityPair[] | undefined,
  dismissedKeySet: Set<string>
): ActiveStudentFindings {
  const activeRegex = (localFlags?.regexMatches ?? []).filter(
    (m) => !dismissedKeySet.has(makeFindingKey(anonId, 'REGEX', m.matchedText))
  );
  const activeAi = (aiFindings ?? []).filter(
    (f) => !dismissedKeySet.has(makeFindingKey(anonId, 'AI', f.quote))
  );
  const activeTypos = (localFlags?.typoIssues ?? []).filter(
    (t) => !dismissedKeySet.has(makeFindingKey(anonId, 'TYPO', t.matchedText))
  );
  const activeQuality = (localFlags?.qualityIssues ?? []).filter(
    (q) => !dismissedKeySet.has(makeFindingKey(anonId, 'QUALITY', q.kind))
  );

  const endingCount = localFlags?.endingViolations.length ?? 0;
  const specialCount = localFlags?.specialCharIssues.length ?? 0;
  const overByteAmount = localFlags?.overByteAmount ?? 0;
  const isOverByte = overByteAmount > 0;
  const simCount = similarityPairs?.length ?? 0;

  const hasCritical = activeRegex.length > 0 || activeAi.length > 0;
  const hasFormatEnding = endingCount > 0 || specialCount > 0;
  const hasQualityTypo = activeTypos.length > 0 || activeQuality.length > 0;
  const hasAnyIssue =
    hasCritical || isOverByte || simCount > 0 || hasFormatEnding || hasQualityTypo;

  const totalFindingsCount =
    activeRegex.length +
    activeAi.length +
    endingCount +
    specialCount +
    activeTypos.length +
    activeQuality.length +
    (isOverByte ? 1 : 0) +
    simCount;

  return {
    activeRegex,
    activeAi,
    activeTypos,
    activeQuality,
    endingCount,
    specialCount,
    isOverByte,
    overByteAmount,
    simCount,
    hasCritical,
    hasFormatEnding,
    hasQualityTypo,
    hasAnyIssue,
    totalFindingsCount,
  };
}

export interface FilterAuditRecordsParams {
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>;
  similarityPairsByAnonId: Record<string, SimilarityPair[]>;
  dismissedKeySet: Set<string>;
  activeFilter: StudentFilterKey;
  searchQuery: string;
  showRealNames: boolean;
  classFilter?: string;
  sortKey?: StudentSortKey;
}

/**
 * 다학급(중등 교과교사 1~8반 등) 데이터셋에서 고유 학급(반) 목록을 추출합니다.
 */
export function extractDistinctClasses(
  records: StudentRecordRow[],
  rosterMap: LocalRosterMap
): string[] {
  const seen = new Set<string>();
  for (const rec of records) {
    const entry = rosterMap[rec.anonId];
    const cls = entry?.className?.trim();
    if (cls) {
      const label = entry.grade ? `${entry.grade}-${cls}` : cls;
      seen.add(label);
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
}

export function getStudentClassKey(anonId: string, rosterMap: LocalRosterMap): string {
  const entry = rosterMap[anonId];
  const cls = entry?.className?.trim();
  if (!cls) return '';
  return entry.grade ? `${entry.grade}-${cls}` : cls;
}

/**
 * 활성 필터 칩, 반별 필터, 검색어 및 정렬 기준을 적용한 학생 리스트를 반환합니다.
 * 좌측 리스트와 Alt+↑/↓/Enter/C 단축키 이동이 동일한 목록 순서를 따르도록 보장합니다.
 */
export function filterAuditRecords({
  records,
  rosterMap,
  localFlagsByAnonId,
  aiFindingsByAnonId,
  similarityPairsByAnonId,
  dismissedKeySet,
  activeFilter,
  searchQuery,
  showRealNames,
  classFilter = '',
  sortKey = 'INDEX_ASC',
}: FilterAuditRecordsParams): StudentRecordRow[] {
  const q = searchQuery.trim().toLowerCase();
  const activeMap = new Map<string, ActiveStudentFindings>();

  const filtered = records.filter((rec) => {
    if (classFilter) {
      const clsKey = getStudentClassKey(rec.anonId, rosterMap);
      if (clsKey !== classFilter) return false;
    }

    const active = getActiveStudentFindings(
      rec.anonId,
      localFlagsByAnonId[rec.anonId],
      aiFindingsByAnonId[rec.anonId],
      similarityPairsByAnonId[rec.anonId],
      dismissedKeySet
    );
    activeMap.set(rec.anonId, active);

    if (activeFilter === 'CRITICAL' && !active.hasCritical) return false;
    if (activeFilter === 'OVER_BYTE' && !active.isOverByte) return false;
    if (activeFilter === 'SIMILARITY' && active.simCount === 0) return false;
    if (activeFilter === 'FORMAT_ENDING' && !active.hasFormatEnding) return false;
    if (activeFilter === 'QUALITY_TYPO' && !active.hasQualityTypo) return false;
    if (activeFilter === 'UNRESOLVED' && (rec.resolved || !active.hasAnyIssue)) return false;
    if (activeFilter === 'RESOLVED' && !rec.resolved) return false;

    if (q) {
      const displayLabel = formatStudentDisplayLabel(
        rec.anonId,
        rosterMap,
        showRealNames
      ).toLowerCase();
      const inText = rec.editedText.toLowerCase().includes(q);
      const inLabel = displayLabel.includes(q);
      if (!inText && !inLabel) return false;
    }

    return true;
  });

  if (sortKey === 'INDEX_ASC') {
    return filtered;
  }

  return [...filtered].sort((a, b) => {
    if (sortKey === 'ISSUES_DESC') {
      const cntA = activeMap.get(a.anonId)?.totalFindingsCount ?? 0;
      const cntB = activeMap.get(b.anonId)?.totalFindingsCount ?? 0;
      return cntB - cntA || a.index - b.index;
    }
    if (sortKey === 'BYTES_DESC') {
      return b.byteCount - a.byteCount || a.index - b.index;
    }
    if (sortKey === 'UNRESOLVED_FIRST') {
      const aUnres = !a.resolved && (activeMap.get(a.anonId)?.hasAnyIssue ?? false) ? 1 : 0;
      const bUnres = !b.resolved && (activeMap.get(b.anonId)?.hasAnyIssue ?? false) ? 1 : 0;
      if (bUnres !== aUnres) return bUnres - aUnres;
      if (Number(a.resolved) !== Number(b.resolved)) return Number(a.resolved) - Number(b.resolved);
      const cntA = activeMap.get(a.anonId)?.totalFindingsCount ?? 0;
      const cntB = activeMap.get(b.anonId)?.totalFindingsCount ?? 0;
      return cntB - cntA || a.index - b.index;
    }
    return a.index - b.index;
  });
}
