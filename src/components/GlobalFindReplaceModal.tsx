import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Replace, X } from 'lucide-react';
import type { LocalRosterMap, StudentRecordRow } from '../types/neisAudit';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';

interface GlobalFindReplaceModalProps {
  open: boolean;
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  showRealNames: boolean;
  onApplyUpdates: (updates: Array<{ anonId: string; nextText: string }>) => void;
  onClose: () => void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 학급 전체(25~300명) 대상 찾기 및 바꾸기 모달 (개별 체크박스 선별 + Undo 지원)
 */
export function GlobalFindReplaceModal({
  open,
  records,
  rosterMap,
  showRealNames,
  onApplyUpdates,
  onClose,
}: GlobalFindReplaceModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setExcludedIds(new Set());
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const matches = useMemo(() => {
    const needle = findText;
    if (!open || !needle) return [];
    const regex = new RegExp(escapeRegExp(needle), caseSensitive ? 'g' : 'gi');
    const result: Array<{
      anonId: string;
      label: string;
      matchCount: number;
      before: string;
      after: string;
    }> = [];

    for (const rec of records) {
      const found = rec.editedText.match(regex);
      if (!found || found.length === 0) continue;
      const after = rec.editedText.replace(regex, replaceText);
      if (after === rec.editedText) continue;
      result.push({
        anonId: rec.anonId,
        label: formatStudentDisplayLabel(rec.anonId, rosterMap, showRealNames),
        matchCount: found.length,
        before: rec.editedText,
        after,
      });
    }
    return result;
  }, [open, findText, replaceText, caseSensitive, records, rosterMap, showRealNames]);

  const selectedMatches = matches.filter((m) => !excludedIds.has(m.anonId));

  const toggleItem = (anonId: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(anonId)) next.delete(anonId);
      else next.add(anonId);
      return next;
    });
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
      aria-labelledby="find-replace-title"
      style={{ maxWidth: '820px' }}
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
      <div className="flex items-center justify-between border-b border-[#DCE2EC] bg-white px-5 py-4">
        <div className="flex items-center gap-2">
          <Replace className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="find-replace-title" className="text-base font-bold text-[#0F172A]">
              학급 전체 찾기 및 바꾸기 (Undo 지원)
            </h1>
            <p className="text-xs text-[#475569]">
              특정 기관명·오표기·용어를 학급 전체에서 한 번에 찾아 안전하게 치환합니다.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="찾기 및 바꾸기 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="border-b border-[#DCE2EC] bg-white px-5 py-3.5 space-y-2.5">
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <label htmlFor="global-find-input" className="block text-xs font-semibold text-[#0F172A] mb-1">
              찾을 내용
            </label>
            <input
              id="global-find-input"
              type="text"
              autoFocus
              value={findText}
              onChange={(e) => {
                setFindText(e.target.value);
                setExcludedIds(new Set());
              }}
              placeholder="예: 구글 스프레드시트, 기후 변화"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F172A]"
            />
          </div>
          <div>
            <label htmlFor="global-replace-input" className="block text-xs font-semibold text-[#0F172A] mb-1">
              바꿀 내용 (비우면 삭제)
            </label>
            <input
              id="global-replace-input"
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder="예: 스프레드시트 도구, 기후변화"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F172A]"
            />
          </div>
        </div>
        <div className="flex items-center justify-between text-xs">
          <label className="inline-flex items-center gap-1.5 text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
              className="rounded accent-[#1E3A5F]"
            />
            영문 대소문자 구분
          </label>
          <span className="font-semibold text-[#1E3A5F] tabular-nums">
            일치 학생 {matches.length}명 (선택 {selectedMatches.length}명)
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5 space-y-2.5">
        {!findText ? (
          <p className="py-8 text-center text-xs text-[#64748B]">
            찾을 단어나 문구를 입력하면 일치하는 학생의 변경 전/후 미리보기가 표시됩니다.
          </p>
        ) : matches.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#64748B]">
            &ldquo;{findText}&rdquo;와 일치하는 학생 본문이 없습니다.
          </p>
        ) : (
          matches.map((item) => {
            const checked = !excludedIds.has(item.anonId);
            return (
              <div
                key={item.anonId}
                className="rounded-xl border border-[#DCE2EC] bg-white p-3.5 space-y-2"
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[#0F172A]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem(item.anonId)}
                      className="rounded accent-[#1E3A5F]"
                    />
                    {item.label}
                  </span>
                  <span className="rounded-full bg-[#EEF2F7] px-2 py-0.5 text-[10px] font-bold text-[#1E3A5F]">
                    {item.matchCount}건 치환
                  </span>
                </label>
                <div className="grid gap-2 sm:grid-cols-2 text-xs leading-relaxed">
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2]/60 p-2 text-[#7F1D1D]">
                    {item.before}
                  </div>
                  <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5]/60 p-2 text-[#065F46]">
                    {item.after}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[#DCE2EC] bg-white px-5 py-3.5">
        <span className="text-xs font-semibold text-[#334155] tabular-nums">
          적용 대상: {selectedMatches.length}명
        </span>
        <div className="flex items-center gap-2">
          <form method="dialog">
            <button
              type="submit"
              className="rounded-lg border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              취소
            </button>
          </form>
          <button
            type="button"
            disabled={selectedMatches.length === 0}
            onClick={() => {
              onApplyUpdates(
                selectedMatches.map((m) => ({ anonId: m.anonId, nextText: m.after }))
              );
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            {selectedMatches.length}명 일괄 바꾸기 적용
          </button>
        </div>
      </div>
    </dialog>
  );
}
