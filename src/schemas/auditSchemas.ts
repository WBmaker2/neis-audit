import { z } from 'zod';

// Stage 1: 배치 문맥 감사 응답 스키마
export const aiAuditFindingItemSchema = z.object({
  anonId: z.string().min(1),
  severity: z.enum(['CRITICAL', 'WARNING', 'STYLE']),
  category: z.enum([
    'FORBIDDEN_CONTEXT',
    'PARENT_INFO',
    'EXTERNAL_ACTIVITY',
    'NEGATIVE_TONE',
    'GRAMMAR',
  ]),
  quote: z.string().min(1),
  reason: z.string().min(1),
  policyReference: z.string().min(1),
});

export const batchAuditResponseSchema = z.object({
  findings: z.array(aiAuditFindingItemSchema),
});

export type BatchAuditResponse = z.infer<typeof batchAuditResponseSchema>;

export const batchAuditFindingJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      description: '탐지된 문맥형 기재 금지어, 유의사항, 부정 단정 표현, 비문 목록 (문제 없는 학생은 생략)',
      items: {
        type: 'object',
        properties: {
          anonId: { type: 'string', description: '익명 학생 번호 (예: 학생 01)' },
          severity: {
            type: 'string',
            enum: ['CRITICAL', 'WARNING', 'STYLE'],
            description: 'CRITICAL=기재금지/부모직업/사교육, WARNING=부정단정/유의표현, STYLE=비문/맞춤법',
          },
          category: {
            type: 'string',
            enum: [
              'FORBIDDEN_CONTEXT',
              'PARENT_INFO',
              'EXTERNAL_ACTIVITY',
              'NEGATIVE_TONE',
              'GRAMMAR',
            ],
          },
          quote: { type: 'string', description: '원문에서 문제가 되는 정확한 발췌 구절' },
          reason: { type: 'string', description: '구체적인 위반 사유 및 보완 방향' },
          policyReference: { type: 'string', description: '교육부 생기부 기재요령 근거 항목' },
        },
        required: ['anonId', 'severity', 'category', 'quote', 'reason', 'policyReference'],
        additionalProperties: false,
      },
    },
  },
  required: ['findings'],
  additionalProperties: false,
};

// Stage 2: 원 사실 보존 최소 수정안 Diff 제안 스키마
export const rewriteResponseSchema = z.object({
  suggestedText: z.string().min(1),
  changeSummary: z.array(z.string().min(1)).min(1),
});

export type RewriteApiResponse = z.infer<typeof rewriteResponseSchema>;

export const rewriteSuggestionJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    suggestedText: {
      type: 'string',
      description: '원문의 사실·활동·역량을 창작 없이 보존하면서 지적사항만 최소 수정하고 명사형 어미(~함., ~임., ~음.)로 통일한 교정문',
    },
    changeSummary: {
      type: 'array',
      description: '무엇을 왜 최소 수정했는지 항목별 요약 (3~5개 이내)',
      items: { type: 'string' },
    },
  },
  required: ['suggestedText', 'changeSummary'],
  additionalProperties: false,
};

// Stage 3: code_execution 기반 학급·학년 품질 통계 검산 스키마
export const qualityStatsResponseSchema = z.object({
  totalStudents: z.number().int().nonnegative(),
  studentsWithAnyIssue: z.number().int().nonnegative(),
  criticalCount: z.number().int().nonnegative(),
  warningCount: z.number().int().nonnegative(),
  styleCount: z.number().int().nonnegative(),
  overByteCount: z.number().int().nonnegative(),
  similarityPairCount: z.number().int().nonnegative(),
  avgByteUtilizationPct: z.number().nonnegative(),
  maxByteUsed: z.number().int().nonnegative(),
  minByteUsed: z.number().int().nonnegative(),
  categoryBreakdown: z.array(
    z.object({
      category: z.string(),
      count: z.number().int().nonnegative(),
      ratioPct: z.number().nonnegative(),
    })
  ),
  executiveSummary: z.string().min(1),
});

export type QualityStatsApiResponse = z.infer<typeof qualityStatsResponseSchema>;

export const qualityStatsJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    totalStudents: { type: 'integer' },
    studentsWithAnyIssue: { type: 'integer' },
    criticalCount: { type: 'integer' },
    warningCount: { type: 'integer' },
    styleCount: { type: 'integer' },
    overByteCount: { type: 'integer' },
    similarityPairCount: { type: 'integer' },
    avgByteUtilizationPct: { type: 'number' },
    maxByteUsed: { type: 'integer' },
    minByteUsed: { type: 'integer' },
    categoryBreakdown: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          count: { type: 'integer' },
          ratioPct: { type: 'number' },
        },
        required: ['category', 'count', 'ratioPct'],
        additionalProperties: false,
      },
    },
    executiveSummary: {
      type: 'string',
      description: '학급·학년 마감 점검 품질 총평 (2~3문장, 명사형·행정 보고체)',
    },
  },
  required: [
    'totalStudents',
    'studentsWithAnyIssue',
    'criticalCount',
    'warningCount',
    'styleCount',
    'overByteCount',
    'similarityPairCount',
    'avgByteUtilizationPct',
    'maxByteUsed',
    'minByteUsed',
    'categoryBreakdown',
    'executiveSummary',
  ],
  additionalProperties: false,
};
