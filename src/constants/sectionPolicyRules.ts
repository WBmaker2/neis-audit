import type { NeisSectionId, SchoolLevel } from '../types/neisAudit';

export interface SectionPolicyRule {
  id: string;
  schoolLevels: SchoolLevel[];
  sections: NeisSectionId[];
  severity: 'CRITICAL' | 'WARNING';
  pattern: RegExp;
  reason: string;
  policyReference: string;
  suggestedReplacement?: string;
}

/**
 * 초·중·고등학교 학교급 및 생기부 영역별 특화 기재요령 규칙
 * 교육부 「학교생활기록부 작성 및 관리지침」 기준을 초·중·고 동등하게 반영합니다.
 */
export const SECTION_POLICY_RULES: SectionPolicyRule[] = [
  // 1) 초·중·고 공통: 시험 점수·원점수 직접 기재 유의
  {
    id: 'score-direct-mention',
    schoolLevels: ['ELEMENTARY', 'MIDDLE', 'HIGH'],
    sections: ['SUBJECT_DETAIL', 'BEHAVIOR', 'CUSTOM'],
    severity: 'WARNING',
    pattern: /(?:지필|중간|기말|단원|수행)\s*(?:평가|고사|시험)?\s*(?:에서\s*)?\d{2,3}\s*점|\b100점\s*만점|\b\d{2,3}점을\s*(?:받|획득|기록)/gi,
    reason: '지필·단원평가 원점수나 시험 점수의 직접 기재는 지양해야 합니다. 성취기준 도달 수준과 학습 과정 중심으로 서술하세요.',
    policyReference: '초·중·고 생기부 기재요령 — 성취수준·학습과정 중심 서술',
  },

  // 2) 초등학교 특화: 방과후 외부 사설 강좌·학습지·사교육 브랜드
  {
    id: 'elem-private-workbook',
    schoolLevels: ['ELEMENTARY'],
    sections: ['SUBJECT_DETAIL', 'AUTONOMOUS', 'CLUB', 'CAREER', 'BEHAVIOR', 'CUSTOM'],
    severity: 'CRITICAL',
    pattern: /(?:구몬|눈높이|빨간펜|웅진씽크빅|재능교육|윤선생|청담어학원|폴리어학원|사설\s*학습지|방과후\s*외부\s*학원)/gi,
    reason: '초등학교 생활기록부에는 사설 학습지·어학원 등 사교육 관련 특정 브랜드나 활동을 기재할 수 없습니다.',
    policyReference: '초등학교 생기부 기재요령 — 사교육 유발 요인 기재 금지',
    suggestedReplacement: '꾸준한 자기주도 학습',
  },

  // 3) 중학교 특화: 특목고·자사고·과학고 등 상급학교 입시 준비 직접 기재
  {
    id: 'middle-highschool-entrance',
    schoolLevels: ['MIDDLE'],
    sections: ['SUBJECT_DETAIL', 'AUTONOMOUS', 'CLUB', 'CAREER', 'BEHAVIOR'],
    severity: 'WARNING',
    pattern: /(?:과학고|영재학교|외국어고|외고|국제고|자사고|자율형\s*사립고)\s*(?:진학|입시|대비|준비|합격)/gi,
    reason: '중학교 생기부에는 특정 고교 유형 입시 대비·합격 준비 내용을 직접 기재하지 않고, 진로 흥미와 탐구 역량 중심으로 서술해야 합니다.',
    policyReference: '중학교 생기부 기재요령 — 상급학교 입시 관련 기재 유의',
    suggestedReplacement: '관심 분야 진로 탐색',
  },

  // 4) 고등학교 창체 특화: 자율동아리 · 청소년단체 · 개인계획 봉사활동
  {
    id: 'high-autonomous-club',
    schoolLevels: ['HIGH'],
    sections: ['AUTONOMOUS', 'CLUB', 'CAREER', 'SUBJECT_DETAIL'],
    severity: 'CRITICAL',
    pattern: /자율\s*동아리/gi,
    reason: '고등학교에서는 정규 교육과정 내 동아리만 기재하며, 자율동아리 활동 내용은 대입 미반영 및 기재 제한 대상입니다.',
    policyReference: '고등학교 생기부 기재요령 — 창의적 체험활동(자율동아리 기재 불가)',
    suggestedReplacement: '교내 탐구 모임',
  },
  {
    id: 'high-youth-org',
    schoolLevels: ['HIGH'],
    sections: ['AUTONOMOUS', 'CLUB', 'CAREER', 'BEHAVIOR'],
    severity: 'CRITICAL',
    pattern: /(?:청소년\s*단체|걸스카우트|보이스카우트|한국스카우트|RCY|아람단|우주소년단|해양소년단)/gi,
    reason: '고등학교 생기부에서는 청소년단체활동 관련 사항을 기재할 수 없습니다.',
    policyReference: '고등학교 생기부 기재요령 — 청소년단체활동 기재 금지',
  },
  {
    id: 'high-personal-volunteer',
    schoolLevels: ['HIGH'],
    sections: ['AUTONOMOUS', 'CLUB', 'CAREER', 'BEHAVIOR'],
    severity: 'WARNING',
    pattern: /(?:개인\s*계획\s*봉사|외부\s*기관\s*봉사|주말\s*봉사\s*활동|1365\s*봉사|VMS\s*봉사)/gi,
    reason: '학교교육계획에 따라 교사가 지도한 교내 봉사활동 외의 개인 계획·외부 봉사활동 특기사항 기재 여부를 확인하세요.',
    policyReference: '고등학교 생기부 기재요령 — 봉사활동 특기사항 기재 기준',
  },

  // 5) 고등학교 세특·창체: 도서명·저자명 기재 제한 유의
  {
    id: 'high-book-title-author',
    schoolLevels: ['HIGH'],
    sections: ['SUBJECT_DETAIL', 'AUTONOMOUS', 'CLUB', 'CAREER'],
    severity: 'WARNING',
    pattern: /『[^』]{2,40}』\s*\([^)]{1,20}\s*(?:저|지음|작가)\)|저자\s*[가-힣]{2,4}/g,
    reason: '교과 세특·창체에서 도서명·저자명을 나열하기보다 독서를 통해 확장된 탐구 내용과 사고 변화 중심으로 서술하는지 확인하세요.',
    policyReference: '고등학교 생기부 기재요령 — 독서 연계 탐구 서술 유의',
  },
];

