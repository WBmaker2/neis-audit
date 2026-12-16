import type { ForbiddenCategory } from '../types/neisAudit';

export interface ForbiddenRuleDefinition {
  category: ForbiddenCategory;
  categoryLabel: string;
  pattern: RegExp;
  reason: string;
  policyReference: string;
}

export const FORBIDDEN_CATEGORY_LABELS: Record<ForbiddenCategory, string> = {
  LANGUAGE_TEST: '공인어학시험',
  EXTERNAL_AWARD: '교외상·교외대회',
  UNIVERSITY_BRAND: '특정 대학·기관·상호명',
  RANK_PAPER_PATENT: '석차·소논문·특허',
  SECTION_POLICY: '학교급·영역 기재요령',
  CUSTOM_RULE: '교내 커스텀 금지어',
};

export const BUILTIN_FORBIDDEN_RULES: ForbiddenRuleDefinition[] = [
  // 1. 공인어학시험
  {
    category: 'LANGUAGE_TEST',
    categoryLabel: FORBIDDEN_CATEGORY_LABELS.LANGUAGE_TEST,
    pattern:
      /\b(?:TOEIC|TOEFL|TEPS|IELTS|HSK|JLPT|JPT|OPIC|OPIc|G-?TELP|DELE|DELF|DALF|FLEX|GRE|SAT|ACT|AP\s*시험)\b|(?:토익|토플|텝스|아이엘츠|오픽|지텔프|신HSK|공인\s*어학\s*(?:시험|성적|점수))/gi,
    reason: '공인어학시험 참여 사실 및 성적은 학교생활기록부 어떠한 항목에도 기재할 수 없습니다.',
    policyReference: '교육부 생기부 기재요령 — 기재 금지 항목(공인어학시험)',
  },

  // 2. 교외상·교외대회·민간자격증·외부 영재원
  {
    category: 'EXTERNAL_AWARD',
    categoryLabel: FORBIDDEN_CATEGORY_LABELS.EXTERNAL_AWARD,
    pattern:
      /(?:올림피아드|전국\s*(?:학생\s*)?(?:대회|경시대회|글짓기|발명대회|토론대회)|(?:수학|과학|물리|화학|정보|영어)\s*경시대회|(?:장관|교육감|시장|도지사|구청장|군수|국회의원|협회장|총장)\s*상|교외\s*(?:수상|상장|대회|표창)|민간\s*자격증|사설\s*(?:대회|경시|영재원|캠프)|대학\s*부설\s*영재(?:교육)?원|외부\s*영재(?:교육)?원)/gi,
    reason: '교외 대회 참가·수상 실적, 민간자격증, 학교 밖 사설·외부 영재원 활동은 기재가 금지됩니다.',
    policyReference: '교육부 생기부 기재요령 — 교외 수상·교외 대회 및 사교육 유발 요인 금지',
  },

  // 3. 특정 대학명·기관명·상호명
  {
    category: 'UNIVERSITY_BRAND',
    categoryLabel: FORBIDDEN_CATEGORY_LABELS.UNIVERSITY_BRAND,
    pattern:
      /(?:서울대(?:학교)?|연세대(?:학교)?|고려대(?:학교)?|카이스트|포스텍|서강대(?:학교)?|성균관대(?:학교)?|한양대(?:학교)?|중앙대(?:학교)?|경희대(?:학교)?|한국외대|서울시립대|이화여대|건국대(?:학교)?|동국대(?:학교)?|홍익대(?:학교)?|부산대(?:학교)?|경북대(?:학교)?|전남대(?:학교)?|충남대(?:학교)?|인하대(?:학교)?|아주대(?:학교)?|단국대(?:학교)?|하버드|스탠퍼드|옥스퍼드|케임브리지|(?<![가-힣A-Za-z])[SYK]대(?:학교|\s*연구실|\s*교수|\s*캠프)?|\b(?:KAIST|POSTECH|UNIST|DGIST|GIST|MIT|Harvard|Stanford|SKY)\b|(?:메가스터디|대성마이맥|이투스|시대인재|청담어학원|정상어학원|대치동\s*학원|삼성전자|현대자동차|네이버|카카오|구글|애플|오픈AI|ChatGPT\s*유료|사설\s*학원))/gi,
    reason: '특정 대학명(약칭 포함)·기관명·상호명·학원명은 일반화된 명칭(예: 대학 연구진, 관련 기관, 소프트웨어 등)으로 순화해야 합니다.',
    policyReference: '교육부 생기부 기재요령 — 특정 대학·기관·상호명 기재 금지',
  },

  // 4. 석차·등급 직접 기재, 소논문, 특허, 발명품 출원
  {
    category: 'RANK_PAPER_PATENT',
    categoryLabel: FORBIDDEN_CATEGORY_LABELS.RANK_PAPER_PATENT,
    pattern:
      /(?:전교\s*\d+\s*등|반\s*\d+\s*등|학급\s*\d+\s*등|과목\s*\d+\s*등|석차\s*(?:\d+등급|\d+위|상위)?|백분위\s*\d+%?|상위\s*\d+(?:\.\d+)?%|내신\s*\d+등급|수능\s*\d+등급|모의고사\s*(?:\d+등급|\d+점|성적)|소논문|R&E\s*논문|학술지\s*(?:투고|게재)|학회지\s*(?:투고|게재)|특허\s*(?:출원|등록)|실용신안\s*(?:출원|등록)|발명품\s*출원|지식재산권\s*(?:출원|등록)|도서\s*출간|ISBN)/gi,
    reason: '석차·등급·모의고사 성적 직접 언급, 소논문·학술지 투고, 특허/지식재산권 출원·등록, 도서 출간은 기재 금지 사항입니다.',
    policyReference: '교육부 생기부 기재요령 — 소논문·특허·성적/석차 직접 기재 금지',
  },
];

