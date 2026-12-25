import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extDir = path.join(rootDir, 'browser-extension');
const manifestPath = path.join(extDir, 'manifest.json');

if (!fs.existsSync(manifestPath)) {
  console.error('Missing browser-extension/manifest.json');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const requiredFiles = [
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  manifest.options_page,
  ...(manifest.content_scripts || []).flatMap((cs) => [...(cs.js || []), ...(cs.css || [])]),
  ...Object.values(manifest.icons || {}),
].filter(Boolean);

let ok = true;
if (manifest.manifest_version !== 3) {
  console.error('manifest_version must be 3');
  ok = false;
}

for (const rel of requiredFiles) {
  const full = path.join(extDir, rel);
  if (!fs.existsSync(full)) {
    console.error(`Missing referenced extension file: ${rel}`);
    ok = false;
  }
}

if (ok) {
  console.log(`Chrome Extension Manifest V3 validated (${requiredFiles.length} referenced files present).`);
} else {
  process.exit(1);
}
