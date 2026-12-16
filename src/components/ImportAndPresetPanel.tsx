import { useRef, useState } from 'react';
import {
  ClipboardPaste,
  FileSpreadsheet,
  FlaskConical,
  FolderKanban,
  History,
  RefreshCw,
  SlidersHorizontal,
  Upload,
  UsersRound,
} from 'lucide-react';
import {
  NEIS_SECTION_PRESETS,
  SCHOOL_LEVEL_LABELS,
  getPresetLabel,
  getPresetMaxBytes,
} from '../constants/neisPresets';
import type {
  AuditConfig,
  DraftAutoSaveSnapshot,
  EndingPolicy,
  NeisSectionId,
  SchoolLevel,
  TabularPreviewData,
} from '../types/neisAudit';
import type { RawImportedStudentRow } from '../services/local/localAnonymizer';
import { parseNeisTabularText } from '../services/csv/neisCsvParser';
import { loadSpreadsheetOrCsvPreview } from '../services/csv/excelWorkbookParser';

interface ImportAndPresetPanelProps {
  config: AuditConfig;
  onChangeConfig: (next: AuditConfig) => void;
  hasRecords: boolean;
  recordCount: number;
  savedDraftSnapshot: DraftAutoSaveSnapshot | null;
  onRestoreDraftSnapshot: () => void;
  onDismissDraftSnapshot: () => void;
  onFilePreviewReady: (preview: TabularPreviewData) => void;
  onImportRows: (rows: RawImportedStudentRow[], metaLabel: string) => void;
  onLoadSampleDataset: (level?: SchoolLevel) => void;
  onOpenPeerReviewModal: () => void;
  savedWorkspaceCount?: number;
  onOpenWorkspaceModal?: () => void;
  onOpenPolicyGuide?: () => void;
}

