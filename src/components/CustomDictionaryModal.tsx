import { useEffect, useRef, useState } from 'react';
import { BookMarked, Download, Plus, Trash2, Upload, X } from 'lucide-react';
import type {
  CustomForbiddenTerm,
  CustomRuleKind,
  SchoolRulePack,
} from '../types/neisAudit';

interface CustomDictionaryModalProps {
  open: boolean;
  terms: CustomForbiddenTerm[];
  schoolName?: string;
  onAddTerm: (
    keyword: string,
    reason: string,
    kind?: CustomRuleKind,
    replacement?: string
  ) => Promise<void>;
  onImportTerms?: (terms: CustomForbiddenTerm[]) => Promise<void>;
  onDeleteTerm: (id: string) => Promise<void>;
  onClose: () => void;
}

const KIND_LABELS: Record<CustomRuleKind, { label: string; badge: string; desc: string }> = {
  FORBIDDEN: {
    label: '금지어 + 순화어',
    badge: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    desc: '탐지할 교내·지역 금지 키워드와 원클릭 순화 대체어(선택)',
  },
  ALLOWLIST: {
    label: '교내 허용어',
    badge: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    desc: '학교교육계획서에 포함되어 오탐에서 제외할 공식 행사·도구명',
  },
  COMMON_ACTIVITY: {
    label: '공통 활동 문구',
    badge: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]',
    desc: '수행평가 과제명 등 학생 간 유사도(복붙) 비교에서 제외할 공통 문구(6자 이상)',
  },
};

