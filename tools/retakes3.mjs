// tools/retakes3.mjs — third retake pass for shots 02 and 04.
// 02: drain with TWO veins drilled dry (the scan-hold only cancels solar,
//     it never drains), stage 600u out, drive in at t~198, drill the rare
//     vein while scanning, and shoot the moment the drill is turning with
//     the battery at/below 32 (deadline t=248).
// 04: stage on the rover's own side of the lander (250u out along the
//     rover→lander line) so the approach can never cross the bank radius
//     early; face the lander, creep in on W, break on the banner itself.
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

// Tap E every 6.5 s until the battery is at/below target or the clock
// passes timeCap. Parked, a ping (-3) almost exactly cancels solar, so
// this HOLDS a battery level; it does not drain it.
async function scanHold(page, targetBat, timeCap, wallMs = 120000) {
  const start = Date.now();
  while (Date.now() - start < wallMs) {
    const s = await gameState(page);
    if (s.bat <= targetBat || s.time >= timeCap) return s;
    await page.tap('KeyE', 'e');
    await sleep(6500);
  }
  return gameState(page);
}

// Drill the nearest vein with cores left. Returns cores drilled.
async function drillNearestVein(page, maxDist = 700) {
  const s = await gameState(page);
  const vs = s.veins.filter((v) => !v.h && v.c > 0 && Math.hypot(v.x - s.x, v.y - s.y) < maxDist);
  if (vs.length === 0) return 0;
  vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  const before = (await gameState(page)).carried;
  await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
  const at = await gameState(page);
  if (Math.hypot(at.x - vs[0].x, at.y - vs[0].y) > 80) return 0; // never arrived: skip it
  await drillHere(page, 22000);
  const after = await gameState(page);
  return Object.values(after.carried).reduce((a, b) => a + b, 0) - Object.values(before).reduce((a, b) => a + b, 0);
}

async function shot02() {
  const page = await freshPage();
  const rare = { x: 2280, y: 580 };
  // Drain: two veins drilled dry.
  const c1 = await drillNearestVein(page, 900);
  let s = await gameState(page);
  console.log('02 vein1:', c1, 'cores, bat', s.bat, 'time', Math.round(s.time));
  const c2 = await drillNearestVein(page, 700);
  s = await gameState(page);
  console.log('02 vein2:', c2, 'cores, bat', s.bat, 'time', Math.round(s.time));
  // Hold the level with scans until t=150, then stage 600u west of rare.
  await scanHold(page, 32, 150, 120000);
  await driveTo(page, rare.x - 600, rare.y, { timeoutMs: 90000, arriveDist: 60 });
  s = await gameState(page);
  console.log('02 staged: bat', s.bat, 'time', Math.round(s.time), 'pos', s.x, s.y);
  await scanHold(page, 32, 196, 90000);
  await driveTo(page, rare.x, rare.y, { timeoutMs: 90000, arriveDist: 25 });
  s = await gameState(page);
  console.log('02 at rare: bat', s.bat, 'time', Math.round(s.time), 'pos', s.x, s.y);
  // Drill the rare vein; scan between pings; shoot while it turns and
  // the battery is low (deadline t=248 so dusk does not run out).
  await page.keyDown('Space', ' ');
  let drilling = false;
  const drillStart = Date.now();
  let lastScan = 0;
  try {
    while (Date.now() - drillStart < 45000) {
      const d = await page.eval(`(() => { const g = window.__game.game; return { active: g.drill.active, type: g.drillTarget ? g.drillTarget.type : null, prog: g.drill.progress, time: g.weather.time, bat: g.battery }; })()`);
      if (d.active && d.type === 'rare' && d.prog > 0.05) {
        drilling = true;
        if (Date.now() - lastScan > 6500) { await page.tap('KeyE', 'e'); lastScan = Date.now(); }
        if (d.time >= 210 && d.bat <= 32) break;
        if (d.time >= 248) break;
      }
      await sleep(250);
    }
  } finally { /* Space still held for the shot */ }
  s = await gameState(page);
  await page.shot(`${SHOTS}02-drill-dusk.jpg`);
  await page.keyUp('Space', ' ');
  console.log('02-drill-dusk: drilling', drilling, 'time', Math.round(s.time), 'bat', s.bat, 'sci', s.sci, 'carried', JSON.stringify(s.carried));
  checkErrors(page, '02-drill-dusk');
}

async function shot04() {
  const page = await freshPage();
  let s = await gameState(page);
  let drilled = 0;
  let guard = 0;
  while (drilled < 5 && guard++ < 6) {
    const n = await drillNearestVein(page, 650);
    if (n === 0) break;
    drilled += n;
  }
  console.log('04 drilled', drilled);
  // Stage 250u out along the rover→lander line (the rover's own side),
  // so the approach cannot cross the bank radius early and bank the
  // samples before the creep-in starts.
  s = await gameState(page);
  const dx = s.x - 1200;
  const dy = s.y - 900;
  const dl = Math.hypot(dx, dy) || 1;
  const stageX = Math.round(1200 + (dx / dl) * 250);
  const stageY = Math.round(900 + (dy / dl) * 250);
  console.log('04 staging at', stageX, stageY, 'from', s.x, s.y);
  await driveTo(page, stageX, stageY, { timeoutMs: 60000, arriveDist: 30 });
  const bankedBefore = (await gameState(page)).banked;
  // Face the lander.
  for (let i = 0; i < 30; i++) {
    const r = await page.eval(`(() => { const g = window.__game.game; return { a: g.rover.angle, x: g.rover.x, y: g.rover.y }; })()`);
    let diff = Math.atan2(900 - r.y, 1200 - r.x) - r.a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < 0.15) break;
    await page.tap(diff > 0 ? 'KeyD' : 'KeyA', diff > 0 ? 'd' : 'a', 140);
  }
  // Creep in on W; break the moment the mission banner appears.
  await page.keyDown('KeyW', 'w');
  let bannerUp = false;
  const start = Date.now();
  while (Date.now() - start < 8000) {
    bannerUp = await page.eval(`document.getElementById('banner').classList.contains('show')`);
    if (bannerUp) break;
    await sleep(100);
  }
  await page.keyUp('KeyW', 'w');
  const st = await gameState(page);
  console.log('04 banner up:', bannerUp, 'banked', st.banked, 'was', bankedBefore, 'pos', st.x, st.y);
  await page.tap('KeyU', 'u');
  await sleep(250);
  await page.shot(`${SHOTS}04-lander.jpg`);
  console.log('04-lander: banked', st.banked, 'missions', st.missions, 'sci', st.sci);
  checkErrors(page, '04-lander');
}

try {
  await shot02();
  await shot04();
} catch (err) {
  console.error('RETAKES3 FAILED:', err);
  errors.push(String(err));
} finally {
  chrome.kill();
  server.close();
}
for (const f of ['02-drill-dusk.jpg', '04-lander.jpg']) {
  try {
    const buf = await readFile(`${SHOTS}${f}`);
    console.log(f, buf.length, 'bytes sha256', createHash('sha256').update(buf).digest('hex').slice(0, 16));
  } catch { console.log(f, 'MISSING'); }
}
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES3 OK, no console errors');
process.exit(errors.length ? 1 : 0);
