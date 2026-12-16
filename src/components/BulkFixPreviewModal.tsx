import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Wand2, X } from 'lucide-react';
import type {
  CustomForbiddenTerm,
  LocalRosterMap,
  StudentRecordRow,
} from '../types/neisAudit';
import {
  type LocalAuditPolicyOptions,
  buildLocalFormatFix,
  findForbiddenMatches,
} from '../services/local/forbiddenRuleEngine';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';

export interface BulkFixCandidate {
  anonId: string;
  label: string;
  before: string;
  after: string;
  changes: string[];
}

interface BulkFixPreviewModalProps {
  open: boolean;
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  showRealNames: boolean;
  customTerms?: CustomForbiddenTerm[];
  policyOptions?: LocalAuditPolicyOptions;
  onApplyAll: (updates: Array<{ anonId: string; nextText: string }>) => void;
  onClose: () => void;
}

export function BulkFixPreviewModal({
  open,
  records,
  rosterMap,
  showRealNames,
  customTerms = [],
  policyOptions = {},
  onApplyAll,
  onClose,
}: BulkFixPreviewModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [includeReplacements, setIncludeReplacements] = useState(false);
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

  const candidates = useMemo<BulkFixCandidate[]>(() => {
    if (!open) return [];
    const list: BulkFixCandidate[] = [];
    for (const rec of records) {
      const fixed = buildLocalFormatFix(rec.editedText);
      let nextText = fixed.suggestedText;
      const changes =
        fixed.suggestedText !== rec.editedText ? [...fixed.changeSummary] : [];

      if (includeReplacements) {
        const matches = findForbiddenMatches(nextText, customTerms, policyOptions)
          .filter((m) => Boolean(m.suggestedReplacement))
          .sort((a, b) => b.start - a.start);
        if (matches.length > 0) {
          let replacedCount = 0;
          for (const m of matches) {
            if (!m.suggestedReplacement) continue;
            nextText =
              nextText.slice(0, m.start) + m.suggestedReplacement + nextText.slice(m.end);
            replacedCount += 1;
          }
          if (replacedCount > 0) {
            changes.push(`권장 순화어 ${replacedCount}건 자동 치환`);
          }
        }
      }

      if (nextText !== rec.editedText) {
        list.push({
          anonId: rec.anonId,
          label: formatStudentDisplayLabel(rec.anonId, rosterMap, showRealNames),
          before: rec.editedText,
          after: nextText,
          changes,
        });
      }
    }
    return list;
  }, [open, records, rosterMap, showRealNames, includeReplacements, customTerms, policyOptions]);

  const selectedCandidates = candidates.filter((c) => !excludedIds.has(c.anonId));

  const toggleItem = (anonId: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(anonId)) next.delete(anonId);
      else next.add(anonId);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedCandidates.length === candidates.length) {
      setExcludedIds(new Set(candidates.map((c) => c.anonId)));
    } else {
      setExcludedIds(new Set());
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
      aria-labelledby="bulkfix-title"
      style={{ maxWidth: '840px' }}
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
          <Wand2 className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="bulkfix-title" className="text-base font-bold text-[#0F172A]">
              오프라인 어미·오타·특수문자·순화어 일괄 정리 미리보기
            </h1>
            <p className="text-xs text-[#475569]">
              대상 학생을 개별 선택해 안전하게 일괄 정리할 수 있습니다(실행 취소 지원).
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="일괄 정리 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      {/* 옵션 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE2EC] bg-[#F8FAFC] px-5 py-2.5 text-xs">
        <label className="inline-flex items-center gap-2 font-semibold text-[#0F172A] cursor-pointer">
          <input
            type="checkbox"
            checked={includeReplacements}
            onChange={(e) => setIncludeReplacements(e.target.checked)}
            className="rounded accent-[#1E3A5F]"
          />
          권장 순화어가 등록된 금지 표현도 함께 일괄 순화 (예: 구글 스프레드시트 → 스프레드시트 도구)
        </label>
        {candidates.length > 0 && (
          <button
            type="button"
            onClick={toggleAll}
            className="font-semibold text-[#1E3A5F] hover:underline"
          >
            {selectedCandidates.length === candidates.length ? '전체 해제' : '전체 선택'}
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5">
        {candidates.length === 0 ? (
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-6 text-center text-xs font-medium text-[#065F46]">
            현재 일괄 정리할 어미 혼용, 단골 오타, 특수기호 또는 연속 공백이 없습니다.
          </div>
        ) : (
          <div className="space-y-3">
            {candidates.map((item) => {
              const checked = !excludedIds.has(item.anonId);
              return (
                <div
                  key={item.anonId}
                  className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0F172A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(item.anonId)}
                        className="rounded accent-[#1E3A5F]"
                      />
                      {item.label}
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {item.changes.map((c, idx) => (
                        <span
                          key={idx}
                          className="rounded-full bg-[#EEF2F7] px-2 py-0.5 text-[10px] font-semibold text-[#1E3A5F]"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 text-xs leading-relaxed">
                    <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2]/60 p-2.5 text-[#7F1D1D]">
                      <div className="mb-1 text-[10px] font-bold">변경 전</div>
                      {item.before}
                    </div>
                    <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5]/60 p-2.5 text-[#065F46]">
                      <div className="mb-1 text-[10px] font-bold">변경 후</div>
                      {item.after}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[#DCE2EC] bg-white px-5 py-3.5">
        <span className="text-xs font-semibold text-[#334155] tabular-nums">
          선택 대상: {selectedCandidates.length} / {candidates.length}명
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
            autoFocus
            disabled={selectedCandidates.length === 0}
            onClick={() => {
              onApplyAll(
                selectedCandidates.map((c) => ({ anonId: c.anonId, nextText: c.after }))
              );
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            {selectedCandidates.length}명 일괄 정리 적용
          </button>
        </div>
      </div>
    </dialog>
  );
}
