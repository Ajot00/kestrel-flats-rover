// tools/shots.mjs — takes the four screenshots by PLAYING the game:
// fresh load from the fixed default seed, scripted keyboard/mouse input
// only, no URL param that selects a scene or sets game state (only
// ?seed= for world generation). Each shot waits for the real game clock
// to reach the right moment (mid-day, dusk, storm night, lander return).
import { serveGame, launchChrome, newPage, driveTo, drillHere, gameState, sleep } from './cdp.mjs';
import { mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
await mkdir(SHOTS, { recursive: true });

const server = await serveGame();
const chrome = await launchChrome();
const errors = [];

async function freshPage() {
  const page = await newPage();
  await page.enable();
  await page.navigate('http://127.0.0.1:8931/index.html?seed=20261204');
  await sleep(1200);
  await page.tap('Enter', 'Enter');
  await sleep(400);
  return page;
}

function checkErrors(page, name) {
  const errs = page.consoleErrors();
  if (errs.length > 0) {
    console.log(`!! ${name}: ${errs.length} console errors`);
    for (const e of errs) console.log(JSON.stringify(e).slice(0, 300));
    errors.push(name);
  }
}

// Wait until the sol clock reaches `t` (polls live state).
async function waitUntil(page, t, timeoutMs = 400000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const s = await gameState(page);
    if (s.phase !== 'playing') throw new Error('game left playing state');
    if (s.time >= t) return s;
    await sleep(500);
  }
  throw new Error(`timeout waiting for sol time ${t}`);
}

function nearestVein(s, opts = {}) {
  const list = s.veins.filter((v) => !v.h && v.c > 0);
  if (opts.type) return list.filter((v) => v.t === opts.type);
  return list;
}

// --- shot 1: mid-day driving, densest frame -----------------------------
async function shot01() {
  const page = await freshPage();
  let s = await gameState(page);
  // Drill a couple of cores first so the log + science read live.
  let vs = nearestVein(s);
  vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
  await drillHere(page, 12000);
  // One scan ping: reveals hidden veins, populates the log.
  await page.tap('KeyE', 'e');
  await sleep(600);
  // Drive toward the crater lake (a named site) through open flats.
  s = await gameState(page);
  const lake = { x: 480, y: 450 };
  await driveTo(page, lake.x, lake.y, { timeoutMs: 120000, arriveDist: 250 });
  // Mid-day: hold W for the dust trail and shoot while moving.
  s = await waitUntil(page, 72);
  await page.keyDown('KeyW', 'w');
  await sleep(900);
  await page.shot(`${SHOTS}01-cover.jpg`);
  await page.keyUp('KeyW', 'w');
  console.log('01-cover: time', Math.round(s.time), 'bat', s.bat, 'sci', s.sci);
  checkErrors(page, '01-cover');
}

// --- shot 2: drilling a rare-earth vein at dusk, battery low ------------
// Drain the battery by honest play (drilling + scanning), then drill the
// far rare-earth vein as dusk falls.
async function shot02() {
  const page = await freshPage();
  let s = await gameState(page);
  const rare = s.veins.filter((v) => v.t === 'rare' && v.c > 0)
    .sort((a, b) => Math.hypot(b.x - 1200, b.y - 900) - Math.hypot(a.x - 1200, a.y - 900))[0];
  console.log('02 target rare vein:', JSON.stringify(rare));
  // Drill veins on the way out until the battery is low or dusk nears.
  let guard = 0;
  while (guard++ < 8) {
    s = await gameState(page);
    if (s.bat <= 33 || s.time > 195) break;
    const vs = nearestVein(s).filter((v) => Math.hypot(v.x - s.x, v.y - s.y) < 700);
    vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
    if (vs.length === 0) break;
    await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
    await drillHere(page, 20000);
    await page.tap('KeyE', 'e');
    await sleep(400);
  }
  // Go to the far rare vein (scan first if it is still hidden).
  s = await gameState(page);
  if (rare.h) {
    await driveTo(page, rare.x, rare.y, { timeoutMs: 60000, arriveDist: 380 });
    await page.tap('KeyE', 'e');
    await sleep(600);
  }
  await driveTo(page, rare.x, rare.y, { timeoutMs: 60000, arriveDist: 30 });
  s = await waitUntil(page, 218);
  // Drill the rare vein as dusk falls; shoot mid-drill.
  await page.keyDown('Space', ' ');
  await sleep(2500);
  s = await gameState(page);
  await page.shot(`${SHOTS}02-drill-dusk.jpg`);
  await page.keyUp('Space', ' ');
  console.log('02-drill-dusk: time', Math.round(s.time), 'bat', s.bat, 'sci', s.sci, 'carried', JSON.stringify(s.carried));
  checkErrors(page, '02-drill-dusk');
}

