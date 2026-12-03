#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'apps', 'api', 'dist');

if (!fs.existsSync(distDir)) {
  console.error(`[FAIL] Dist directory does not exist: ${distDir}`);
  console.error('Run "npm run build --workspace=apps/api" first.');
  process.exit(1);
}

function walkDir(dir) {
  let files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files = files.concat(walkDir(fullPath));
    } else if (entry.isFile() && fullPath.endsWith('.js')) {
      files.push(fullPath);
    }
  }
  return files;
}

const jsFiles = walkDir(distDir);

if (jsFiles.length === 0) {
  console.error(`[FAIL] No .js files found in ${distDir}`);
  process.exit(1);
}

let failCount = 0;
let passCount = 0;

for (const file of jsFiles) {
  const relPath = path.relative(projectRoot, file).replace(/\\/g, '/');
  const res = spawnSync(process.execPath, ['--check', file], {
    encoding: 'utf8',
  });

  if (res.status !== 0) {
    failCount++;
    console.error(`[FAIL] ${relPath}`);
    if (res.stderr) {
      console.error(res.stderr.trim());
    }
  } else {
    passCount++;
  }
}

console.log(`\ncheck:dist summary: ${passCount} passed, ${failCount} failed (${jsFiles.length} total files checked)`);

if (failCount > 0) {
  process.exit(1);
} else {
  console.log('[PASS] All emitted files in apps/api/dist are valid JavaScript syntax.');
  process.exit(0);
}

