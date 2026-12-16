import { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCopy,
  MonitorSmartphone,
  X,
} from 'lucide-react';
import type { LocalRosterMap, StudentRecordRow } from '../types/neisAudit';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';

interface NeisFocusPasteModalProps {
  open: boolean;
  filteredRecords: StudentRecordRow[];
  selectedRecord: StudentRecordRow | null;
  rosterMap: LocalRosterMap;
  showRealNames: boolean;
  maxBytes: number;
  onSelectStudent: (anonId: string) => void;
  onCopyAndNext: (anonId: string) => void;
  onToggleResolved: (anonId: string) => void;
  onClose: () => void;
}

/**
 * NEIS 입력창 옆 분할 화면(Split-Screen)에서 한 명씩 빠르게 복사·체크·다음 이동하는
 * 집중 붙여넣기 모드 모달입니다.
 */
export function NeisFocusPasteModal({
  open,
  filteredRecords,
  selectedRecord,
  rosterMap,
  showRealNames,
  maxBytes,
  onSelectStudent,
  onCopyAndNext,
  onToggleResolved,
  onClose,
}: NeisFocusPasteModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!selectedRecord) return null;

  const currentIdx = Math.max(
    0,
    filteredRecords.findIndex((r) => r.anonId === selectedRecord.anonId)
  );
  const total = filteredRecords.length;
  const resolvedInList = filteredRecords.filter((r) => r.resolved).length;
  const progressPct = total > 0 ? Math.round((resolvedInList / total) * 100) : 0;
  const label = formatStudentDisplayLabel(selectedRecord.anonId, rosterMap, showRealNames);
  const overBytes = Math.max(0, selectedRecord.byteCount - maxBytes);

  const goPrev = () => {
    if (currentIdx > 0) {
      onSelectStudent(filteredRecords[currentIdx - 1].anonId);
    }
  };
  const goNext = () => {
    if (currentIdx + 1 < total) {
      onSelectStudent(filteredRecords[currentIdx + 1].anonId);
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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="focus-paste-title"
      style={{ maxWidth: '580px' }}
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
      <div className="flex items-center justify-between border-b border-[#DCE2EC] bg-white px-5 py-3.5">
        <div className="flex items-center gap-2">
          <MonitorSmartphone className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="focus-paste-title" className="text-sm font-bold text-[#0F172A]">
              NEIS 집중 붙여넣기 모드 ({currentIdx + 1} / {total})
            </h1>
            <p className="text-[11px] text-[#475569]">
              나이스 창 옆에 띄워두고 복사 후 다음 학생으로 빠르게 이동하세요.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="집중 붙여넣기 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="p-5 space-y-4 bg-[#F6F7F9]">
        {/* Progress bar */}
        <div className="rounded-xl border border-[#DCE2EC] bg-white p-3">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-semibold text-[#334155]">현재 목록 점검 완료 진행률</span>
            <span className="font-mono font-bold text-[#047857] tabular-nums">
              {resolvedInList} / {total}명 ({progressPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
            <div
              className="h-full rounded-full bg-[#059669] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Active student card */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-[#0F172A]">{label}</span>
            <span
              className={`font-mono text-xs font-bold tabular-nums ${
                overBytes > 0 ? 'text-[#DC2626]' : 'text-[#047857]'
              }`}
            >
              {selectedRecord.byteCount.toLocaleString()} / {maxBytes.toLocaleString()} B
              {overBytes > 0 ? ` (+${overBytes}B 초과)` : ''}
            </span>
          </div>

          <div className="max-h-56 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-sm leading-7 text-[#0F172A] whitespace-pre-wrap">
            {selectedRecord.editedText}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={goPrev}
                disabled={currentIdx <= 0}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                이전
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={currentIdx + 1 >= total}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                다음
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleResolved(selectedRecord.anonId)}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  selectedRecord.resolved
                    ? 'border-[#059669] bg-[#ECFDF5] text-[#047857]'
                    : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {selectedRecord.resolved ? '완료됨' : '완료 표시'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!selectedRecord.resolved) {
                    onToggleResolved(selectedRecord.anonId);
                  }
                  onCopyAndNext(selectedRecord.anonId);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#162C49]"
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                복사 + 완료 후 다음
              </button>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
