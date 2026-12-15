# 🔍 NeisAudit (`neis-audit`) — NEIS 생기부 마감 전 일괄 감사관 구현 계획서

> [!NOTE]
> **프로젝트 개요**: Google AI Studio API 키(BYOK)와 **`gemini-3.5-flash-lite`** 모델의 **고속 대량 배치 처리, 문맥형 기재 유의사항 판별, `Code Execution` 품질 통계 검산**을 **100% 로컬 결정론적 검산 엔진(NEIS 바이트·1차 금지어·학생 간 유사도 매트릭스)**과 결합하여, 교사가 작성한 25~150명분 세특·창체·행발 초안을 마감 직전에 일괄 감사·교정하고 **나이스(NEIS) 호환 CSV 및 교내 자체 점검 결과서(`.hwpx`)**로 내보내는 **Vite + React + TypeScript 기반 생기부 마감 감사 웹앱**입니다.
>
> * **영어 프로젝트명**: `NeisAudit`
> * **권장 프로젝트 폴더명**: `neis-audit`

> [!CAUTION]
> **학생 학적·평가 기록(생기부) 개인정보 보호 및 Zero-PII 설계 원칙**
> * 학교생활기록부 초안은 민감한 학적 자료이므로 **학생 실명·학번·주민번호·학교명이 외부 무료 API로 절대 전송되지 않아야 합니다.**
> * 본 앱은 **① API 키 없이 브라우저 로컬에서만 동작하는 [오프라인 1차 감사 단독 모드(바이트·정규식 금지어·어미·문장 중복)]**를 기본 제공하며, **② AI 2차 문맥 감사 사용 시에도 `학번·성명` 열을 브라우저 메모리(`LocalRosterMap`)에만 분리 보관하고 익명 번호(`학생 01 ~ 150`)와 실명 마스킹 본문만 전송**합니다.
> * 시작 화면에서 무료 티어 API 데이터 활용 정책과 유료 Tier(데이터 미학습 보장) 전환 옵션을 명확히 고지합니다.

---

## 1. 기획 목표 및 마감 현장 업무 해결 가치

* **대상 사용자**: 초·중·고등학교 담임교사, 교과 전담·중등 교과교사(1회 25~150명 세특 입력), 학업성적관리·생기부 교차점검 담당 교사
* **해결하는 현장 Pain Point**:
  1. **기재 금지어 감사 지적 예방**: 교육부 「학교생활기록부 기재요령」상 금지 항목(공인어학시험, 교외대회·교외상, 특정 대학·기관·상호명, 부모의 사회·경제적 지위 암시, 사교육·소논문·특허·석차 직접 기재 등)을 정규식 + 문맥 분석으로 이중 차단.
  2. **학생 간 복붙(표절·중복) 사전 적발**: 교과 세특 100~150명 작성 시 여러 학생에게 동일한 도입부·활동 설명 문장이 반복되는 문제를 **문장 단위 유사도 매트릭스**로 0.1초 만에 적발하고 차별화 수정안 제시.
  3. **NEIS 바이트 초과 및 어미 혼용 일괄 정리**: 한글·영문·줄바꿈 바이트 규칙 오차로 나이스 입력 시 문장이 잘리는 사고와 `~했다.` / `~합니다.` / `~함.` 어미 혼용, 맞춤법·띄어쓰기 오류를 한 화면에서 원클릭 교정.
  4. **생기부 생성기가 아닌 '검수·감사관' 철학**: 교사가 관찰해 작성한 사실과 의도를 절대 창작·왜곡하지 않고, 오직 **규정 위반·중복·바이트 초과·어미 오류**만 정확히 지적하고 최소 수정 Diff를 제안.

---

## 2. 시스템 아키텍처 및 기술 스택 (Vite + React + TypeScript)

