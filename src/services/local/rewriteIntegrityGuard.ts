import type {
  CustomForbiddenTerm,
  RewriteIntegrityReport,
  RewriteMode,
} from '../../types/neisAudit';
import {
  type LocalAuditPolicyOptions,
  findForbiddenMatches,
} from './forbiddenRuleEngine';
import { countNeisBytes } from './neisByteCounter';

function extractNotableEntities(text: string): Set<string> {
  const entities = new Set<string>();

  // 1) 숫자·연도·퍼센트·회수 (예: 95%, 2025년, 3회, 12명)
  const nums = text.match(/\d+(?:\.\d+)?(?:\s*(?:%|년|월|일|회|명|권|편|시간|개|차|단계))?/g);
  if (nums) {
    for (const n of nums) {
      const normalized = n.replace(/\s+/g, '');
      if (normalized.length >= 2 || /\d/.test(normalized)) {
        entities.add(normalized);
      }
    }
  }

  // 2) 도서명/작품명 인용 기호 (『...』, 「...」)
  const quotedTitles = text.match(/[『「][^』」]{2,40}[』」]/g);
  if (quotedTitles) {
    for (const q of quotedTitles) {
      entities.add(q.trim());
    }
  }

  // 3) 2자 이상 영문 대문자 약어/고유명사 (AI, DNA, STEM 등)
  const acronyms = text.match(/\b[A-Z]{2,}(?:[0-9]+)?\b/g);
  if (acronyms) {
    for (const ac of acronyms) {
      entities.add(ac);
    }
  }

  return entities;
}

/**
 * Stage 2 AI 수정안 사후 사실 무결성 자동 검산기 (100% 로컬 결정론적 검증):
 * 1) 원문에 없던 새 숫자/도서명/영문 약어 유입(할루시네이션 의심) 탐지
 * 2) 수정안 내 1차 금지어 잔존 여부 확인
 * 3) NEIS 바이트 상한 초과 여부 확인
 * 4) 바이트 압축 모드가 아닌데 과도한 내용 축약(35% 이상 손실) 경고
 */
export function evaluateRewriteIntegrity(
  originalText: string,
  suggestedText: string,
  maxBytes: number,
  options: {
    rewriteMode?: RewriteMode;
    customTerms?: CustomForbiddenTerm[];
    policyOptions?: LocalAuditPolicyOptions;
  } = {}
): RewriteIntegrityReport {
  const warnings: string[] = [];

  const origBytes = countNeisBytes(originalText, { maxBytes }).totalBytes;
  const nextBytes = countNeisBytes(suggestedText, { maxBytes }).totalBytes;
  const exceedsByteLimit = nextBytes > maxBytes;

  if (exceedsByteLimit) {
    warnings.push(
      `수정안이 여전히 NEIS 상한(${maxBytes}B)을 ${nextBytes - maxBytes}B 초과합니다. 바이트 압축 모드로 재제안하거나 직접 다듬어 주세요.`
    );
  }

  const remainingForbidden = findForbiddenMatches(
    suggestedText,
    options.customTerms ?? [],
    options.policyOptions ?? {}
  );
  if (remainingForbidden.length > 0) {
    const sampleTokens = remainingForbidden
      .slice(0, 3)
      .map((m) => `"${m.matchedText}"`)
      .join(', ');
    warnings.push(
      `수정안에도 1차 기재 금지/유의 표현 ${remainingForbidden.length}건(${sampleTokens})이 남아 있습니다.`
    );
  }

  // 원문 대비 새로 유입된 숫자·도서명·영문 약어 비교
  const origEntities = extractNotableEntities(originalText);
  const nextEntities = extractNotableEntities(suggestedText);
  const addedEntities: string[] = [];
  for (const ent of nextEntities) {
    if (!origEntities.has(ent) && !originalText.includes(ent)) {
      addedEntities.push(ent);
    }
  }

  if (addedEntities.length > 0) {
    warnings.push(
      `원문에 없던 새로운 수치·도서명·약어(${addedEntities.slice(0, 4).join(', ')})가 추가되었습니다. 사실 왜곡(할루시네이션) 여부를 반드시 확인하세요.`
    );
  }

  const shrinkRatioPct =
    origBytes > 0 ? Math.max(0, Math.round(((origBytes - nextBytes) / origBytes) * 100)) : 0;

  if (options.rewriteMode !== 'BYTE_COMPRESS' && origBytes >= 300 && shrinkRatioPct >= 35) {
    warnings.push(
      `원문 대비 분량이 ${shrinkRatioPct}% 줄어들었습니다(${origBytes}B → ${nextBytes}B). 학생의 관찰 사실이 과도하게 누락되지 않았는지 확인하세요.`
    );
  }

  return {
    passed: warnings.length === 0,
    warnings,
    addedEntities,
    remainingForbiddenCount: remainingForbidden.length,
    exceedsByteLimit,
    shrinkRatioPct,
  };
}
