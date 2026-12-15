import { useEffect, useRef, useState } from 'react';
import { Download, ShieldCheck, Upload, UsersRound, X } from 'lucide-react';
import type { PeerReviewPackage } from '../types/neisAudit';
import { parsePeerReviewPackageJson } from '../services/export/peerReviewPackage';

interface PeerReviewModalProps {
  open: boolean;
  hasRecords: boolean;
  peerReviewerName: string;
  onChangePeerReviewerName: (name: string) => void;
  onExportPackage: () => void;
  onImportPackage: (pkg: PeerReviewPackage, mode: 'LOAD_AS_PEER' | 'MERGE_FEEDBACK') => void;
  onClose: () => void;
}

export function PeerReviewModal({
  open,
  hasRecords,
  peerReviewerName,
  onChangePeerReviewerName,
  onExportPackage,
  onImportPackage,
  onClose,
}: PeerReviewModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [importMode, setImportMode] = useState<'LOAD_AS_PEER' | 'MERGE_FEEDBACK'>(
    hasRecords ? 'MERGE_FEEDBACK' : 'LOAD_AS_PEER'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setImportMode(hasRecords ? 'MERGE_FEEDBACK' : 'LOAD_AS_PEER');
      setErrorMsg(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, hasRecords]);

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    try {
      const text = await file.text();
      const pkg = parsePeerReviewPackageJson(text);
      onImportPackage(pkg, importMode);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `교차점검 패키지 형식이 올바르지 않습니다: ${err.message}`
          : '교차점검 패키지를 불러오지 못했습니다.'
      );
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
      aria-labelledby="peer-review-title"
      style={{ maxWidth: '680px' }}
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
          <UsersRound className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="peer-review-title" className="text-base font-bold text-[#0F172A]">
              Zero-PII 교내 교차점검 협업 패키지 (.neisaudit.json)
            </h1>
            <p className="text-xs text-[#475569]">
              학생 실명·학번을 100% 제거한 익명 파일로 동료 교사와 안전하게 교차점검 의견을 주고받습니다.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="교차점검 모달 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="p-5 space-y-4 bg-[#F6F7F9]">
        {/* 교차점검자 성명 설정 */}
        <div className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-2">
          <label htmlFor="peer-reviewer-input" className="block text-xs font-bold text-[#0F172A]">
            교차 점검자 (2차 확인 교사) 성명
          </label>
          <input
            id="peer-reviewer-input"
            type="text"
            value={peerReviewerName}
            onChange={(e) => onChangePeerReviewerName(e.target.value)}
            placeholder="예: 김교차 교사 (자체점검 결과서 .hwpx 및 인쇄본 서명란에 자동 기재)"
            className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>

        {/* 1. 익명 패키지 내보내기 */}
        <div className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#047857]" />
            <h2 className="text-xs font-bold text-[#0F172A]">
              1. 동료 교사에게 전달할 익명 패키지 내보내기
            </h2>
          </div>
          <p className="text-xs text-[#475569] leading-relaxed">
            현재 작업 중인 초안, 예외 승인 사유, 교차점검 코멘트를 <strong>익명 번호(학생 01~)</strong>만으로 패키징합니다.
            내보내기 직전 본문 실명·학번을 자동 마스킹하고 Zero-PII 단언 검증을 통과한 파일만 저장합니다.
          </p>
          <button
            type="button"
            disabled={!hasRecords}
            onClick={onExportPackage}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            익명 교차점검 패키지 내려받기 (.neisaudit.json)
          </button>
        </div>

        {/* 2. 익명 패키지 불러오기 / 피드백 병합 */}
        <div className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-3">
          <h2 className="text-xs font-bold text-[#0F172A]">
            2. 전달받은 교차점검 패키지 불러오기 / 의견 병합
          </h2>

          <div className="grid gap-2 sm:grid-cols-2 text-xs">
            <label className="flex items-start gap-2 rounded-lg border border-[#DCE2EC] p-2.5 cursor-pointer hover:bg-[#F8FAFC]">
              <input
                type="radio"
                name="peer-import-mode"
                checked={importMode === 'LOAD_AS_PEER'}
                onChange={() => setImportMode('LOAD_AS_PEER')}
                className="mt-0.5 accent-[#1E3A5F]"
              />
              <span>
                <strong className="block text-[#0F172A]">교차점검자로 새로 열기</strong>
                <span className="text-[11px] text-[#475569]">
                  전달받은 익명 초안을 열어 코멘트·확인 표시를 남깁니다.
                </span>
              </span>
            </label>
            <label
              className={`flex items-start gap-2 rounded-lg border border-[#DCE2EC] p-2.5 ${
                hasRecords ? 'cursor-pointer hover:bg-[#F8FAFC]' : 'opacity-50'
              }`}
            >
              <input
                type="radio"
                name="peer-import-mode"
                disabled={!hasRecords}
                checked={importMode === 'MERGE_FEEDBACK'}
                onChange={() => setImportMode('MERGE_FEEDBACK')}
                className="mt-0.5 accent-[#1E3A5F]"
              />
              <span>
                <strong className="block text-[#0F172A]">내 세션에 교차점검 의견 병합</strong>
                <span className="text-[11px] text-[#475569]">
                  현재 브라우저의 로컬 실명 매핑은 유지하고 동료 교사의 코멘트·예외 승인만 합칩니다.
                </span>
              </span>
            </label>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.neisaudit.json,application/json"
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E3A5F] hover:bg-[#EFF6FF]"
          >
            <Upload className="h-3.5 w-3.5" />
            .neisaudit.json 파일 선택
          </button>

          {errorMsg && (
            <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {errorMsg}
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
