import { useEffect, useRef } from 'react';
import { BarChart3, Terminal, X } from 'lucide-react';
import type { QualityStatsReport } from '../types/neisAudit';

interface QualityStatsModalProps {
  stats: QualityStatsReport | null;
  open: boolean;
  onClose: () => void;
}

export function QualityStatsModal({ stats, open, onClose }: QualityStatsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && stats && !dialog.open) {
      dialog.showModal();
    } else if ((!open || !stats) && dialog.open) {
      dialog.close();
    }
  }, [open, stats]);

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

  if (!stats) {
    return <dialog ref={dialogRef} onClose={onClose} aria-labelledby="stats-modal-title" />;
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="stats-modal-title"
      style={{ maxWidth: '780px' }}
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
          <BarChart3 className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="stats-modal-title" className="text-base font-bold text-[#0F172A]">
              Stage 3 학급·학년 품질 통계 검산 리포트 (Code Execution)
            </h1>
            <p className="text-xs text-[#475569]">
              Gemini 3.5 Flash-Lite Python 코드 실행으로 검산한 익명 집계 통계입니다.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            autoFocus
            aria-label="통계 리포트 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#F6F7F9]">
        <div className="rounded-xl border border-[#DCE2EC] bg-white p-4">
          <p className="text-xs font-semibold text-[#1E3A5F] mb-1">종합 점검 소견</p>
          <p className="text-sm leading-6 text-[#0F172A]">{stats.executiveSummary}</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatTile label="전체 / 이슈 학생" value={`${stats.studentsWithAnyIssue} / ${stats.totalStudents}명`} />
          <StatTile label="치명 / 주의" value={`${stats.criticalCount} / ${stats.warningCount}건`} />
          <StatTile label="평균 바이트 활용률" value={`${stats.avgByteUtilizationPct.toFixed(1)}%`} />
          <StatTile
            label="최소 ~ 최대 바이트"
            value={`${stats.minByteUsed} ~ ${stats.maxByteUsed}B`}
          />
        </div>

        {stats.categoryBreakdown.length > 0 && (
          <div className="rounded-xl border border-[#DCE2EC] bg-white p-4">
            <h2 className="text-xs font-bold text-[#0F172A] mb-3">유형별 위반 분포</h2>
            <div className="space-y-2">
              {stats.categoryBreakdown.map((item) => (
                <div key={item.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#334155]">{item.category}</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {item.count}건 ({item.ratioPct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#E2E8F0]">
                    <div
                      className="h-full rounded-full bg-[#1E3A5F]"
                      style={{ width: `${Math.min(100, item.ratioPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {stats.codeExecutionLog && (
          <details className="rounded-xl border border-[#DCE2EC] bg-white p-4">
            <summary className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#1E3A5F]">
              <Terminal className="h-4 w-4" />
              Python Code Execution 검산 로그 보기
            </summary>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-[#0F172A] p-3 font-mono text-[11px] leading-5 text-[#E2E8F0]">
              {stats.codeExecutionLog}
            </pre>
          </details>
        )}
      </div>
    </dialog>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#DCE2EC] bg-white p-3">
      <div className="text-[11px] font-medium text-[#475569]">{label}</div>
      <div className="mt-1 font-mono text-sm font-bold text-[#0F172A] tabular-nums">{value}</div>
    </div>
  );
}
