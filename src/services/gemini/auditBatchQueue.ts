import { SCHOOL_LEVEL_LABELS } from '../../constants/neisPresets';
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
  signal?: AbortSignal;
  onProgress?: (progress: BatchAuditProgress) => void;
  onBatchComplete?: (
    batchAnonIds: string[],
    findingsByAnonId: Record<string, AiAuditFinding[]>
  ) => void;
}

export interface RunBatchAuditResult {
  findingsByAnonId: Record<string, AiAuditFinding[]>;
  completedAnonIds: string[];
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
  return `학교급: ${schoolLabel} / 영역: ${config.sectionName} (상한 ${config.maxBytes} Bytes)
아래 익명 처리된 학생별 학교생활기록부 초안을 교육부 「학교생활기록부 기재요령」 기준으로 정밀 감사해 JSON으로 반환해줘.
특히 정규식으로 잡기 어려운 아래 5가지 문맥 위반을 집중 탐지해줘:
1. PARENT_INFO: 부모·친인척의 직업 및 사회·경제적 지위 간접 암시 (예: "어머니가 운영하시는...", "아버지께서 원장으로 운영하시는 병원", "부모님 회사")
2. EXTERNAL_ACTIVITY: 학교 밖 사교육·학원·과외·외부 경시대회·사설 영재원·특정 대학/기관 우회 기재
3. FORBIDDEN_CONTEXT: 소논문 투고, 특허/지식재산권 출원, 석차·등급 직접 언급, 공인어학시험, 도서명·저자명 부적절 기재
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

  const completedSet = new Set<string>(options.existingCompletedAnonIds ?? []);
  const findingsByAnonId: Record<string, AiAuditFinding[]> = {
    ...(options.existingFindingsByAnonId ?? {}),
  };

  // 미완료 학생만 배치로 분할
  const pendingRecords = records.filter((rec) => !completedSet.has(rec.anonId));
  const batches: StudentRecordRow[][] = [];
  for (let i = 0; i < pendingRecords.length; i += DEFAULT_BATCH_SIZE) {
    batches.push(pendingRecords.slice(i, i + DEFAULT_BATCH_SIZE));
  }

  const alreadyDoneBatches = Math.ceil(completedSet.size / DEFAULT_BATCH_SIZE);
  const totalBatches = alreadyDoneBatches + batches.length;
  let completedBatches = alreadyDoneBatches;
  let rateLimitFallbackActive = false;

  const processBatch = async (batch: StudentRecordRow[], batchNumber: number): Promise<void> => {
    if (signal?.aborted) throw new AuditAbortedError();

    // 전송 직전 본문 실명 재마스킹 및 Zero-PII 단언 검증
    const anonymizedBatch = batch.map((rec) => {
      const { maskedText } = maskTextForAi(rec.editedText, rosterMap);
      return {
        anonId: rec.anonId,
        text: maskedText,
      };
    });

    const inputPrompt = buildStage1Input(config, anonymizedBatch);
    assertNoPiiInPayload(inputPrompt, rosterMap);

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

    for (const anonId of batchAnonIds) {
      completedSet.add(anonId);
    }
    completedBatches += 1;

    await saveAuditCheckpoint({
      updatedAt: new Date().toISOString(),
      config,
      completedAnonIds: Array.from(completedSet),
      findingsByAnonId,
      qualityStats: null,
      totalBatches,
      completedBatches,
    });

    onBatchComplete?.(batchAnonIds, { ...findingsByAnonId });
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
    completedAnonIds: Array.from(completedSet),
    findingsByAnonId,
    qualityStats,
    totalBatches,
    completedBatches: totalBatches,
  });

  return {
    findingsByAnonId,
    completedAnonIds: Array.from(completedSet),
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

  assertNoPiiInPayload(summaryInput, rosterMap);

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
