import type { TypoIssue } from '../types/neisAudit';

export interface KoreanTypoRule {
  id: string;
  pattern: RegExp;
  suggestion: string;
  autoFix: boolean;
  reason: string;
}

/**
 * 초·중·고 생기부 작성 현장에서 자주 발생하는 단골 맞춤법·어휘 오타 사전 (로컬 즉시 탐지)
 */
export const KOREAN_TYPO_RULES: KoreanTypoRule[] = [
  { id: 'typo-yeokhal', pattern: /역활/g, suggestion: '역할', autoFix: true, reason: '"역활"은 "역할"의 잘못된 표기입니다.' },
  { id: 'typo-geumse', pattern: /금새/g, suggestion: '금세', autoFix: true, reason: '"금시에"의 준말은 "금세"가 맞습니다.' },
  { id: 'typo-myeochil', pattern: /몇일/g, suggestion: '며칠', autoFix: true, reason: '"몇일"은 표준어 "며칠"로 적어야 합니다.' },
  { id: 'typo-oraenman', pattern: /오랫만/g, suggestion: '오랜만', autoFix: true, reason: '"오래간만"의 준말은 "오랜만"입니다.' },
  { id: 'typo-eoieop', pattern: /어의없/g, suggestion: '어이없', autoFix: true, reason: '"어의없다"는 "어이없다"의 잘못된 표기입니다.' },
  { id: 'typo-munan', pattern: /문안하/g, suggestion: '무난하', autoFix: true, reason: '별다른 어려움이 없다는 뜻은 "무난하다"가 맞습니다.' },
  { id: 'typo-seollem', pattern: /설레임/g, suggestion: '설렘', autoFix: true, reason: '기본형이 "설레다"이므로 명사형은 "설렘"이 맞습니다.' },
  { id: 'typo-hihan', pattern: /희안하/g, suggestion: '희한하', autoFix: true, reason: '"희안하다"는 "희한하다"의 잘못된 표기입니다.' },
  { id: 'typo-wenji', pattern: /웬지/g, suggestion: '왠지', autoFix: true, reason: '"왜인지"의 준말은 "왠지"입니다.' },
  { id: 'typo-eotteohae', pattern: /어떻해/g, suggestion: '어떻게', autoFix: true, reason: '"어떻게 해"의 준말은 "어떡해", 부사는 "어떻게"입니다.' },
  { id: 'typo-dwaeyo', pattern: /되요(?=[.\s]|$)/g, suggestion: '돼요', autoFix: true, reason: '"되어요"의 준말은 "돼요"입니다(생기부는 "~됨." 권장).' },
  { id: 'typo-andwae', pattern: /안되(?=[.\s,!]|$)/g, suggestion: '안 돼', autoFix: false, reason: '서술어 끝 "안 되"는 "안 돼(안 되어)"로 표기해야 합니다.' },
  { id: 'typo-hallyeogo', pattern: /할려고/g, suggestion: '하려고', autoFix: true, reason: '"-ㄹ려고"는 비표준이며 "하려고"가 맞습니다.' },
  { id: 'typo-galryeogo', pattern: /갈려고/g, suggestion: '가려고', autoFix: true, reason: '"갈려고"는 "가려고"가 표준어입니다.' },
  { id: 'typo-iljjigi', pattern: /일찍히/g, suggestion: '일찍이', autoFix: true, reason: '"일찍히"는 "일찍이"가 맞습니다.' },
  { id: 'typo-kkaekkeusi', pattern: /깨끗히/g, suggestion: '깨끗이', autoFix: true, reason: 'ㅅ받침 뒤에는 "-이"가 붙어 "깨끗이"가 맞습니다.' },
  { id: 'typo-ttatteusi', pattern: /따뜻히/g, suggestion: '따뜻이', autoFix: true, reason: 'ㅅ받침 뒤에는 "-이"가 붙어 "따뜻이"가 맞습니다.' },
  { id: 'typo-naneun', pattern: /낳은\s*결과/g, suggestion: '나은 결과', autoFix: false, reason: '비교 우위("더 좋은")는 "나은 결과", 산출은 "낳은 결과"로 구분하세요.' },
  { id: 'typo-baraem', pattern: /바램(?=[을이은는도.\s]|$)/g, suggestion: '바람', autoFix: true, reason: '소망을 뜻하는 명사형은 "바램"이 아니라 "바람"입니다.' },
  { id: 'typo-gariki', pattern: /가르켜/g, suggestion: '가르쳐 / 가리켜', autoFix: false, reason: '지식을 전달할 때는 "가르쳐", 방향을 지시할 때는 "가리켜"를 사용합니다.' },
  { id: 'typo-daega', pattern: /댓가/g, suggestion: '대가', autoFix: true, reason: '한자어 "대가(代價)"에는 사이시옷을 붙이지 않습니다.' },
  { id: 'typo-gaesu', pattern: /갯수/g, suggestion: '개수', autoFix: true, reason: '한자어 "개수(個數)"에는 사이시옷을 붙이지 않습니다.' },
  { id: 'typo-choedaekap', pattern: /최대값/g, suggestion: '최댓값', autoFix: true, reason: '한자어+고유어 합성어로 사이시옷을 붙여 "최댓값"이 맞습니다.' },
  { id: 'typo-choesokap', pattern: /최소값/g, suggestion: '최솟값', autoFix: true, reason: '한자어+고유어 합성어로 사이시옷을 붙여 "최솟값"이 맞습니다.' },
  { id: 'typo-geukdaekap', pattern: /극대값/g, suggestion: '극댓값', autoFix: true, reason: '수학 표준 용어는 사이시옷이 들어간 "극댓값"입니다.' },
  { id: 'typo-geuksokap', pattern: /극소값/g, suggestion: '극솟값', autoFix: true, reason: '수학 표준 용어는 사이시옷이 들어간 "극솟값"입니다.' },
  { id: 'typo-jeoldaekap', pattern: /절대값/g, suggestion: '절댓값', autoFix: true, reason: '수학 표준 용어는 사이시옷이 들어간 "절댓값"입니다.' },
  { id: 'typo-geunsakap', pattern: /근사값/g, suggestion: '근삿값', autoFix: true, reason: '수학 표준 용어는 사이시옷이 들어간 "근삿값"입니다.' },
  { id: 'typo-hamsungkap', pattern: /함수값/g, suggestion: '함숫값', autoFix: true, reason: '수학 표준 용어는 사이시옷이 들어간 "함숫값"입니다.' },
  { id: 'typo-daepyokap', pattern: /대표값/g, suggestion: '대푯값', autoFix: true, reason: '수학 표준 용어는 사이시옷이 들어간 "대푯값"입니다.' },
  { id: 'typo-pyeonggyunkap', pattern: /평균값/g, suggestion: '평균값', autoFix: false, reason: '' }, // skip no-op
  { id: 'typo-chojeom', pattern: /촛점/g, suggestion: '초점', autoFix: true, reason: '한자어 "초점(焦點)"에는 사이시옷을 붙이지 않습니다.' },
  { id: 'typo-suryul', pattern: /비률/g, suggestion: '비율', autoFix: true, reason: '모음 뒤에는 "율"을 써서 "비율"이 맞습니다.' },
  { id: 'typo-baekbunyul', pattern: /백분률/g, suggestion: '백분율', autoFix: true, reason: 'ㄴ받침 뒤에는 "율"을 써서 "백분율"이 맞습니다.' },
  { id: 'typo-hwangnyul', pattern: /확률/g, suggestion: '확률', autoFix: false, reason: '' }, // skip
  { id: 'typo-mubunbyeol', pattern: /무난히\s*수행/g, suggestion: '안정적으로 수행', autoFix: false, reason: '' }, // skip
  { id: 'typo-gyeoljae', pattern: /결제\s*서류/g, suggestion: '결재 서류', autoFix: true, reason: '승인 절차는 "결재", 대금 지급은 "결제"가 맞습니다.' },
  { id: 'typo-jeokgeukjeok', pattern: /적극적이게/g, suggestion: '적극적으로', autoFix: true, reason: '"적극적이게"보다 "적극적으로"가 자연스러운 표준 표현입니다.' },
  { id: 'typo-seongsilhage', pattern: /성실히게/g, suggestion: '성실하게', autoFix: true, reason: '"성실히게"는 "성실하게" 또는 "성실히"의 오타입니다.' },
  { id: 'typo-gwayeon', pattern: /컨텐츠/g, suggestion: '콘텐츠', autoFix: true, reason: '외래어 표기법상 "콘텐츠"가 표준 표기입니다.' },
  { id: 'typo-metod', pattern: /메세지/g, suggestion: '메시지', autoFix: true, reason: '외래어 표기법상 "메시지"가 표준 표기입니다.' },
  { id: 'typo-leadeoship', pattern: /리더쉽/g, suggestion: '리더십', autoFix: true, reason: '외래어 표기법상 "리더십"이 표준 표기입니다.' },
  { id: 'typo-workship', pattern: /워크샵/g, suggestion: '워크숍', autoFix: true, reason: '외래어 표기법상 "워크숍"이 표준 표기입니다.' },
  { id: 'typo-robotic', pattern: /로보트/g, suggestion: '로봇', autoFix: true, reason: '외래어 표기법상 "로봇"이 표준 표기입니다.' },
  { id: 'typo-algorism', pattern: /알고리듬/g, suggestion: '알고리즘', autoFix: false, reason: '교과 교육과정 표기는 "알고리즘"으로 통일하는 것을 권장합니다.' },
  { id: 'typo-presentation', pattern: /프리젠테이션/g, suggestion: '프레젠테이션', autoFix: true, reason: '외래어 표기법상 "프레젠테이션"이 표준 표기입니다.' },
  { id: 'typo-seminar', pattern: /세미나아/g, suggestion: '세미나', autoFix: true, reason: '오타("세미나아")를 "세미나"로 수정하세요.' },
  { id: 'typo-teukhi', pattern: /특히나/g, suggestion: '특히', autoFix: true, reason: '공식 문서에서는 구어체 "특히나" 대신 "특히"를 사용합니다.' },
  { id: 'typo-geureohge', pattern: /이렇듯\s+이렇듯/g, suggestion: '이렇듯', autoFix: true, reason: '동일 부사가 중복 입력되었습니다.' },
  { id: 'typo-gyeongheom', pattern: /경험을\s+경험/g, suggestion: '경험을 쌓', autoFix: false, reason: '동어 반복("경험을 경험")을 자연스럽게 순화하세요.' },
  { id: 'typo-hangsang', pattern: /향상\s*시키/g, suggestion: '향상하 / 높이', autoFix: false, reason: '불필요한 사동 표현("향상시키다")보다 "향상하다/높이다"가 간결합니다.' },
  { id: 'typo-baljeon', pattern: /발전\s*시키/g, suggestion: '발전시키(문맥 확인) / 발전하', autoFix: false, reason: '' },
].filter((r) => r.reason.length > 0);

export function findTypoIssues(text: string): TypoIssue[] {
  const issues: TypoIssue[] = [];
  let seq = 0;

  for (const rule of KOREAN_TYPO_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (!m[0]) {
        regex.lastIndex += 1;
        continue;
      }
      seq += 1;
      issues.push({
        id: `${rule.id}-${seq}`,
        matchedText: m[0],
        suggestion: rule.suggestion,
        start: m.index,
        end: m.index + m[0].length,
        reason: rule.reason,
      });
    }
  }

  issues.sort((a, b) => a.start - b.start);
  return issues;
}

export function applyAutoFixableTypos(text: string): { text: string; fixedCount: number } {
  let next = text;
  let fixedCount = 0;

  for (const rule of KOREAN_TYPO_RULES) {
    if (!rule.autoFix) continue;
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`);
    if (regex.test(next)) {
      next = next.replace(regex, () => {
        fixedCount += 1;
        return rule.suggestion;
      });
    }
  }

  return { text: next, fixedCount };
}
