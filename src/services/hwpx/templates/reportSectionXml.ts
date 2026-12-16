import { SCHOOL_LEVEL_LABELS } from '../../../constants/neisPresets';
import { AI_CATEGORY_LABELS } from '../../../constants/forbiddenDictionary';
import type {
  AiAuditFinding,
  AuditConfig,
  DismissedFinding,
  LocalAuditFlags,
  PeerReviewComment,
  QualityStatsReport,
  SimilarityPair,
  StudentRecordRow,
} from '../../../types/neisAudit';
import { makeFindingKey } from '../../local/forbiddenRuleEngine';
import { escapeXml } from '../xmlEscape';

export interface AuditReportHwpxInput {
  config: AuditConfig;
  records: StudentRecordRow[];
  localFlagsByAnonId: Record<string, LocalAuditFlags>;
  aiFindingsByAnonId: Record<string, AiAuditFinding[]>;
  similarityPairs: SimilarityPair[];
  qualityStats: QualityStatsReport | null;
  dismissedFindings?: DismissedFinding[];
  peerCommentsByAnonId?: Record<string, PeerReviewComment>;
  generatedAtIso: string;
}

interface TableCellSpec {
  text: string;
  width: number;
  charPrId?: number;
  paraPrId?: number;
  borderFillId?: number;
}

const CONTENT_WIDTH = 48190; // A4 (59528) - left(5669) - right(5669)

function makeParagraph(text: string, paraPrId = 0, charPrId = 0, id = 0): string {
  return `  <hp:p id="${id}" paraPrIDRef="${paraPrId}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="${charPrId}"><hp:t>${escapeXml(text)}</hp:t></hp:run>
  </hp:p>`;
}

function makeTable(tableId: number, rows: TableCellSpec[][]): string {
  const rowCnt = rows.length;
  const colCnt = rows[0]?.length ?? 1;

  const trXml = rows
    .map((cells, rIdx) => {
      const tcXml = cells
        .map((cell, cIdx) => {
          const borderFillId = cell.borderFillId ?? 2;
          const paraPrId = cell.paraPrId ?? 0;
          const charPrId = cell.charPrId ?? 0;
          return `        <hp:tc name="" header="${rIdx === 0 ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${borderFillId}">
          <hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">
            <hp:p id="0" paraPrIDRef="${paraPrId}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
              <hp:run charPrIDRef="${charPrId}"><hp:t>${escapeXml(cell.text)}</hp:t></hp:run>
            </hp:p>
          </hp:subList>
          <hp:cellAddr colAddr="${cIdx}" rowAddr="${rIdx}"/>
          <hp:cellSpan colSpan="1" rowSpan="1"/>
          <hp:cellSz width="${cell.width}" height="2400"/>
          <hp:cellMargin left="425" right="425" top="283" bottom="283"/>
        </hp:tc>`;
        })
        .join('\n');

      return `      <hp:tr>\n${tcXml}\n      </hp:tr>`;
    })
    .join('\n');

  return `  <hp:p id="${tableId}" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="0">
      <hp:tbl id="${tableId}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCnt}" colCnt="${colCnt}" cellSpacing="0" borderFillIDRef="2" noAdjust="0">
        <hp:sz width="${CONTENT_WIDTH}" widthRelTo="ABSOLUTE" height="${rowCnt * 2400}" heightRelTo="ABSOLUTE" protect="0"/>
        <hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>
        <hp:outMargin left="0" right="0" top="140" bottom="220"/>
        <hp:inMargin left="425" right="425" top="283" bottom="283"/>
${trXml}
      </hp:tbl>
      <hp:t/>
    </hp:run>
  </hp:p>`;
}

/**
 * 교내 교차점검 증빙용 '학교생활기록부 자체 점검 결과서' section0.xml 생성
 * - A4 공문 여백: left/right=5669, top/bottom=4252 HWPUNIT
 * - 익명 번호(학생 01 등)만 사용하여 Zero-PII 준수
 * - 예외 승인(Allowlist) 증빙 표, 맞춤법·품질 휴리스틱 통계, 교차점검자 코멘트·서명란 포함
 */
