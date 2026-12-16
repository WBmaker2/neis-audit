import { SCHOOL_LEVEL_LABELS } from '../../constants/neisPresets';
import { buildSchoolLevelPromptGuidance } from '../../constants/sectionPolicyRules';
import {
  batchAuditFindingJsonSchema,
  batchAuditResponseSchema,
  qualityStatsJsonSchema,
  qualityStatsResponseSchema,
} from '../../schemas/auditSchemas';
import type {
  AiAuditFinding,
  AuditConfig,
  LocalAuditFlags,
  LocalRosterMap,
  QualityStatsReport,
  SimilarityPair,
  StudentRecordRow,
} from '../../types/neisAudit';
import { assertNoPiiInPayload, maskTextForAi } from '../local/localAnonymizer';
import { saveAuditCheckpoint } from '../storage/auditSessionDb';
import {
  AuditAbortedError,
  callGeminiInteraction,
  isAbortError,
  isRateLimitError,
  parseJsonSafely,
} from './geminiClient';

export const DEFAULT_BATCH_SIZE = 8;
export const MAX_PARALLEL_BATCHES = 2;

/**
 * 경량 FNV-1a 32-bit 해시 (수정된 학생 증분 재감사 및 체크포인트 지문 검증용)
 */
export function computeTextHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function computeDatasetFingerprint(records: StudentRecordRow[]): string {
  const sample = records
    .slice(0, 15)
    .map((r) => `${r.anonId}:${computeTextHash(r.originalText)}`)
    .join('|');
  return `${records.length}-${computeTextHash(sample)}`;
}

export interface AiAuditCostEstimate {
  studentCount: number;
  batchCount: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedSeconds: number;
  estimatedCostKrw: number;
}

/**
 * Gemini 3.5 Flash-Lite 기준 배치 감사 실행 전 토큰·시간·비용 사전 추정치
 */
export function estimateAiAuditCost(records: StudentRecordRow[]): AiAuditCostEstimate {
  const studentCount = records.length;
  if (studentCount === 0) {
    return {
      studentCount: 0,
      batchCount: 0,
      estimatedInputTokens: 0,
      estimatedOutputTokens: 0,
      estimatedSeconds: 0,
      estimatedCostKrw: 0,
    };
  }

  const batchCount = Math.ceil(studentCount / DEFAULT_BATCH_SIZE);
  const totalChars = records.reduce((acc, r) => acc + r.editedText.length, 0);
  // 한국어 1자 ≈ 0.85~1.1 토큰 + 배치별 시스템·프롬프트 오버헤드 약 420 토큰
  const estimatedInputTokens = Math.round(totalChars * 1.05) + batchCount * 420 + 600;
  const estimatedOutputTokens = studentCount * 110 + 450;
  // Flash-Lite 대략 단가 기준 보수적 안내치 (원화 환산 참고용)
  const estimatedUsd =
    (estimatedInputTokens / 1_000_000) * 0.1 + (estimatedOutputTokens / 1_000_000) * 0.4;
  const estimatedCostKrw = Math.max(1, Math.round(estimatedUsd * 1400));
  const estimatedSeconds = Math.max(3, Math.ceil((batchCount / MAX_PARALLEL_BATCHES) * 2.8) + 3);

  return {
    studentCount,
    batchCount,
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedSeconds,
    estimatedCostKrw,
  };
}

export interface BatchAuditProgress {
  phase: 'STAGE1_BATCH' | 'STAGE3_STATS';
  completedBatches: number;
  totalBatches: number;
  processedStudents: number;
  totalStudents: number;
  rateLimitFallbackActive: boolean;
  statusMessage: string;
}

export interface RunBatchAuditOptions {
  apiKey: string;
  config: AuditConfig;
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  similarityPairs: SimilarityPair[];
  existingCompletedAnonIds?: string[];
  existingFindingsByAnonId?: Record<string, AiAuditFinding[]>;
  existingAuditedHashes?: Record<string, string>;
  targetAnonIds?: string[];
  signal?: AbortSignal;
  onProgress?: (progress: BatchAuditProgress) => void;
  onBatchComplete?: (
    batchAnonIds: string[],
    findingsByAnonId: Record<string, AiAuditFinding[]>,
    auditedTextHashByAnonId: Record<string, string>
  ) => void;
}

