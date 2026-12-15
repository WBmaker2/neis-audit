import { useEffect, useMemo, useRef } from 'react';
import { CheckCircle2, CopyCheck, X } from 'lucide-react';
import type { LocalRosterMap, SimilarityPair, StudentRecordRow } from '../types/neisAudit';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';
import { countNeisBytes } from '../services/local/neisByteCounter';
import { compareTwoStudentTexts } from '../services/local/similarityMatrix';

interface SimilarityCompareModalProps {
  pair: SimilarityPair | null;
  recordA: StudentRecordRow | null;
  recordB: StudentRecordRow | null;
  rosterMap: LocalRosterMap;
  showRealNames: boolean;
  maxBytes: number;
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
  showRealNames,
  maxBytes,
  onChangeText,
  onClose,
}: SimilarityCompareModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const isOpen = Boolean(pair && recordA && recordB);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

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

        <div className="flex items-center gap-3">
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
      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5">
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
