import type {
  LocalRosterMap,
  SentenceOverlap,
  StudentRecordRow,
} from '../../types/neisAudit';
import type { RawImportedStudentRow } from './localAnonymizer';
import { compareTwoStudentTexts } from './similarityMatrix';

export interface CrossSectionOverlapItem {
  anonId: string;
  matchedBy: 'STUDENT_ID' | 'NAME' | 'INDEX';
  overallScore: number;
  overlappingSentences: SentenceOverlap[];
  currentSectionText: string;
  otherSectionText: string;
}

export interface CrossSectionComparisonSummary {
  otherLabel: string;
  matchedStudents: number;
  flaggedItems: CrossSectionOverlapItem[];
}

/**
 * 동일 학급/학생의 서로 다른 생기부 영역(예: 교과 세특 vs 동아리·진로·자율·행발) 간
 * 내용 이중 기재(중복 서술)를 100% 브라우저 로컬에서 탐지합니다.
 */
export function compareCrossSectionRecords(
  currentRecords: StudentRecordRow[],
  currentRosterMap: LocalRosterMap,
  otherRows: RawImportedStudentRow[],
  otherLabel: string
): CrossSectionComparisonSummary {
  const byStudentId = new Map<string, RawImportedStudentRow>();
  const byName = new Map<string, RawImportedStudentRow>();

  otherRows.forEach((row) => {
    const sid = (row.studentId ?? '').trim();
    const name = (row.studentName ?? '').trim();
    if (sid) byStudentId.set(sid, row);
    if (name) byName.set(name, row);
  });

  let matchedStudents = 0;
  const flaggedItems: CrossSectionOverlapItem[] = [];

  for (const rec of currentRecords) {
    const roster = currentRosterMap[rec.anonId];
    let otherRow: RawImportedStudentRow | undefined;
    let matchedBy: CrossSectionOverlapItem['matchedBy'] = 'INDEX';

    if (roster?.studentId && byStudentId.has(roster.studentId)) {
      otherRow = byStudentId.get(roster.studentId);
      matchedBy = 'STUDENT_ID';
    } else if (roster?.studentName && byName.has(roster.studentName)) {
      otherRow = byName.get(roster.studentName);
      matchedBy = 'NAME';
    } else if (otherRows[rec.index]) {
      otherRow = otherRows[rec.index];
      matchedBy = 'INDEX';
    }

    if (!otherRow || !otherRow.draftText.trim()) continue;
    matchedStudents += 1;

    const cmp = compareTwoStudentTexts(
      rec.anonId,
      rec.editedText,
      `${rec.anonId}_타영역`,
      otherRow.draftText,
      { overallThreshold: 0.45, sentenceThreshold: 0.72, minSentenceLength: 16 }
    );

    if (cmp.isFlagged) {
      flaggedItems.push({
        anonId: rec.anonId,
        matchedBy,
        overallScore: cmp.overallScore,
        overlappingSentences: cmp.overlappingSentences,
        currentSectionText: rec.editedText,
        otherSectionText: otherRow.draftText,
      });
    }
  }

  flaggedItems.sort(
    (a, b) =>
      b.overlappingSentences.length - a.overlappingSentences.length ||
      b.overallScore - a.overallScore
  );

  return {
    otherLabel,
    matchedStudents,
    flaggedItems,
  };
}
