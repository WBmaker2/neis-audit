import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_AUDIT_CONFIG } from './constants/neisPresets';
import { SAMPLE_30_STUDENTS } from './constants/sampleDataset';
import {
  SAMPLE_ELEMENTARY_10,
  SAMPLE_MIDDLE_10,
} from './constants/elementaryMiddleSamples';
import type {
  AuditConfig,
  CustomForbiddenTerm,
  CustomRuleKind,
  DismissedFinding,
  DraftAutoSaveSnapshot,
  LocalRosterMap,
  PeerReviewComment,
  PeerReviewPackage,
  SchoolLevel,
  SimilarityPair,
  StudentFilterKey,
  StudentRecordRow,
  StudentSortKey,
  TabularPreviewData,
} from './types/neisAudit';
import {
  anonymizeImportedRows,
  buildAnonymizedPayloadPreview,
  maskTextForAi,
  type RawImportedStudentRow,
} from './services/local/localAnonymizer';
import {
  extractDistinctClasses,
  filterAuditRecords,
} from './services/local/auditSelectors';
import { computeLocalClassAnalytics } from './services/local/localClassAnalytics';
import { reattachLocalRoster } from './services/local/rosterReattacher';
import { countNeisBytes } from './services/local/neisByteCounter';
import { downloadNeisCsv } from './services/csv/neisCsvExporter';
import { downloadNeisXlsx } from './services/csv/neisXlsxExporter';
import { downloadAuditReportHwpx } from './services/hwpx/auditReportHwpxBuilder';
import { downloadPeerReviewPackage } from './services/export/peerReviewPackage';
import { estimateAiAuditCost } from './services/gemini/auditBatchQueue';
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
import { useAuditHistory } from './hooks/useAuditHistory';
import { PrivacyNoticeBanner } from './components/PrivacyNoticeBanner';
import { ImportAndPresetPanel } from './components/ImportAndPresetPanel';
import { AuditSummaryKpiBar } from './components/AuditSummaryKpiBar';
import { StudentFilterList } from './components/StudentFilterList';
import { DiffEditorPane } from './components/DiffEditorPane';
import { PrintableAuditReport } from './components/PrintableAuditReport';

// React.lazy 코드 스플리팅: 초기 메인 청크 경량화를 위해 모달 12종 지연 로딩
const ColumnMappingPreviewModal = lazy(() =>
  import('./components/ColumnMappingPreviewModal').then((m) => ({
    default: m.ColumnMappingPreviewModal,
  }))
);
const SimilarityCompareModal = lazy(() =>
  import('./components/SimilarityCompareModal').then((m) => ({
    default: m.SimilarityCompareModal,
  }))
);
const BulkFixPreviewModal = lazy(() =>
  import('./components/BulkFixPreviewModal').then((m) => ({
    default: m.BulkFixPreviewModal,
  }))
);
const PeerReviewModal = lazy(() =>
  import('./components/PeerReviewModal').then((m) => ({
    default: m.PeerReviewModal,
  }))
);
const CustomDictionaryModal = lazy(() =>
  import('./components/CustomDictionaryModal').then((m) => ({
    default: m.CustomDictionaryModal,
  }))
);
const QualityStatsModal = lazy(() =>
  import('./components/QualityStatsModal').then((m) => ({
    default: m.QualityStatsModal,
  }))
);
const LocalAnalyticsModal = lazy(() =>
  import('./components/LocalAnalyticsModal').then((m) => ({
    default: m.LocalAnalyticsModal,
  }))
);
const SimilarityClusterModal = lazy(() =>
  import('./components/SimilarityClusterModal').then((m) => ({
    default: m.SimilarityClusterModal,
  }))
);
const NeisFocusPasteModal = lazy(() =>
  import('./components/NeisFocusPasteModal').then((m) => ({
    default: m.NeisFocusPasteModal,
  }))
);
const CrossSectionCompareModal = lazy(() =>
  import('./components/CrossSectionCompareModal').then((m) => ({
    default: m.CrossSectionCompareModal,
  }))
);
const WorkspaceSwitcherModal = lazy(() =>
  import('./components/WorkspaceSwitcherModal').then((m) => ({
    default: m.WorkspaceSwitcherModal,
  }))
);
const GlobalFindReplaceModal = lazy(() =>
  import('./components/GlobalFindReplaceModal').then((m) => ({
    default: m.GlobalFindReplaceModal,
  }))
);
const PolicyQuickGuideModal = lazy(() =>
  import('./components/PolicyQuickGuideModal').then((m) => ({
    default: m.PolicyQuickGuideModal,
  }))
);

