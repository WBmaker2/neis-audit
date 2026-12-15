import type { ByteBreakdown, ByteStatus } from '../../types/neisAudit';

export interface NeisByteCounterOptions {
  maxBytes?: number;
  nearLimitRatio?: number;
}

/**
 * 4세대 나이스(NEIS) UTF-8 기준 보수적 바이트 계산기
 * - 줄바꿈(\r\n 또는 단독 \n / \r): 2 Bytes
 * - ASCII (0x00 ~ 0x7F): 1 Byte
 * - 2바이트 UTF-8 (0x80 ~ 0x7FF): 2 Bytes
 * - 한글 완성형·자모 및 3바이트 UTF-8 (0x800 ~ 0xFFFF): 3 Bytes
 * - 이모지·확장 유니코드 (0x10000 이상): 4 Bytes (기재 부적합 특수문자 경고 대상)
 */
export function countNeisBytes(
  text: string,
  options: NeisByteCounterOptions = {}
): ByteBreakdown {
  const maxBytes = options.maxBytes ?? 1500;
  const nearLimitRatio = options.nearLimitRatio ?? 0.94;

  let totalBytes = 0;
  let koreanBytes = 0;
  let asciiBytes = 0;
  let newlineBytes = 0;
  let otherBytes = 0;
  let charCount = 0;
  let newlineCount = 0;
  let fourByteCharCount = 0;

  for (let i = 0; i < text.length; ) {
    const ch = text[i];

    // 줄바꿈 처리: \r\n을 하나의 줄바꿈(2B)으로 처리
    if (ch === '\r') {
      if (i + 1 < text.length && text[i + 1] === '\n') {
        i += 2;
      } else {
        i += 1;
      }
      totalBytes += 2;
      newlineBytes += 2;
      newlineCount += 1;
      charCount += 1;
      continue;
    }

    if (ch === '\n') {
      i += 1;
      totalBytes += 2;
      newlineBytes += 2;
      newlineCount += 1;
      charCount += 1;
      continue;
    }

    const cp = text.codePointAt(i)!;
    const step = cp > 0xffff ? 2 : 1;
    i += step;
    charCount += 1;

    if (cp <= 0x7f) {
      totalBytes += 1;
      asciiBytes += 1;
    } else if (cp <= 0x7ff) {
      totalBytes += 2;
      otherBytes += 2;
    } else if (cp <= 0xffff) {
      totalBytes += 3;
      if (isKoreanCodePoint(cp)) {
        koreanBytes += 3;
      } else {
        otherBytes += 3;
      }
    } else {
      totalBytes += 4;
      otherBytes += 4;
      fourByteCharCount += 1;
    }
  }

  const overByteAmount = Math.max(0, totalBytes - maxBytes);
  const nearThreshold = Math.max(0, Math.min(maxBytes - 45, Math.floor(maxBytes * nearLimitRatio)));

  let status: ByteStatus = 'OK';
  if (totalBytes > maxBytes) {
    status = 'OVER_LIMIT';
  } else if (totalBytes >= nearThreshold && maxBytes > 0) {
    status = 'NEAR_LIMIT';
  }

  return {
    totalBytes,
    koreanBytes,
    asciiBytes,
    newlineBytes,
    otherBytes,
    charCount,
    newlineCount,
    fourByteCharCount,
    status,
    overByteAmount,
  };
}

function isKoreanCodePoint(cp: number): boolean {
  return (
    (cp >= 0xac00 && cp <= 0xd7a3) || // 한글 완성형 음절
    (cp >= 0x3130 && cp <= 0x318f) || // 호환 자모
    (cp >= 0x1100 && cp <= 0x11ff) // 한글 자모
  );
}
