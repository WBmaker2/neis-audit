import { GoogleGenAI } from '@google/genai';

export const AUDIT_MODEL = 'gemini-3.5-flash-lite';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export interface InteractionCallOptions {
  apiKey: string;
  input: string;
  systemInstruction?: string;
  thinkingLevel: ThinkingLevel;
  jsonSchema?: Record<string, unknown>;
  enableCodeExecution?: boolean;
  maxRetries?: number;
  signal?: AbortSignal;
  onRateLimitRetry?: (attempt: number, waitMs: number) => void;
}

export interface InteractionCallResult {
  outputText: string;
  codeExecutionLog: string | null;
  totalTokens?: number;
}

export class AuditAbortedError extends Error {
  constructor(message = '사용자가 감사 작업을 일시정지/중단했습니다.') {
    super(message);
    this.name = 'AuditAbortedError';
  }
}

export function isAbortError(err: unknown): boolean {
  return (
    err instanceof AuditAbortedError ||
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

export function isRateLimitError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('rate limit') ||
    msg.toLowerCase().includes('quota')
  );
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Google AI Studio API 키가 입력되지 않았습니다.');
  }
  return new GoogleGenAI({ apiKey: trimmed });
}

/**
 * Interactions API 응답 steps에서 Python code_execution 실행 코드와 출력을 추출합니다.
 */
export function extractCodeExecutionLog(interaction: unknown): string | null {
  if (!interaction || typeof interaction !== 'object') return null;
  const steps = (interaction as { steps?: unknown[] }).steps;
  if (!Array.isArray(steps)) return null;

  const blocks: string[] = [];
  let runIndex = 0;

  for (const rawStep of steps) {
    if (!rawStep || typeof rawStep !== 'object') continue;
    const step = rawStep as Record<string, unknown>;
    if (step.type === 'code_execution_call') {
      runIndex += 1;
      const args = step.arguments as { code?: string } | undefined;
      if (args?.code) {
        blocks.push(`[Python 검산 #${runIndex}]\n${args.code.trim()}`);
      }
    } else if (step.type === 'code_execution_result') {
      const val = step.result;
      const rendered =
        typeof val === 'string' ? val : val != null ? JSON.stringify(val, null, 2) : '';
      if (rendered.trim()) {
        blocks.push(`[실행 출력]\n${rendered.trim()}`);
      }
    }
  }

  return blocks.length > 0 ? blocks.join('\n\n') : null;
}

/**
 * Gemini 3.5 Flash-Lite Interactions API 호출 래퍼:
 * - store: false 로 학생 기록 서버 저장 옵트아웃
 * - 구형 파라미터(temperature, top_p, top_k) 완전 배제
 * - generation_config.thinking_level 만 단계별 제어
 * - 429 / RESOURCE_EXHAUSTED 시 지수 백오프 재시도
 */
export async function callGeminiInteraction(
  options: InteractionCallOptions
): Promise<InteractionCallResult> {
  const ai = createGeminiClient(options.apiKey);
  const maxRetries = options.maxRetries ?? 3;

  const requestPayload: Record<string, unknown> = {
    model: AUDIT_MODEL,
    input: options.input,
    store: false,
    generation_config: {
      thinking_level: options.thinkingLevel,
    },
  };

  if (options.systemInstruction) {
    requestPayload.system_instruction = options.systemInstruction;
  }

  if (options.enableCodeExecution) {
    requestPayload.tools = [{ type: 'code_execution' }];
  }

  if (options.jsonSchema) {
    requestPayload.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: options.jsonSchema,
    };
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (options.signal?.aborted) {
      throw new AuditAbortedError();
    }

    try {
      const createPromise = ai.interactions.create(
        requestPayload as Parameters<typeof ai.interactions.create>[0]
      );
      const interaction = options.signal
        ? await raceWithAbort(createPromise, options.signal)
        : await createPromise;

      const outputText = extractOutputText(interaction);
      const codeExecutionLog = extractCodeExecutionLog(interaction);
      const usage = (interaction as { usage?: { total_tokens?: number } }).usage;

      return {
        outputText,
        codeExecutionLog,
        totalTokens: usage?.total_tokens,
      };
    } catch (err) {
      if (isAbortError(err) || options.signal?.aborted) {
        throw new AuditAbortedError();
      }
      lastError = err;
      if (isRateLimitError(err) && attempt < maxRetries) {
        const waitMs = Math.min(2000 * Math.pow(2, attempt), 16000);
        options.onRateLimitRetry?.(attempt + 1, waitMs);
        await sleepWithAbort(waitMs, options.signal);
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini Interactions API 호출에 실패했습니다.');
}

function extractOutputText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const obj = interaction as {
    output_text?: string | null;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };

  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }

  if (Array.isArray(obj.steps)) {
    const texts: string[] = [];
    for (const step of obj.steps) {
      if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block.type === 'text' && typeof block.text === 'string') {
            texts.push(block.text);
          }
        }
      }
    }
    if (texts.length > 0) {
      return texts.join('\n').trim();
    }
  }

  return '';
}

export function parseJsonSafely<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const clean = fenceMatch ? fenceMatch[1].trim() : trimmed;
  return JSON.parse(clean) as T;
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new AuditAbortedError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new AuditAbortedError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AuditAbortedError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new AuditAbortedError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
