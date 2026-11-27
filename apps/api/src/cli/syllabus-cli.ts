/**
 * Smaran Syllabus CLI
 *
 * Commands:
 * - to-verify: Lists all catalog chapters where verified = false
 * - verify <chapter_id> [--on YYYY-MM-DD]: Marks a chapter as verified
 * - reseed: Reseeds syllabus templates safely via syllabus:import
 */
import { pool } from '../database/db.js';
import { verifyCatalogChapter } from '../lib/syllabusQueries.js';

async function listToVerify() {
  const client = await pool.connect();
  try {
    const res = await client.query(`
      SELECT cc.id, cc.name, cc.display_label, cc.chapter_no, cs.name as subject_name, ce.name as exam_name
      FROM catalog_chapter cc
      JOIN catalog_offering co ON cc.offering_id = co.id
      JOIN catalog_subject cs ON co.subject_id = cs.id
      JOIN catalog_exam ce ON co.exam_id = ce.id
      WHERE cc.verified = false AND cc.status = 'active'
      ORDER BY ce.sort_order, cs.sort_order, cc.sort_order, cc.id;
    `);

    console.log(`\n=== Smaran Syllabus: Items to Verify (${res.rows.length} total) ===\n`);
    if (res.rows.length === 0) {
      console.log('All catalog chapters are currently verified against official sources.');
      return;
    }

    console.table(
      res.rows.map((r: any) => ({
        ID: r.id,
        Exam: r.exam_name,
        Subject: r.subject_name,
        Chapter: r.display_label || r.name,
      }))
    );
  } finally {
    client.release();
    await pool.end();
  }
}

async function verifyNode(nodeId: string, verifiedOn?: string) {
  if (!nodeId) {
    console.error('Error: Chapter ID is required. Usage: npm run syllabus:verify -- <chapter_id> [--on YYYY-MM-DD]');
    process.exit(1);
  }

  try {
    const date = verifiedOn || new Date().toISOString().split('T')[0];
    const res = await verifyCatalogChapter(nodeId, date);

    if (!res) {
      console.error(`Catalog chapter not found with ID: ${nodeId}`);
    } else {
      console.log(`Successfully verified catalog chapter [${res.id}]: "${res.display_label || res.name}" on ${date}`);
    }
  } finally {
    await pool.end();
  }
}

async function reseed() {
  console.log('To import or re-import the syllabus catalog from CSVs, run:');
  console.log('  npm run syllabus:import -- --apply');
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  switch (command) {
    case 'to-verify':
      await listToVerify();
      break;
    case 'verify':
      const nodeId = args[1];
      const onIndex = args.indexOf('--on');
      const verifiedOn = onIndex !== -1 ? args[onIndex + 1] : undefined;
      await verifyNode(nodeId, verifiedOn);
      break;
    case 'reseed':
      await reseed();
      break;
    default:
      console.log('Usage:');
      console.log('  npm run syllabus:to-verify');
      console.log('  npm run syllabus:verify -- <chapter_id> [--on YYYY-MM-DD]');
      console.log('  npm run syllabus:reseed');
      break;
  }
}

main().catch((err) => {
  console.error('Error running syllabus CLI:', err);
  process.exit(1);
});
