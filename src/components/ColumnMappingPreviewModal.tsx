import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileSpreadsheet, Table2, X } from 'lucide-react';
import type { ColumnMappingConfig, TabularPreviewData } from '../types/neisAudit';
import type { RawImportedStudentRow } from '../services/local/localAnonymizer';
import {
  extractRowsWithColumnMapping,
  inferColumnMapping,
} from '../services/csv/excelWorkbookParser';

interface ColumnMappingPreviewModalProps {
  preview: TabularPreviewData | null;
  onConfirm: (rows: RawImportedStudentRow[], metaLabel: string) => void;
  onClose: () => void;
}

export function ColumnMappingPreviewModal({
  preview,
  onConfirm,
  onClose,
}: ColumnMappingPreviewModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [mapping, setMapping] = useState<ColumnMappingConfig | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (preview) {
      const initialSheet = preview.sheets[0];
      if (initialSheet) {
        setMapping(inferColumnMapping(initialSheet.rows, 0));
      }
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [preview]);

  const activeSheet = preview && mapping ? preview.sheets[mapping.sheetIndex] ?? preview.sheets[0] : null;

  const colCount = useMemo(() => {
    if (!activeSheet) return 0;
    return Math.max(...activeSheet.rows.slice(0, 30).map((r) => r.length), 1);
  }, [activeSheet]);

  const colHeaders = useMemo(() => {
    if (!activeSheet || !mapping) return [];
    const headerRow = mapping.hasHeaderRow ? activeSheet.rows[mapping.headerRowIndex] ?? [] : [];
    return Array.from({ length: colCount }, (_, idx) => {
      const raw = headerRow[idx]?.trim();
      return raw ? `${idx + 1}열: ${raw}` : `${idx + 1}열`;
    });
  }, [activeSheet, mapping, colCount]);

  const extractedPreviewCount = useMemo(() => {
    if (!activeSheet || !mapping) return 0;
    return extractRowsWithColumnMapping(activeSheet.rows, mapping).length;
  }, [activeSheet, mapping]);

  const handleSheetChange = (sheetIndex: number) => {
    if (!preview) return;
    const sheet = preview.sheets[sheetIndex];
    if (!sheet) return;
    setMapping(inferColumnMapping(sheet.rows, sheetIndex));
  };

  const handleConfirm = () => {
    if (!preview || !activeSheet || !mapping) return;
    const rows = extractRowsWithColumnMapping(activeSheet.rows, mapping);
    if (rows.length === 0) return;
    const sheetSuffix =
      preview.sheets.length > 1 ? ` · ${activeSheet.name}` : '';
    onConfirm(
      rows,
      `${preview.fileName}${sheetSuffix} (${preview.detectedEncoding}, ${rows.length}명)`
    );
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

  if (!preview || !activeSheet || !mapping) {
    return <dialog ref={dialogRef} onClose={onClose} aria-labelledby="colmap-title" />;
  }

  const previewRows = activeSheet.rows.slice(0, 8);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="colmap-title"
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
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="colmap-title" className="text-base font-bold text-[#0F172A]">
              파일 시트 및 열 매핑 미리보기 ({preview.fileName})
            </h1>
            <p className="text-xs text-[#475569]">
              상단 안내 행을 제외하고 성명·학번·생기부 본문 열이 올바르게 매핑되었는지 확인하세요.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="열 매핑 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5 space-y-4">
        {/* Controls row */}
        <div className="grid gap-3 rounded-xl border border-[#DCE2EC] bg-white p-4 sm:grid-cols-3 lg:grid-cols-6">
          {preview.sheets.length > 1 && (
            <div>
              <label htmlFor="map-sheet" className="block text-[11px] font-semibold text-[#334155] mb-1">
                엑셀 시트 선택
              </label>
              <select
                id="map-sheet"
                value={mapping.sheetIndex}
                onChange={(e) => handleSheetChange(Number(e.target.value))}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 text-xs text-[#0F172A]"
              >
                {preview.sheets.map((s, i) => (
                  <option key={s.name + i} value={i}>
                    {s.name} ({s.rows.length}행)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="map-header-row" className="block text-[11px] font-semibold text-[#334155] mb-1">
              헤더 시작 행
            </label>
            <select
              id="map-header-row"
              value={mapping.hasHeaderRow ? String(mapping.headerRowIndex) : 'NONE'}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'NONE') {
                  setMapping({ ...mapping, hasHeaderRow: false, headerRowIndex: 0 });
                } else {
                  setMapping({ ...mapping, hasHeaderRow: true, headerRowIndex: Number(val) });
                }
              }}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2 py-1.5 text-xs text-[#0F172A]"
            >
              <option value="NONE">헤더 행 없음 (1행부터 데이터)</option>
              {activeSheet.rows.slice(0, 8).map((_, idx) => (
                <option key={idx} value={idx}>
                  {idx + 1}행을 헤더로 사용
                </option>
              ))}
            </select>
          </div>

          <ColSelect
            id="map-text-col"
            label="생기부 본문 열 (필수)"
            value={mapping.textCol}
            headers={colHeaders}
            allowNone={false}
            highlight
            onChange={(col) => setMapping({ ...mapping, textCol: col })}
          />
          <ColSelect
            id="map-name-col"
            label="성명 열 (로컬 분리)"
            value={mapping.nameCol}
            headers={colHeaders}
            onChange={(col) => setMapping({ ...mapping, nameCol: col })}
          />
          <ColSelect
            id="map-sid-col"
            label="학번 열 (로컬 분리)"
            value={mapping.studentIdCol}
            headers={colHeaders}
            onChange={(col) => setMapping({ ...mapping, studentIdCol: col })}
          />
          <ColSelect
            id="map-num-col"
            label="번호 열"
            value={mapping.numberCol}
            headers={colHeaders}
            onChange={(col) => setMapping({ ...mapping, numberCol: col })}
          />
        </div>

        {/* Preview table */}
        <div className="rounded-xl border border-[#DCE2EC] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#EEF1F6] bg-[#F8FAFC] px-4 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
              <Table2 className="h-3.5 w-3.5 text-[#1E3A5F]" />
              상위 {previewRows.length}행 미리보기
            </span>
            <span className="font-mono font-bold text-[#1E3A5F] tabular-nums">
              추출 예정 학생: {extractedPreviewCount}명
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#DCE2EC] bg-[#F8FAFC]">
                  <th className="px-3 py-2 font-mono text-[11px] text-[#64748B] w-10">행</th>
                  {colHeaders.map((h, cIdx) => {
                    const roleBadge =
                      cIdx === mapping.textCol
                        ? '본문'
                        : cIdx === mapping.nameCol
                          ? '성명'
                          : cIdx === mapping.studentIdCol
                            ? '학번'
                            : cIdx === mapping.numberCol
                              ? '번호'
                              : null;
                    return (
                      <th key={cIdx} className="px-3 py-2 font-semibold text-[#0F172A] whitespace-nowrap">
                        <span>{h}</span>
                        {roleBadge && (
                          <span
                            className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              roleBadge === '본문'
                                ? 'bg-[#1E3A5F] text-white'
                                : 'bg-[#ECFDF5] text-[#047857]'
                            }`}
                          >
                            {roleBadge}
                          </span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F6]">
                {previewRows.map((row, rIdx) => {
                  const isHeader = mapping.hasHeaderRow && rIdx === mapping.headerRowIndex;
                  const isSkipped = mapping.hasHeaderRow && rIdx < mapping.headerRowIndex;
                  return (
                    <tr
                      key={rIdx}
                      className={
                        isHeader
                          ? 'bg-[#EFF6FF] font-semibold text-[#1E3A5F]'
                          : isSkipped
                            ? 'bg-[#F8FAFC] text-[#94A3B8] line-through'
                            : 'bg-white text-[#334155]'
                      }
                    >
                      <td className="px-3 py-2 font-mono text-[11px] text-[#64748B] tabular-nums">
                        {rIdx + 1}
                      </td>
                      {Array.from({ length: colCount }, (_, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-3 py-2 max-w-[320px] truncate ${
                            cIdx === mapping.textCol && !isHeader && !isSkipped
                              ? 'bg-[#F8FAFC] font-medium text-[#0F172A]'
                              : ''
                          }`}
                          title={row[cIdx] ?? ''}
                        >
                          {row[cIdx] ?? ''}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-[#DCE2EC] bg-white px-5 py-3.5">
        <p className="text-xs text-[#475569]">
          성명·학번 열은 즉시 로컬 메모리(<code className="font-mono">LocalRosterMap</code>)에만 분리 보관됩니다.
        </p>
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
            disabled={extractedPreviewCount === 0}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            {extractedPreviewCount}명 매핑 확정 및 감사 시작
          </button>
        </div>
      </div>
    </dialog>
  );
}

function ColSelect({
  id,
  label,
  value,
  headers,
  allowNone = true,
  highlight = false,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  headers: string[];
  allowNone?: boolean;
  highlight?: boolean;
  onChange: (col: number) => void;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className={`block text-[11px] font-semibold mb-1 ${
          highlight ? 'text-[#1E3A5F]' : 'text-[#334155]'
        }`}
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`w-full rounded-lg border px-2 py-1.5 text-xs text-[#0F172A] ${
          highlight ? 'border-[#1E3A5F] bg-[#EFF6FF] font-semibold' : 'border-[#CBD5E1] bg-white'
        }`}
      >
        {allowNone && <option value={-1}>사용 안 함</option>}
        {headers.map((h, idx) => (
          <option key={idx} value={idx}>
            {h}
          </option>
        ))}
      </select>
    </div>
  );
}
