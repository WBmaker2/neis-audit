import { useMemo } from 'react';
import type {
  AiAuditFinding,
  AuditKpiSummary,
  CustomForbiddenTerm,
  LocalAuditFlags,
  SimilarityPair,
  StudentRecordRow,
} from '../types/neisAudit';
import { runLocalAudit } from '../services/local/forbiddenRuleEngine';
import { computeSimilarityMatrix } from '../services/local/similarityMatrix';

export interface LocalAuditComputation {
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  similarityPairs: SimilarityPair[];
  similarityPairsByAnonId: Record<string, SimilarityPair[]>;
  kpiSummary: AuditKpiSummary;
}

/**
 * Layer 1 실시간 로컬 감사 훅:
 * 학생 초안, 바이트 상한, 커스텀 금지어 변경 시 바이트·금지어·어미·유사도 매트릭스를 즉시 재계산합니다.
 */
export function useLocalAudit(
  records: StudentRecordRow[],
  maxBytes: number,
  customTerms: CustomForbiddenTerm[],
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>
): LocalAuditComputation {
  const localFlagsByAnonId = useMemo(() => {
    const map: Record<string, LocalAuditFlags> = {};
    for (const rec of records) {
      map[rec.anonId] = runLocalAudit(rec.editedText, maxBytes, customTerms);
    }
    return map;
  }, [records, maxBytes, customTerms]);

  const similarityPairs = useMemo(() => {
    if (records.length < 2) return [];
    return computeSimilarityMatrix(
      records.map((r) => ({ anonId: r.anonId, text: r.editedText }))
    );
  }, [records]);

  const similarityPairsByAnonId = useMemo(() => {
    const map: Record<string, SimilarityPair[]> = {};
    for (const pair of similarityPairs) {
      if (!map[pair.anonIdA]) map[pair.anonIdA] = [];
      if (!map[pair.anonIdB]) map[pair.anonIdB] = [];
      map[pair.anonIdA].push(pair);
      map[pair.anonIdB].push(pair);
    }
    return map;
  }, [similarityPairs]);

  const kpiSummary = useMemo<AuditKpiSummary>(() => {
    let forbiddenCount = 0;
    let contextIssueCount = 0;
    let overByteCount = 0;
    let endingAndFormatCount = 0;
    let resolvedCount = 0;
    let unresolvedIssueStudents = 0;

    for (const rec of records) {
      const lf = localFlagsByAnonId[rec.anonId];
      const af = aiFindingsByAnonId[rec.anonId] ?? [];
      const simList = similarityPairsByAnonId[rec.anonId] ?? [];

      const regexCnt = lf?.regexMatches.length ?? 0;
      const endingCnt = lf?.endingViolations.length ?? 0;
      const specialCnt = lf?.specialCharIssues.length ?? 0;
      const isOver = (lf?.overByteAmount ?? 0) > 0;

      forbiddenCount += regexCnt;
      contextIssueCount += af.length;
      if (isOver) overByteCount += 1;
      endingAndFormatCount += endingCnt + specialCnt;
      if (rec.resolved) resolvedCount += 1;

      const hasAnyIssue =
        regexCnt > 0 || af.length > 0 || isOver || endingCnt > 0 || specialCnt > 0 || simList.length > 0;
      if (hasAnyIssue && !rec.resolved) {
        unresolvedIssueStudents += 1;
      }
    }

    return {
      totalStudents: records.length,
      forbiddenCount,
      contextIssueCount,
      overByteCount,
      similarityPairCount: similarityPairs.length,
      endingAndFormatCount,
      resolvedCount,
      unresolvedIssueStudents,
    };
  }, [records, localFlagsByAnonId, aiFindingsByAnonId, similarityPairs, similarityPairsByAnonId]);

  return {
    localFlagsByAnonId,
    similarityPairs,
    similarityPairsByAnonId,
    kpiSummary,
  };
}
