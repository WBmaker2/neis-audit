import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_AUDIT_CONFIG } from './constants/neisPresets';
import { SAMPLE_30_STUDENTS } from './constants/sampleDataset';
import type {
  AuditConfig,
  CustomForbiddenTerm,
  CustomRuleKind,
  DismissedFinding,
  DraftAutoSaveSnapshot,
  LocalRosterMap,
  PeerReviewComment,
  PeerReviewPackage,
  SimilarityPair,
  StudentFilterKey,
  StudentRecordRow,
  TabularPreviewData,
} from './types/neisAudit';
import {
  anonymizeImportedRows,
  buildAnonymizedPayloadPreview,
  maskTextForAi,
  type RawImportedStudentRow,
} from './services/local/localAnonymizer';
import { filterAuditRecords } from './services/local/auditSelectors';
import { countNeisBytes } from './services/local/neisByteCounter';
import { downloadNeisCsv } from './services/csv/neisCsvExporter';
import { downloadNeisXlsx } from './services/csv/neisXlsxExporter';
import { downloadAuditReportHwpx } from './services/hwpx/auditReportHwpxBuilder';
import { downloadPeerReviewPackage } from './services/export/peerReviewPackage';
import {
  clearAllLocalTraces,
  clearDraftAutoSave,
  deleteCustomForbiddenTerm,
  deleteSavedWorkspace,
  listCustomForbiddenTerms,
  listSavedWorkspaces,
  loadDraftAutoSave,
  loadStoredApiKey,
  loadTierNoticeState,
  persistApiKey,
  saveCustomForbiddenTerm,
  saveDraftAutoSave,
  saveNamedWorkspace,
  saveTierNoticeState,
} from './services/storage/auditSessionDb';
import { useLocalAudit } from './hooks/useLocalAudit';
import { useAiAuditQueue } from './hooks/useAiAuditQueue';
import { PrivacyNoticeBanner } from './components/PrivacyNoticeBanner';
import { ImportAndPresetPanel } from './components/ImportAndPresetPanel';
import { AuditSummaryKpiBar } from './components/AuditSummaryKpiBar';
import { StudentFilterList } from './components/StudentFilterList';
import { DiffEditorPane } from './components/DiffEditorPane';
import { SimilarityCompareModal } from './components/SimilarityCompareModal';
import { CustomDictionaryModal } from './components/CustomDictionaryModal';
import { QualityStatsModal } from './components/QualityStatsModal';
import { ColumnMappingPreviewModal } from './components/ColumnMappingPreviewModal';
import { BulkFixPreviewModal } from './components/BulkFixPreviewModal';
import { PeerReviewModal } from './components/PeerReviewModal';
import { estimateAiAuditCost } from './services/gemini/auditBatchQueue';
import { SimilarityClusterModal } from './components/SimilarityClusterModal';
import { NeisFocusPasteModal } from './components/NeisFocusPasteModal';
import { CrossSectionCompareModal } from './components/CrossSectionCompareModal';
import { WorkspaceSwitcherModal } from './components/WorkspaceSwitcherModal';
import { PrintableAuditReport } from './components/PrintableAuditReport';

interface HistoryEntry {
  records: StudentRecordRow[];
}

const MAX_UNDO_HISTORY = 30;

