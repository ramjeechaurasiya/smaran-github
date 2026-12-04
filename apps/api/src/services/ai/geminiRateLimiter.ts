import { GEMINI_RPM, GEMINI_RPD_SOFT, parsePositiveInt } from '@smaran/shared';

export interface RateLimiterClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const defaultClock: RateLimiterClock = {
  now: () => Date.now(),
  sleep: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
};

interface QueueEntry {
  id: string;
  onWaiting?: (msg: string) => void;
  resolve: (releaseFn: () => void) => void;
  reject: (err: any) => void;
  queuedAt: number;
}

export class GeminiRateLimiter {
  private clock: RateLimiterClock = defaultClock;
  private callTimestamps: number[] = [];
  private activeCalls = 0;
  private pausedUntil = 0;
  private queue: QueueEntry[] = [];
  private processingQueue = false;
  private dailyCallsCount = 0;
  private queueTimer: any = null;
  private modelName: string;

  constructor(modelName: string = 'gemini-3.5-flash-lite') {
    this.modelName = modelName;
    this.cleanSlidingWindow = this.cleanSlidingWindow.bind(this);
  }

  public getModelName(): string {
    return this.modelName;
  }

  public setClock(clock: RateLimiterClock): void {
    this.clock = clock;
  }

  public getClock(): RateLimiterClock {
    return this.clock;
  }

  // The real limit is Google's (gemini-3.5-flash-lite free tier: 15 RPM, 500 RPD);
  // defaults stay at 12 RPM / 480 RPD for headroom, and raising these above the provider's own quota only produces errors.
  public getRPM(): number {
    return parsePositiveInt(process.env.GEMINI_RPM, GEMINI_RPM);
  }

  public getRPDSoft(): number {
    if (this.modelName && process.env.GEMINI_RPD_SOFT_BY_MODEL) {
      try {
        const parsed = JSON.parse(process.env.GEMINI_RPD_SOFT_BY_MODEL);
        if (typeof parsed[this.modelName] === 'number' && parsed[this.modelName] > 0) {
          return parsed[this.modelName];
        }
      } catch (e) {
        // ignore parse error and fall back
      }
    }
    return parsePositiveInt(process.env.GEMINI_RPD_SOFT, GEMINI_RPD_SOFT);
  }

  public getMaxParallel(): number {
    return parsePositiveInt(process.env.AI_MAX_PARALLEL, 2);
  }

  public setDailyCallsCount(count: number): void {
    this.dailyCallsCount = count;
  }

  public getDailyCallsCount(): number {
    return this.dailyCallsCount;
  }

  public incrementDailyCalls(count = 1): void {
    this.dailyCallsCount += count;
  }

  public getActiveCalls(): number {
    return this.activeCalls;
  }

  public getQueueLength(): number {
    return this.queue.length;
  }

  public isPaused(): boolean {
    return this.pausedUntil > this.clock.now();
  }

  public pause(ms = 20000): void {
    const until = this.clock.now() + ms;
    if (until > this.pausedUntil) {
      this.pausedUntil = until;
      console.warn(`[GeminiRateLimiter] Limiter paused for ${ms}ms (until ${new Date(until).toISOString()})`);
    }
  }

  public reset(): void {
    this.callTimestamps = [];
    this.activeCalls = 0;
    this.pausedUntil = 0;
    this.queue = [];
    this.dailyCallsCount = 0;
    if (this.queueTimer) {
      clearTimeout(this.queueTimer);
      this.queueTimer = null;
    }
  }

  private cleanSlidingWindow(): void {
    const now = this.clock.now();
    const cutoff = now - 60000;
    this.callTimestamps = this.callTimestamps.filter((t) => t > cutoff);
  }

  /**
   * Acquire an execution slot respecting RPM sliding window, AI_MAX_PARALLEL, and soft daily limit.
   * Returns a release function that MUST be called when the Gemini call completes.
   */
  public acquire(options?: { onWaiting?: (msg: string) => void; callId?: string }): Promise<() => void> {
    return new Promise((resolve, reject) => {
      const entry: QueueEntry = {
        id: options?.callId || Math.random().toString(36).slice(2, 9),
        onWaiting: options?.onWaiting,
        resolve,
        reject,
        queuedAt: this.clock.now(),
      };

      this.queue.push(entry);
      this.processQueue();
    });
  }

  public processQueue(): void {
    if (this.processingQueue) return;
    this.processingQueue = true;

    try {
      while (this.queue.length > 0) {
        const now = this.clock.now();

        // 1. Check daily soft cap
        if (this.dailyCallsCount >= this.getRPDSoft()) {
          const entry = this.queue.shift()!;
          const err: any = new Error("The AI service has reached today's free quota. Nothing was lost. Try again later.");
          err.code = 'AI_DAILY_QUOTA_EXHAUSTED';
          err.status = 429;
          entry.reject(err);
          continue;
        }

        // 2. Check 429 pause
        if (this.pausedUntil > now) {
          const waitMs = this.pausedUntil - now;
          this.scheduleProcessQueue(waitMs);
          // Notify queued items of waiting state
          this.queue.forEach((e) => e.onWaiting?.('Waiting for a free AI slot'));
          break;
        }

        // 3. Check AI_MAX_PARALLEL
        if (this.activeCalls >= this.getMaxParallel()) {
          this.queue.forEach((e) => e.onWaiting?.('Waiting for a free AI slot'));
          break; // wait for an active call to release
        }

        // 4. Check sliding window RPM (e.g. 12 calls in last 60s)
        this.cleanSlidingWindow();
        if (this.callTimestamps.length >= this.getRPM()) {
          const oldest = this.callTimestamps[0];
          const waitMs = Math.max(10, oldest + 60000 - now);
          this.scheduleProcessQueue(waitMs);
          this.queue.forEach((e) => e.onWaiting?.('Waiting for a free AI slot'));
          break;
        }

        // All constraints passed -> dequeue in strict FIFO order!
        const nextEntry = this.queue.shift()!;
        this.callTimestamps.push(now);
        this.dailyCallsCount++;
        this.activeCalls++;

        let released = false;
        const releaseFn = () => {
          if (!released) {
            released = true;
            this.activeCalls = Math.max(0, this.activeCalls - 1);
            this.processQueue();
          }
        };

        nextEntry.resolve(releaseFn);
      }
    } finally {
      this.processingQueue = false;
    }
  }

  private scheduleProcessQueue(delayMs: number): void {
    if (this.queueTimer) {
      clearTimeout(this.queueTimer);
    }
    this.queueTimer = setTimeout(() => {
      this.queueTimer = null;
      this.processQueue();
    }, Math.max(5, delayMs));
  }
}

// Map of model-specific rate limiters
const modelLimiters = new Map<string, GeminiRateLimiter>();

export function getGeminiLimiterForModel(modelName?: string): GeminiRateLimiter {
  const model = (modelName || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  let limiter = modelLimiters.get(model);
  if (!limiter) {
    limiter = new GeminiRateLimiter(model);
    modelLimiters.set(model, limiter);
  }
  return limiter;
}

// Global singleton rate limiter for all main Gemini calls
export const globalGeminiLimiter = new GeminiRateLimiter('gemini-3.5-flash-lite');
modelLimiters.set('gemini-3.5-flash-lite', globalGeminiLimiter);
