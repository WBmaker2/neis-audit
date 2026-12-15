import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, CopyCheck, Sparkles, X } from 'lucide-react';
import type {
  AuditConfig,
  LocalRosterMap,
  RewriteSuggestion,
  SimilarityPair,
  StudentRecordRow,
} from '../types/neisAudit';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';
import { countNeisBytes } from '../services/local/neisByteCounter';
import { compareTwoStudentTexts } from '../services/local/similarityMatrix';
import { computeWordDiff } from '../services/local/textDiff';
import { requestAiDifferentiationSuggestion } from '../services/gemini/rewriteService';

interface SimilarityCompareModalProps {
  pair: SimilarityPair | null;
  recordA: StudentRecordRow | null;
  recordB: StudentRecordRow | null;
  rosterMap: LocalRosterMap;
  config: AuditConfig;
  showRealNames: boolean;
  maxBytes: number;
  offlineOnly: boolean;
  apiKey: string;
  onChangeText: (anonId: string, nextText: string) => void;
  onClose: () => void;
}

function highlightOverlappingSentences(
  text: string,
  targets: string[]
): React.ReactNode {
  if (!targets.length) return text;
  const ranges: Array<{ start: number; end: number }> = [];
  for (const sent of targets) {
    const idx = text.indexOf(sent);
    if (idx >= 0) {
      ranges.push({ start: idx, end: idx + sent.length });
    }
  }
  ranges.sort((a, b) => a.start - b.start);

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((r, i) => {
    if (r.start < cursor) return;
    if (r.start > cursor) {
      nodes.push(<span key={`p-${i}`}>{text.slice(cursor, r.start)}</span>);
    }
    nodes.push(
      <mark key={`h-${i}`} className="mark-similarity">
        {text.slice(r.start, r.end)}
      </mark>
    );
    cursor = r.end;
  });
  if (cursor < text.length) {
    nodes.push(<span key="tail">{text.slice(cursor)}</span>);
  }
  return nodes;
}

