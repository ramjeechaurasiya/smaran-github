import { pool } from '../database/db.js';

export async function reportAiUsage() {
  const client = await pool.connect();
  try {
    const todayQuery = `
      SELECT 
        u.email,
        a.generations,
        a.chat_messages,
        a.explains,
        (a.generations + a.chat_messages + a.explains) AS total_requests
      FROM ai_usage_daily a
      JOIN users u ON u.id = a.user_id
      WHERE a.day = CURRENT_DATE
      ORDER BY total_requests DESC;
    `;
    const { rows } = await client.query<{
      email: string;
      generations: number;
      chat_messages: number;
      explains: number;
      total_requests: number;
    }>(todayQuery);

    console.log('\n======================================================');
    console.log(' SMARAN AI USAGE REPORT (TODAY)');
    console.log('======================================================');

    if (rows.length === 0) {
      console.log('No AI requests recorded today.');
    } else {
      let totalGen = 0;
      let totalChat = 0;
      let totalExp = 0;

      console.log(
        'Student'.padEnd(30) +
          'Generations'.padEnd(14) +
          'Chat'.padEnd(10) +
          'Explain'.padEnd(10) +
          'Total'
      );
      console.log('----------------------------------------------------------------------');

      for (const r of rows) {
        totalGen += r.generations;
        totalChat += r.chat_messages;
        totalExp += r.explains;
        console.log(
          r.email.padEnd(30) +
            String(r.generations).padEnd(14) +
            String(r.chat_messages).padEnd(10) +
            String(r.explains).padEnd(10) +
            String(r.total_requests)
        );
      }
      console.log('----------------------------------------------------------------------');
      console.log(
        'GLOBAL TOTALS:'.padEnd(30) +
          String(totalGen).padEnd(14) +
          String(totalChat).padEnd(10) +
          String(totalExp).padEnd(10) +
          String(totalGen + totalChat + totalExp)
      );
    }
    console.log('======================================================\n');
  } finally {
    client.release();
    await pool.end();
  }
}

reportAiUsage()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[AI Usage Error]', err);
    process.exit(1);
  });
