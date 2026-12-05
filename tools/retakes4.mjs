// tools/retakes4.mjs — fourth retake pass for shots 02 and 04.
// 02: drain by drilling veins NEAR THE STAGING AREA (late, so the sun
//     cannot refill the battery before dusk): one vein near home, then
//     veins around the staging point until bat <= 42, then drive in and
//     drill the rare vein; shoot while it turns with bat <= 35.
// 04: the retakes3 drill helper bailed on one missed approach and left
//     only 3 cores (contract 10 needs 5 banked, so no banner). Back to the
//     tolerant loop that drilled 6 twice before; same-side staging and
//     banner-first polling as retakes3.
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

function carriedSum(c) {
  return Object.values(c).reduce((a, b) => a + b, 0);
}

// Drive to the nearest vein with cores (within maxDist of the rover) and
// drill it dry. Returns cores drilled (0 when none reachable).
async function drillNearest(page, maxDist) {
  const s = await gameState(page);
  const vs = s.veins.filter((v) => !v.h && v.c > 0 && Math.hypot(v.x - s.x, v.y - s.y) < maxDist);
  if (vs.length === 0) return 0;
  vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  const before = carriedSum((await gameState(page)).carried);
  await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
  await drillHere(page, 22000);
  const after = carriedSum((await gameState(page)).carried);
  return after - before;
}

async function shot02() {
  const page = await freshPage();
  const rare = { x: 2280, y: 580 };
  // One vein near home first.
  const c1 = await drillNearest(page, 900);
  let s = await gameState(page);
  console.log('02 home vein:', c1, 'cores, bat', s.bat, 'time', Math.round(s.time));
  // Stage 600u west of the rare vein.
  await driveTo(page, rare.x - 600, rare.y, { timeoutMs: 90000, arriveDist: 60 });
  s = await gameState(page);
  console.log('02 staged: bat', s.bat, 'time', Math.round(s.time), 'pos', s.x, s.y);
  // Drain late, around staging: veins here, until bat <= 42 or t > 185.
  let guard = 0;
  while (guard++ < 3) {
    s = await gameState(page);
    if (s.bat <= 42 || s.time > 185) break;
    const n = await drillNearest(page, 500);
    console.log('02 staging vein:', n, 'cores, bat', (await gameState(page)).bat);
    if (n === 0) break;
  }
  s = await gameState(page);
  console.log('02 drained: bat', s.bat, 'time', Math.round(s.time));
  // Drive in and drill the rare vein; scan while it turns; shoot while
  // drilling with a low battery (deadline t=250).
  await driveTo(page, rare.x, rare.y, { timeoutMs: 90000, arriveDist: 25 });
  s = await gameState(page);
  console.log('02 at rare: bat', s.bat, 'time', Math.round(s.time), 'pos', s.x, s.y);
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
        if (d.time >= 210 && d.bat <= 35) break;
        if (d.time >= 250) break;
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
  // Tolerant drill loop (as in retakes.mjs): veins near the lander, skip
  // failures, until 5+ cores are carried.
  let drilled = 0;
  let guard = 0;
  while (drilled < 5 && guard++ < 6) {
    const s = await gameState(page);
    const vs = s.veins.filter((v) => !v.h && v.c > 0 && Math.hypot(v.x - 1200, v.y - 900) < 650);
    if (vs.length === 0) break;
    vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
    const before = carriedSum((await gameState(page)).carried);
    await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
    await drillHere(page, 20000);
    drilled += carriedSum((await gameState(page)).carried) - before;
  }
  console.log('04 drilled', drilled);
  // Same-side staging 250u out along the rover→lander line.
  let s = await gameState(page);
  const dx = s.x - 1200;
  const dy = s.y - 900;
  const dl = Math.hypot(dx, dy) || 1;
  const stageX = Math.round(1200 + (dx / dl) * 250);
  const stageY = Math.round(900 + (dy / dl) * 250);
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
  console.error('RETAKES4 FAILED:', err);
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
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES4 OK, no console errors');
process.exit(errors.length ? 1 : 0);
