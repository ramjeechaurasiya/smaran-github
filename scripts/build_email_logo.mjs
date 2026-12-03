import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const SVG_SOURCE = path.join(REPO_ROOT, 'apps', 'web', 'src', 'assets', 'smaran_logo_light.svg');
const OUT_DIR = path.join(REPO_ROOT, 'apps', 'api', 'assets', 'email');
const OUT_FILE = path.join(OUT_DIR, 'smaran_logo.png');

if (!fs.existsSync(SVG_SOURCE)) {
  console.error(`[ERROR] SVG source not found: ${SVG_SOURCE}`);
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  console.log(`Reading SVG from: ${SVG_SOURCE}`);
  const svgBuffer = fs.readFileSync(SVG_SOURCE);

  await sharp(svgBuffer)
    .resize(480) // width 480 px, height auto from aspect ratio
    .png({ compressionLevel: 9 })
    .toFile(OUT_FILE);

  const stats = fs.statSync(OUT_FILE);
  const sizeKb = (stats.size / 1024).toFixed(2);
  console.log(`Generated PNG: ${OUT_FILE}`);
  console.log(`Size: ${stats.size} bytes (${sizeKb} KB)`);

  if (stats.size > 60 * 1024) {
    console.error(`[ERROR] File size ${sizeKb} KB exceeds 60 KB limit!`);
    process.exit(1);
  }

  // Verify PNG signature: 89 50 4E 47 0D 0A 1A 0A
  const buf = fs.readFileSync(OUT_FILE);
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;

  if (!isPng) {
    console.error(`[ERROR] Output file does not have valid PNG signature!`);
    process.exit(1);
  }

  const metadata = await sharp(OUT_FILE).metadata();
  console.log(`Dimensions: ${metadata.width}x${metadata.height}`);
  console.log('[SUCCESS] Email logo PNG built successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