export function buildReportSectionXml(input: AuditReportHwpxInput): string {
  const {
    config,
    records,
    localFlagsByAnonId,
    aiFindingsByAnonId,
    similarityPairs,
    qualityStats,
    dismissedFindings = [],
    peerCommentsByAnonId = {},
    generatedAtIso,
  } = input;

  const dismissedSet = new Set(dismissedFindings.map((d) => d.findingKey));
  const dateFormatted = generatedAtIso.slice(0, 16).replace('T', ' ');
  const schoolLabel = SCHOOL_LEVEL_LABELS[config.schoolLevel];

  const countCategory = (
    predicate: (rec: StudentRecordRow) => number
  ): { detected: number; resolved: number; remaining: number } => {
    let detected = 0;
    let resolved = 0;
    for (const rec of records) {
      const cnt = predicate(rec);
      if (cnt > 0) {
        detected += cnt;
        if (rec.resolved) resolved += cnt;
      }
    }
    return { detected, resolved, remaining: Math.max(0, detected - resolved) };
  };

  const forbiddenStat = countCategory((r) =>
    (localFlagsByAnonId[r.anonId]?.regexMatches ?? []).filter(
      (m) => !dismissedSet.has(makeFindingKey(r.anonId, 'REGEX', m.matchedText))
    ).length
  );
  const contextStat = countCategory((r) =>
    (aiFindingsByAnonId[r.anonId] ?? []).filter(
      (f) => !dismissedSet.has(makeFindingKey(r.anonId, 'AI', f.quote))
    ).length
  );
  const overByteStat = countCategory((r) =>
    (localFlagsByAnonId[r.anonId]?.overByteAmount ?? 0) > 0 ? 1 : 0
  );
  const endingFormatStat = countCategory((r) => {
    const f = localFlagsByAnonId[r.anonId];
    return (f?.endingViolations.length ?? 0) + (f?.specialCharIssues.length ?? 0);
  });
  const typoQualityStat = countCategory((r) => {
    const f = localFlagsByAnonId[r.anonId];
    const tCnt = (f?.typoIssues ?? []).filter(
      (t) => !dismissedSet.has(makeFindingKey(r.anonId, 'TYPO', t.matchedText))
    ).length;
    const qCnt = (f?.qualityIssues ?? []).filter(
      (q) => !dismissedSet.has(makeFindingKey(r.anonId, 'QUALITY', q.kind))
    ).length;
    return tCnt + qCnt;
  });

  const resolvedMap = new Map(records.map((r) => [r.anonId, r.resolved]));
  const simDetected = similarityPairs.length;
  const simResolved = similarityPairs.filter(
    (p) => resolvedMap.get(p.anonIdA) && resolvedMap.get(p.anonIdB)
  ).length;
  const simRemaining = Math.max(0, simDetected - simResolved);

  const totalResolvedStudents = records.filter((r) => r.resolved).length;
  const totalBytesSum = records.reduce((acc, r) => acc + r.byteCount, 0);
  const avgBytes = records.length > 0 ? Math.round(totalBytesSum / records.length) : 0;
  const avgUtilPct =
    config.maxBytes > 0 ? ((avgBytes / config.maxBytes) * 100).toFixed(1) : '0.0';

  // 1. 점검 개요 표
  const overviewTable = makeTable(101, [
    [
      { text: '점검 일시', width: 9600, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: dateFormatted, width: 14495, charPrId: 0, paraPrId: 0, borderFillId: 2 },
      { text: '학교급 · 점검 영역', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `${schoolLabel} / ${config.sectionName} (${
          config.endingPolicy === 'FLEXIBLE' ? '유연 어미' : '명사형 어미'
        })`,
        width: 14095,
        charPrId: 0,
        paraPrId: 0,
        borderFillId: 2,
      },
    ],
    [
      { text: '점검 대상 / 제목', width: 9600, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `${config.subjectOrTitle || '생기부 초안'} (총 ${records.length}명)`,
        width: 14495,
        charPrId: 0,
        paraPrId: 0,
        borderFillId: 2,
      },
      { text: '바이트 상한 / 평균', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `${config.maxBytes.toLocaleString()}B (평균 ${avgBytes.toLocaleString()}B, ${avgUtilPct}%)`,
        width: 14095,
        charPrId: 0,
        paraPrId: 0,
        borderFillId: 2,
      },
    ],
    [
      { text: '점검 완료 / 예외승인', width: 9600, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `${totalResolvedStudents}/${records.length}명 완료 · 예외 승인 ${dismissedFindings.length}건`,
        width: 14495,
        charPrId: totalResolvedStudents === records.length ? 7 : 0,
        paraPrId: 0,
        borderFillId: 2,
      },
      { text: '점검자 / 교차점검자', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `${config.reviewerName || '담당 교사'} / ${config.peerReviewerName || '미지정'}`,
        width: 14095,
        charPrId: 0,
        paraPrId: 0,
        borderFillId: 2,
      },
    ],
  ]);

  // 2. 유형별 적발 및 보완 조치 요약 표
  const summaryRows: TableCellSpec[][] = [
    [
      { text: '점검 유형', width: 18190, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '적발 건수', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '조치 완료', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '잔여(미조치)', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
    ],
    makeStatRow('1차 기재 금지어 (어학·교외상·대학명·석차·특허 등)', forbiddenStat, '건'),
    makeStatRow('AI 문맥 유의 표현 (부모지위·사교육·부정단정·비문)', contextStat, '건'),
    makeStatRow(`NEIS 바이트 초과 (${config.maxBytes.toLocaleString()}B 초과)`, overByteStat, '명'),
    makeStatRow('학생 간 문장 중복·유사 의심 쌍 (20자+ / 80%+)', {
      detected: simDetected,
      resolved: simResolved,
      remaining: simRemaining,
    }, '쌍'),
    makeStatRow('명사형 어미 혼용 및 특수문자·형식 오류', endingFormatStat, '건'),
    makeStatRow('맞춤법·단골 오타 및 분량·문체 품질 유의', typoQualityStat, '건'),
  ];
  const summaryTable = makeTable(102, summaryRows);

  // 2-1. 바이트 활용 구간 분포 표 (학업성적관리위원회 분량 균형 증빙용)
  let overLimitBucket = 0;
  let nearLimitBucket = 0;
  let balancedBucket = 0;
  let shortBucket = 0;
  for (const rec of records) {
    const ratio = config.maxBytes > 0 ? rec.byteCount / config.maxBytes : 0;
    if (rec.byteCount > config.maxBytes) overLimitBucket += 1;
    else if (ratio >= 0.9) nearLimitBucket += 1;
    else if (ratio >= 0.5) balancedBucket += 1;
    else shortBucket += 1;
  }
  const totalCntSafe = Math.max(1, records.length);
  const byteDistTable = makeTable(106, [
    [
      { text: '바이트 활용 구간', width: 18190, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '해당 학생 수', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '비율', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '점검 권고', width: 10000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
    ],
    [
      { text: `상한 초과 (>${config.maxBytes.toLocaleString()}B)`, width: 18190, charPrId: 0, paraPrId: 0, borderFillId: 2 },
      { text: `${overLimitBucket}명`, width: 10000, charPrId: overLimitBucket > 0 ? 4 : 7, paraPrId: 1, borderFillId: 2 },
      { text: `${((overLimitBucket / totalCntSafe) * 100).toFixed(1)}%`, width: 10000, charPrId: 0, paraPrId: 1, borderFillId: 2 },
      { text: overLimitBucket > 0 ? '필수 압축' : '이상 없음', width: 10000, charPrId: overLimitBucket > 0 ? 4 : 7, paraPrId: 1, borderFillId: 2 },
    ],
    [
      { text: '상한 임박 (90% ~ 100%)', width: 18190, charPrId: 0, paraPrId: 0, borderFillId: 2 },
      { text: `${nearLimitBucket}명`, width: 10000, charPrId: 0, paraPrId: 1, borderFillId: 2 },
      { text: `${((nearLimitBucket / totalCntSafe) * 100).toFixed(1)}%`, width: 10000, charPrId: 0, paraPrId: 1, borderFillId: 2 },
      { text: '입력 가능', width: 10000, charPrId: 7, paraPrId: 1, borderFillId: 2 },
    ],
    [
      { text: '적정 분량 (50% ~ 89%)', width: 18190, charPrId: 0, paraPrId: 0, borderFillId: 2 },
      { text: `${balancedBucket}명`, width: 10000, charPrId: 0, paraPrId: 1, borderFillId: 2 },
      { text: `${((balancedBucket / totalCntSafe) * 100).toFixed(1)}%`, width: 10000, charPrId: 0, paraPrId: 1, borderFillId: 2 },
      { text: '적정', width: 10000, charPrId: 7, paraPrId: 1, borderFillId: 2 },
    ],
    [
      { text: '분량 과소 (50% 미만)', width: 18190, charPrId: 0, paraPrId: 0, borderFillId: 2 },
      { text: `${shortBucket}명`, width: 10000, charPrId: shortBucket > 0 ? 5 : 0, paraPrId: 1, borderFillId: 2 },
      { text: `${((shortBucket / totalCntSafe) * 100).toFixed(1)}%`, width: 10000, charPrId: 0, paraPrId: 1, borderFillId: 2 },
      { text: shortBucket > 0 ? '관찰 보강 검토' : '양호', width: 10000, charPrId: 0, paraPrId: 1, borderFillId: 2 },
    ],
  ]);

  // 3. 주요 보완·확인 사례 표 (익명 번호 기준, 최대 20건)
  const caseRows: TableCellSpec[][] = [
    [
      { text: '익명 번호', width: 6500, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '바이트', width: 6000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '주요 점검 항목 · 교차점검 의견', width: 28690, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '처리 상태', width: 7000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
    ],
  ];

  for (const rec of records) {
    if (caseRows.length > 21) break;
    const lf = localFlagsByAnonId[rec.anonId];
    const af = aiFindingsByAnonId[rec.anonId] ?? [];
    const peerNote = peerCommentsByAnonId[rec.anonId];
    const notes: string[] = [];

    const activeRegex = (lf?.regexMatches ?? []).filter(
      (m) => !dismissedSet.has(makeFindingKey(rec.anonId, 'REGEX', m.matchedText))
    );
    if (activeRegex.length > 0) {
      notes.push(
        `[금지어] ${activeRegex.map((m) => `${m.categoryLabel}("${m.matchedText}")`).join(', ')}`
      );
    }
    if (lf && lf.overByteAmount > 0) {
      notes.push(`[바이트초과] +${lf.overByteAmount}B 초과`);
    }
    const activeAi = af.filter(
      (f) => !dismissedSet.has(makeFindingKey(rec.anonId, 'AI', f.quote))
    );
    if (activeAi.length > 0) {
      notes.push(
        `[AI문맥] ${activeAi
          .slice(0, 2)
          .map((f) => `${AI_CATEGORY_LABELS[f.category] ?? f.category}("${f.quote.slice(0, 22)}")`)
          .join(', ')}`
      );
    }
    if (lf && lf.endingViolations.length > 0) {
      notes.push(`[어미오류] ${lf.endingViolations.length}건`);
    }
    if (lf && lf.typoIssues.length > 0) {
      notes.push(
        `[오타] ${lf.typoIssues
          .slice(0, 2)
          .map((t) => `${t.matchedText}→${t.suggestion}`)
          .join(', ')}`
      );
    }
    if (peerNote && peerNote.note.trim()) {
      notes.push(`[교차점검 의견] ${peerNote.note.trim()}`);
    }
    if (rec.editedText !== rec.originalText && notes.length === 0) {
      notes.push('초안 교정 완료 (위반 사항 해소)');
    }

    if (notes.length === 0) continue;

    caseRows.push([
      { text: rec.anonId, width: 6500, charPrId: 3, paraPrId: 1, borderFillId: 2 },
      {
        text: `${rec.byteCount.toLocaleString()}B`,
        width: 6000,
        charPrId: lf && lf.overByteAmount > 0 ? 4 : 0,
        paraPrId: 1,
        borderFillId: lf && lf.overByteAmount > 0 ? 4 : 2,
      },
      { text: notes.join(' / '), width: 28690, charPrId: 0, paraPrId: 0, borderFillId: 2 },
      {
        text: rec.resolved ? '조치 완료' : '보완 필요',
        width: 7000,
        charPrId: rec.resolved ? 7 : 5,
        paraPrId: 1,
        borderFillId: rec.resolved ? 5 : 2,
      },
    ]);
  }

  if (caseRows.length === 1) {
    caseRows.push([
      { text: '전체', width: 6500, charPrId: 3, paraPrId: 1, borderFillId: 5 },
      { text: `${avgBytes}B`, width: 6000, charPrId: 0, paraPrId: 1, borderFillId: 5 },
      {
        text: '기재 금지어·바이트 초과·어미 오류 등 주요 특이사항이 발견되지 않음.',
        width: 28690,
        charPrId: 7,
        paraPrId: 0,
        borderFillId: 5,
      },
      { text: '양호', width: 7000, charPrId: 7, paraPrId: 1, borderFillId: 5 },
    ]);
  }

  const casesTable = makeTable(103, caseRows);

  // 유사 쌍 요약 문단
  const similarityParagraphs =
    similarityPairs.length > 0
      ? similarityPairs
          .slice(0, 8)
          .map((pair, idx) =>
            makeParagraph(
              `  - [중복 의심 ${idx + 1}] ${pair.anonIdA} ↔ ${pair.anonIdB} (전체 유사도 ${Math.round(
                pair.overallScore * 100
              )}% / 중복 문장 ${pair.overlappingSentences.length}건)`,
              0,
              0,
              200 + idx
            )
          )
          .join('\n')
      : makeParagraph('  - 20자 이상 80% 유사 반복 문장 또는 65% 이상 전체 유사 쌍 없음.', 0, 6, 200);

  let nextSectionNum = 4;

  // 예외 승인(Allowlist) 증빙 섹션 (있을 경우)
  let dismissedXml = '';
  if (dismissedFindings.length > 0) {
    const dismissedRows: TableCellSpec[][] = [
      [
        { text: '익명 번호', width: 6500, charPrId: 3, paraPrId: 1, borderFillId: 3 },
        { text: '구분', width: 9500, charPrId: 3, paraPrId: 1, borderFillId: 3 },
        { text: '대상 표현', width: 10500, charPrId: 3, paraPrId: 1, borderFillId: 3 },
        { text: '확인 후 예외 승인 사유', width: 21690, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      ],
      ...dismissedFindings.slice(0, 15).map((d) => [
        { text: d.anonId, width: 6500, charPrId: 3, paraPrId: 1, borderFillId: 2 },
        { text: d.categoryLabel, width: 9500, charPrId: 0, paraPrId: 1, borderFillId: 2 },
        { text: d.matchedText.slice(0, 30), width: 10500, charPrId: 0, paraPrId: 0, borderFillId: 2 },
        { text: d.reason, width: 21690, charPrId: 7, paraPrId: 0, borderFillId: 2 },
      ]),
    ];
    dismissedXml = [
      makeParagraph(`${nextSectionNum}. 확인 후 예외 승인(오탐 무시) 증빙 내역`, 2, 2, 230),
      makeTable(105, dismissedRows),
    ].join('\n');
    nextSectionNum += 1;
  }

  // 교차점검자 의견 및 수정 제안 증빙 표 (있을 경우)
  const activePeerEntries = Object.values(peerCommentsByAnonId).filter(
    (c) => c.approved || c.note.trim().length > 0 || Boolean(c.suggestedText?.trim())
  );
  let peerReviewXml = '';
  if (activePeerEntries.length > 0) {
    const peerRows: TableCellSpec[][] = [
      [
        { text: '익명 번호', width: 6500, charPrId: 3, paraPrId: 1, borderFillId: 3 },
        { text: '2차 확인', width: 6500, charPrId: 3, paraPrId: 1, borderFillId: 3 },
        { text: '교차점검 의견', width: 23190, charPrId: 3, paraPrId: 1, borderFillId: 3 },
        { text: '수정 제안 첨부', width: 12000, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      ],
      ...activePeerEntries.slice(0, 20).map((c) => [
        { text: c.anonId, width: 6500, charPrId: 3, paraPrId: 1, borderFillId: 2 },
        {
          text: c.approved ? '확인 완료' : '검토 중',
          width: 6500,
          charPrId: c.approved ? 7 : 5,
          paraPrId: 1,
          borderFillId: c.approved ? 5 : 2,
        },
        {
          text: c.note.trim() || '(별도 메모 없음)',
          width: 23190,
          charPrId: 0,
          paraPrId: 0,
          borderFillId: 2,
        },
        {
          text: c.suggestedText?.trim() ? '수정 문구 제안 있음' : '없음',
          width: 12000,
          charPrId: c.suggestedText?.trim() ? 3 : 6,
          paraPrId: 1,
          borderFillId: 2,
        },
      ]),
    ];
    peerReviewXml = [
      makeParagraph(`${nextSectionNum}. 동료 교차점검 의견 및 2차 확인 증빙 내역`, 2, 2, 240),
      makeTable(107, peerRows),
    ].join('\n');
    nextSectionNum += 1;
  }

  // AI 통계 검산 요약 (있을 경우)
  let aiSummaryXml = '';
  if (qualityStats) {
    aiSummaryXml = [
      makeParagraph(`${nextSectionNum}. AI 품질 통계 검산 요약 (Code Execution 기반)`, 2, 2, 250),
      makeParagraph(qualityStats.executiveSummary, 0, 0, 251),
    ].join('\n');
    nextSectionNum += 1;
  }

  // 확인 서명란 표
  const signTable = makeTable(104, [
    [
      { text: '구분', width: 9600, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '담당 교사 (1차 점검)', width: 19295, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      { text: '교차 점검자 (2차 확인)', width: 19295, charPrId: 3, paraPrId: 1, borderFillId: 3 },
    ],
    [
      { text: '성명 / 서명', width: 9600, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: `${config.reviewerName || '담당 교사'}   (인)`,
        width: 19295,
        charPrId: 0,
        paraPrId: 1,
        borderFillId: 2,
      },
      {
        text: config.peerReviewerName
          ? `${config.peerReviewerName}   (인)`
          : '                      (인)',
        width: 19295,
        charPrId: 0,
        paraPrId: 1,
        borderFillId: 2,
      },
    ],
    [
      { text: '확인 일자', width: 9600, charPrId: 3, paraPrId: 1, borderFillId: 3 },
      {
        text: dateFormatted.slice(0, 10),
        width: 19295,
        charPrId: 0,
        paraPrId: 1,
        borderFillId: 2,
      },
      { text: '20   .     .     .', width: 19295, charPrId: 0, paraPrId: 1, borderFillId: 2 },
    ],
  ]);

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hs:sec xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head">
  <hp:p id="1" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="1">
      <hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">
        <hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/>
        <hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>
        <hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>
        <hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/>
        <hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">
          <hp:margin header="2834" footer="2834" gutter="0" left="5669" right="5669" top="4252" bottom="4252"/>
        </hp:pagePr>
        <hp:footNotePr>
          <hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>
          <hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/>
          <hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/>
          <hp:numbering type="CONTINUOUS" newNum="1"/>
          <hp:placement place="EACH_COLUMN" beneathText="0"/>
        </hp:footNotePr>
        <hp:endNotePr>
          <hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>
          <hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/>
          <hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/>
          <hp:numbering type="CONTINUOUS" newNum="1"/>
          <hp:placement place="END_OF_DOCUMENT" beneathText="0"/>
        </hp:endNotePr>
        <hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER">
          <hp:offset left="1417" right="1417" top="1417" bottom="1417"/>
        </hp:pageBorderFill>
      </hp:secPr>
      <hp:t>학교생활기록부 마감 전 자체 점검 결과서</hp:t>
    </hp:run>
  </hp:p>
${makeParagraph('※ 본 문서는 개인정보 보호(Zero-PII) 원칙에 따라 학생 실명·학번을 제외하고 익명 번호 기준으로 작성되었습니다.', 1, 6, 2)}
${makeParagraph('1. 점검 개요', 2, 2, 3)}
${overviewTable}
${makeParagraph('2. 유형별 적발 및 보완 조치 현황 · 바이트 활용 분포', 2, 2, 4)}
${summaryTable}
${byteDistTable}
${makeParagraph('3. 주요 보완·확인 사례 (익명 번호 기준) 및 문장 중복 점검', 2, 2, 5)}
${casesTable}
${similarityParagraphs}
${dismissedXml}
${peerReviewXml}
${aiSummaryXml}
${makeParagraph(`${nextSectionNum}. 자체 점검 및 교차 확인`, 2, 2, 300)}
${signTable}
</hs:sec>
`;
}

function makeStatRow(
  label: string,
  stat: { detected: number; resolved: number; remaining: number },
  unit: string
): TableCellSpec[] {
  return [
    { text: label, width: 18190, charPrId: 0, paraPrId: 0, borderFillId: 2 },
    {
      text: `${stat.detected}${unit}`,
      width: 10000,
      charPrId: stat.detected > 0 ? 5 : 0,
      paraPrId: 1,
      borderFillId: 2,
    },
    {
      text: `${stat.resolved}${unit}`,
      width: 10000,
      charPrId: stat.resolved > 0 ? 7 : 0,
      paraPrId: 1,
      borderFillId: 2,
    },
    {
      text: `${stat.remaining}${unit}`,
      width: 10000,
      charPrId: stat.remaining > 0 ? 4 : 7,
      paraPrId: 1,
      borderFillId: stat.remaining > 0 ? 4 : 5,
    },
  ];
}
