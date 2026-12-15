import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { DEFAULT_AUDIT_CONFIG } from '../constants/neisPresets';
import { SAMPLE_30_STUDENTS } from '../constants/sampleDataset';
import { anonymizeImportedRows } from '../services/local/localAnonymizer';
import { runLocalAudit } from '../services/local/forbiddenRuleEngine';
import { computeSimilarityMatrix } from '../services/local/similarityMatrix';
import {
  HWPX_MIMETYPE,
  buildAuditReportHwpx,
} from '../services/hwpx/auditReportHwpxBuilder';
import type { LocalAuditFlags } from '../types/neisAudit';

describe('auditReportHwpxBuilder (OWPML KS X 6101 자체 점검 결과서 .hwpx)', () => {
  it('최우선 엔트리로 mimetype을 무압축(STORE) 배치하고 필수 OWPML XML이 유효하며 실명을 포함하지 않는다', async () => {
    const { records, rosterMap } = anonymizeImportedRows(SAMPLE_30_STUDENTS, 1500);
    const localFlagsByAnonId: Record<string, LocalAuditFlags> = {};
    for (const r of records) {
      localFlagsByAnonId[r.anonId] = runLocalAudit(r.editedText, 1500);
    }
    const similarityPairs = computeSimilarityMatrix(
      records.map((r) => ({ anonId: r.anonId, text: r.editedText }))
    );

    // 특수문자 XML 이스케이프 검증용 제목 주입
    const config = {
      ...DEFAULT_AUDIT_CONFIG,
      subjectOrTitle: '수학Ⅰ <심화> & "확률" \'검토\'',
      reviewerName: '홍길동 <담당>',
    };

    const bytes = await buildAuditReportHwpx({
      config,
      records,
      localFlagsByAnonId,
      aiFindingsByAnonId: {},
      similarityPairs,
      qualityStats: null,
      generatedAtIso: '2026-12-16T09:00:00.000Z',
    });

    // 1) ZIP 로컬 파일 헤더(PK\x03\x04) 및 최우선 엔트리 mimetype + 무압축(compression method === 0) 바이너리 검증
    expect(bytes[0]).toBe(0x50); // 'P'
    expect(bytes[1]).toBe(0x4b); // 'K'
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const compressionMethod = bytes[8] | (bytes[9] << 8);
    expect(compressionMethod).toBe(0); // STORE (무압축)
    const firstNameLen = bytes[26] | (bytes[27] << 8);
    const firstName = new TextDecoder('ascii').decode(bytes.subarray(30, 30 + firstNameLen));
    expect(firstName).toBe('mimetype');

    // 2) JSZip 파싱 및 필수 엔트리 검증
    const zip = await JSZip.loadAsync(bytes);
    const requiredFiles = [
      'mimetype',
      'version.xml',
      'META-INF/container.xml',
      'META-INF/manifest.xml',
      'Contents/content.hpf',
      'Contents/header.xml',
      'Contents/section0.xml',
    ];
    for (const path of requiredFiles) {
      expect(zip.file(path)).not.toBeNull();
    }

    const mimeContent = await zip.file('mimetype')!.async('string');
    expect(mimeContent).toBe(HWPX_MIMETYPE);

    // 3) XML 파싱 유효성(well-formedness) & 특수문자 이스케이프 검증
    const sectionXml = await zip.file('Contents/section0.xml')!.async('string');
    const contentHpf = await zip.file('Contents/content.hpf')!.async('string');

    expect(sectionXml).toContain('&lt;심화&gt; &amp; &quot;확률&quot; &apos;검토&apos;');
    expect(contentHpf).toContain('&lt;심화&gt; &amp; &quot;확률&quot;');
    // A4 공문 여백 확인
    expect(sectionXml).toContain('left="5669" right="5669" top="4252" bottom="4252"');

    // DOMParser로 XML well-formedness 검증 (parseerror 없음 확인)
    const parser = new DOMParser();
    for (const xmlPath of [
      'version.xml',
      'META-INF/container.xml',
      'META-INF/manifest.xml',
      'Contents/content.hpf',
      'Contents/header.xml',
      'Contents/section0.xml',
    ]) {
      const xmlText = await zip.file(xmlPath)!.async('string');
      const doc = parser.parseFromString(xmlText, 'application/xml');
      expect(doc.querySelector('parsererror')).toBeNull();
    }

    // 4) 익명성(Zero-PII) 검증: 학생 실명·학번이 결과서 XML에 포함되지 않음
    for (const entry of Object.values(rosterMap)) {
      expect(sectionXml).not.toContain(entry.studentName);
      expect(sectionXml).not.toContain(entry.studentId);
    }
    expect(sectionXml).toContain('학생 01');
  });
});
