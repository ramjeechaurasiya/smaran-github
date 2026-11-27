import argon2 from 'argon2';
import { authenticator } from 'otplib';
import readline from 'readline';
import { pool } from '../database/db.js';

function promptInput(queryText: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) =>
    rl.question(queryText, (ans) => {
      rl.close();
      resolve(ans.trim());
    })
  );
}

export async function createAdmin() {
  console.log('\n======================================================');
  console.log(' SMARAN ADMIN ACCOUNT SETUP');
  console.log('======================================================');

  const email = (await promptInput('Enter Admin Email: ')).toLowerCase();
  if (!email || !email.includes('@')) {
    console.error('Invalid email address.');
    process.exit(1);
  }

  const password = await promptInput('Enter Admin Password (min 12 chars): ');
  if (!password || password.length < 12) {
    console.error('Password must be at least 12 characters.');
    process.exit(1);
  }

  const pepper = process.env.PASSWORD_PEPPER || '';
  const passwordHash = await argon2.hash(password + pepper, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });

  const totpSecret = authenticator.generateSecret();
  const otpauth = authenticator.keyuri(email, 'Smaran Admin', totpSecret);

  const client = await pool.connect();
  try {
    await client.query(
      `
      INSERT INTO admin_users (email, password_hash, totp_secret, role)
      VALUES ($1, $2, $3, 'admin')
      ON CONFLICT (email) DO UPDATE
      SET password_hash = $2, totp_secret = $3, last_login_at = NULL;
    `,
      [email, passwordHash, totpSecret]
    );

    console.log('\n✓ Admin account created / updated successfully!');
    console.log(`Email: ${email}`);
    console.log(`TOTP Secret: ${totpSecret}`);
    console.log(`OTPAuth URI (Import into Google Authenticator/Authy):`);
    console.log(otpauth);
    console.log('======================================================\n');
  } finally {
    client.release();
    await pool.end();
  }
}

createAdmin()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Admin Create Error]', err);
    process.exit(1);
  });
