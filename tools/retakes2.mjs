// tools/retakes2.mjs — second retake pass for shots 02 and 04.
// 02: the battery drain failed twice because (a) drilling cycles ate the
//     clock and (b) solar recharges the battery while parked waiting for
//     dusk. Fix: drill ONE vein dry, then scan-spam (each ping -3) to hold
//     the battery down, stage 600u from the far-east rare vein, drive in
//     at t~198 so the rover arrives drilling as dusk falls, and shoot only
//     while the drill is turning on the rare vein.
// 04: the banner (3 s) faded during driveTo's settle. Fix: stage outside
//     the bank radius, face the lander, creep in on W while polling the
//     banner every 100 ms, and shoot the moment it appears.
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

// Tap E every 6.5 s (the scan cooldown) until the battery is at/below
// target, the clock passes timeCap, or the deadline (wall) hits.
// Parked, a ping (-3) almost exactly cancels solar (+0.5/s), so this
// HOLDS a low battery instead of letting the sun refill it.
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

async function shot02() {
  const page = await freshPage();
  const rare = { x: 2280, y: 580 };
  let s = await gameState(page);
  // 1. Drill the nearest vein dry (3-4 cores, ~-20 net).
  const vs = s.veins.filter((v) => !v.h && v.c > 0);
  vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
  await drillHere(page, 20000);
  s = await gameState(page);
  console.log('02 after first drill: bat', s.bat, 'time', Math.round(s.time), 'carried', JSON.stringify(s.carried));
  // 2. Scan-spam down to ~32 (or t=150, whichever first).
  s = await scanHold(page, 32, 150, 150000);
  console.log('02 after scan-hold: bat', s.bat, 'time', Math.round(s.time));
  // 3. Stage 600u west of the rare vein, holding the battery with scans.
  await driveTo(page, rare.x - 600, rare.y, { timeoutMs: 90000, arriveDist: 60 });
  s = await gameState(page);
  console.log('02 staged: bat', s.bat, 'time', Math.round(s.time), 'pos', s.x, s.y);
  await scanHold(page, 32, 196, 90000);
  // 4. Drive in, drill the rare vein, shoot while it turns.
  await driveTo(page, rare.x, rare.y, { timeoutMs: 90000, arriveDist: 25 });
  s = await gameState(page);
  console.log('02 at rare: bat', s.bat, 'time', Math.round(s.time), 'pos', s.x, s.y);
  await page.keyDown('Space', ' ');
  let drilling = false;
  const drillStart = Date.now();
  let lastScan = 0;
  try {
    while (Date.now() - drillStart < 40000) {
      const d = await page.eval(`(() => { const g = window.__game.game; return { active: g.drill.active, type: g.drillTarget ? g.drillTarget.type : null, prog: g.drill.progress, time: g.weather.time, bat: g.battery }; })()`);
      if (d.active && d.type === 'rare' && d.prog > 0.1) {
        drilling = true;
        // Keep scanning while drilling: -3 a ping, dusk is coming.
        if (Date.now() - lastScan > 6500) { await page.tap('KeyE', 'e'); lastScan = Date.now(); }
        if (d.time >= 212 && d.bat <= 40) break;
        if (d.time >= 250) break;
      }
      await sleep(250);
    }
  } finally {
    // Space is still held; shoot first, release after.
  }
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
    s = await gameState(page);
    const vs = s.veins.filter((v) => !v.h && v.c > 0 && Math.hypot(v.x - 1200, v.y - 900) < 650);
    vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
    if (vs.length === 0) break;
    const before = (await gameState(page)).carried;
    await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
    await drillHere(page, 20000);
    const after = await gameState(page);
    drilled += Object.values(after.carried).reduce((a, b) => a + b, 0) - Object.values(before).reduce((a, b) => a + b, 0);
  }
  console.log('04 drilled', drilled);
  // Stage 135u out (outside the 120u bank radius, inside lander range).
  await driveTo(page, 1200, 765, { timeoutMs: 60000, arriveDist: 30 });
  const bankedBefore = (await gameState(page)).banked;
  // Face the lander: tap-turn until aligned.
  for (let i = 0; i < 30; i++) {
    const r = await page.eval(`(() => { const g = window.__game.game; return { a: g.rover.angle, x: g.rover.x, y: g.rover.y }; })()`);
    let diff = Math.atan2(900 - r.y, 1200 - r.x) - r.a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < 0.15) break;
    await page.tap(diff > 0 ? 'KeyD' : 'KeyA', diff > 0 ? 'd' : 'a', 140);
  }
  // Creep in on W, polling the banner every 100 ms; shoot the moment it
  // appears (it lives 3 s).
  await page.keyDown('KeyW', 'w');
  let bannerUp = false;
  const start = Date.now();
  while (Date.now() - start < 8000) {
    const st = await gameState(page);
    bannerUp = await page.eval(`document.getElementById('banner').classList.contains('show')`);
    if (bannerUp && st.banked > bankedBefore) break;
    await sleep(100);
  }
  await page.keyUp('KeyW', 'w');
  console.log('04 banner up:', bannerUp);
  await page.tap('KeyU', 'u');
  await sleep(250);
  await page.shot(`${SHOTS}04-lander.jpg`);
  const st = await gameState(page);
  console.log('04-lander: banked', st.banked, 'missions', st.missions, 'sci', st.sci);
  checkErrors(page, '04-lander');
}

try {
  await shot02();
  await shot04();
} catch (err) {
  console.error('RETAKES2 FAILED:', err);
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
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES2 OK, no console errors');
process.exit(errors.length ? 1 : 0);
