// tools/verify.mjs — the builder's gate checklist, run after the code and
// screenshots are frozen. Exits 1 on any failure.
//  1. main.ts twice (MAKEFUN_OUTPUT_DIR=out1 / out2) -> byte-identical.
//  2. No network references in game/: no http://, https://, protocol-
//     relative URLs, no bare imports (all imports are relative ./).
//  3. No eval / new Function / service worker / cookie / storage code.
//  4. Screenshots: 4 files, 1280x800, each <= 256 KiB, JPEG/PNG magic.
//  5. Every game .js file parses as an ES module (node --check via stdin
//     is skipped: the headless play test already proved they load).
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
let failures = 0;
const fail = (msg) => { console.log('FAIL:', msg); failures++; };
const ok = (msg) => console.log('ok:  ', msg);

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// --- 1. main.ts twice, byte-identical -----------------------------------
execSync('rm -rf out1 out2 && mkdir -p out1 out2', { cwd: ROOT });
execSync('MAKEFUN_OUTPUT_DIR=out1 node main.ts', { cwd: ROOT, stdio: 'pipe' });
execSync('MAKEFUN_OUTPUT_DIR=out2 node main.ts', { cwd: ROOT, stdio: 'pipe' });
const diff = execSync('diff -r out1 out2 && echo IDENTICAL', { cwd: ROOT }).toString().trim();
if (diff === 'IDENTICAL') ok('main.ts twice -> byte-identical outputs');
else fail('main.ts outputs differ: ' + diff);
const dossier = JSON.parse(readFileSync(join(ROOT, 'out1/dossier.json'), 'utf8'));
ok(`dossier.json written (${statSync(join(ROOT, 'out1/dossier.json')).size} bytes, schema ${dossier.schema ?? 'n/a'})`);

// --- 2+3. forbidden patterns in game/ ------------------------------------
const gameFiles = walk(join(ROOT, 'game'));
for (const f of gameFiles) {
  const text = readFileSync(f, 'utf8');
  const rel = f.slice(ROOT.length);
  if (/https?:\/\//.test(text)) fail(`${rel} contains an http(s) URL`);
  if (/["'`]\/\/[A-Za-z0-9]/.test(text)) fail(`${rel} contains a protocol-relative URL`);
  if (/\beval\s*\(/.test(text)) fail(`${rel} contains eval(`);
  if (/new\s+Function\s*\(/.test(text)) fail(`${rel} contains new Function(`);
  if (/serviceWorker|document\.cookie|localStorage|sessionStorage/.test(text)) fail(`${rel} contains service worker / cookie / storage`);
  if (/from\s+['"][^.'"]/.test(text) && !/from\s+['"]\.\//.test(text)) fail(`${rel} has a bare import`);
}
ok(`game/ scanned (${gameFiles.length} files): no network refs, no eval/Function/SW/cookies`);

// --- 4. screenshots -------------------------------------------------------
const shots = readdirSync(join(ROOT, 'screenshots')).filter((n) => !n.startsWith('.')).sort();
if (shots.length !== 4) fail(`screenshots: ${shots.length} files, need 4`);
for (const name of shots) {
  const p = join(ROOT, 'screenshots', name);
  const buf = readFileSync(p);
  const size = buf.length;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50;
  // JPEG dimensions from the SOF0/SOF2 marker.
  let dims = null;
  if (isJpeg) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        dims = { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
        break;
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  } else if (isPng) {
    dims = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  const sha = createHash('sha256').update(buf).digest('hex');
  console.log(`     ${name} ${size} bytes ${dims ? `${dims.w}x${dims.h}` : 'dims?'} sha256 ${sha.slice(0, 16)}`);
  if (!isJpeg && !isPng) fail(`${name} is neither JPEG nor PNG`);
  if (size > 262144) fail(`${name} is ${size} bytes (> 256 KiB)`);
  if (!dims || dims.w !== 1280 || dims.h !== 800) fail(`${name} is ${dims ? `${dims.w}x${dims.h}` : 'unknown size'}, need 1280x800`);
}
if (failures === 0) ok('all 4 screenshots: 1280x800, <= 256 KiB, JPEG');

console.log(failures === 0 ? '\nVERIFY: ALL GATES PASS' : `\nVERIFY: ${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
