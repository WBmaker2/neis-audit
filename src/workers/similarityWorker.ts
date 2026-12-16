import {
  computeSimilarityMatrix,
  type SimilarityInputRecord,
} from '../services/local/similarityMatrix';
import type { SimilarityPair } from '../types/neisAudit';

export interface SimilarityWorkerRequest {
  requestId: number;
  records: SimilarityInputRecord[];
  excludedPhrases?: string[];
}

export interface SimilarityWorkerResponse {
  requestId: number;
  pairs: SimilarityPair[];
}

self.onmessage = (event: MessageEvent<SimilarityWorkerRequest>) => {
  const { requestId, records, excludedPhrases } = event.data;
  const pairs = computeSimilarityMatrix(records, { excludedPhrases });
  const response: SimilarityWorkerResponse = {
    requestId,
    pairs,
  };
  self.postMessage(response);
};
