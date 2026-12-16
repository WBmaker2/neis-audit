export type SchoolLevel = 'ELEMENTARY' | 'MIDDLE' | 'HIGH';

export type NeisSectionId =
  | 'SUBJECT_DETAIL'
  | 'AUTONOMOUS'
  | 'CLUB'
  | 'CAREER'
  | 'BEHAVIOR'
  | 'CUSTOM';

export interface SchoolLevelPreset {
  id: NeisSectionId;
  label: string;
  shortLabel: string;
  description: string;
  maxBytesByLevel: Record<SchoolLevel, number>;
}

export type EndingPolicy = 'NOMINAL_ONLY' | 'FLEXIBLE';

export interface AuditConfig {
  schoolLevel: SchoolLevel;
  sectionId: NeisSectionId;
  sectionName: string;
  maxBytes: number;
  subjectOrTitle: string;
  reviewerName: string;
  peerReviewerName?: string;
  schoolName?: string;
  endingPolicy?: EndingPolicy;
}

export interface RosterEntry {
  anonId: string;
  grade: string;
  className: string;
  studentNumber: string;
  studentId: string;
  studentName: string;
  extraColumns: Record<string, string>;
}

export type LocalRosterMap = Record<string, RosterEntry>;

export type ByteStatus = 'OK' | 'NEAR_LIMIT' | 'OVER_LIMIT';

export interface ByteBreakdown {
  totalBytes: number;
  koreanBytes: number;
  asciiBytes: number;
  newlineBytes: number;
  otherBytes: number;
  charCount: number;
  newlineCount: number;
  fourByteCharCount: number;
  status: ByteStatus;
  overByteAmount: number;
}

export type ForbiddenCategory =
  | 'LANGUAGE_TEST'
  | 'EXTERNAL_AWARD'
  | 'UNIVERSITY_BRAND'
  | 'RANK_PAPER_PATENT'
  | 'SECTION_POLICY'
  | 'CUSTOM_RULE';

export interface RegexMatch {
  id: string;
  category: ForbiddenCategory;
  categoryLabel: string;
  severity: 'CRITICAL' | 'WARNING';
  matchedText: string;
  start: number;
  end: number;
  reason: string;
  policyReference: string;
  suggestedReplacement?: string;
}

export interface EndingViolation {
  id: string;
  sentence: string;
  start: number;
  end: number;
  matchedEnding: string;
  reason: string;
}

export interface SpecialCharIssue {
  id: string;
  kind: 'EMOJI' | 'DECORATIVE_SYMBOL' | 'BRACKET_MISMATCH' | 'DOUBLE_SPACE';
  matchedText: string;
  start: number;
  end: number;
  reason: string;
}

export interface TypoIssue {
  id: string;
  matchedText: string;
  suggestion: string;
  start: number;
  end: number;
  reason: string;
}

export interface QualityHeuristicIssue {
  id: string;
  kind:
    | 'UNDER_LENGTH'
    | 'ABSTRACT_OVERUSE'
    | 'REPETITIVE_ENDING'
    | 'NEGATIVE_WITHOUT_GROWTH';
  title: string;
  reason: string;
}

export interface LocalAuditFlags {
  byteInfo: ByteBreakdown;
  overByteAmount: number;
  regexMatches: RegexMatch[];
  endingViolations: EndingViolation[];
  specialCharIssues: SpecialCharIssue[];
  typoIssues: TypoIssue[];
  qualityIssues: QualityHeuristicIssue[];
}

export interface SentenceOverlap {
  sentenceA: string;
  sentenceB: string;
  similarity: number;
}

export interface SimilarityPair {
  id: string;
  anonIdA: string;
  anonIdB: string;
  overallScore: number;
  maxSentenceScore: number;
  overlappingSentences: SentenceOverlap[];
}

export interface SimilarityCluster {
  id: string;
  memberAnonIds: string[];
  pairIds: string[];
  maxScore: number;
  sharedSentences: string[];
}

export type AiSeverity = 'CRITICAL' | 'WARNING' | 'STYLE';

export type AiFindingCategory =
  | 'FORBIDDEN_CONTEXT'
  | 'PARENT_INFO'
  | 'EXTERNAL_ACTIVITY'
  | 'NEGATIVE_TONE'
  | 'GRAMMAR';

export interface AiAuditFinding {
  id: string;
  anonId: string;
  severity: AiSeverity;
  category: AiFindingCategory;
  quote: string;
  reason: string;
  policyReference: string;
}

export interface DismissedFinding {
  findingKey: string;
  anonId: string;
  categoryLabel: string;
  matchedText: string;
  reason: string;
  dismissedAt: string;
}

export interface PeerReviewComment {
  anonId: string;
  note: string;
  approved: boolean;
  updatedAt: string;
  suggestedText?: string;
}

