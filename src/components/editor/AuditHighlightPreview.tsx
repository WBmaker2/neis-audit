import { useMemo } from 'react';
import type { LocalAuditFlags } from '../../types/neisAudit';
import { makeFindingKey } from '../../services/local/forbiddenRuleEngine';

interface HighlightSpan {
  start: number;
  end: number;
  kind: 'forbidden' | 'ending' | 'special' | 'typo';
  tooltip: string;
}

interface AuditHighlightPreviewProps {
  anonId: string;
  text: string;
  localFlags?: LocalAuditFlags;
  dismissedKeySet: Set<string>;
}

/**
 * 1차 금지어·어미 오류·단골 오타·특수문자 실시간 하이라이트 미리보기
 */
export function AuditHighlightPreview({
  anonId,
  text,
  localFlags,
  dismissedKeySet,
}: AuditHighlightPreviewProps) {
  const highlightNodes = useMemo(() => {
    const spans: HighlightSpan[] = [];

    for (const m of localFlags?.regexMatches ?? []) {
      const key = makeFindingKey(anonId, 'REGEX', m.matchedText);
      if (dismissedKeySet.has(key)) continue;
      spans.push({
        start: m.start,
        end: m.end,
        kind: 'forbidden',
        tooltip: `[${m.categoryLabel}] ${m.reason}`,
      });
    }
    for (const s of localFlags?.specialCharIssues ?? []) {
      spans.push({
        start: s.start,
        end: s.end,
        kind: 'special',
        tooltip: s.reason,
      });
    }
    for (const t of localFlags?.typoIssues ?? []) {
      const key = makeFindingKey(anonId, 'TYPO', t.matchedText);
      if (dismissedKeySet.has(key)) continue;
      spans.push({
        start: t.start,
        end: t.end,
        kind: 'typo',
        tooltip: `[오타] "${t.matchedText}" → "${t.suggestion}" (${t.reason})`,
      });
    }
    for (const e of localFlags?.endingViolations ?? []) {
      const endingLen = Math.min(e.matchedEnding.length, e.end - e.start);
      spans.push({
        start: Math.max(e.start, e.end - endingLen),
        end: e.end,
        kind: 'ending',
        tooltip: e.reason,
      });
    }

    const priority = { forbidden: 4, special: 3, typo: 2, ending: 1 };
    spans.sort(
      (a, b) => a.start - b.start || priority[b.kind] - priority[a.kind] || b.end - a.end
    );

    const nonOverlapping: HighlightSpan[] = [];
    let lastEnd = 0;
    for (const sp of spans) {
      if (sp.start >= lastEnd && sp.end > sp.start) {
        nonOverlapping.push(sp);
        lastEnd = sp.end;
      }
    }

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    nonOverlapping.forEach((sp, idx) => {
      if (sp.start > cursor) {
        parts.push(<span key={`t-${idx}`}>{text.slice(cursor, sp.start)}</span>);
      }
      const cls =
        sp.kind === 'forbidden'
          ? 'mark-forbidden'
          : sp.kind === 'special'
            ? 'mark-special'
            : sp.kind === 'typo'
              ? 'mark-typo'
              : 'mark-ending';
      parts.push(
        <mark key={`m-${idx}`} className={cls} title={sp.tooltip}>
          {text.slice(sp.start, sp.end)}
        </mark>
      );
      cursor = sp.end;
    });
    if (cursor < text.length) {
      parts.push(<span key="tail">{text.slice(cursor)}</span>);
    }

    return parts;
  }, [anonId, text, localFlags, dismissedKeySet]);

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        <span className="text-xs font-semibold text-[#334155]">
          1차 위반·오타·어미 실시간 하이라이트 미리보기
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#475569]">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FEE2E2] border border-[#DC2626]" />
            금지어
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FEF3C7] border border-[#D97706]" />
            어미 오류
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#E0F2FE] border border-[#0284C7]" />
            단골 오타
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#EDE9FE] border border-[#7C3AED]" />
            특수문자·공백
          </span>
        </div>
      </div>
      <div className="audit-editor-readable rounded-xl border border-[#DCE2EC] bg-[#F8FAFC] p-3.5 text-sm leading-7 text-[#0F172A] whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
        {highlightNodes}
      </div>
    </div>
  );
}
