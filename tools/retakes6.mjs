// tools/retakes6.mjs — retake shots 01 and 03 with the FINAL frozen code.
// 01 and 03 were taken before the LANDER warn threshold change
// (1200 -> 1000u) and the banner 3s -> 5s change, so they no longer match
// the submitted code. Same drivers as shots.mjs.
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
  // Wait for the game module to load (a stale chrome can leave __game
  // undefined; fail loudly instead of driving a dead page).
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

function carriedSum(c) {
  return Object.values(c).reduce((a, b) => a + b, 0);
}

async function shot01() {
  const page = await freshPage();
  // Drive to the crater lake (contract 4), scanning on the way.
  const lake = await page.eval(`(() => { const t = window.__game.game.terrain.sites.lake; return [Math.round(t.x), Math.round(t.y)]; })()`);
  await driveTo(page, lake[0] + 160, lake[1], { timeoutMs: 90000, arriveDist: 60 });
  await page.tap('KeyE', 'e');
  await sleep(300);
  // Drill the nearest vein near the lake.
  let s = await gameState(page);
  const vs = s.veins.filter((v) => !v.h && v.c > 0 && Math.hypot(v.x - s.x, v.y - s.y) < 700);
  if (vs.length > 0) {
    vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
    const before = carriedSum((await gameState(page)).carried);
    await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 60000, arriveDist: 30 });
    await drillHere(page, 20000);
    console.log('01 drilled', carriedSum((await gameState(page)).carried) - before, 'cores');
  }
  // Mid-day, densest frame: wait for t=85, scan once more for rings.
  await waitUntil(page, 85);
  await page.tap('KeyE', 'e');
  await sleep(500);
  s = await gameState(page);
  await page.shot(`${SHOTS}01-cover.jpg`);
  console.log('01-cover: time', Math.round(s.time), 'bat', s.bat, 'sci', s.sci, 'missions', s.missions);
  checkErrors(page, '01-cover');
}

async function shot03() {
  const page = await freshPage();
  // Storm night: scan-hold (flat battery) until the sol-1 night storm,
  // then shoot during the storm with headlights + scan rings.
  let lastScan = 0;
  let s = await gameState(page);
  while (s.time < 262) {
    if (Date.now() - lastScan > 6500) { await page.tap('KeyE', 'e'); lastScan = Date.now(); }
    await sleep(400);
    s = await gameState(page);
  }
  // Drive a little so the frame is not the spawn point, then scan.
  await driveTo(page, s.x + 300, s.y + 150, { timeoutMs: 30000, arriveDist: 60 });
  await page.tap('KeyE', 'e');
  await sleep(600);
  s = await gameState(page);
  await page.shot(`${SHOTS}03-storm-night.jpg`);
  console.log('03-storm-night: time', Math.round(s.time), 'storm', s.storm, 'bat', s.bat, 'missions', s.missions);
  checkErrors(page, '03-storm-night');
}

try {
  await shot01();
  await shot03();
} catch (err) {
  console.error('RETAKES6 FAILED:', err);
  errors.push(String(err));
} finally {
  chrome.kill();
  server.close();
}
for (const f of ['01-cover.jpg', '03-storm-night.jpg']) {
  try {
    const buf = await readFile(`${SHOTS}${f}`);
    console.log(f, buf.length, 'bytes sha256', createHash('sha256').update(buf).digest('hex').slice(0, 16));
  } catch { console.log(f, 'MISSING'); }
}
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES6 OK, no console errors');
process.exit(errors.length ? 1 : 0);