export interface RunBatchAuditResult {
  findingsByAnonId: Record<string, AiAuditFinding[]>;
  completedAnonIds: string[];
  auditedTextHashByAnonId: Record<string, string>;
  qualityStats: QualityStatsReport | null;
}

const STAGE1_SYSTEM_INSTRUCTION = `당신은 대한민국 교육부 「학교생활기록부 작성 및 관리지침」 전문 감사관입니다.
교사가 관찰해 작성한 생기부 초안에서 정규식으로 잡기 어려운 문맥형 위반 사항만 정밀하게 판별합니다.
- 추측으로 없는 위반을 만들어내지 말고, 명확한 근거 구절(quote)이 있을 때만 보고합니다.
- 학생 실명을 언급하지 말고 반드시 입력된 익명 번호(anonId)만 사용합니다.`;

function buildStage1Input(
  config: AuditConfig,
  anonymizedBatch: Array<{ anonId: string; text: string }>
): string {
  const schoolLabel = SCHOOL_LEVEL_LABELS[config.schoolLevel];
  const levelGuidance = buildSchoolLevelPromptGuidance(config.schoolLevel, config.sectionId);
  return `학교급: ${schoolLabel} / 영역: ${config.sectionName} (상한 ${config.maxBytes} Bytes)
${levelGuidance}

아래 익명 처리된 학생별 학교생활기록부 초안을 교육부 「학교생활기록부 기재요령」 기준으로 정밀 감사해 JSON으로 반환해줘.
특히 정규식으로 잡기 어려운 아래 5가지 문맥 위반을 집중 탐지해줘:
1. PARENT_INFO: 부모·친인척의 직업 및 사회·경제적 지위 간접 암시 (예: "어머니가 운영하시는...", "아버지께서 원장으로 운영하시는 병원", "부모님 회사")
2. EXTERNAL_ACTIVITY: 학교 밖 사교육·학원·과외·외부 경시대회·사설 영재원·특정 대학/기관 우회 기재
3. FORBIDDEN_CONTEXT: 소논문 투고, 특허/지식재산권 출원, 석차·등급·시험 원점수 직접 언급, 공인어학시험, 자율동아리/청소년단체(고교), 도서명·저자명 부적절 기재
4. NEGATIVE_TONE: 교육적으로 부적절한 부정적 단정 표현 (변화 가능성이나 지도 계획 없이 낙인찍는 표현, 예: "향상을 기대하기 어려움", "상습적으로 누락")
5. GRAMMAR: 명백한 비문·맞춤법 오류·주어-서술어 호응 오류

감사 대상 (익명 번호):
${JSON.stringify(anonymizedBatch, null, 2)}`;
}

/**
 * Stage 1 (8~10명 배치 문맥 감사, 최대 2병렬 + 429 시 순차 폴백 + IndexedDB 체크포인트)
 * + Stage 3 (code_execution 기반 학급·학년 품질 통계 검산)
 */