/**
 * 내장 금지어에 대한 권장 순화어 매핑 (오프라인 1클릭 순화 지원)
 */
export const BUILTIN_REPLACEMENT_SUGGESTIONS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /구글\s*스프레드시트/gi, replacement: '스프레드시트 도구' },
  { pattern: /구글\s*설문지?/gi, replacement: '온라인 설문 도구' },
  { pattern: /구글\s*문서/gi, replacement: '클라우드 문서 도구' },
  { pattern: /구글\s*슬라이드/gi, replacement: '프레젠테이션 도구' },
  { pattern: /구글\s*콜랩|Google\s*Colab/gi, replacement: '온라인 파이썬 실습 환경' },
  { pattern: /네이버\s*지도/gi, replacement: '온라인 지도 서비스' },
  { pattern: /네이버\s*데이터랩/gi, replacement: '공공 검색어 통계 도구' },
  { pattern: /ChatGPT\s*유료|오픈AI/gi, replacement: '생성형 인공지능 도구' },
  { pattern: /(?:서울대|연세대|고려대|카이스트|포스텍|서강대|성균관대|한양대)(?:학교)?/gi, replacement: '국내 대학' },
  { pattern: /[SYK]대(?:\s*연구실|\s*교수|\s*캠프)?/g, replacement: '대학 전공 체험' },
  { pattern: /소논문|R&E\s*논문/gi, replacement: '탐구 보고서' },
  { pattern: /특허\s*(?:출원|등록)|발명품\s*출원/gi, replacement: '창의적 아이디어 설계' },
  { pattern: /삼성전자|현대자동차|네이버|카카오|구글|애플/gi, replacement: '관련 산업 분야 기업' },
];

export function findBuiltinReplacement(matchedText: string): string | undefined {
  for (const item of BUILTIN_REPLACEMENT_SUGGESTIONS) {
    const regex = new RegExp(item.pattern.source, item.pattern.flags);
    if (regex.test(matchedText)) {
      return item.replacement;
    }
  }
  return undefined;
}

/**
 * 초·중·고 학교급별 AI 감사 프롬프트에 추가할 맞춤 지침
 */
export function buildSchoolLevelPromptGuidance(
  schoolLevel: SchoolLevel,
  sectionId: NeisSectionId
): string {
  const parts: string[] = [];
  if (schoolLevel === 'ELEMENTARY') {
    parts.push(
      '[초등학교 기준] 학생의 발달 특성·성장 과정·잠재력 중심 서술 여부를 확인하고, 사설 학습지/어학원 브랜드, 단원평가 원점수 직접 기재, 변화 가능성 없는 부정 단정 표현을 점검하세요.'
    );
  } else if (schoolLevel === 'MIDDLE') {
    parts.push(
      '[중학교 기준] 자유학기·교과 성취기준 도달 과정 중심 서술 여부를 확인하고, 특목고/자사고 입시 대비 직접 언급, 외부 영재원·경시대회, 시험 점수 직접 기재를 점검하세요.'
    );
  } else {
    parts.push(
      '[고등학교 기준] 대입 기재 금지·제한 항목(공인어학시험, 교외대회/상, 특정 대학·기관명, 소논문·특허·석차, 자율동아리, 청소년단체, 개인계획 봉사)을 엄격히 점검하세요.'
    );
  }

  if (sectionId === 'BEHAVIOR') {
    parts.push(
      '[행동특성 및 종합의견] 학생의 단점이나 개선이 필요한 행동을 기재한 경우 반드시 변화 가능성과 지도 노력·성장 방향이 함께 서술되었는지 확인하세요.'
    );
  }

  return parts.join('\n');
}
