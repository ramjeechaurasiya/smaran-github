/**
 * Smaran AI Provider Adapter
 * Google Gemini official REST implementation with structured JSON schema support.
 * Server-side only; browser never sees the key.
 */

import { globalGeminiLimiter, getGeminiLimiterForModel } from './geminiRateLimiter.js';
import { MockAIProvider } from './mockProvider.js';
import { parseJsonTolerant } from '@smaran/shared';

export interface AIProvider {
  generate(
    prompt: string,
    schema?: any,
    timeoutMs?: number,
    options?: {
      onWaiting?: (msg: string) => void;
      onStarted?: () => void;
      purpose?: string;
      model?: string;
      generationConfig?: Record<string, any>;
    }
  ): Promise<any>;
  generateVision(
    prompt: string,
    inlineData: { mimeType: string; data: string },
    schema?: any,
    options?: { onWaiting?: (msg: string) => void; onStarted?: () => void; purpose?: string; model?: string }
  ): Promise<any>;
  getLastPrompt?(): string;
  getPromptHistory?(): string[];
  getLastGenerationConfig?(): Record<string, any> | undefined;
}

export interface GeminiCallRecord {
  operation: string;
  purpose?: string;
  tokensIn?: number;
  tokensOut?: number;
  durationMs: number;
  timestamp: number;
}
export const geminiCallHistory: GeminiCallRecord[] = [];

export function getGeminiCallHistory(): GeminiCallRecord[] {
  return [...geminiCallHistory];
}

export function clearGeminiCallHistory(): void {
  geminiCallHistory.length = 0;
}

/**
 * Resolves and sanitizes model name.
 * Retired models (e.g., gemini-1.5-flash, gemini-1.5-flash-8b, gemini-1.5-pro) are strictly
 * remapped to the canonical GEMINI_MODEL (default: gemini-3.5-flash-lite) so they can never be used.
 */
export function resolveModelName(requestedModel?: string | null): string {
  const canonicalModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  if (!requestedModel || !requestedModel.trim()) {
    return canonicalModel;
  }
  const clean = requestedModel.trim();
  if (clean.includes('gemini-1.5') || clean.includes('1.5-flash') || clean.includes('1.5-pro')) {
    console.warn(`[AI Provider] Retired model '${clean}' requested; remapped to canonical model '${canonicalModel}'.`);
    return canonicalModel;
  }
  return clean;
}

/**
 * Asserts that student data is never sent to a third-party AI provider (e.g. Groq, Cloudflare)
 * unless explicitly allowed by AI_ALLOW_THIRD_PARTY_FALLBACK=1.
 */
export function assertStudentDataPrivacy(providerName: string): void {
  const clean = (providerName || '').trim().toLowerCase();
  const isGeminiOrMock = clean.includes('gemini') || clean === 'mock';
  const allowedThirdParty = process.env.AI_ALLOW_THIRD_PARTY_FALLBACK === '1';

  if (!isGeminiOrMock && !allowedThirdParty) {
    const err: any = new Error(
      `[Privacy Guard] Student notes cannot be sent to third-party provider '${providerName}' without explicit AI_ALLOW_THIRD_PARTY_FALLBACK=1.`
    );
    err.code = 'AI_THIRD_PARTY_BLOCKED';
    err.status = 403;
    throw err;
  }
}

export class GeminiAIProvider implements AIProvider {
  private model: string;

  constructor() {
    assertStudentDataPrivacy('gemini');
    this.model = resolveModelName(process.env.GEMINI_MODEL || process.env.AI_MODEL_GENERATE || 'gemini-3.5-flash-lite');
    const fallbackEnv = process.env.GEMINI_FALLBACK_MODELS;
    if (fallbackEnv && fallbackEnv.trim()) {
      console.warn(`[AI Provider Warning] GEMINI_FALLBACK_MODELS is set in env: ${fallbackEnv}`);
    }
  }

  public getModel(): string {
    return this.model;
  }

