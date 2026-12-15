import type { AuditConfig, NeisSectionId, SchoolLevel, SchoolLevelPreset } from '../types/neisAudit';

export const SCHOOL_LEVEL_LABELS: Record<SchoolLevel, string> = {
  ELEMENTARY: '초등학교',
  MIDDLE: '중학교',
  HIGH: '고등학교',
};

export const NEIS_SECTION_PRESETS: SchoolLevelPreset[] = [
  {
    id: 'SUBJECT_DETAIL',
    label: '교과 세부능력 및 특기사항 (세특)',
    shortLabel: '교과 세특',
    description: '과목별 성취기준 도달 수준과 학습 과정 관찰 기록 (한글 약 500자)',
    maxBytesByLevel: {
      ELEMENTARY: 1500,
      MIDDLE: 1500,
      HIGH: 1500,
    },
  },
  {
    id: 'AUTONOMOUS',
    label: '자율·자치활동 특기사항',
    shortLabel: '자율·자치',
    description: '학급·학교 단위 자율·자치활동 참여 과정과 성장 기록',
    maxBytesByLevel: {
      ELEMENTARY: 1500,
      MIDDLE: 1500,
      HIGH: 1500,
    },
  },
  {
    id: 'CLUB',
    label: '동아리활동 특기사항',
    shortLabel: '동아리',
    description: '정규 동아리활동 내 역할·탐구·협력 과정 기록',
    maxBytesByLevel: {
      ELEMENTARY: 1500,
      MIDDLE: 1500,
      HIGH: 1500,
    },
  },
  {
    id: 'CAREER',
    label: '진로활동 특기사항',
    shortLabel: '진로활동',
    description: '고등학교 2,100B / 초·중학교 1,500B 기준 적용',
    maxBytesByLevel: {
      ELEMENTARY: 1500,
      MIDDLE: 1500,
      HIGH: 2100,
    },
  },
  {
    id: 'BEHAVIOR',
    label: '행동특성 및 종합의견 (행발)',
    shortLabel: '행발',
    description: '학년말 담임교사 종합 관찰 의견 (잠재력·변화 가능성 중심)',
    maxBytesByLevel: {
      ELEMENTARY: 1500,
      MIDDLE: 1500,
      HIGH: 1500,
    },
  },
  {
    id: 'CUSTOM',
    label: '사용자 지정 (초등 교과학습·독서 등)',
    shortLabel: '사용자 지정',
    description: '학교별 자체 안내 바이트 상한을 직접 입력',
    maxBytesByLevel: {
      ELEMENTARY: 1000,
      MIDDLE: 1500,
      HIGH: 1500,
    },
  },
];

export function getPresetMaxBytes(sectionId: NeisSectionId, schoolLevel: SchoolLevel): number {
  const found = NEIS_SECTION_PRESETS.find((preset) => preset.id === sectionId);
  if (!found) return 1500;
  return found.maxBytesByLevel[schoolLevel];
}

export function getPresetLabel(sectionId: NeisSectionId): string {
  const found = NEIS_SECTION_PRESETS.find((preset) => preset.id === sectionId);
  return found ? found.label : '교과 세부능력 및 특기사항 (세특)';
}

export const DEFAULT_AUDIT_CONFIG: AuditConfig = {
  schoolLevel: 'HIGH',
  sectionId: 'SUBJECT_DETAIL',
  sectionName: '교과 세부능력 및 특기사항 (세특)',
  maxBytes: 1500,
  subjectOrTitle: '2학기 수학Ⅰ 세특 초안 점검',
  reviewerName: '담당 교사',
};
