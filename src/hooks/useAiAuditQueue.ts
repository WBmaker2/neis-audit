import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AiAuditFinding,
  AuditCheckpointState,
  AuditConfig,
  CustomForbiddenTerm,
  LocalAuditFlags,
  LocalRosterMap,
  QualityStatsReport,
  RewriteMode,
  RewriteSuggestion,
  SimilarityPair,
  StudentRecordRow,
} from '../types/neisAudit';
import {
  type BatchAuditProgress,
  computeDatasetFingerprint,
  computeTextHash,
  runStage1AndStage3Audit,
} from '../services/gemini/auditBatchQueue';
import { isAbortError } from '../services/gemini/geminiClient';
import { requestAiRewriteSuggestion } from '../services/gemini/rewriteService';
import { buildLocalFormatFix } from '../services/local/forbiddenRuleEngine';
import { countNeisBytes } from '../services/local/neisByteCounter';
import {
  clearAuditCheckpoint,
  loadAuditCheckpoint,
} from '../services/storage/auditSessionDb';

export type QueueStatus = 'idle' | 'running' | 'paused' | 'completed' | 'error';

export interface UseAiAuditQueueResult {
  queueStatus: QueueStatus;
  progress: BatchAuditProgress | null;
  errorMessage: string | null;
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>;
  completedAnonIds: string[];
  auditedTextHashByAnonId: Record<string, string>;
  qualityStats: QualityStatsReport | null;
  savedCheckpoint: AuditCheckpointState | null;
  rewritingAnonId: string | null;
  rewriteByAnonId: Record<string, RewriteSuggestion>;
  rewriteError: string | null;
  getDirtyAnonIds: (records: StudentRecordRow[]) => string[];
  isCheckpointCompatible: (records: StudentRecordRow[]) => boolean;
  startOrResumeAudit: (params: {
    apiKey: string;
    config: AuditConfig;
    records: StudentRecordRow[];
    rosterMap: LocalRosterMap;
    localFlagsByAnonId: Record<string, LocalAuditFlags>;
    similarityPairs: SimilarityPair[];
    resumeFromCheckpoint?: boolean;
    targetAnonIds?: string[];
  }) => Promise<void>;
  pauseAudit: () => void;
  resetAiState: () => Promise<void>;
  generateAiRewrite: (params: {
    apiKey: string;
    anonId: string;
    draftText: string;
    config: AuditConfig;
    rosterMap: LocalRosterMap;
    localFlags?: LocalAuditFlags;
    relatedSimilarityPairs?: SimilarityPair[];
    rewriteMode?: RewriteMode;
    customTerms?: CustomForbiddenTerm[];
  }) => Promise<void>;
  generateLocalQuickRewrite: (anonId: string, draftText: string, maxBytes: number) => void;
  clearRewriteFor: (anonId: string) => void;
  dismissSavedCheckpoint: () => Promise<void>;
}

