/**
 * Shared Test-Hook Headers Constant
 * Single source of truth for all test headers across server routes and test suites.
 */
export const TEST_HOOK_HEADERS = {
  INTERNAL_TOKEN: 'x-internal-token',
  STUDENT_COUNT: 'x-test-student-count',
  MAX_STUDENTS: 'x-test-max-students',
  BYPASS_CAPACITY: 'x-test-bypass-capacity',
  FORCE_CAPACITY: 'x-test-force-capacity',
  NOTES_QUOTA_BYTES: 'x-test-notes-quota-bytes',
  OVERRIDE_QUOTA: 'x-test-override-quota',
  QUOTA_OVERRIDE: 'x-test-quota-override',
  QUOTA_DAY: 'x-test-quota-day',
  ZERO_CHAT: 'x-test-zero-chat',
  NOW_UTC: 'x-test-now-utc',
  SIMULATE_MISSING_KEY: 'x-test-simulate-missing-key',
  FORCE_FAIL: 'x-test-force-fail',
  FORCE_FAIL_KIND: 'x-test-force-fail-kind',
  SIMULATE_CHUNK_FAIL: 'x-test-simulate-chunk-fail',
  FORCE_ERROR_CODE: 'x-test-force-error-code',
  FORCE_FAIL_CODE: 'x-test-force-fail-code',
  MIN_SECONDS: 'x-test-min-seconds',
  STALE_HOURS: 'x-test-stale-hours',
  FIRST_REV_SECONDS: 'x-test-first-rev-seconds',
  OCR_CHUNK_SIZE: 'x-ocr-chunk-size',
  CHAT_DELAY_MS: 'x-test-chat-delay-ms',
  FORCE_CHAT_TIMEOUT: 'x-test-force-chat-timeout',
} as const;

export type TestHookHeaderKey = keyof typeof TEST_HOOK_HEADERS;
export type TestHookHeaderName = (typeof TEST_HOOK_HEADERS)[TestHookHeaderKey];

export const ALL_TEST_HOOK_HEADERS: readonly string[] = Object.values(TEST_HOOK_HEADERS);

export interface TestHookMetadata {
  header: string;
  files: string[];
  routes: string[];
  description: string;
  productionOutcome: string;
  developmentOutcome: string;
}