```mermaid
flowchart TD
    subgraph Client["🖥️ neis-audit (Vite + React + TypeScript Zero-PII BYOK SPA)"]
        Import["📥 생기부 초안 일괄 입력<br/>나이스 CSV/엑셀 붙여넣기 · 학교급(초/중/고) & 영역(세특/창체/행발) 프리셋"]
        Anon["🔐 로컬 익명화 게이트 (localAnonymizer.ts)<br/>학번·성명 열 브라우저 메모리 분리 · 본문 내 실명 자동 치환"]
        subgraph L1["⚡ Layer 1: 100% 로컬 결정론적 감사 (API 호출 0회, 오프라인 가능)"]
            Byte["📏 NEIS 바이트 계산기<br/>한글 3B · ASCII 1B · 줄바꿈 2B"]
            Regex["🚫 1차 금지어·어미 엔진<br/>어학시험·교외상·대학명·어미 혼용"]
            Sim["🧬 학생 간 유사도 매트릭스<br/>문장 3-gram Cosine/Jaccard 중복 탐지"]
        end
        Dash["📊 2-Pane 마감 감사 & Diff 교정 워크스페이스<br/>이슈 필터 리스트 ↔ 원문/수정안 Diff · 유사 학생 병렬 비교"]
        Export["📦 최종 내보내기 엔진<br/>로컬 실명 재결합 NEIS CSV · 교내 자체 점검 결과서 .hwpx"]
        DB[("💾 IndexedDB & localStorage<br/>API 키 · 150명 배치 체크포인트 · 커스텀 금지어 사전")]
    end

    subgraph Gemini["🤖 Layer 2: Gemini 3.5 Flash-Lite 문맥 감사 & 교정 파이프라인 (선택)"]
        S1["Stage 1: 문맥형 기재 금지어 & 유의사항 배치 감사<br/>8~10명 배치 · thinking: minimal · JSON Schema<br/>부모직업 암시 · 사교육 우회 · 석차/소논문 · 부정 단정 표현"]
        S2["Stage 2 (선택): 정밀 재감사 & 최소 수정 Diff 제안<br/>thinking: high · JSON Schema<br/>바이트 초과 압축 · 중복 문장 차별화 · 금지어 순화"]
        S3["Stage 3: 학급·학년 품질 통계 검산<br/>tools: code_execution · JSON Schema<br/>유형별 위반 분포 · 평균 바이트 활용률 집계"]
    end

    Import --> Anon --> L1
    L1 -->|"오프라인 단독 모드: 즉시 결과 표시"| Dash
    L1 -->|"AI 2차 정밀 감사 선택 (익명 번호만 전송)"| S1
    S1 -->|"체크포인트 저장"| DB
    S1 --> Dash
    Dash -.->|"바이트 압축/금지어 순화 클릭 시"| S2 -.-> Dash
    S1 --> S3 --> Dash
    Anon -.->|"내보내기 시 브라우저 로컬에서만 실명 재결합"| Export
    Dash --> Export
```

### 핵심 기술 스택

| 영역 | 기술 / 라이브러리 | 선정 이유 |
| :--- | :--- | :--- |
| **프레임워크 / 빌드** | **Vite 6 + React 19 + TypeScript** | 150명 대량 테이블 필터링 및 실시간 바이트 계산 반응성, GitHub Pages 정적 배포 |
| **스타일링** | **Tailwind CSS v4** + `lucide-react` | 심각도 배지(치명/주의/중복/바이트초과), 원문 ↔ 수정안 인라인 Diff 하이라이트 UI |
| **Gemini API 연동** | **`@google/genai` (최신 Interactions API)** | `gemini-3.5-flash-lite` 배치 문맥 감사, `code_execution` 통계 검산, `response_format` JSON |
| **CSV / 스키마 / 저장** | **`papaparse`** + **Zod** + **`idb` (IndexedDB)** | 나이스 엑셀/CSV(UTF-8/EUC-KR) 입출력, 응답 런타임 검증, 150명 배치 체크포인트 보관 |
| **자체 점검서 출력** | **`jszip`** + 커스텀 **OWPML(KS X 6101) `.hwpx` 빌더** | 학교 내부 교차점검 증빙용 **생기부 자체 점검 결과서(`.hwpx`)** 직접 생성 |
| **테스트** | **Vitest** + **Playwright** | NEIS 바이트 규칙, 금지어 사전, 유사도 매트릭스, Zero-PII 마스킹, HWPX 빌더 검증 |

---

## 3. Layer 1: 100% 로컬 결정론적 감사 엔진 상세 설계 (오프라인 지원)

API 키를 연결하지 않아도 브라우저에서 0.05초 만에 실행되는 4개의 순수 TypeScript 검증 모듈입니다.

### 3.1. 정확한 NEIS 바이트 계산기 (`neisByteCounter.ts`)
4세대 나이스(UTF-8 기준)의 보수적 바이트 산정 공식과 초·중·고 영역별 상한 프리셋을 적용합니다.

