import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardCopy,
  CopyCheck,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  SpellCheck,
  Wand2,
  X,
} from 'lucide-react';
import { AI_CATEGORY_LABELS } from '../constants/forbiddenDictionary';
import type {
  AiAuditFinding,
  LocalAuditFlags,
  LocalRosterMap,
  RewriteSuggestion,
  SimilarityPair,
  StudentRecordRow,
} from '../types/neisAudit';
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
  rewriteSuggestion?: RewriteSuggestion;
  isRewriting: boolean;
  rewriteError: string | null;
  offlineOnly: boolean;
  hasApiKey: boolean;
  onChangeText: (anonId: string, nextText: string) => void;
  onResetToOriginal: (anonId: string) => void;
  onToggleResolved: (anonId: string) => void;
  onRequestAiRewrite: (anonId: string) => void;
  onRequestLocalFix: (anonId: string) => void;
  onApplyRewrite: (anonId: string, suggestedText: string) => void;
  onDiscardRewrite: (anonId: string) => void;
  onOpenSimilarityModal: (pair: SimilarityPair) => void;
}

interface HighlightSpan {
  start: number;
  end: number;
  kind: 'forbidden' | 'ending' | 'special';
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
  rewriteSuggestion,
  isRewriting,
  rewriteError,
  offlineOnly,
  hasApiKey,
  onChangeText,
  onResetToOriginal,
  onToggleResolved,
  onRequestAiRewrite,
  onRequestLocalFix,
  onApplyRewrite,
  onDiscardRewrite,
  onOpenSimilarityModal,
}: DiffEditorPaneProps) {
  const [copied, setCopied] = useState(false);

  const highlightNodes = useMemo(() => {
    if (!record) return null;
    const text = record.editedText;
    const spans: HighlightSpan[] = [];

    for (const m of localFlags?.regexMatches ?? []) {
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
    for (const e of localFlags?.endingViolations ?? []) {
      const endingLen = Math.min(e.matchedEnding.length, e.end - e.start);
      spans.push({
        start: Math.max(e.start, e.end - endingLen),
        end: e.end,
        kind: 'ending',
        tooltip: e.reason,
      });
    }

    // 우선순위: forbidden > special > ending, 비중첩 정렬
    const priority = { forbidden: 3, special: 2, ending: 1 };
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
  }, [record, localFlags]);

  const diffSegments = useMemo(() => {
    if (!record || !rewriteSuggestion) return [];
    return computeWordDiff(record.editedText, rewriteSuggestion.suggestedText);
  }, [record, rewriteSuggestion]);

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

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(record.editedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // fallback
      const area = document.createElement('textarea');
      area.value = record.editedText;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const totalFindingsCount =
    (localFlags?.regexMatches.length ?? 0) +
    (localFlags?.endingViolations.length ?? 0) +
    (localFlags?.specialCharIssues.length ?? 0) +
    aiFindings.length +
    (overBytes > 0 ? 1 : 0) +
    similarityPairs.length;

  return (
    <main className="flex-1 overflow-y-auto bg-[#F6F7F9] p-4 sm:p-6 lg:h-[calc(100vh-190px)] lg:min-h-[560px]">
      <div className="mx-auto max-w-[920px] space-y-4">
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

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition-colors tabular-nums"
              >
                {copied ? (
                  <>
                    <ClipboardCheck className="h-3.5 w-3.5 text-[#059669]" />
                    복사 완료
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-3.5 w-3.5 text-[#1E3A5F]" />
                    수정본 복사 ({currentBytes.toLocaleString()} / {maxBytes.toLocaleString()} B)
                  </>
                )}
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
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  record.resolved
                    ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                    : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {record.resolved ? '점검 완료됨' : '점검 완료 표시'}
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

          {/* Similarity Alert Badges (jump to side-by-side modal) */}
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
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-[#334155]">
                1차 위반·어미 실시간 하이라이트 미리보기
              </span>
              <div className="flex items-center gap-3 text-[11px] text-[#475569]">
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FEE2E2] border border-[#DC2626]" />
                  금지어
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FEF3C7] border border-[#D97706]" />
                  어미 오류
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
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="neis-draft-editor" className="text-xs font-semibold text-[#0F172A]">
                생기부 초안 직접 수정 (입력 즉시 NEIS 바이트·금지어·유사도 재계산)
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
                  <button
                    type="button"
                    onClick={() => onRequestAiRewrite(record.anonId)}
                    disabled={!hasApiKey || isRewriting}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1E3A5F] px-3 py-1 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-45 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {isRewriting ? '최소 수정안 생성 중...' : '최소 수정안 Diff 제안'}
                  </button>
                )}
              </div>
            </div>
            <textarea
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
          </section>
        )}

        {/* Findings List (Layer 1 Local + Layer 2 AI Context) */}
        <section
          aria-label="지적 사항 상세 목록"
          className="rounded-2xl border border-[#DCE2EC] bg-white p-4 sm:p-5"
        >
          <div className="flex items-center justify-between border-b border-[#EEF1F6] pb-3">
            <h3 className="text-sm font-bold text-[#0F172A]">
              지적 사항 상세 ({totalFindingsCount}건)
            </h3>
            <span className="text-xs text-[#475569]">
              Layer 1(로컬 결정론) · Layer 2(Gemini 문맥 감사) 통합 표시
            </span>
          </div>

          {totalFindingsCount === 0 ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs font-medium text-[#065F46]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              현재 탐지된 기재 금지어, 바이트 초과, 어미·형식 오류 또는 문맥 위반 사항이 없습니다.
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
              {(localFlags?.regexMatches ?? []).map((m) => (
                <div key={m.id} className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#1E3A5F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Layer 1 로컬
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      <ShieldAlert className="h-3 w-3" />
                      {m.categoryLabel}
                    </span>
                    <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#991B1B] border border-[#FECACA]">
                      &ldquo;{m.matchedText}&rdquo;
                    </code>
                  </div>
                  <p className="mt-1.5 text-xs text-[#7F1D1D]">{m.reason}</p>
                  <p className="mt-1 text-[11px] text-[#991B1B]/80">{m.policyReference}</p>
                </div>
              ))}

              {/* Layer 2 AI Context Findings */}
              {aiFindings.map((f) => {
                const isCrit = f.severity === 'CRITICAL';
                const cardStyle = isCrit
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#7F1D1D]'
                  : f.severity === 'WARNING'
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#78350F]'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]';
                return (
                  <div key={f.id} className={`rounded-xl border p-3.5 ${cardStyle}`}>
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
                    <p className="mt-1.5 text-xs">{f.reason}</p>
                    <p className="mt-1 text-[11px] opacity-80">{f.policyReference}</p>
                  </div>
                );
              })}

              {/* Layer 1 Ending Violations */}
              {(localFlags?.endingViolations ?? []).map((e) => (
                <div key={e.id} className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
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
                  <p className="mt-1.5 text-xs text-[#78350F]">{e.reason}</p>
                  <p className="mt-1 text-[11px] text-[#92400E]/85 line-clamp-2">
                    문장: {e.sentence}
                  </p>
                </div>
              ))}

              {/* Layer 1 Special Char & Format Issues */}
              {(localFlags?.specialCharIssues ?? []).map((s) => (
                <div key={s.id} className="rounded-xl border border-[#DDD6FE] bg-[#F5F3FF] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#1E3A5F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Layer 1 로컬
                    </span>
                    <span className="text-xs font-bold text-[#5B21B6]">형식·특수문자 오류</span>
                    <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#5B21B6] border border-[#DDD6FE]">
                      {s.kind === 'DOUBLE_SPACE' ? '연속 공백' : s.matchedText}
                    </code>
                  </div>
                  <p className="mt-1.5 text-xs text-[#4C1D95]">{s.reason}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