export function ImportAndPresetPanel({
  config,
  onChangeConfig,
  hasRecords,
  recordCount,
  savedDraftSnapshot,
  onRestoreDraftSnapshot,
  onDismissDraftSnapshot,
  onFilePreviewReady,
  onImportRows,
  onLoadSampleDataset,
  onOpenPeerReviewModal,
  savedWorkspaceCount = 0,
  onOpenWorkspaceModal,
  onOpenPolicyGuide,
}: ImportAndPresetPanelProps) {
  const [importTab, setImportTab] = useState<'FILE' | 'PASTE'>('FILE');
  const [pasteText, setPasteText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [parseMessage, setParseMessage] = useState<string | null>(null);
  const [expandedWhenLoaded, setExpandedWhenLoaded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSchoolLevelChange = (schoolLevel: SchoolLevel) => {
    const nextMax =
      config.sectionId === 'CUSTOM'
        ? config.maxBytes
        : getPresetMaxBytes(config.sectionId, schoolLevel);
    const nextEndingPolicy: EndingPolicy =
      schoolLevel === 'ELEMENTARY'
        ? config.endingPolicy ?? 'FLEXIBLE'
        : 'NOMINAL_ONLY';
    onChangeConfig({
      ...config,
      schoolLevel,
      maxBytes: nextMax,
      endingPolicy: nextEndingPolicy,
    });
  };

  const handleSectionChange = (sectionId: NeisSectionId) => {
    const nextMax = getPresetMaxBytes(sectionId, config.schoolLevel);
    onChangeConfig({
      ...config,
      sectionId,
      sectionName: getPresetLabel(sectionId),
      maxBytes: nextMax,
    });
  };

  const handleFile = async (file: File) => {
    setParseMessage(null);
    try {
      const preview = await loadSpreadsheetOrCsvPreview(file);
      onFilePreviewReady(preview);
      setExpandedWhenLoaded(false);
    } catch (err) {
      setParseMessage(
        err instanceof Error
          ? err.message
          : '엑셀(.xlsx) 또는 CSV 파일을 읽는 중 오류가 발생했습니다.'
      );
    }
  };

  const handlePasteImport = () => {
    setParseMessage(null);
    const result = parseNeisTabularText(pasteText);
    if (result.rows.length === 0) {
      setParseMessage(result.warnings[0] ?? '붙여넣은 텍스트에서 유효한 행을 찾지 못했습니다.');
      return;
    }
    onImportRows(result.rows, `엑셀/텍스트 붙여넣기 (${result.rows.length}명)`);
    setPasteText('');
    setExpandedWhenLoaded(false);
  };

  if (hasRecords && !expandedWhenLoaded) {
    return (
      <section
        aria-label="점검 기준 설정 바"
        className="border-b border-[#DCE2EC] bg-white px-4 py-2.5 sm:px-6"
      >
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#1E3A5F]" />
              점검 기준
            </span>

            <select
              aria-label="학교급 선택"
              value={config.schoolLevel}
              onChange={(e) => handleSchoolLevelChange(e.target.value as SchoolLevel)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]"
            >
              {(Object.keys(SCHOOL_LEVEL_LABELS) as SchoolLevel[]).map((level) => (
                <option key={level} value={level}>
                  {SCHOOL_LEVEL_LABELS[level]}
                </option>
              ))}
            </select>

            <select
              aria-label="생기부 영역 선택"
              value={config.sectionId}
              onChange={(e) => handleSectionChange(e.target.value as NeisSectionId)}
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]"
            >
              {NEIS_SECTION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1">
              <span className="text-[#475569]">상한</span>
              <input
                type="number"
                min={100}
                max={6000}
                step={100}
                aria-label="NEIS 바이트 상한"
                value={config.maxBytes}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    maxBytes: Math.max(100, Number(e.target.value) || 1500),
                  })
                }
                className="w-16 bg-transparent text-right font-mono font-bold text-[#0F172A] tabular-nums focus:outline-none"
              />
              <span className="font-mono text-[#475569]">Bytes</span>
            </div>

            <select
              aria-label="종결 어미 정책"
              value={config.endingPolicy ?? 'NOMINAL_ONLY'}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  endingPolicy: e.target.value as EndingPolicy,
                })
              }
              title="초등·학교 정책에 따라 명사형 통일 또는 유연 문체(정중체 일관 허용)를 선택할 수 있습니다"
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]"
            >
              <option value="NOMINAL_ONLY">어미: 명사형(~함.)</option>
              <option value="FLEXIBLE">어미: 유연(~함./~합니다. 일관)</option>
            </select>

            <input
              type="text"
              aria-label="점검 과목 또는 학급 제목"
              value={config.subjectOrTitle}
              onChange={(e) => onChangeConfig({ ...config, subjectOrTitle: e.target.value })}
              placeholder="과목명 / 학급 제목"
              className="w-44 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs text-[#0F172A] placeholder:text-[#64748B]"
            />

            <input
              type="text"
              aria-label="점검자 성명"
              value={config.reviewerName}
              onChange={(e) => onChangeConfig({ ...config, reviewerName: e.target.value })}
              placeholder="점검자명"
              className="w-28 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs text-[#0F172A] placeholder:text-[#64748B]"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-[#475569] tabular-nums">
              현재 {recordCount}명 로드됨
            </span>
            {onOpenWorkspaceModal && (
              <button
                type="button"
                onClick={onOpenWorkspaceModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#1E3A5F] hover:bg-[#F6F7F9] transition-colors tabular-nums"
              >
                <FolderKanban className="h-3.5 w-3.5" />
                워크스페이스 ({savedWorkspaceCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpandedWhenLoaded(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE2EC] bg-white px-3 py-1 text-xs font-semibold text-[#1E3A5F] hover:bg-[#F6F7F9] transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              다른 파일 불러오기
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-[1160px] px-4 py-8 sm:px-6">
      {/* 익명 자동 임시저장 복구 배너 (Zero-PII 본안: 익명 편집본만 복구) */}
      {!hasRecords && savedDraftSnapshot && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#1E3A5F]">
            <History className="h-4 w-4 shrink-0" />
            <div>
              <strong className="text-[#0F172A]">
                이전 작업의 익명 임시저장본({savedDraftSnapshot.records.length}명 ·{' '}
                {savedDraftSnapshot.updatedAt.slice(0, 16).replace('T', ' ')})이 있습니다.
              </strong>
              <p className="text-[11px] text-[#334155]">
                Zero-PII 원칙에 따라 실명·학번은 저장되지 않았으며, 익명 번호 기준 편집본·예외 승인·점검 완료 상태만 안전하게 복구됩니다.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDismissDraftSnapshot}
              className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              삭제
            </button>
            <button
              type="button"
              onClick={onRestoreDraftSnapshot}
              className="rounded-lg bg-[#1E3A5F] px-3.5 py-1.5 font-semibold text-white hover:bg-[#162C49]"
            >
              익명 편집본 이어하기
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-[#DCE2EC] bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EEF1F6] pb-5">
          <div>
            <h2 className="text-xl font-bold tracking-[-0.02em] text-[#0F172A]">
              생기부 초안 일괄 불러오기 및 바이트 기준 설정
            </h2>
            <p className="mt-1 text-sm text-[#475569] max-w-[68ch]">
              나이스 엑셀(<code className="font-mono">.xlsx</code>)·CSV(UTF-8/EUC-KR) 파일을 올리거나 엑셀에서 바로 복사해 붙여넣으세요.
              API 키 없이도 바이트 초과·1차 금지어·단골 오타·어미 오류·학생 간 문장 중복을 즉시 점검합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasRecords && (
              <button
                type="button"
                onClick={() => setExpandedWhenLoaded(false)}
                className="rounded-lg border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F6F7F9]"
              >
                작업 화면으로 돌아가기
              </button>
            )}
            {onOpenWorkspaceModal && (
              <button
                type="button"
                onClick={onOpenWorkspaceModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E3A5F] hover:bg-[#F8FAFC] transition-colors tabular-nums"
              >
                <FolderKanban className="h-4 w-4" />
                워크스페이스 ({savedWorkspaceCount})
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPeerReviewModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E3A5F] hover:bg-[#F8FAFC] transition-colors"
            >
              <UsersRound className="h-4 w-4" />
              교차점검 패키지 열기
            </button>
            {onOpenPolicyGuide && (
              <button
                type="button"
                onClick={onOpenPolicyGuide}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] transition-colors"
              >
                기재요령 퀵 가이드
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onLoadSampleDataset('ELEMENTARY');
                setExpandedWhenLoaded(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#1E3A5F] hover:bg-[#EEF2F7] transition-colors"
            >
              초등 샘플(10명)
            </button>
            <button
              type="button"
              onClick={() => {
                onLoadSampleDataset('MIDDLE');
                setExpandedWhenLoaded(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#1E3A5F] hover:bg-[#EEF2F7] transition-colors"
            >
              중등 샘플(10명)
            </button>
            <button
              type="button"
              onClick={() => {
                onLoadSampleDataset('HIGH');
                setExpandedWhenLoaded(false);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162C49] transition-colors"
            >
              <FlaskConical className="h-4 w-4" />
              30명 검증 샘플 불러오기 (위반 10종 포함)
            </button>
          </div>
        </div>

        {/* Preset controls */}
        <div className="mt-6 grid gap-4 md:grid-cols-12">
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">학교급</label>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-[#DCE2EC] bg-[#F6F7F9] p-1">
              {(Object.keys(SCHOOL_LEVEL_LABELS) as SchoolLevel[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => handleSchoolLevelChange(level)}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                    config.schoolLevel === level
                      ? 'bg-[#1E3A5F] text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {SCHOOL_LEVEL_LABELS[level].replace('학교', '')}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="preset-section-select"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              NEIS 입력 영역 프리셋
            </label>
            <select
              id="preset-section-select"
              value={config.sectionId}
              onChange={(e) => handleSectionChange(e.target.value as NeisSectionId)}
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
            >
              {NEIS_SECTION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} ({preset.maxBytesByLevel[config.schoolLevel].toLocaleString()}B)
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="preset-max-bytes"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              바이트 상한
            </label>
            <div className="relative">
              <input
                id="preset-max-bytes"
                type="number"
                min={100}
                max={6000}
                step={100}
                value={config.maxBytes}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    maxBytes: Math.max(100, Number(e.target.value) || 1500),
                  })
                }
                className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2 pl-3 pr-9 font-mono text-xs font-bold text-[#0F172A] tabular-nums"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-[#64748B]">
                B
              </span>
            </div>
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="preset-reviewer-name"
              className="block text-xs font-semibold text-[#0F172A] mb-1.5"
            >
              담당 점검자
            </label>
            <input
              id="preset-reviewer-name"
              type="text"
              value={config.reviewerName}
              onChange={(e) => onChangeConfig({ ...config, reviewerName: e.target.value })}
              placeholder="예: 홍길동 교사"
              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EEF1F6] bg-[#F8FAFC] px-3.5 py-2 text-xs">
          <span className="text-[#475569]">
            <strong className="text-[#0F172A]">{SCHOOL_LEVEL_LABELS[config.schoolLevel]}</strong> 맞춤 기재요령 규칙 활성화 중 (초·중·고 동등 지원)
          </span>
          <div className="flex items-center gap-2">
            <label htmlFor="preset-ending-policy" className="font-semibold text-[#334155]">
              어미 검사 정책:
            </label>
            <select
              id="preset-ending-policy"
              value={config.endingPolicy ?? 'NOMINAL_ONLY'}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  endingPolicy: e.target.value as EndingPolicy,
                })
              }
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]"
            >
              <option value="NOMINAL_ONLY">표준 명사형 통일 (~함., ~임.)</option>
              <option value="FLEXIBLE">유연 문체 허용 (초등 정중체 ~합니다. 일관 허용)</option>
            </select>
          </div>
        </div>

        {/* Input method tabs */}
        <div className="mt-6">
          <div className="flex items-center gap-2 border-b border-[#DCE2EC]">
            <button
              type="button"
              onClick={() => setImportTab('FILE')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                importTab === 'FILE'
                  ? 'border-[#1E3A5F] text-[#0F172A]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              엑셀(.xlsx) · 나이스 CSV 파일 업로드 (열 매핑 미리보기)
            </button>
            <button
              type="button"
              onClick={() => setImportTab('PASTE')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                importTab === 'PASTE'
                  ? 'border-[#1E3A5F] text-[#0F172A]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <ClipboardPaste className="h-4 w-4" />
              엑셀 · 구글시트 복사 붙여넣기
            </button>
          </div>

          {importTab === 'FILE' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFile(file);
              }}
              className={`mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
                isDragging
                  ? 'border-[#1E3A5F] bg-[#EFF6FF]'
                  : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
              }`}
            >
              <Upload className="h-8 w-8 text-[#1E3A5F]" strokeWidth={1.6} />
              <p className="mt-3 text-sm font-semibold text-[#0F172A]">
                엑셀(.xlsx) 또는 나이스 CSV 파일을 여기로 끌어다 놓거나 선택하세요
              </p>
              <p className="mt-1 text-xs text-[#475569]">
                상단 안내 문구·다중 시트가 있어도 업로드 직후 <strong>열 매핑 미리보기</strong>에서 시작 행과 열을 바로 지정할 수 있습니다.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
              >
                <FileSpreadsheet className="h-4 w-4 text-[#1E3A5F]" />
                엑셀(.xlsx) / CSV 파일 선택
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={7}
                placeholder={
                  '엑셀이나 구글시트에서 [번호 | 성명 | 세부능력 및 특기사항] 열을 복사해 그대로 붙여넣으세요.\n예)\n1\t김민수\t지수함수와 로그함수의 성질을 실생활에 적용하여 탐구함.\n2\t이서연\t삼각함수의 주기성을 탐구하여 보고서를 작성함.'
                }
                className="w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-xs leading-relaxed text-[#0F172A] placeholder:text-[#64748B] focus:bg-white"
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#475569]">
                  탭(TSV) 또는 쉼표(CSV) 구분을 자동 감지하며, 성명·학번 열은 즉시 로컬 메모리에만 분리합니다.
                </p>
                <button
                  type="button"
                  onClick={handlePasteImport}
                  disabled={!pasteText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A5F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162C49] disabled:opacity-40 transition-colors"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  초안 분석 시작
                </button>
              </div>
            </div>
          )}

          {parseMessage && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#B91C1C]"
            >
              {parseMessage}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