export function SimilarityCompareModal({
  pair,
  recordA,
  recordB,
  rosterMap,
  config,
  showRealNames,
  maxBytes,
  offlineOnly,
  apiKey,
  onChangeText,
  onClose,
}: SimilarityCompareModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [diffSuggestion, setDiffSuggestion] = useState<RewriteSuggestion | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const isOpen = Boolean(pair && recordA && recordB);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setDiffSuggestion(null);
      setAiError(null);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen, pair?.id]);

  const liveComparison = useMemo(() => {
    if (!recordA || !recordB) return null;
    return compareTwoStudentTexts(
      recordA.anonId,
      recordA.editedText,
      recordB.anonId,
      recordB.editedText
    );
  }, [recordA, recordB]);

  const bytesA = useMemo(
    () => (recordA ? countNeisBytes(recordA.editedText, { maxBytes }) : null),
    [recordA, maxBytes]
  );
  const bytesB = useMemo(
    () => (recordB ? countNeisBytes(recordB.editedText, { maxBytes }) : null),
    [recordB, maxBytes]
  );

  const wordDiffSegments = useMemo(() => {
    if (!recordB || !diffSuggestion) return [];
    return computeWordDiff(recordB.editedText, diffSuggestion.suggestedText);
  }, [recordB, diffSuggestion]);

  const handleRequestAiDifferentiate = async () => {
    if (!recordA || !recordB || !liveComparison || !apiKey.trim()) return;
    setIsGenerating(true);
    setAiError(null);
    try {
      const suggestion = await requestAiDifferentiationSuggestion({
        apiKey,
        targetAnonId: recordB.anonId,
        targetText: recordB.editedText,
        referenceAnonId: recordA.anonId,
        referenceText: recordA.editedText,
        overlappingSentences: liveComparison.overlappingSentences.map((o) => o.sentenceB),
        config,
        rosterMap,
      });
      setDiffSuggestion(suggestion);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 차별화 제안 생성에 실패했습니다.');
    } finally {
      setIsGenerating(false);
    }
  };

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  if (!recordA || !recordB || !liveComparison) {
    return <dialog ref={dialogRef} onClose={onClose} aria-labelledby="sim-modal-title" />;
  }

  const labelA = formatStudentDisplayLabel(recordA.anonId, rosterMap, showRealNames);
  const labelB = formatStudentDisplayLabel(recordB.anonId, rosterMap, showRealNames);
  const scorePct = Math.round(liveComparison.overallScore * 100);
  const targetsA = liveComparison.overlappingSentences.map((o) => o.sentenceA);
  const targetsB = liveComparison.overlappingSentences.map((o) => o.sentenceB);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="sim-modal-title"
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutsideDialog(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutsideDialog(e)) {
          dialogRef.current?.close();
        }
        pressedOutsideRef.current = false;
      }}
    >
      {/* Modal Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE2EC] bg-white px-5 py-4">
        <div className="flex items-center gap-2.5">
          <CopyCheck className="h-5 w-5 text-[#4F46E5]" />
          <div>
            <h1 id="sim-modal-title" className="text-base font-bold text-[#0F172A]">
              유사 학생 병렬 비교 및 즉시 차별화 수정
            </h1>
            <p className="text-xs text-[#475569]">
              노란색으로 강조된 중복 문장을 학생별 실제 관찰 내용으로 차별화하면 유사도가 실시간으로 내려갑니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="modal-live-similarity"
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tabular-nums border ${
              liveComparison.isFlagged
                ? 'border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]'
                : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
            }`}
          >
            {!liveComparison.isFlagged && <CheckCircle2 className="h-3.5 w-3.5" />}
            실시간 유사도 {scorePct}% · 중복 문장 {liveComparison.overlappingSentences.length}건
          </span>

          {!offlineOnly && apiKey.trim() && liveComparison.overlappingSentences.length > 0 && (
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void handleRequestAiDifferentiate()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1E3A5F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isGenerating ? '차별화 생성 중...' : `${recordB.anonId} AI 차별화 제안`}
            </button>
          )}

          <form method="dialog">
            <button
              type="submit"
              autoFocus
              aria-label="병렬 비교 닫기"
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <X className="h-4 w-4" />
              닫기
            </button>
          </form>
        </div>
      </div>

      {/* Side-by-side comparison body */}
      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5 space-y-4">
        {aiError && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
            {aiError}
          </p>
        )}

        {diffSuggestion && (
          <div className="rounded-xl border border-[#93C5FD] bg-white p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#1E3A5F]">
                <Sparkles className="h-4 w-4" />
                {labelB} 중복 문장 AI 차별화 Diff 제안 ({diffSuggestion.verifiedBytes.toLocaleString()} /{' '}
                {maxBytes.toLocaleString()} B)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDiffSuggestion(null)}
                  className="rounded-lg border border-[#DCE2EC] bg-white px-2.5 py-1 text-xs font-semibold text-[#475569]"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeText(recordB.anonId, diffSuggestion.suggestedText);
                    setDiffSuggestion(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#047857] px-3 py-1 text-xs font-semibold text-white hover:bg-[#065F46]"
                >
                  <Check className="h-3.5 w-3.5" />
                  차별화 수정안 적용
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-[#DCE2EC] bg-[#F8FAFC] p-3 text-xs leading-6 whitespace-pre-wrap">
              {wordDiffSegments.map((seg, i) =>
                seg.type === 'delete' ? (
                  <del key={i} className="diff-del">
                    {seg.value}
                  </del>
                ) : seg.type === 'insert' ? (
                  <ins key={i} className="diff-ins no-underline">
                    {seg.value}
                  </ins>
                ) : (
                  <span key={i}>{seg.value}</span>
                )
              )}
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {/* Student A */}
          <div className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#0F172A]">{labelA}</span>
              <span className="font-mono text-xs font-semibold text-[#475569] tabular-nums">
                {bytesA?.totalBytes.toLocaleString()} / {maxBytes.toLocaleString()} B
              </span>
            </div>

            <div className="rounded-lg border border-[#EEF1F6] bg-[#F8FAFC] p-3 text-xs leading-6 text-[#0F172A] whitespace-pre-wrap">
              {highlightOverlappingSentences(recordA.editedText, targetsA)}
            </div>

            <div>
              <label
                htmlFor="sim-edit-a"
                className="block text-[11px] font-semibold text-[#475569] mb-1"
              >
                {labelA} 본문 즉시 수정
              </label>
              <textarea
                id="sim-edit-a"
                value={recordA.editedText}
                onChange={(e) => onChangeText(recordA.anonId, e.target.value)}
                rows={6}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-xs leading-6 text-[#0F172A]"
              />
            </div>
          </div>

          {/* Student B */}
          <div className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#0F172A]">{labelB}</span>
              <span className="font-mono text-xs font-semibold text-[#475569] tabular-nums">
                {bytesB?.totalBytes.toLocaleString()} / {maxBytes.toLocaleString()} B
              </span>
            </div>

            <div className="rounded-lg border border-[#EEF1F6] bg-[#F8FAFC] p-3 text-xs leading-6 text-[#0F172A] whitespace-pre-wrap">
              {highlightOverlappingSentences(recordB.editedText, targetsB)}
            </div>

            <div>
              <label
                htmlFor="sim-edit-b"
                className="block text-[11px] font-semibold text-[#475569] mb-1"
              >
                {labelB} 본문 즉시 수정
              </label>
              <textarea
                id="sim-edit-b"
                value={recordB.editedText}
                onChange={(e) => onChangeText(recordB.anonId, e.target.value)}
                rows={6}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-xs leading-6 text-[#0F172A]"
              />
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