/**
 * 비표준 서술어 어미(생기부 명사형 종결 어미 위반) 정규식
 */
export const NON_STANDARD_ENDING_PATTERN =
  /(?:했다|한다|하였다|합니다|했습니다|했어요|해요|이다|입니다|이었다|였다|였음에도|보였다|보인다|보입니다|드러냈다|드러낸다|드러냅니다|나타냈다|나타낸다|돋보였다|돋보인다|기대된다|기대됩니다|평가된다|판단된다|참여했다|발표했다|작성했다|제시했다|이끌었다|향상되었다|성장했다|노력했다|보여주었다|보여준다|갖추었다|이루었다|키웠다|높였다|넓혔다|느꼈다|생각한다|보여줌니다|합니닷)(?:\.)?$/;

/**
 * 표준 명사형 종결어미 판별 (한글 받침 ㅁ/음/임/함/됨/냄/짐/김/림/움/춤/룸/품/숨/둠/줌/봄/삼/담/감/남/람 등 + 마침표)
 */
export function isStandardNominalEnding(sentence: string): boolean {
  const trimmed = sentence.trim();
  if (!trimmed.endsWith('.')) return false;
  const beforeDot = trimmed.slice(0, -1).trim();
  if (!beforeDot) return false;
  if (NON_STANDARD_ENDING_PATTERN.test(trimmed)) return false;

  const lastChar = beforeDot.charAt(beforeDot.length - 1);
  const code = lastChar.charCodeAt(0);
  // 한글 완성형 음절(가~힣): 받침 인덱스 === 16 ('ㅁ' 받침)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jongseong = (code - 0xac00) % 28;
    if (jongseong === 16) {
      return true;
    }
  }
  return false;
}

/**
 * 비표준 장식 특수기호
 */
export const DECORATIVE_SYMBOL_PATTERN = /[★☆♥♡♣♠◆◇■□●○※♬♪♫☺☻→←↑↓⇒⇔]+|\^\^|ㅎㅎ+|ㅋㅋ+|ㅠㅠ+|ㅜㅜ+|!!+|\?\?+/g;

/**
 * 문맥 화이트리스트(오탐 완화 규칙):
 * 학교교육계획서에 포함된 교내 행사이거나 일반 수업용 소프트웨어 도구명인 경우
 * 즉시 CRITICAL 차단이 아니라 WARNING(교내/도구 문맥 확인 필요)으로 하향합니다.
 */
export const ALLOWLIST_CONTEXT_PATTERNS: Array<{
  pattern: RegExp;
  note: string;
}> = [
  {
    pattern: /교내\s*[가-힣A-Za-z0-9\s]{0,12}(?:올림피아드|경시대회|전국대회|대회)/g,
    note: '앞에 "교내"가 명시되어 있습니다. 학교교육계획서에 포함된 교내 행사라면 기재 가능 여부를 최종 확인 후 예외 승인할 수 있습니다.',
  },
  {
    pattern: /(?:구글|Google)\s*(?:스프레드시트|설문지|설문|문서|슬라이드|콜랩|Colab|폼|클래스룸|드라이브|어스|맵|지도)/gi,
    note: '수업용 범용 디지털 도구명("구글 스프레드시트" 등)으로 보입니다. 필요 시 "스프레드시트 도구" 등으로 순화하거나 예외 승인할 수 있습니다.',
  },
  {
    pattern: /(?:네이버)\s*(?:지도|사전|데이터랩|폼)/gi,
    note: '탐구 보조 도구명("네이버 지도/데이터랩" 등)으로 보입니다. "지도 서비스/공공 데이터"로 순화하거나 예외 승인할 수 있습니다.',
  },
];

/**
 * AI 문맥 감사 카테고리 한국어 레이블
 */
export const AI_CATEGORY_LABELS: Record<string, string> = {
  FORBIDDEN_CONTEXT: '문맥형 기재금지',
  PARENT_INFO: '부모·가족 지위 암시',
  EXTERNAL_ACTIVITY: '사교육·교외활동 우회',
  NEGATIVE_TONE: '부정 단정 표현',
  GRAMMAR: '맞춤법·비문·호응',
};
