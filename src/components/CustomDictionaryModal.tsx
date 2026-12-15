import { useEffect, useRef, useState } from 'react';
import { BookMarked, Plus, Trash2, X } from 'lucide-react';
import type { CustomForbiddenTerm } from '../types/neisAudit';

interface CustomDictionaryModalProps {
  open: boolean;
  terms: CustomForbiddenTerm[];
  onAddTerm: (keyword: string, reason: string) => Promise<void>;
  onDeleteTerm: (id: string) => Promise<void>;
  onClose: () => void;
}

export function CustomDictionaryModal({
  open,
  terms,
  onAddTerm,
  onDeleteTerm,
  onClose,
}: CustomDictionaryModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const [keyword, setKeyword] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyword.trim();
    if (!trimmed) return;
    await onAddTerm(trimmed, reason.trim() || `교내 자체 금지어("${trimmed}") 점검 대상`);
    setKeyword('');
    setReason('');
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
      aria-labelledby="custom-dict-title"
      style={{ maxWidth: '640px' }}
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
          <BookMarked className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="custom-dict-title" className="text-base font-bold text-[#0F172A]">
              교내 커스텀 금지어 사전 (IndexedDB 로컬 저장)
            </h1>
            <p className="text-xs text-[#475569]">
              학교·시도교육청별 자체 점검 키워드(지역 기관명, 특정 대회 약칭 등)를 추가하면 Layer 1에서 즉시 탐지합니다.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="커스텀 금지어 사전 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="p-5 space-y-4 overflow-y-auto">
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="custom-kw" className="block text-xs font-semibold text-[#0F172A] mb-1">
                금지 키워드
              </label>
              <input
                id="custom-kw"
                type="text"
                autoFocus
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="예: 지역영재캠프, OOO재단"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F172A]"
              />
            </div>
            <div>
              <label htmlFor="custom-reason" className="block text-xs font-semibold text-[#0F172A] mb-1">
                지적 사유 (선택)
              </label>
              <input
                id="custom-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="예: 교외 사설·외부 기관명 기재 제한"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F172A]"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!keyword.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              금지어 추가
            </button>
          </div>
        </form>

        <div className="border-t border-[#EEF1F6] pt-3">
          {terms.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#64748B]">
              등록된 교내 커스텀 금지어가 없습니다. 기본 내장 사전(공인어학·교외상·대학명·석차/특허)은 항상 활성화됩니다.
            </p>
          ) : (
            <ul className="divide-y divide-[#EEF1F6] rounded-xl border border-[#DCE2EC]">
              {terms.map((term) => (
                <li
                  key={term.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-[#991B1B]">{term.keyword}</span>
                    <p className="text-[11px] text-[#475569]">{term.reason}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteTerm(term.id)}
                    aria-label={`${term.keyword} 삭제`}
                    className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}