* **문자별 바이트 계산 규칙**:
  * 줄바꿈(`\r\n` 또는 `\n`): **2 Bytes** (나이스 줄바꿈 2B 기준)
  * 한글 완성형·자모 및 3바이트 UTF-8 문자: **3 Bytes**
  * 영문 대소문자·숫자·공백·ASCII 기본 문장부호: **1 Byte**
  * 기타 4바이트 이모지/확장 유니코드: **4 Bytes** (동시에 기재 부적합 특수문자 경고!)

| 학교급 | 생기부 영역 | 기본 NEIS 바이트 상한 | 비고 |
| :--- | :--- | :---: | :--- |
| **공통 (초·중·고)** | 교과 세부능력 및 특기사항 (세특) | **1,500 Bytes** | 한글 약 500자 |
| **공통 (초·중·고)** | 자율·자치활동 / 동아리활동 | **1,500 Bytes** | 영역별 각 1,500B |
| **고등학교** | 진로활동 특기사항 | **2,100 Bytes** | 초·중등은 1,500B 프리셋 전환 |
| **공통 (초·중·고)** | 행동특성 및 종합의견 (행발) | **1,500 Bytes** | 학년말 담임 입력 |
| **사용자 지정** | 초등 교과학습발달상황 / 독서·기타 | **커스텀 입력** | 학교별 안내 기준 직접 설정 가능 |

### 3.2. 1차 정규식 기재 금지어 & 어미 검사기 (`forbiddenRuleEngine.ts`)
* **기재 금지 키워드 사전(카테고리별 확장 가능)**:
  * **공인어학시험**: `TOEIC`, `TOEFL`, `TEPS`, `IELTS`, `HSK`, `JLPT`, `토익`, `토플`, `텝스` 등
  * **교외상·교외대회**: `올림피아드`, `전국대회`, `경시대회`, `장관상`, `교육감상`, `민간자격증`, `영재원`(학교 밖) 등
  * **특정 대학·기관·상호명**: 주요 대학명·약칭, 유명 학원·브랜드·상호명, 사설 캠프
  * **석차·소논문·특허**: `전교 1등`, `석차`, `백분위`, `소논문`, `R&E 논문`, `특허 출원`, `발명품 출원`
  * **형식 오류**: 이모지, 비표준 특수기호(`★`, `♥`, `^^`), 괄호 짝 불일치, 연속 공백
* **어미 혼용 검사 (`endingChecker.ts`)**: 문장 종결부가 표준 명사형 어미(`~함.`, `~임.`, `~음.`, `~보임.`, `~드러냄.`, `~기대됨.`)가 아닌 서술어(`~했다.`, `~합니다.`, `~했어요.`, 마침표 누락)일 경우 해당 문장 범위를 정확히 하이라이트합니다.

### 3.3. 학생 간 문장 중복·유사도 매트릭스 (`similarityMatrix.ts`)
* 25~150명 전체 초안을 문장 단위로 분리한 뒤 **문자 3-gram(Trigram) 집합 기반 Cosine/Jaccard 유사도**를 로컬에서 계산합니다.
* **전체 텍스트 유사도 ≥ 65%** 또는 **20자 이상 동일·유사 문장(유사도 ≥ 80%) 반복**이 탐지되면 `SimilarityPair` 클러스터로 묶어 *"학생 04 ↔ 학생 19 (유사도 82% · 중복 문장 2건)"* 형태로 즉시 경고합니다.

### 3.4. 로컬 익명화 게이트 (`localAnonymizer.ts`)
* CSV의 `반/번호/성명` 컬럼을 브라우저 메모리 `LocalRosterMap`에만 보관하고, API 요청 직전 본문 텍스트에 `LocalRosterMap`의 학생 이름이 포함되어 있으면 자동으로 `[학생]`으로 치환합니다.

---

## 4. Layer 2: `gemini-3.5-flash-lite` 문맥 감사 & Diff 교정 파이프라인