export function CustomDictionaryModal({
  open,
  terms,
  schoolName,
  onAddTerm,
  onImportTerms,
  onDeleteTerm,
  onClose,
}: CustomDictionaryModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [kind, setKind] = useState<CustomRuleKind>('FORBIDDEN');
  const [keyword, setKeyword] = useState('');
  const [replacement, setReplacement] = useState('');
  const [reason, setReason] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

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
    const defaultReason =
      kind === 'ALLOWLIST'
        ? `교내 허용어("${trimmed}") 등록`
        : kind === 'COMMON_ACTIVITY'
          ? `공통 활동 문구("${trimmed.slice(0, 20)}") 중복 비교 제외`
          : `교내 자체 금지어("${trimmed}") 점검 대상`;

    await onAddTerm(
      trimmed,
      reason.trim() || defaultReason,
      kind,
      kind === 'FORBIDDEN' ? replacement.trim() || undefined : undefined
    );
    setKeyword('');
    setReplacement('');
    setReason('');
  };

  const handleExportRulePack = () => {
    const pack: SchoolRulePack = {
      schemaVersion: 'neis-audit-rulepack-v1',
      exportedAt: new Date().toISOString(),
      schoolName: schoolName?.trim() || undefined,
      terms,
    };
    const blob = new Blob([JSON.stringify(pack, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neis-audit_학교룰팩_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportRulePackFile = async (file: File) => {
    setImportFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<SchoolRulePack>;
      if (!parsed || !Array.isArray(parsed.terms)) {
        setImportFeedback('유효한 NeisAudit 학교 룰팩(.json) 형식이 아닙니다.');
        return;
      }
      const validTerms: CustomForbiddenTerm[] = parsed.terms
        .filter((t) => t && typeof t.keyword === 'string' && t.keyword.trim().length > 0)
        .map((t, idx) => ({
          id: t.id || `imported-${Date.now()}-${idx}`,
          keyword: t.keyword.trim(),
          reason: typeof t.reason === 'string' ? t.reason : '',
          createdAt: t.createdAt || new Date().toISOString(),
          kind:
            t.kind === 'ALLOWLIST' || t.kind === 'COMMON_ACTIVITY'
              ? t.kind
              : 'FORBIDDEN',
          replacement: typeof t.replacement === 'string' ? t.replacement.trim() || undefined : undefined,
        }));

      if (validTerms.length === 0) {
        setImportFeedback('가져올 규칙 항목이 비어 있습니다.');
        return;
      }

      if (onImportTerms) {
        await onImportTerms(validTerms);
      } else {
        for (const t of validTerms) {
          await onAddTerm(t.keyword, t.reason, t.kind, t.replacement);
        }
      }
      setImportFeedback(`학교 룰팩에서 ${validTerms.length}건의 규칙을 불러왔습니다.`);
    } catch {
      setImportFeedback('JSON 파일을 해석하지 못했습니다. 룰팩 파일을 다시 확인하세요.');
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
      aria-labelledby="custom-dict-title"
      style={{ maxWidth: '720px' }}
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
              교내 커스텀 사전 · 순화어 · 학교 룰팩 (IndexedDB 로컬 저장)
            </h1>
            <p className="text-xs text-[#475569]">
              금지어+순화어, 교내 허용어, 공통 활동 문구(중복 제외)를 관리하고 JSON 룰팩으로 동료 교사와 공유합니다.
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
        {/* Rule kind selector */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[#DCE2EC] bg-[#F6F7F9] p-0.5">
            {(['FORBIDDEN', 'ALLOWLIST', 'COMMON_ACTIVITY'] as CustomRuleKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  kind === k
                    ? 'bg-[#1E3A5F] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {KIND_LABELS[k].label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportRulePackFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              <Upload className="h-3.5 w-3.5" />
              룰팩 가져오기
            </button>
            <button
              type="button"
              onClick={handleExportRulePack}
              disabled={terms.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-white px-2.5 py-1 text-xs font-semibold text-[#1E3A5F] hover:bg-[#EEF2F7] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              룰팩 내보내기
            </button>
          </div>
        </div>

        <p className="text-[11px] text-[#475569]">{KIND_LABELS[kind].desc}</p>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="custom-kw" className="block text-xs font-semibold text-[#0F172A] mb-1">
                {kind === 'COMMON_ACTIVITY'
                  ? '공통 활동 문구 (6자 이상)'
                  : kind === 'ALLOWLIST'
                    ? '교내 허용 키워드'
                    : '금지 키워드'}
              </label>
              <input
                id="custom-kw"
                type="text"
                autoFocus
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder={
                  kind === 'COMMON_ACTIVITY'
                    ? '예: 기후변화 대응 방안을 주제로 모둠 탐구 활동을 수행함'
                    : kind === 'ALLOWLIST'
                      ? '예: 교내 과학탐구대회, 엔트리'
                      : '예: 지역영재캠프, OOO재단'
                }
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F172A]"
              />
            </div>

            {kind === 'FORBIDDEN' ? (
              <div>
                <label
                  htmlFor="custom-replacement"
                  className="block text-xs font-semibold text-[#0F172A] mb-1"
                >
                  권장 순화어 (선택 · 1클릭 치환)
                </label>
                <input
                  id="custom-replacement"
                  type="text"
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                  placeholder="예: 교내 심화 탐구 프로그램"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F172A]"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="custom-reason"
                  className="block text-xs font-semibold text-[#0F172A] mb-1"
                >
                  메모 / 근거 (선택)
                </label>
                <input
                  id="custom-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="예: 2학기 학교교육계획서 반영 행사"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F172A]"
                />
              </div>
            )}
          </div>

          {kind === 'FORBIDDEN' && (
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
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!keyword.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              {KIND_LABELS[kind].label} 추가
            </button>
          </div>
        </form>

        {importFeedback && (
          <p className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#1E3A5F]">
            {importFeedback}
          </p>
        )}

        <div className="border-t border-[#EEF1F6] pt-3">
          {terms.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#64748B]">
              등록된 교내 커스텀 규칙이 없습니다. 기본 내장 사전(공인어학·교외상·대학명·석차/특허·초중고 영역별 기재요령)은 항상 활성화됩니다.
            </p>
          ) : (
            <ul className="divide-y divide-[#EEF1F6] rounded-xl border border-[#DCE2EC]">
              {terms.map((term) => {
                const k: CustomRuleKind = term.kind ?? 'FORBIDDEN';
                return (
                  <li
                    key={term.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${KIND_LABELS[k].badge}`}
                        >
                          {KIND_LABELS[k].label}
                        </span>
                        <span className="font-bold text-[#0F172A] break-words">
                          {term.keyword}
                        </span>
                        {term.replacement && (
                          <span className="rounded bg-[#ECFDF5] px-1.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                            → {term.replacement}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#475569]">{term.reason}</p>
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
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}
