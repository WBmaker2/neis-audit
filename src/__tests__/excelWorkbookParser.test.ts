import { describe, expect, it } from 'vitest';
import {
  extractRowsWithColumnMapping,
  inferColumnMapping,
} from '../services/csv/excelWorkbookParser';

describe('excelWorkbookParser (엑셀/CSV 상단 안내행 건너뛰기 및 열 매핑)', () => {
  it('상단에 학교명·안내문 2줄이 있어도 3행 헤더와 성명·학번·본문 열을 정확히 자동 추론한다', () => {
    const matrix: string[][] = [
      ['2026학년도 2학기 수학Ⅰ 세특 취합 양식', '', '', ''],
      ['※ 마감일: 12월 20일까지 작성', '', '', ''],
      ['번호', '학번', '성명', '세부능력 및 특기사항'],
      ['1', '20301', '김민수', '지수함수의 성질을 실생활에 적용하여 탐구함.'],
      ['2', '20302', '이서연', '삼각함수의 주기성을 그래프로 시각화함.'],
    ];

    const mapping = inferColumnMapping(matrix, 0);
    expect(mapping.hasHeaderRow).toBe(true);
    expect(mapping.headerRowIndex).toBe(2);
    expect(mapping.numberCol).toBe(0);
    expect(mapping.studentIdCol).toBe(1);
    expect(mapping.nameCol).toBe(2);
    expect(mapping.textCol).toBe(3);

    const rows = extractRowsWithColumnMapping(matrix, mapping);
    expect(rows).toHaveLength(2);
    expect(rows[0].studentName).toBe('김민수');
    expect(rows[0].studentId).toBe('20301');
    expect(rows[1].draftText).toContain('삼각함수의 주기성');
  });

  it('사용자가 수동으로 헤더 행과 본문 열을 재지정하면 그대로 추출한다', () => {
    const matrix: string[][] = [
      ['A', 'B', 'C'],
      ['홍길동', '무시열', '수학적 귀납법으로 일반항을 증명함.'],
    ];

    const rows = extractRowsWithColumnMapping(matrix, {
      sheetIndex: 0,
      hasHeaderRow: true,
      headerRowIndex: 0,
      gradeCol: -1,
      classCol: -1,
      numberCol: -1,
      studentIdCol: -1,
      nameCol: 0,
      textCol: 2,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].studentName).toBe('홍길동');
    expect(rows[0].draftText).toBe('수학적 귀납법으로 일반항을 증명함.');
  });
});
