import { describe, expect, it } from 'vitest';
import { countNeisBytes } from '../services/local/neisByteCounter';

describe('neisByteCounter (4세대 나이스 UTF-8 바이트 계산기)', () => {
  it('한글 500자는 정확히 1,500 Bytes이며 초과하지 않는다', () => {
    const text = '가'.repeat(500);
    const res = countNeisBytes(text, { maxBytes: 1500 });
    expect(res.totalBytes).toBe(1500);
    expect(res.koreanBytes).toBe(1500);
    expect(res.overByteAmount).toBe(0);
    expect(res.status).toBe('NEAR_LIMIT');
  });

  it('한글 499자 + 줄바꿈(\\n) 1회는 정확히 1,499 Bytes이다', () => {
    const text = `${'가'.repeat(499)}\n`;
    const res = countNeisBytes(text, { maxBytes: 1500 });
    expect(res.totalBytes).toBe(1499);
    expect(res.koreanBytes).toBe(1497);
    expect(res.newlineBytes).toBe(2);
    expect(res.newlineCount).toBe(1);
    expect(res.overByteAmount).toBe(0);
  });

  it('한글 500자 + 줄바꿈(\\n) 1회는 정확히 1,502 Bytes로 2B 초과(OVER_LIMIT)이다', () => {
    const text = `${'가'.repeat(500)}\n`;
    const res = countNeisBytes(text, { maxBytes: 1500 });
    expect(res.totalBytes).toBe(1502);
    expect(res.overByteAmount).toBe(2);
    expect(res.status).toBe('OVER_LIMIT');
  });

  it('Windows CRLF(\\r\\n) 줄바꿈도 1회 2 Bytes로 동일하게 계산한다', () => {
    const text = `${'한'.repeat(500)}\r\n`;
    const res = countNeisBytes(text, { maxBytes: 1500 });
    expect(res.totalBytes).toBe(1502);
    expect(res.newlineCount).toBe(1);
    expect(res.newlineBytes).toBe(2);
  });

  it('영문·숫자·공백·ASCII 문장부호는 1 Byte씩 계산한다', () => {
    const text = 'NEIS 2026! A+B=100.';
    const res = countNeisBytes(text, { maxBytes: 1500 });
    expect(res.totalBytes).toBe(text.length);
    expect(res.asciiBytes).toBe(text.length);
    expect(res.status).toBe('OK');
  });

  it('4바이트 이모지는 4 Bytes로 계산하고 fourByteCharCount 경고를 기록한다', () => {
    const text = '수학 탐구 완료😀';
    // 한글 6자(18B) + 공백 2자(2B) + 이모지 1자(4B) = 24B
    const res = countNeisBytes(text, { maxBytes: 1500 });
    expect(res.totalBytes).toBe(24);
    expect(res.fourByteCharCount).toBe(1);
  });

  it('고등학교 진로활동 2,100 Bytes 상한 프리셋 경계값을 정확히 처리한다', () => {
    const text = '진'.repeat(700); // 2,100B
    expect(countNeisBytes(text, { maxBytes: 2100 }).overByteAmount).toBe(0);
    expect(countNeisBytes(`${text}A`, { maxBytes: 2100 }).overByteAmount).toBe(1);
  });
});
