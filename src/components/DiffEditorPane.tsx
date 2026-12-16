import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardCopy,
  CopyCheck,
  Crosshair,
  MessageSquareText,
  Redo2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  SpellCheck,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { AI_CATEGORY_LABELS } from '../constants/forbiddenDictionary';
import type {
  AiAuditFinding,
  DismissedFinding,
  LocalAuditFlags,
  LocalRosterMap,
  PeerReviewComment,
  RewriteMode,
  RewriteSuggestion,
  SimilarityPair,
  StudentRecordRow,
} from '../types/neisAudit';
import { getActiveStudentFindings } from '../services/local/auditSelectors';
import { makeFindingKey } from '../services/local/forbiddenRuleEngine';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';
import { computeWordDiff } from '../services/local/textDiff';

interface DiffEditorPaneProps {
  record: StudentRecordRow | null;
  rosterMap: LocalRosterMap;
  showRealNames: boolean;
  maxBytes: number;
  localFlags?: LocalAuditFlags;
  aiFindings: AiAuditFinding[];
  similarityPairs: SimilarityPair[];
  dismissedKeySet: Set<string>;
  dismissedFindings: DismissedFinding[];
  peerComment?: PeerReviewComment;
  rewriteSuggestion?: RewriteSuggestion;
  isRewriting: boolean;
  rewriteError: string | null;
  offlineOnly: boolean;
  hasApiKey: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onChangeText: (anonId: string, nextText: string, forceRecordUndo?: boolean) => void;
  onResetToOriginal: (anonId: string) => void;
  onToggleResolved: (anonId: string) => void;
  onCopyAndNext: (anonId: string) => void;
  onDismissFinding: (
    findingKey: string,
    anonId: string,
    categoryLabel: string,
    matchedText: string,
    reason: string
  ) => void;
  onRestoreDismissedFinding: (findingKey: string) => void;
  onUpdatePeerComment: (
    anonId: string,
    note: string,
    approved: boolean,
    suggestedText?: string
  ) => void;
  onRequestAiRewrite: (anonId: string, mode?: RewriteMode) => void;
  onRequestLocalFix: (anonId: string) => void;
  onApplyRewrite: (anonId: string, suggestedText: string) => void;
  onDiscardRewrite: (anonId: string) => void;
  onOpenSimilarityModal: (pair: SimilarityPair) => void;
}

interface HighlightSpan {
  start: number;
  end: number;
  kind: 'forbidden' | 'ending' | 'special' | 'typo';
  tooltip: string;
}

