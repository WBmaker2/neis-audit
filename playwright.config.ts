import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

function findFallbackChromiumExecutable(): string | undefined {
  const cacheDir = join(homedir(), 'Library', 'Caches', 'ms-playwright');
  if (!existsSync(cacheDir)) return undefined;
  const entries = readdirSync(cacheDir)
    .filter((d) => d.startsWith('chromium_headless_shell-'))
    .sort()
    .reverse();
  for (const dir of entries) {
    const candidate = join(
      cacheDir,
      dir,
      'chrome-headless-shell-mac-arm64',
      'chrome-headless-shell'
    );
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

const fallbackExec = findFallbackChromiumExecutable();

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4197',
    trace: 'off',
    screenshot: 'only-on-failure',
    launchOptions: fallbackExec ? { executablePath: fallbackExec } : undefined,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run preview -- --port 4197 --host 127.0.0.1 --strictPort',
    url: 'http://127.0.0.1:4197',
    reuseExistingServer: false,
    timeout: 60000,
  },
});
