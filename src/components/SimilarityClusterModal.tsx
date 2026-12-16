import { useEffect, useRef } from 'react';
import { CopyCheck, PlusCircle, Users, X } from 'lucide-react';
import type {
  LocalRosterMap,
  SimilarityCluster,
  SimilarityPair,
} from '../types/neisAudit';
import { formatStudentDisplayLabel } from '../services/local/localAnonymizer';

interface SimilarityClusterModalProps {
  open: boolean;
  clusters: SimilarityCluster[];
  pairs: SimilarityPair[];
  rosterMap: LocalRosterMap;
  showRealNames: boolean;
  onOpenPair: (pair: SimilarityPair) => void;
  onExcludeCommonPhrase: (phrase: string) => void;
  onClose: () => void;
}

export function SimilarityClusterModal({
  open,
  clusters,
  pairs,
  rosterMap,
  showRealNames,
  onOpenPair,
  onExcludeCommonPhrase,
  onClose,
}: SimilarityClusterModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const pairMap = new Map(pairs.map((p) => [p.id, p]));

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
      aria-labelledby="sim-cluster-title"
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
          <CopyCheck className="h-5 w-5 text-[#4F46E5]" />
          <div>
            <h1 id="sim-cluster-title" className="text-base font-bold text-[#0F172A]">
              학생 간 중복 의심 클러스터 ({clusters.length}개 그룹 · 총 {pairs.length}쌍)
            </h1>
            <p className="text-xs text-[#475569]">
              동일 도입부나 문장을 공유하는 학생들을 그룹으로 묶어 표시합니다. 수행평가 공통 과제 문구는 1클릭으로 중복 비교에서 제외할 수 있습니다.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="중복 클러스터 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5 space-y-4">
        {clusters.length === 0 ? (
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-6 text-center text-xs font-medium text-[#065F46]">
            현재 탐지된 중복 의심 클러스터가 없습니다.
          </div>
        ) : (
          clusters.map((cluster, idx) => (
            <div
              key={cluster.id}
              className="rounded-xl border border-[#C7D2FE] bg-white p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-bold text-[#3730A3]">
                    <Users className="h-3.5 w-3.5" />
                    공통 문장 그룹 #{idx + 1} ({cluster.memberAnonIds.length}명)
                  </span>
                  <span className="text-xs font-semibold text-[#475569] tabular-nums">
                    최대 유사도 {Math.round(cluster.maxScore * 100)}% · {cluster.pairIds.length}쌍 연결
                  </span>
                </div>
              </div>

              {/* Members */}
              <div className="flex flex-wrap gap-1.5">
                {cluster.memberAnonIds.map((anonId) => (
                  <span
                    key={anonId}
                    className="rounded-md border border-[#DCE2EC] bg-[#F8FAFC] px-2 py-0.5 text-xs font-semibold text-[#0F172A]"
                  >
                    {formatStudentDisplayLabel(anonId, rosterMap, showRealNames)}
                  </span>
                ))}
              </div>

              {/* Shared sentences + 1-click exclude as common activity */}
              {cluster.sharedSentences.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#475569]">공유된 대표 문장</p>
                  {cluster.sharedSentences.map((sent, sIdx) => (
                    <div
                      key={sIdx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#78350F]"
                    >
                      <span className="flex-1 min-w-[200px]">{sent}</span>
                      <button
                        type="button"
                        onClick={() => onExcludeCommonPhrase(sent)}
                        title="수행평가 공통 과제 설명 등 의도된 공통 문구라면 중복 비교에서 제외합니다"
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#1E3A5F] hover:bg-[#EEF2F7]"
                      >
                        <PlusCircle className="h-3 w-3" />
                        공통 활동 문구 제외
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick pair compare triggers */}
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#EEF1F6]">
                {cluster.pairIds.slice(0, 6).map((pid) => {
                  const pair = pairMap.get(pid);
                  if (!pair) return null;
                  const labelA = formatStudentDisplayLabel(pair.anonIdA, rosterMap, showRealNames);
                  const labelB = formatStudentDisplayLabel(pair.anonIdB, rosterMap, showRealNames);
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPair(pair);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#818CF8] bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#3730A3] hover:bg-[#E0E7FF]"
                    >
                      {labelA} ↔ {labelB} ({Math.round(pair.overallScore * 100)}%) 병렬 수정
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </dialog>
  );
}
