import { useEffect, useRef, useState } from 'react';
import { FolderKanban, FolderOpen, Link2, Save, Trash2, X } from 'lucide-react';
import { SCHOOL_LEVEL_LABELS } from '../constants/neisPresets';
import type { DraftAutoSaveSnapshot } from '../types/neisAudit';
import {
  extractRowsWithColumnMapping,
  inferColumnMapping,
  loadSpreadsheetOrCsvPreview,
} from '../services/csv/excelWorkbookParser';
import type { RawImportedStudentRow } from '../services/local/localAnonymizer';

interface WorkspaceSwitcherModalProps {
  open: boolean;
  hasActiveRecords: boolean;
  hasLocalRoster?: boolean;
  defaultTitle: string;
  workspaces: DraftAutoSaveSnapshot[];
  onSaveCurrentWorkspace: (title: string) => Promise<void>;
  onLoadWorkspace: (ws: DraftAutoSaveSnapshot) => void;
  onDeleteWorkspace: (sessionId: string) => Promise<void>;
  onReattachRosterRows?: (rows: RawImportedStudentRow[], fileName: string) => void;
  onClose: () => void;
}

/**
 * Zero-PII 멀티 학급·과목 워크스페이스 보관함 모달:
 * - 중등 다학급 교과교사 및 초·중·고 담임교사가 여러 반/영역의 익명 작업 세션을
 *   브라우저 IndexedDB에 안전하게 보관·전환할 수 있습니다 (실명·학번 미저장).
 */
export function WorkspaceSwitcherModal({
  open,
  hasActiveRecords,
  hasLocalRoster = true,
  defaultTitle,
  workspaces,
  onSaveCurrentWorkspace,
  onLoadWorkspace,
  onDeleteWorkspace,
  onReattachRosterRows,
  onClose,
}: WorkspaceSwitcherModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const rosterFileInputRef = useRef<HTMLInputElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const [titleInput, setTitleInput] = useState(defaultTitle);
  const [saving, setSaving] = useState(false);
  const [reattachError, setReattachError] = useState<string | null>(null);

  const handleRosterFile = async (file: File) => {
    setReattachError(null);
    try {
      const preview = await loadSpreadsheetOrCsvPreview(file);
      const sheet = preview.sheets[0];
      if (!sheet || sheet.rows.length === 0) {
        setReattachError('명부 파일에서 유효한 행을 찾지 못했습니다.');
        return;
      }
      const mapping = inferColumnMapping(sheet.rows, 0);
      const rows = extractRowsWithColumnMapping(sheet.rows, mapping);
      if (rows.length === 0) {
        setReattachError('명부 파일에서 학생 행을 추출하지 못했습니다.');
        return;
      }
      onReattachRosterRows?.(rows, file.name);
      onClose();
    } catch (err) {
      setReattachError(err instanceof Error ? err.message : '명부 파일을 읽지 못했습니다.');
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setTitleInput(defaultTitle);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, defaultTitle]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasActiveRecords) return;
    setSaving(true);
    try {
      await onSaveCurrentWorkspace(titleInput.trim() || defaultTitle || '익명 워크스페이스');
    } finally {
      setSaving(false);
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
      aria-labelledby="workspace-modal-title"
      style={{ maxWidth: '700px' }}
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
          <FolderKanban className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="workspace-modal-title" className="text-base font-bold text-[#0F172A]">
              멀티 학급·과목 익명 워크스페이스 보관함 (Zero-PII)
            </h1>
            <p className="text-xs text-[#475569]">
              여러 반·영역 작업을 브라우저 IndexedDB에 익명 보관하고 자유롭게 전환합니다 (실명·학번은 절대 저장되지 않음).
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="워크스페이스 보관함 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5 space-y-4">
        {/* 익명 복구 세션용 로컬 실명 명부 안전 재결합 카드 */}
        {hasActiveRecords && !hasLocalRoster && onReattachRosterRows && (
          <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#92400E]">
              <Link2 className="h-4 w-4" />
              익명 복구 세션 — 원본 명부 파일로 로컬 실명 재결합
            </div>
            <p className="text-xs text-[#78350F] leading-relaxed">
              Zero-PII 원칙에 따라 복구된 세션에는 실명·학번이 비어 있습니다. 원본 엑셀(.xlsx) 또는 CSV를 다시 선택하면 <strong>지금까지 수정한 본문·예외승인·교차의견은 100% 유지</strong>한 채 브라우저 메모리 실명만 재연결해 NEIS XLSX/CSV로 내려받을 수 있습니다.
            </p>
            <input
              ref={rosterFileInputRef}
              type="file"
              accept=".xlsx,.csv,.tsv,.txt"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleRosterFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => rosterFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#92400E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#78350F]"
            >
              <Link2 className="h-3.5 w-3.5" />
              원본 명부(.xlsx / .csv) 선택해 실명 재결합
            </button>
            {reattachError && (
              <p className="text-xs font-semibold text-[#B91C1C]">{reattachError}</p>
            )}
          </div>
        )}

        {hasActiveRecords && (
          <form
            onSubmit={handleSave}
            className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-2.5"
          >
            <label htmlFor="ws-title-input" className="block text-xs font-bold text-[#0F172A]">
              현재 작업 세션을 익명 워크스페이스로 저장
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="ws-title-input"
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="예: 1-3반 국어 세특 / 초5-2 행발"
                className="flex-1 min-w-[220px] rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs text-[#0F172A]"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-45"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? '저장 중...' : '현재 세션 저장'}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[#0F172A]">저장된 익명 워크스페이스 ({workspaces.length}개)</span>
            <span className="text-[11px] text-[#475569]">실명 재결합이 필요할 때는 원본 파일을 다시 불러오세요</span>
          </div>

          {workspaces.length === 0 ? (
            <div className="rounded-xl border border-[#DCE2EC] bg-white p-6 text-center text-xs text-[#64748B]">
              저장된 워크스페이스가 없습니다. 학급·과목별로 작업을 저장해 두면 마감 기간 중 빠르게 오갈 수 있습니다.
            </div>
          ) : (
            <ul className="space-y-2">
              {workspaces.map((ws) => {
                const resolvedCnt = ws.records.filter((r) => r.resolved).length;
                return (
                  <li
                    key={ws.sessionId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE2EC] bg-white px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#0F172A]">{ws.sourceLabel}</span>
                        <span className="rounded-full bg-[#EEF2F7] px-2 py-0.5 text-[10px] font-semibold text-[#1E3A5F]">
                          {SCHOOL_LEVEL_LABELS[ws.config.schoolLevel]} · {ws.config.sectionName}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#475569] tabular-nums">
                        {ws.records.length}명 (완료 {resolvedCnt}명) · 저장{' '}
                        {ws.updatedAt.slice(0, 16).replace('T', ' ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadWorkspace(ws);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#1E3A5F] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-[#DBEAFE]"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        열기
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteWorkspace(ws.sessionId)}
                        aria-label={`${ws.sourceLabel} 삭제`}
                        className="rounded-lg border border-[#DCE2EC] p-1.5 text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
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
