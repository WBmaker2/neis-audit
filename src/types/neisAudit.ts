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

export interface AuditConfig {
  schoolLevel: SchoolLevel;
  sectionId: NeisSectionId;
  sectionName: string;
  maxBytes: number;
  subjectOrTitle: string;
  reviewerName: string;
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
  | 'CUSTOM_RULE';

export interface RegexMatch {
  id: string;
  category: ForbiddenCategory;
  categoryLabel: string;
  matchedText: string;
  start: number;
  end: number;
  reason: string;
  policyReference: string;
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

export interface LocalAuditFlags {
  byteInfo: ByteBreakdown;
  overByteAmount: number;
  regexMatches: RegexMatch[];
  endingViolations: EndingViolation[];
  specialCharIssues: SpecialCharIssue[];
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

export interface CustomForbiddenTerm {
  id: string;
  keyword: string;
  reason: string;
  createdAt: string;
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
  resolvedCount: number;
  unresolvedIssueStudents: number;
}

export type StudentFilterKey =
  | 'ALL'
  | 'CRITICAL'
  | 'OVER_BYTE'
  | 'SIMILARITY'
  | 'FORMAT_ENDING'
  | 'UNRESOLVED'
  | 'RESOLVED';