export function DiffEditorPane({
  record,
  rosterMap,
  showRealNames,
  maxBytes,
  localFlags,
  aiFindings,
  similarityPairs,
  dismissedKeySet,
  dismissedFindings,
  peerComment,
  rewriteSuggestion,
  isRewriting,
  rewriteError,
  offlineOnly,
  hasApiKey,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onChangeText,
  onResetToOriginal,
  onToggleResolved,
  onCopyAndNext,
  onDismissFinding,
  onRestoreDismissedFinding,
  onUpdatePeerComment,
  onRequestAiRewrite,
  onRequestLocalFix,
  onApplyRewrite,
  onDiscardRewrite,
  onOpenSimilarityModal,
}: DiffEditorPaneProps) {
  const [copied, setCopied] = useState(false);
  const [rewriteMode, setRewriteMode] = useState<RewriteMode>('MINIMAL_FIX');
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const focusRangeInEditor = (start: number, end: number) => {
    const el = editorTextareaRef.current;
    if (!el) return;
    el.focus();
    const safeStart = Math.max(0, Math.min(start, el.value.length));
    const safeEnd = Math.max(safeStart, Math.min(end, el.value.length));
    el.setSelectionRange(safeStart, safeEnd);
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const focusQuoteInEditor = (quote: string) => {
    if (!record || !quote.trim()) return;
    const idx = record.editedText.indexOf(quote.trim());
    if (idx >= 0) {
      focusRangeInEditor(idx, idx + quote.trim().length);
    } else {
      editorTextareaRef.current?.focus();
    }
  };

  const highlightNodes = useMemo(() => {
    if (!record) return null;
    const text = record.editedText;
    const spans: HighlightSpan[] = [];

    for (const m of localFlags?.regexMatches ?? []) {
      const key = makeFindingKey(record.anonId, 'REGEX', m.matchedText);
      if (dismissedKeySet.has(key)) continue;
      spans.push({
        start: m.start,
        end: m.end,
        kind: 'forbidden',
        tooltip: `[${m.categoryLabel}] ${m.reason}`,
      });
    }
    for (const s of localFlags?.specialCharIssues ?? []) {
      spans.push({
        start: s.start,
        end: s.end,
        kind: 'special',
        tooltip: s.reason,
      });
    }
    for (const t of localFlags?.typoIssues ?? []) {
      const key = makeFindingKey(record.anonId, 'TYPO', t.matchedText);
      if (dismissedKeySet.has(key)) continue;
      spans.push({
        start: t.start,
        end: t.end,
        kind: 'typo',
        tooltip: `[오타] "${t.matchedText}" → "${t.suggestion}" (${t.reason})`,
      });
    }
    for (const e of localFlags?.endingViolations ?? []) {
      const endingLen = Math.min(e.matchedEnding.length, e.end - e.start);
      spans.push({
        start: Math.max(e.start, e.end - endingLen),
        end: e.end,
        kind: 'ending',
        tooltip: e.reason,
      });
    }

    const priority = { forbidden: 4, special: 3, typo: 2, ending: 1 };
    spans.sort(
      (a, b) =>
        a.start - b.start || priority[b.kind] - priority[a.kind] || b.end - a.end
    );

    const nonOverlapping: HighlightSpan[] = [];
    let lastEnd = 0;
    for (const sp of spans) {
      if (sp.start >= lastEnd && sp.end > sp.start) {
        nonOverlapping.push(sp);
        lastEnd = sp.end;
      }
    }

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    nonOverlapping.forEach((sp, idx) => {
      if (sp.start > cursor) {
        parts.push(<span key={`t-${idx}`}>{text.slice(cursor, sp.start)}</span>);
      }
      const cls =
        sp.kind === 'forbidden'
          ? 'mark-forbidden'
          : sp.kind === 'special'
            ? 'mark-special'
            : sp.kind === 'typo'
              ? 'mark-typo'
              : 'mark-ending';
      parts.push(
        <mark key={`m-${idx}`} className={cls} title={sp.tooltip}>
          {text.slice(sp.start, sp.end)}
        </mark>
      );
      cursor = sp.end;
    });
    if (cursor < text.length) {
      parts.push(<span key="tail">{text.slice(cursor)}</span>);
    }

    return parts;
  }, [record, localFlags, dismissedKeySet]);

  const diffSegments = useMemo(() => {
    if (!record || !rewriteSuggestion) return [];
    return computeWordDiff(record.editedText, rewriteSuggestion.suggestedText);
  }, [record, rewriteSuggestion]);

  const peerSuggestionDiff = useMemo(() => {
    if (!record || !peerComment?.suggestedText?.trim()) return [];
    if (peerComment.suggestedText.trim() === record.editedText.trim()) return [];
    return computeWordDiff(record.editedText, peerComment.suggestedText);
  }, [record, peerComment?.suggestedText]);

  if (!record) {
    return (
      <main className="flex flex-1 items-center justify-center p-12 text-sm text-[#64748B]">
        좌측 목록에서 점검할 학생을 선택하세요.
      </main>
    );
  }

  const displayLabel = formatStudentDisplayLabel(record.anonId, rosterMap, showRealNames);
  const byteInfo = localFlags?.byteInfo;
  const currentBytes = byteInfo?.totalBytes ?? record.byteCount;
  const overBytes = byteInfo?.overByteAmount ?? Math.max(0, currentBytes - maxBytes);
  const bytePct = Math.min(100, Math.round((currentBytes / Math.max(1, maxBytes)) * 100));
  const isModified = record.editedText !== record.originalText;

  const studentDismissed = dismissedFindings.filter((d) => d.anonId === record.anonId);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(record.editedText);
    } catch {
      const area = document.createElement('textarea');
      area.value = record.editedText;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleQuickReplaceTypo = (matchedText: string, suggestion: string) => {
    const cleanSuggestion = suggestion.split('/')[0].trim();
    const next = record.editedText.replace(matchedText, cleanSuggestion);
    if (next !== record.editedText) {
      onChangeText(record.anonId, next, true);
    }
  };

  const activeFindings = getActiveStudentFindings(
    record.anonId,
    localFlags,
    aiFindings,
    similarityPairs,
    dismissedKeySet
  );
  const {
    activeRegex: activeRegexMatches,
    activeAi: activeAiFindings,
    activeTypos: activeTypoIssues,
    activeQuality: activeQualityIssues,
    totalFindingsCount,
  } = activeFindings;

  return (
    <main className="flex-1 overflow-y-auto bg-[#F6F7F9] p-4 sm:p-6 lg:h-[calc(100vh-190px)] lg:min-h-[560px]">
      <div className="mx-auto max-w-[940px] space-y-4">
        {/* Top Student Header & Quick Actions */}
        <div className="rounded-2xl border border-[#DCE2EC] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-[-0.015em] text-[#0F172A]">
                  {displayLabel}
                </h2>
                {record.maskedNameCount > 0 && (
                  <span className="rounded-full bg-[#EEF2F7] px-2 py-0.5 text-[11px] font-medium text-[#1E3A5F]">
                    AI 전송 시 식별정보 {record.maskedNameCount}건 자동 마스킹
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#475569] tabular-nums">
                한글 {byteInfo?.koreanBytes ?? 0}B · 영문·숫자·공백 {byteInfo?.asciiBytes ?? 0}B ·
                줄바꿈 {byteInfo?.newlineBytes ?? 0}B ({byteInfo?.newlineCount ?? 0}회) · 총{' '}
                {byteInfo?.charCount ?? record.editedText.length}자
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition-colors tabular-nums"
              >
                {copied ? (
                  <>
                    <ClipboardCheck className="h-3.5 w-3.5 text-[#059669]" />
                    복사됨
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-3.5 w-3.5 text-[#1E3A5F]" />
                    수정본 복사 ({currentBytes.toLocaleString()} / {maxBytes.toLocaleString()} B)
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onCopyAndNext(record.anonId)}
                title="현재 본문을 복사하고 즉시 다음 학생으로 이동 (단축키 Alt+C)"
                className="inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#EEF2F7] px-2.5 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-[#E2E8F0] transition-colors"
              >
                복사 후 다음
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title="실행 취소 (Undo)"
                aria-label="실행 취소"
                className="rounded-lg border border-[#DCE2EC] bg-white p-1.5 text-[#475569] hover:text-[#0F172A] disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title="다시 실행 (Redo)"
                aria-label="다시 실행"
                className="rounded-lg border border-[#DCE2EC] bg-white p-1.5 text-[#475569] hover:text-[#0F172A] disabled:opacity-35"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>

              {isModified && (
                <button
                  type="button"
                  onClick={() => onResetToOriginal(record.anonId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE2EC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  원문 복원
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleResolved(record.anonId)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  record.resolved
                    ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                    : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {record.resolved ? '점검 완료됨' : '점검 완료'}
              </button>
            </div>
          </div>

          {/* Live NEIS Byte Progress Bar */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-[#334155]">실시간 NEIS 바이트</span>
              <span
                data-testid="live-byte-counter"
                className={`font-mono font-bold tabular-nums ${
                  overBytes > 0
                    ? 'text-[#DC2626]'
                    : record.byteStatus === 'NEAR_LIMIT'
                      ? 'text-[#D97706]'
                      : 'text-[#047857]'
                }`}
              >
                {currentBytes.toLocaleString()} / {maxBytes.toLocaleString()} Bytes
                {overBytes > 0 ? ` (+${overBytes.toLocaleString()}B 초과)` : ' (입력 가능)'}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className={`h-full rounded-full transition-[width] duration-150 ${
                  overBytes > 0
                    ? 'bg-[#DC2626]'
                    : record.byteStatus === 'NEAR_LIMIT'
                      ? 'bg-[#D97706]'
                      : 'bg-[#059669]'
                }`}
                style={{ width: `${bytePct}%` }}
              />
            </div>
          </div>

          {/* Similarity Alert Badges */}
          {similarityPairs.length > 0 && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] px-3.5 py-2.5">
              <CopyCheck className="h-4 w-4 shrink-0 text-[#3730A3]" />
              <span className="text-xs font-semibold text-[#312E81]">
                학생 간 문장 중복·유사 의심 {similarityPairs.length}건:
              </span>
              {similarityPairs.map((pair) => {
                const partnerId = pair.anonIdA === record.anonId ? pair.anonIdB : pair.anonIdA;
                const partnerLabel = formatStudentDisplayLabel(partnerId, rosterMap, showRealNames);
                return (
                  <button
                    key={pair.id}
                    type="button"
                    onClick={() => onOpenSimilarityModal(pair)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#818CF8] bg-white px-2.5 py-1 text-xs font-semibold text-[#3730A3] hover:bg-[#E0E7FF] transition-colors tabular-nums"
                  >
                    {partnerLabel} (유사도 {Math.round(pair.overallScore * 100)}% · 중복{' '}
                    {pair.overlappingSentences.length}문장) 병렬 비교
                  </button>
                );
              })}
            </div>
          )}

          {/* Highlighted Audit Overlay Preview */}
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-semibold text-[#334155]">
                1차 위반·오타·어미 실시간 하이라이트 미리보기
              </span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#475569]">
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FEE2E2] border border-[#DC2626]" />
                  금지어
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FEF3C7] border border-[#D97706]" />
                  어미 오류
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#E0F2FE] border border-[#0284C7]" />
                  단골 오타
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#EDE9FE] border border-[#7C3AED]" />
                  특수문자·공백
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-3.5 text-sm leading-7 text-[#0F172A] whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
              {highlightNodes}
            </div>
          </div>

          {/* Live Textarea Editor */}
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="neis-draft-editor" className="text-xs font-semibold text-[#0F172A]">
                생기부 초안 직접 수정
                <span className="ml-2 font-normal text-[11px] text-[#64748B]">
                  단축키: Alt+↑/↓ 학생 이동 · Alt+Enter 완료 후 다음 · Alt+C 복사 후 다음
                </span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRequestLocalFix(record.anonId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] transition-colors"
                >
                  <Wand2 className="h-3.5 w-3.5 text-[#1E3A5F]" />
                  로컬 어미·형식 정리
                </button>
                {!offlineOnly && (
                  <div className="inline-flex items-center gap-1.5">
                    <select
                      aria-label="AI 교정 목적 선택"
                      value={rewriteMode}
                      onChange={(e) => setRewriteMode(e.target.value as RewriteMode)}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-xs font-medium text-[#334155]"
                    >
                      <option value="MINIMAL_FIX">최소 순화 (원문 95% 보존)</option>
                      <option value="BYTE_COMPRESS">바이트 맞춤 압축</option>
                      <option value="STYLE_VARIATION">반복 어미·문체 다양화</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onRequestAiRewrite(record.anonId, rewriteMode)}
                      disabled={!hasApiKey || isRewriting}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#1E3A5F] px-3 py-1 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-45 transition-colors"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {isRewriting ? '수정안 생성 중...' : 'AI 수정안 Diff 제안'}
                    </button>
                  </div>
                )}
              </div>
            </div>
            <textarea
              ref={editorTextareaRef}
              id="neis-draft-editor"
              value={record.editedText}
              onChange={(e) => onChangeText(record.anonId, e.target.value)}
              rows={6}
              className="w-full rounded-xl border border-[#CBD5E1] bg-white p-3.5 text-sm leading-7 text-[#0F172A] focus:border-[#1E3A5F]"
            />
          </div>

          {rewriteError && (
            <p
              role="alert"
              className="mt-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
            >
              {rewriteError}
            </p>
          )}
        </div>

        {/* Inline Diff Comparison Card */}
        {rewriteSuggestion && (
          <section
            aria-label="원문 수정안 Diff 비교"
            className="rounded-2xl border border-[#93C5FD] bg-white p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF1F6] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#1E3A5F]" />
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {rewriteSuggestion.generatedBy === 'AI'
                    ? 'AI 최소 수정안 Diff 비교 (원 사실 보존 · Stage 2)'
                    : '로컬 어미·형식 자동 정리 Diff 비교'}
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                    rewriteSuggestion.withinLimit
                      ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                      : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
                  }`}
                >
                  적용 후 검증: {rewriteSuggestion.verifiedBytes.toLocaleString()} /{' '}
                  {rewriteSuggestion.maxBytes.toLocaleString()} B
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDiscardRewrite(record.anonId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE2EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
                >
                  <X className="h-3.5 w-3.5" />
                  닫기
                </button>
                <button
                  type="button"
                  onClick={() => onApplyRewrite(record.anonId, rewriteSuggestion.suggestedText)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#047857] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46] transition-colors"
                >
                  <Check className="h-3.5 w-3.5" />
                  수정안 적용
                </button>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-3.5 text-sm leading-7 text-[#0F172A] whitespace-pre-wrap break-words">
              {diffSegments.map((seg, idx) => {
                if (seg.type === 'delete') {
                  return (
                    <del key={idx} className="diff-del">
                      {seg.value}
                    </del>
                  );
                }
                if (seg.type === 'insert') {
                  return (
                    <ins key={idx} className="diff-ins no-underline">
                      {seg.value}
                    </ins>
                  );
                }
                return <span key={idx}>{seg.value}</span>;
              })}
            </div>

            <ul className="mt-3 list-disc pl-5 space-y-1 text-xs text-[#334155]">
              {rewriteSuggestion.changeSummary.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>

            {/* Stage 2 사후 사실 무결성(할루시네이션·잔존 금지어) 로컬 자동 검산 결과 */}
            {rewriteSuggestion.integrityReport && (
              <div
                className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                  rewriteSuggestion.integrityReport.passed
                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                    : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  {rewriteSuggestion.integrityReport.passed
                    ? '사실 무결성 로컬 검산 통과 (신규 수치·도서명 유입 없음 · 금지어 0건)'
                    : `사실 무결성 주의 ${rewriteSuggestion.integrityReport.warnings.length}건 — 적용 전 아래 항목을 꼭 확인하세요`}
                </div>
                {!rewriteSuggestion.integrityReport.passed && (
                  <ul className="mt-1.5 list-disc pl-5 space-y-0.5 text-[11px]">
                    {rewriteSuggestion.integrityReport.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}

        {/* Findings List (Layer 1 Local + Layer 2 AI Context + Allowlist) */}
        <section
          aria-label="지적 사항 상세 목록"
          className="rounded-2xl border border-[#DCE2EC] bg-white p-4 sm:p-5"
        >
          <div className="flex items-center justify-between border-b border-[#EEF1F6] pb-3">
            <h3 className="text-sm font-bold text-[#0F172A]">
              지적 사항 상세 ({totalFindingsCount}건)
            </h3>
            <span className="text-xs text-[#475569]">
              Layer 1(로컬·오타·품질) · Layer 2(Gemini 문맥) 통합 표시
            </span>
          </div>

          {totalFindingsCount === 0 ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs font-medium text-[#065F46]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              현재 활성화된 기재 금지어, 바이트 초과, 오타·어미 오류 또는 문맥 위반 사항이 없습니다.
            </div>
          ) : (
            <div className="mt-3.5 space-y-2.5">
              {/* Byte over limit card */}
              {overBytes > 0 && (
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#1E3A5F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Layer 1 로컬
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#991B1B]">
                      <AlertCircle className="h-3.5 w-3.5" />
                      NEIS 바이트 상한 초과 (+{overBytes.toLocaleString()}B)
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#7F1D1D]">
                    현재 {currentBytes.toLocaleString()}B로 허용 상한({maxBytes.toLocaleString()}B)을
                    초과하여 나이스 입력 시 끝 문장이 잘립니다. 약 {Math.ceil(overBytes / 3)}자 이상
                    압축하세요.
                  </p>
                </div>
              )}

              {/* Layer 1 Forbidden Regex Matches */}
              {activeRegexMatches.map((m) => {
                const fKey = makeFindingKey(record.anonId, 'REGEX', m.matchedText);
                const isWarn = m.severity === 'WARNING';
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3.5 ${
                      isWarn
                        ? 'border-[#FDE68A] bg-[#FFFBEB]'
                        : 'border-[#FECACA] bg-[#FEF2F2]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#1E3A5F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Layer 1 로컬
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${
                            isWarn ? 'bg-[#D97706]' : 'bg-[#DC2626]'
                          }`}
                        >
                          <ShieldAlert className="h-3 w-3" />
                          {m.categoryLabel}
                          {isWarn ? ' (교내·도구 확인)' : ''}
                        </span>
                        <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#0F172A] border border-black/10">
                          &ldquo;{m.matchedText}&rdquo;
                        </code>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.suggestedReplacement && (
                          <button
                            type="button"
                            onClick={() => {
                              const next =
                                record.editedText.slice(0, m.start) +
                                m.suggestedReplacement +
                                record.editedText.slice(m.end);
                              onChangeText(record.anonId, next, true);
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-[#047857] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#065F46]"
                          >
                            순화: &ldquo;{m.suggestedReplacement}&rdquo;
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => focusRangeInEditor(m.start, m.end)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1E3A5F] hover:bg-[#EEF2F7]"
                        >
                          <Crosshair className="h-3 w-3" />
                          위치 이동
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onDismissFinding(
                              fKey,
                              record.anonId,
                              m.categoryLabel,
                              m.matchedText,
                              isWarn
                                ? '교내 공식 행사 또는 일반 수업 도구명으로 확인 후 예외 승인'
                                : '교사 확인 후 기재 가능 문맥으로 예외 승인'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                        >
                          <ShieldCheck className="h-3 w-3 text-[#047857]" />
                          예외 승인
                        </button>
                      </div>
                    </div>
                    <p className={`mt-1.5 text-xs ${isWarn ? 'text-[#78350F]' : 'text-[#7F1D1D]'}`}>
                      {m.reason}
                    </p>
                    <p className="mt-1 text-[11px] opacity-80">{m.policyReference}</p>
                  </div>
                );
              })}

              {/* Layer 2 AI Context Findings */}
              {activeAiFindings.map((f) => {
                const fKey = makeFindingKey(record.anonId, 'AI', f.quote);
                const isCrit = f.severity === 'CRITICAL';
                const cardStyle = isCrit
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#7F1D1D]'
                  : f.severity === 'WARNING'
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#78350F]'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]';
                return (
                  <div key={f.id} className={`rounded-xl border p-3.5 ${cardStyle}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          <Bot className="h-3 w-3" />
                          Layer 2 AI 문맥
                        </span>
                        <span className="rounded bg-white/90 px-2 py-0.5 text-[10px] font-bold text-[#0F172A] border border-black/10">
                          {AI_CATEGORY_LABELS[f.category] ?? f.category} ({f.severity})
                        </span>
                        <span className="font-mono text-xs font-semibold">
                          &ldquo;{f.quote}&rdquo;
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => focusQuoteInEditor(f.quote)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1E3A5F] hover:bg-[#EEF2F7]"
                        >
                          <Crosshair className="h-3 w-3" />
                          위치 이동
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onDismissFinding(
                              fKey,
                              record.anonId,
                              AI_CATEGORY_LABELS[f.category] ?? f.category,
                              f.quote,
                              '교사 검토 후 문맥상 이상 없음으로 예외 승인'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                        >
                          <ShieldCheck className="h-3 w-3 text-[#047857]" />
                          예외 승인
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs">{f.reason}</p>
                    <p className="mt-1 text-[11px] opacity-80">{f.policyReference}</p>
                  </div>
                );
              })}

              {/* Layer 1 Typo Issues */}
              {activeTypoIssues.map((t) => {
                const fKey = makeFindingKey(record.anonId, 'TYPO', t.matchedText);
                return (
                  <div key={t.id} className="rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#0284C7] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          맞춤법·오타
                        </span>
                        <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#075985] border border-[#BAE6FD]">
                          {t.matchedText} → {t.suggestion}
                        </code>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleQuickReplaceTypo(t.matchedText, t.suggestion)}
                          className="rounded-md bg-[#0284C7] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#0369A1]"
                        >
                          즉시 수정
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onDismissFinding(
                              fKey,
                              record.anonId,
                              '맞춤법·오타',
                              t.matchedText,
                              '문맥상 의도된 표기로 예외 승인'
                            )
                          }
                          className="rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:bg-[#F8FAFC]"
                        >
                          무시
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs text-[#0C4A6E]">{t.reason}</p>
                  </div>
                );
              })}

              {/* Layer 1 Quality Heuristics */}
              {activeQualityIssues.map((q) => {
                const fKey = makeFindingKey(record.anonId, 'QUALITY', q.kind);
                return (
                  <div key={q.id} className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#334155] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          품질 진단
                        </span>
                        <span className="text-xs font-bold text-[#0F172A]">{q.title}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onDismissFinding(
                            fKey,
                            record.anonId,
                            '품질 진단',
                            q.title,
                            '학생 특성상 현재 분량·서술 유지'
                          )
                        }
                        className="rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:bg-[#F1F5F9]"
                      >
                        확인 완료
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs text-[#334155]">{q.reason}</p>
                  </div>
                );
              })}

              {/* Layer 1 Ending Violations */}
              {(localFlags?.endingViolations ?? []).map((e) => (
                <div key={e.id} className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#1E3A5F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Layer 1 로컬
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#92400E]">
                        <SpellCheck className="h-3.5 w-3.5" />
                        어미 혼용 / 마침표 점검
                      </span>
                      <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#92400E] border border-[#FDE68A]">
                        {e.matchedEnding}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => focusRangeInEditor(e.start, e.end)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
                    >
                      <Crosshair className="h-3 w-3" />
                      위치 이동
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-[#78350F]">{e.reason}</p>
                  <p className="mt-1 text-[11px] text-[#92400E]/85 line-clamp-2">
                    문장: {e.sentence}
                  </p>
                </div>
              ))}

              {/* Layer 1 Special Char & Format Issues */}
              {(localFlags?.specialCharIssues ?? []).map((s) => (
                <div key={s.id} className="rounded-xl border border-[#DDD6FE] bg-[#F5F3FF] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#1E3A5F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Layer 1 로컬
                      </span>
                      <span className="text-xs font-bold text-[#5B21B6]">형식·특수문자 오류</span>
                      <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#5B21B6] border border-[#DDD6FE]">
                        {s.kind === 'DOUBLE_SPACE' ? '연속 공백' : s.matchedText}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => focusRangeInEditor(s.start, s.end)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#DDD6FE] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#5B21B6] hover:bg-[#EDE9FE]"
                    >
                      <Crosshair className="h-3 w-3" />
                      위치 이동
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-[#4C1D95]">{s.reason}</p>
                </div>
              ))}
            </div>
          )}

          {/* 예외 승인된 항목 복원 목록 */}
          {studentDismissed.length > 0 && (
            <div className="mt-4 border-t border-[#EEF1F6] pt-3">
              <p className="text-[11px] font-semibold text-[#047857] mb-2">
                예외 승인(오탐 무시)된 항목 ({studentDismissed.length}건 · 자체점검 결과서에 증빙 기록됨)
              </p>
              <div className="flex flex-wrap gap-2">
                {studentDismissed.map((d) => (
                  <span
                    key={d.findingKey}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] text-[#065F46]"
                  >
                    <strong>{d.matchedText}</strong>
                    <button
                      type="button"
                      onClick={() => onRestoreDismissedFinding(d.findingKey)}
                      className="underline hover:text-[#0F172A]"
                    >
                      해제
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 교차점검(Peer Review) 메모 및 수정 문구 제안 섹션 */}
        <section
          aria-label="교차점검 의견 메모"
          className="rounded-2xl border border-[#DCE2EC] bg-white p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-[#1E3A5F]" />
              <h3 className="text-xs font-bold text-[#0F172A]">
                교차점검 의견 메모 및 수정 제안 (익명 패키지 · 자체점검 결과서 반영)
              </h3>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857] cursor-pointer">
              <input
                type="checkbox"
                checked={peerComment?.approved ?? false}
                onChange={(e) =>
                  onUpdatePeerComment(
                    record.anonId,
                    peerComment?.note ?? '',
                    e.target.checked,
                    peerComment?.suggestedText
                  )
                }
                className="rounded accent-[#047857]"
              />
              2차 교차확인 완료
            </label>
          </div>

          <input
            type="text"
            value={peerComment?.note ?? ''}
            onChange={(e) =>
              onUpdatePeerComment(
                record.anonId,
                e.target.value,
                peerComment?.approved ?? false,
                peerComment?.suggestedText
              )
            }
            placeholder="동료 교사에게 전달할 보완 의견이나 확인 메모를 입력하세요 (실명 입력 금지)..."
            className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] focus:bg-white"
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="peer-suggested-text"
                className="text-[11px] font-semibold text-[#475569]"
              >
                동료 수정 제안 문구 (선택 · 병합 시 담당 교사가 Diff 확인 후 1클릭 수락 가능)
              </label>
              {!peerComment?.suggestedText && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePeerComment(
                      record.anonId,
                      peerComment?.note ?? '',
                      peerComment?.approved ?? false,
                      record.editedText
                    )
                  }
                  className="text-[11px] font-semibold text-[#1E3A5F] hover:underline"
                >
                  현재 본문 가져와 수정 제안 작성
                </button>
              )}
            </div>
            <textarea
              id="peer-suggested-text"
              rows={2}
              value={peerComment?.suggestedText ?? ''}
              onChange={(e) =>
                onUpdatePeerComment(
                  record.anonId,
                  peerComment?.note ?? '',
                  peerComment?.approved ?? false,
                  e.target.value
                )
              }
              placeholder="교차점검자가 직접 다듬은 제안 문구를 남기려면 여기에 입력하세요..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs leading-relaxed text-[#0F172A] focus:bg-white"
            />
          </div>

          {peerSuggestionDiff.length > 0 && peerComment?.suggestedText && (
            <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#065F46]">
                  도착한 동료 수정 제안 Diff 미리보기
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePeerComment(
                        record.anonId,
                        peerComment.note,
                        peerComment.approved,
                        ''
                      )
                    }
                    className="rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:bg-[#F8FAFC]"
                  >
                    제안 비우기
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeText(record.anonId, peerComment.suggestedText!, true);
                      onUpdatePeerComment(
                        record.anonId,
                        peerComment.note,
                        true,
                        ''
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-[#047857] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#065F46]"
                  >
                    <Check className="h-3 w-3" />
                    동료 제안 수락·적용
                  </button>
                </div>
              </div>
              <div className="rounded-lg border border-[#A7F3D0] bg-white p-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words">
                {peerSuggestionDiff.map((seg, idx) =>
                  seg.type === 'delete' ? (
                    <del key={idx} className="diff-del">
                      {seg.value}
                    </del>
                  ) : seg.type === 'insert' ? (
                    <ins key={idx} className="diff-ins no-underline">
                      {seg.value}
                    </ins>
                  ) : (
                    <span key={idx}>{seg.value}</span>
                  )
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
