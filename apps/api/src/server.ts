import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import { pool } from './database/db.js';
import { authRouter } from './routes/auth.routes.js';
import { onboardingRouter } from './routes/onboarding.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { notesRouter } from './routes/notes.routes.js';
import { plannerRouter } from './routes/planner.routes.js';
import { planRouter, timerRouter, todayRouter } from './routes/planAndTimer.routes.js';
import { revisionsRouter } from './routes/revisions.routes.js';
import { remindersRouter } from './routes/reminders.routes.js';
import { studyPackRouter } from './routes/studyPack.routes.js';
import { mistakesRouter } from './routes/mistakes.routes.js';
import { recallRouter } from './routes/recall.routes.js';
import { progressRouter } from './routes/progress.routes.js';
import { reportsRouter } from './routes/reports.routes.js';
import { profileRouter } from './routes/profile.routes.js';
import { aiRouter } from './routes/ai.routes.js';
import { leaderboardRouter } from './routes/leaderboard.routes.js';
import { securityRouter } from './routes/security.routes.js';
import { adminRouter } from './routes/admin.routes.js';
import { setAIProviderForTesting, assertMockAllowed, getGeminiCallHistory, clearGeminiCallHistory, getAIProvider } from './services/ai/geminiProvider.js';
import { MockAIProvider } from './services/ai/mockProvider.js';
import { runDueJobs } from './services/jobs.service.js';

export function isLoopbackSocketAddress(socketAddress: string | undefined): boolean {
  if (!socketAddress) return false;
  const clean = socketAddress.trim();
  return clean === '127.0.0.1' || clean === '::1' || clean === '::ffff:127.0.0.1';
}

export function safeTokenCompare(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || typeof provided !== 'string' || !expected || typeof expected !== 'string') {
    return false;
  }
  const cleanProvided = provided.trim();
  const cleanExpected = expected.trim();
  if (!cleanProvided || !cleanExpected) {
    return false;
  }
  const hashProvided = crypto.createHash('sha256').update(cleanProvided).digest();
  const hashExpected = crypto.createHash('sha256').update(cleanExpected).digest();
  return crypto.timingSafeEqual(hashProvided, hashExpected);
}

export function isTestHookAllowed(req: Request): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  const socketAddress = req.socket?.remoteAddress;
  if (!isLoopbackSocketAddress(socketAddress)) {
    return false;
  }
  const authHeader = (
    req.headers['x-internal-token'] ||
    req.headers['authorization']?.replace(/^Bearer\s+/i, '') ||
    req.headers['internal_cron_secret'] ||
    ''
  ) as string;
  const testToken = process.env.INTERNAL_TEST_TOKEN;
  const cronSecret = process.env.INTERNAL_CRON_SECRET;
  return safeTokenCompare(authHeader, testToken) || safeTokenCompare(authHeader, cronSecret);
}

export function internalGuard(req: Request, res: Response, next: NextFunction): void {
  if (process.env.NODE_ENV === 'production') {
    res.status(404).json({ error: 'Endpoint not found' });
    return;
  }

  // Loopback check uses ONLY req.socket.remoteAddress. Completely ignores req.ip and X-Forwarded-For.
  const socketAddress = req.socket?.remoteAddress;
  if (!isLoopbackSocketAddress(socketAddress)) {
    res.status(403).json({ error: 'Forbidden: loopback access only' });
    return;
  }

  const authHeader = (
    req.headers['x-internal-token'] ||
    req.headers['authorization']?.replace(/^Bearer\s+/i, '') ||
    req.headers['internal_cron_secret'] ||
    ''
  ) as string;

  const testToken = process.env.INTERNAL_TEST_TOKEN;
  const cronSecret = process.env.INTERNAL_CRON_SECRET;

  // If INTERNAL_TEST_TOKEN (or INTERNAL_CRON_SECRET) is unset or empty, refuse every request (never allow).
  // Timing-safe comparison prevents timing side channels.
  const isTokenValid =
    safeTokenCompare(authHeader, testToken) ||
    safeTokenCompare(authHeader, cronSecret);

  if (!isTokenValid) {
    res.status(401).json({ error: 'Unauthorized: invalid or missing internal test token' });
    return;
  }

  next();
}

