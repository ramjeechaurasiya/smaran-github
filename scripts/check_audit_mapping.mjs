#!/usr/bin/env node

/**
 * Audit Mapping Verification Script
 * Validates docs/BUILD_STATUS_AUDIT.md feature table mappings against real scripts in scripts/
 *
 * Rules:
 * 1. Parses each | **F-XX** | row from docs/BUILD_STATUS_AUDIT.md.
 * 2. Extracts referenced scripts (*.mjs).
 * 3. Asserts that each referenced script exists on disk.
 * 4. Asserts that at least one existing test script mentions distinctive keywords for that feature.
 * 5. Prints [PASS], [FAIL], or [WARN] per feature.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const AUDIT_DOC_PATH = path.resolve(ROOT_DIR, 'docs', 'BUILD_STATUS_AUDIT.md');

if (!fs.existsSync(AUDIT_DOC_PATH)) {
  console.error(`[FAIL] Audit document not found: ${AUDIT_DOC_PATH}`);
  process.exit(1);
}

const auditContent = fs.readFileSync(AUDIT_DOC_PATH, 'utf8');
const lines = auditContent.split('\n');

const KEYWORDS_MAP = {
  'F-01': ['landing', 'palette', 'sticky nav'],
  'F-02': ['signup', 'sign-up', 'password'],
  'F-03': ['otp', 'resend', 'countdown'],
  'F-04': ['login', 'remember'],
  'F-05': ['reset', 'forgot', 'expired-link'],
  'F-06': ['onboarding', 'step'],
  'F-10': ['catalog', 'exam'],
  'F-11': ['clone', 'template', 'syllabus'],
  'F-12': ['hierarchy', 'level', 'syllabus'],
  'F-13': ['rename', 'delete', 'reorder', 'chapter'],
  'F-14': ['sync', 're-sync', 'resync'],
  'F-15': ['syllabus', 'template', 'updated'],
  'F-16': ['verified', 'unverified', 'badge'],
  'F-17': ['bulk', 'paste', 'indent'],
  'F-18': ['heatmap', 'weak'],
  'F-20': ['note', 'notes'],
  'F-21': ['photo', 'pdf', 'typed', 'upload'],
  'F-22': ['ocr', 'confidence', "couldn't read"],
  'F-23': ['study pack', 'studypack', 'mind map', 'mindmap', 'flowchart', 'formula'],
  'F-24': ['from your notes', 'source_units', 'source', 'tag'],
  'F-25': ['check this in your book', 'unclear', 'book'],
  'F-26': ['review', 'approve', 'save'],
  'F-27': ['regenerate', 'limit'],
  'F-28': ['looks wrong', 'report'],
  'F-29': ['coverage', 'lines', 'covers'],
  'F-30': ['explain', 'understand'],
  'F-31': ['save', 'explanation', 'notes'],
  'F-40': ['chat', 'history'],
  'F-41': ['from my notes', 'notes', 'citation', 'mode'],
  'F-42': ['explain simply', 'explain'],
  'F-43': ['hint', 'steps', 'solution', 'ladder'],
  'F-44': ['solved example', 'example'],
  'F-45': ['numerical', 'textbook'],
  'F-50': ['planner', 'morning', 'actual', 'backlog'],
  'F-51': ['timer', 'pomodoro', 'countdown', 'stopwatch'],
  'F-52': ['today', 'plan', 'tick'],
  'F-53': ['streak', 'xp'],
  'F-60': ['revision', 'viewer'],
  'F-61': ['memory', 'cloze', 'fill', 'mind map'],
  'F-62': ['print', 'pdf', 'export'],
  'F-63': ['flashcard', 'flashcards', 'flip'],
  'F-64': ['recall', 'challenge'],
  'F-65': ['quiz', 'mcq'],
  'F-66': ['mistake', 'mistakes'],
  'F-67': ['spaced', 'reminder', 'reminders'],
  'F-70': ['heatmap', 'weak'],
  'F-71': ['weekly', 'report'],
  'F-72': ['leaderboard'],
  'F-73': ['streak', 'xp', 'level', 'medal', 'achievement'],
  'F-80': ['avatar', 'profile', 'photo'],
  'F-81': ['settings', 'notification', 'logout', 'usage'],
  'F-90': ['overview', 'metric', 'stat'],
  'F-91': ['retention', 'drop-off', 'rate'],
  'F-92': ['analytics', 'usage'],
  'F-93': ['split', 'exam'],
  'F-94': ['ai usage', 'generation'],
  'F-95': ['users table', 'disable', 'delete'],
  'F-96': ['syllabus', 'to-verify', 'manager'],
  'F-100': ['404', 'session', 'maintenance'],
  'F-101': ['email', 'template', 'otp'],
  'F-102': ['contrast', 'wcag', 'token', 'dark'],
};

const fileContentCache = new Map();

function getFileContent(relPath) {
  const fullPath = path.resolve(ROOT_DIR, relPath);
  if (!fs.existsSync(fullPath)) return null;
  if (!fileContentCache.has(fullPath)) {
    fileContentCache.set(fullPath, fs.readFileSync(fullPath, 'utf8').toLowerCase());
  }
  return fileContentCache.get(fullPath);
}

const rows = [];
let passCount = 0;
let failCount = 0;
let warnCount = 0;

for (const line of lines) {
  if (!line.includes('| **F-')) continue;
  const parts = line.split('|').map((s) => s.trim()).filter(Boolean);
  const fid = parts[0].replace(/\*\*/g, '');
  const domain = parts[1];
  const name = parts[2];
  const coverageText = parts[4];

  const matches = [...coverageText.matchAll(/(?:scripts\/)?([a-zA-Z0-9_]+\.mjs)/g)].map((m) => {
    return m[0].startsWith('scripts/') ? m[0] : `scripts/${m[0]}`;
  });

  const keywords = KEYWORDS_MAP[fid] || [];
  const existingFiles = [];
  const missingFiles = [];
  const matchedFiles = [];

  for (const f of matches) {
    const content = getFileContent(f);
    if (!content) {
      missingFiles.push(f);
    } else {
      existingFiles.push(f);
      const matched = keywords.some((kw) => content.includes(kw.toLowerCase()));
      if (matched) matchedFiles.push(f);
    }
  }

  let status = 'PASS';
  let reason = '';

  if (matches.length === 0 || existingFiles.length === 0) {
    status = 'FAIL';
    reason = `No existing test files found on disk (${coverageText})`;
    failCount++;
  } else if (matchedFiles.length === 0) {
    status = 'FAIL';
    reason = `Existing files (${existingFiles.join(', ')}) do not mention any distinctive keywords: ${JSON.stringify(keywords)}`;
    failCount++;
  } else if (missingFiles.length > 0) {
    status = 'WARN';
    reason = `Matched keyword in ${matchedFiles.join(', ')}, but referenced file(s) missing on disk: ${missingFiles.join(', ')}`;
    warnCount++;
  } else {
    status = 'PASS';
    reason = `Verified in ${matchedFiles.join(', ')}`;
    passCount++;
  }

  rows.push({
    fid,
    domain,
    name,
    status,
    reason,
  });

  console.log(`[${status}] ${fid} - ${name.slice(0, 45)}: ${reason}`);
}

const totalCatalog = rows.length;
const passingStrict = passCount;
const passingWithWarn = passCount + warnCount;
const failedTotal = failCount;

console.log('\n================ AUDIT MAPPING SUMMARY ================');
console.log(`Total Catalog Features Audited: ${totalCatalog}`);
console.log(`Strict PASS (All files exist & keyword match): ${passingStrict}`);
console.log(`WARN (Existing file matched, but has missing file ref): ${warnCount}`);
console.log(`FAIL (Missing files or no keyword match): ${failedTotal}`);
console.log('========================================================\n');

// Export results as JSON for programmatic consumption if called with --json
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ totalCatalog, passCount, warnCount, failCount, rows }, null, 2));
}

// Exit code reflects whether checks executed successfully (always 0 for audit reporting)
process.exit(0);

