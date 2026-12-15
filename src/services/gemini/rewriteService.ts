import { rewriteResponseSchema, rewriteSuggestionJsonSchema } from '../../schemas/auditSchemas';
import type {
  AiAuditFinding,
  AuditConfig,
  LocalAuditFlags,
  LocalRosterMap,
  RewriteSuggestion,
  SimilarityPair,
} from '../../types/neisAudit';
import { assertNoPiiInPayload, maskTextForAi } from '../local/localAnonymizer';
import { countNeisBytes } from '../local/neisByteCounter';
import { callGeminiInteraction, parseJsonSafely } from './geminiClient';

export interface RequestRewriteOptions {
  apiKey: string;
  anonId: string;
  draftText: string;
  config: AuditConfig;
  rosterMap: LocalRosterMap;
  localFlags?: LocalAuditFlags;
  aiFindings?: AiAuditFinding[];
  relatedSimilarityPairs?: SimilarityPair[];
  signal?: AbortSignal;
}

const STAGE2_SYSTEM_INSTRUCTION = `당신은 대한민국 교육부 학교생활기록부 교정 감사관입니다.
절대 원칙:
1. 원문에 없는 새로운 활동, 도서, 수치, 역할, 성취를 절대로 지어내지 마십시오.
2. 오직 지적된 기재 금지어 순화, 부모 지위/사교육/부정 단정 표현의 교육적 완곡화, 명사형 어미(~함., ~임., ~음.) 통일, 불필요한 중복·수식어 압축만 수행하십시오.
3. 모든 문장을 NEIS 바이트 상한 이내로 자연스럽게 정돈하십시오.`;

/**
 * Stage 2 (선택): 원 사실 보존 최소 수정안 Diff 생성 (thinking_level: high)
 * 반환 즉시 로컬 NEIS 바이트 계산기로 바이트를 재검증합니다.
 */
export async function requestAiRewriteSuggestion(
  options: RequestRewriteOptions
): Promise<RewriteSuggestion> {
  const {
    apiKey,
    anonId,
    draftText,
    config,
    rosterMap,
    localFlags,
    aiFindings = [],
    relatedSimilarityPairs = [],
    signal,
  } = options;

  const { maskedText } = maskTextForAi(draftText, rosterMap);
  const recommendedTarget = Math.max(300, config.maxBytes - 30);

  const detectedFindings = {
    overByteAmount: localFlags?.overByteAmount ?? 0,
    currentBytes: localFlags?.byteInfo.totalBytes ?? countNeisBytes(draftText, { maxBytes: config.maxBytes }).totalBytes,
    forbiddenMatches: (localFlags?.regexMatches ?? []).map((m) => ({
      category: m.categoryLabel,
      matchedText: m.matchedText,
      reason: m.reason,
    })),
    endingViolations: (localFlags?.endingViolations ?? []).map((e) => ({
      sentence: e.sentence,
      reason: e.reason,
    })),
    specialCharIssues: (localFlags?.specialCharIssues ?? []).map((s) => ({
      matchedText: s.matchedText,
      reason: s.reason,
    })),
    aiContextFindings: aiFindings.map((f) => ({
      severity: f.severity,
      category: f.category,
      quote: f.quote,
      reason: f.reason,
    })),
    overlappingSentencesToDifferentiate: relatedSimilarityPairs
      .flatMap((pair) =>
        pair.overlappingSentences.map((ov) =>
          pair.anonIdA === anonId ? ov.sentenceA : ov.sentenceB
        )
      )
      .slice(0, 4),
  };

  const inputPrompt = `학생(${anonId})의 생기부 초안에서 아래 지적 사항만 최소한으로 수정해줘.
- 절대 금지: 원문에 없는 활동, 역량, 도서, 수치를 새로 지어내지 말 것.
- 필수 조건:
  1) 모든 기재 금지 표현(공인어학, 교외상, 특정 대학/기관명, 석차·소논문·특허, 부모 직업 암시 등)을 교육적·일반적 표현으로 순화하거나 삭제
  2) 부정적 단정 표현은 성장 가능성·지도 방향 중심의 교육적 표현으로 순화
  3) 모든 문장을 평서형 명사형 어미(~함., ~임., ~음., ~보임., ~드러냄.)로 통일
  4) NEIS UTF-8 기준 ${config.maxBytes} Bytes 이하(여유 있게 ${recommendedTarget} Bytes 이내 권장)로 자연스럽게 압축
  5) 중복 문장이 지정된 경우, 원문의 사실만 유지하면서 표현 구조를 차별화

원문 (익명 마스킹 적용됨):
${maskedText}

지적된 위반/유의 항목:
${JSON.stringify(detectedFindings, null, 2)}`;

  assertNoPiiInPayload(inputPrompt, rosterMap);

  const response = await callGeminiInteraction({
    apiKey,
    input: inputPrompt,
    systemInstruction: STAGE2_SYSTEM_INSTRUCTION,
    thinkingLevel: 'high',
    jsonSchema: rewriteSuggestionJsonSchema,
    signal,
  });

  const parsed = rewriteResponseSchema.parse(parseJsonSafely<unknown>(response.outputText));
  const verified = countNeisBytes(parsed.suggestedText, { maxBytes: config.maxBytes });

  return {
    anonId,
    originalText: draftText,
    suggestedText: parsed.suggestedText,
    verifiedBytes: verified.totalBytes,
    maxBytes: config.maxBytes,
    withinLimit: verified.totalBytes <= config.maxBytes,
    changeSummary: parsed.changeSummary,
    generatedBy: 'AI',
    generatedAt: new Date().toISOString(),
  };
}

