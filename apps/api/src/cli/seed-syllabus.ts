/**
 * Smaran Syllabus Seed Script (Replaced by CSV Catalog Import)
 *
 * Runs the authentic CSV syllabus import system.
 */
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function seedSyllabus() {
  console.log('=== Smaran Syllabus Catalog Import ===');
  console.log('Importing authentic curriculum chapters from /syllabus-data/*.csv...');

  const scriptPath = path.resolve(__dirname, '../../../../scripts/syllabus_import.mjs');

  return new Promise<void>((resolve, reject) => {
    const proc = spawn('node', [scriptPath, '--apply'], {
      stdio: 'inherit',
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Syllabus import exited with code ${code}`));
      }
    });
  });
}

if (process.argv[1] && process.argv[1].endsWith('seed-syllabus.ts')) {
  seedSyllabus()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
