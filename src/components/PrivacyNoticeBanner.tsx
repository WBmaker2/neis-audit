import { useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';

interface PrivacyNoticeBannerProps {
  offlineOnly: boolean;
  onToggleOfflineOnly: (offline: boolean) => void;
  apiKey: string;
  onChangeApiKey: (key: string) => void;
  rememberApiKey: boolean;
  onToggleRememberApiKey: (remember: boolean) => void;
  isPaidTier: boolean;
  onTogglePaidTier: (paid: boolean) => void;
  customTermCount: number;
  onOpenCustomDict: () => void;
  maskedNameCountTotal: number;
}

export function PrivacyNoticeBanner({
  offlineOnly,
  onToggleOfflineOnly,
  apiKey,
  onChangeApiKey,
  rememberApiKey,
  onToggleRememberApiKey,
  isPaidTier,
  onTogglePaidTier,
  customTermCount,
  onOpenCustomDict,
  maskedNameCountTotal,
}: PrivacyNoticeBannerProps) {
  const [showKey, setShowKey] = useState(false);
  const [showPolicyDetail, setShowPolicyDetail] = useState(false);

  return (
    <header className="border-b border-[#DCE2EC] bg-white">
      <div className="mx-auto max-w-[1520px] px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Zero-PII badge */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1E3A5F] text-white">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.8} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[17px] font-bold tracking-[-0.02em] text-[#0F172A]">
                  NeisAudit
                </h1>
                <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold text-[#047857] border border-[#A7F3D0]">
                  Zero-PII 로컬 게이트
                </span>
                {maskedNameCountTotal > 0 && (
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#EEF2F7] px-2.5 py-0.5 text-xs font-medium text-[#1E3A5F] tabular-nums">
                    <Lock className="h-3 w-3" />
                    본문 식별정보 {maskedNameCountTotal}건 자동 마스킹
                  </span>
                )}
              </div>
              <p className="text-xs text-[#475569]">
                NEIS 학교생활기록부 마감 전 일괄 감사관 · 실명·학번은 브라우저 메모리에만 분리 보관
              </p>
            </div>
          </div>

          {/* Mode switch + Custom dictionary + Policy details */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-lg border border-[#DCE2EC] bg-[#F6F7F9] p-0.5"
              role="group"
              aria-label="감사 모드 선택"
            >
              <button
                type="button"
                onClick={() => onToggleOfflineOnly(true)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  offlineOnly
                    ? 'bg-[#1E3A5F] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <WifiOff className="h-3.5 w-3.5" />
                오프라인 1차 단독
              </button>
              <button
                type="button"
                onClick={() => onToggleOfflineOnly(false)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  !offlineOnly
                    ? 'bg-[#1E3A5F] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                AI 2차 문맥 연동
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenCustomDict}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE2EC] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F6F7F9] transition-colors"
            >
              <BookMarked className="h-3.5 w-3.5 text-[#1E3A5F]" />
              커스텀 금지어
              <span className="rounded-full bg-[#EEF2F7] px-1.5 py-0.5 text-[11px] font-bold text-[#1E3A5F] tabular-nums">
                {customTermCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowPolicyDetail((v) => !v)}
              aria-expanded={showPolicyDetail}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE2EC] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F6F7F9] hover:text-[#0F172A] transition-colors"
            >
              <Info className="h-3.5 w-3.5" />
              보안·API 정책
            </button>
          </div>
        </div>

        {/* AI API Key bar (only shown when AI mode selected) */}
        {!offlineOnly && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <label htmlFor="gemini-api-key" className="text-xs font-semibold text-[#0F172A] shrink-0">
                Google AI Studio API 키
              </label>
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <input
                  id="gemini-api-key"
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => onChangeApiKey(e.target.value)}
                  placeholder="AIza... (gemini-3.5-flash-lite · store: false 적용)"
                  autoComplete="off"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white py-1.5 pl-3 pr-9 text-xs text-[#0F172A] placeholder:text-[#64748B]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'API 키 숨기기' : 'API 키 보기'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                >
                  {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#475569] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberApiKey}
                  onChange={(e) => onToggleRememberApiKey(e.target.checked)}
                  className="rounded border-[#CBD5E1] accent-[#1E3A5F]"
                />
                이 브라우저에 키 저장
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 text-[#334155] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isPaidTier}
                  onChange={(e) => onTogglePaidTier(e.target.checked)}
                  className="rounded border-[#CBD5E1] accent-[#1E3A5F]"
                />
                유료 Tier (데이터 미학습 보장) 키 사용 중
              </label>
              {apiKey.trim() ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#047857]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  연동 준비됨
                </span>
              ) : (
                <span className="text-[#B45309] font-medium">
                  키 미입력 시 로컬 1차 감사만 실행됩니다
                </span>
              )}
            </div>
          </div>
        )}

        {/* Privacy & API Tier Disclosure Drawer */}
        {showPolicyDetail && (
          <div className="mt-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3.5 text-xs text-[#1E3A5F] leading-relaxed">
            <p className="font-bold text-[#0F172A] mb-1">
              개인정보 보호(Zero-PII) 및 Google AI Studio API 데이터 활용 고지
            </p>
            <ul className="list-disc pl-4 space-y-1 text-[#1E3A5F]">
              <li>
                <strong>로컬 분리 보관:</strong> 업로드한 CSV의 학년·반·번호·학번·성명 열은 브라우저 휘발성 메모리(<code className="font-mono">LocalRosterMap</code>)에만 보관되며, IndexedDB나 외부 서버에 절대 전송·저장되지 않습니다.
              </li>
              <li>
                <strong>전송 전 자동 마스킹 및 차단:</strong> AI 2차 감사 호출 시 본문 속 학생 실명·학번을 <code className="font-mono">[학생]</code>으로 치환하며, 직렬화 페이로드 단언 검증(<code className="font-mono">assertNoPiiInPayload</code>)을 통과한 익명 텍스트만 <code className="font-mono">store: false</code> 옵션으로 전송합니다.
              </li>
              <li>
                <strong>무료 Tier vs 유료 Tier 고지:</strong> Google AI Studio <strong>무료 Tier</strong> API 키는 Google 약관상 제품 개선에 프롬프트가 활용될 수 있습니다. 민감한 교육 현장 기록의 AI 2차 감사는 <strong>오프라인 1차 단독 모드</strong>를 우선 활용하거나, 데이터 미학습이 보장되는 <strong>유료 Tier(Billing 활성화) API 키</strong> 사용을 권장합니다.
              </li>
            </ul>
          </div>
        )}
      </div>
    </header>
  );
}
