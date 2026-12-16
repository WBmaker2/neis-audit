import { useCallback, useRef, useState } from 'react';
import type { StudentRecordRow } from '../types/neisAudit';

interface HistoryEntry {
  records: StudentRecordRow[];
}

const MAX_UNDO_HISTORY = 30;

/**
 * 편집 실행 취소(Undo) / 다시 실행(Redo) 스택 및 수동 타이핑 디바운스 스냅샷 관리 훅
 */
export function useAuditHistory(
  records: StudentRecordRow[],
  setRecords: React.Dispatch<React.SetStateAction<StudentRecordRow[]>>,
  showToast: (msg: string) => void
) {
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);
  const lastManualUndoRef = useRef<{ anonId: string; ts: number }>({ anonId: '', ts: 0 });

  const pushSnapshot = useCallback((currentRecords: StudentRecordRow[]) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), { records: currentRecords }]);
    setRedoStack([]);
  }, []);

  const shouldRecordManualSnapshot = useCallback((anonId: string): boolean => {
    const now = Date.now();
    const should =
      lastManualUndoRef.current.anonId !== anonId ||
      now - lastManualUndoRef.current.ts > 1200;
    if (should) {
      lastManualUndoRef.current = { anonId, ts: now };
    }
    return should;
  }, []);

  const markManualTimestamp = useCallback((anonId: string) => {
    lastManualUndoRef.current = { anonId, ts: Date.now() };
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((rPrev) => [...rPrev, { records }]);
      setRecords(last.records);
      showToast('직전 편집을 실행 취소했습니다.');
      return prev.slice(0, -1);
    });
  }, [records, setRecords, showToast]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setUndoStack((uPrev) => [...uPrev, { records }]);
      setRecords(last.records);
      showToast('편집을 다시 실행했습니다.');
      return prev.slice(0, -1);
    });
  }, [records, setRecords, showToast]);

  const clearHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
    lastManualUndoRef.current = { anonId: '', ts: 0 };
  }, []);

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    pushSnapshot,
    shouldRecordManualSnapshot,
    markManualTimestamp,
    handleUndo,
    handleRedo,
    clearHistory,
  };
}