export interface PeerReviewPackage {
  schemaVersion: 'neis-audit-peer-v1';
  exportedAt: string;
  config: AuditConfig;
  peerReviewerName: string;
  records: Array<{
    anonId: string;
    index: number;
    originalText: string;
    editedText: string;
    resolved: boolean;
  }>;
  dismissedFindings: DismissedFinding[];
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>;
  peerCommentsByAnonId: Record<string, PeerReviewComment>;
}

export interface DraftAutoSaveSnapshot {
  sessionId: string;
  updatedAt: string;
  sourceLabel: string;
  config: AuditConfig;
  records: Array<{
    anonId: string;
    index: number;
    originalText: string;
    editedText: string;
    resolved: boolean;
  }>;
  dismissedFindings: DismissedFinding[];
  peerCommentsByAnonId: Record<string, PeerReviewComment>;
}

export type RewriteMode = 'MINIMAL_FIX' | 'BYTE_COMPRESS' | 'STYLE_VARIATION';

export interface RewriteIntegrityReport {
  passed: boolean;
  warnings: string[];
  addedEntities: string[];
  remainingForbiddenCount: number;
  exceedsByteLimit: boolean;
  shrinkRatioPct: number;
}

export interface RewriteSuggestion {
  anonId: string;
  originalText: string;
  suggestedText: string;
  verifiedBytes: number;
  maxBytes: number;
  withinLimit: boolean;
  changeSummary: string[];
  generatedBy: 'AI' | 'LOCAL';
  generatedAt: string;
  rewriteMode?: RewriteMode;
  integrityReport?: RewriteIntegrityReport;
}

export interface StudentRecordRow {
  anonId: string;
  index: number;
  originalText: string;
  editedText: string;
  maskedForAiText: string;
  maskedNameCount: number;
  byteCount: number;
  byteStatus: ByteStatus;
  resolved: boolean;
}

export type CustomRuleKind = 'FORBIDDEN' | 'ALLOWLIST' | 'COMMON_ACTIVITY';

export interface CustomForbiddenTerm {
  id: string;
  keyword: string;
  reason: string;
  createdAt: string;
  kind?: CustomRuleKind;
  replacement?: string;
}

export interface SchoolRulePack {
  schemaVersion: 'neis-audit-rulepack-v1';
  exportedAt: string;
  schoolName?: string;
  terms: CustomForbiddenTerm[];
}

export interface QualityStatsReport {
  totalStudents: number;
  studentsWithAnyIssue: number;
  criticalCount: number;
  warningCount: number;
  styleCount: number;
  overByteCount: number;
  similarityPairCount: number;
  avgByteUtilizationPct: number;
  maxByteUsed: number;
  minByteUsed: number;
  categoryBreakdown: Array<{
    category: string;
    count: number;
    ratioPct: number;
  }>;
  executiveSummary: string;
  codeExecutionLog: string | null;
  generatedAt: string;
}

export interface AuditCheckpointState {
  sessionId: string;
  updatedAt: string;
  config: AuditConfig;
  datasetFingerprint?: string;
  auditedTextHashByAnonId?: Record<string, string>;
  completedAnonIds: string[];
  findingsByAnonId: Record<string, AiAuditFinding[]>;
  qualityStats: QualityStatsReport | null;
  totalBatches: number;
  completedBatches: number;
}

export interface AuditKpiSummary {
  totalStudents: number;
  forbiddenCount: number;
  contextIssueCount: number;
  overByteCount: number;
  similarityPairCount: number;
  endingAndFormatCount: number;
  typoAndQualityCount: number;
  dismissedCount: number;
  resolvedCount: number;
  unresolvedIssueStudents: number;
}

export type StudentFilterKey =
  | 'ALL'
  | 'CRITICAL'
  | 'OVER_BYTE'
  | 'SIMILARITY'
  | 'FORMAT_ENDING'
  | 'QUALITY_TYPO'
  | 'UNRESOLVED'
  | 'RESOLVED';

export type StudentSortKey =
  | 'INDEX_ASC'
  | 'ISSUES_DESC'
  | 'BYTES_DESC'
  | 'UNRESOLVED_FIRST';

export interface SheetMatrix {
  name: string;
  rows: string[][];
}

export interface TabularPreviewData {
  fileName: string;
  sourceKind: 'XLSX' | 'CSV' | 'TEXT';
  detectedEncoding: 'UTF-8' | 'EUC-KR' | 'XLSX' | 'TEXT';
  sheets: SheetMatrix[];
}

export interface ColumnMappingConfig {
  sheetIndex: number;
  hasHeaderRow: boolean;
  headerRowIndex: number;
  gradeCol: number;
  classCol: number;
  numberCol: number;
  studentIdCol: number;
  nameCol: number;
  textCol: number;
}
