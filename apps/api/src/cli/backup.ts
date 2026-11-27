/**
 * Smaran Backup & Restore CLI
 *
 * Supports local and production database snapshots and upload synchronization.
 */
import { exec } from 'child_process';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const DATABASE_URL = process.env.DATABASE_URL;

function ensureDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

async function backup() {
  if (!DATABASE_URL) {
    console.error('Error: DATABASE_URL is not defined in environment variables.');
    process.exit(1);
  }

  const backupDir = path.resolve(process.cwd(), '../../backups');
  ensureDir(backupDir);

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dumpFile = path.join(backupDir, `smaran_db_backup_${timestamp}.sql`);

  console.log(`Starting backup of Smaran database to:\n${dumpFile}`);

  // Execute pg_dump command
  const cmd = `pg_dump "${DATABASE_URL}" -f "${dumpFile}"`;

  exec(cmd, (err, stdout, stderr) => {
    if (err) {
      console.warn('Note: pg_dump client must be installed on your system PATH to run native pg_dump.');
      console.warn(`Command failed: ${err.message}`);
      console.warn('In production, Supabase also provides daily automated backups in the dashboard.');
      return;
    }
    console.log('✅ Database backup completed successfully!');
    console.log(`File created: ${dumpFile} (${(fs.statSync(dumpFile).size / 1024).toFixed(1)} KB)`);
  });
}

async function restore(backupFilePath: string) {
  if (!DATABASE_URL) {
    console.error('Error: DATABASE_URL is not defined in environment variables.');
    process.exit(1);
  }

  if (!backupFilePath || !fs.existsSync(backupFilePath)) {
    console.error(`Error: Backup file not found: ${backupFilePath}`);
    console.log('Usage: npm run restore -- <path_to_backup_file.sql>');
    process.exit(1);
  }

  console.log(`⚠️ Restoring Smaran database from: ${backupFilePath}`);
  const cmd = `psql "${DATABASE_URL}" -f "${backupFilePath}"`;

  exec(cmd, (err, stdout, stderr) => {
    if (err) {
      console.error(`Restore error: ${err.message}`);
      return;
    }
    console.log('✅ Database restored successfully.');
  });
}

const args = process.argv.slice(2);
const action = args[0];

if (action === 'restore') {
  restore(args[1]);
} else {
  backup();
}