  /**
   * Helper to execute a Gemini network call under rate limiter and 429 backoff policy.
   * - Acquires limiter slot.
   * - Retries at most 2 times on 429 (waiting ~20s before retry 1, ~60s before retry 2).
   * - Daily quota error -> 0 retries.
   * - Releases limiter slot during sleep so other calls / parallel slots are not blocked.
   * - Pauses rate limiter for 20s on 429.
   */
  private async executeWithLimiterAndRetry<T>(
    operationName: string,
    executeCall: () => Promise<Response>,
    options?: { onWaiting?: (msg: string) => void; onStarted?: () => void; purpose?: string; model?: string }
  ): Promise<{ data: any; tokensIn?: number; tokensOut?: number; attempts: number }> {
    const limiter = getGeminiLimiterForModel(options?.model || this.model);
    const clock = limiter.getClock();
    let attempt = 0;
    let timeoutAttempts = 0;
    const maxRetries = 2; // initial + 2 retries = 3 attempts total for 429/general
    const maxTimeoutRetries = 1; // do not retry a timeout more than once
    const purpose = options?.purpose || 'main';

    while (true) {
      attempt++;

      // 1. Acquire slot from rate limiter (queues in FIFO order if at RPM/parallel cap)
      // Note: acquire() already increments dailyCallsCount and tracks timestamp for RPM
      const releaseSlot = await limiter.acquire({
        onWaiting: options?.onWaiting,
      });
      options?.onStarted?.();

      const callStart = clock.now();
      let response: Response;
      try {
        response = await executeCall();
      } catch (networkErr: any) {
        releaseSlot();
        const callDurationMs = clock.now() - callStart;
        const isTimeout =
          networkErr.name === 'TimeoutError' ||
          networkErr.name === 'AbortError' ||
          networkErr.message?.toLowerCase().includes('timeout') ||
          networkErr.message?.toLowerCase().includes('aborted');

        const outcome = isTimeout ? 'timeout' : 'error';
        geminiCallHistory.push({
          operation: operationName,
          purpose,
          durationMs: callDurationMs,
          timestamp: clock.now(),
        });
        console.log(`[Gemini Attempt] attempt=${attempt}, purpose=${purpose}, duration_ms=${callDurationMs}, outcome=${outcome}`);

        if (isTimeout) {
          if (timeoutAttempts >= maxTimeoutRetries) {
            console.error(`[AI Provider Timeout] ${operationName} timed out after ${callDurationMs}ms and reached max timeout retries (${maxTimeoutRetries})`);
            throw networkErr;
          }
          timeoutAttempts++;
          console.warn(`[AI Provider Timeout] ${operationName} timed out after ${callDurationMs}ms, retrying once (${timeoutAttempts}/${maxTimeoutRetries})...`);
          await clock.sleep(1000);
          continue;
        }

        if (attempt <= maxRetries) {
          const waitMs = attempt === 1 ? 20000 + Math.floor(Math.random() * 500) : 60000 + Math.floor(Math.random() * 500);
          console.warn(`[AI Provider] ${operationName} network error (${networkErr.message}), waiting ${waitMs}ms before retry ${attempt}/${maxRetries}...`);
          await clock.sleep(waitMs);
          continue;
        }
        throw networkErr;
      }

      const callDurationMs = clock.now() - callStart;

      if (response.ok) {
        releaseSlot();
        const data = await response.json();
        const tokensIn = data?.usageMetadata?.promptTokenCount;
        const tokensOut = data?.usageMetadata?.candidatesTokenCount;
        geminiCallHistory.push({
          operation: operationName,
          purpose,
          tokensIn,
          tokensOut,
          durationMs: callDurationMs,
          timestamp: clock.now(),
        });
        console.log(`[Gemini Attempt] attempt=${attempt}, purpose=${purpose}, duration_ms=${callDurationMs}, outcome=ok`);
        console.log(`[Gemini Call] purpose=${purpose}, prompt_tokens=${tokensIn ?? 'N/A'}, output_tokens=${tokensOut ?? 'N/A'}, duration_ms=${callDurationMs}`);
        return { data, tokensIn, tokensOut, attempts: attempt };
      }

      // Non-ok response -> release slot before handling error or sleeping
      releaseSlot();

      geminiCallHistory.push({
        operation: operationName,
        purpose,
        durationMs: callDurationMs,
        timestamp: clock.now(),
      });

      const status = response.status;
      let errBodyText = '';
      try {
        errBodyText = await response.text();
      } catch {}

      const isDailyExhausted =
        errBodyText.toLowerCase().includes('daily quota') ||
        errBodyText.toLowerCase().includes('quota exceeded') ||
        errBodyText.toLowerCase().includes('resource_exhausted') ||
        errBodyText.toLowerCase().includes('free_tier_requests') ||
        errBodyText.toLowerCase().includes("today's free quota");

      if (isDailyExhausted && (status === 429 || status === 403)) {
        console.log(`[Gemini Attempt] attempt=${attempt}, purpose=${purpose}, duration_ms=${callDurationMs}, outcome=429`);
        console.error(`[AI Provider] Daily free quota exhausted: ${errBodyText.slice(0, 200)}`);
        limiter.pause(60000); // pause limiter
        const quotaErr: any = new Error("The AI service has reached today's free quota. Nothing was lost. Try again later.");
        quotaErr.code = 'AI_DAILY_QUOTA_EXHAUSTED';
        quotaErr.status = 429;
        throw quotaErr;
      }

      if (status === 429 || status === 503) {
        console.log(`[Gemini Attempt] attempt=${attempt}, purpose=${purpose}, duration_ms=${callDurationMs}, outcome=429`);
        // Pause rate limiter for 20 seconds so queued calls do not keep hitting it
        limiter.pause(20000);

        if (attempt <= maxRetries) {
          const retryHeader = response.headers.get('retry-after');
          const headerSeconds = retryHeader ? parseInt(retryHeader, 10) : 0;

          let waitMs = attempt === 1 ? 20000 : 60000;
          waitMs += Math.floor(Math.random() * 500); // small random jitter
          if (headerSeconds > 0 && headerSeconds * 1000 > waitMs) {
            waitMs = headerSeconds * 1000;
          }

          console.warn(`[AI Provider 429 Backoff] ${operationName} status ${status}, backing off ${waitMs}ms (retry ${attempt}/${maxRetries})...`);
          await clock.sleep(waitMs);
          continue;
        }

        console.error(`[AI Provider Exhausted] ${operationName} 429 rate limit reached after ${maxRetries} retries`);
        const rateErr: any = new Error('AI service error: rate limited');
        rateErr.code = 'AI_RATE_LIMIT';
        rateErr.status = 429;
        throw rateErr;
      }

      // Non-429 upstream error
      console.log(`[Gemini Attempt] attempt=${attempt}, purpose=${purpose}, duration_ms=${callDurationMs}, outcome=error`);
      console.error(`[AI Provider Error] Upstream returned status ${status} for ${operationName}: ${errBodyText.slice(0, 200)}`);
      const err: any = new Error('AI service error');
      err.code = 'AI_SERVICE_ERROR';
      err.status = status >= 500 ? 502 : status;
      throw err;
    }
  }