> [!IMPORTANT]
> **대량 배치 처리 및 할루시네이션(내용 왜곡) 방지 원칙**
> * **8~10명 배치 큐 + 체크포인트**: 150명 세특을 15~19회 배치(최대 2병렬, `429` 시 지수 백오프 후 순차 폴백)로 처리하며 완료된 배치는 `IndexedDB`에 자동 저장해 새로고침 시 이어서 감사할 수 있습니다.
> * **사실 창작 엄금 프롬프트**: 교정 제안(Stage 2) 시 *"원문에 없는 새로운 활동·도서·수치·역할을 절대 지어내지 말고, 오직 금지어 순화·표현 완곡화·문장 압축·어미 통일만 수행하라"*는 제약을 강제합니다.
> * **구형 파라미터 제거**: `gemini-3.5-flash-lite`에서는 `temperature`, `top_p`, `top_k`를 제거하고 `generation_config.thinking_level`만 단계별로 조절합니다.

### 4.1. 단계별 API 호출 시퀀스

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as 담임·교과 교사
    participant App as neis-audit 앱 (Zero-PII)
    participant L1 as Layer 1: 로컬 엔진<br/>(바이트·정규식·유사도)
    participant S1 as Stage 1: 배치 문맥 감사<br/>(minimal + JSON)
    participant S2 as Stage 2: 정밀 Diff 교정<br/>(high + JSON)
    participant S3 as Stage 3: 품질 통계 검산<br/>(code_execution)

    Teacher->>App: 나이스 CSV/엑셀 붙여넣기 + 학교급·영역(1,500B) 선택
    App->>App: 학번·성명 로컬 분리 & 본문 실명 자동 마스킹
    App->>L1: 150명 초안 즉시 1차 검사 (0.05초)
    L1-->>Teacher: 바이트 초과 · 1차 금지어 · 어미 혼용 · 유사 학생 쌍 즉시 표시
    opt [🤖 AI 문맥 정밀 감사 실행] 클릭 시
        loop 8~10명 단위 배치 (최대 2병렬, 429 시 순차 폴백)
            App->>S1: 익명 번호(학생 01~10) + 초안 + 학교급 기재요령 규칙
            S1-->>App: 문맥형 기재금지 · 부정표현 · 오탈자 Finding JSON
            App->>App: IndexedDB 체크포인트 저장
        end
        App->>S3: 전체 감사 결과 요약 + code_execution 통계 검산
        S3-->>App: 유형별 위반 통계 · 평균 바이트 활용률 JSON
    end
    opt 특정 학생 [✨ 바이트 압축 / 금지어 순화 제안] 클릭 시
        Teacher->>App: 학생 07 교정 제안 요청
        App->>S2: 해당 익명 원문 + 위반 항목 + 목표 바이트(≤1,500B) + thinking: high
        S2-->>App: 원 사실 보존 최소 수정안 JSON (Diff 비교 & 로컬 바이트 재검증)
    end
    Teacher->>App: 수정 확정 → [📥 실명 재결합 NEIS CSV] / [📄 자체 점검 결과서 .hwpx]
