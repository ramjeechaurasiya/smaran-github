import { pluralize } from '../utils/format.js';

export const BRAND_NAME = 'Smaran';
export const BRAND_TAGLINE = 'What you studied today, you still remember tonight and next week.';

// Feature flags
export const SECTIONS_ENABLED = false;

export const SPACED_REPETITION_GAPS = [1, 3, 7, 15, 30] as const;

export const MEDAL_DEFINITIONS = [
  { code: 'streak_3', title: '3-Day Streak', kind: 'streak', threshold: 3 },
  { code: 'streak_7', title: '7-Day Streak', kind: 'streak', threshold: 7 },
  { code: 'streak_30', title: '30-Day Streak', kind: 'streak', threshold: 30 },
  { code: 'streak_100', title: 'Century Club', kind: 'streak', threshold: 100 },
  { code: 'first_pack', title: 'First Study Pack', kind: 'study', threshold: 1 },
  { code: 'quiz_master', title: 'Perfect Quiz', kind: 'quiz', threshold: 5 },
] as const;

export const MASTERY_COLORS = {
  untouched: {
    label: 'Untouched',
    light: '#F4E9EA',
    dark: '#3A2E30',
  },
  weak: {
    label: 'Weak',
    light: '#F2C7C7', // soft pink
    dark: '#7A3F57',
  },
  medium: {
    label: 'Medium',
    light: '#FFE1B3', // warm amber
    dark: '#8A581F',
  },
  strong: {
    label: 'Strong',
    light: '#D5F3D8', // fresh mint green
    dark: '#2E6135',
  },
} as const;

export const STUDENT_TYPE_LABELS: Record<string, string> = {
  class_9: 'Class 9',
  class_10: 'Class 10',
  class_11: 'Class 11',
  class_12: 'Class 12',
  dropper: 'Dropper / Repeater',
  college_other: 'College / Others',
};

export function getStudentTypeLabel(type?: string | null): string {
  if (!type) return '';
  return STUDENT_TYPE_LABELS[type] || type.replace(/_/g, ' ');
}

// Phase 4A Notes Limits (owner decision: single shared source of truth)
export const MAX_NOTE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB per file
export const MAX_STUDENT_NOTES_BYTES = 200 * 1024 * 1024; // 200 MB total per student
export const MAX_NOTE_BODY_CHARS = 20000;
export const ALLOWED_NOTE_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

// Phase P1 to P5 Planner, Timer, Streak, XP, & Revision Constants (docs/phase4/planner-spec.md)
export const MIN_SESSION_SECONDS = 60;
export const STALE_TIMER_HOURS = 4;
export const PLAN_SOFT_LIMIT = 5;
export const EXAM_NEAR_DAYS = 30;
export const EXAM_NEAR_GAP_FACTOR = 0.5;
export const REVISION_XP_DAILY_CAP = 50;
export const FOCUS_XP_DAILY_CAP = 120;
export const STREAK_MIN_MINUTES = 15;
export const FIRST_REVISION_MIN_MINUTES = 10;
export const REVISION_MIN_SESSION_MINUTES = 5;
export const REVISION_SESSION_DEFAULT_MINUTES = 15;
export const REVISION_SESSION_MIN_SET = 5;
export const REVISION_SESSION_MAX_SET = 120;
export const PLAN_BONUS_XP = 20;
export const REVISION_XP = 10;
export const REVISION_GAPS = [1, 3, 7, 21] as const;
export const REVISION_MAX_GAP_DAYS = 60;

// Phase P5 Reminders & Timer Alarm Constants
export const MAX_REMINDERS_PER_DAY = 3;
export const QUIET_HOURS_START = '22:00';
export const QUIET_HOURS_END = '07:00';
export const DEFAULT_MORNING_REMINDER_TIME = '08:00';
export const DEFAULT_EVENING_REMINDER_TIME = '21:30';

// Timer Alarm Constants (docs/phase4/planner-spec.md)
export const ALARM_RING_SECONDS = 15;
export const ALARM_CYCLE_SECONDS = 15;
export const DEFAULT_TIMER_ALARM_SOUND = 'piano_morning';
export const DEFAULT_TIMER_ALARM_VOLUME = 70;

export const TIMER_ALARM_SOUNDS = [
  { id: 'piano_morning', label: 'Piano morning', description: 'Soft plucked arpeggio in major pentatonic' },
  { id: 'soft_bells', label: 'Soft bells', description: 'Warm bells with long overlapping decays' },
  { id: 'focus_glow', label: 'Focus glow', description: 'Soft pad tones that slowly swell with a light plucked melody' },
] as const;

export type AlarmSoundId = 'piano_morning' | 'soft_bells' | 'focus_glow';

