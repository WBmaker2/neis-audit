import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileDiff, FileSpreadsheet, X } from 'lucide-react';
import type { LocalRosterMap, StudentRecordRow } from '../types/neisAudit';
import {
  extractRowsWithColumnMapping,
  inferColumnMapping,
  loadSpreadsheetOrCsvPreview,
} from '../services/csv/excelWorkbookParser';
import { parseNeisTabularText } from '../services/csv/neisCsvParser';
import {
  type CrossSectionComparisonSummary,
  compareCrossSectionRecords,
} from '../services/local/crossSectionOverlap';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';

interface CrossSectionCompareModalProps {
  open: boolean;
  currentSectionName: string;
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  showRealNames: boolean;
  onJumpToStudent: (anonId: string) => void;
  onClose: () => void;
}

/**
 * 동일 학급의 다른 영역(예: 교과 세특 ↔ 동아리/진로/자율/행발) 간
 * 내용 이중 기재(중복 서술)를 100% 브라우저 로컬에서 비교·탐지하는 모달입니다.
 */
export function CrossSectionCompareModal({
  open,
  currentSectionName,
  records,
  rosterMap,
  showRealNames,
  onJumpToStudent,
  onClose,
}: CrossSectionCompareModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [pasteText, setPasteText] = useState('');
  const [summary, setSummary] = useState<CrossSectionComparisonSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    try {
      const preview = await loadSpreadsheetOrCsvPreview(file);
      const sheet = preview.sheets[0];
      if (!sheet || sheet.rows.length === 0) {
        setErrorMsg('비교 파일에서 유효한 행을 찾지 못했습니다.');
        return;
      }
      const autoMap = inferColumnMapping(sheet.rows, 0);
      const extracted = extractRowsWithColumnMapping(sheet.rows, autoMap);
      if (extracted.length === 0) {
        setErrorMsg('비교 파일에서 학생 본문 열을 찾지 못했습니다.');
        return;
      }
      const res = compareCrossSectionRecords(records, rosterMap, extracted, file.name);
      setSummary(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '비교 파일을 읽지 못했습니다.');
    }
  };

  const handlePasteCompare = () => {
    setErrorMsg(null);
    const parsed = parseNeisTabularText(pasteText);
    if (parsed.rows.length === 0) {
      setErrorMsg(parsed.warnings[0] ?? '붙여넣은 텍스트에서 비교할 행을 찾지 못했습니다.');
      return;
    }
    const res = compareCrossSectionRecords(records, rosterMap, parsed.rows, '붙여넣은 타 영역');
    setSummary(res);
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
      aria-labelledby="cross-section-title"
      style={{ maxWidth: '880px' }}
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
          <FileDiff className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="cross-section-title" className="text-base font-bold text-[#0F172A]">
              영역 간 이중 기재 점검 (현재: {currentSectionName})
            </h1>
            <p className="text-xs text-[#475569]">
              동일 학생의 타 영역 파일(예: 동아리·진로·자율·행발 .xlsx/.csv)을 브라우저 로컬에서 비교해 내용 중복 기재를 적발합니다.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="영역 간 이중 기재 점검 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5 space-y-4">
        <div className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#0F172A]">
              비교할 타 영역 파일 불러오기 또는 붙여넣기 (외부 전송 없음)
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv,.tsv,.txt"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E3A5F] hover:bg-[#EEF2F7]"
            >
              <FileSpreadsheet className="h-4 w-4" />
              비교 파일(.xlsx / .csv) 선택
            </button>
          </div>

          <div className="space-y-2">
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={3}
              placeholder="또는 타 영역 엑셀/구글시트 열 [학번/성명/본문]을 붙여넣고 아래 버튼을 누르세요..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 text-xs text-[#0F172A] focus:bg-white"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!pasteText.trim()}
                onClick={handlePasteCompare}
                className="rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-40"
              >
                붙여넣은 타 영역과 중복 비교
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {errorMsg}
            </p>
          )}
        </div>

        {summary && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2.5 text-xs text-[#1E3A5F]">
              <span>
                비교 대상: <strong>{summary.otherLabel}</strong> (매칭된 학생 {summary.matchedStudents}명)
              </span>
              <span className="font-bold">
                이중 기재 의심: {summary.flaggedItems.length}명
              </span>
            </div>

            {summary.flaggedItems.length === 0 ? (
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-5 text-center text-xs font-medium text-[#065F46]">
                현재 영역과 비교 대상 영역 사이에 이중 기재(문장 중복) 의심 사례가 발견되지 않았습니다.
              </div>
            ) : (
              summary.flaggedItems.map((item) => (
                <div
                  key={item.anonId}
                  className="rounded-xl border border-[#FDE68A] bg-white p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-[#D97706]" />
                      <span className="text-xs font-bold text-[#0F172A]">
                        {formatStudentDisplayLabel(item.anonId, rosterMap, showRealNames)}
                      </span>
                      <span className="rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 text-[11px] font-bold text-[#92400E] tabular-nums">
                        유사도 {Math.round(item.overallScore * 100)}% · 중복 문장 {item.overlappingSentences.length}건
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToStudent(item.anonId);
                        onClose();
                      }}
                      className="rounded-lg bg-[#1E3A5F] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#162C49]"
                    >
                      이 학생 수정하러 이동
                    </button>
                  </div>

                  {item.overlappingSentences.length > 0 && (
                    <ul className="list-disc pl-5 text-xs text-[#78350F] space-y-1">
                      {item.overlappingSentences.slice(0, 3).map((ov, idx) => (
                        <li key={idx}>
                          {ov.sentenceA} ({Math.round(ov.similarity * 100)}%)
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
