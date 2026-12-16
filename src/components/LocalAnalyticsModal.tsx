import { useEffect, useRef, useState } from 'react';
import { BarChart3, Search, Sparkles, Terminal, X } from 'lucide-react';
import type { QualityStatsReport } from '../types/neisAudit';
import type { LocalClassAnalyticsReport } from '../services/local/localClassAnalytics';

interface LocalAnalyticsModalProps {
  open: boolean;
  localAnalytics: LocalClassAnalyticsReport;
  aiQualityStats: QualityStatsReport | null;
  maxBytes: number;
  onFilterByCliche: (phrase: string) => void;
  onClose: () => void;
}

/**
 * 100% 오프라인 학급·학년 품질 대시보드 + (선택) AI Stage 3 통계 검산 통합 모달
 */
export function LocalAnalyticsModal({
  open,
  localAnalytics,
  aiQualityStats,
  maxBytes,
  onFilterByCliche,
  onClose,
}: LocalAnalyticsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const [tab, setTab] = useState<'LOCAL' | 'AI'>('LOCAL');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setTab('LOCAL');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const maxBucketCount = Math.max(
    1,
    ...localAnalytics.byteHistogram.map((b) => b.count)
  );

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
      aria-labelledby="local-analytics-title"
      style={{ maxWidth: '860px' }}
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
            <h1 id="local-analytics-title" className="text-base font-bold text-[#0F172A]">
              학급·학년 품질 분석 대시보드 (오프라인 즉시 집계)
            </h1>
            <p className="text-xs text-[#475569]">
              바이트 활용 분포, 반별 마감 진행률, 학급 내 반복 상투어(클리셰)를 API 호출 없이 즉시 분석합니다.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="학급 통계 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      {aiQualityStats && (
        <div className="flex items-center gap-2 border-b border-[#DCE2EC] bg-white px-5 pt-2">
          <button
            type="button"
            onClick={() => setTab('LOCAL')}
            className={`border-b-2 px-3 py-2 text-xs font-semibold ${
              tab === 'LOCAL'
                ? 'border-[#1E3A5F] text-[#0F172A]'
                : 'border-transparent text-[#64748B]'
            }`}
          >
            오프라인 분포 · 상투어 레이더
          </button>
          <button
            type="button"
            onClick={() => setTab('AI')}
            className={`border-b-2 px-3 py-2 text-xs font-semibold ${
              tab === 'AI'
                ? 'border-[#1E3A5F] text-[#0F172A]'
                : 'border-transparent text-[#64748B]'
            }`}
          >
            AI Stage 3 Code Execution 검산
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5 space-y-4">
        {tab === 'LOCAL' || !aiQualityStats ? (
          <>
            {/* 핵심 요약 타일 4종 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <MetricCard
                label="점검 완료율"
                value={`${localAnalytics.completionPct}%`}
                sub={`${localAnalytics.resolvedStudents} / ${localAnalytics.totalStudents}명`}
              />
              <MetricCard
                label="평균 NEIS 바이트"
                value={`${localAnalytics.avgBytes.toLocaleString()}B`}
                sub={`상한 대비 ${localAnalytics.avgUtilPct}%`}
              />
              <MetricCard
                label="중앙값 바이트"
                value={`${localAnalytics.medianBytes.toLocaleString()}B`}
                sub={`상한 ${maxBytes.toLocaleString()}B`}
              />
              <MetricCard
                label="최소 ~ 최대"
                value={`${localAnalytics.minBytes} ~ ${localAnalytics.maxBytesUsed}B`}
                sub="분량 편차 확인"
              />
            </div>

            {/* 바이트 6구간 분포 히스토그램 */}
            <div className="rounded-xl border border-[#DCE2EC] bg-white p-4">
              <h2 className="text-xs font-bold text-[#0F172A] mb-3">
                NEIS 바이트 활용률 구간별 학생 분포
              </h2>
              <div className="grid grid-cols-6 gap-2.5 items-end h-36 pt-4">
                {localAnalytics.byteHistogram.map((bucket) => {
                  const barPct = Math.max(
                    bucket.count > 0 ? 12 : 4,
                    Math.round((bucket.count / maxBucketCount) * 100)
                  );
                  const barColor =
                    bucket.tone === 'over'
                      ? 'bg-[#DC2626]'
                      : bucket.tone === 'high'
                        ? 'bg-[#D97706]'
                        : bucket.tone === 'mid'
                          ? 'bg-[#1E3A5F]'
                          : 'bg-[#64748B]';
                  return (
                    <div key={bucket.id} className="flex flex-col items-center gap-1 h-full justify-end">
                      <span className="font-mono text-[11px] font-bold text-[#0F172A] tabular-nums">
                        {bucket.count}명
                      </span>
                      <div className="w-full max-w-[54px] flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-md ${barColor} transition-[height] duration-200`}
                          style={{ height: `${barPct}%` }}
                          title={`${bucket.label}: ${bucket.count}명 (${bucket.ratioPct}%)`}
                        />
                      </div>
                      <span className="text-[10px] font-medium text-[#475569] text-center">
                        {bucket.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 학급 상투어(클리셰) Top 15 레이더 */}
            <div className="rounded-xl border border-[#DCE2EC] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[#0284C7]" />
                  <h2 className="text-xs font-bold text-[#0F172A]">
                    학급 반복 상투어(클리셰) 레이더
                  </h2>
                </div>
                <span className="text-[11px] text-[#475569]">
                  표현을 클릭하면 해당 문구가 포함된 학생만 즉시 필터링합니다
                </span>
              </div>
              {localAnalytics.topCliches.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#64748B]">
                  3명 이상 반복 사용된 과다 상투어 구절이 발견되지 않았습니다.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {localAnalytics.topCliches.map((item) => (
                    <button
                      key={item.phrase}
                      type="button"
                      onClick={() => {
                        onFilterByCliche(item.phrase);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-1 text-xs font-semibold text-[#075985] hover:bg-[#E0F2FE] transition-colors"
                    >
                      <Search className="h-3 w-3" />
                      <span>&ldquo;{item.phrase}&rdquo;</span>
                      <span className="rounded-full bg-white px-1.5 py-0.2 font-mono text-[10px] font-bold text-[#0284C7] tabular-nums">
                        {item.studentCount}명 ({item.ratioPct}%)
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 다학급(반별) 마감 진행률 표 */}
            {localAnalytics.classStats.length > 0 && (
              <div className="rounded-xl border border-[#DCE2EC] bg-white p-4">
                <h2 className="text-xs font-bold text-[#0F172A] mb-2.5">학급별 마감 현황</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE2EC] text-[#475569]">
                        <th className="py-1.5 pr-3">학급</th>
                        <th className="py-1.5 px-3">인원</th>
                        <th className="py-1.5 px-3">점검 완료</th>
                        <th className="py-1.5 px-3">미해결 이슈 학생</th>
                        <th className="py-1.5 pl-3 text-right">평균 바이트</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF1F6] tabular-nums">
                      {localAnalytics.classStats.map((cls) => (
                        <tr key={cls.classKey}>
                          <td className="py-2 pr-3 font-bold text-[#0F172A]">
                            {cls.classKey === '미분류' ? '전체(미분류)' : `${cls.classKey}반`}
                          </td>
                          <td className="py-2 px-3">{cls.total}명</td>
                          <td className="py-2 px-3 text-[#047857] font-semibold">
                            {cls.resolved}명 ({Math.round((cls.resolved / Math.max(1, cls.total)) * 100)}%)
                          </td>
                          <td className="py-2 px-3 text-[#B91C1C] font-semibold">
                            {cls.issueStudents}명
                          </td>
                          <td className="py-2 pl-3 text-right font-mono">
                            {cls.avgBytes.toLocaleString()}B
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#DCE2EC] bg-white p-4">
              <p className="text-xs font-semibold text-[#1E3A5F] mb-1">AI 종합 점검 소견</p>
              <p className="text-sm leading-6 text-[#0F172A]">{aiQualityStats.executiveSummary}</p>
            </div>
            {aiQualityStats.codeExecutionLog && (
              <details open className="rounded-xl border border-[#DCE2EC] bg-white p-4">
                <summary className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#1E3A5F]">
                  <Terminal className="h-4 w-4" />
                  Python Code Execution 검산 로그
                </summary>
                <pre className="mt-3 overflow-x-auto rounded-lg bg-[#0F172A] p-3 font-mono text-[11px] leading-5 text-[#E2E8F0]">
                  {aiQualityStats.codeExecutionLog}
                </pre>
              </details>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-[#DCE2EC] bg-white p-3.5">
      <div className="text-[11px] font-medium text-[#475569]">{label}</div>
      <div className="mt-1 font-mono text-base font-bold text-[#0F172A] tabular-nums">{value}</div>
      <div className="mt-0.5 text-[11px] text-[#64748B]">{sub}</div>
    </div>
  );
}