// --- shot 3: dust storm at night, headlights, scan ping ----------------
async function shot03() {
  const page = await freshPage();
  let s = await gameState(page);
  const vs = nearestVein(s);
  vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
  await drillHere(page, 10000);
  // Wait for the storm + night, then ping and shoot inside the rings.
  const start = Date.now();
  while (Date.now() - start < 400000) {
    s = await gameState(page);
    if (s.storm && s.time >= 270) break;
    await sleep(400);
  }
  console.log('03 storm at time', Math.round(s.time), 'storm', s.storm);
  await page.tap('KeyE', 'e');
  await sleep(350);
  await page.shot(`${SHOTS}03-storm-night.jpg`);
  checkErrors(page, '03-storm-night');
}

// --- shot 4: at the lander, upgrade panel + contract banner ------------
// Drill 5 cores near home, drive back, bank them: contract 10 completes
// AT the lander, so the banner is up while the shop is open.
async function shot04() {
  const page = await freshPage();
  let s = await gameState(page);
  let drilled = 0;
  let guard = 0;
  while (drilled < 5 && guard++ < 6) {
    s = await gameState(page);
    const vs = nearestVein(s).filter((v) => Math.hypot(v.x - 1200, v.y - 900) < 650);
    vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
    if (vs.length === 0) break;
    const before = (await gameState(page)).carried;
    await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
    await drillHere(page, 20000);
    const after = await gameState(page);
    drilled += Object.values(after.carried).reduce((a, b) => a + b, 0) - Object.values(before).reduce((a, b) => a + b, 0);
  }
  console.log('04 drilled', drilled);
  await driveTo(page, 1200, 900, { timeoutMs: 60000, arriveDist: 100 });
  // Wait for the bank + contract-10 banner, then open the shop fast.
  const start = Date.now();
  let bannerUp = false;
  while (Date.now() - start < 15000) {
    bannerUp = await page.eval(`document.getElementById('banner').classList.contains('show')`);
    const st = await gameState(page);
    if (bannerUp && st.banked >= 5) break;
    await sleep(150);
  }
  console.log('04 banner up:', bannerUp);
  await page.tap('KeyU', 'u');
  await sleep(300);
  await page.shot(`${SHOTS}04-lander.jpg`);
  const st = await gameState(page);
  console.log('04-lander: banked', st.banked, 'missions', st.missions, 'sci', st.sci);
  checkErrors(page, '04-lander');
}

try {
  await shot01();
  await shot02();
  await shot03();
  await shot04();
} catch (err) {
  console.error('SHOTS FAILED:', err);
  errors.push(String(err));
} finally {
  chrome.kill();
  server.close();
}
for (const f of ['01-cover.jpg', '02-drill-dusk.jpg', '03-storm-night.jpg', '04-lander.jpg']) {
  try {
    const buf = await readFile(`${SHOTS}${f}`);
    const h = createHash('sha256').update(buf).digest('hex');
    console.log(f, buf.length, 'bytes sha256', h.slice(0, 16));
  } catch { console.log(f, 'MISSING'); }
}
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL SHOTS OK, no console errors');
process.exit(errors.length ? 1 : 0);
