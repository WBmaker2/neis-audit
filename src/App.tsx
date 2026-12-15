import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_AUDIT_CONFIG } from './constants/neisPresets';
import { SAMPLE_30_STUDENTS } from './constants/sampleDataset';
import type {
  AuditConfig,
  CustomForbiddenTerm,
  LocalRosterMap,
  SimilarityPair,
  StudentFilterKey,
  StudentRecordRow,
} from './types/neisAudit';
import {
  anonymizeImportedRows,
  maskTextForAi,
  type RawImportedStudentRow,
} from './services/local/localAnonymizer';
import { countNeisBytes } from './services/local/neisByteCounter';
import { downloadNeisCsv } from './services/csv/neisCsvExporter';
import { downloadAuditReportHwpx } from './services/hwpx/auditReportHwpxBuilder';
import {
  deleteCustomForbiddenTerm,
  listCustomForbiddenTerms,
  loadStoredApiKey,
  loadTierNoticeState,
  persistApiKey,
  saveCustomForbiddenTerm,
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

export function App() {
  const [config, setConfig] = useState<AuditConfig>(DEFAULT_AUDIT_CONFIG);
  const [records, setRecords] = useState<StudentRecordRow[]>([]);
  // Zero-PII: 실명·학번 매핑은 오직 브라우저 휘발성 메모리에만 보관
  const [rosterMap, setRosterMap] = useState<LocalRosterMap>({});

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
  const [customDictOpen, setCustomDictOpen] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [activeSimilarityPair, setActiveSimilarityPair] = useState<SimilarityPair | null>(null);
  const [isExportingHwpx, setIsExportingHwpx] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const aiQueue = useAiAuditQueue();

  const { localFlagsByAnonId, similarityPairs, similarityPairsByAnonId, kpiSummary } =
    useLocalAudit(records, config.maxBytes, customTerms, aiQueue.aiFindingsByAnonId);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((curr) => (curr === message ? null : curr));
    }, 3200);
  }, []);

  // 커스텀 금지어 사전 로드
  useEffect(() => {
    void listCustomForbiddenTerms().then(setCustomTerms);
  }, []);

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
      setSelectedAnonId(nextRecords[0]?.anonId ?? null);
      setActiveFilter('ALL');
      setSearchQuery('');
      void aiQueue.resetAiState();
      showToast(`${metaLabel} 불러오기 완료 — 1차 로컬 감사 즉시 반영됨`);
    },
    [config.maxBytes, aiQueue, showToast]
  );

  const handleLoadSampleDataset = useCallback(() => {
    handleImportRows(SAMPLE_30_STUDENTS, '30명 검증 샘플(위반 10종 포함)');
  }, [handleImportRows]);

  const handleChangeText = useCallback(
    (anonId: string, nextText: string) => {
      const byteInfo = countNeisBytes(nextText, { maxBytes: config.maxBytes });
      const { maskedText, maskedCount } = maskTextForAi(nextText, rosterMap);
      setRecords((prev) =>
        prev.map((rec) =>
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
        )
      );
    },
    [config.maxBytes, rosterMap]
  );

  const handleResetToOriginal = useCallback(
    (anonId: string) => {
      const target = records.find((r) => r.anonId === anonId);
      if (!target) return;
      handleChangeText(anonId, target.originalText);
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
      handleChangeText(anonId, suggestedText);
      aiQueue.clearRewriteFor(anonId);
      showToast(`${anonId} 수정안을 본문에 적용하고 바이트를 재검증했습니다.`);
    },
    [handleChangeText, aiQueue, showToast]
  );

  const handleAddCustomTerm = async (keyword: string, reason: string) => {
    const newTerm: CustomForbiddenTerm = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      keyword,
      reason,
      createdAt: new Date().toISOString(),
    };
    await saveCustomForbiddenTerm(newTerm);
    setCustomTerms((prev) => [...prev, newTerm]);
    showToast(`커스텀 금지어 "${keyword}" 등록됨`);
  };

  const handleDeleteCustomTerm = async (id: string) => {
    await deleteCustomForbiddenTerm(id);
    setCustomTerms((prev) => prev.filter((t) => t.id !== id));
  };

  const handleExportCsv = () => {
    if (records.length === 0) return;
    downloadNeisCsv(records, rosterMap, config);
    showToast('브라우저 로컬에서 실명을 재결합한 NEIS CSV(UTF-8 BOM)를 내려받았습니다.');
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

  const selectedRecord = useMemo(
    () => records.find((r) => r.anonId === selectedAnonId) ?? records[0] ?? null,
    [records, selectedAnonId]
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
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#0F172A]">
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
      />

      <ImportAndPresetPanel
        config={config}
        onChangeConfig={setConfig}
        hasRecords={records.length > 0}
        recordCount={records.length}
        onImportRows={handleImportRows}
        onLoadSampleDataset={handleLoadSampleDataset}
      />

      {records.length > 0 && (
        <>
          <AuditSummaryKpiBar
            kpi={kpiSummary}
            activeFilter={activeFilter}
            onSelectFilter={setActiveFilter}
            offlineOnly={offlineOnly}
            hasApiKey={Boolean(apiKey.trim())}
            queueStatus={aiQueue.queueStatus}
            progress={aiQueue.progress}
            aiErrorMessage={aiQueue.errorMessage}
            savedCheckpoint={aiQueue.savedCheckpoint}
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
            onPauseAiAudit={aiQueue.pauseAudit}
            onOpenQualityStats={() => setStatsModalOpen(true)}
            onExportCsv={handleExportCsv}
            onExportHwpx={() => void handleExportHwpx()}
            isExportingHwpx={isExportingHwpx}
          />

          {/* 2-Pane 마감 감사 & Diff 워크스페이스 (좌 32% / 우 68%) */}
          <div className="mx-auto flex w-full max-w-[1520px] flex-1 flex-col lg:grid lg:grid-cols-[32%_68%]">
            <StudentFilterList
              records={records}
              rosterMap={rosterMap}
              maxBytes={config.maxBytes}
              localFlagsByAnonId={localFlagsByAnonId}
              aiFindingsByAnonId={aiQueue.aiFindingsByAnonId}
              similarityPairsByAnonId={similarityPairsByAnonId}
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
              rewriteSuggestion={
                selectedRecord ? aiQueue.rewriteByAnonId[selectedRecord.anonId] : undefined
              }
              isRewriting={
                Boolean(selectedRecord && aiQueue.rewritingAnonId === selectedRecord.anonId)
              }
              rewriteError={aiQueue.rewriteError}
              offlineOnly={offlineOnly}
              hasApiKey={Boolean(apiKey.trim())}
              onChangeText={handleChangeText}
              onResetToOriginal={handleResetToOriginal}
              onToggleResolved={handleToggleResolved}
              onRequestAiRewrite={(anonId) => {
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
      <SimilarityCompareModal
        pair={activeSimilarityPair}
        recordA={simModalRecordA}
        recordB={simModalRecordB}
        rosterMap={rosterMap}
        showRealNames={showRealNames}
        maxBytes={config.maxBytes}
        onChangeText={handleChangeText}
        onClose={() => setActiveSimilarityPair(null)}
      />

      <CustomDictionaryModal
        open={customDictOpen}
        terms={customTerms}
        onAddTerm={handleAddCustomTerm}
        onDeleteTerm={handleDeleteCustomTerm}
        onClose={() => setCustomDictOpen(false)}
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
  );
}

export default App;
