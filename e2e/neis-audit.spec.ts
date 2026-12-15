import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe('NeisAudit E2E — 오프라인 1차 감사, 실시간 바이트, Diff, 병렬 비교, 내보내기 & AI 모의 검증', () => {
  test('오프라인 1차 감사 단독 모드 전체 워크플로우 + CSV/.hwpx 다운로드 + 스크린샷 캡처', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto('/');

    // 1) 초기 화면 Zero-PII 안내 및 오프라인 모드 기본 활성화 확인
    await expect(page.getByRole('heading', { name: 'NeisAudit' })).toBeVisible();
    await expect(page.getByText('Zero-PII 로컬 게이트')).toBeVisible();

    // 2) 30명 검증 샘플 불러오기 (API 키 0개, 100% 오프라인)
    await page.getByRole('button', { name: /30명 검증 샘플 불러오기/ }).click();

    // KPI 바 지표 확인: 30명, 바이트초과 1명, 중복의심 3쌍
    await expect(page.getByText('30명').first()).toBeVisible();
    await expect(page.getByText('1명').first()).toBeVisible();
    await expect(page.getByText('3쌍').first()).toBeVisible();

    // 학생 01 본문에서 TOEIC 금지어 탐지 + 실명 자동 마스킹 안내 확인
    await expect(page.getByText('공인어학시험', { exact: true })).toBeVisible();
    await expect(page.getByText(/식별정보 1건 자동 마스킹/).first()).toBeVisible();

    // 스크린샷 1: 메인 2-Pane 감사 워크스페이스
    await page.screenshot({
      path: '/Users/kimhongnyeon/.gemini/antigravity/brain/c2b2912c-7ede-452b-a98e-36067e1d0f54/screenshot_workspace.png',
      fullPage: false,
    });

    // 3) 바이트 초과 필터 → 학생 07 선택 → 편집 후 바이트 즉시 재계산 검증
    await page.getByRole('button', { name: '바이트 초과', exact: true }).click();
    await page.getByRole('button', { name: /학생 07/ }).click();
    const byteCounter = page.getByTestId('live-byte-counter');
    await expect(byteCounter).toContainText('초과');

    const editor = page.locator('#neis-draft-editor');
    await editor.fill(
      '지수함수와 로그함수의 성질을 실생활 반감기 모델에 적용해 스스로 검증하고 그래프 시뮬레이션 자료를 완성함.'
    );
    await expect(byteCounter).toContainText('입력 가능');

    // 4) 어미·형식 오류 학생 09 → 로컬 어미·형식 정리 Diff 적용 후 재계산 확인
    await page.getByRole('button', { name: '어미·형식', exact: true }).click();
    await page.getByRole('button', { name: /학생 09/ }).click();
    await page.getByRole('button', { name: '로컬 어미·형식 정리' }).click();
    await expect(page.getByText('로컬 어미·형식 자동 정리 Diff 비교')).toBeVisible();
    await page.getByRole('button', { name: '수정안 적용' }).click();
    await expect(editor).not.toContainText('★');

    // 5) 중복 의심 필터 → 학생 08 선택 → 유사 학생 병렬 비교 모달 (<dialog>) 열기 & 실시간 수정
    await page.getByRole('button', { name: '중복 의심', exact: true }).click();
    await page.getByRole('button', { name: /학생 08/ }).click();
    await page.getByRole('button', { name: /학생 19.*병렬 비교/ }).click();

    const simDialog = page.locator('dialog[open]');
    await expect(simDialog).toBeVisible();
    const liveSimBadge = page.getByTestId('modal-live-similarity');
    await expect(liveSimBadge).toContainText('중복 문장 2건');

    // 스크린샷 2: 유사 학생 병렬 비교 모달
    await page.screenshot({
      path: '/Users/kimhongnyeon/.gemini/antigravity/brain/c2b2912c-7ede-452b-a98e-36067e1d0f54/screenshot_similarity_modal.png',
      fullPage: false,
    });

    // 모달 안에서 학생 B 본문을 차별화하면 중복 문장이 즉시 0건으로 해소됨
    await simDialog
      .locator('#sim-edit-b')
      .fill(
        '방과 후 학습 공동체에서 삼각비 도형 측정 오차를 직접 실험하고 독자적인 보정 표를 작성해 발표함.'
      );
    await expect(liveSimBadge).toContainText('중복 문장 0건');

    await simDialog.getByRole('button', { name: '병렬 비교 닫기' }).click();
    await expect(simDialog).not.toBeVisible();

    // 6) NEIS CSV 다운로드 검증 (UTF-8 BOM + 로컬 실명 재결합 확인)
    const csvDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'NEIS CSV' }).click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toContain('_NEIS업로드용_');
    const csvPath = await csvDownload.path();
    expect(csvPath).not.toBeNull();
    const csvBuf = readFileSync(csvPath!);
    // UTF-8 BOM (EF BB BF) 확인
    expect(csvBuf[0]).toBe(0xef);
    expect(csvBuf[1]).toBe(0xbb);
    expect(csvBuf[2]).toBe(0xbf);
    const csvText = csvBuf.toString('utf8');
    expect(csvText).toContain('김민수');
    expect(csvText).toContain('20301');

    // 7) 자체 점검 결과서 .hwpx 다운로드 검증 (PK ZIP 헤더 + mimetype 무압축 STORE 확인)
    const hwpxDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /자체점검 결과서 \.hwpx/ }).click();
    const hwpxDownload = await hwpxDownloadPromise;
    expect(hwpxDownload.suggestedFilename()).toContain('_자체점검결과서_');
    const hwpxPath = await hwpxDownload.path();
    expect(hwpxPath).not.toBeNull();
    const hwpxBuf = readFileSync(hwpxPath!);
    expect(hwpxBuf[0]).toBe(0x50); // P
    expect(hwpxBuf[1]).toBe(0x4b); // K
    expect(hwpxBuf[8]).toBe(0x00); // STORE 무압축
    expect(hwpxBuf.subarray(30, 38).toString('ascii')).toBe('mimetype');

    // 콘솔·페이지 에러 0건 확인
    expect(consoleErrors).toEqual([]);
  });

  test('AI 2차 문맥 감사 연동 모드(Mocked Gemini Interactions API): Stage 1/3 문맥 위반 + Stage 2 Diff 적용 + Zero-PII 페이로드 단언', async ({
    page,
  }) => {
    const interceptedInputs: string[] = [];

    // Google Generative Language API (Interactions endpoint) 모의 응답 인터셉트
    await page.route('**/generativelanguage.googleapis.com/**', async (route) => {
      const req = route.request();
      const postData = req.postData() ?? '';
      interceptedInputs.push(postData);

      // Zero-PII 확인: 실제 학생 실명/학번이 외부 API 요청 본문에 단 1건도 포함되지 않음
      expect(postData).not.toContain('김민수');
      expect(postData).not.toContain('이서연');
      expect(postData).not.toContain('오하린');
      expect(postData).not.toContain('20301');

      // Stage 3 code_execution 요청
      if (postData.includes('code_execution')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'mock-stage3',
            status: 'completed',
            steps: [
              {
                type: 'code_execution_call',
                arguments: { code: 'print("avg_util=31.2%")' },
              },
              {
                type: 'code_execution_result',
                result: 'avg_util=31.2%',
              },
              {
                type: 'model_output',
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      totalStudents: 30,
                      studentsWithAnyIssue: 12,
                      criticalCount: 7,
                      warningCount: 3,
                      styleCount: 2,
                      overByteCount: 1,
                      similarityPairCount: 3,
                      avgByteUtilizationPct: 31.2,
                      maxByteUsed: 1620,
                      minByteUsed: 280,
                      categoryBreakdown: [
                        { category: '기재금지·문맥위반', count: 7, ratioPct: 58.3 },
                        { category: '문장중복', count: 3, ratioPct: 25.0 },
                        { category: '어미·형식오류', count: 2, ratioPct: 16.7 },
                      ],
                      executiveSummary:
                        '총 30명 중 12명에서 보완 필요 항목이 탐지되었으며, 부모 직업 암시 및 부정 단정 표현 등 문맥 위반 2건을 우선 순화할 것을 권장함.',
                    }),
                  },
                ],
              },
            ],
          }),
        });
        return;
      }

      // Stage 2 최소 수정안 요청
      if (postData.includes('최소한으로 수정해줘')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'mock-stage2',
            status: 'completed',
            steps: [
              {
                type: 'model_output',
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      suggestedText:
                        '삼각함수의 주기성을 생체 리듬과 심전도 파형 분석에 연결하여 탐구 보고서를 작성함. 공개된 의료 데이터 사례를 참고하여 주기 함수 모델링의 한계와 보정 방법을 도출함. 수학적 모델링 결과를 시각 자료로 명료하게 설명하여 급우들의 이해를 높임.',
                      changeSummary: [
                        '부모 직업 및 운영 기관 암시 구절("아버지께서 원장으로 운영하시는 정형외과 병원")을 일반 표현("공개된 의료 데이터 사례")으로 순화함.',
                        '원문의 삼각함수·심전도 파형 탐구 사실은 변경 없이 보존함.',
                      ],
                    }),
                  },
                ],
              },
            ],
          }),
        });
        return;
      }

      // Stage 1 배치 문맥 감사 요청
      const findings = [];
      if (postData.includes('학생 02')) {
        findings.push({
          anonId: '학생 02',
          severity: 'CRITICAL',
          category: 'PARENT_INFO',
          quote: '아버지께서 원장으로 운영하시는 정형외과 병원',
          reason: '부모의 직업 및 사회·경제적 지위를 직접 암시하는 표현으로 기재 금지 대상입니다.',
          policyReference: '교육부 생기부 기재요령 — 부모의 사회·경제적 지위 암시 기재 금지',
        });
      }
      if (postData.includes('학생 10')) {
        findings.push({
          anonId: '학생 10',
          severity: 'WARNING',
          category: 'NEGATIVE_TONE',
          quote: '앞으로도 수학 교과 성취 향상을 기대하기 어려움',
          reason: '변화 가능성을 배제한 부정적 단정 표현은 성장 가능성과 지도 방향 중심으로 완화해야 합니다.',
          policyReference: '교육부 생기부 기재요령 — 학생 성장 중심 서술 원칙',
        });
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'mock-stage1',
          status: 'completed',
          steps: [
            {
              type: 'model_output',
              content: [{ type: 'text', text: JSON.stringify({ findings }) }],
            },
          ],
        }),
      });
    });

    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto('/');

    // 30명 샘플 로드 후 AI 2차 문맥 연동 모드 전환 + 모의 API 키 입력
    await page.getByRole('button', { name: /30명 검증 샘플 불러오기/ }).click();
    await page.getByRole('button', { name: 'AI 2차 문맥 연동' }).click();
    await page.locator('#gemini-api-key').fill('AIzaMockTestKeyForE2EOnly12345');

    // Stage 1~3 실행
    await page.getByRole('button', { name: 'AI 문맥 정밀 감사' }).click();
    await expect(page.getByRole('button', { name: 'AI 통계 검산' })).toBeVisible({
      timeout: 15000,
    });

    // 학생 02 선택 → Layer 2 AI 문맥 위반(부모·가족 지위 암시) 카드 확인
    await page.getByRole('button', { name: /학생 02/ }).click();
    await expect(page.getByText('Layer 2 AI 문맥')).toBeVisible();
    await expect(page.getByText(/부모·가족 지위 암시/)).toBeVisible();

    // Stage 2 최소 수정안 Diff 제안 요청 & 적용 확인
    await page.getByRole('button', { name: '최소 수정안 Diff 제안' }).click();
    await expect(page.getByText(/AI 최소 수정안 Diff 비교/)).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: '수정안 적용' }).click();
    await expect(page.locator('#neis-draft-editor')).not.toContainText('아버지께서 원장으로');
    await expect(page.locator('#neis-draft-editor')).toContainText('공개된 의료 데이터 사례');

    // Stage 3 품질 통계 모달 확인
    await page.getByRole('button', { name: 'AI 통계 검산' }).click();
    const statsDialog = page.locator('dialog[open]');
    await expect(statsDialog).toBeVisible();
    await expect(statsDialog).toContainText('31.2%');
    await statsDialog.getByRole('button', { name: '통계 리포트 닫기' }).click();

    expect(interceptedInputs.length).toBeGreaterThanOrEqual(5);
  });
});