export async function runStage1AndStage3Audit(
  options: RunBatchAuditOptions
): Promise<RunBatchAuditResult> {
  const {
    apiKey,
    config,
    records,
    rosterMap,
    localFlagsByAnonId,
    similarityPairs,
    signal,
    onProgress,
    onBatchComplete,
  } = options;

  const datasetFingerprint = computeDatasetFingerprint(records);
  const completedSet = new Set<string>(options.existingCompletedAnonIds ?? []);
  const findingsByAnonId: Record<string, AiAuditFinding[]> = {
    ...(options.existingFindingsByAnonId ?? {}),
  };
  const auditedTextHashByAnonId: Record<string, string> = {
    ...(options.existingAuditedHashes ?? {}),
  };

  // 증분 재감사(targetAnonIds)가 지정된 경우 해당 학생만 대상으로 선정
  const targetSet = options.targetAnonIds ? new Set(options.targetAnonIds) : null;
  const pendingRecords = targetSet
    ? records.filter((rec) => targetSet.has(rec.anonId))
    : records.filter((rec) => !completedSet.has(rec.anonId));

  const batches: StudentRecordRow[][] = [];
  for (let i = 0; i < pendingRecords.length; i += DEFAULT_BATCH_SIZE) {
    batches.push(pendingRecords.slice(i, i + DEFAULT_BATCH_SIZE));
  }

  const alreadyDoneBatches = targetSet ? 0 : Math.ceil(completedSet.size / DEFAULT_BATCH_SIZE);
  const totalBatches = alreadyDoneBatches + batches.length;
  let completedBatches = alreadyDoneBatches;
  let rateLimitFallbackActive = false;

  const processBatch = async (batch: StudentRecordRow[], batchNumber: number): Promise<void> => {
    if (signal?.aborted) throw new AuditAbortedError();

    // 전송 직전 본문 실명·학교명 재마스킹 및 Zero-PII 단언 검증
    const maskOpts = { schoolName: config.schoolName };
    const anonymizedBatch = batch.map((rec) => {
      const { maskedText } = maskTextForAi(rec.editedText, rosterMap, maskOpts);
      return {
        anonId: rec.anonId,
        text: maskedText,
      };
    });

    const inputPrompt = buildStage1Input(config, anonymizedBatch);
    assertNoPiiInPayload(inputPrompt, rosterMap, maskOpts);

    const response = await callGeminiInteraction({
      apiKey,
      input: inputPrompt,
      systemInstruction: STAGE1_SYSTEM_INSTRUCTION,
      thinkingLevel: 'minimal',
      jsonSchema: batchAuditFindingJsonSchema,
      signal,
      onRateLimitRetry: (attempt, waitMs) => {
        rateLimitFallbackActive = true;
        onProgress?.({
          phase: 'STAGE1_BATCH',
          completedBatches,
          totalBatches,
          processedStudents: completedSet.size,
          totalStudents: records.length,
          rateLimitFallbackActive: true,
          statusMessage: `요청 한도(429) 감지로 순차 모드 전환 — ${Math.round(
            waitMs / 1000
          )}초 후 재시도 (${attempt}회차)...`,
        });
      },
    });

    const rawJson = parseJsonSafely<unknown>(response.outputText);
    const parsed = batchAuditResponseSchema.parse(rawJson);

    const batchAnonIds = batch.map((r) => r.anonId);
    const validAnonSet = new Set(batchAnonIds);

    // 해당 배치 학생들의 이전 AI 결과 초기화 후 신규 적재
    for (const anonId of batchAnonIds) {
      findingsByAnonId[anonId] = [];
    }

    parsed.findings.forEach((item, idx) => {
      if (!validAnonSet.has(item.anonId)) return;
      findingsByAnonId[item.anonId] = [
        ...(findingsByAnonId[item.anonId] ?? []),
        {
          id: `ai-${item.anonId}-b${batchNumber}-${idx + 1}`,
          anonId: item.anonId,
          severity: item.severity,
          category: item.category,
          quote: item.quote,
          reason: item.reason,
          policyReference: item.policyReference,
        },
      ];
    });

    for (const rec of batch) {
      completedSet.add(rec.anonId);
      auditedTextHashByAnonId[rec.anonId] = computeTextHash(rec.editedText);
    }
    completedBatches += 1;

    await saveAuditCheckpoint({
      updatedAt: new Date().toISOString(),
      config,
      datasetFingerprint,
      auditedTextHashByAnonId: { ...auditedTextHashByAnonId },
      completedAnonIds: Array.from(completedSet),
      findingsByAnonId,
      qualityStats: null,
      totalBatches,
      completedBatches,
    });

    onBatchComplete?.(batchAnonIds, { ...findingsByAnonId }, { ...auditedTextHashByAnonId });
    onProgress?.({
      phase: 'STAGE1_BATCH',
      completedBatches,
      totalBatches,
      processedStudents: completedSet.size,
      totalStudents: records.length,
      rateLimitFallbackActive,
      statusMessage: `Stage 1 문맥 감사 진행 중 (${completedSet.size}/${records.length}명 완료)`,
    });
  };

  // 동적 동시성 큐 (최대 2병렬 → 429 감지 시 1 순차 폴백)
  let cursor = 0;
  while (cursor < batches.length) {
    if (signal?.aborted) throw new AuditAbortedError();

    const concurrency = rateLimitFallbackActive ? 1 : MAX_PARALLEL_BATCHES;
    const slice = batches.slice(cursor, cursor + concurrency);
    const startIdx = cursor;
    cursor += slice.length;

    try {
      await Promise.all(
        slice.map((batch, offset) => processBatch(batch, alreadyDoneBatches + startIdx + offset + 1))
      );
    } catch (err) {
      if (isAbortError(err)) throw err;
      if (isRateLimitError(err)) {
        rateLimitFallbackActive = true;
      }
      throw err;
    }
  }

  // Stage 3: code_execution 기반 전체 품질 통계 검산
  if (signal?.aborted) throw new AuditAbortedError();
  onProgress?.({
    phase: 'STAGE3_STATS',
    completedBatches: totalBatches,
    totalBatches,
    processedStudents: records.length,
    totalStudents: records.length,
    rateLimitFallbackActive,
    statusMessage: 'Stage 3 Python 코드 실행(Code Execution) 기반 품질 통계 검산 중...',
  });

  const qualityStats = await runStage3QualityStats({
    apiKey,
    config,
    records,
    rosterMap,
    localFlagsByAnonId,
    aiFindingsByAnonId: findingsByAnonId,
    similarityPairs,
    signal,
  });

  await saveAuditCheckpoint({
    updatedAt: new Date().toISOString(),
    config,
    datasetFingerprint,
    auditedTextHashByAnonId: { ...auditedTextHashByAnonId },
    completedAnonIds: Array.from(completedSet),
    findingsByAnonId,
    qualityStats,
    totalBatches,
    completedBatches: totalBatches,
  });

  return {
    findingsByAnonId,
    completedAnonIds: Array.from(completedSet),
    auditedTextHashByAnonId,
    qualityStats,
  };
}