```

### 4.2. 핵심 Interactions API 요청 코드 스니펫

```typescript
// Stage 1: 8~10명 배치 문맥형 기재 금지어 & 유의사항 감사 (thinking_level: minimal)
const stage1Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: `학교급: ${config.schoolLevel} / 영역: ${config.sectionName} (상한 ${config.maxBytes} Bytes)
아래 익명 처리된 학생별 학교생활기록부 초안을 교육부 「학교생활기록부 기재요령」 기준으로 정밀 감사해 JSON으로 반환해줘.
특히 정규식으로 잡기 어려운 아래 문맥 위반을 집중 탐지해줘:
1. 부모·친인척의 직업 및 사회·경제적 지위 간접 암시 (예: "어머니가 운영하시는...", "아버지 회사에서...")
2. 학교 밖 사교육·외부 경시대회·사설 영재원·특정 대학/기관 우회 기재
3. 소논문 투고, 특허/지식재산권 출원, 석차·등급 직접 언급, 도서명·저자명 부적절 기재
4. 교육적으로 부적절한 부정적 단정 표현 (변화 가능성 없는 낙인 표현)
5. 명백한 비문·맞춤법 오류·주어-서술어 호응 오류

감사 대상 (익명 번호):
${JSON.stringify(anonymizedBatch)}`,
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: batchAuditFindingJsonSchema,
  },
  generation_config: { thinking_level: "minimal" },
});
```

```typescript
// Stage 2 (선택): 원 사실 보존 최소 수정안 Diff 제안 (thinking_level: high)
const stage2Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: `학생(${anonId})의 생기부 초안에서 아래 지적 사항만 최소한으로 수정해줘.
- 절대 금지: 원문에 없는 활동, 역량, 도서, 수치를 새로 지어내지 말 것.
- 필수 조건: ① 모든 기재 금지 표현을 교육적·일반적 표현으로 순화, ② 평서형 명사형 어미(~함., ~임., ~음.)로 통일, ③ NEIS UTF-8 기준 ${config.maxBytes} Bytes 이하(여유 있게 ${config.maxBytes - 30} Bytes 이내 권장)로 자연스럽게 압축.

원문:
${studentDraft}

지적된 위반/유의 항목:
${JSON.stringify(detectedFindings)}`,
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: rewriteSuggestionJsonSchema,
  },
  generation_config: { thinking_level: "high" },
});
```

---

## 5. 핵심 데이터 모델 및 감사 리포트 스키마

| 데이터 모델 | 주요 필드 | 역할 |
| :--- | :--- | :--- |
| **`StudentRecordRow`** | `anonId`, `originalText`, `editedText`, `byteCount`, `byteStatus`(`"OK"` \| `"NEAR_LIMIT"` \| `"OVER_LIMIT"`), `resolved` | 학생별 원문·수정본 및 실시간 NEIS 바이트 상태 |
| **`LocalAuditFlags`** | `overByteAmount`, `regexMatches[]`(`category`, `matchedText`, `start`, `end`), `endingViolations[]`, `specialCharIssues[]` | Layer 1 오프라인 즉시 검사 결과 |
| **`SimilarityPair`** | `anonIdA`, `anonIdB`, `overallScore`, `overlappingSentences[]` | 학생 간 복붙·문장 중복 쌍 리스트 |
| **`AiAuditFinding`** | `anonId`, `severity`(`"CRITICAL"` \| `"WARNING"` \| `"STYLE"`), `category`(`"FORBIDDEN_CONTEXT"` \| `"PARENT_INFO"` \| `"EXTERNAL_ACTIVITY"` \| `"NEGATIVE_TONE"` \| `"GRAMMAR"`), `quote`, `reason`, `policyReference` | Layer 2 문맥형 기재요령 위반 진단 |
| **`RewriteSuggestion`** | `anonId`, `suggestedText`, `verifiedBytes`, `changeSummary[]` | 원문 ↔ 수정안 Diff 비교 및 원클릭 적용(적용 전 로컬 바이트 재검증) |

---

## 6. 출력 엔진 설계 (NEIS 호환 CSV & 자체 점검 결과서 `.hwpx`)

### 6.1. 나이스(NEIS) 재업로드용 CSV & 셀 복사
* 수정이 완료된 `editedText`를 브라우저 로컬 메모리(`LocalRosterMap`)의 원래 `반 / 번호 / 성명` 열과 **오직 클라이언트 내부에서만 재결합**하여 `UTF-8 BOM` CSV로 내려받습니다(엑셀 한글 깨짐 방지).
* 한 명씩 나이스 입력창에 바로 붙여넣을 수 있도록 각 학생 카드 상단에 `[📋 수정본 복사 (1,428 / 1,500 B)]` 원클릭 버튼을 제공합니다.

### 6.2. 교내 교차점검 증빙용 생기부 자체 점검 결과서 `.hwpx` (`auditReportHwpxBuilder.ts`)
학기말 학교 내부 생기부 점검(교차점검·학업성적관리위원회 보고) 시 제출할 수 있는 **익명 집계 기반 점검 결과서(`.hwpx`)**를 `JSZip` + OWPML(KS X 6101)로 생성합니다.

* **`mimetype` 무압축(`STORE`) 최우선 배치**, A4 공문 여백(`left/right=5669`, `top/bottom=4252` HWPUNIT), XML 특수문자 이스케이프 준수.
* **문서 구성**:
  1. 점검 개요 표 (`점검 일시 | 학교급·영역 | 점검 대상 인원 | 바이트 상한 기준 | 점검자`)
  2. **유형별 적발 및 보완 조치 요약 표(`<hp:tbl>`)** (`기재 금지어`, `문맥 유의 표현`, `바이트 초과`, `문장 중복 쌍`, `어미·맞춤법 오류`별 적발 건수 / 조치 완료 건수 / 잔여 건수)
  3. 주요 보완 사례(익명 번호 기준) 및 담당 교사·교차 점검자 확인 서명란 표.

---

## 7. UI/UX 화면 구성 명세 및 프로젝트 디렉토리 구조 (`neis-audit/`)

### 화면 레이아웃
* **상단 KPI 요약 바**: `총 점검 124명` · `🚨 기재금지 6건` · `📏 바이트초과 9건` · `🧬 중복의심 4쌍` · `✏️ 어미오류 11건` · `[📥 NEIS CSV]` · `[📄 자체점검 결과서 .hwpx]`
* **좌측 학생 리스트 패널 (32%)**: 필터 칩(`전체` / `치명 위반` / `바이트 초과` / `중복 의심` / `미해결`), 각 행에 `번호(로컬 실명 토글) + 바이트 게이지 바 + 위반 아이콘` 표시
* **우측 감사 & Diff 편집 워크스페이스 (68%)**:
  * **실시간 에디터**: 본문 수정 시 매 키 입력마다 NEIS 바이트(`1,412 / 1,500 B`)와 1차 금지어·어미 하이라이트가 실시간 갱신
  * **지적 사항 카드 목록**: `Layer 1(로컬)`과 `Layer 2(AI 문맥)` 배지를 구분 표시하고, `[✨ 최소 수정안 제안]` 클릭 시 원문 ↔ 수정안 인라인 Diff(삭제 빨강 / 추가 초록) 비교 후 `[적용]`
  * **유사 학생 병렬 비교 모달**: 중복 의심 배지 클릭 시 `학생 04`와 `학생 19`의 본문을 좌우 나란히 띄우고 겹치는 문장만 노란색으로 강조해 그 자리에서 즉시 차별화 수정

### 프로젝트 디렉토리 구조

```text
neis-audit/
├── index.html
├── package.json                        # react, vite, tailwindcss, @google/genai, zod, papaparse, jszip, idb, lucide-react, vitest
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── main.tsx
    ├── App.tsx                         # 보안 고지 + KPI 바 + 2-Pane 감사·Diff 워크스페이스
    ├── types/
    │   └── neisAudit.ts                # SchoolLevelPreset, StudentRecordRow, LocalAuditFlags, SimilarityPair, AiAuditFinding
    ├── constants/
    │   ├── neisPresets.ts              # 초·중·고 영역별 NEIS 바이트 상한 프리셋 (1500B / 2100B 등)
    │   └── forbiddenDictionary.ts      # 1차 기재 금지어·공인어학·교외상·어미 정규식 사전
    ├── schemas/
    │   └── auditSchemas.ts             # Stage 1~3 JSON Schema & Zod 검증기
    ├── services/
    │   ├── local/
    │   │   ├── neisByteCounter.ts      # NEIS 공식 UTF-8 바이트 계산기 (한글 3B / ASCII 1B / 줄바꿈 2B)
    │   │   ├── forbiddenRuleEngine.ts  # 1차 금지어·특수문자·명사형 어미 혼용 검사기
    │   │   ├── similarityMatrix.ts     # 문장 3-gram Cosine/Jaccard 유사도 매트릭스 & 중복 클러스터 추출
    │   │   └── localAnonymizer.ts      # 학번·성명 로컬 분리 & 본문 실명 자동 마스킹 Zero-PII 게이트
    │   ├── csv/
    │   │   ├── neisCsvParser.ts        # 나이스 일괄입력 CSV/엑셀 붙여넣기 파서 (UTF-8/EUC-KR)
    │   │   └── neisCsvExporter.ts      # 로컬 실명 재결합 UTF-8 BOM CSV 내보내기
    │   ├── gemini/
    │   │   ├── geminiClient.ts         # @google/genai 래퍼, 429 지수 백오프 & 순차 폴백
    │   │   ├── auditBatchQueue.ts      # 8~10명 배치 큐(최대 2병렬) + IndexedDB 체크포인트 이어하기
    │   │   └── rewriteService.ts       # Stage 2 원 사실 보존 최소 수정안 Diff 생성기
    │   ├── hwpx/
    │   │   ├── auditReportHwpxBuilder.ts # 교내 교차점검 증빙용 자체 점검 결과서 .hwpx 빌더 (mimetype STORE)
    │   │   ├── xmlEscape.ts
    │   │   └── templates/              # containerXml.ts, contentHpf.ts, headerXml.ts, reportSectionXml.ts
    │   └── storage/
    │       └── auditSessionDb.ts       # IndexedDB 배치 체크포인트 · 커스텀 금지어 사전 저장
    ├── hooks/
    │   ├── useLocalAudit.ts            # 실시간 NEIS 바이트 · 1차 금지어 · 유사도 재계산 훅
    │   └── useAiAuditQueue.ts          # Stage 1~3 배치 진행률 · 일시정지 · 이어하기 · Diff 제안 훅
    ├── components/
    │   ├── PrivacyNoticeBanner.tsx     # Zero-PII 안내 + 오프라인 1차 단독 모드 전환 스위치
    │   ├── ImportAndPresetPanel.tsx    # CSV 업로드/붙여넣기 + 학교급·영역 바이트 프리셋 선택
    │   ├── AuditSummaryKpiBar.tsx      # 상단 5대 지표 KPI 바 & 내보내기 버튼
    │   ├── StudentFilterList.tsx       # 좌측 학생 리스트 + 바이트 게이지 + 위반 필터
    │   ├── DiffEditorPane.tsx          # 우측 실시간 바이트 에디터 + 지적 카드 + 인라인 Diff 비교
    │   └── SimilarityCompareModal.tsx  # 복붙 의심 학생 쌍 좌우 병렬 비교·수정 모달
    └── __tests__/
        ├── neisByteCounter.test.ts     # 한글·영문·숫자·줄바꿈(\n, \r\n)·이모지 NEIS 바이트 정확도 테스트
        ├── forbiddenRuleEngine.test.ts # 공인어학·교외상·어미 혼용 탐지 단위 테스트
        ├── similarityMatrix.test.ts    # 80% 유사 문장 쌍 탐지 및 오탐 방지 테스트
        ├── localAnonymizer.test.ts     # API 페이로드 내 실명·학번 0건 단언 테스트
        └── auditReportHwpxBuilder.test.ts # .hwpx ZIP 구조(mimetype STORE) 및 XML 유효성 테스트
