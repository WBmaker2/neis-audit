import JSZip from 'jszip';
import type {
  AuditConfig,
  AuditKpiSummary,
  LocalRosterMap,
  StudentRecordRow,
} from '../../types/neisAudit';
import { escapeXml } from '../hwpx/xmlEscape';

function colIndexToLetter(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function buildWorksheetXml(rows: Array<Array<string | number>>, colWidths?: number[]): string {
  const colsXml = colWidths
    ? `<cols>${colWidths
        .map(
          (w, idx) =>
            `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
        )
        .join('')}</cols>`
    : '';

  const rowsXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const styleIdx = rIdx === 0 ? 1 : 2;
      const cellsXml = cells
        .map((val, cIdx) => {
          const ref = `${colIndexToLetter(cIdx)}${rowNum}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}" s="${styleIdx}"><v>${val}</v></c>`;
          }
          const str = String(val ?? '');
          return `<c r="${ref}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
${colsXml}
<sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

const WORKBOOK_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="NEIS_업로드용" sheetId="1" r:id="rId1"/>
    <sheet name="익명_점검요약" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;

const WORKBOOK_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><name val="맑은 고딕"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFDCE2EC"/></left>
      <right style="thin"><color rgb="FFDCE2EC"/></right>
      <top style="thin"><color rgb="FFDCE2EC"/></top>
      <bottom style="thin"><color rgb="FFDCE2EC"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment vertical="top" wrapText="1"/>
    </xf>
  </cellXfs>
</styleSheet>`;

export function collectExtraColumnKeys(
  records: StudentRecordRow[],
  rosterMap: LocalRosterMap
): string[] {
  const seen = new Set<string>();
  const reserved = new Set([
    '학년',
    '반',
    '번호',
    '학번',
    '성명',
    'NEIS바이트',
    '바이트상한',
    '점검완료',
  ]);
  for (const rec of records) {
    const extra = rosterMap[rec.anonId]?.extraColumns;
    if (!extra) continue;
    for (const key of Object.keys(extra)) {
      const clean = key.trim();
      if (clean && !reserved.has(clean)) {
        seen.add(clean);
      }
    }
  }
  return Array.from(seen);
}

/**
 * 원본 열(extraColumns)을 보존하고 브라우저 로컬에서만 실명을 재결합한
 * 표준 OOXML(.xlsx) 워크북을 생성합니다 (시트 1: NEIS_업로드용, 시트 2: 익명_점검요약).
 */
export async function buildNeisRecombinedXlsx(
  records: StudentRecordRow[],
  rosterMap: LocalRosterMap,
  config: AuditConfig,
  kpi?: AuditKpiSummary
): Promise<Uint8Array> {
  const extraKeys = collectExtraColumnKeys(records, rosterMap);
  const headerRow: Array<string | number> = [
    '학년',
    '반',
    '번호',
    '학번',
    '성명',
    ...extraKeys,
    config.sectionName,
    'NEIS바이트',
    '바이트상한',
    '점검완료',
  ];

  const dataRows: Array<Array<string | number>> = records.map((rec) => {
    const roster = rosterMap[rec.anonId];
    return [
      roster?.grade ?? '',
      roster?.className ?? '',
      roster?.studentNumber ?? String(rec.index + 1),
      roster?.studentId ?? '',
      roster?.studentName ?? rec.anonId,
      ...extraKeys.map((k) => roster?.extraColumns?.[k] ?? ''),
      rec.editedText,
      rec.byteCount,
      config.maxBytes,
      rec.resolved ? '완료' : '미완료',
    ];
  });

  const colWidths = [
    8,
    8,
    8,
    12,
    12,
    ...extraKeys.map(() => 14),
    72,
    12,
    12,
    10,
  ];

  const avgBytes =
    records.length > 0
      ? Math.round(records.reduce((acc, r) => acc + r.byteCount, 0) / records.length)
      : 0;

  const summaryRows: Array<Array<string | number>> = [
    ['점검 항목', '집계 결과', '비고'],
    ['점검 제목', config.subjectOrTitle || config.sectionName, '익명 집계 시트 (실명 미포함)'],
    ['점검 영역', config.sectionName, `상한 ${config.maxBytes} Bytes`],
    ['총 대상 인원', records.length, `점검 완료 ${kpi?.resolvedCount ?? records.filter((r) => r.resolved).length}명`],
    ['평균 NEIS 바이트', avgBytes, `활용률 ${Math.round((avgBytes / Math.max(1, config.maxBytes)) * 100)}%`],
    ['기재 금지어 적발', kpi?.forbiddenCount ?? 0, 'Layer 1 로컬 규칙 + 커스텀 금지어'],
    ['AI 문맥 위반 적발', kpi?.contextIssueCount ?? 0, 'Layer 2 문맥 감사'],
    ['바이트 상한 초과 학생', kpi?.overByteCount ?? 0, `${config.maxBytes}B 초과`],
    ['중복 의심 쌍', kpi?.similarityPairCount ?? 0, '3-gram 문장·문서 유사도'],
    ['어미·형식 오류', kpi?.endingAndFormatCount ?? 0, '어미 혼용·특수문자·공백'],
    ['오타·품질 제안', kpi?.typoAndQualityCount ?? 0, '맞춤법 오타·품질 휴리스틱'],
    ['예외 승인(오탐 무시)', kpi?.dismissedCount ?? 0, '교사 확인 완료 항목'],
  ];

  const zip = new JSZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES_XML);
  zip.file('_rels/.rels', ROOT_RELS_XML);
  zip.file('xl/workbook.xml', WORKBOOK_XML);
  zip.file('xl/_rels/workbook.xml.rels', WORKBOOK_RELS_XML);
  zip.file('xl/styles.xml', STYLES_XML);
  zip.file('xl/worksheets/sheet1.xml', buildWorksheetXml([headerRow, ...dataRows], colWidths));
  zip.file('xl/worksheets/sheet2.xml', buildWorksheetXml(summaryRows, [24, 28, 42]));

  return zip.generateAsync({ type: 'uint8array' });
}

export async function downloadNeisXlsx(
  records: StudentRecordRow[],
  rosterMap: LocalRosterMap,
  config: AuditConfig,
  kpi?: AuditKpiSummary
): Promise<void> {
  const bytes = await buildNeisRecombinedXlsx(records, rosterMap, config, kpi);
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const safeTitle = (config.subjectOrTitle || config.sectionName || '생기부')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `${safeTitle}_NEIS업로드용_${dateTag}.xlsx`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
