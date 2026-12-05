// tools/retakes9.mjs — ninth retake pass, shot 01 only.
// Retakes6's shot01 drove to lake+160 (outside the contract trigger)
// and drilled 0 cores, landing SCIENCE 0 / 0 contracts. This is the
// retakes.mjs driver verbatim — the one that produced the good cover:
// drill the nearest vein to spawn first, scan, drive to (480,450)
// (42u from the lake centre on seed 20261204), wait for t=85, hold W
// for the dust trail, shoot mid-drive.
import { serveGame, launchChrome, newPage, driveTo, drillHere, gameState, sleep } from './cdp.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
const server = await serveGame();
const chrome = await launchChrome();
const errors = [];

async function freshPage() {
  const page = await newPage();
  await page.enable();
  await page.navigate('http://127.0.0.1:8931/index.html?seed=20261204');
  for (let i = 0; i < 30; i++) {
    const loaded = await page.eval(`!!(window.__game && window.__game.game)`).catch(() => false);
    if (loaded) break;
    if (i === 29) throw new Error('game did not load (window.__game missing)');
    await sleep(500);
  }
  await sleep(1200);
  await page.tap('Enter', 'Enter');
  await sleep(400);
  return page;
}

function checkErrors(page, name) {
  const errs = page.consoleErrors();
  if (errs.length > 0) {
    console.log(`!! ${name}: ${errs.length} console errors`);
    errors.push(name);
  }
}

async function waitUntil(page, t, timeoutMs = 400000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const s = await gameState(page);
    if (s.phase !== 'playing') throw new Error('game left playing state');
    if (s.time >= t) return s;
    await sleep(400);
  }
  throw new Error(`timeout waiting for sol time ${t}`);
}

async function shot01() {
  const page = await freshPage();
  let s = await gameState(page);
  const vs = s.veins.filter((v) => !v.h && v.c > 0);
  vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
  await drillHere(page, 16000);
  await page.tap('KeyE', 'e');
  await sleep(600);
  await driveTo(page, 480, 450, { timeoutMs: 120000, arriveDist: 150 });
  s = await waitUntil(page, 85);
  await page.keyDown('KeyW', 'w');
  await sleep(900);
  await page.shot(`${SHOTS}01-cover.jpg`);
  await page.keyUp('KeyW', 'w');
  console.log('01-cover: time', Math.round(s.time), 'bat', s.bat, 'sci', s.sci, 'missions', s.missions);
  checkErrors(page, '01-cover');
}

try {
  await shot01();
} catch (err) {
  console.error('RETAKES9 FAILED:', err);
  errors.push(String(err));
} finally {
  chrome.kill();
  server.close();
}
try {
  const buf = await readFile(`${SHOTS}01-cover.jpg`);
  console.log('01-cover.jpg', buf.length, 'bytes sha256', createHash('sha256').update(buf).digest('hex').slice(0, 16));
} catch { console.log('01-cover.jpg MISSING'); }
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES9 OK, no console errors');
process.exit(errors.length ? 1 : 0);