```

---

## 8. 단계별 개발 로드맵 및 검증 체크리스트

```mermaid
flowchart LR
    P1["Phase 1<br/>NEIS 바이트 · 1차 금지어 ·<br/>유사도 & 익명화 엔진"] --> P2["Phase 2<br/>CSV 입출력 &<br/>오프라인 1차 감사 UI"]
    P2 --> P3["Phase 3<br/>Stage 1~3 Gemini 배치<br/>문맥 감사 & Diff 교정"]
    P3 --> P4["Phase 4<br/>유사 비교 모달 &<br/>자체 점검서 .hwpx"]
    P4 --> P5["Phase 5<br/>Vitest/Playwright 검증 &<br/>배포"]
```

### 검증 체크리스트
* **자동화 검증 (`npx vitest run` / Playwright)**:
  * `neisByteCounter`: 한글 500자(`1,500B`), 한글 499자 + 줄바꿈 1회(`1,499B`), 한글 500자 + 줄바꿈 1회(`1,502B` 초과) 경계값 1바이트 오차 없음 검증.
  * `localAnonymizer`: CSV에 포함된 30명의 실명·학번 및 본문 속 `"김민수 학생은"` 문자열이 API 요청 페이로드에서 100% 제거·치환됨을 단언 검증.
  * `similarityMatrix`: 100명 모의 데이터 중 의도적으로 2문장을 복사한 3쌍을 정확히 탐지하고, 단순 교과 공통 용어(`"이차방정식"`, `"탐구함."`)는 오탐하지 않는지 검증.
  * `auditReportHwpxBuilder`: `mimetype` 무압축 최우선 배치, XML well-formedness 및 특수문자 이스케이프 검증.
  * Playwright E2E: API 키 없이 오프라인 1차 감사 단독 모드 동작, Diff 적용 후 바이트 즉시 재계산, 유사 학생 병렬 비교 모달, NEIS CSV 및 `.hwpx` 다운로드 트리거 확인.
* **수동 실사용 검증**: 기재요령 위반 10종(TOEIC, 아버지 병원, S대 연구실, 소논문, 특허 출원, 전교 1등, 바이트 1,540B 초과, 복붙 쌍, `~했다.` 어미 혼용, 부정 단정 표현)을 섞은 가상의 30명 세특 CSV를 투입해 ① 10종 위반이 누락 없이 검출되는지, ② 수정안 제안 시 원문에 없는 허위 활동이 추가되지 않는지, ③ 한컴 한글에서 `자체 점검 결과서.hwpx`와 엑셀에서 `NEIS 재업로드 CSV`가 깨짐 없이 열리는지 확인.
