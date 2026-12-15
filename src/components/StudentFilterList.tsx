import { useMemo } from 'react';
import {
  CheckCircle2,
  CopyCheck,
  Eye,
  EyeOff,
  MessageSquareText,
  Ruler,
  Search,
  ShieldAlert,
  Sparkles,
  SpellCheck,
} from 'lucide-react';
import type {
  AiAuditFinding,
  LocalAuditFlags,
  LocalRosterMap,
  PeerReviewComment,
  SimilarityPair,
  StudentFilterKey,
  StudentRecordRow,
} from '../types/neisAudit';
import { makeFindingKey } from '../services/local/forbiddenRuleEngine';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';

interface StudentFilterListProps {
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  maxBytes: number;
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>;
  similarityPairsByAnonId: Record<string, SimilarityPair[]>;
  dismissedKeySet: Set<string>;
  peerCommentsByAnonId: Record<string, PeerReviewComment>;
  selectedAnonId: string | null;
  onSelectStudent: (anonId: string) => void;
  activeFilter: StudentFilterKey;
  onSelectFilter: (filter: StudentFilterKey) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  showRealNames: boolean;
  onToggleShowRealNames: (show: boolean) => void;
}

const FILTER_OPTIONS: Array<{ key: StudentFilterKey; label: string }> = [
  { key: 'ALL', label: '전체' },
  { key: 'CRITICAL', label: '치명 위반' },
  { key: 'OVER_BYTE', label: '바이트 초과' },
  { key: 'SIMILARITY', label: '중복 의심' },
  { key: 'FORMAT_ENDING', label: '어미·형식' },
  { key: 'QUALITY_TYPO', label: '오타·품질' },
  { key: 'UNRESOLVED', label: '미해결' },
  { key: 'RESOLVED', label: '완료' },
];

