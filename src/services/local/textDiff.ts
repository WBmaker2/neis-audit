export interface DiffSegment {
  type: 'equal' | 'delete' | 'insert';
  value: string;
}

/**
 * 공백을 보존하며 한국어 어절 단위로 토큰화합니다.
 */
function tokenizeKoreanText(text: string): string[] {
  const tokens = text.match(/\S+|\s+/g);
  return tokens ?? [];
}

/**
 * 원문과 수정안 사이의 어절 단위 LCS Diff를 계산합니다.
 */
export function computeWordDiff(original: string, suggested: string): DiffSegment[] {
  if (original === suggested) {
    return original ? [{ type: 'equal', value: original }] : [];
  }

  const a = tokenizeKoreanText(original);
  const b = tokenizeKoreanText(suggested);
  const m = a.length;
  const n = b.length;

  // 매우 긴 입력 방어 (O(m*n) 메모리 제한)
  if (m * n > 250_000) {
    return [
      ...(original ? [{ type: 'delete' as const, value: original }] : []),
      ...(suggested ? [{ type: 'insert' as const, value: suggested }] : []),
    ];
  }

  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const raw: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'equal', value: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'delete', value: a[i] });
      i += 1;
    } else {
      raw.push({ type: 'insert', value: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    raw.push({ type: 'delete', value: a[i] });
    i += 1;
  }
  while (j < n) {
    raw.push({ type: 'insert', value: b[j] });
    j += 1;
  }

  // 연속된 동일 타입 세그먼트 병합
  const merged: DiffSegment[] = [];
  for (const seg of raw) {
    const last = merged[merged.length - 1];
    if (last && last.type === seg.type) {
      last.value += seg.value;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
}
