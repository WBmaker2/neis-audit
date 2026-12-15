import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiAuditFinding,
  AuditKpiSummary,
  CustomForbiddenTerm,
  DismissedFinding,
  LocalAuditFlags,
  SimilarityPair,
  StudentRecordRow,
} from '../types/neisAudit';
import {
  makeFindingKey,
  runLocalAudit,
} from '../services/local/forbiddenRuleEngine';
import { computeSimilarityMatrix } from '../services/local/similarityMatrix';
import type {
  SimilarityWorkerRequest,
  SimilarityWorkerResponse,
} from '../workers/similarityWorker';

export interface LocalAuditComputation {
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  similarityPairs: SimilarityPair[];
  similarityPairsByAnonId: Record<string, SimilarityPair[]>;
  isComputingSimilarity: boolean;
  dismissedKeySet: Set<string>;
  classMedianBytes: number;
  kpiSummary: AuditKpiSummary;
}

/**
 * Layer 1 실시간 로컬 감사 훅:
 * - 학생 초안, 바이트 상한, 커스텀 금지어, 예외 승인(Allowlist) 변경 시 즉시 재계산
 * - 학생 간 3-gram 유사도 매트릭스는 Web Worker로 비동기 오프로드(150명 편집 시 60FPS 유지)
 */
export function useLocalAudit(
  records: StudentRecordRow[],
  maxBytes: number,
  customTerms: CustomForbiddenTerm[],
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>,
  dismissedFindings: DismissedFinding[] = []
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

  const localFlagsByAnonId = useMemo(() => {
    const map: Record<string, LocalAuditFlags> = {};
    for (const rec of records) {
      map[rec.anonId] = runLocalAudit(
        rec.editedText,
        maxBytes,
        customTerms,
        classMedianBytes
      );
    }
    return map;
  }, [records, maxBytes, customTerms, classMedianBytes]);

  // Web Worker 기반 유사도 매트릭스 비동기 계산 (소규모는 즉시 동기 계산, 대규모는 Worker 오프로드)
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

    // 40명 이하이거나 Worker 미지원 시 즉시 동기 계산 (0.01초 미만)
    if (!workerRef.current || records.length <= 40) {
      setSimilarityPairs(computeSimilarityMatrix(input));
      setIsComputingSimilarity(false);
      return;
    }

    // 40명 초과 대규모 데이터셋은 180ms 디바운스 후 Web Worker에서 비동기 계산
    setIsComputingSimilarity(true);
    const nextReqId = reqIdRef.current + 1;
    reqIdRef.current = nextReqId;

    const timer = setTimeout(() => {
      const worker = workerRef.current;
      if (!worker) {
        setSimilarityPairs(computeSimilarityMatrix(input));
        setIsComputingSimilarity(false);
        return;
      }
      const payload: SimilarityWorkerRequest = {
        requestId: nextReqId,
        records: input,
      };
      worker.postMessage(payload);
    }, 180);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textFingerprint, records.length]);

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
    let typoAndQualityCount = 0;
    let resolvedCount = 0;
    let unresolvedIssueStudents = 0;

    for (const rec of records) {
      const lf = localFlagsByAnonId[rec.anonId];
      const af = aiFindingsByAnonId[rec.anonId] ?? [];
      const simList = similarityPairsByAnonId[rec.anonId] ?? [];

      const activeRegex = (lf?.regexMatches ?? []).filter(
        (m) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'REGEX', m.matchedText))
      );
      const activeAi = af.filter(
        (f) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'AI', f.quote))
      );
      const activeTypos = (lf?.typoIssues ?? []).filter(
        (t) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'TYPO', t.matchedText))
      );
      const activeQuality = (lf?.qualityIssues ?? []).filter(
        (q) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'QUALITY', q.kind))
      );

      const regexCnt = activeRegex.length;
      const endingCnt = lf?.endingViolations.length ?? 0;
      const specialCnt = lf?.specialCharIssues.length ?? 0;
      const typoQualCnt = activeTypos.length + activeQuality.length;
      const isOver = (lf?.overByteAmount ?? 0) > 0;

      forbiddenCount += regexCnt;
      contextIssueCount += activeAi.length;
      if (isOver) overByteCount += 1;
      endingAndFormatCount += endingCnt + specialCnt;
      typoAndQualityCount += typoQualCnt;
      if (rec.resolved) resolvedCount += 1;

      const hasAnyIssue =
        regexCnt > 0 ||
        activeAi.length > 0 ||
        isOver ||
        endingCnt > 0 ||
        specialCnt > 0 ||
        typoQualCnt > 0 ||
        simList.length > 0;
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
    isComputingSimilarity,
    dismissedKeySet,
    classMedianBytes,
    kpiSummary,
  };
}