export function normalizeAlarmSound(sound?: string | null): AlarmSoundId {
  if (sound === 'soft_bells') return 'soft_bells';
  if (sound === 'focus_glow') return 'focus_glow';
  return 'piano_morning';
}

export const AI_DAILY_LIMIT = 30; // 30 actions (AGENTS.md)
export const MAX_STUDENT_ACCOUNTS = 6; // Maximum active, non-admin, verified student accounts allowed
export const MAX_STUDENTS = 10; // Legacy maximum allowed students constant (superseded by MAX_STUDENT_ACCOUNTS)
export const STUDENT_DAILY_CALLS = 45; // Real Gemini calls per student per day (35 study+OCR, 10 chat)
export const CHAT_DAILY_CALLS = 10; // Real Gemini attempts per student per day for chat-type actions
export const STUDY_DAILY_CALLS = 35; // Real Gemini calls per student per day for study packs and OCR (STUDENT_DAILY_CALLS - CHAT_DAILY_CALLS)
export const MAX_CHAT_CONTEXT_CHARS = 24000; // Trimmed context for chat-type actions
export const CHAT_ALTERNATE_LIMIT = 2; // Maximum alternate explanations per explain chain
export const CHAT_HISTORY_MESSAGES = 4; // Number of recent thread messages passed as chat history
export const CHAT_MAX_QUESTION_CHARS = 1000; // Maximum length of a student chat question
export const CHAT_MAX_OUTPUT_TOKENS = 1024; // Notes mode max output tokens
export const CHAT_MAX_OUTPUT_TOKENS_EXPLAIN = 3072; // Explain/alternate mode max output tokens
export const CHAT_MAX_OUTPUT_TOKENS_NUMERICAL = 3072; // Numerical mode max output tokens
export const OCR_MAX_PAGES_PER_FILE = 6; // Maximum scanned pages/photos per upload needing Gemini

// Phase 4 OCR Constants (docs/phase4/notes-spec.md)
export const OCR_DAILY_LIMIT = 30; // 30 files per student per day
export const OCR_DAILY_PAGES = 60; // 60 pages per student per day read by Gemini
export const GEMINI_RPM = 12; // In-process sliding window calls per minute limit
export const GEMINI_RPD_SOFT = 480; // Soft daily calls limiter

/**
 * OCR max pages allowed per typed document (with text layer).
 * 60 pages per document. Over the limit: refuse before any AI call.
 */
export const OCR_MAX_PAGES = 60;

/**
 * Maximum character limit for recognized OCR text from uploaded files (~60 pages * 3,000 chars/page = 180,000 chars).
 * Consistent with MAX_STUDY_PACK_CHARS = 200,000, leaving sufficient headroom for chapter aggregation.
 * If OCR text exceeds this maximum, first pages fitting the limit are saved and excess pages become unread.
 */
export const MAX_RECOGNIZED_TEXT_CHARS = 180000;

/**
 * Chunk size for page-by-page PDF reading.
 * 6 pages per chunk (TASK: SAVE-QUOTA). A 28-page scanned PDF needs 5 Gemini calls.
 */
export const OCR_CHUNK_PAGE_SIZE = 6;

export const STUDY_PACK_KINDS = [
  'mind_map',
  'flowchart',
  'formula_sheet',
  'cheat_sheet',
  'flashcards',
  'daily_quiz',
] as const;

export type StudyPackKind = (typeof STUDY_PACK_KINDS)[number];

export const STUDY_PACK_STATUSES = [
  'draft',
  'approved',
  'reported_removed',
  'NO_PROCESS',
] as const;

