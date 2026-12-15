import JSZip from 'jszip';
import { buildContainerXml, buildManifestXml, buildVersionXml } from './templates/containerXml';
import { buildContentHpf } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';
import { buildReportSectionXml, type AuditReportHwpxInput } from './templates/reportSectionXml';

export const HWPX_MIMETYPE = 'application/hwp+zip';

/**
 * OWPML(KS X 6101) 표준을 준수하는 '생기부 자체 점검 결과서.hwpx' 바이너리를 생성합니다.
 * - 최우선 엔트리로 `mimetype`을 무압축(STORE)으로 기록합니다.
 * - 학생 실명/학번을 포함하지 않고 익명 집계 기준으로 작성됩니다.
 */
export async function buildAuditReportHwpx(input: AuditReportHwpxInput): Promise<Uint8Array> {
  const zip = new JSZip();

  // 1) mimetype 무압축(STORE) 최우선 기록 (OWPML/OCF 규격 필수)
  zip.file('mimetype', HWPX_MIMETYPE, { compression: 'STORE' });

  const title = `${input.config.subjectOrTitle || input.config.sectionName} 자체 점검 결과서`;
  const createdIso = input.generatedAtIso || new Date().toISOString();

  zip.file('version.xml', buildVersionXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', buildContainerXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', buildManifestXml(), { compression: 'DEFLATE' });
  zip.file('Contents/content.hpf', buildContentHpf(title, createdIso), { compression: 'DEFLATE' });
  zip.file('Contents/header.xml', buildHeaderXml(), { compression: 'DEFLATE' });
  zip.file('Contents/section0.xml', buildReportSectionXml(input), { compression: 'DEFLATE' });

  return zip.generateAsync({
    type: 'uint8array',
    mimeType: HWPX_MIMETYPE,
  });
}

export async function downloadAuditReportHwpx(input: AuditReportHwpxInput): Promise<void> {
  const bytes = await buildAuditReportHwpx(input);
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: HWPX_MIMETYPE });

  const safeTitle = (input.config.subjectOrTitle || input.config.sectionName || '생기부')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `${safeTitle}_자체점검결과서_${dateTag}.hwpx`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
