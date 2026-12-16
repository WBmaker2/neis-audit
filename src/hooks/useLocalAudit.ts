import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiAuditFinding,
  AuditKpiSummary,
  CustomForbiddenTerm,
  DismissedFinding,
  LocalAuditFlags,
  SimilarityCluster,
  SimilarityPair,
  StudentRecordRow,
} from '../types/neisAudit';
import {
  type LocalAuditPolicyOptions,
  runLocalAudit,
} from '../services/local/forbiddenRuleEngine';
import { getActiveStudentFindings } from '../services/local/auditSelectors';
import {
  buildSimilarityClusters,
  computeSimilarityMatrix,
} from '../services/local/similarityMatrix';
import type {
  SimilarityWorkerRequest,
  SimilarityWorkerResponse,
} from '../workers/similarityWorker';

export interface LocalAuditComputation {
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  similarityPairs: SimilarityPair[];
  similarityPairsByAnonId: Record<string, SimilarityPair[]>;
  similarityClusters: SimilarityCluster[];
  isComputingSimilarity: boolean;
  dismissedKeySet: Set<string>;
  classMedianBytes: number;
  kpiSummary: AuditKpiSummary;
}

/**
 * Layer 1 실시간 로컬 감사 훅:
 * - 학생 단위 증분 캐싱(Per-Record Memoization)으로 150~300명 중 1명 수정 시 해당 학생만 재계산
 * - 초·중·고 학교급·영역·어미 정책과 교내 허용어/순화어/공통 활동 문구 예외를 실시간 반영
 * - 학생 간 3-gram 유사도 매트릭스는 Web Worker로 비동기 오프로드 + 클러스터링 제공
 */