export const AI_COPY = {
  LIMIT_TITLE: 'Daily AI limit reached',
  LIMIT_MESSAGE: 'Saved material is available. Fresh generation can be used tomorrow.',
  ERROR_TITLE: 'Something went wrong, try again',
  ERROR_MESSAGE: 'Your saved raw note is unchanged.',
  NO_PROCESS_TITLE: 'No step-by-step process found in your notes.',
  NO_PROCESS_MESSAGE: 'Add ordered steps to your raw note, then regenerate.',
  READING_NOTES_TITLE: 'Reading your notes',
  READING_NOTES_MESSAGE: 'OCR is preserving the words and formulas exactly as they appear.',
  BUILDING_MIND_MAP: 'Building your mind map',
  EXPLAIN_BADGE: 'AI explanation, not from your notes',
  APPROVED_AND_SAVED: 'Approved and saved',
  REPORT_ACTION: 'This looks wrong',
  SCOPE_TOO_LARGE: 'This scope has too many notes to process at once. Reduce notes or select a subtopic.',
  SERVICE_BUSY: 'The AI service is busy or out of quota right now. Nothing was lost. Try again later.',
  QUOTA_EXHAUSTED: "The AI service has reached today's free quota. Nothing was lost. Try again later.",
  WAITING_FOR_SLOT: 'Waiting for a free AI slot',
  UNREADABLE_OCR: 'This file could not be read. Try a clearer photo or PDF.',
  RATE_LIMIT_OCR: 'The AI is busy right now. Your pages so far are saved. Retry in a few minutes.',
  ERROR_OCR: 'Something went wrong while reading. Your pages so far are saved. Retry.',
  formatDailyActionLimit: (n: number) => `You have used all ${n} AI ${pluralize(n, 'action', 'actions')} for today. They reset at midnight.`,
  formatFilePagesLimit: (n: number, max: number = 60) => `This file has ${n} ${pluralize(n, 'page', 'pages')}. The limit is ${max} pages per file. Please split it and upload in parts.`,
  formatFileSizeLimit: (x: string | number, max: number = 5) => `This file is ${x} MB. The limit is ${max} MB.`,
  formatPageBudgetLimit: (n: number, max: number = 60) => `Today's reading limit is ${max} pages. You have ${n} ${pluralize(n, 'page', 'pages')} left. Upload a shorter file or try tomorrow.`,
  formatScannedFilePagesLimit: (n: number, max: number = 6) => `This scanned file has ${n} ${pluralize(n, 'page', 'pages')}. Please upload up to ${max} ${pluralize(max, 'page', 'pages')} at a time.`,
  formatCallShareLimit: (left: number, needed: number, resetTime: string) => `You have ${left} AI ${pluralize(left, 'call', 'calls')} left today. This needs about ${needed} ${pluralize(needed, 'call', 'calls')}. It resets at ${resetTime}.`,
  formatChatShareLimit: (limit: number, resetTime: string) => `You have used your ${limit} chat messages for today. They reset at ${resetTime}. Study packs still work.`,
} as const;

/**
 * Size guard constant for study pack generation.
 * Raised from 50,000 to 200,000 characters (~50k tokens).
 * Gemini Flash 1.5/2.0 context window is 1,000,000 tokens (~4M chars).
 * 200k chars uses < 6% of model capacity, providing ample headroom for chapter-wide note aggregation
 * while safely retaining the 413 guard against runaway input size.
 */
export const MAX_STUDY_PACK_CHARS = 200000;

/**
 * Canonical Owner Emails List
 * All three owner emails must be protected across API routes, background jobs, and tests.
 */
export const OWNER_EMAILS = [
  'cramjee05371@gmail.com',
  'cramjee053719@gmail.com',
  'cramjee.prep@gmail.com',
] as const;

/**
 * Returns the combined lowercase list of owner emails (canonical constants + env values OWNER_EMAIL / OWNER_EMAILS).
 */
export function getOwnerEmails(): string[] {
  const set = new Set<string>();
  for (const email of OWNER_EMAILS) {
    const trimmed = email.trim().toLowerCase();
    if (trimmed) set.add(trimmed);
  }
  if (typeof process !== 'undefined' && process.env) {
    if (process.env.OWNER_EMAIL) {
      const single = process.env.OWNER_EMAIL.trim().toLowerCase();
      if (single) set.add(single);
    }
    if (process.env.OWNER_EMAILS) {
      const items = process.env.OWNER_EMAILS.split(',');
      for (const item of items) {
        const trimmed = item.trim().toLowerCase();
        if (trimmed) set.add(trimmed);
      }
    }
  }
  return Array.from(set);
}

export function isOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getOwnerEmails().includes(normalized);
}

export function isCapExemptTestEmail(
  email?: string | null,
  nodeEnv: string | undefined = typeof process !== 'undefined' ? process.env?.NODE_ENV : undefined
): boolean {
  if (nodeEnv === 'production') return false;
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return normalized.startsWith('verify_');
}

/**
 * Asserts that an email is a safe test email starting with "verify_".
 * Throws an Error if the email does not start with "verify_".
 */
export function assertSafeTestEmail(email?: string | null): void {
  if (!email || typeof email !== 'string' || !email.trim().toLowerCase().startsWith('verify_')) {
    throw new Error(`Unsafe test email: "${email}". Tests may only delete users whose email starts with "verify_".`);
  }
}

export const PROFILE_COMPLETION_XP = 50;

/**
 * Parses an optional environment-style string into a strict positive integer.
 * Returns the fallback when unset, empty, or not a valid positive base-10 integer.
 */
export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return fallback;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export * from './testHooks.js';
export * from './figures.js';
export * from './leitner.js';
export * from './heatmap.js';