export function StudentFilterList({
  records,
  rosterMap,
  maxBytes,
  localFlagsByAnonId,
  aiFindingsByAnonId,
  similarityPairsByAnonId,
  dismissedKeySet,
  peerCommentsByAnonId,
  selectedAnonId,
  onSelectStudent,
  activeFilter,
  onSelectFilter,
  searchQuery,
  onSearchQueryChange,
  showRealNames,
  onToggleShowRealNames,
}: StudentFilterListProps) {
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      const lf = localFlagsByAnonId[rec.anonId];
      const af = (aiFindingsByAnonId[rec.anonId] ?? []).filter(
        (f) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'AI', f.quote))
      );
      const activeRegex = (lf?.regexMatches ?? []).filter(
        (m) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'REGEX', m.matchedText))
      );
      const activeTypos = (lf?.typoIssues ?? []).filter(
        (t) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'TYPO', t.matchedText))
      );
      const activeQuality = (lf?.qualityIssues ?? []).filter(
        (qi) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'QUALITY', qi.kind))
      );
      const sim = similarityPairsByAnonId[rec.anonId] ?? [];

      const hasCritical = activeRegex.length > 0 || af.length > 0;
      const isOverByte = (lf?.overByteAmount ?? 0) > 0;
      const hasSim = sim.length > 0;
      const hasFormatEnding =
        (lf?.endingViolations.length ?? 0) > 0 ||
        (lf?.specialCharIssues.length ?? 0) > 0;
      const hasQualityTypo = activeTypos.length > 0 || activeQuality.length > 0;
      const hasAnyIssue =
        hasCritical || isOverByte || hasSim || hasFormatEnding || hasQualityTypo;

      if (activeFilter === 'CRITICAL' && !hasCritical) return false;
      if (activeFilter === 'OVER_BYTE' && !isOverByte) return false;
      if (activeFilter === 'SIMILARITY' && !hasSim) return false;
      if (activeFilter === 'FORMAT_ENDING' && !hasFormatEnding) return false;
      if (activeFilter === 'QUALITY_TYPO' && !hasQualityTypo) return false;
      if (activeFilter === 'UNRESOLVED' && (rec.resolved || !hasAnyIssue)) return false;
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
  }, [
    records,
    rosterMap,
    localFlagsByAnonId,
    aiFindingsByAnonId,
    similarityPairsByAnonId,
    dismissedKeySet,
    activeFilter,
    searchQuery,
    showRealNames,
  ]);

  return (
    <aside
      aria-label="학생 점검 목록"
      className="flex flex-col border-b border-[#DCE2EC] bg-white lg:h-[calc(100vh-190px)] lg:min-h-[560px] lg:border-b-0 lg:border-r"
    >
      {/* Search + Local Real-name toggle */}
      <div className="border-b border-[#EEF1F6] p-3 space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="익명 번호, 본문 키워드 검색..."
              aria-label="학생 및 본문 검색"
              className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] py-1.5 pl-8 pr-2.5 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:bg-white"
            />
          </div>
          <button
            type="button"
            onClick={() => onToggleShowRealNames(!showRealNames)}
            title="브라우저 메모리에만 보관된 학생 실명을 화면에 표시/숨김 전환합니다"
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              showRealNames
                ? 'border-[#1E3A5F] bg-[#EEF2F7] text-[#1E3A5F]'
                : 'border-[#DCE2EC] bg-white text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {showRealNames ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            실명
          </button>
        </div>

        {/* Filter chips */}
        <div className="flex flex-wrap gap-1">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => onSelectFilter(opt.key)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                activeFilter === opt.key
                  ? 'bg-[#1E3A5F] text-white'
                  : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0] hover:text-[#0F172A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Count header */}
      <div className="flex items-center justify-between border-b border-[#EEF1F6] bg-[#F8FAFC] px-3.5 py-1.5 text-[11px] font-medium text-[#475569]">
        <span className="tabular-nums">표시 {filteredRecords.length}명 / 전체 {records.length}명</span>
        <span>{showRealNames ? '로컬 실명 표시 중' : '익명 번호 모드'}</span>
      </div>

      {/* Scrollable student rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#EEF1F6]">
        {filteredRecords.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#64748B]">
            현재 필터 조건에 해당하는 학생이 없습니다.
          </div>
        ) : (
          filteredRecords.map((rec, rowIdx) => {
            const lf = localFlagsByAnonId[rec.anonId];
            const af = (aiFindingsByAnonId[rec.anonId] ?? []).filter(
              (f) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'AI', f.quote))
            );
            const activeRegex = (lf?.regexMatches ?? []).filter(
              (m) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'REGEX', m.matchedText))
            );
            const activeTypoQuality =
              (lf?.typoIssues ?? []).filter(
                (t) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'TYPO', t.matchedText))
              ).length +
              (lf?.qualityIssues ?? []).filter(
                (qi) => !dismissedKeySet.has(makeFindingKey(rec.anonId, 'QUALITY', qi.kind))
              ).length;
            const sim = similarityPairsByAnonId[rec.anonId] ?? [];
            const peerNote = peerCommentsByAnonId[rec.anonId];

            const regexAiCnt = activeRegex.length + af.length;
            const endingFmtCnt =
              (lf?.endingViolations.length ?? 0) + (lf?.specialCharIssues.length ?? 0);
            const isOver = (lf?.overByteAmount ?? 0) > 0;
            const pct = Math.min(100, Math.round((rec.byteCount / Math.max(1, maxBytes)) * 100));
            const isSelected = rec.anonId === selectedAnonId;
            const label = formatStudentDisplayLabel(rec.anonId, rosterMap, showRealNames);

            return (
              <button
                key={rec.anonId}
                type="button"
                onClick={() => onSelectStudent(rec.anonId)}
                className={`w-full px-3.5 py-2.5 text-left transition-colors ${
                  rowIdx >= 12 ? 'student-row-deferred' : ''
                } ${
                  isSelected
                    ? 'bg-[#EFF6FF]'
                    : 'bg-white hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {rec.resolved && (
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-[#059669]"
                        aria-label="점검 완료"
                      />
                    )}
                    <span
                      className={`truncate text-xs font-bold ${
                        isSelected ? 'text-[#1E3A5F]' : 'text-[#0F172A]'
                      }`}
                    >
                      {label}
                    </span>
                  </div>

                  <span
                    className={`shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                      isOver
                        ? 'text-[#DC2626]'
                        : rec.byteStatus === 'NEAR_LIMIT'
                          ? 'text-[#D97706]'
                          : 'text-[#475569]'
                    }`}
                  >
                    {rec.byteCount.toLocaleString()} / {maxBytes.toLocaleString()} B
                  </span>
                </div>

                {/* Byte gauge bar */}
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                  <div
                    className={`h-full rounded-full transition-[width] duration-150 ${
                      isOver
                        ? 'bg-[#DC2626]'
                        : rec.byteStatus === 'NEAR_LIMIT'
                          ? 'bg-[#D97706]'
                          : 'bg-[#1E3A5F]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Issue icons row */}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {regexAiCnt > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C] border border-[#FECACA] tabular-nums">
                      <ShieldAlert className="h-2.5 w-2.5" />
                      위반 {regexAiCnt}
                    </span>
                  )}
                  {isOver && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309] border border-[#FDE68A] tabular-nums">
                      <Ruler className="h-2.5 w-2.5" />
                      +{lf.overByteAmount}B
                    </span>
                  )}
                  {sim.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#EEF2FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#3730A3] border border-[#C7D2FE] tabular-nums">
                      <CopyCheck className="h-2.5 w-2.5" />
                      중복 {sim.length}
                    </span>
                  )}
                  {endingFmtCnt > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#F5F3FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#6D28D9] border border-[#DDD6FE] tabular-nums">
                      <SpellCheck className="h-2.5 w-2.5" />
                      어미·형식 {endingFmtCnt}
                    </span>
                  )}
                  {activeTypoQuality > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#F0F9FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#075985] border border-[#BAE6FD] tabular-nums">
                      <Sparkles className="h-2.5 w-2.5" />
                      오타·품질 {activeTypoQuality}
                    </span>
                  )}
                  {peerNote && (peerNote.note.trim() || peerNote.approved) && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#047857] border border-[#A7F3D0]">
                      <MessageSquareText className="h-2.5 w-2.5" />
                      교차의견
                    </span>
                  )}
                  {regexAiCnt === 0 &&
                    !isOver &&
                    sim.length === 0 &&
                    endingFmtCnt === 0 &&
                    activeTypoQuality === 0 && (
                      <span className="text-[10px] font-medium text-[#059669]">
                        1차 이상 없음
                      </span>
                    )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
