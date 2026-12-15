import { SCHOOL_LEVEL_LABELS } from '../constants/neisPresets';
import type {
  AuditConfig,
  AuditKpiSummary,
  DismissedFinding,
  LocalAuditFlags,
  PeerReviewComment,
  QualityStatsReport,
  SimilarityPair,
  StudentRecordRow,
} from '../types/neisAudit';

interface PrintableAuditReportProps {
  config: AuditConfig;
  kpi: AuditKpiSummary;
  records: StudentRecordRow[];
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  similarityPairs: SimilarityPair[];
  dismissedFindings: DismissedFinding[];
  peerCommentsByAnonId: Record<string, PeerReviewComment>;
  qualityStats: QualityStatsReport | null;
}

/**
 * 한컴 한글이 없는 환경(맥·크롬북·태블릿)에서 브라우저 인쇄/PDF 저장용 A4 공식 리포트
 * Zero-PII 원칙에 따라 학생 실명·학번은 출력하지 않고 익명 번호만 표시합니다.
 */
export function PrintableAuditReport({
  config,
  kpi,
  records,
  localFlagsByAnonId,
  similarityPairs,
  dismissedFindings,
  peerCommentsByAnonId,
  qualityStats,
}: PrintableAuditReportProps) {
  if (records.length === 0) return null;

  const avgBytes = Math.round(
    records.reduce((acc, r) => acc + r.byteCount, 0) / Math.max(1, records.length)
  );
  const today = new Date().toISOString().slice(0, 10);

  return (
    <article className="print-only-report text-[#0F172A] text-[11pt] leading-relaxed">
      <header className="text-center border-b-2 border-[#0F172A] pb-3 mb-5">
        <h1 className="text-[18pt] font-bold tracking-tight">
          학교생활기록부 마감 전 자체 점검 결과서
        </h1>
        <p className="text-[9pt] text-[#475569] mt-1">
          ※ Zero-PII 개인정보 보호 원칙에 따라 학생 실명·학번을 제외하고 익명 번호 기준으로 작성됨
        </p>
      </header>

      <section className="mb-5">
        <h2 className="text-[12pt] font-bold text-[#1E3A5F] mb-2">1. 점검 개요</h2>
        <table className="w-full border-collapse border border-[#94A3B8] text-[9.5pt]">
          <tbody>
            <tr>
              <th className="border border-[#94A3B8] bg-[#EEF2F7] px-2.5 py-1.5 w-[18%]">점검 일자</th>
              <td className="border border-[#94A3B8] px-2.5 py-1.5 w-[32%]">{today}</td>
              <th className="border border-[#94A3B8] bg-[#EEF2F7] px-2.5 py-1.5 w-[18%]">학교급·영역</th>
              <td className="border border-[#94A3B8] px-2.5 py-1.5 w-[32%]">
                {SCHOOL_LEVEL_LABELS[config.schoolLevel]} / {config.sectionName}
              </td>
            </tr>
            <tr>
              <th className="border border-[#94A3B8] bg-[#EEF2F7] px-2.5 py-1.5">점검 제목/인원</th>
              <td className="border border-[#94A3B8] px-2.5 py-1.5">
                {config.subjectOrTitle} (총 {records.length}명)
              </td>
              <th className="border border-[#94A3B8] bg-[#EEF2F7] px-2.5 py-1.5">바이트 상한/평균</th>
              <td className="border border-[#94A3B8] px-2.5 py-1.5 tabular-nums">
                {config.maxBytes.toLocaleString()}B (평균 {avgBytes.toLocaleString()}B)
              </td>
            </tr>
            <tr>
              <th className="border border-[#94A3B8] bg-[#EEF2F7] px-2.5 py-1.5">점검 완료/예외</th>
              <td className="border border-[#94A3B8] px-2.5 py-1.5 tabular-nums">
                {kpi.resolvedCount}/{kpi.totalStudents}명 완료 · 예외 승인 {kpi.dismissedCount}건
              </td>
              <th className="border border-[#94A3B8] bg-[#EEF2F7] px-2.5 py-1.5">점검자/교차점검</th>
              <td className="border border-[#94A3B8] px-2.5 py-1.5">
                {config.reviewerName || '담당 교사'} / {config.peerReviewerName || '미지정'}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="mb-5">
        <h2 className="text-[12pt] font-bold text-[#1E3A5F] mb-2">2. 유형별 점검 요약</h2>
        <table className="w-full border-collapse border border-[#94A3B8] text-[9.5pt] text-center">
          <thead>
            <tr className="bg-[#EEF2F7]">
              <th className="border border-[#94A3B8] px-2 py-1.5">1차 금지어</th>
              <th className="border border-[#94A3B8] px-2 py-1.5">AI 문맥 유의</th>
              <th className="border border-[#94A3B8] px-2 py-1.5">바이트 초과</th>
              <th className="border border-[#94A3B8] px-2 py-1.5">중복 의심 쌍</th>
              <th className="border border-[#94A3B8] px-2 py-1.5">어미·형식</th>
              <th className="border border-[#94A3B8] px-2 py-1.5">오타·품질 유의</th>
            </tr>
          </thead>
          <tbody className="tabular-nums font-semibold">
            <tr>
              <td className="border border-[#94A3B8] py-2">{kpi.forbiddenCount}건</td>
              <td className="border border-[#94A3B8] py-2">{kpi.contextIssueCount}건</td>
              <td className="border border-[#94A3B8] py-2">{kpi.overByteCount}명</td>
              <td className="border border-[#94A3B8] py-2">{kpi.similarityPairCount}쌍</td>
              <td className="border border-[#94A3B8] py-2">{kpi.endingAndFormatCount}건</td>
              <td className="border border-[#94A3B8] py-2">{kpi.typoAndQualityCount}건</td>
            </tr>
          </tbody>
        </table>
      </section>

      {similarityPairs.length > 0 && (
        <section className="mb-5">
          <h2 className="text-[12pt] font-bold text-[#1E3A5F] mb-1.5">3. 문장 중복 의심 쌍</h2>
          <ul className="list-disc pl-5 text-[9.5pt] space-y-0.5">
            {similarityPairs.slice(0, 10).map((p) => (
              <li key={p.id}>
                {p.anonIdA} ↔ {p.anonIdB} (유사도 {Math.round(p.overallScore * 100)}%, 중복{' '}
                {p.overlappingSentences.length}문장)
              </li>
            ))}
          </ul>
        </section>
      )}

      {dismissedFindings.length > 0 && (
        <section className="mb-5">
          <h2 className="text-[12pt] font-bold text-[#1E3A5F] mb-1.5">
            예외 승인(오탐 무시) 증빙 내역
          </h2>
          <table className="w-full border-collapse border border-[#94A3B8] text-[9pt]">
            <thead>
              <tr className="bg-[#EEF2F7]">
                <th className="border border-[#94A3B8] px-2 py-1">익명 번호</th>
                <th className="border border-[#94A3B8] px-2 py-1">구분</th>
                <th className="border border-[#94A3B8] px-2 py-1">대상 표현</th>
                <th className="border border-[#94A3B8] px-2 py-1">승인 사유</th>
              </tr>
            </thead>
            <tbody>
              {dismissedFindings.map((d) => (
                <tr key={d.findingKey}>
                  <td className="border border-[#94A3B8] px-2 py-1 text-center">{d.anonId}</td>
                  <td className="border border-[#94A3B8] px-2 py-1 text-center">{d.categoryLabel}</td>
                  <td className="border border-[#94A3B8] px-2 py-1">{d.matchedText}</td>
                  <td className="border border-[#94A3B8] px-2 py-1">{d.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {Object.keys(peerCommentsByAnonId).length > 0 && (
        <section className="mb-5">
          <h2 className="text-[12pt] font-bold text-[#1E3A5F] mb-1.5">교차점검 의견 요약</h2>
          <ul className="list-disc pl-5 text-[9.5pt] space-y-0.5">
            {Object.values(peerCommentsByAnonId)
              .filter((c) => c.note.trim())
              .slice(0, 15)
              .map((c) => (
                <li key={c.anonId}>
                  <strong>{c.anonId}</strong> ({localFlagsByAnonId[c.anonId]?.byteInfo.totalBytes ?? 0}B):{' '}
                  {c.note}
                </li>
              ))}
          </ul>
        </section>
      )}

      {qualityStats && (
        <section className="mb-5">
          <h2 className="text-[12pt] font-bold text-[#1E3A5F] mb-1">AI 품질 통계 검산 총평</h2>
          <p className="text-[9.5pt]">{qualityStats.executiveSummary}</p>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-[12pt] font-bold text-[#1E3A5F] mb-2">자체 점검 및 교차 확인 서명</h2>
        <table className="w-full border-collapse border border-[#94A3B8] text-[9.5pt] text-center">
          <thead>
            <tr className="bg-[#EEF2F7]">
              <th className="border border-[#94A3B8] py-1.5 w-[20%]">구분</th>
              <th className="border border-[#94A3B8] py-1.5 w-[40%]">담당 교사 (1차 점검)</th>
              <th className="border border-[#94A3B8] py-1.5 w-[40%]">교차 점검자 (2차 확인)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th className="border border-[#94A3B8] bg-[#EEF2F7] py-3">성명 / 서명</th>
              <td className="border border-[#94A3B8] py-3">
                {config.reviewerName || '담당 교사'} &nbsp;&nbsp; (인)
              </td>
              <td className="border border-[#94A3B8] py-3">
                {config.peerReviewerName || '________________'} &nbsp;&nbsp; (인)
              </td>
            </tr>
            <tr>
              <th className="border border-[#94A3B8] bg-[#EEF2F7] py-2">확인 일자</th>
              <td className="border border-[#94A3B8] py-2">{today}</td>
              <td className="border border-[#94A3B8] py-2">20&nbsp;&nbsp;&nbsp;.&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;.&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;.</td>
            </tr>
          </tbody>
        </table>
      </section>
    </article>
  );
}