interface Stage3Options {
  apiKey: string;
  config: AuditConfig;
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>;
  similarityPairs: SimilarityPair[];
  signal?: AbortSignal;
}

export async function runStage3QualityStats(
  options: Stage3Options
): Promise<QualityStatsReport> {
  const {
    apiKey,
    config,
    records,
    rosterMap,
    localFlagsByAnonId,
    aiFindingsByAnonId,
    similarityPairs,
    signal,
  } = options;

  // 익명 집계용 경량 요약 테이블만 전송 (본문·실명 미전송)
  const compactRows = records.map((rec) => {
    const lf = localFlagsByAnonId[rec.anonId];
    const af = aiFindingsByAnonId[rec.anonId] ?? [];
    return {
      anonId: rec.anonId,
      bytes: rec.byteCount,
      overByte: (lf?.overByteAmount ?? 0) > 0,
      regexCategories: (lf?.regexMatches ?? []).map((m) => m.category),
      endingCount: lf?.endingViolations.length ?? 0,
      specialCount: lf?.specialCharIssues.length ?? 0,
      aiFindings: af.map((f) => ({ severity: f.severity, category: f.category })),
    };
  });

  const summaryInput = `다음은 ${SCHOOL_LEVEL_LABELS[config.schoolLevel]} "${config.sectionName}" (상한 ${config.maxBytes}B) 익명 학생 ${records.length}명의 감사 결과 데이터와 유사 중복 쌍 개수(${similarityPairs.length}쌍)입니다.
반드시 Python code_execution 도구를 실행해 정확한 수치(총 학생 수, 이슈 보유 학생 수, 심각도별 건수, 바이트 초과 수, 평균 바이트 활용률 %, 최대/최소 바이트, 카테고리별 분포 및 비율 %)를 검산한 뒤 JSON 스키마에 맞춰 반환해줘.

데이터:
${JSON.stringify({ maxBytes: config.maxBytes, similarityPairCount: similarityPairs.length, students: compactRows })}`;

  assertNoPiiInPayload(summaryInput, rosterMap, { schoolName: config.schoolName });

  const response = await callGeminiInteraction({
    apiKey,
    input: summaryInput,
    thinkingLevel: 'low',
    enableCodeExecution: true,
    jsonSchema: qualityStatsJsonSchema,
    signal,
  });

  const parsed = qualityStatsResponseSchema.parse(parseJsonSafely<unknown>(response.outputText));

  return {
    ...parsed,
    codeExecutionLog: response.codeExecutionLog,
    generatedAt: new Date().toISOString(),
  };
}
