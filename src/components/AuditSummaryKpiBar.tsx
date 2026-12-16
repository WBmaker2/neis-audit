import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  ChevronDown,
  CopyCheck,
  Download,
  FileDiff,
  FileSpreadsheet,
  FileText,
  MonitorSmartphone,
  Pause,
  Play,
  Printer,
  RefreshCw,
  Replace,
  Ruler,
  ShieldAlert,
  Sparkles,
  SpellCheck,
  Users,
  UsersRound,
  Wand2,
  Wrench,
} from 'lucide-react';
import type {
  AuditCheckpointState,
  AuditKpiSummary,
  QualityStatsReport,
  StudentFilterKey,
} from '../types/neisAudit';
import type {
  AiAuditCostEstimate,
  BatchAuditProgress,
} from '../services/gemini/auditBatchQueue';
import type { QueueStatus } from '../hooks/useAiAuditQueue';

interface AuditSummaryKpiBarProps {
  kpi: AuditKpiSummary;
  activeFilter: StudentFilterKey;
  onSelectFilter: (filter: StudentFilterKey) => void;
  isComputingSimilarity: boolean;
  offlineOnly: boolean;
  hasApiKey: boolean;
  queueStatus: QueueStatus;
  progress: BatchAuditProgress | null;
  aiErrorMessage: string | null;
  savedCheckpoint: AuditCheckpointState | null;
  checkpointCompatible?: boolean;
  dirtyStudentCount?: number;
  aiCostEstimate?: AiAuditCostEstimate | null;
  qualityStats: QualityStatsReport | null;
  onRunAiAudit: (resume: boolean) => void;
  onRunDirtyAiAudit?: () => void;
  onPauseAiAudit: () => void;
  onOpenLocalAnalytics?: () => void;
  onOpenQualityStats: () => void;
  onOpenBulkFix: () => void;
  onOpenFindReplace?: () => void;
  onOpenPeerReview: () => void;
  onOpenSimilarityClusters?: () => void;
  similarityClusterCount?: number;
  onOpenCrossSectionCompare?: () => void;
  onOpenFocusPaste?: () => void;
  onOpenPolicyGuide?: () => void;
  onPrintReport: () => void;
  onExportCsv: () => void;
  onExportXlsx?: () => void;
  isExportingXlsx?: boolean;
  onExportHwpx: () => void;
  isExportingHwpx: boolean;
}