export function useAiAuditQueue(): UseAiAuditQueueResult {
  const [queueStatus, setQueueStatus] = useState<QueueStatus>('idle');
  const [progress, setProgress] = useState<BatchAuditProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [aiFindingsByAnonId, setAiFindingsByAnonId] = useState<Record<string, AiAuditFinding[]>>({});
  const [completedAnonIds, setCompletedAnonIds] = useState<string[]>([]);
  const [auditedTextHashByAnonId, setAuditedTextHashByAnonId] = useState<Record<string, string>>({});
  const [qualityStats, setQualityStats] = useState<QualityStatsReport | null>(null);
  const [savedCheckpoint, setSavedCheckpoint] = useState<AuditCheckpointState | null>(null);

  const [rewritingAnonId, setRewritingAnonId] = useState<string | null>(null);
  const [rewriteByAnonId, setRewriteByAnonId] = useState<Record<string, RewriteSuggestion>>({});
  const [rewriteError, setRewriteError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  // 앱 최초 진입 시 IndexedDB 체크포인트 확인
  useEffect(() => {
    void loadAuditCheckpoint().then((cp) => {
      if (cp && cp.completedAnonIds.length > 0) {
        setSavedCheckpoint(cp);
      }
    });
  }, []);

  const getDirtyAnonIds = useCallback(
    (records: StudentRecordRow[]): string[] => {
      if (Object.keys(auditedTextHashByAnonId).length === 0) return [];
      return records
        .filter((rec) => {
          const prevHash = auditedTextHashByAnonId[rec.anonId];
          return prevHash !== undefined && prevHash !== computeTextHash(rec.editedText);
        })
        .map((rec) => rec.anonId);
    },
    [auditedTextHashByAnonId]
  );

  const isCheckpointCompatible = useCallback(
    (records: StudentRecordRow[]): boolean => {
      if (!savedCheckpoint) return false;
      if (!savedCheckpoint.datasetFingerprint) return true;
      return savedCheckpoint.datasetFingerprint === computeDatasetFingerprint(records);
    },
    [savedCheckpoint]
  );

  const startOrResumeAudit = useCallback(
    async ({
      apiKey,
      config,
      records,
      rosterMap,
      localFlagsByAnonId,
      similarityPairs,
      resumeFromCheckpoint = false,
      targetAnonIds,
    }: {
      apiKey: string;
      config: AuditConfig;
      records: StudentRecordRow[];
      rosterMap: LocalRosterMap;
      localFlagsByAnonId: Record<string, LocalAuditFlags>;
      similarityPairs: SimilarityPair[];
      resumeFromCheckpoint?: boolean;
      targetAnonIds?: string[];
    }) => {
      if (!apiKey.trim()) {
        setErrorMessage('AI 문맥 감사를 실행하려면 상단에서 Google AI Studio API 키를 입력해 주세요.');
        setQueueStatus('error');
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setQueueStatus('running');
      setErrorMessage(null);

      const isIncremental = Boolean(targetAnonIds && targetAnonIds.length > 0);
      const baseCompleted = isIncremental
        ? completedAnonIds
        : resumeFromCheckpoint
          ? savedCheckpoint?.completedAnonIds ?? completedAnonIds
          : [];
      const baseFindings = isIncremental
        ? aiFindingsByAnonId
        : resumeFromCheckpoint
          ? savedCheckpoint?.findingsByAnonId ?? aiFindingsByAnonId
          : {};
      const baseHashes = isIncremental
        ? auditedTextHashByAnonId
        : resumeFromCheckpoint
          ? savedCheckpoint?.auditedTextHashByAnonId ?? auditedTextHashByAnonId
          : {};

      if (resumeFromCheckpoint && savedCheckpoint && !isIncremental) {
        setAiFindingsByAnonId(savedCheckpoint.findingsByAnonId);
        setCompletedAnonIds(savedCheckpoint.completedAnonIds);
        if (savedCheckpoint.auditedTextHashByAnonId) {
          setAuditedTextHashByAnonId(savedCheckpoint.auditedTextHashByAnonId);
        }
      } else if (!resumeFromCheckpoint && !isIncremental) {
        setAiFindingsByAnonId({});
        setCompletedAnonIds([]);
        setAuditedTextHashByAnonId({});
        setQualityStats(null);
      }

      try {
        const result = await runStage1AndStage3Audit({
          apiKey,
          config,
          records,
          rosterMap,
          localFlagsByAnonId,
          similarityPairs,
          existingCompletedAnonIds: baseCompleted,
          existingFindingsByAnonId: baseFindings,
          existingAuditedHashes: baseHashes,
          targetAnonIds,
          signal: controller.signal,
          onProgress: (p) => setProgress(p),
          onBatchComplete: (batchIds, nextFindings, nextHashes) => {
            setAiFindingsByAnonId(nextFindings);
            setCompletedAnonIds((prev) => Array.from(new Set([...prev, ...batchIds])));
            setAuditedTextHashByAnonId(nextHashes);
          },
        });

        setAiFindingsByAnonId(result.findingsByAnonId);
        setCompletedAnonIds(result.completedAnonIds);
        setAuditedTextHashByAnonId(result.auditedTextHashByAnonId);
        setQualityStats(result.qualityStats);
        setSavedCheckpoint(null);
        setQueueStatus('completed');
      } catch (err) {
        if (isAbortError(err)) {
          setQueueStatus('paused');
          const cp = await loadAuditCheckpoint();
          if (cp) setSavedCheckpoint(cp);
          return;
        }
        const msg = err instanceof Error ? err.message : 'AI 배치 감사 중 알 수 없는 오류가 발생했습니다.';
        setErrorMessage(msg);
        setQueueStatus('error');
        const cp = await loadAuditCheckpoint();
        if (cp) setSavedCheckpoint(cp);
      }
    },
    [aiFindingsByAnonId, auditedTextHashByAnonId, completedAnonIds, savedCheckpoint]
  );

  const pauseAudit = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const resetAiState = useCallback(async () => {
    abortRef.current?.abort();
    setQueueStatus('idle');
    setProgress(null);
    setErrorMessage(null);
    setAiFindingsByAnonId({});
    setCompletedAnonIds([]);
    setAuditedTextHashByAnonId({});
    setQualityStats(null);
    setRewriteByAnonId({});
    setRewriteError(null);
    setSavedCheckpoint(null);
    await clearAuditCheckpoint();
  }, []);

  const generateAiRewrite = useCallback(
    async ({
      apiKey,
      anonId,
      draftText,
      config,
      rosterMap,
      localFlags,
      relatedSimilarityPairs,
      rewriteMode = 'MINIMAL_FIX',
      customTerms = [],
    }: {
      apiKey: string;
      anonId: string;
      draftText: string;
      config: AuditConfig;
      rosterMap: LocalRosterMap;
      localFlags?: LocalAuditFlags;
      relatedSimilarityPairs?: SimilarityPair[];
      rewriteMode?: RewriteMode;
      customTerms?: CustomForbiddenTerm[];
    }) => {
      if (!apiKey.trim()) {
        setRewriteError('AI 최소 수정안 제안을 사용하려면 Google AI Studio API 키를 입력해 주세요.');
        return;
      }

      setRewritingAnonId(anonId);
      setRewriteError(null);
      try {
        const suggestion = await requestAiRewriteSuggestion({
          apiKey,
          anonId,
          draftText,
          config,
          rosterMap,
          localFlags,
          aiFindings: aiFindingsByAnonId[anonId] ?? [],
          relatedSimilarityPairs,
          rewriteMode,
          customTerms,
        });
        setRewriteByAnonId((prev) => ({ ...prev, [anonId]: suggestion }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : '수정안 생성 중 오류가 발생했습니다.';
        setRewriteError(msg);
      } finally {
        setRewritingAnonId(null);
      }
    },
    [aiFindingsByAnonId]
  );

  const generateLocalQuickRewrite = useCallback(
    (anonId: string, draftText: string, maxBytes: number) => {
      setRewriteError(null);
      const { suggestedText, changeSummary } = buildLocalFormatFix(draftText);
      const verified = countNeisBytes(suggestedText, { maxBytes });
      const suggestion: RewriteSuggestion = {
        anonId,
        originalText: draftText,
        suggestedText,
        verifiedBytes: verified.totalBytes,
        maxBytes,
        withinLimit: verified.totalBytes <= maxBytes,
        changeSummary,
        generatedBy: 'LOCAL',
        generatedAt: new Date().toISOString(),
      };
      setRewriteByAnonId((prev) => ({ ...prev, [anonId]: suggestion }));
    },
    []
  );

  const clearRewriteFor = useCallback((anonId: string) => {
    setRewriteByAnonId((prev) => {
      const next = { ...prev };
      delete next[anonId];
      return next;
    });
  }, []);

  const dismissSavedCheckpoint = useCallback(async () => {
    setSavedCheckpoint(null);
    await clearAuditCheckpoint();
  }, []);

  return {
    queueStatus,
    progress,
    errorMessage,
    aiFindingsByAnonId,
    completedAnonIds,
    auditedTextHashByAnonId,
    qualityStats,
    savedCheckpoint,
    rewritingAnonId,
    rewriteByAnonId,
    rewriteError,
    getDirtyAnonIds,
    isCheckpointCompatible,
    startOrResumeAudit,
    pauseAudit,
    resetAiState,
    generateAiRewrite,
    generateLocalQuickRewrite,
    clearRewriteFor,
    dismissSavedCheckpoint,
  };
}