export const TEST_HOOK_DETAILS: Record<string, TestHookMetadata> = {
  [TEST_HOOK_HEADERS.INTERNAL_TOKEN]: {
    header: TEST_HOOK_HEADERS.INTERNAL_TOKEN,
    files: ['apps/api/src/server.ts'],
    routes: ['ALL routes using isTestHookAllowed or internalGuard'],
    description: 'Internal authentication token required for non-production test hooks and /internal/* management routes',
    productionOutcome: 'Ignored (all test hooks and /internal/* routes return 404/ignored in production)',
    developmentOutcome: 'Requires constant-time comparison against INTERNAL_TEST_TOKEN from loopback address',
  },
  [TEST_HOOK_HEADERS.STUDENT_COUNT]: {
    header: TEST_HOOK_HEADERS.STUDENT_COUNT,
    files: ['apps/api/src/routes/auth.routes.ts'],
    routes: ['GET /api/auth/capacity', 'POST /api/auth/signup', 'POST /api/auth/verify-otp'],
    description: 'Overrides current student count to test capacity caps (e.g. 10 of 10 students)',
    productionOutcome: 'Ignored (server queries real DB count; 11th registration refused if DB is full)',
    developmentOutcome: 'Simulates student count when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.MAX_STUDENTS]: {
    header: TEST_HOOK_HEADERS.MAX_STUDENTS,
    files: ['apps/api/src/routes/auth.routes.ts'],
    routes: ['GET /api/auth/capacity', 'POST /api/auth/signup', 'POST /api/auth/verify-otp'],
    description: 'Overrides maximum student cap setting for testing capacity',
    productionOutcome: 'Ignored (server uses MAX_STUDENT_ACCOUNTS env or default 6)',
    developmentOutcome: 'Overrides capacity limit when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.BYPASS_CAPACITY]: {
    header: TEST_HOOK_HEADERS.BYPASS_CAPACITY,
    files: ['apps/api/src/routes/auth.routes.ts'],
    routes: ['GET /api/auth/capacity', 'POST /api/auth/signup'],
    description: 'Bypasses capacity cap by setting effective student count to 0 in dev tests',
    productionOutcome: 'Ignored (11th registration refused with real capacity error)',
    developmentOutcome: 'Treats student count as 0 when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.FORCE_CAPACITY]: {
    header: TEST_HOOK_HEADERS.FORCE_CAPACITY,
    files: ['apps/api/src/routes/auth.routes.ts'],
    routes: ['GET /api/auth/capacity', 'POST /api/auth/signup'],
    description: 'Forces capacity cap by setting effective student count to maxStudents in dev tests',
    productionOutcome: 'Ignored (normal DB student count check executed)',
    developmentOutcome: 'Treats student count as full (maxStudents) when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.NOTES_QUOTA_BYTES]: {
    header: TEST_HOOK_HEADERS.NOTES_QUOTA_BYTES,
    files: ['apps/api/src/routes/notes.routes.ts'],
    routes: ['POST /api/notes/upload', 'POST /api/notes/text'],
    description: 'Overrides 200 MB student storage quota to test storage exhaustion',
    productionOutcome: 'Ignored (server uses standard 200 MB quota)',
    developmentOutcome: 'Overrides student quota bytes when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.OVERRIDE_QUOTA]: {
    header: TEST_HOOK_HEADERS.OVERRIDE_QUOTA,
    files: ['apps/api/src/routes/notes.routes.ts'],
    routes: ['POST /api/notes/upload', 'POST /api/notes/text'],
    description: 'Alias for x-test-notes-quota-bytes',
    productionOutcome: 'Ignored (server uses standard 200 MB quota)',
    developmentOutcome: 'Overrides student quota bytes when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.QUOTA_OVERRIDE]: {
    header: TEST_HOOK_HEADERS.QUOTA_OVERRIDE,
    files: ['apps/api/src/routes/notes.routes.ts'],
    routes: ['POST /api/notes/upload', 'POST /api/notes/text'],
    description: 'Alias for x-test-notes-quota-bytes',
    productionOutcome: 'Ignored (server uses standard 200 MB quota)',
    developmentOutcome: 'Overrides student quota bytes when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.QUOTA_DAY]: {
    header: TEST_HOOK_HEADERS.QUOTA_DAY,
    files: ['apps/api/src/routes/aiUsage.routes.ts', 'apps/api/src/routes/notes.routes.ts', 'apps/api/src/routes/studyPack.routes.ts'],
    routes: ['GET /api/ai/usage', 'POST /api/study-pack/generate', 'POST /api/notes/upload'],
    description: 'Simulates a specific quota day (YYYY-MM-DD) for midnight rollover tests',
    productionOutcome: 'Ignored (server calculates quota day from current LA time)',
    developmentOutcome: 'Overrides effective quota day key when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.SIMULATE_MISSING_KEY]: {
    header: TEST_HOOK_HEADERS.SIMULATE_MISSING_KEY,
    files: ['apps/api/src/routes/studyPack.routes.ts', 'apps/api/src/routes/notes.routes.ts'],
    routes: ['POST /api/study-pack/generate', 'POST /api/notes/upload', 'POST /api/notes/read-scan'],
    description: 'Simulates missing Gemini API key to return HTTP 503 AI_NOT_CONFIGURED',
    productionOutcome: 'Ignored (server uses real provider/key configuration)',
    developmentOutcome: 'Triggers simulated 503 AI_NOT_CONFIGURED when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.FORCE_FAIL]: {
    header: TEST_HOOK_HEADERS.FORCE_FAIL,
    files: ['apps/api/src/routes/studyPack.routes.ts'],
    routes: ['POST /api/study-pack/generate'],
    description: 'Forces simulated failure (HTTP 500) for study pack generation testing',
    productionOutcome: 'Ignored (normal generation proceeds)',
    developmentOutcome: 'Forces 500 error response when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.FORCE_FAIL_KIND]: {
    header: TEST_HOOK_HEADERS.FORCE_FAIL_KIND,
    files: ['apps/api/src/routes/studyPack.routes.ts'],
    routes: ['POST /api/study-pack/generate'],
    description: 'Forces failure for a specific study pack kind (e.g. flowchart) to test error handling',
    productionOutcome: 'Ignored (all pack kinds execute normal generation)',
    developmentOutcome: 'Forces kind to fail with 500 when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.SIMULATE_CHUNK_FAIL]: {
    header: TEST_HOOK_HEADERS.SIMULATE_CHUNK_FAIL,
    files: ['apps/api/src/routes/studyPack.routes.ts'],
    routes: ['POST /api/study-pack/generate'],
    description: 'Simulates failure on chunk 2 in multi-chunk mind map generation to test partial save',
    productionOutcome: 'Ignored (normal multi-chunk generation proceeds)',
    developmentOutcome: 'Simulates mid-run chunk failure when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.FORCE_ERROR_CODE]: {
    header: TEST_HOOK_HEADERS.FORCE_ERROR_CODE,
    files: ['apps/api/src/routes/studyPack.routes.ts'],
    routes: ['POST /api/study-pack/generate'],
    description: 'Forces specific AI provider error codes (e.g. 429, 503, RESOURCE_EXHAUSTED)',
    productionOutcome: 'Ignored (normal provider execution)',
    developmentOutcome: 'Injects specified error code when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.FORCE_FAIL_CODE]: {
    header: TEST_HOOK_HEADERS.FORCE_FAIL_CODE,
    files: ['apps/api/src/routes/studyPack.routes.ts'],
    routes: ['POST /api/study-pack/generate'],
    description: 'Alias for x-test-force-error-code',
    productionOutcome: 'Ignored (normal provider execution)',
    developmentOutcome: 'Injects specified error code when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.MIN_SECONDS]: {
    header: TEST_HOOK_HEADERS.MIN_SECONDS,
    files: ['apps/api/src/routes/revisions.routes.ts', 'apps/api/src/routes/planAndTimer.routes.ts'],
    routes: ['POST /api/revisions/complete', 'POST /api/timer/start', 'POST /api/timer/stop'],
    description: 'Overrides minimum timer session threshold (allows < 60s sessions for test runs)',
    productionOutcome: 'Ignored (enforces MIN_SESSION_SECONDS = 60)',
    developmentOutcome: 'Overrides minimum session duration when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.STALE_HOURS]: {
    header: TEST_HOOK_HEADERS.STALE_HOURS,
    files: ['apps/api/src/routes/planAndTimer.routes.ts'],
    routes: ['GET /api/timer/status', 'POST /api/timer/heartbeat'],
    description: 'Overrides stale timer session timeout threshold (e.g. 4 hours)',
    productionOutcome: 'Ignored (enforces STALE_TIMER_HOURS = 4)',
    developmentOutcome: 'Overrides stale threshold when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.FIRST_REV_SECONDS]: {
    header: TEST_HOOK_HEADERS.FIRST_REV_SECONDS,
    files: ['apps/api/src/routes/planAndTimer.routes.ts'],
    routes: ['POST /api/revisions/complete'],
    description: 'Overrides first revision delay threshold (normally 10 minutes)',
    productionOutcome: 'Ignored (enforces FIRST_REVISION_MIN_MINUTES = 10)',
    developmentOutcome: 'Overrides first revision delay when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.OCR_CHUNK_SIZE]: {
    header: TEST_HOOK_HEADERS.OCR_CHUNK_SIZE,
    files: ['apps/api/src/routes/notes.routes.ts'],
    routes: ['POST /api/notes/upload', 'POST /api/notes/read-scan'],
    description: 'Overrides 6-page OCR chunk size for testing chunked PDF upload and resumption',
    productionOutcome: 'Ignored (enforces OCR_CHUNK_PAGE_SIZE = 6)',
    developmentOutcome: 'Overrides chunk size when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.ZERO_CHAT]: {
    header: TEST_HOOK_HEADERS.ZERO_CHAT,
    files: ['apps/api/src/routes/ai.routes.ts'],
    routes: ['GET /api/ai/usage'],
    description: 'Simulates student chat calls remaining as 0 for testing chat budget exhaustion warning',
    productionOutcome: 'Ignored (real chat remaining calls computed from DB)',
    developmentOutcome: 'Overrides chat_calls_remaining to 0 when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.NOW_UTC]: {
    header: TEST_HOOK_HEADERS.NOW_UTC,
    files: ['apps/api/src/routes/ai.routes.ts'],
    routes: ['GET /api/ai/usage'],
    description: 'Overrides reference UTC time for calculating quota day and reset timestamp',
    productionOutcome: 'Ignored (server uses current UTC system time)',
    developmentOutcome: 'Overrides reference time for quota reset calculation when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.CHAT_DELAY_MS]: {
    header: TEST_HOOK_HEADERS.CHAT_DELAY_MS,
    files: ['apps/api/src/routes/ai.routes.ts'],
    routes: ['POST /api/ai/chat'],
    description: 'Injects artificial delay into chat processing to test client timeout and slow response handling',
    productionOutcome: 'Ignored (normal provider execution time)',
    developmentOutcome: 'Delays chat response by specified milliseconds when loopback + token provided',
  },
  [TEST_HOOK_HEADERS.FORCE_CHAT_TIMEOUT]: {
    header: TEST_HOOK_HEADERS.FORCE_CHAT_TIMEOUT,
    files: ['apps/api/src/routes/ai.routes.ts'],
    routes: ['POST /api/ai/chat'],
    description: 'Forces chat handler to simulate deadline exceeded (AI_TIMEOUT)',
    productionOutcome: 'Ignored (normal provider execution)',
    developmentOutcome: 'Simulates server AI_TIMEOUT deadline exceeded when loopback + token provided',
  },
};
