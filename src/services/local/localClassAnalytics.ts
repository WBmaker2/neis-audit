import type {
  AiAuditFinding,
  LocalAuditFlags,
  LocalRosterMap,
  SimilarityPair,
  StudentRecordRow,
} from '../../types/neisAudit';
import { getActiveStudentFindings, getStudentClassKey } from './auditSelectors';

export interface ByteHistogramBucket {
  id: string;
  label: string;
  count: number;
  ratioPct: number;
  tone: 'low' | 'mid' | 'high' | 'over';
}

export interface ClassProgressStat {
  classKey: string;
  total: number;
  resolved: number;
  avgBytes: number;
  issueStudents: number;
}

export interface ClichePhraseStat {
  phrase: string;
  studentCount: number;
  ratioPct: number;
}

export interface LocalClassAnalyticsReport {
  totalStudents: number;
  resolvedStudents: number;
  completionPct: number;
  avgBytes: number;
  medianBytes: number;
  minBytes: number;
  maxBytesUsed: number;
  avgUtilPct: number;
  byteHistogram: ByteHistogramBucket[];
  classStats: ClassProgressStat[];
  topCliches: ClichePhraseStat[];
}

const STOP_PHRASES = new Set([
  '통해 자신의',
  '있는 모습을',
  '하는 모습을',
  '모습을 보임',
  '태도를 보임',
  '과정을 통해',
  '활동을 통해',
  '수업 시간에',
]);

function extractBiGrams(text: string): Set<string> {
  const cleaned = text
    .replace(/[.,!?;:'"()[\]「」『』·\-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return new Set();

  const words = cleaned.split(' ').filter((w) => w.length >= 2);
  const grams = new Set<string>();

  for (let i = 0; i < words.length - 1; i += 1) {
    const phrase = `${words[i]} ${words[i + 1]}`;
    if (phrase.length >= 6 && !STOP_PHRASES.has(phrase)) {
      grams.add(phrase);
    }
  }
  return grams;
}

/**
 * 100% 오프라인 학급·학년 품질 분석 리포트 생성기 (API 호출 0회)
 * - 바이트 6구간 히스토그램
 * - 반별 마감 완료율 및 잔여 이슈 집계
 * - 학급 전체 반복 상투어(클리셰) Top 15 추출
 */
export function computeLocalClassAnalytics(params: {
  records: StudentRecordRow[];
  rosterMap: LocalRosterMap;
  maxBytes: number;
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>;
  similarityPairsByAnonId: Record<string, SimilarityPair[]>;
  dismissedKeySet: Set<string>;
}): LocalClassAnalyticsReport {
  const {
    records,
    rosterMap,
    maxBytes,
    localFlagsByAnonId,
    aiFindingsByAnonId,
    similarityPairsByAnonId,
    dismissedKeySet,
  } = params;

  const totalStudents = records.length;
  if (totalStudents === 0) {
    return {
      totalStudents: 0,
      resolvedStudents: 0,
      completionPct: 0,
      avgBytes: 0,
      medianBytes: 0,
      minBytes: 0,
      maxBytesUsed: 0,
      avgUtilPct: 0,
      byteHistogram: [],
      classStats: [],
      topCliches: [],
    };
  }

  const byteCounts = records.map((r) => r.byteCount);
  const sortedBytes = [...byteCounts].sort((a, b) => a - b);
  const sumBytes = byteCounts.reduce((acc, b) => acc + b, 0);
  const avgBytes = Math.round(sumBytes / totalStudents);
  const mid = Math.floor(sortedBytes.length / 2);
  const medianBytes =
    sortedBytes.length % 2 === 0
      ? Math.round((sortedBytes[mid - 1] + sortedBytes[mid]) / 2)
      : sortedBytes[mid];
  const minBytes = sortedBytes[0];
  const maxBytesUsed = sortedBytes[sortedBytes.length - 1];
  const avgUtilPct = maxBytes > 0 ? Number(((avgBytes / maxBytes) * 100).toFixed(1)) : 0;
  const resolvedStudents = records.filter((r) => r.resolved).length;
  const completionPct = Math.round((resolvedStudents / totalStudents) * 100);

  // 1) 바이트 6구간 히스토그램
  const buckets = [
    { id: 'b0', label: '0~30%', count: 0, tone: 'low' as const },
    { id: 'b1', label: '30~50%', count: 0, tone: 'low' as const },
    { id: 'b2', label: '50~70%', count: 0, tone: 'mid' as const },
    { id: 'b3', label: '70~90%', count: 0, tone: 'mid' as const },
    { id: 'b4', label: '90~100%', count: 0, tone: 'high' as const },
    { id: 'b5', label: '상한 초과', count: 0, tone: 'over' as const },
  ];

  // 2) 반별 통계 + 3) 상투어 빈도
  const classAcc = new Map<
    string,
    { total: number; resolved: number; byteSum: number; issueStudents: number }
  >();
  const phraseStudentCounts = new Map<string, number>();

  for (const rec of records) {
    const ratio = maxBytes > 0 ? rec.byteCount / maxBytes : 0;
    if (rec.byteCount > maxBytes) buckets[5].count += 1;
    else if (ratio >= 0.9) buckets[4].count += 1;
    else if (ratio >= 0.7) buckets[3].count += 1;
    else if (ratio >= 0.5) buckets[2].count += 1;
    else if (ratio >= 0.3) buckets[1].count += 1;
    else buckets[0].count += 1;

    const active = getActiveStudentFindings(
      rec.anonId,
      localFlagsByAnonId[rec.anonId],
      aiFindingsByAnonId[rec.anonId],
      similarityPairsByAnonId[rec.anonId],
      dismissedKeySet
    );

    const clsKey = getStudentClassKey(rec.anonId, rosterMap) || '미분류';
    const curr = classAcc.get(clsKey) ?? {
      total: 0,
      resolved: 0,
      byteSum: 0,
      issueStudents: 0,
    };
    curr.total += 1;
    if (rec.resolved) curr.resolved += 1;
    curr.byteSum += rec.byteCount;
    if (active.hasAnyIssue && !rec.resolved) curr.issueStudents += 1;
    classAcc.set(clsKey, curr);

    const grams = extractBiGrams(rec.editedText);
    for (const g of grams) {
      phraseStudentCounts.set(g, (phraseStudentCounts.get(g) ?? 0) + 1);
    }
  }

  const byteHistogram: ByteHistogramBucket[] = buckets.map((b) => ({
    ...b,
    ratioPct: Number(((b.count / totalStudents) * 100).toFixed(1)),
  }));

  const classStats: ClassProgressStat[] = Array.from(classAcc.entries())
    .map(([classKey, v]) => ({
      classKey,
      total: v.total,
      resolved: v.resolved,
      avgBytes: Math.round(v.byteSum / Math.max(1, v.total)),
      issueStudents: v.issueStudents,
    }))
    .sort((a, b) => a.classKey.localeCompare(b.classKey, 'ko', { numeric: true }));

  const minRepeat = totalStudents >= 6 ? 3 : 2;
  const topCliches: ClichePhraseStat[] = Array.from(phraseStudentCounts.entries())
    .filter(([, cnt]) => cnt >= minRepeat)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
    .slice(0, 15)
    .map(([phrase, studentCount]) => ({
      phrase,
      studentCount,
      ratioPct: Number(((studentCount / totalStudents) * 100).toFixed(1)),
    }));

  return {
    totalStudents,
    resolvedStudents,
    completionPct,
    avgBytes,
    medianBytes,
    minBytes,
    maxBytesUsed,
    avgUtilPct,
    byteHistogram,
    classStats,
    topCliches,
  };
}
