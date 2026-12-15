import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIT_CONFIG } from '../constants/neisPresets';
import { anonymizeImportedRows } from '../services/local/localAnonymizer';
import { parseNeisTabularText } from '../services/csv/neisCsvParser';
import { UTF8_BOM, buildNeisRecombinedCsv } from '../services/csv/neisCsvExporter';

describe('neisCsvParser & neisCsvExporter', () => {
  it('나이스 CSV 헤더와 엑셀 TSV 붙여넣기를 정확히 파싱한다', () => {
    const tsv = [
      '학년\t반\t번호\t학번\t성명\t세부능력 및 특기사항',
      '2\t3\t1\t20301\t김민수\t지수함수의 성질을 실생활에 적용하여 탐구함.',
      '2\t3\t2\t20302\t이서연\t삼각함수의 주기성을 그래프로 시각화하여 발표함.',
    ].join('\n');

    const parsed = parseNeisTabularText(tsv);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].studentName).toBe('김민수');
    expect(parsed.rows[0].studentId).toBe('20301');
    expect(parsed.rows[1].draftText).toContain('삼각함수의 주기성');
  });

  it('내보내기 시 로컬 메모리 실명을 재결합하고 UTF-8 BOM을 포함하여 CSV를 생성한다', () => {
    const parsed = parseNeisTabularText(
      '학년,반,번호,학번,성명,세부능력 및 특기사항\n2,3,1,20301,김민수,지수함수를 탐구함.'
    );
    const { records, rosterMap } = anonymizeImportedRows(parsed.rows, 1500);
    records[0].editedText = '지수함수의 성질을 심층적으로 탐구함.';
    records[0].resolved = true;

    const csv = buildNeisRecombinedCsv(records, rosterMap, DEFAULT_AUDIT_CONFIG);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain('김민수');
    expect(csv).toContain('20301');
    expect(csv).toContain('지수함수의 성질을 심층적으로 탐구함.');
    expect(csv).toContain('완료');
  });
});