export function App() {
  const [config, setConfig] = useState<AuditConfig>(DEFAULT_AUDIT_CONFIG);
  const [records, setRecords] = useState<StudentRecordRow[]>([]);
  // Zero-PII 본안 유지: 실명·학번 매핑은 오직 브라우저 휘발성 메모리에만 보관 (스토리지 저장 금지)
  const [rosterMap, setRosterMap] = useState<LocalRosterMap>({});
  const [sourceLabel, setSourceLabel] = useState('');

  const [dismissedFindings, setDismissedFindings] = useState<DismissedFinding[]>([]);
  const [peerCommentsByAnonId, setPeerCommentsByAnonId] = useState<
    Record<string, PeerReviewComment>
  >({});

  // Undo / Redo 스택 + 수동 타이핑 디바운스 스냅샷 추적
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);
  const lastManualUndoRef = useRef<{ anonId: string; ts: number }>({ anonId: '', ts: 0 });

  const [selectedAnonId, setSelectedAnonId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<StudentFilterKey>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRealNames, setShowRealNames] = useState(false);

  // 오프라인 1차 감사 단독 모드 기본 활성화
  const [offlineOnly, setOfflineOnly] = useState(true);
  const [apiKey, setApiKey] = useState(() => loadStoredApiKey());
  const [rememberApiKey, setRememberApiKey] = useState(() => Boolean(loadStoredApiKey()));
  const [isPaidTier, setIsPaidTier] = useState(() => loadTierNoticeState().isPaidTier);

  const [customTerms, setCustomTerms] = useState<CustomForbiddenTerm[]>([]);
  const [savedDraftSnapshot, setSavedDraftSnapshot] =
    useState<DraftAutoSaveSnapshot | null>(null);
  const [savedWorkspaces, setSavedWorkspaces] = useState<DraftAutoSaveSnapshot[]>([]);

  // 모달 상태
  const [pendingPreview, setPendingPreview] = useState<TabularPreviewData | null>(null);
  const [customDictOpen, setCustomDictOpen] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [bulkFixOpen, setBulkFixOpen] = useState(false);
  const [peerModalOpen, setPeerModalOpen] = useState(false);
  const [clusterModalOpen, setClusterModalOpen] = useState(false);
  const [focusPasteOpen, setFocusPasteOpen] = useState(false);
  const [crossSectionOpen, setCrossSectionOpen] = useState(false);
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [activeSimilarityPair, setActiveSimilarityPair] = useState<SimilarityPair | null>(null);

  const [isExportingHwpx, setIsExportingHwpx] = useState(false);
  const [isExportingXlsx, setIsExportingXlsx] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const aiQueue = useAiAuditQueue();

  const localPolicyOptions = useMemo(
    () => ({
      schoolLevel: config.schoolLevel,
      sectionId: config.sectionId,
      endingPolicy: config.endingPolicy ?? 'NOMINAL_ONLY',
    }),
    [config.schoolLevel, config.sectionId, config.endingPolicy]
  );

  const {
    localFlagsByAnonId,
    similarityPairs,
    similarityPairsByAnonId,
    similarityClusters,
    isComputingSimilarity,
    dismissedKeySet,
    kpiSummary,
  } = useLocalAudit(
    records,
    config.maxBytes,
    customTerms,
    aiQueue.aiFindingsByAnonId,
    dismissedFindings,
    localPolicyOptions
  );

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((curr) => (curr === message ? null : curr));
    }, 3200);
  }, []);

  // 초기 로드: 커스텀 금지어 사전 + 익명 임시저장 스냅샷 + 멀티 워크스페이스 목록 확인
  useEffect(() => {
    void listCustomForbiddenTerms().then(setCustomTerms);
    void listSavedWorkspaces().then(setSavedWorkspaces);
    void loadDraftAutoSave().then((snap) => {
      if (snap && snap.records.length > 0) {
        setSavedDraftSnapshot(snap);
      }
    });
  }, []);

  // Zero-PII 익명 편집본 자동 임시저장 (500ms 디바운스, 실명·학번 절대 제외)
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (records.length === 0) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      const anonymizedForStorage = records.map((rec) => ({
        anonId: rec.anonId,
        index: rec.index,
        originalText: maskTextForAi(rec.originalText, rosterMap, { schoolName: config.schoolName }).maskedText,
        editedText: maskTextForAi(rec.editedText, rosterMap, { schoolName: config.schoolName }).maskedText,
        resolved: rec.resolved,
      }));
      void saveDraftAutoSave({
        updatedAt: new Date().toISOString(),
        sourceLabel,
        config,
        records: anonymizedForStorage,
        dismissedFindings,
        peerCommentsByAnonId,
      });
    }, 500);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [records, rosterMap, sourceLabel, config, dismissedFindings, peerCommentsByAnonId]);

  // 편집 변경사항 존재 시 실수 탭 이탈 방지
  const hasUnsavedEdits = useMemo(
    () => records.some((r) => r.editedText !== r.originalText || r.resolved),
    [records]
  );

  useEffect(() => {
    if (!hasUnsavedEdits) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedEdits]);

  // 바이트 상한 변경 시 레코드별 byteStatus 즉시 동기화
  useEffect(() => {
    setRecords((prev) =>
      prev.map((rec) => {
        const info = countNeisBytes(rec.editedText, { maxBytes: config.maxBytes });
        if (info.totalBytes === rec.byteCount && info.status === rec.byteStatus) {
          return rec;
        }
        return {
          ...rec,
          byteCount: info.totalBytes,
          byteStatus: info.status,
        };
      })
    );
  }, [config.maxBytes]);

  const pushUndoSnapshot = useCallback((currentRecords: StudentRecordRow[]) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), { records: currentRecords }]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((rPrev) => [...rPrev, { records }]);
      setRecords(last.records);
      showToast('직전 편집을 실행 취소했습니다.');
      return prev.slice(0, -1);
    });
  }, [records, showToast]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((uPrev) => [...uPrev, { records }]);
      setRecords(last.records);
      showToast('편집을 다시 실행했습니다.');
      return prev.slice(0, -1);
    });
  }, [records, showToast]);

  const handleApiKeyChange = (nextKey: string) => {
    setApiKey(nextKey);
    persistApiKey(nextKey, rememberApiKey);
  };

  const handleToggleRememberKey = (remember: boolean) => {
    setRememberApiKey(remember);
    persistApiKey(apiKey, remember);
  };

  const handleTogglePaidTier = (paid: boolean) => {
    setIsPaidTier(paid);
    saveTierNoticeState(true, paid);
  };

  const handleImportRows = useCallback(
    (rawRows: RawImportedStudentRow[], metaLabel: string) => {
      const { records: nextRecords, rosterMap: nextRoster } = anonymizeImportedRows(
        rawRows,
        config.maxBytes
      );
      setRecords(nextRecords);
      setRosterMap(nextRoster);
      setSourceLabel(metaLabel);
      setDismissedFindings([]);
      setPeerCommentsByAnonId({});
      setUndoStack([]);
      setRedoStack([]);
      setSelectedAnonId(nextRecords[0]?.anonId ?? null);
      setActiveFilter('ALL');
      setSearchQuery('');
      setPendingPreview(null);
      void aiQueue.resetAiState();
      showToast(`${metaLabel} 불러오기 완료 — 1차 로컬 감사 즉시 반영됨`);
    },
    [config.maxBytes, aiQueue, showToast]
  );

  const handleRestoreDraftSnapshot = useCallback(() => {
    if (!savedDraftSnapshot) return;
    const restoredRecords: StudentRecordRow[] = savedDraftSnapshot.records.map((r) => {
      const byteInfo = countNeisBytes(r.editedText, {
        maxBytes: savedDraftSnapshot.config.maxBytes,
      });
      return {
        anonId: r.anonId,
        index: r.index,
        originalText: r.originalText,
        editedText: r.editedText,
        maskedForAiText: r.editedText,
        maskedNameCount: 0,
        byteCount: byteInfo.totalBytes,
        byteStatus: byteInfo.status,
        resolved: r.resolved,
      };
    });
    setConfig(savedDraftSnapshot.config);
    setRecords(restoredRecords);
    setRosterMap({});
    setSourceLabel(savedDraftSnapshot.sourceLabel || '익명 임시저장 복구본');
    setDismissedFindings(savedDraftSnapshot.dismissedFindings ?? []);
    setPeerCommentsByAnonId(
      savedDraftSnapshot.peerCommentsByAnonId &&
        !Array.isArray(savedDraftSnapshot.peerCommentsByAnonId)
        ? savedDraftSnapshot.peerCommentsByAnonId
        : {}
    );
    setSelectedAnonId(restoredRecords[0]?.anonId ?? null);
    setSavedDraftSnapshot(null);
    showToast(`익명 임시저장본(${restoredRecords.length}명)을 복구했습니다.`);
  }, [savedDraftSnapshot, showToast]);

  const handleDismissDraftSnapshot = useCallback(() => {
    setSavedDraftSnapshot(null);
    void clearDraftAutoSave();
  }, []);

  const handleLoadSampleDataset = useCallback(() => {
    handleImportRows(SAMPLE_30_STUDENTS, '30명 검증 샘플(위반 10종 포함)');
  }, [handleImportRows]);

  const handleChangeText = useCallback(
    (anonId: string, nextText: string, recordUndo = false) => {
      const byteInfo = countNeisBytes(nextText, { maxBytes: config.maxBytes });
      const { maskedText, maskedCount } = maskTextForAi(nextText, rosterMap, {
        schoolName: config.schoolName,
      });
      const now = Date.now();
      const shouldAutoRecordUndo =
        !recordUndo &&
        (lastManualUndoRef.current.anonId !== anonId ||
          now - lastManualUndoRef.current.ts > 1200);

      if (recordUndo || shouldAutoRecordUndo) {
        lastManualUndoRef.current = { anonId, ts: now };
      }

      setRecords((prev) => {
        if (recordUndo || shouldAutoRecordUndo) {
          pushUndoSnapshot(prev);
        }
        return prev.map((rec) =>
          rec.anonId === anonId
            ? {
                ...rec,
                editedText: nextText,
                maskedForAiText: maskedText,
                maskedNameCount: maskedCount,
                byteCount: byteInfo.totalBytes,
                byteStatus: byteInfo.status,
              }
            : rec
        );
      });
    },
    [config.maxBytes, config.schoolName, rosterMap, pushUndoSnapshot]
  );

  const handleBulkApplyFixes = useCallback(
    (updates: Array<{ anonId: string; nextText: string }>) => {
      if (updates.length === 0) return;
      const map = new Map(updates.map((u) => [u.anonId, u.nextText]));
      setRecords((prev) => {
        pushUndoSnapshot(prev);
        return prev.map((rec) => {
          const nextText = map.get(rec.anonId);
          if (nextText === undefined) return rec;
          const byteInfo = countNeisBytes(nextText, { maxBytes: config.maxBytes });
          const { maskedText, maskedCount } = maskTextForAi(nextText, rosterMap);
          return {
            ...rec,
            editedText: nextText,
            maskedForAiText: maskedText,
            maskedNameCount: maskedCount,
            byteCount: byteInfo.totalBytes,
            byteStatus: byteInfo.status,
          };
        });
      });
      showToast(`${updates.length}명의 어미·오타·형식을 일괄 정리했습니다 (Undo 가능).`);
    },
    [config.maxBytes, rosterMap, pushUndoSnapshot, showToast]
  );

  const handleResetToOriginal = useCallback(
    (anonId: string) => {
      const target = records.find((r) => r.anonId === anonId);
      if (!target) return;
      handleChangeText(anonId, target.originalText, true);
      aiQueue.clearRewriteFor(anonId);
      showToast(`${anonId} 본문을 원문으로 복원했습니다.`);
    },
    [records, handleChangeText, aiQueue, showToast]
  );

  const handleToggleResolved = useCallback((anonId: string) => {
    setRecords((prev) =>
      prev.map((rec) =>
        rec.anonId === anonId ? { ...rec, resolved: !rec.resolved } : rec
      )
    );
  }, []);

  const handleApplyRewrite = useCallback(
    (anonId: string, suggestedText: string) => {
      handleChangeText(anonId, suggestedText, true);
      aiQueue.clearRewriteFor(anonId);
      showToast(`${anonId} 수정안을 본문에 적용하고 바이트를 재검증했습니다.`);
    },
    [handleChangeText, aiQueue, showToast]
  );

  const handleDismissFinding = useCallback(
    (
      findingKey: string,
      anonId: string,
      categoryLabel: string,
      matchedText: string,
      reason: string
    ) => {
      setDismissedFindings((prev) => {
        if (prev.some((d) => d.findingKey === findingKey)) return prev;
        return [
          ...prev,
          {
            findingKey,
            anonId,
            categoryLabel,
            matchedText,
            reason,
            dismissedAt: new Date().toISOString(),
          },
        ];
      });
      showToast(`"${matchedText}" 항목을 예외 승인(오탐 무시) 처리했습니다.`);
    },
    [showToast]
  );

  const handleRestoreDismissedFinding = useCallback((findingKey: string) => {
    setDismissedFindings((prev) => prev.filter((d) => d.findingKey !== findingKey));
  }, []);

  const handleUpdatePeerComment = useCallback(
    (anonId: string, note: string, approved: boolean, suggestedText?: string) => {
      setPeerCommentsByAnonId((prev) => ({
        ...prev,
        [anonId]: {
          anonId,
          note,
          approved,
          updatedAt: new Date().toISOString(),
          suggestedText: suggestedText !== undefined ? suggestedText : prev[anonId]?.suggestedText,
        },
      }));
    },
    []
  );

  const filteredRecords = useMemo(
    () =>
      filterAuditRecords({
        records,
        rosterMap,
        localFlagsByAnonId,
        aiFindingsByAnonId: aiQueue.aiFindingsByAnonId,
        similarityPairsByAnonId,
        dismissedKeySet,
        activeFilter,
        searchQuery,
        showRealNames,
      }),
    [
      records,
      rosterMap,
      localFlagsByAnonId,
      aiQueue.aiFindingsByAnonId,
      similarityPairsByAnonId,
      dismissedKeySet,
      activeFilter,
      searchQuery,
      showRealNames,
    ]
  );

  const moveSelection = useCallback(
    (delta: number) => {
      const navList = filteredRecords.length > 0 ? filteredRecords : records;
      if (navList.length === 0) return;
      const idx = navList.findIndex((r) => r.anonId === selectedAnonId);
      const curr = idx >= 0 ? idx : 0;
      const nextIdx = Math.max(0, Math.min(navList.length - 1, curr + delta));
      setSelectedAnonId(navList[nextIdx].anonId);
    },
    [filteredRecords, records, selectedAnonId]
  );

  const handleCopyAndNext = useCallback(
    async (anonId: string) => {
      const target = records.find((r) => r.anonId === anonId);
      if (!target) return;
      try {
        await navigator.clipboard.writeText(target.editedText);
      } catch {
        const area = document.createElement('textarea');
        area.value = target.editedText;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      const navList = filteredRecords.length > 0 ? filteredRecords : records;
      const idx = navList.findIndex((r) => r.anonId === anonId);
      if (idx >= 0 && idx + 1 < navList.length) {
        setSelectedAnonId(navList[idx + 1].anonId);
        showToast(`${anonId} 복사 완료 → ${navList[idx + 1].anonId}로 이동했습니다.`);
      } else {
        showToast(`${anonId} 복사 완료 (현재 목록의 마지막 학생입니다).`);
      }
    },
    [filteredRecords, records, showToast]
  );

  // 키보드 단축키: Alt+↑/↓ 학생 이동, Alt+Enter 점검 완료 후 다음, Alt+C 복사 후 다음
  useEffect(() => {
    if (records.length === 0) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveSelection(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveSelection(-1);
      } else if (e.key === 'Enter' && selectedAnonId) {
        e.preventDefault();
        setRecords((prev) =>
          prev.map((r) => (r.anonId === selectedAnonId ? { ...r, resolved: true } : r))
        );
        moveSelection(1);
        showToast(`${selectedAnonId} 점검 완료 → 다음 학생으로 이동`);
      } else if ((e.key === 'c' || e.key === 'C') && selectedAnonId) {
        e.preventDefault();
        void handleCopyAndNext(selectedAnonId);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [records.length, selectedAnonId, moveSelection, handleCopyAndNext, showToast]);

  const handleAddCustomTerm = async (
    keyword: string,
    reason: string,
    kind: CustomRuleKind = 'FORBIDDEN',
    replacement?: string
  ) => {
    const newTerm: CustomForbiddenTerm = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      keyword,
      reason,
      createdAt: new Date().toISOString(),
      kind,
      replacement,
    };
    await saveCustomForbiddenTerm(newTerm);
    setCustomTerms((prev) => [...prev, newTerm]);
    const label =
      kind === 'ALLOWLIST'
        ? '교내 허용어'
        : kind === 'COMMON_ACTIVITY'
          ? '공통 활동 문구(중복 제외)'
          : '커스텀 금지어';
    showToast(`${label} "${keyword.slice(0, 24)}" 등록됨`);
  };

  const handleImportCustomTerms = async (incoming: CustomForbiddenTerm[]) => {
    const existingKeys = new Set(
      customTerms.map((t) => `${t.kind ?? 'FORBIDDEN'}::${t.keyword.trim().toLowerCase()}`)
    );
    const added: CustomForbiddenTerm[] = [];
    for (const term of incoming) {
      const k = `${term.kind ?? 'FORBIDDEN'}::${term.keyword.trim().toLowerCase()}`;
      if (existingKeys.has(k)) continue;
      existingKeys.add(k);
      await saveCustomForbiddenTerm(term);
      added.push(term);
    }
    if (added.length > 0) {
      setCustomTerms((prev) => [...prev, ...added]);
    }
    showToast(`학교 룰팩에서 신규 규칙 ${added.length}건을 적용했습니다.`);
  };

  const handleExcludeCommonPhrase = (phrase: string) => {
    void handleAddCustomTerm(
      phrase,
      '수행평가/공통 활동 문구로 중복 비교에서 제외됨',
      'COMMON_ACTIVITY'
    );
  };

  const handleDeleteCustomTerm = async (id: string) => {
    await deleteCustomForbiddenTerm(id);
    setCustomTerms((prev) => prev.filter((t) => t.id !== id));
  };

  const handleExportPeerPackage = () => {
    try {
      downloadPeerReviewPackage({
        config,
        peerReviewerName: config.peerReviewerName ?? '',
        records,
        rosterMap,
        dismissedFindings,
        aiFindingsByAnonId: aiQueue.aiFindingsByAnonId,
        peerCommentsByAnonId,
      });
      showToast('Zero-PII 익명 교차점검 패키지(.neisaudit.json)를 내려받았습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '교차점검 패키지 생성 실패');
    }
  };

  const handleImportPeerPackage = (
    pkg: PeerReviewPackage,
    mode: 'LOAD_AS_PEER' | 'MERGE_FEEDBACK'
  ) => {
    if (mode === 'LOAD_AS_PEER') {
      const loaded: StudentRecordRow[] = pkg.records.map((r) => {
        const byteInfo = countNeisBytes(r.editedText, { maxBytes: pkg.config.maxBytes });
        return {
          anonId: r.anonId,
          index: r.index,
          originalText: r.originalText,
          editedText: r.editedText,
          maskedForAiText: r.editedText,
          maskedNameCount: 0,
          byteCount: byteInfo.totalBytes,
          byteStatus: byteInfo.status,
          resolved: r.resolved,
        };
      });
      setConfig({ ...pkg.config, peerReviewerName: pkg.peerReviewerName || pkg.config.peerReviewerName });
      setRecords(loaded);
      setRosterMap({});
      setDismissedFindings(pkg.dismissedFindings);
      setPeerCommentsByAnonId(pkg.peerCommentsByAnonId);
      setSelectedAnonId(loaded[0]?.anonId ?? null);
      showToast(`교차점검 익명 패키지(${loaded.length}명)를 열었습니다.`);
      return;
    }

    // MERGE_FEEDBACK: 로컬 실명 매핑(rosterMap)은 유지하고 교차점검자 의견·예외 승인만 병합
    setConfig((prev) => ({
      ...prev,
      peerReviewerName: pkg.peerReviewerName || prev.peerReviewerName,
    }));
    setPeerCommentsByAnonId((prev) => ({ ...prev, ...pkg.peerCommentsByAnonId }));
    setDismissedFindings((prev) => {
      const existingKeys = new Set(prev.map((d) => d.findingKey));
      const merged = [...prev];
      for (const item of pkg.dismissedFindings) {
        if (!existingKeys.has(item.findingKey)) merged.push(item);
      }
      return merged;
    });
    const commentCount = Object.values(pkg.peerCommentsByAnonId).filter(
      (c) => c.note.trim() || c.approved || Boolean(c.suggestedText?.trim())
    ).length;
    const suggestionCount = Object.values(pkg.peerCommentsByAnonId).filter((c) =>
      Boolean(c.suggestedText?.trim())
    ).length;
    showToast(
      `교차점검 의견 ${commentCount}건(수정 제안 ${suggestionCount}건 포함)을 현재 세션(실명 유지)에 병합했습니다.`
    );
  };

  const handleExportCsv = () => {
    if (records.length === 0) return;
    downloadNeisCsv(records, rosterMap, config);
    showToast('브라우저 로컬에서 실명과 원본 열을 재결합한 NEIS CSV(UTF-8 BOM)를 내려받았습니다.');
  };

  const handleExportXlsx = async () => {
    if (records.length === 0) return;
    setIsExportingXlsx(true);
    try {
      await downloadNeisXlsx(records, rosterMap, config, kpiSummary);
      showToast('원본 열을 보존하고 실명을 로컬 재결합한 NEIS XLSX 워크북을 내려받았습니다.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '.xlsx 생성 중 오류가 발생했습니다.');
    } finally {
      setIsExportingXlsx(false);
    }
  };

  const handleExportHwpx = async () => {
    if (records.length === 0) return;
    setIsExportingHwpx(true);
    try {
      await downloadAuditReportHwpx({
        config,
        records,
        localFlagsByAnonId,
        aiFindingsByAnonId: aiQueue.aiFindingsByAnonId,
        similarityPairs,
        qualityStats: aiQueue.qualityStats,
        dismissedFindings,
        peerCommentsByAnonId,
        generatedAtIso: new Date().toISOString(),
      });
      showToast('익명 집계 기반 자체 점검 결과서(.hwpx)를 생성해 내려받았습니다.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : '.hwpx 문서 생성 중 오류가 발생했습니다.'
      );
    } finally {
      setIsExportingHwpx(false);
    }
  };

  const handleSaveNamedWorkspace = useCallback(
    async (title: string) => {
      if (records.length === 0) return;
      const maskOpts = { schoolName: config.schoolName };
      const anonymized = records.map((rec) => ({
        anonId: rec.anonId,
        index: rec.index,
        originalText: maskTextForAi(rec.originalText, rosterMap, maskOpts).maskedText,
        editedText: maskTextForAi(rec.editedText, rosterMap, maskOpts).maskedText,
        resolved: rec.resolved,
      }));
      await saveNamedWorkspace({
        updatedAt: new Date().toISOString(),
        sourceLabel: title,
        config,
        records: anonymized,
        dismissedFindings,
        peerCommentsByAnonId,
      });
      const updatedList = await listSavedWorkspaces();
      setSavedWorkspaces(updatedList);
      showToast(`"${title}" 익명 워크스페이스(${records.length}명)를 저장했습니다.`);
    },
    [records, rosterMap, config, dismissedFindings, peerCommentsByAnonId, showToast]
  );

  const handleLoadNamedWorkspace = useCallback(
    (ws: DraftAutoSaveSnapshot) => {
      const restored: StudentRecordRow[] = ws.records.map((r) => {
        const byteInfo = countNeisBytes(r.editedText, { maxBytes: ws.config.maxBytes });
        return {
          anonId: r.anonId,
          index: r.index,
          originalText: r.originalText,
          editedText: r.editedText,
          maskedForAiText: r.editedText,
          maskedNameCount: 0,
          byteCount: byteInfo.totalBytes,
          byteStatus: byteInfo.status,
          resolved: r.resolved,
        };
      });
      setConfig(ws.config);
      setRecords(restored);
      setRosterMap({});
      setSourceLabel(ws.sourceLabel);
      setDismissedFindings(ws.dismissedFindings ?? []);
      setPeerCommentsByAnonId(
        ws.peerCommentsByAnonId && !Array.isArray(ws.peerCommentsByAnonId)
          ? ws.peerCommentsByAnonId
          : {}
      );
      setUndoStack([]);
      setRedoStack([]);
      setSelectedAnonId(restored[0]?.anonId ?? null);
      setActiveFilter('ALL');
      setSearchQuery('');
      void aiQueue.resetAiState();
      showToast(`"${ws.sourceLabel}" 익명 워크스페이스(${restored.length}명)를 열었습니다.`);
    },
    [aiQueue, showToast]
  );

  const handleDeleteNamedWorkspace = useCallback(
    async (sessionId: string) => {
      await deleteSavedWorkspace(sessionId);
      const updated = await listSavedWorkspaces();
      setSavedWorkspaces(updated);
      showToast('저장된 워크스페이스를 삭제했습니다.');
    },
    [showToast]
  );

  const handlePurgeAllTraces = useCallback(async () => {
    const confirmed = window.confirm(
      '공용 PC 퇴근 전 흔적 지우기를 실행할까요?\nAPI 키, 임시저장본, 배치 체크포인트, 현재 메모리의 학생 명부가 모두 즉시 삭제됩니다. (교내 커스텀 금지어 사전은 유지됩니다)'
    );
    if (!confirmed) return;
    await clearAllLocalTraces({ includeCustomRules: false });
    await aiQueue.resetAiState();
    setApiKey('');
    setRememberApiKey(false);
    setRecords([]);
    setRosterMap({});
    setSourceLabel('');
    setDismissedFindings([]);
    setPeerCommentsByAnonId({});
    setUndoStack([]);
    setRedoStack([]);
    setSavedDraftSnapshot(null);
    setSavedWorkspaces([]);
    setSelectedAnonId(null);
    setShowRealNames(false);
    showToast('API 키, 임시저장본, 메모리 명부를 모두 안전하게 파기했습니다.');
  }, [aiQueue, showToast]);

  const handleChangeSchoolName = useCallback(
    (schoolName: string) => {
      setConfig((prev) => ({ ...prev, schoolName }));
      setRecords((prev) =>
        prev.map((rec) => {
          const { maskedText, maskedCount } = maskTextForAi(rec.editedText, rosterMap, {
            schoolName,
          });
          return {
            ...rec,
            maskedForAiText: maskedText,
            maskedNameCount: maskedCount,
          };
        })
      );
    },
    [rosterMap]
  );

  const payloadPreview = useMemo(() => {
    if (records.length === 0) return null;
    return buildAnonymizedPayloadPreview(records, rosterMap, {
      schoolName: config.schoolName,
      maxSamples: 5,
    });
  }, [records, rosterMap, config.schoolName]);

  const dirtyAnonIds = useMemo(
    () => aiQueue.getDirtyAnonIds(records),
    [aiQueue, records]
  );

  const aiCostEstimate = useMemo(
    () => (records.length > 0 ? estimateAiAuditCost(records) : null),
    [records]
  );

  const checkpointCompatible = useMemo(
    () => aiQueue.isCheckpointCompatible(records),
    [aiQueue, records]
  );

  const selectedRecord = useMemo(
    () => records.find((r) => r.anonId === selectedAnonId) ?? filteredRecords[0] ?? records[0] ?? null,
    [records, filteredRecords, selectedAnonId]
  );

  const maskedNameCountTotal = useMemo(
    () => records.reduce((acc, r) => acc + r.maskedNameCount, 0),
    [records]
  );

  const simModalRecordA = activeSimilarityPair
    ? records.find((r) => r.anonId === activeSimilarityPair.anonIdA) ?? null
    : null;
  const simModalRecordB = activeSimilarityPair
    ? records.find((r) => r.anonId === activeSimilarityPair.anonIdB) ?? null
    : null;

  return (
    <>
      <div className="no-print min-h-screen flex flex-col bg-[#F6F7F9] text-[#0F172A]">
        <PrivacyNoticeBanner
          offlineOnly={offlineOnly}
          onToggleOfflineOnly={setOfflineOnly}
          apiKey={apiKey}
          onChangeApiKey={handleApiKeyChange}
          rememberApiKey={rememberApiKey}
          onToggleRememberApiKey={handleToggleRememberKey}
          isPaidTier={isPaidTier}
          onTogglePaidTier={handleTogglePaidTier}
          customTermCount={customTerms.length}
          onOpenCustomDict={() => setCustomDictOpen(true)}
          maskedNameCountTotal={maskedNameCountTotal}
          schoolName={config.schoolName ?? ''}
          onChangeSchoolName={handleChangeSchoolName}
          payloadPreview={payloadPreview}
          onPurgeAllTraces={() => void handlePurgeAllTraces()}
        />

        <ImportAndPresetPanel
          config={config}
          onChangeConfig={setConfig}
          hasRecords={records.length > 0}
          recordCount={records.length}
          savedDraftSnapshot={savedDraftSnapshot}
          onRestoreDraftSnapshot={handleRestoreDraftSnapshot}
          onDismissDraftSnapshot={handleDismissDraftSnapshot}
          onFilePreviewReady={setPendingPreview}
          onImportRows={handleImportRows}
          onLoadSampleDataset={handleLoadSampleDataset}
          onOpenPeerReviewModal={() => setPeerModalOpen(true)}
          savedWorkspaceCount={savedWorkspaces.length}
          onOpenWorkspaceModal={() => setWorkspaceModalOpen(true)}
        />

        {records.length > 0 && (
          <>
            <AuditSummaryKpiBar
              kpi={kpiSummary}
              activeFilter={activeFilter}
              onSelectFilter={setActiveFilter}
              isComputingSimilarity={isComputingSimilarity}
              offlineOnly={offlineOnly}
              hasApiKey={Boolean(apiKey.trim())}
              queueStatus={aiQueue.queueStatus}
              progress={aiQueue.progress}
              aiErrorMessage={aiQueue.errorMessage}
              savedCheckpoint={aiQueue.savedCheckpoint}
              checkpointCompatible={checkpointCompatible}
              dirtyStudentCount={dirtyAnonIds.length}
              aiCostEstimate={aiCostEstimate}
              qualityStats={aiQueue.qualityStats}
              onRunAiAudit={(resume) => {
                void aiQueue.startOrResumeAudit({
                  apiKey,
                  config,
                  records,
                  rosterMap,
                  localFlagsByAnonId,
                  similarityPairs,
                  resumeFromCheckpoint: resume,
                });
              }}
              onRunDirtyAiAudit={() => {
                if (dirtyAnonIds.length === 0) return;
                void aiQueue.startOrResumeAudit({
                  apiKey,
                  config,
                  records,
                  rosterMap,
                  localFlagsByAnonId,
                  similarityPairs,
                  targetAnonIds: dirtyAnonIds,
                });
              }}
              onPauseAiAudit={aiQueue.pauseAudit}
              onOpenQualityStats={() => setStatsModalOpen(true)}
              onOpenBulkFix={() => setBulkFixOpen(true)}
              onOpenPeerReview={() => setPeerModalOpen(true)}
              onOpenSimilarityClusters={() => setClusterModalOpen(true)}
              similarityClusterCount={similarityClusters.length}
              onOpenCrossSectionCompare={() => setCrossSectionOpen(true)}
              onOpenFocusPaste={() => setFocusPasteOpen(true)}
              onPrintReport={() => window.print()}
              onExportCsv={handleExportCsv}
              onExportXlsx={() => void handleExportXlsx()}
              isExportingXlsx={isExportingXlsx}
              onExportHwpx={() => void handleExportHwpx()}
              isExportingHwpx={isExportingHwpx}
            />

            {/* 2-Pane 마감 감사 & Diff 워크스페이스 (좌 32% / 우 68%) */}
            <div className="mx-auto flex w-full max-w-[1520px] flex-1 flex-col lg:grid lg:grid-cols-[32%_68%]">
              <StudentFilterList
                records={records}
                filteredRecords={filteredRecords}
                rosterMap={rosterMap}
                maxBytes={config.maxBytes}
                localFlagsByAnonId={localFlagsByAnonId}
                aiFindingsByAnonId={aiQueue.aiFindingsByAnonId}
                similarityPairsByAnonId={similarityPairsByAnonId}
                dismissedKeySet={dismissedKeySet}
                peerCommentsByAnonId={peerCommentsByAnonId}
                selectedAnonId={selectedRecord?.anonId ?? null}
                onSelectStudent={setSelectedAnonId}
                activeFilter={activeFilter}
                onSelectFilter={setActiveFilter}
                searchQuery={searchQuery}
                onSearchQueryChange={setSearchQuery}
                showRealNames={showRealNames}
                onToggleShowRealNames={setShowRealNames}
              />

              <DiffEditorPane
                record={selectedRecord}
                rosterMap={rosterMap}
                showRealNames={showRealNames}
                maxBytes={config.maxBytes}
                localFlags={
                  selectedRecord ? localFlagsByAnonId[selectedRecord.anonId] : undefined
                }
                aiFindings={
                  selectedRecord ? aiQueue.aiFindingsByAnonId[selectedRecord.anonId] ?? [] : []
                }
                similarityPairs={
                  selectedRecord ? similarityPairsByAnonId[selectedRecord.anonId] ?? [] : []
                }
                dismissedKeySet={dismissedKeySet}
                dismissedFindings={dismissedFindings}
                peerComment={
                  selectedRecord ? peerCommentsByAnonId[selectedRecord.anonId] : undefined
                }
                rewriteSuggestion={
                  selectedRecord ? aiQueue.rewriteByAnonId[selectedRecord.anonId] : undefined
                }
                isRewriting={
                  Boolean(selectedRecord && aiQueue.rewritingAnonId === selectedRecord.anonId)
                }
                rewriteError={aiQueue.rewriteError}
                offlineOnly={offlineOnly}
                hasApiKey={Boolean(apiKey.trim())}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onChangeText={(anonId, nextText, forceRecordUndo) =>
                  handleChangeText(anonId, nextText, Boolean(forceRecordUndo))
                }
                onResetToOriginal={handleResetToOriginal}
                onToggleResolved={handleToggleResolved}
                onCopyAndNext={(anonId) => void handleCopyAndNext(anonId)}
                onDismissFinding={handleDismissFinding}
                onRestoreDismissedFinding={handleRestoreDismissedFinding}
                onUpdatePeerComment={handleUpdatePeerComment}
                onRequestAiRewrite={(anonId, mode) => {
                  const target = records.find((r) => r.anonId === anonId);
                  if (!target) return;
                  void aiQueue.generateAiRewrite({
                    apiKey,
                    anonId,
                    draftText: target.editedText,
                    config,
                    rosterMap,
                    localFlags: localFlagsByAnonId[anonId],
                    relatedSimilarityPairs: similarityPairsByAnonId[anonId],
                    rewriteMode: mode,
                    customTerms,
                  });
                }}
                onRequestLocalFix={(anonId) => {
                  const target = records.find((r) => r.anonId === anonId);
                  if (!target) return;
                  aiQueue.generateLocalQuickRewrite(anonId, target.editedText, config.maxBytes);
                }}
                onApplyRewrite={handleApplyRewrite}
                onDiscardRewrite={aiQueue.clearRewriteFor}
                onOpenSimilarityModal={setActiveSimilarityPair}
              />
            </div>
          </>
        )}

        {/* Native <dialog> Modals */}
        <ColumnMappingPreviewModal
          preview={pendingPreview}
          onConfirm={handleImportRows}
          onClose={() => setPendingPreview(null)}
        />

        <SimilarityCompareModal
          pair={activeSimilarityPair}
          recordA={simModalRecordA}
          recordB={simModalRecordB}
          rosterMap={rosterMap}
          config={config}
          showRealNames={showRealNames}
          maxBytes={config.maxBytes}
          offlineOnly={offlineOnly}
          apiKey={apiKey}
          onChangeText={(anonId, nextText) => handleChangeText(anonId, nextText, false)}
          onClose={() => setActiveSimilarityPair(null)}
        />

        <BulkFixPreviewModal
          open={bulkFixOpen}
          records={records}
          rosterMap={rosterMap}
          showRealNames={showRealNames}
          onApplyAll={handleBulkApplyFixes}
          onClose={() => setBulkFixOpen(false)}
        />

        <PeerReviewModal
          open={peerModalOpen}
          hasRecords={records.length > 0}
          peerReviewerName={config.peerReviewerName ?? ''}
          onChangePeerReviewerName={(name) =>
            setConfig((prev) => ({ ...prev, peerReviewerName: name }))
          }
          onExportPackage={handleExportPeerPackage}
          onImportPackage={handleImportPeerPackage}
          onClose={() => setPeerModalOpen(false)}
        />

        <CustomDictionaryModal
          open={customDictOpen}
          terms={customTerms}
          schoolName={config.schoolName}
          onAddTerm={handleAddCustomTerm}
          onImportTerms={handleImportCustomTerms}
          onDeleteTerm={handleDeleteCustomTerm}
          onClose={() => setCustomDictOpen(false)}
        />

        <SimilarityClusterModal
          open={clusterModalOpen}
          clusters={similarityClusters}
          pairs={similarityPairs}
          rosterMap={rosterMap}
          showRealNames={showRealNames}
          onOpenPair={setActiveSimilarityPair}
          onExcludeCommonPhrase={handleExcludeCommonPhrase}
          onClose={() => setClusterModalOpen(false)}
        />

        <NeisFocusPasteModal
          open={focusPasteOpen}
          filteredRecords={filteredRecords}
          selectedRecord={selectedRecord}
          rosterMap={rosterMap}
          showRealNames={showRealNames}
          maxBytes={config.maxBytes}
          onSelectStudent={setSelectedAnonId}
          onCopyAndNext={(anonId) => void handleCopyAndNext(anonId)}
          onToggleResolved={handleToggleResolved}
          onClose={() => setFocusPasteOpen(false)}
        />

        <CrossSectionCompareModal
          open={crossSectionOpen}
          currentSectionName={config.sectionName}
          records={records}
          rosterMap={rosterMap}
          showRealNames={showRealNames}
          onJumpToStudent={(anonId) => {
            setActiveFilter('ALL');
            setSelectedAnonId(anonId);
          }}
          onClose={() => setCrossSectionOpen(false)}
        />

        <WorkspaceSwitcherModal
          open={workspaceModalOpen}
          hasActiveRecords={records.length > 0}
          defaultTitle={config.subjectOrTitle || sourceLabel || config.sectionName}
          workspaces={savedWorkspaces}
          onSaveCurrentWorkspace={handleSaveNamedWorkspace}
          onLoadWorkspace={handleLoadNamedWorkspace}
          onDeleteWorkspace={handleDeleteNamedWorkspace}
          onClose={() => setWorkspaceModalOpen(false)}
        />

        <QualityStatsModal
          stats={aiQueue.qualityStats}
          open={statsModalOpen}
          onClose={() => setStatsModalOpen(false)}
        />

        {/* Toast Notification */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-medium text-white shadow-lg"
          >
            {toastMessage}
          </div>
        )}
      </div>

      {/* A4 Print / PDF 전용 리포트 */}
      <PrintableAuditReport
        config={config}
        kpi={kpiSummary}
        records={records}
        localFlagsByAnonId={localFlagsByAnonId}
        similarityPairs={similarityPairs}
        dismissedFindings={dismissedFindings}
        peerCommentsByAnonId={peerCommentsByAnonId}
        qualityStats={aiQueue.qualityStats}
      />
    </>
  );
}

export default App;