export function createServer() {
  assertMockAllowed();

  const envName = process.env.NODE_ENV || 'development';
  const activeAiProvider = process.env.AI_PROVIDER || 'real';
  const internalMounted = envName !== 'production' ? 'yes' : 'no';
  console.log(`[Server Startup] env=${envName}, ai_provider=${activeAiProvider}, internal_routes_mounted=${internalMounted}`);

  const configuredChatModel = process.env.CHAT_MODEL?.trim();
  if (configuredChatModel) {
    console.warn(
      `CHAT_MODEL=${configuredChatModel} has its own free limits; make sure they cover MAX_STUDENT_ACCOUNTS x CHAT_DAILY_CALLS`
    );
  }

  const app = express();
  app.disable('x-powered-by');

  // Trust proxy in production if behind reverse proxy / Cloudflare / Docker
  if (process.env.NODE_ENV === 'production' || process.env.TRUST_PROXY === '1') {
    app.set('trust proxy', 1);
  }

  // Security Headers (Helmet-equivalent standard protection)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Ensure all API endpoints avoid stale browser caching
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // Basic security middleware
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(cookieParser());

  const allowedOrigins = (process.env.ALLOWED_ORIGIN || 'http://localhost:5173,http://localhost:5174')
    .split(',')
    .map((o) => o.trim());

  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
        ) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} not allowed by CORS`));
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'INTERNAL_CRON_SECRET'],
    })
  );

  // Root route (API info)
  app.get('/', (_req: Request, res: Response) => {
    res.status(200).json({ name: 'Smaran API', status: 'ok' });
  });

  // Fast liveness probe
  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', service: 'smaran-api', timestamp: new Date().toISOString() });
  });

  // Readiness / deep health check
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await pool.query('SELECT 1');
      res.status(200).json({
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'error',
        database: 'disconnected',
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Mount API routers
  app.use('/api/auth', authRouter);
  app.use('/api/onboarding', onboardingRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/notes', notesRouter);
  app.use('/api/planner', plannerRouter);
  app.use('/api/plan', planRouter);
  app.use('/api/timer', timerRouter);
  app.use('/api/today', todayRouter);
  app.use('/api/revisions', revisionsRouter);
  app.use('/api/notifications', remindersRouter);
  app.use('/api/reminders', remindersRouter);
  app.use('/api/study-pack', studyPackRouter);
  app.use('/api/study-packs', studyPackRouter);
  app.use('/api/mistakes', mistakesRouter);
  app.use('/api/recall', recallRouter);
  app.use('/api/progress', progressRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/user', profileRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/leaderboard', leaderboardRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', securityRouter);

  // Register /internal routes ONLY when NOT in production (returns 404 in production)
  if (process.env.NODE_ENV !== 'production') {
    const internalRouter = express.Router();
    internalRouter.use(internalGuard);

    const initialGeminiApiKey = process.env.GEMINI_API_KEY;
    const initialEnvAiProvider = process.env.AI_PROVIDER;
    const initialGeminiRpm = process.env.GEMINI_RPM;
    let mockExpiryTimer: NodeJS.Timeout | null = null;

    const restoreEnvironmentProvider = () => {
      if (mockExpiryTimer) {
        clearTimeout(mockExpiryTimer);
        mockExpiryTimer = null;
      }
      if (initialEnvAiProvider !== undefined) {
        process.env.AI_PROVIDER = initialEnvAiProvider;
      } else {
        delete process.env.AI_PROVIDER;
      }
      delete process.env.AI_MOCK_ATTEMPTS_PER_CALL;
      delete process.env.AI_MOCK_DELAY_MS;
      if (initialGeminiRpm !== undefined) {
        process.env.GEMINI_RPM = initialGeminiRpm;
      } else {
        delete process.env.GEMINI_RPM;
      }
      if (initialEnvAiProvider === 'mock') {
        setAIProviderForTesting(new MockAIProvider());
      } else {
        setAIProviderForTesting(null);
      }
      console.log(`[AI Provider] Auto-reverted/restored to environment provider: ${process.env.AI_PROVIDER || 'real'}`);
    };

    // Test switch endpoint to toggle AI provider during automated verification
    internalRouter.post('/set-ai-provider', (req: Request, res: Response) => {
      const { provider, rpm, delayMs, attemptsPerCall, apiKey, expiryMs, ttlMs } = req.body || {};
      if (typeof apiKey === 'string') {
        process.env.GEMINI_API_KEY = apiKey;
      } else if (apiKey === null) {
        if (initialGeminiApiKey !== undefined) {
          process.env.GEMINI_API_KEY = initialGeminiApiKey;
        } else {
          delete process.env.GEMINI_API_KEY;
        }
      }
      if (typeof rpm === 'number') {
        process.env.GEMINI_RPM = String(rpm);
      } else if (rpm === null) {
        if (initialGeminiRpm !== undefined) {
          process.env.GEMINI_RPM = initialGeminiRpm;
        } else {
          delete process.env.GEMINI_RPM;
        }
      }
      if (typeof delayMs === 'number') {
        process.env.AI_MOCK_DELAY_MS = String(delayMs);
      } else if (delayMs === null) {
        delete process.env.AI_MOCK_DELAY_MS;
      }
      if (typeof attemptsPerCall === 'number') {
        process.env.AI_MOCK_ATTEMPTS_PER_CALL = String(attemptsPerCall);
      } else if (attemptsPerCall === null) {
        delete process.env.AI_MOCK_ATTEMPTS_PER_CALL;
      }
      if (provider === 'mock') {
        if (mockExpiryTimer) {
          clearTimeout(mockExpiryTimer);
          mockExpiryTimer = null;
        }
        process.env.AI_PROVIDER = 'mock';
        setAIProviderForTesting(new MockAIProvider());

        const requestedExpiry =
          typeof expiryMs === 'number' && expiryMs > 0
            ? expiryMs
            : typeof ttlMs === 'number' && ttlMs > 0
            ? ttlMs
            : parseInt(process.env.AI_MOCK_EXPIRY_MS || process.env.AI_MOCK_OVERRIDE_TTL_MS || '', 10) || 10 * 60 * 1000;

        mockExpiryTimer = setTimeout(() => {
          restoreEnvironmentProvider();
        }, requestedExpiry);
        if (mockExpiryTimer && typeof mockExpiryTimer.unref === 'function') {
          mockExpiryTimer.unref();
        }

        res.json({
          provider: 'mock',
          expiresInMs: requestedExpiry,
          rpm: process.env.GEMINI_RPM,
          delayMs: process.env.AI_MOCK_DELAY_MS,
          attemptsPerCall: process.env.AI_MOCK_ATTEMPTS_PER_CALL,
        });
      } else if (provider === 'real') {
        restoreEnvironmentProvider();
        res.json({ provider: 'real' });
      } else {
        res.json({
          provider: process.env.AI_PROVIDER || 'real',
          rpm: process.env.GEMINI_RPM,
          delayMs: process.env.AI_MOCK_DELAY_MS,
          attemptsPerCall: process.env.AI_MOCK_ATTEMPTS_PER_CALL,
        });
      }
    });

    // Internal scheduled jobs endpoint (delegates directly to runDueJobs)
    internalRouter.post('/run-due-jobs', async (_req: Request, res: Response) => {
      try {
        const result = await runDueJobs();
        res.status(200).json({
          success: true,
          cleaned: {
            expired_pending_signups: result.expired_pending_signups,
            expired_password_resets: result.expired_password_resets,
            expired_sessions: result.expired_sessions,
            stale_ocr_jobs: result.stale_ocr_jobs,
          },
          timestamp: result.timestamp,
        });
      } catch (err: any) {
        console.error('[Internal Due Jobs Error]', err);
        res.status(500).json({ error: err.message });
      }
    });

    // Internal real Gemini call count endpoints for automated test runner verification
    internalRouter.get('/real-call-count', (_req: Request, res: Response) => {
      res.json({
        realCallsCount: getGeminiCallHistory().length,
        history: getGeminiCallHistory(),
      });
    });

    internalRouter.post('/reset-real-call-count', (_req: Request, res: Response) => {
      clearGeminiCallHistory();
      res.json({ success: true, realCallsCount: 0 });
    });

    internalRouter.get('/mock-prompts', (_req: Request, res: Response) => {
      const provider = getAIProvider();
      res.json({
        lastPrompt: provider.getLastPrompt ? provider.getLastPrompt() : '',
        history: provider.getPromptHistory ? provider.getPromptHistory() : [],
        lastGenerationConfig: provider.getLastGenerationConfig ? provider.getLastGenerationConfig() : undefined,
      });
    });

    app.use('/internal', internalRouter);
  }

  // General API info
  app.get('/api', (_req: Request, res: Response) => {
    res.json({ message: 'Welcome to Smaran API', version: '1.0.0' });
  });

  // 404 handler
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  // Central error handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err);
    res.status(err.status || 500).json({
      error: err.message || 'Internal server error',
    });
  });

  return app;
}
