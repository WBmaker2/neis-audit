import type { RawImportedStudentRow } from '../services/local/localAnonymizer';

/**
 * 초등학교 5학년 교과학습발달상황/행발 검증 샘플 (10명)
 * - 유연 어미(정중체 일관 vs 혼용), 사설 학습지(구몬), 단원평가 95점, 행발 단점 단독 기재, 복붙 쌍 포함
 */
export const SAMPLE_ELEMENTARY_10: RawImportedStudentRow[] = [
  {
    grade: '5',
    className: '2',
    studentNumber: '1',
    studentId: '50201',
    studentName: '김하늘',
    draftText:
      '분수의 덧셈과 뺄셈 단원에서 통분의 원리를 그림으로 정확하게 설명합니다. 모둠 협력 활동에서 친구들의 의견을 경청하며 따뜻한 배려심을 보여줍니다.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '2',
    studentId: '50202',
    studentName: '박지우',
    draftText:
      '방과후 구몬 학습지로 연산 연습을 꾸준히 해 단원평가에서 95점을 받았습니다. 수업 중 풀이 과정을 친구들에게 적극적으로 설명합니다.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '3',
    studentId: '50203',
    studentName: '이서준',
    draftText:
      '과학 실험 시간에 간이 정수기를 정교하게 설계합니다. 모둠 발표에서 역할 분담을 스스로 조정함. 실험 결과를 표로 깔끔하게 정리합니다.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '4',
    studentId: '50204',
    studentName: '최유나',
    draftText:
      '수업 시간 중 다소 산만하며 준비물과 과제 제출이 미흡함. 친구들과 모둠 활동을 할 때 갈등이 종종 발생함.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '5',
    studentId: '50205',
    studentName: '정민호',
    draftText:
      '초기에는 발표에 다소 소극적이었으나 교사의 격려와 모둠 연습을 통해 점차 자신감을 얻어 또박또박 의견을 발표하는 긍정적 성장을 보임.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '6',
    studentId: '50206',
    studentName: '한소율',
    draftText:
      '우리 고장의 문화유산을 조사하여 소개 카드를 만들고 친구들 앞에서 생생하게 발표함. 자료 조사 과정에서 핵심 정보를 스스로 선별하는 역활을 훌륭히 해냄.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '7',
    studentId: '50207',
    studentName: '강도윤',
    draftText:
      '우리 고장의 문화유산을 조사하여 소개 카드를 만들고 친구들 앞에서 생생하게 발표함. 그림과 지도를 정성스럽게 배치하여 시각적 완성도를 높임.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '8',
    studentId: '50208',
    studentName: '윤채원',
    draftText:
      '독서 후 인상 깊은 장면을 연극 대본으로 각색하여 모둠 친구들과 즐겁게 표현합니다. 등장인물의 감정을 섬세하게 이해하고 공감하는 태도가 돋보입니다.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '9',
    studentId: '50209',
    studentName: '오현우',
    draftText:
      '체육 시간 피구와 줄넘기 활동에서 규칙을 잘 지키고 패배한 친구를 위로하는 스포츠맨십을 발휘함. 매일 아침 운동 습관을 실천하며 기초 체력을 기름.',
  },
  {
    grade: '5',
    className: '2',
    studentNumber: '10',
    studentId: '50210',
    studentName: '신예린',
    draftText:
      '환경 보호 캠페인 포스터를 제작해 학급 분리배출 실천을 이끎. 평소 정리 정돈을 깨끗히 실천하며 학급 공동체 활동에 솔선수범함.',
  },
];

/**
 * 중학교 2학년 교과 세특 · 자유학기 검증 샘플 (10명, 2개 반 혼합)
 * - 특목고 입시 대비, 외부 경시대회, 단골 맞춤법(최대값/역활), 복붙 쌍, 다학급(1반/2반) 포함
 */
export const SAMPLE_MIDDLE_10: RawImportedStudentRow[] = [
  {
    grade: '2',
    className: '1',
    studentNumber: '1',
    studentId: '20101',
    studentName: '김도현',
    draftText:
      '일차함수의 기울기와 절편의 의미를 실생활 요금제 비교 문제에 적용해 분석함. 함수값과 최대값을 그래프에서 정확히 찾아내어 모둠원들에게 설명함.',
  },
  {
    grade: '2',
    className: '1',
    studentNumber: '2',
    studentId: '20102',
    studentName: '이수빈',
    draftText:
      '과학고 진학 대비를 목표로 심화 물리 문제집을 꾸준히 풀이하고 전국 수학 경시대회에 참가해 우수한 성과를 거둠.',
  },
  {
    grade: '2',
    className: '1',
    studentNumber: '3',
    studentId: '20103',
    studentName: '박시우',
    draftText:
      '자유학기 진로 탐색 프로젝트에서 친환경 건축 모형을 제작했다. 팀장 역활을 맡아 일정과 자료 조사를 체계적으로 관리했다.',
  },
  {
    grade: '2',
    className: '1',
    studentNumber: '4',
    studentId: '20104',
    studentName: '정하은',
    draftText:
      '확률 단원에서 일상 속 공정성 문제를 주제로 모둠 설문을 설계하고 결과를 원그래프로 시각화하여 발표함. 표본 크기 변화에 따른 상대도수의 수렴 경향을 직접 검증함.',
  },
  {
    grade: '2',
    className: '1',
    studentNumber: '5',
    studentId: '20105',
    studentName: '최준혁',
    draftText:
      '기후변화 대응 방안을 주제로 모둠 탐구 보고서를 작성하고 발표 활동을 수행함. 교내 에너지 절약 실천 방안을 데이터로 근거를 들어 제안함.',
  },
  {
    grade: '2',
    className: '2',
    studentNumber: '1',
    studentId: '20201',
    studentName: '강서윤',
    draftText:
      '기후변화 대응 방안을 주제로 모둠 탐구 보고서를 작성하고 발표 활동을 수행함. 플라스틱 사용량 감축 캠페인 포스터와 발표 자료를 직접 제작함.',
  },
  {
    grade: '2',
    className: '2',
    studentNumber: '2',
    studentId: '20202',
    studentName: '윤지호',
    draftText:
      '구글 스프레드시트로 학교 급식 잔반량 데이터를 정리하고 평균과 중앙값의 차이를 비교 분석함. 데이터 기반 문제 해결 역량이 돋보임.',
  },
  {
    grade: '2',
    className: '2',
    studentNumber: '3',
    studentId: '20203',
    studentName: '임지민',
    draftText:
      '역사 신문 만들기 활동에서 근대 개항기 사회 변화를 다양한 사료와 함께 비교 서술함. 당시 민중의 시각을 균형 있게 담아내어 급우들의 공감을 얻음.',
  },
  {
    grade: '2',
    className: '2',
    studentNumber: '4',
    studentId: '20204',
    studentName: '송민재',
    draftText:
      '중간고사에서 98점을 받을 정도로 개념 이해가 빠르며, 오답 노트를 스스로 정리해 취약 유형을 보완하는 자기주도적 학습 태도를 보임.',
  },
  {
    grade: '2',
    className: '2',
    studentNumber: '5',
    studentId: '20205',
    studentName: '조은서',
    draftText:
      '영어 연극 대본 작성 활동에서 등장인물의 성격에 맞는 자연스러운 대화 표현을 구성함. 발음과 억양을 꾸준히 연습해 자신감 있게 무대를 완주함.',
  },
];