export function useLocalAudit(
  records: StudentRecordRow[],
  maxBytes: number,
  customTerms: CustomForbiddenTerm[],
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>,
  dismissedFindings: DismissedFinding[] = [],
  policyOptions: LocalAuditPolicyOptions = {}
): LocalAuditComputation {
  const dismissedKeySet = useMemo(
    () => new Set(dismissedFindings.map((d) => d.findingKey)),
    [dismissedFindings]
  );

  // 학급 중앙값 바이트 계산 (분량 불균형 휴리스틱 기준)
  const classMedianBytes = useMemo(() => {
    if (records.length < 3) return 0;
    const sorted = records.map((r) => r.byteCount).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
      : sorted[mid];
  }, [records]);

  const customTermsSignature = useMemo(
    () =>
      customTerms
        .map((t) => `${t.id}:${t.kind ?? 'FORBIDDEN'}:${t.keyword}:${t.replacement ?? ''}:${t.reason}`)
        .join('|'),
    [customTerms]
  );

  const policySignature = `${policyOptions.schoolLevel ?? 'HIGH'}:${policyOptions.sectionId ?? 'SUBJECT_DETAIL'}:${policyOptions.endingPolicy ?? 'NOMINAL_ONLY'}`;

  const excludedPhrases = useMemo(
    () =>
      customTerms
        .filter((t) => t.kind === 'COMMON_ACTIVITY' && t.keyword.trim().length >= 6)
        .map((t) => t.keyword.trim()),
    [customTerms]
  );

  const excludedPhrasesSig = useMemo(() => excludedPhrases.join('\u0003'), [excludedPhrases]);

  // 학생별 증분 캐시: 편집 중인 1명만 runLocalAudit 재실행하고 나머지는 캐시 히트 반환
  const auditCacheRef = useRef<Map<string, { sig: string; flags: LocalAuditFlags }>>(new Map());

  const localFlagsByAnonId = useMemo(() => {
    const cache = auditCacheRef.current;
    const map: Record<string, LocalAuditFlags> = {};
    const activeIds = new Set<string>();

    for (const rec of records) {
      activeIds.add(rec.anonId);
      const sig = `${maxBytes}\u0002${classMedianBytes}\u0002${policySignature}\u0002${customTermsSignature}\u0002${rec.editedText}`;
      const cached = cache.get(rec.anonId);
      if (cached && cached.sig === sig) {
        map[rec.anonId] = cached.flags;
      } else {
        const computed = runLocalAudit(
          rec.editedText,
          maxBytes,
          customTerms,
          classMedianBytes,
          policyOptions
        );
        cache.set(rec.anonId, { sig, flags: computed });
        map[rec.anonId] = computed;
      }
    }

    if (cache.size > activeIds.size) {
      for (const key of cache.keys()) {
        if (!activeIds.has(key)) {
          cache.delete(key);
        }
      }
    }

    return map;
  }, [
    records,
    maxBytes,
    customTerms,
    customTermsSignature,
    classMedianBytes,
    policySignature,
    policyOptions,
  ]);

  // Web Worker 기반 유사도 매트릭스 비동기 계산
  const [similarityPairs, setSimilarityPairs] = useState<SimilarityPair[]>([]);
  const [isComputingSimilarity, setIsComputingSimilarity] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    try {
      const worker = new Worker(
        new URL('../workers/similarityWorker.ts', import.meta.url),
        { type: 'module' }
      );
      worker.onmessage = (event: MessageEvent<SimilarityWorkerResponse>) => {
        if (event.data.requestId === reqIdRef.current) {
          setSimilarityPairs(event.data.pairs);
          setIsComputingSimilarity(false);
        }
      };
      worker.onerror = () => {
        setIsComputingSimilarity(false);
      };
      workerRef.current = worker;
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      workerRef.current = null;
    }
  }, []);

  const textFingerprint = useMemo(
    () => records.map((r) => `${r.anonId}:${r.editedText}`).join('\u0001'),
    [records]
  );

  useEffect(() => {
    if (records.length < 2) {
      setSimilarityPairs([]);
      setIsComputingSimilarity(false);
      return;
    }

    const input = records.map((r) => ({ anonId: r.anonId, text: r.editedText }));

    if (!workerRef.current || records.length <= 40) {
      setSimilarityPairs(computeSimilarityMatrix(input, { excludedPhrases }));
      setIsComputingSimilarity(false);
      return;
    }

    setIsComputingSimilarity(true);
    const nextReqId = reqIdRef.current + 1;
    reqIdRef.current = nextReqId;

    const timer = setTimeout(() => {
      const worker = workerRef.current;
      if (!worker) {
        setSimilarityPairs(computeSimilarityMatrix(input, { excludedPhrases }));
        setIsComputingSimilarity(false);
        return;
      }
      const payload: SimilarityWorkerRequest = {
        requestId: nextReqId,
        records: input,
        excludedPhrases,
      };
      worker.postMessage(payload);
    }, 180);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textFingerprint, records.length, excludedPhrasesSig]);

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

  const similarityClusters = useMemo(
    () => buildSimilarityClusters(similarityPairs),
    [similarityPairs]
  );

  const kpiSummary = useMemo<AuditKpiSummary>(() => {
    let forbiddenCount = 0;
    let contextIssueCount = 0;
    let overByteCount = 0;
    let endingAndFormatCount = 0;
    let typoAndQualityCount = 0;
    let resolvedCount = 0;
    let unresolvedIssueStudents = 0;

    for (const rec of records) {
      const active = getActiveStudentFindings(
        rec.anonId,
        localFlagsByAnonId[rec.anonId],
        aiFindingsByAnonId[rec.anonId],
        similarityPairsByAnonId[rec.anonId],
        dismissedKeySet
      );

      forbiddenCount += active.activeRegex.length;
      contextIssueCount += active.activeAi.length;
      if (active.isOverByte) overByteCount += 1;
      endingAndFormatCount += active.endingCount + active.specialCount;
      typoAndQualityCount += active.activeTypos.length + active.activeQuality.length;
      if (rec.resolved) resolvedCount += 1;

      if (active.hasAnyIssue && !rec.resolved) {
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
      typoAndQualityCount,
      dismissedCount: dismissedFindings.length,
      resolvedCount,
      unresolvedIssueStudents,
    };
  }, [
    records,
    localFlagsByAnonId,
    aiFindingsByAnonId,
    similarityPairs,
    similarityPairsByAnonId,
    dismissedKeySet,
    dismissedFindings.length,
  ]);

  return {
    localFlagsByAnonId,
    similarityPairs,
    similarityPairsByAnonId,
    similarityClusters,
    isComputingSimilarity,
    dismissedKeySet,
    classMedianBytes,
    kpiSummary,
  };
}