  async generate(
    prompt: string,
    schema?: any,
    timeoutMs?: number,
    options?: { onWaiting?: (msg: string) => void; onStarted?: () => void; purpose?: string; model?: string; generationConfig?: Record<string, any> }
  ): Promise<any> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      const err: any = new Error('AI service not configured');
      err.code = 'AI_NOT_CONFIGURED';
      err.status = 503;
      throw err;
    }

    assertStudentDataPrivacy('gemini');
    const primaryModel = resolveModelName(options?.model || this.model);
    const fallbackEnv = process.env.GEMINI_FALLBACK_MODELS
      ? process.env.GEMINI_FALLBACK_MODELS.split(',').map((m) => resolveModelName(m.trim())).filter(Boolean)
      : [];
    const candidateModels = [primaryModel, ...fallbackEnv];
    const uniqueModels = [...new Set(candidateModels)];

    let lastError: any = null;
    const effectiveTimeoutMs = timeoutMs || parseInt(process.env.AI_GENERATION_TIMEOUT_MS || '', 10) || 90000;

    for (let mIdx = 0; mIdx < uniqueModels.length; mIdx++) {
      const model = uniqueModels[mIdx];
      if (mIdx > 0) {
        console.warn(`[AI Provider] Switching to fallback model: ${model}`);
      }

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const body: any = {
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          ...(options?.generationConfig || {}),
        },
      };

      if (schema) {
        body.generationConfig.responseSchema = schema;
      }

      console.log(`[AI Provider] Dispatching request to ${model} (prompt length: ${prompt.length}, timeout: ${effectiveTimeoutMs}ms)`);

      try {
        const { data, tokensIn, tokensOut, attempts } = await this.executeWithLimiterAndRetry(
          `generate(${model})`,
          () =>
            fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(effectiveTimeoutMs),
            }),
          { ...options, model }
        );

        const candidate = data?.candidates?.[0];
        const finishReason = candidate?.finishReason;
        if (finishReason === 'MAX_TOKENS') {
          console.error('[AI Provider] Upstream candidate was truncated (finishReason: MAX_TOKENS)');
          const err: any = new Error('AI output was truncated due to token limit');
          err.code = 'OUTPUT_TRUNCATED';
          err.status = 502;
          throw err;
        }

        const rawText = candidate?.content?.parts?.[0]?.text;
        if (!rawText) {
          console.error('[AI Provider] Empty candidate text received from upstream');
          const err: any = new Error('AI service error: empty candidate');
          err.code = 'AI_SERVICE_ERROR';
          err.status = 502;
          throw err;
        }

        try {
          const parsed = parseJsonTolerant(rawText);
          if (parsed && typeof parsed === 'object') {
            Object.defineProperty(parsed, '_usage', {
              value: { tokensIn, tokensOut, attempts, model },
              enumerable: false,
              writable: true,
            });
            Object.defineProperty(parsed, '_rawText', {
              value: rawText,
              enumerable: false,
              writable: true,
            });
          }
          return parsed;
        } catch {
          console.error('[AI Provider] Failed to parse candidate JSON');
          const err: any = new Error('AI service error: invalid JSON output');
          err.code = 'INVALID_AI_OUTPUT';
          err.status = 502;
          err.rawText = rawText;
          throw err;
        }
      } catch (err: any) {
        if (
          err.code === 'AI_NOT_CONFIGURED' ||
          err.code === 'AI_RATE_LIMIT' ||
          err.code === 'AI_DAILY_QUOTA_EXHAUSTED' ||
          err.code === 'OUTPUT_TRUNCATED' ||
          err.code === 'INVALID_AI_OUTPUT'
        ) {
          throw err;
        }
        lastError = err;
      }
    }

    if (lastError) throw lastError;

    const finalErr: any = new Error('AI service error: all models unavailable');
    finalErr.code = 'AI_SERVICE_ERROR';
    finalErr.status = 502;
    throw finalErr;
  }

  async generateVision(
    prompt: string,
    inlineData: { mimeType: string; data: string },
    schema?: any,
    options?: { onWaiting?: (msg: string) => void; onStarted?: () => void; purpose?: string }
  ): Promise<any> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      const err: any = new Error('AI service not configured');
      err.code = 'AI_NOT_CONFIGURED';
      err.status = 503;
      throw err;
    }

    assertStudentDataPrivacy('gemini');
    const primaryModel = resolveModelName(this.model);
    const fallbackEnv = process.env.GEMINI_FALLBACK_MODELS
      ? process.env.GEMINI_FALLBACK_MODELS.split(',').map((m) => resolveModelName(m.trim())).filter(Boolean)
      : [];
    const candidateModels = [primaryModel, ...fallbackEnv];
    const uniqueModels = [...new Set(candidateModels)];

    let lastError: any = null;
    const effectiveOcrTimeoutMs = parseInt(process.env.AI_OCR_TIMEOUT_MS || '', 10) || 60000;

    for (let mIdx = 0; mIdx < uniqueModels.length; mIdx++) {
      const model = uniqueModels[mIdx];
      if (mIdx > 0) {
        console.warn(`[AI Provider Vision] Switching to fallback model: ${model}`);
      }

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const body: any = {
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType: inlineData.mimeType,
                  data: inlineData.data,
                },
              },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      };

      if (schema) {
        body.generationConfig.responseSchema = schema;
      }

      console.log(
        `[AI Provider Vision] Dispatching vision request to ${model} (mime: ${inlineData.mimeType}, size: ${inlineData.data.length}, timeout: ${effectiveOcrTimeoutMs}ms)`
      );

      try {
        const { data, tokensIn, tokensOut, attempts } = await this.executeWithLimiterAndRetry(
          `generateVision(${model})`,
          () =>
            fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(effectiveOcrTimeoutMs),
            }),
          options
        );

        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          console.error('[AI Provider Vision] Empty candidate text received from upstream');
          const err: any = new Error('AI service error: empty candidate');
          err.code = 'AI_SERVICE_ERROR';
          err.status = 502;
          throw err;
        }

        try {
          const parsed = parseJsonTolerant(rawText);
          if (parsed && typeof parsed === 'object') {
            Object.defineProperty(parsed, '_usage', {
              value: { tokensIn, tokensOut, attempts },
              enumerable: false,
              writable: true,
            });
          }
          return parsed;
        } catch {
          console.error('[AI Provider Vision] Failed to parse candidate JSON');
          const err: any = new Error('AI service error: invalid JSON output');
          err.code = 'AI_SERVICE_ERROR';
          err.status = 502;
          throw err;
        }
      } catch (err: any) {
        if (err.code === 'AI_NOT_CONFIGURED' || err.code === 'AI_RATE_LIMIT' || err.code === 'AI_DAILY_QUOTA_EXHAUSTED') {
          throw err;
        }
        lastError = err;
      }
    }

    if (lastError) throw lastError;

    const finalErr: any = new Error('AI service error: all vision models unavailable');
    finalErr.code = 'AI_SERVICE_ERROR';
    finalErr.status = 502;
    throw finalErr;
  }
}

