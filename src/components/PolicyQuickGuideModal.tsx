import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import type { SchoolLevel } from '../types/neisAudit';

interface PolicyQuickGuideModalProps {
  open: boolean;
  initialSchoolLevel: SchoolLevel;
  onClose: () => void;
}

interface GuideExample {
  category: string;
  rule: string;
  bad: string;
  good: string;
}

const GUIDE_BY_LEVEL: Record<SchoolLevel, GuideExample[]> = {
  ELEMENTARY: [
    {
      category: '사교육 · 학습지 브랜드 금지',
      rule: '사설 학습지, 외부 어학원, 방과후 사설 강좌 명칭은 기재할 수 없습니다.',
      bad: '구몬 학습지와 외부 어학원을 통해 연산 및 영어 실력이 향상됨.',
      good: '꾸준한 자기주도 학습을 통해 기초 연산과 의사소통 역량이 향상됨.',
    },
    {
      category: '시험 원점수 · 석차 직접 기재 지양',
      rule: '단원평가 100점/95점 등 점수 대신 성취기준 도달 수준과 학습 과정을 서술합니다.',
      bad: '분수 단원평가에서 95점을 받아 학급 상위권 실력을 보임.',
      good: '분수의 통분과 약분 원리를 그림과 수식으로 정확히 설명하며 성취기준에 도달함.',
    },
    {
      category: '행동특성 단점 기재 시 변화 가능성 병기',
      rule: '아쉬운 행동이나 보완점을 적을 때는 반드시 지도 과정과 긍정적 변화 가능성을 함께 서술합니다.',
      bad: '수업 중 다소 산만하며 과제 제출이 미흡함.',
      good: '초기에는 집중에 어려움이 있었으나 지속적인 격려와 약속을 통해 점차 과제 완수율이 높아지는 성장을 보임.',
    },
    {
      category: '문체 · 어미 일관성 유지',
      rule: '명사형(~함.) 또는 초등 정중체(~합니다.) 중 학교 방침에 맞춰 한 학생 본문 내에서 일관되게 통일합니다.',
      bad: '규칙을 잘 설명합니다. 모둠 협력 태도가 돋보임.',
      good: '규칙을 잘 설명합니다. 모둠 협력 태도가 돋보입니다.',
    },
  ],
  MIDDLE: [
    {
      category: '상급학교 입시 준비 직접 기재 유의',
      rule: '과학고·영재학교·외고·자사고 등 특정 고교 입시 대비 내용은 기재하지 않습니다.',
      bad: '과학고 진학 대비를 위해 심화 물리 문제를 꾸준히 풀이함.',
      good: '물리 현상에 깊은 흥미를 가지고 심화 탐구 과제를 스스로 해결하는 역량을 보임.',
    },
    {
      category: '교외 경시대회 · 외부 영재원 금지',
      rule: '학교 밖 경시대회, 올림피아드, 사설·대학부설 영재원 실적은 기재 금지입니다.',
      bad: '전국 수학 경시대회와 외부 영재교육원 캠프에서 두각을 나타냄.',
      good: '교내 수학 탐구 활동에서 창의적인 풀이 전략을 제시하며 문제 해결력을 드러냄.',
    },
    {
      category: '시험 점수 · 석차 직접 언급 금지',
      rule: '지필평가 원점수나 등수 대신 성취기준 도달 과정과 탐구 성장을 서술합니다.',
      bad: '중간고사에서 98점을 기록하며 전교 최상위 성적을 유지함.',
      good: '핵심 개념의 원리를 스스로 도식화하고 오답 원인을 분석해 학습 완성도를 높임.',
    },
    {
      category: '범용 도구명 순화 권장',
      rule: '특정 기업·상호명이 포함된 도구는 일반화된 기능명으로 순화하면 안전합니다.',
      bad: '구글 스프레드시트와 네이버 데이터랩으로 자료를 분석함.',
      good: '스프레드시트 도구와 공공 검색어 통계 자료를 활용해 데이터를 시각화함.',
    },
  ],
  HIGH: [
    {
      category: '공인어학시험 · 교외상 · 소논문 · 특허 금지',
      rule: 'TOEIC/TEPS 등 어학성적, 교외상, 소논문 투고, 특허 출원은 모든 항목에서 기재 금지입니다.',
      bad: 'TOEIC 920점을 달성하고 소논문을 학술지에 투고하며 특허를 출원함.',
      good: '원어 자료를 스스로 해석해 탐구 보고서를 작성하고 창의적 아이디어를 모형으로 설계함.',
    },
    {
      category: '특정 대학명 · 기관명 · 부모 직업 암시 금지',
      rule: '대학명(약칭 포함) 및 부모·친인척의 사회·경제적 지위 암시 표현은 절대 기재 불가입니다.',
      bad: '아버지가 운영하시는 병원 데이터를 활용해 S대 교수 특강 내용을 심화 탐구함.',
      good: '공공 보건 의료 통계 자료를 활용해 대학 전공 연계 특강 주제를 심화 탐구함.',
    },
    {
      category: '자율동아리 · 청소년단체 · 개인봉사 제한',
      rule: '정규 교육과정 동아리만 기재하며 자율동아리·청소년단체·개인계획 봉사 특기사항은 기재하지 않습니다.',
      bad: '자율동아리 및 RCY 활동에서 주말 개인 봉사 캠페인을 기획함.',
      good: '교내 정규 동아리 및 학급 자치 활동에서 공동체 나눔 실천 방안을 기획함.',
    },
    {
      category: '영역 간 이중 기재 금지',
      rule: '교과 세특과 동아리·진로·자율 활동에 동일한 활동 내용을 중복 복사하지 않도록 유의합니다.',
      bad: '(세특과 동아리에 동일한 미세먼지 탐구 문장을 그대로 반복 기재)',
      good: '세특에는 교과 개념 적용 과정을, 동아리에는 협업·역할 수행 과정을 구분해 서술함.',
    },
  ],
};