export interface RequestDifferentiationOptions {
  apiKey: string;
  targetAnonId: string;
  targetText: string;
  referenceAnonId: string;
  referenceText: string;
  overlappingSentences: string[];
  config: AuditConfig;
  rosterMap: LocalRosterMap;
  signal?: AbortSignal;
}

/**
 * 병렬 비교 모달 전용 Stage 2 AI 차별화 제안:
 * 기준 학생(reference)과 겹치는 문장 표현만 원 사실을 유지한 채 구조·어휘를 자연스럽게 차별화합니다.
 */
export async function requestAiDifferentiationSuggestion(
  options: RequestDifferentiationOptions
): Promise<RewriteSuggestion> {
  const {
    apiKey,
    targetAnonId,
    targetText,
    referenceAnonId,
    referenceText,
    overlappingSentences,
    config,
    rosterMap,
    signal,
  } = options;

  const maskedTarget = maskTextForAi(targetText, rosterMap).maskedText;
  const maskedRef = maskTextForAi(referenceText, rosterMap).maskedText;
  const maskedOverlaps = overlappingSentences.map(
    (s) => maskTextForAi(s, rosterMap).maskedText
  );

  const inputPrompt = `학생(${targetAnonId})과 학생(${referenceAnonId})의 생기부 초안에서 아래 중복 문장이 탐지되었습니다.
학생(${targetAnonId})의 본문만 수정하여 중복 문장 표현을 자연스럽게 차별화해줘.
- 절대 금지: 학생(${targetAnonId}) 원문에 없는 새로운 활동·도서·수치·역할을 지어내지 말 것.
- 필수 조건:
  1) 겹치는 문장의 문장 구조·어순·어휘를 달리 표현하여 학생(${referenceAnonId}) 본문과 문자 3-gram 유사도를 크게 낮출 것.
  2) 명사형 종결어미(~함., ~임., ~음., ~보임., ~드러냄.)로 통일할 것.
  3) NEIS UTF-8 기준 ${config.maxBytes} Bytes 이내를 유지할 것.

[수정 대상: ${targetAnonId}]
${maskedTarget}

[비교 기준: ${referenceAnonId} (참고용, 이 문장과 겹치지 않도록 표현 차별화)]
${maskedRef}

[탐지된 중복 문장]
${JSON.stringify(maskedOverlaps, null, 2)}`;

  assertNoPiiInPayload(inputPrompt, rosterMap);

  const response = await callGeminiInteraction({
    apiKey,
    input: inputPrompt,
    systemInstruction: STAGE2_SYSTEM_INSTRUCTION,
    thinkingLevel: 'high',
    jsonSchema: rewriteSuggestionJsonSchema,
    signal,
  });

  const parsed = rewriteResponseSchema.parse(parseJsonSafely<unknown>(response.outputText));
  const verified = countNeisBytes(parsed.suggestedText, { maxBytes: config.maxBytes });

  return {
    anonId: targetAnonId,
    originalText: targetText,
    suggestedText: parsed.suggestedText,
    verifiedBytes: verified.totalBytes,
    maxBytes: config.maxBytes,
    withinLimit: verified.totalBytes <= config.maxBytes,
    changeSummary: parsed.changeSummary,
    generatedBy: 'AI',
    generatedAt: new Date().toISOString(),
  };
}
