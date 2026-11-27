import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const cliAiProvider = process.env.AI_PROVIDER;
const cliGeminiApiKey = process.env.GEMINI_API_KEY;

// Search upwards for .env files (handles workspace nested paths)
let curr = path.dirname(fileURLToPath(import.meta.url));
const envFiles: string[] = [];
while (curr && curr !== path.dirname(curr)) {
  const envFile = path.join(curr, '.env');
  if (fs.existsSync(envFile)) {
    envFiles.push(envFile);
  }
  curr = path.dirname(curr);
}
// Load from top root down to local
for (const envFile of envFiles.reverse()) {
  dotenv.config({ path: envFile });
}
dotenv.config();

if (cliAiProvider !== undefined) process.env.AI_PROVIDER = cliAiProvider;
if (cliGeminiApiKey !== undefined) process.env.GEMINI_API_KEY = cliGeminiApiKey;

async function main() {
  const { getAIProvider, GeminiAIProvider } = await import('../services/ai/geminiProvider.js');
  const { MockAIProvider } = await import('../services/ai/mockProvider.js');

  const isMock = process.env.AI_PROVIDER === 'mock';
  const rawKey = (process.env.GEMINI_API_KEY || '').trim();
  const isKeyConfigured = rawKey.length > 0;
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  if (isMock) {
    console.log('[AI Check] Notice: AI_PROVIDER=mock is active. Mock notice: no network call made.');
    console.log('Provider: mock');
    console.log(`Model: ${model}`);
    console.log(`Key configured: ${isKeyConfigured ? 'yes' : 'no'}`);
    console.log('Latency: 0ms');
    console.log('Status: ok (mock)');
    process.exit(0);
  }

  console.log('Provider: gemini');
  console.log(`Model: ${model}`);
  console.log(`Key configured: ${isKeyConfigured ? 'yes' : 'no'}`);

  if (!isKeyConfigured) {
    console.error('Status: failed (GEMINI_API_KEY is not configured)');
    process.exit(1);
  }

  const provider = getAIProvider();
  if (provider instanceof MockAIProvider) {
    console.log('[AI Check] Notice: Mock provider is active; no network call made.');
    console.log('Status: ok (mock)');
    process.exit(0);
  }

  const startTime = Date.now();
  try {
    const prompt = 'Output JSON: {"status":"ok"}';
    const schema = {
      type: 'OBJECT',
      properties: {
        status: { type: 'STRING' },
      },
      required: ['status'],
    };

    await provider.generate(prompt, schema, 15000, { purpose: 'check' });
    const latency = Date.now() - startTime;
    console.log(`Latency: ${latency}ms`);
    console.log('Status: ok');
    process.exit(0);
  } catch (err: any) {
    const latency = Date.now() - startTime;
    console.log(`Latency: ${latency}ms`);
    let safeMessage = err?.message || String(err);
    if (rawKey && safeMessage.includes(rawKey)) {
      safeMessage = safeMessage.replaceAll(rawKey, '[REDACTED]');
    }
    // Redact any URL query key parameters
    safeMessage = safeMessage.replace(/key=[a-zA-Z0-9_\-]+/gi, 'key=[REDACTED]');
    console.error(`Status: failed (${safeMessage})`);
    process.exit(1);
  }
}

main().catch((err) => {
  let msg = err?.message || String(err);
  const rawKey = (process.env.GEMINI_API_KEY || '').trim();
  if (rawKey && msg.includes(rawKey)) {
    msg = msg.replaceAll(rawKey, '[REDACTED]');
  }
  msg = msg.replace(/key=[a-zA-Z0-9_\-]+/gi, 'key=[REDACTED]');
  console.error('Fatal AI check error:', msg);
  process.exit(1);
});
