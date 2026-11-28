import { pool } from '../database/db.js';
import { cleanStaleOcrJobs } from './ocr.service.js';

export interface DueJobsResult {
  expired_pending_signups: number;
  expired_password_resets: number;
  expired_sessions: number;
  stale_ocr_jobs: number;
  stale_study_pack_runs: number;
  timestamp: string;
}

let dueJobsIntervalTimer: NodeJS.Timeout | null = null;
let isJobRunning = false;

/**
 * Clean up study pack runs stuck in "running" with no progress for STALE_RUN_MINUTES (default 10).
 * Reason: "This took too long and was stopped. Retry."
 */
export async function cleanStaleRuns(staleMinutesOverride?: number): Promise<number> {
  const staleMinutes = staleMinutesOverride ?? (parseInt(process.env.STALE_RUN_MINUTES || '', 10) || 10);
  try {
    const res = await pool.query(
      `UPDATE study_pack_runs
       SET status = 'failed',
           error_message = 'This took too long and was stopped. Retry.',
           updated_at = now()
       WHERE status = 'running'
         AND (last_progress_at < now() - ($1 || ' minutes')::interval
              OR (last_progress_at IS NULL AND created_at < now() - ($1 || ' minutes')::interval))
       RETURNING id`,
      [staleMinutes]
    );
    if (res.rows.length > 0) {
      console.log(`[StudyPack] Cleaned ${res.rows.length} stale running runs -> marked failed`);
    }
    return res.rows.length;
  } catch (err: any) {
    console.error('[StudyPack] Error cleaning stale runs:', err.name || 'Error');
    return 0;
  }
}

/**
 * Execute all scheduled due jobs directly in-process:
 * 1. Clean up expired pending signups older than 60 minutes
 * 2. Clean up expired password resets older than 24 hours
 * 3. Clean up revoked or expired sessions older than 7 days
 * 4. Clean up stale OCR jobs stuck in reading with no progress for STALE_RUN_MINUTES
 * 5. Clean up stale study pack runs stuck in running with no progress for STALE_RUN_MINUTES
 */
export async function runDueJobs(): Promise<DueJobsResult> {
  // 1. Clean up expired pending signups (older than 60 minutes)
  const pendingCleanup = await pool.query(
    "DELETE FROM pending_signups WHERE created_at < now() - interval '60 minutes' RETURNING email"
  );

  // 2. Clean up expired password resets (older than 24 hours)
  const resetCleanup = await pool.query(
    "DELETE FROM password_resets WHERE expires_at < now() - interval '24 hours' RETURNING id"
  );

  // 3. Clean up revoked or expired sessions (older than 7 days)
  const sessionCleanup = await pool.query(
    "DELETE FROM sessions WHERE revoked_at < now() - interval '7 days' OR expires_at < now() - interval '7 days' RETURNING id"
  );

  // 4. Clean up stale OCR jobs (stuck in reading > STALE_RUN_MINUTES)
  const staleOcrCount = await cleanStaleOcrJobs();

  // 5. Clean up stale study pack runs (stuck in running > STALE_RUN_MINUTES)
  const staleRunCount = await cleanStaleRuns();

  return {
    expired_pending_signups: pendingCleanup.rowCount ?? 0,
    expired_password_resets: resetCleanup.rowCount ?? 0,
    expired_sessions: sessionCleanup.rowCount ?? 0,
    stale_ocr_jobs: staleOcrCount,
    stale_study_pack_runs: staleRunCount,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Start in-process interval runner for due jobs.
 * Runs every 5 minutes by default.
 * Guaranteed singleton: if already started, returns the existing timer instance.
 */
export function startDueJobsScheduler(customIntervalMs?: number): NodeJS.Timeout | null {
  if (dueJobsIntervalTimer) {
    return dueJobsIntervalTimer;
  }

  const intervalMs =
    customIntervalMs ??
    (parseInt(process.env.DUE_JOBS_INTERVAL_MS || '', 10) || 5 * 60 * 1000); // default 5 minutes (Part 6)

  if (process.env.DUE_JOBS_RUN_ON_STARTUP === 'true') {
    runDueJobs().catch((err) =>
      console.error('[Due Jobs Startup Error]', err.message)
    );
  }

  dueJobsIntervalTimer = setInterval(async () => {
    if (isJobRunning) return;
    isJobRunning = true;
    try {
      const res = await runDueJobs();
      if (
        res.expired_pending_signups > 0 ||
        res.expired_password_resets > 0 ||
        res.expired_sessions > 0 ||
        res.stale_ocr_jobs > 0
      ) {
        console.log(
          `[Due Jobs Interval] Cleaned ${res.expired_pending_signups} signups, ${res.expired_password_resets} resets, ${res.expired_sessions} sessions, ${res.stale_ocr_jobs} OCR jobs`
        );
      }
    } catch (err: any) {
      console.error('[Due Jobs Interval Error]', err.message);
    } finally {
      isJobRunning = false;
    }
  }, intervalMs);

  if (dueJobsIntervalTimer && typeof dueJobsIntervalTimer.unref === 'function') {
    dueJobsIntervalTimer.unref();
  }

  return dueJobsIntervalTimer;
}

/**
 * Stop in-process due jobs runner.
 */
export function stopDueJobsScheduler(): void {
  if (dueJobsIntervalTimer) {
    clearInterval(dueJobsIntervalTimer);
    dueJobsIntervalTimer = null;
  }
}
