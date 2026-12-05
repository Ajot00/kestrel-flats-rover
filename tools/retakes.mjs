// tools/retakes.mjs — retakes for shots 01, 02 and 04 with tighter play:
// 01: three cores + reach the lake, so contracts tick over on the cover.
// 02: drain the battery by honest scanning + drilling, drill the far-east
//     rare-earth vein (clear of the minimap), shoot only while drilling.
// 04: creep into the lander and catch the contract banner the moment the
//     samples bank, then open the shop and shoot inside the 3 s window.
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
    await sleep(500);
  }
  throw new Error(`timeout waiting for sol time ${t}`);
}

// Scan whenever the cooldown allows: the honest way to burn battery
// while hunting hidden veins. Returns when battery <= target or time > cap.
async function scanDrain(page, targetBat, timeCap) {
  while (true) {
    const s = await gameState(page);
    if (s.bat <= targetBat || s.time >= timeCap) return s;
    await page.tap('KeyE', 'e');
    await sleep(6500);
  }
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

async function shot02() {
  const page = await freshPage();
  const rare = { x: 2280, y: 580 }; // far-east rare-earth vein, clear of the minimap
  let s = await gameState(page);
  // Drill veins on the way out, scanning between stops, until low or dusk.
  let guard = 0;
  while (guard++ < 8) {
    s = await gameState(page);
    if (s.bat <= 38 || s.time > 185) break;
    const vs = s.veins.filter((v) => !v.h && v.c > 0 && Math.hypot(v.x - s.x, v.y - s.y) < 700);
    vs.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
    if (vs.length === 0) break;
    await driveTo(page, vs[0].x, vs[0].y, { timeoutMs: 45000, arriveDist: 30 });
    await drillHere(page, 20000);
    await scanDrain(page, 38, 195);
  }
  // Finish the drain with scans alone if the battery is still high.
  s = await scanDrain(page, 32, 205);
  console.log('02 drained to bat', s.bat, 'at time', Math.round(s.time));
  // Go to the rare vein (scan first if hidden), verify the drill locks on.
  s = await gameState(page);
  const rareNow = s.veins.find((v) => v.t === 'rare' && Math.abs(v.x - rare.x) < 5 && Math.abs(v.y - rare.y) < 5);
  if (rareNow && rareNow.h) {
    await driveTo(page, rare.x, rare.y, { timeoutMs: 60000, arriveDist: 380 });
    await page.tap('KeyE', 'e');
    await sleep(600);
  }
  await driveTo(page, rare.x, rare.y, { timeoutMs: 60000, arriveDist: 25 });
  s = await waitUntil(page, 218);
  // Hold Space and confirm the drill is actually turning before shooting.
  await page.keyDown('Space', ' ');
  const drillStart = Date.now();
  let drilling = false;
  while (Date.now() - drillStart < 8000) {
    const d = await page.eval(`(() => { const g = window.__game.game; return { active: g.drill.active, type: g.drillTarget ? g.drillTarget.type : null, prog: g.drill.progress }; })()`);
    if (d.active && d.type === 'rare' && d.prog > 0.15) { drilling = true; break; }
    await sleep(250);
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
  // Stage outside the bank radius, then creep in polling for the bank:
  // the banner lives 3 s, so shoot the moment it appears.
  await driveTo(page, 1200, 740, { timeoutMs: 60000, arriveDist: 40 });
  const bankedBefore = (await gameState(page)).banked;
  await page.keyDown('KeyW', 'w');
  let bannerUp = false;
  const start = Date.now();
  while (Date.now() - start < 20000) {
    const st = await gameState(page);
    bannerUp = await page.eval(`document.getElementById('banner').classList.contains('show')`);
    if (bannerUp && st.banked > bankedBefore) break;
    if (st.banked > bankedBefore && Date.now() - start > 3000) break;
    await sleep(120);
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
  await shot01();
  await shot02();
  await shot04();
} catch (err) {
  console.error('RETAKES FAILED:', err);
  errors.push(String(err));
} finally {
  chrome.kill();
  server.close();
}
for (const f of ['01-cover.jpg', '02-drill-dusk.jpg', '04-lander.jpg']) {
  try {
    const buf = await readFile(`${SHOTS}${f}`);
    console.log(f, buf.length, 'bytes sha256', createHash('sha256').update(buf).digest('hex').slice(0, 16));
  } catch { console.log(f, 'MISSING'); }
}
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES OK, no console errors');
process.exit(errors.length ? 1 : 0);
