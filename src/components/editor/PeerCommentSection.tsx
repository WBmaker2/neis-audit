import { useMemo } from 'react';
import { Check, MessageSquareText } from 'lucide-react';
import type { PeerReviewComment } from '../../types/neisAudit';
import { computeWordDiff } from '../../services/local/textDiff';

interface PeerCommentSectionProps {
  anonId: string;
  editedText: string;
  peerComment?: PeerReviewComment;
  onUpdatePeerComment: (
    anonId: string,
    note: string,
    approved: boolean,
    suggestedText?: string
  ) => void;
  onAcceptSuggestion: (anonId: string, suggestedText: string) => void;
}

/**
 * 교차점검 의견 메모, 2차 확인 체크, 동료 수정 문구 제안 및 Diff 수락 UI
 */
export function PeerCommentSection({
  anonId,
  editedText,
  peerComment,
  onUpdatePeerComment,
  onAcceptSuggestion,
}: PeerCommentSectionProps) {
  const peerSuggestionDiff = useMemo(() => {
    if (!peerComment?.suggestedText?.trim()) return [];
    if (peerComment.suggestedText.trim() === editedText.trim()) return [];
    return computeWordDiff(editedText, peerComment.suggestedText);
  }, [editedText, peerComment?.suggestedText]);

  return (
    <section
      aria-label="교차점검 의견 메모"
      className="rounded-2xl border border-[#DCE2EC] bg-white p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-[#1E3A5F]" />
          <h3 className="text-xs font-bold text-[#0F172A]">
            교차점검 의견 메모 및 수정 제안 (익명 패키지 · 자체점검 결과서 반영)
          </h3>
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857] cursor-pointer">
          <input
            type="checkbox"
            checked={peerComment?.approved ?? false}
            onChange={(e) =>
              onUpdatePeerComment(
                anonId,
                peerComment?.note ?? '',
                e.target.checked,
                peerComment?.suggestedText
              )
            }
            className="rounded accent-[#047857]"
          />
          2차 교차확인 완료
        </label>
      </div>

      <input
        type="text"
        value={peerComment?.note ?? ''}
        onChange={(e) =>
          onUpdatePeerComment(
            anonId,
            e.target.value,
            peerComment?.approved ?? false,
            peerComment?.suggestedText
          )
        }
        placeholder="동료 교사에게 전달할 보완 의견이나 확인 메모를 입력하세요 (실명 입력 금지)..."
        className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] focus:bg-white"
      />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="peer-suggested-text"
            className="text-[11px] font-semibold text-[#475569]"
          >
            동료 수정 제안 문구 (선택 · 병합 시 담당 교사가 Diff 확인 후 1클릭 수락 가능)
          </label>
          {!peerComment?.suggestedText && (
            <button
              type="button"
              onClick={() =>
                onUpdatePeerComment(
                  anonId,
                  peerComment?.note ?? '',
                  peerComment?.approved ?? false,
                  editedText
                )
              }
              className="text-[11px] font-semibold text-[#1E3A5F] hover:underline"
            >
              현재 본문 가져와 수정 제안 작성
            </button>
          )}
        </div>
        <textarea
          id="peer-suggested-text"
          rows={2}
          value={peerComment?.suggestedText ?? ''}
          onChange={(e) =>
            onUpdatePeerComment(
              anonId,
              peerComment?.note ?? '',
              peerComment?.approved ?? false,
              e.target.value
            )
          }
          placeholder="교차점검자가 직접 다듬은 제안 문구를 남기려면 여기에 입력하세요..."
          className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs leading-relaxed text-[#0F172A] focus:bg-white"
        />
      </div>

      {peerSuggestionDiff.length > 0 && peerComment?.suggestedText && (
        <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#065F46]">
              도착한 동료 수정 제안 Diff 미리보기
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdatePeerComment(anonId, peerComment.note, peerComment.approved, '')
                }
                className="rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:bg-[#F8FAFC]"
              >
                제안 비우기
              </button>
              <button
                type="button"
                onClick={() => {
                  onAcceptSuggestion(anonId, peerComment.suggestedText!);
                  onUpdatePeerComment(anonId, peerComment.note, true, '');
                }}
                className="inline-flex items-center gap-1 rounded-md bg-[#047857] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#065F46]"
              >
                <Check className="h-3 w-3" />
                동료 제안 수락·적용
              </button>
            </div>
          </div>
          <div className="rounded-lg border border-[#A7F3D0] bg-white p-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words">
            {peerSuggestionDiff.map((seg, idx) =>
              seg.type === 'delete' ? (
                <del key={idx} className="diff-del">
                  {seg.value}
                </del>
              ) : seg.type === 'insert' ? (
                <ins key={idx} className="diff-ins no-underline">
                  {seg.value}
                </ins>
              ) : (
                <span key={idx}>{seg.value}</span>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}