export function AuditSummaryKpiBar({
  kpi,
  activeFilter,
  onSelectFilter,
  isComputingSimilarity,
  offlineOnly,
  hasApiKey,
  queueStatus,
  progress,
  aiErrorMessage,
  savedCheckpoint,
  checkpointCompatible = true,
  dirtyStudentCount = 0,
  aiCostEstimate = null,
  qualityStats,
  onRunAiAudit,
  onRunDirtyAiAudit,
  onPauseAiAudit,
  onOpenLocalAnalytics,
  onOpenQualityStats,
  onOpenBulkFix,
  onOpenFindReplace,
  onOpenPeerReview,
  onOpenSimilarityClusters,
  similarityClusterCount = 0,
  onOpenCrossSectionCompare,
  onOpenFocusPaste,
  onOpenPolicyGuide,
  onPrintReport,
  onExportCsv,
  onExportXlsx,
  isExportingXlsx = false,
  onExportHwpx,
  isExportingHwpx,
}: AuditSummaryKpiBarProps) {
  const [openMenu, setOpenMenu] = useState<'TOOLS' | 'EXPORT' | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const canResume =
    (queueStatus === 'paused' || (Boolean(savedCheckpoint) && checkpointCompatible)) &&
    queueStatus !== 'running' &&
    !offlineOnly &&
    hasApiKey;

  const aiTooltip = !hasApiKey
    ? '상단에서 API 키를 입력하세요'
    : aiCostEstimate && aiCostEstimate.studentCount > 0
      ? `Stage 1~3 AI 문맥 감사 (${aiCostEstimate.batchCount}배치 · 예상 약 ${aiCostEstimate.estimatedSeconds}초 · 추정 ~${aiCostEstimate.estimatedInputTokens.toLocaleString()} 토큰 / 약 ₩${aiCostEstimate.estimatedCostKrw})`
      : 'Stage 1~3 AI 문맥 감사 시작';

  const progressPct =
    progress && progress.totalStudents > 0
      ? Math.min(100, Math.round((progress.processedStudents / progress.totalStudents) * 100))
      : 0;

  return (
    <section
      aria-label="감사 요약 지표 및 작업 도구"
      className="border-b border-[#DCE2EC] bg-[#F8FAFC] px-4 py-2.5 sm:px-6"
    >
      <div className="mx-auto max-w-[1520px] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* 6대 KPI 메트릭 스트립 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <KpiChip
              icon={<Users className="h-3.5 w-3.5 text-[#1E3A5F]" />}
              label="총 점검"
              value={`${kpi.totalStudents}명`}
              subValue={`완료 ${kpi.resolvedCount}`}
              active={activeFilter === 'ALL'}
              tone="neutral"
              onClick={() => onSelectFilter('ALL')}
            />
            <KpiChip
              icon={<ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" />}
              label="기재금지·문맥"
              value={`${kpi.forbiddenCount + kpi.contextIssueCount}건`}
              subValue={kpi.dismissedCount > 0 ? `예외 ${kpi.dismissedCount}` : undefined}
              active={activeFilter === 'CRITICAL'}
              tone={kpi.forbiddenCount + kpi.contextIssueCount > 0 ? 'danger' : 'ok'}
              onClick={() => onSelectFilter('CRITICAL')}
            />
            <KpiChip
              icon={<Ruler className="h-3.5 w-3.5 text-[#D97706]" />}
              label="바이트초과"
              value={`${kpi.overByteCount}명`}
              active={activeFilter === 'OVER_BYTE'}
              tone={kpi.overByteCount > 0 ? 'warning' : 'ok'}
              onClick={() => onSelectFilter('OVER_BYTE')}
            />
            <KpiChip
              icon={<CopyCheck className="h-3.5 w-3.5 text-[#4F46E5]" />}
              label="중복의심"
              value={isComputingSimilarity ? '계산 중...' : `${kpi.similarityPairCount}쌍`}
              active={activeFilter === 'SIMILARITY'}
              tone={kpi.similarityPairCount > 0 ? 'indigo' : 'ok'}
              onClick={() => onSelectFilter('SIMILARITY')}
            />
            <KpiChip
              icon={<SpellCheck className="h-3.5 w-3.5 text-[#7C3AED]" />}
              label="어미·형식"
              value={`${kpi.endingAndFormatCount}건`}
              active={activeFilter === 'FORMAT_ENDING'}
              tone={kpi.endingAndFormatCount > 0 ? 'warning' : 'ok'}
              onClick={() => onSelectFilter('FORMAT_ENDING')}
            />
            <KpiChip
              icon={<Sparkles className="h-3.5 w-3.5 text-[#0284C7]" />}
              label="오타·품질"
              value={`${kpi.typoAndQualityCount}건`}
              active={activeFilter === 'QUALITY_TYPO'}
              tone={kpi.typoAndQualityCount > 0 ? 'sky' : 'ok'}
              onClick={() => onSelectFilter('QUALITY_TYPO')}
            />
          </div>

          {/* 우측 다이어트 액션 바: 핵심 CTA + [점검 도구 ▾] + [내보내기 ▾] */}
          <div ref={menuContainerRef} className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenBulkFix}
              disabled={kpi.totalStudents === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-[#F1F5F9] disabled:opacity-45 transition-colors"
            >
              <Wand2 className="h-3.5 w-3.5" />
              일괄 정리
            </button>

            {onOpenLocalAnalytics && (
              <button
                type="button"
                onClick={onOpenLocalAnalytics}
                disabled={kpi.totalStudents === 0}
                title="오프라인 바이트 분포, 반별 완료율, 학급 상투어(클리셰) 대시보드"
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-[#F1F5F9] disabled:opacity-45 transition-colors"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                학급 통계
              </button>
            )}

            {/* [점검 도구 ▾] 드롭다운 메뉴 */}
            <div className="relative">
              <button
                type="button"
                disabled={kpi.totalStudents === 0}
                aria-haspopup="menu"
                aria-expanded={openMenu === 'TOOLS'}
                onClick={() => setOpenMenu((m) => (m === 'TOOLS' ? null : 'TOOLS'))}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-45 transition-colors"
              >
                <Wrench className="h-3.5 w-3.5 text-[#1E3A5F]" />
                점검 도구
                {similarityClusterCount > 0 && (
                  <span className="rounded-full bg-[#EEF2FF] px-1.5 py-0.2 text-[10px] font-bold text-[#3730A3] tabular-nums">
                    {similarityClusterCount}
                  </span>
                )}
                <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
              </button>

              {openMenu === 'TOOLS' && (
                <div
                  role="menu"
                  aria-label="점검 도구 메뉴"
                  className="absolute right-0 z-40 mt-1.5 w-56 rounded-xl border border-[#DCE2EC] bg-white p-1.5 shadow-lg"
                >
                  {onOpenSimilarityClusters && (
                    <DropdownItem
                      icon={<CopyCheck className="h-3.5 w-3.5 text-[#4F46E5]" />}
                      label={`중복 그룹 클러스터 (${similarityClusterCount})`}
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenSimilarityClusters();
                      }}
                    />
                  )}
                  {onOpenFindReplace && (
                    <DropdownItem
                      icon={<Replace className="h-3.5 w-3.5 text-[#1E3A5F]" />}
                      label="학급 전체 찾기 및 바꾸기"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenFindReplace();
                      }}
                    />
                  )}
                  {onOpenCrossSectionCompare && (
                    <DropdownItem
                      icon={<FileDiff className="h-3.5 w-3.5 text-[#1E3A5F]" />}
                      label="영역 간 이중 기재 점검"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenCrossSectionCompare();
                      }}
                    />
                  )}
                  {onOpenFocusPaste && (
                    <DropdownItem
                      icon={<MonitorSmartphone className="h-3.5 w-3.5 text-[#047857]" />}
                      label="NEIS 집중 붙여넣기 모드"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenFocusPaste();
                      }}
                    />
                  )}
                  <DropdownItem
                    icon={<UsersRound className="h-3.5 w-3.5 text-[#1E3A5F]" />}
                    label="교차점검 패키지 (.neisaudit)"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenPeerReview();
                    }}
                  />
                  {onOpenPolicyGuide && (
                    <DropdownItem
                      icon={<BookOpen className="h-3.5 w-3.5 text-[#D97706]" />}
                      label="초·중·고 기재요령 퀵 가이드"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenPolicyGuide();
                      }}
                    />
                  )}
                </div>
              )}
            </div>

            {/* AI 문맥 감사 컨트롤 (AI 연동 모드일 때만) */}
            {!offlineOnly && (
              <>
                {queueStatus === 'running' ? (
                  <button
                    type="button"
                    onClick={onPauseAiAudit}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F59E0B] bg-[#FEF3C7] px-3 py-1.5 text-xs font-semibold text-[#92400E] hover:bg-[#FDE68A] transition-colors"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    배치 일시정지
                  </button>
                ) : (
                  <>
                    {canResume && (
                      <button
                        type="button"
                        onClick={() => onRunAiAudit(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#EEF2F7] px-2.5 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-[#E2E8F0] transition-colors"
                      >
                        <Play className="h-3.5 w-3.5" />
                        이어하기
                      </button>
                    )}
                    {onRunDirtyAiAudit && dirtyStudentCount > 0 && (
                      <button
                        type="button"
                        onClick={onRunDirtyAiAudit}
                        disabled={!hasApiKey}
                        title="이전 AI 감사 이후 본문을 수정한 학생만 빠르게 재감사합니다"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#0F766E] bg-[#F0FDFA] px-2.5 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1] disabled:opacity-45 transition-colors tabular-nums"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        변경분 재감사 ({dirtyStudentCount}명)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRunAiAudit(false)}
                      disabled={!hasApiKey || kpi.totalStudents === 0}
                      title={aiTooltip}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-45 transition-colors"
                    >
                      <Bot className="h-3.5 w-3.5" />
                      AI 문맥 정밀 감사
                    </button>
                  </>
                )}

                {qualityStats && (
                  <button
                    type="button"
                    onClick={onOpenQualityStats}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-[#F1F5F9] transition-colors"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    AI 검산
                  </button>
                )}
              </>
            )}

            {/* [내보내기 ▾] 드롭다운 메뉴 */}
            <div className="relative">
              <button
                type="button"
                disabled={kpi.totalStudents === 0}
                aria-haspopup="menu"
                aria-expanded={openMenu === 'EXPORT'}
                onClick={() => setOpenMenu((m) => (m === 'EXPORT' ? null : 'EXPORT'))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#059669] bg-[#ECFDF5] px-3 py-1.5 text-xs font-semibold text-[#047857] hover:bg-[#D1FAE5] disabled:opacity-45 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                내보내기
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {openMenu === 'EXPORT' && (
                <div
                  role="menu"
                  aria-label="내보내기 메뉴"
                  className="absolute right-0 z-40 mt-1.5 w-56 rounded-xl border border-[#DCE2EC] bg-white p-1.5 shadow-lg"
                >
                  {onExportXlsx && (
                    <DropdownItem
                      icon={<FileSpreadsheet className="h-3.5 w-3.5 text-[#047857]" />}
                      label={isExportingXlsx ? 'NEIS XLSX 생성 중...' : 'NEIS XLSX (원본 열 보존)'}
                      disabled={isExportingXlsx}
                      onClick={() => {
                        setOpenMenu(null);
                        onExportXlsx();
                      }}
                    />
                  )}
                  <DropdownItem
                    icon={<Download className="h-3.5 w-3.5 text-[#047857]" />}
                    label="NEIS CSV (UTF-8 BOM)"
                    onClick={() => {
                      setOpenMenu(null);
                      onExportCsv();
                    }}
                  />
                  <DropdownItem
                    icon={<FileText className="h-3.5 w-3.5 text-[#1E3A5F]" />}
                    label={isExportingHwpx ? '자체점검 결과서 생성 중...' : '자체점검 결과서 (.hwpx)'}
                    disabled={isExportingHwpx}
                    onClick={() => {
                      setOpenMenu(null);
                      onExportHwpx();
                    }}
                  />
                  <DropdownItem
                    icon={<Printer className="h-3.5 w-3.5 text-[#475569]" />}
                    label="A4 요약 리포트 인쇄 / PDF"
                    onClick={() => {
                      setOpenMenu(null);
                      onPrintReport();
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* AI Batch Progress Bar */}
        {queueStatus === 'running' && progress && (
          <div className="rounded-xl border border-[#BFDBFE] bg-white px-3.5 py-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#1E3A5F]">{progress.statusMessage}</span>
              <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                배치 {progress.completedBatches}/{progress.totalBatches} ({progressPct}%)
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="h-full rounded-full bg-[#1E3A5F] transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {aiErrorMessage && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#B91C1C]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{aiErrorMessage}</span>
          </div>
        )}
      </div>
    </section>
  );
}

function DropdownItem({
  icon,
  label,
  disabled = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-45 transition-colors"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

interface KpiChipProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  subValue?: string;
  active: boolean;
  tone: 'neutral' | 'danger' | 'warning' | 'indigo' | 'sky' | 'ok';
  onClick: () => void;
}

function KpiChip({ icon, label, value, subValue, active, tone, onClick }: KpiChipProps) {
  const toneStyles: Record<KpiChipProps['tone'], string> = {
    neutral: 'border-[#DCE2EC] bg-white text-[#0F172A]',
    danger: 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]',
    warning: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
    indigo: 'border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]',
    sky: 'border-[#BAE6FD] bg-[#F0F9FF] text-[#075985]',
    ok: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]',
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
        toneStyles[tone]
      } ${active ? 'ring-2 ring-[#1E3A5F] ring-offset-1' : 'hover:opacity-90'}`}
    >
      {icon}
      <span className="text-[11px] font-medium opacity-85">{label}</span>
      <span className="text-xs font-bold tabular-nums">{value}</span>
      {subValue && (
        <span className="hidden 2xl:inline text-[10px] opacity-75 tabular-nums">({subValue})</span>
      )}
    </button>
  );
}