const DARK_MODE_KEY = 'neis_audit_dark_mode_v1';
const LARGE_FONT_KEY = 'neis_audit_large_font_v1';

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

  const [selectedAnonId, setSelectedAnonId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<StudentFilterKey>('ALL');
  const [sortKey, setSortKey] = useState<StudentSortKey>('INDEX_ASC');
  const [classFilter, setClassFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRealNames, setShowRealNames] = useState(false);

  // 야간 마감용 다크 테마 및 에디터 글자 크기 확대 옵션
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem(DARK_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [largeFont, setLargeFont] = useState(() => {
    try {
      return localStorage.getItem(LARGE_FONT_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('theme-dark', darkMode);
    try {
      localStorage.setItem(DARK_MODE_KEY, darkMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('editor-font-lg', largeFont);
    try {
      localStorage.setItem(LARGE_FONT_KEY, largeFont ? '1' : '0');
    } catch {
      // ignore
    }
  }, [largeFont]);

  // 오프라인 1차 감사 단독 모드 기본 활성화
  const [offlineOnly, setOfflineOnly] = useState(true);
  const [apiKey, setApiKey] = useState(() => loadStoredApiKey());
  const [rememberApiKey, setRememberApiKey] = useState(() => Boolean(loadStoredApiKey()));
  const [isPaidTier, setIsPaidTier] = useState(() => loadTierNoticeState().isPaidTier);

  const [customTerms, setCustomTerms] = useState<CustomForbiddenTerm[]>([]);
  const [savedDraftSnapshot, setSavedDraftSnapshot] =
    useState<DraftAutoSaveSnapshot | null>(null);
  const [savedWorkspaces, setSavedWorkspaces] = useState<DraftAutoSaveSnapshot[]>([]);

  // 모달 열림 상태
  const [pendingPreview, setPendingPreview] = useState<TabularPreviewData | null>(null);
  const [customDictOpen, setCustomDictOpen] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [localAnalyticsOpen, setLocalAnalyticsOpen] = useState(false);
  const [bulkFixOpen, setBulkFixOpen] = useState(false);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [peerModalOpen, setPeerModalOpen] = useState(false);
  const [clusterModalOpen, setClusterModalOpen] = useState(false);
  const [focusPasteOpen, setFocusPasteOpen] = useState(false);
  const [crossSectionOpen, setCrossSectionOpen] = useState(false);
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [policyGuideOpen, setPolicyGuideOpen] = useState(false);
  const [activeSimilarityPair, setActiveSimilarityPair] = useState<SimilarityPair | null>(null);

  const [isExportingHwpx, setIsExportingHwpx] = useState(false);
  const [isExportingXlsx, setIsExportingXlsx] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((curr) => (curr === message ? null : curr));
    }, 3200);
  }, []);

  const aiQueue = useAiAuditQueue();
  const history = useAuditHistory(records, setRecords, showToast);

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
      const maskOpts = { schoolName: config.schoolName };
      const anonymizedForStorage = records.map((rec) => ({
        anonId: rec.anonId,
        index: rec.index,
        originalText: maskTextForAi(rec.originalText, rosterMap, maskOpts).maskedText,
        editedText: maskTextForAi(rec.editedText, rosterMap, maskOpts).maskedText,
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
    (
      rawRows: RawImportedStudentRow[],
      metaLabel: string,
      overrideConfig?: Partial<AuditConfig>
    ) => {
      const nextMaxBytes = overrideConfig?.maxBytes ?? config.maxBytes;
      const nextSchoolName = overrideConfig?.schoolName ?? config.schoolName;
      if (overrideConfig) {
        setConfig((prev) => ({ ...prev, ...overrideConfig }));
      }
      const { records: nextRecords, rosterMap: nextRoster } = anonymizeImportedRows(
        rawRows,
        nextMaxBytes,
        { schoolName: nextSchoolName }
      );
      setRecords(nextRecords);
      setRosterMap(nextRoster);
      setSourceLabel(metaLabel);
      setDismissedFindings([]);
      setPeerCommentsByAnonId({});
      history.clearHistory();
      setSelectedAnonId(nextRecords[0]?.anonId ?? null);
      setActiveFilter('ALL');
      setClassFilter('');
      setSortKey('INDEX_ASC');
      setSearchQuery('');
      setPendingPreview(null);
      void aiQueue.resetAiState();
      showToast(`${metaLabel} 불러오기 완료 — 1차 로컬 감사 즉시 반영됨`);
    },
    [config.maxBytes, config.schoolName, aiQueue, history, showToast]
  );

  const handleLoadSampleDataset = useCallback(
    (level: SchoolLevel = 'HIGH') => {
      if (level === 'ELEMENTARY') {
        handleImportRows(SAMPLE_ELEMENTARY_10, '초등 5학년 검증 샘플(10명)', {
          schoolLevel: 'ELEMENTARY',
          sectionId: 'BEHAVIOR',
          sectionName: '행동특성 및 종합의견 (행발)',
          maxBytes: 1500,
          endingPolicy: 'FLEXIBLE',
          subjectOrTitle: '초등 5-2 행발·교과 초안 점검',
        });
        return;
      }
      if (level === 'MIDDLE') {
        handleImportRows(SAMPLE_MIDDLE_10, '중등 2학년 다학급 샘플(10명 · 1~2반)', {
          schoolLevel: 'MIDDLE',
          sectionId: 'SUBJECT_DETAIL',
          sectionName: '교과 세부능력 및 특기사항 (세특)',
          maxBytes: 1500,
          endingPolicy: 'NOMINAL_ONLY',
          subjectOrTitle: '중2 수학·자유학기 세특 점검',
        });
        return;
      }
      handleImportRows(SAMPLE_30_STUDENTS, '30명 검증 샘플(위반 10종 포함)', {
        schoolLevel: 'HIGH',
        sectionId: 'SUBJECT_DETAIL',
        sectionName: '교과 세부능력 및 특기사항 (세특)',
        maxBytes: 1500,
        endingPolicy: 'NOMINAL_ONLY',
        subjectOrTitle: '2학기 수학Ⅰ 세특 초안 점검',
      });
    },
    [handleImportRows]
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

  const handleChangeText = useCallback(
    (anonId: string, nextText: string, recordUndo = false) => {
      const byteInfo = countNeisBytes(nextText, { maxBytes: config.maxBytes });
      const { maskedText, maskedCount } = maskTextForAi(nextText, rosterMap, {
        schoolName: config.schoolName,
      });
      const shouldAutoRecord = !recordUndo && history.shouldRecordManualSnapshot(anonId);
      if (recordUndo) {
        history.markManualTimestamp(anonId);
      }

      setRecords((prev) => {
        if (recordUndo || shouldAutoRecord) {
          history.pushSnapshot(prev);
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
    [config.maxBytes, config.schoolName, rosterMap, history]
  );

  const handleBulkApplyFixes = useCallback(
    (updates: Array<{ anonId: string; nextText: string }>, customToast?: string) => {
      if (updates.length === 0) return;
      const map = new Map(updates.map((u) => [u.anonId, u.nextText]));
      setRecords((prev) => {
        history.pushSnapshot(prev);
        return prev.map((rec) => {
          const nextText = map.get(rec.anonId);
          if (nextText === undefined) return rec;
          const byteInfo = countNeisBytes(nextText, { maxBytes: config.maxBytes });
          const { maskedText, maskedCount } = maskTextForAi(nextText, rosterMap, {
            schoolName: config.schoolName,
          });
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
      showToast(
        customToast ?? `${updates.length}명의 본문을 일괄 정리했습니다 (Undo 가능).`
      );
    },
    [config.maxBytes, config.schoolName, rosterMap, history, showToast]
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

  const distinctClasses = useMemo(
    () => extractDistinctClasses(records, rosterMap),
    [records, rosterMap]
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
        classFilter,
        sortKey,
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
      classFilter,
      sortKey,
    ]
  );

  const localAnalytics = useMemo(
    () =>
      computeLocalClassAnalytics({
        records,
        rosterMap,
        maxBytes: config.maxBytes,
        localFlagsByAnonId,
        aiFindingsByAnonId: aiQueue.aiFindingsByAnonId,
        similarityPairsByAnonId,
        dismissedKeySet,
      }),
    [
      records,
      rosterMap,
      config.maxBytes,
      localFlagsByAnonId,
      aiQueue.aiFindingsByAnonId,
      similarityPairsByAnonId,
      dismissedKeySet,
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
      setConfig({
        ...pkg.config,
        peerReviewerName: pkg.peerReviewerName || pkg.config.peerReviewerName,
      });
      setRecords(loaded);
      setRosterMap({});
      setDismissedFindings(pkg.dismissedFindings);
      setPeerCommentsByAnonId(pkg.peerCommentsByAnonId);
      setSelectedAnonId(loaded[0]?.anonId ?? null);
      showToast(`교차점검 익명 패키지(${loaded.length}명)를 열었습니다.`);
      return;
    }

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
      history.clearHistory();
      setSelectedAnonId(restored[0]?.anonId ?? null);
      setActiveFilter('ALL');
      setClassFilter('');
      setSortKey('INDEX_ASC');
      setSearchQuery('');
      void aiQueue.resetAiState();
      showToast(`"${ws.sourceLabel}" 익명 워크스페이스(${restored.length}명)를 열었습니다.`);
    },
    [aiQueue, history, showToast]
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

  const handleReattachRosterRows = useCallback(
    (rawRows: RawImportedStudentRow[], fileName: string) => {
      const res = reattachLocalRoster(records, rawRows, config.schoolName);
      setRosterMap(res.rosterMap);
      setRecords((prev) =>
        prev.map((rec) => {
          const { maskedText, maskedCount } = maskTextForAi(rec.editedText, res.rosterMap, {
            schoolName: config.schoolName,
          });
          return {
            ...rec,
            maskedForAiText: maskedText,
            maskedNameCount: maskedCount,
          };
        })
      );
      if (res.warningMessage) {
        showToast(res.warningMessage);
      } else {
        showToast(
          `${fileName}에서 로컬 실명 ${res.matchedCount}명 재결합 완료 (원문 일치율 ${res.textMatchPct}%)`
        );
      }
    },
    [records, config.schoolName, showToast]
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
    history.clearHistory();
    setSavedDraftSnapshot(null);
    setSavedWorkspaces([]);
    setSelectedAnonId(null);
    setShowRealNames(false);
    showToast('API 키, 임시저장본, 메모리 명부를 모두 안전하게 파기했습니다.');
  }, [aiQueue, history, showToast]);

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

  const hasLocalRoster = useMemo(
    () => Object.values(rosterMap).some((r) => Boolean(r.studentName || r.studentId)),
    [rosterMap]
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
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((v) => !v)}
          largeFont={largeFont}
          onToggleLargeFont={() => setLargeFont((v) => !v)}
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
          onImportRows={(rows, label) => handleImportRows(rows, label)}
          onLoadSampleDataset={handleLoadSampleDataset}
          onOpenPeerReviewModal={() => setPeerModalOpen(true)}
          savedWorkspaceCount={savedWorkspaces.length}
          onOpenWorkspaceModal={() => setWorkspaceModalOpen(true)}
          onOpenPolicyGuide={() => setPolicyGuideOpen(true)}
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
              onOpenLocalAnalytics={() => setLocalAnalyticsOpen(true)}
              onOpenQualityStats={() => setStatsModalOpen(true)}
              onOpenBulkFix={() => setBulkFixOpen(true)}
              onOpenFindReplace={() => setFindReplaceOpen(true)}
              onOpenPeerReview={() => setPeerModalOpen(true)}
              onOpenSimilarityClusters={() => setClusterModalOpen(true)}
              similarityClusterCount={similarityClusters.length}
              onOpenCrossSectionCompare={() => setCrossSectionOpen(true)}
              onOpenFocusPaste={() => setFocusPasteOpen(true)}
              onOpenPolicyGuide={() => setPolicyGuideOpen(true)}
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
                sortKey={sortKey}
                onChangeSortKey={setSortKey}
                distinctClasses={distinctClasses}
                classFilter={classFilter}
                onChangeClassFilter={setClassFilter}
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
                canUndo={history.canUndo}
                canRedo={history.canRedo}
                onUndo={history.handleUndo}
                onRedo={history.handleRedo}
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

        {/* Lazy-loaded Native <dialog> Modals */}
        <Suspense fallback={null}>
          {pendingPreview && (
            <ColumnMappingPreviewModal
              preview={pendingPreview}
              onConfirm={(rows, label) => handleImportRows(rows, label)}
              onClose={() => setPendingPreview(null)}
            />
          )}

          {activeSimilarityPair && (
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
          )}

          {bulkFixOpen && (
            <BulkFixPreviewModal
              open={bulkFixOpen}
              records={records}
              rosterMap={rosterMap}
              showRealNames={showRealNames}
              customTerms={customTerms}
              policyOptions={localPolicyOptions}
              onApplyAll={(updates) => handleBulkApplyFixes(updates)}
              onClose={() => setBulkFixOpen(false)}
            />
          )}

          {findReplaceOpen && (
            <GlobalFindReplaceModal
              open={findReplaceOpen}
              records={records}
              rosterMap={rosterMap}
              showRealNames={showRealNames}
              onApplyUpdates={(updates) =>
                handleBulkApplyFixes(
                  updates,
                  `${updates.length}명의 본문에 찾기·바꾸기를 적용했습니다 (Undo 가능).`
                )
              }
              onClose={() => setFindReplaceOpen(false)}
            />
          )}

          {peerModalOpen && (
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
          )}

          {customDictOpen && (
            <CustomDictionaryModal
              open={customDictOpen}
              terms={customTerms}
              schoolName={config.schoolName}
              onAddTerm={handleAddCustomTerm}
              onImportTerms={handleImportCustomTerms}
              onDeleteTerm={handleDeleteCustomTerm}
              onClose={() => setCustomDictOpen(false)}
            />
          )}

          {clusterModalOpen && (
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
          )}

          {focusPasteOpen && (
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
          )}

          {crossSectionOpen && (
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
          )}

          {workspaceModalOpen && (
            <WorkspaceSwitcherModal
              open={workspaceModalOpen}
              hasActiveRecords={records.length > 0}
              hasLocalRoster={hasLocalRoster}
              defaultTitle={config.subjectOrTitle || sourceLabel || config.sectionName}
              workspaces={savedWorkspaces}
              onSaveCurrentWorkspace={handleSaveNamedWorkspace}
              onLoadWorkspace={handleLoadNamedWorkspace}
              onDeleteWorkspace={handleDeleteNamedWorkspace}
              onReattachRosterRows={handleReattachRosterRows}
              onClose={() => setWorkspaceModalOpen(false)}
            />
          )}

          {localAnalyticsOpen && (
            <LocalAnalyticsModal
              open={localAnalyticsOpen}
              localAnalytics={localAnalytics}
              aiQualityStats={aiQueue.qualityStats}
              maxBytes={config.maxBytes}
              onFilterByCliche={(phrase) => {
                setActiveFilter('ALL');
                setSearchQuery(phrase);
                showToast(`"${phrase}" 포함 학생으로 필터링했습니다.`);
              }}
              onClose={() => setLocalAnalyticsOpen(false)}
            />
          )}

          {statsModalOpen && (
            <QualityStatsModal
              stats={aiQueue.qualityStats}
              open={statsModalOpen}
              onClose={() => setStatsModalOpen(false)}
            />
          )}

          {policyGuideOpen && (
            <PolicyQuickGuideModal
              open={policyGuideOpen}
              initialSchoolLevel={config.schoolLevel}
              onClose={() => setPolicyGuideOpen(false)}
            />
          )}
        </Suspense>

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
