import { z } from 'zod';
import type {
  AiAuditFinding,
  AuditConfig,
  DismissedFinding,
  LocalRosterMap,
  PeerReviewComment,
  PeerReviewPackage,
  StudentRecordRow,
} from '../../types/neisAudit';
import { assertNoPiiInPayload, maskTextForAi } from '../local/localAnonymizer';

const peerReviewPackageSchema = z.object({
  schemaVersion: z.literal('neis-audit-peer-v1'),
  exportedAt: z.string(),
  config: z.object({
    schoolLevel: z.enum(['ELEMENTARY', 'MIDDLE', 'HIGH']),
    sectionId: z.enum([
      'SUBJECT_DETAIL',
      'AUTONOMOUS',
      'CLUB',
      'CAREER',
      'BEHAVIOR',
      'CUSTOM',
    ]),
    sectionName: z.string(),
    maxBytes: z.number().int().positive(),
    subjectOrTitle: z.string(),
    reviewerName: z.string(),
    peerReviewerName: z.string().optional(),
    schoolName: z.string().optional(),
    endingPolicy: z.enum(['NOMINAL_ONLY', 'FLEXIBLE']).optional(),
  }),
  peerReviewerName: z.string(),
  records: z.array(
    z.object({
      anonId: z.string(),
      index: z.number().int().nonnegative(),
      originalText: z.string(),
      editedText: z.string(),
      resolved: z.boolean(),
    })
  ),
  dismissedFindings: z.array(
    z.object({
      findingKey: z.string(),
      anonId: z.string(),
      categoryLabel: z.string(),
      matchedText: z.string(),
      reason: z.string(),
      dismissedAt: z.string(),
    })
  ),
  aiFindingsByAnonId: z.record(
    z.string(),
    z.array(
      z.object({
        id: z.string(),
        anonId: z.string(),
        severity: z.enum(['CRITICAL', 'WARNING', 'STYLE']),
        category: z.enum([
          'FORBIDDEN_CONTEXT',
          'PARENT_INFO',
          'EXTERNAL_ACTIVITY',
          'NEGATIVE_TONE',
          'GRAMMAR',
        ]),
        quote: z.string(),
        reason: z.string(),
        policyReference: z.string(),
      })
    )
  ),
  peerCommentsByAnonId: z.record(
    z.string(),
    z.object({
      anonId: z.string(),
      note: z.string(),
      approved: z.boolean(),
      updatedAt: z.string(),
      suggestedText: z.string().optional(),
    })
  ),
});

export interface BuildPeerPackageParams {
  config: AuditConfig;
  peerReviewerName: string;
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  dismissedFindings: DismissedFinding[];
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>;
  peerCommentsByAnonId: Record<string, PeerReviewComment>;
}

/**
 * 교내 동료 교사 교차점검용 Zero-PII 익명 패키지(.neisaudit.json)를 생성합니다.
 * - 모든 본문 텍스트에서 학생 실명·학번을 자동 마스킹한 뒤 `assertNoPiiInPayload`로 실명 0건을 단언합니다.
 */
export function buildPeerReviewPackageJson(params: BuildPeerPackageParams): string {
  const {
    config,
    peerReviewerName,
    records,
    rosterMap,
    dismissedFindings,
    aiFindingsByAnonId,
    peerCommentsByAnonId,
  } = params;

  const maskOpts = { schoolName: config.schoolName };
  const anonymizedRecords = records.map((rec) => ({
    anonId: rec.anonId,
    index: rec.index,
    originalText: maskTextForAi(rec.originalText, rosterMap, maskOpts).maskedText,
    editedText: maskTextForAi(rec.editedText, rosterMap, maskOpts).maskedText,
    resolved: rec.resolved,
  }));

  const anonymizedPeerComments: Record<string, PeerReviewComment> = {};
  for (const [k, comment] of Object.entries(peerCommentsByAnonId)) {
    anonymizedPeerComments[k] = {
      ...comment,
      note: maskTextForAi(comment.note, rosterMap, maskOpts).maskedText,
      suggestedText: comment.suggestedText
        ? maskTextForAi(comment.suggestedText, rosterMap, maskOpts).maskedText
        : undefined,
    };
  }

  const pkg: PeerReviewPackage = {
    schemaVersion: 'neis-audit-peer-v1',
    exportedAt: new Date().toISOString(),
    config: {
      ...config,
      schoolName: undefined,
      peerReviewerName: peerReviewerName.trim() || config.peerReviewerName || '',
    },
    peerReviewerName: peerReviewerName.trim() || config.peerReviewerName || '',
    records: anonymizedRecords,
    dismissedFindings,
    aiFindingsByAnonId,
    peerCommentsByAnonId: anonymizedPeerComments,
  };

  const serialized = JSON.stringify(pkg, null, 2);
  assertNoPiiInPayload(serialized, rosterMap, maskOpts);
  return serialized;
}

export function downloadPeerReviewPackage(params: BuildPeerPackageParams): void {
  const json = buildPeerReviewPackageJson(params);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const safeTitle = (params.config.subjectOrTitle || params.config.sectionName || '생기부')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `${safeTitle}_교차점검_익명패키지_${dateTag}.neisaudit.json`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parsePeerReviewPackageJson(rawJson: string): PeerReviewPackage {
  const parsed = JSON.parse(rawJson) as unknown;
  return peerReviewPackageSchema.parse(parsed);
}
