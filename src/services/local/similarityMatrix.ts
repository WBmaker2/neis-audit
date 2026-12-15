import type { SentenceOverlap, SimilarityPair } from '../../types/neisAudit';
import { splitSentencesWithOffsets } from './forbiddenRuleEngine';

export interface SimilarityInputRecord {
  anonId: string;
  text: string;
}

export interface SimilarityMatrixOptions {
  overallThreshold?: number;
  sentenceThreshold?: number;
  minSentenceLength?: number;
}

interface TrigramVector {
  counts: Map<string, number>;
  norm: number;
}

interface PreparedSentence {
  raw: string;
  normalized: string;
  vector: TrigramVector;
}

interface PreparedDoc {
  anonId: string;
  docVector: TrigramVector;
  sentences: PreparedSentence[];
}

function normalizeForTrigram(text: string): string {
  return text
    .replace(/\s+/g, '')
    .replace(/[.,!?;:'"()[\]「」『』·\-_/]/g, '')
    .toLowerCase();
}

function buildTrigramVector(normalized: string): TrigramVector {
  const counts = new Map<string, number>();
  if (normalized.length < 3) {
    if (normalized.length > 0) {
      counts.set(normalized, 1);
    }
    return { counts, norm: counts.size > 0 ? 1 : 0 };
  }

  for (let i = 0; i <= normalized.length - 3; i += 1) {
    const gram = normalized.slice(i, i + 3);
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }

  let sumSq = 0;
  for (const val of counts.values()) {
    sumSq += val * val;
  }

  return {
    counts,
    norm: Math.sqrt(sumSq),
  };
}

export function computeTrigramCosine(a: TrigramVector, b: TrigramVector): number {
  if (a.norm === 0 || b.norm === 0) return 0;

  const [smaller, larger] = a.counts.size <= b.counts.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [gram, countA] of smaller.counts.entries()) {
    const countB = larger.counts.get(gram);
    if (countB) {
      dot += countA * countB;
    }
  }
  return dot / (a.norm * b.norm);
}

export function computeTrigramJaccard(a: TrigramVector, b: TrigramVector): number {
  if (a.counts.size === 0 || b.counts.size === 0) return 0;
  const [smaller, larger] = a.counts.size <= b.counts.size ? [a, b] : [b, a];
  let intersection = 0;
  for (const gram of smaller.counts.keys()) {
    if (larger.counts.has(gram)) {
      intersection += 1;
    }
  }
  const union = a.counts.size + b.counts.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * 25~150명 초안 전체에 대해 문자 3-gram Cosine/Jaccard 기반 문장·문서 유사도 매트릭스를 계산합니다.
 * - 전체 문서 유사도 >= 0.65 또는 20자 이상 문장 유사도 >= 0.80 반복 탐지
 * - 단순 교과 공통 용어(짧은 어구) 오탐을 구조적으로 방지
 */
export function computeSimilarityMatrix(
  records: SimilarityInputRecord[],
  options: SimilarityMatrixOptions = {}
): SimilarityPair[] {
  const overallThreshold = options.overallThreshold ?? 0.65;
  const sentenceThreshold = options.sentenceThreshold ?? 0.8;
  const minSentenceLength = options.minSentenceLength ?? 20;

  const prepared: PreparedDoc[] = records.map((rec) => {
    const docNorm = normalizeForTrigram(rec.text);
    const docVector = buildTrigramVector(docNorm);

    const sentenceSpans = splitSentencesWithOffsets(rec.text);
    const sentences: PreparedSentence[] = [];
    for (const span of sentenceSpans) {
      const normalized = normalizeForTrigram(span.text);
      if (normalized.length >= minSentenceLength) {
        sentences.push({
          raw: span.text,
          normalized,
          vector: buildTrigramVector(normalized),
        });
      }
    }

    return {
      anonId: rec.anonId,
      docVector,
      sentences,
    };
  });

  const pairs: SimilarityPair[] = [];

  for (let i = 0; i < prepared.length; i += 1) {
    const docA = prepared[i];
    if (docA.docVector.norm === 0) continue;

    for (let j = i + 1; j < prepared.length; j += 1) {
      const docB = prepared[j];
      if (docB.docVector.norm === 0) continue;

      const cosineOverall = computeTrigramCosine(docA.docVector, docB.docVector);
      const jaccardOverall = computeTrigramJaccard(docA.docVector, docB.docVector);
      const overallScore = Number(((cosineOverall * 0.7 + jaccardOverall * 0.3)).toFixed(4));

      // 빠른 가지치기: 전체 Cosine 유사도가 0.08 미만이고 문장도 겹칠 가능성이 매우 낮으면 문장 비교 전 간이 체크
      const overlappingSentences: SentenceOverlap[] = [];
      let maxSentenceScore = 0;

      if (docA.sentences.length > 0 && docB.sentences.length > 0) {
        const usedB = new Set<number>();
        for (const sentA of docA.sentences) {
          let bestIdx = -1;
          let bestScore = 0;
          for (let k = 0; k < docB.sentences.length; k += 1) {
            if (usedB.has(k)) continue;
            const sentB = docB.sentences[k];
            // 길이 차이가 2배 초과하면 0.80 유사도 불가능하므로 스킵
            const lenRatio =
              Math.min(sentA.normalized.length, sentB.normalized.length) /
              Math.max(sentA.normalized.length, sentB.normalized.length);
            if (lenRatio < 0.65) continue;

            const sentCos = computeTrigramCosine(sentA.vector, sentB.vector);
            if (sentCos > bestScore) {
              bestScore = sentCos;
              bestIdx = k;
            }
          }

          if (bestIdx >= 0 && bestScore >= sentenceThreshold) {
            usedB.add(bestIdx);
            const rounded = Number(bestScore.toFixed(4));
            if (rounded > maxSentenceScore) maxSentenceScore = rounded;
            overlappingSentences.push({
              sentenceA: sentA.raw,
              sentenceB: docB.sentences[bestIdx].raw,
              similarity: rounded,
            });
          }
        }
      }

      if (overallScore >= overallThreshold || overlappingSentences.length > 0) {
        pairs.push({
          id: `${docA.anonId}__${docB.anonId}`,
          anonIdA: docA.anonId,
          anonIdB: docB.anonId,
          overallScore,
          maxSentenceScore,
          overlappingSentences,
        });
      }
    }
  }

  pairs.sort(
    (a, b) =>
      b.overlappingSentences.length - a.overlappingSentences.length ||
      b.overallScore - a.overallScore
  );

  return pairs;
}

/**
 * 두 학생 텍스트 간 실시간 유사도를 재계산합니다 (병렬 비교 모달 내 즉시 수정용).
 */
export function compareTwoStudentTexts(
  anonIdA: string,
  textA: string,
  anonIdB: string,
  textB: string,
  options: SimilarityMatrixOptions = {}
): {
  overallScore: number;
  overlappingSentences: SentenceOverlap[];
  isFlagged: boolean;
} {
  const result = computeSimilarityMatrix(
    [
      { anonId: anonIdA, text: textA },
      { anonId: anonIdB, text: textB },
    ],
    options
  );
  if (result.length > 0) {
    return {
      overallScore: result[0].overallScore,
      overlappingSentences: result[0].overlappingSentences,
      isFlagged: true,
    };
  }

  const vecA = buildTrigramVector(normalizeForTrigram(textA));
  const vecB = buildTrigramVector(normalizeForTrigram(textB));
  const cos = computeTrigramCosine(vecA, vecB);
  const jac = computeTrigramJaccard(vecA, vecB);
  return {
    overallScore: Number((cos * 0.7 + jac * 0.3).toFixed(4)),
    overlappingSentences: [],
    isFlagged: false,
  };
}