export function PolicyQuickGuideModal({
  open,
  initialSchoolLevel,
  onClose,
}: PolicyQuickGuideModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const [level, setLevel] = useState<SchoolLevel>(initialSchoolLevel);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setLevel(initialSchoolLevel);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialSchoolLevel]);

  const items = GUIDE_BY_LEVEL[level];

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="policy-guide-title"
      style={{ maxWidth: '820px' }}
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutsideDialog(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutsideDialog(e)) {
          dialogRef.current?.close();
        }
        pressedOutsideRef.current = false;
      }}
    >
      <div className="flex items-center justify-between border-b border-[#DCE2EC] bg-white px-5 py-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[#1E3A5F]" />
          <div>
            <h1 id="policy-guide-title" className="text-base font-bold text-[#0F172A]">
              초·중·고 학교생활기록부 기재요령 Before / After 퀵 가이드
            </h1>
            <p className="text-xs text-[#475569]">
              학교급별 핵심 기재 제한 항목과 바로 적용할 수 있는 권장 순화 예시를 정리했습니다.
            </p>
          </div>
        </div>
        <form method="dialog">
          <button
            type="submit"
            aria-label="기재요령 가이드 닫기"
            className="rounded-lg border border-[#CBD5E1] bg-white p-1.5 text-[#475569] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      </div>

      <div className="flex items-center gap-2 border-b border-[#DCE2EC] bg-white px-5 pt-2.5">
        {(
          [
            ['ELEMENTARY', '초등학교'],
            ['MIDDLE', '중학교'],
            ['HIGH', '고등학교'],
          ] as Array<[SchoolLevel, string]>
        ).map(([lv, label]) => (
          <button
            key={lv}
            type="button"
            onClick={() => setLevel(lv)}
            className={`border-b-2 px-4 py-2 text-xs font-bold transition-colors ${
              level === lv
                ? 'border-[#1E3A5F] text-[#0F172A]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto bg-[#F6F7F9] p-5 space-y-3">
        {items.map((item) => (
          <div
            key={item.category}
            className="rounded-xl border border-[#DCE2EC] bg-white p-4 space-y-2.5"
          >
            <div>
              <h2 className="text-xs font-bold text-[#0F172A]">{item.category}</h2>
              <p className="mt-0.5 text-xs text-[#475569]">{item.rule}</p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs leading-relaxed">
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2]/70 p-3 text-[#7F1D1D]">
                <div className="mb-1 flex items-center gap-1 text-[11px] font-bold">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  기재 지양 / 위반 예시
                </div>
                {item.bad}
              </div>
              <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5]/70 p-3 text-[#065F46]">
                <div className="mb-1 flex items-center gap-1 text-[11px] font-bold">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <ArrowRight className="h-3 w-3" />
                  권장 순화 예시
                </div>
                {item.good}
              </div>
            </div>
          </div>
        ))}
      </div>
    </dialog>
  );
}
