import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.describe('NeisAudit v2.0 E2E — 오프라인 1차 감사, 예외 승인, 일괄 정리·Undo, 교차점검, 익명 자동저장, AI 차별화', () => {
  test('오프라인 워크플로우 + 예외 승인 + 일괄 정리/Undo + 단축키 + CSV/.hwpx/교차점검 패키지 + 익명 임시저장 복구', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto('/');

    // 1) 초기 화면 Zero-PII 안내 확인 & 30명 샘플 불러오기
    await expect(page.getByRole('heading', { name: 'NeisAudit' })).toBeVisible();
    await page.getByRole('button', { name: /30명 검증 샘플 불러오기/ }).click();

    await expect(page.getByText('30명').first()).toBeVisible();
    await expect(page.getByText('1명').first()).toBeVisible();
    await expect(page.getByText('3쌍').first()).toBeVisible();
    await expect(page.getByText('공인어학시험', { exact: true })).toBeVisible();

    // 2) 예외 승인(Allowlist) 동작 확인 → 해제 복원
    await page.getByRole('button', { name: '예외 승인' }).first().click();
    await expect(page.getByText(/예외 승인\(오탐 무시\)된 항목/)).toBeVisible();
    await page.getByRole('button', { name: '해제', exact: true }).click();
    await expect(page.getByText('공인어학시험', { exact: true })).toBeVisible();

    // 3) 일괄 정리(Bulk Fix) 모달 → 전체 적용 → Undo 복원 확인
    await page.getByRole('button', { name: '일괄 정리' }).click();
    const bulkDialog = page.locator('dialog[open]');
    await expect(bulkDialog).toBeVisible();
    await bulkDialog.getByRole('button', { name: /명 일괄 정리 적용/ }).click();
    await expect(bulkDialog).not.toBeVisible();

    // Undo 버튼 활성화 확인 후 실행 취소 테스트
    const undoBtn = page.getByRole('button', { name: '실행 취소' });
    await expect(undoBtn).toBeEnabled();
    await undoBtn.click();

    // 4) 단축키 Alt+ArrowDown 이동 & 복사 후 다음 버튼 확인
    await page.keyboard.press('Alt+ArrowDown');
    await expect(page.getByRole('heading', { name: '학생 02' })).toBeVisible();

    // 스크린샷 1: v4.0 업그레이드 라이트 메인 2-Pane 워크스페이스
    await page.screenshot({
      path: '/Users/kimhongnyeon/.gemini/antigravity/brain/a0411fff-cda4-44fb-9696-b99777cfc3f1/screenshot_workspace_v4_light.png',
      fullPage: false,
    });

    // 4.5) 다크 테마 & 에디터 글자 크기 확대 토글 검증 + 다크 스크린샷
    await page.getByRole('button', { name: '다크 테마로 전환' }).click();
    await expect(page.locator('html')).toHaveClass(/theme-dark/);
    await page.waitForTimeout(260);
    await page.screenshot({
      path: '/Users/kimhongnyeon/.gemini/antigravity/brain/a0411fff-cda4-44fb-9696-b99777cfc3f1/screenshot_workspace_v4_dark.png',
      fullPage: false,
    });
    await page.getByRole('button', { name: '라이트 테마로 전환' }).click();

    // 4.6) 오프라인 학급 통계 대시보드 확인
    await page.getByRole('button', { name: '학급 통계' }).click();
    const analyticsDialog = page.locator('dialog[open]');
    await expect(analyticsDialog).toBeVisible();
    await expect(analyticsDialog.getByText('NEIS 바이트 활용률 구간별 학생 분포')).toBeVisible();
    await analyticsDialog.getByRole('button', { name: '학급 통계 닫기' }).click();

    // 5) 바이트 초과 학생 07 수정 → 즉시 재계산
    await page.getByRole('button', { name: '바이트 초과', exact: true }).click();
    await page.getByRole('button', { name: /학생 07/ }).click();
    const byteCounter = page.getByTestId('live-byte-counter');
    await expect(byteCounter).toContainText('초과');

    const editor = page.locator('#neis-draft-editor');
    await editor.fill(
      '지수함수와 로그함수의 성질을 실생활 반감기 모델에 적용해 스스로 검증하고 그래프 시뮬레이션 자료를 완성함.'
    );
    await expect(byteCounter).toContainText('입력 가능');

    // 6) 유사 학생 병렬 비교 모달 오픈 및 실시간 차별화 수정
    await page.getByRole('button', { name: '중복 의심', exact: true }).click();
    await page.getByRole('button', { name: /학생 08/ }).click();
    await page.getByRole('button', { name: /학생 19.*병렬 비교/ }).click();

    const simDialog = page.locator('dialog[open]');
    await expect(simDialog).toBeVisible();
    const liveSimBadge = page.getByTestId('modal-live-similarity');
    await expect(liveSimBadge).toContainText('중복 문장 2건');

    await simDialog
      .locator('#sim-edit-b')
      .fill(
        '방과 후 학습 공동체에서 삼각비 도형 측정 오차를 직접 실험하고 독자적인 보정 표를 작성해 발표함.'
      );
    await expect(liveSimBadge).toContainText('중복 문장 0건');
    await simDialog.getByRole('button', { name: '병렬 비교 닫기' }).click();

    // 7) [점검 도구] → 교차점검 익명 패키지(.neisaudit.json) 다운로드 및 Zero-PII 검증
    await page.getByRole('button', { name: /점검 도구/ }).click();
    await page.getByRole('menuitem', { name: /교차점검 패키지/ }).click();
    const peerDialog = page.locator('dialog[open]');
    await expect(peerDialog).toBeVisible();
    await peerDialog.locator('#peer-reviewer-input').fill('박교차 교사');
    const peerDownloadPromise = page.waitForEvent('download');
    await peerDialog.getByRole('button', { name: /익명 교차점검 패키지 내려받기/ }).click();
    const peerDownload = await peerDownloadPromise;
    expect(peerDownload.suggestedFilename()).toContain('.neisaudit.json');
    const peerPath = await peerDownload.path();
    const peerJsonText = readFileSync(peerPath!, 'utf8');
    expect(peerJsonText).not.toContain('김민수');
    expect(peerJsonText).not.toContain('20301');
    expect(peerJsonText).toContain('박교차 교사');
    await peerDialog.getByRole('button', { name: '교차점검 모달 닫기' }).click();

    // 8) [내보내기] 드롭다운 → NEIS CSV, NEIS XLSX & 자체점검 결과서 .hwpx 다운로드 검증
    await page.getByRole('button', { name: '내보내기' }).click();
    const csvDownloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: /NEIS CSV/ }).click();
    const csvDownload = await csvDownloadPromise;
    const csvBuf = readFileSync((await csvDownload.path())!);
    expect(csvBuf[0]).toBe(0xef);
    expect(csvBuf[1]).toBe(0xbb);
    expect(csvBuf[2]).toBe(0xbf);
    expect(csvBuf.toString('utf8')).toContain('김민수');

    await page.getByRole('button', { name: '내보내기' }).click();
    const xlsxDownloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: /NEIS XLSX/ }).click();
    const xlsxDownload = await xlsxDownloadPromise;
    expect(xlsxDownload.suggestedFilename()).toContain('.xlsx');
    const xlsxBuf = readFileSync((await xlsxDownload.path())!);
    expect(xlsxBuf[0]).toBe(0x50);
    expect(xlsxBuf[1]).toBe(0x4b);

    await page.getByRole('button', { name: '내보내기' }).click();
    const hwpxDownloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: /자체점검 결과서/ }).click();
    const hwpxDownload = await hwpxDownloadPromise;
    const hwpxBuf = readFileSync((await hwpxDownload.path())!);
    expect(hwpxBuf[0]).toBe(0x50);
    expect(hwpxBuf[1]).toBe(0x4b);
    expect(hwpxBuf[8]).toBe(0x00);

    // 8.5) [점검 도구] → 중복 그룹 클러스터, 전체 찾기/바꾸기, 집중 붙여넣기, 워크스페이스 저장 확인
    await page.getByRole('button', { name: /점검 도구/ }).click();
    await page.getByRole('menuitem', { name: /중복 그룹 클러스터/ }).click();
    const clusterDialog = page.locator('dialog[open]');
    await expect(clusterDialog).toBeVisible();
    await clusterDialog.getByRole('button', { name: '중복 클러스터 닫기' }).click();

    await page.getByRole('button', { name: /점검 도구/ }).click();
    await page.getByRole('menuitem', { name: /학급 전체 찾기 및 바꾸기/ }).click();
    const findDialog = page.locator('dialog[open]');
    await expect(findDialog).toBeVisible();
    await findDialog.getByRole('button', { name: '찾기 및 바꾸기 닫기' }).click();

    await page.getByRole('button', { name: /점검 도구/ }).click();
    await page.getByRole('menuitem', { name: /NEIS 집중 붙여넣기/ }).click();
    const focusDialog = page.locator('dialog[open]');
    await expect(focusDialog).toBeVisible();
    await focusDialog.getByRole('button', { name: '집중 붙여넣기 닫기' }).click();

    await page.getByRole('button', { name: /워크스페이스/ }).click();
    const wsDialog = page.locator('dialog[open]');
    await expect(wsDialog).toBeVisible();
    await wsDialog.getByRole('button', { name: '현재 세션 저장' }).click();
    await expect(wsDialog.getByText(/저장된 익명 워크스페이스 \(1개\)/)).toBeVisible();
    await wsDialog.getByRole('button', { name: '워크스페이스 보관함 닫기' }).click();

    // 9) 500ms 디바운스 익명 자동저장 대기 후 새로고침 → 익명 편집본 복구 배너 검증
    await page.waitForTimeout(700);
    // beforeunload dialog 자동 수락
    page.on('dialog', (d) => d.accept());
    await page.reload();
    await expect(page.getByText(/이전 작업의 익명 임시저장본/)).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: '익명 편집본 이어하기' }).click();
    await expect(page.getByText('30명').first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('AI 2차 문맥 감사 + 병렬 비교 모달 내 AI 중복 차별화 제안 + Zero-PII 페이로드 단언', async ({
    page,
  }) => {
    await page.route('**/generativelanguage.googleapis.com/**', async (route) => {
      const postData = route.request().postData() ?? '';
      // Zero-PII 단언
      expect(postData).not.toContain('김민수');
      expect(postData).not.toContain('이서연');
      expect(postData).not.toContain('임지아');
      expect(postData).not.toContain('유태양');

      if (postData.includes('중복 문장이 탐지되었습니다')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'mock-diff-differentiate',
            status: 'completed',
            steps: [
              {
                type: 'model_output',
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      suggestedText:
                        '방과 후 학습 공동체에서 지수함수와 로그함수의 대칭 관계를 스스로 그래프로 확인하며 핵심 원리를 도식화함. 다양한 문제 풀이 전략을 노트에 정리하며 기초 수학 역량을 차근차근 다짐.',
                      changeSummary: [
                        '학생 08과 겹치던 2개 문장의 어휘와 문장 구조를 원 사실 범위 내에서 차별화함.',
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

      if (postData.includes('code_execution')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'mock-stage3',
            status: 'completed',
            steps: [
              { type: 'code_execution_call', arguments: { code: 'print("ok")' } },
              { type: 'code_execution_result', result: 'ok' },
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
                      categoryBreakdown: [{ category: '기재금지', count: 7, ratioPct: 58.3 }],
                      executiveSummary: '총 30명 점검 완료.',
                    }),
                  },
                ],
              },
            ],
          }),
        });
        return;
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
              content: [{ type: 'text', text: JSON.stringify({ findings: [] }) }],
            },
          ],
        }),
      });
    });

    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto('/');
    await page.getByRole('button', { name: /30명 검증 샘플 불러오기/ }).click();
    await page.getByRole('button', { name: 'AI 2차 문맥 연동' }).click();
    await page.locator('#gemini-api-key').fill('AIzaMockKeyForDiffTest12345');

    // 중복 의심 → 학생 08 → 학생 19 병렬 비교 → AI 차별화 제안 클릭 → 적용 후 중복 문장 0건 확인
    await page.getByRole('button', { name: '중복 의심', exact: true }).click();
    await page.getByRole('button', { name: /학생 08/ }).click();
    await page.getByRole('button', { name: /학생 19.*병렬 비교/ }).click();

    const simDialog = page.locator('dialog[open]');
    await expect(simDialog).toBeVisible();
    await simDialog.getByRole('button', { name: /학생 19 AI 차별화 제안/ }).click();
    await expect(simDialog.getByText(/중복 문장 AI 차별화 Diff 제안/)).toBeVisible({
      timeout: 10000,
    });
    await simDialog.getByRole('button', { name: '차별화 수정안 적용' }).click();
    await expect(page.getByTestId('modal-live-similarity')).toContainText('중복 문장 0건');
    await simDialog.getByRole('button', { name: '병렬 비교 닫기' }).click();
  });
});