// Mock guard: Prevents mock AI provider from running in production unless ALLOW_MOCK_IN_PROD=1
export function assertMockAllowed(): void {
  if (process.env.NODE_ENV === 'production' && process.env.AI_PROVIDER === 'mock') {
    if (process.env.ALLOW_MOCK_IN_PROD !== '1') {
      console.error('AI_PROVIDER=mock is not allowed in production.');
      process.exit(1);
    }
  }
}

// Active provider instance resolution
function initializeProvider(): AIProvider {
  if (process.env.AI_PROVIDER === 'mock') {
    assertMockAllowed();
    console.log('[AI Provider] Mock provider ACTIVE (AI_PROVIDER=mock)');
    return new MockAIProvider();
  }
  const real = new GeminiAIProvider();
  console.log(`[AI Provider] Real Gemini provider ACTIVE (model: ${real.getModel()})`);
  return real;
}

let activeProvider: AIProvider = initializeProvider();

export function getAIProvider(): AIProvider {
  // Check dynamically if environment changed to mock or real
  if (process.env.AI_PROVIDER === 'mock') {
    assertMockAllowed();
    if (!(activeProvider instanceof MockAIProvider)) {
      activeProvider = new MockAIProvider();
      console.log('[AI Provider] Mock provider ACTIVE (AI_PROVIDER=mock)');
    }
  } else if (process.env.AI_PROVIDER !== 'mock' && activeProvider instanceof MockAIProvider) {
    const real = new GeminiAIProvider();
    activeProvider = real;
    console.log(`[AI Provider] Real Gemini provider ACTIVE (model: ${real.getModel()})`);
  }
  return activeProvider;
}

export function setAIProviderForTesting(provider: AIProvider | null): void {
  if (provider instanceof MockAIProvider) {
    assertMockAllowed();
  }
  if (provider) {
    activeProvider = provider;
  } else {
    activeProvider = initializeProvider();
  }
}

export async function explainSimply(
  text: string,
  language: 'english' | 'hindi' | 'hinglish' = 'english'
): Promise<{ explanation: string; ai_generated: true; language: string }> {
  const provider = getAIProvider();

  const prompt = `You are a warm, encouraging teacher explaining a high school exam concept simply to a student.
Language requested: ${language}.
Explain the following concept simply and clearly in ${language}:
"""
${text}
"""
Return JSON matching schema: { "explanation": "..." }`;

  const schema = {
    type: 'OBJECT',
    properties: {
      explanation: { type: 'STRING' },
    },
    required: ['explanation'],
  };

  const result = await provider.generate(prompt, schema);
  const explanation = typeof result?.explanation === 'string' ? result.explanation : String(result);

  return {
    explanation,
    ai_generated: true,
    language,
  };
}
