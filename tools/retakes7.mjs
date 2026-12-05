// tools/retakes7.mjs — seventh retake pass, shot 02 only.
// Retakes5 landed bat 0 and a ROVER LOST screen: two fixes here.
//  (1) Drain less: stop the drain loop at bat <= 60 (two veins), so the
//      tour ends near bat 37 and the rare drill ends near bat 21.
//  (2) The drill poll raced the drill's own engagement: the first poll
//      saw active=false (Space just pressed) and treated it as "vein
//      exhausted", which sent the driver re-drilling until the battery
//      died. Now the loop waits up to 3 s for the drill to engage before
//      it ever concludes a vein is exhausted, and never re-drills below
//      bat 20.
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

function carriedSum(c) {
  return Object.values(c).reduce((a, b) => a + b, 0);
}

async function drillNearest(page, maxDist, exclude = null) {
  const s = await gameState(page);
  const vs = s.veins.filter((v) => !v.h && v.c > 0 && Math.hypot(v.x - s.x, v.y - s.y) < maxDist
    && (!exclude || Math.hypot(v.x - exclude.x, v.y - exclude.y) > 60));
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
  // 1. Drain: drill veins until bat <= 60 or t > 160. Failures (a vein
  //    the rover never reaches) are skipped, not fatal — keep trying.
  let guard = 0;
  while (guard++ < 6) {
    const s = await gameState(page);
    if (s.bat <= 60 || s.time > 160) break;
    const n = await drillNearest(page, 1200);
    console.log('02 drain vein:', n, 'cores, bat', (await gameState(page)).bat, 'time', Math.round((await gameState(page)).time));
  }
  let s = await gameState(page);
  console.log('02 drained: bat', s.bat, 'time', Math.round(s.time));
  // 2. Tour the named sites to burn the clock.
  const sites = await page.eval(`(() => { const t = window.__game.game.terrain.sites; return { lake: [Math.round(t.lake.x), Math.round(t.lake.y)], mesa: [Math.round(t.farMesa.x), Math.round(t.farMesa.y)], geyser: [Math.round(t.geyser.x), Math.round(t.geyser.y)], wreck: [Math.round(t.wreck.x), Math.round(t.wreck.y)] }; })()`);
  const tour = [
    [sites.mesa[0], sites.mesa[1] - 150],
    [sites.geyser[0] + 130, sites.geyser[1]],
    [sites.lake[0] + 160, sites.lake[1]],
    [sites.wreck[0], sites.wreck[1]],
  ];
  for (const [tx, ty] of tour) {
    s = await gameState(page);
    if (s.time >= 185) break;
    await driveTo(page, tx, ty, { timeoutMs: 70000, arriveDist: 60 });
    s = await gameState(page);
    console.log('02 tour leg ->', tx, ty, 'bat', s.bat, 'time', Math.round(s.time));
  }
  s = await gameState(page);
  if (s.time < 185) {
    await driveTo(page, sites.geyser[0] + 130, sites.geyser[1], { timeoutMs: 70000, arriveDist: 60 });
    s = await gameState(page);
    console.log('02 extra leg: bat', s.bat, 'time', Math.round(s.time));
  }
  // 3. Drive to the rare vein; scan-hold if still before t=200. If the
  //    drain loop under-drained (bat > 55), burn battery on nearby veins
  //    first — never the rare vein itself, whose 8 s are saved for dusk.
  await driveTo(page, rare.x, rare.y, { timeoutMs: 90000, arriveDist: 25 });
  s = await gameState(page);
  console.log('02 at rare: bat', s.bat, 'time', Math.round(s.time), 'pos', s.x, s.y);
  let guard2 = 0;
  while (s.bat > 55 && s.time < 200 && guard2++ < 3) {
    const n = await drillNearest(page, 600, rare);
    console.log('02 pre-drain vein:', n, 'cores, bat', (await gameState(page)).bat);
    if (n === 0) break;
    s = await gameState(page);
  }
  let lastScan = 0;
  while (s.time < 200) {
    if (Date.now() - lastScan > 6500) { await page.tap('KeyE', 'e'); lastScan = Date.now(); }
    await sleep(400);
    s = await gameState(page);
  }
  // 4. Drill; wait for the drill to engage before ever concluding the
  //    vein is exhausted. Shoot while drilling at dusk, bat <= 35.
  let shot = false;
  const drillStart = Date.now();
  while (Date.now() - drillStart < 90000 && !shot) {
    await page.keyDown('Space', ' ');
    // Wait up to 3 s for the drill to engage.
    let engaged = false;
    for (let i = 0; i < 12 && !engaged; i++) {
      const d0 = await page.eval(`(() => { const g = window.__game.game; return { active: g.drill.active, prog: g.drill.progress }; })()`);
      if (d0.active && d0.prog > 0.02) engaged = true;
      else await sleep(250);
    }
    let lastScan2 = 0;
    while (Date.now() - drillStart < 90000 && !shot) {
      const d = await page.eval(`(() => { const g = window.__game.game; return { active: g.drill.active, type: g.drillTarget ? g.drillTarget.type : null, prog: g.drill.progress, time: g.weather.time, bat: g.battery }; })()`);
      if (d.active && d.prog > 0.05) {
        if (Date.now() - lastScan2 > 6500) { await page.tap('KeyE', 'e'); lastScan2 = Date.now(); }
        if (d.time >= 210 && d.bat <= 35) { shot = true; break; }
        if (d.time >= 252) { shot = true; break; }
        if (d.bat <= 10) { shot = true; break; }
      } else if (!d.active) {
        break; // vein exhausted (or never engaged); outer loop decides
      }
      await sleep(250);
    }
    await page.keyUp('Space', ' ');
    if (shot) break;
    // Vein exhausted before the shot: only re-drill while the battery
    // can afford it; otherwise shoot what we have.
    const now = await gameState(page);
    if (now.bat <= 20 || now.time >= 240) { shot = true; break; }
    const n = await drillNearest(page, 600);
    console.log('02 re-drill nearby vein:', n, 'cores, bat', (await gameState(page)).bat);
    if (n === 0) { shot = true; break; }
  }
  s = await gameState(page);
  await page.shot(`${SHOTS}02-drill-dusk.jpg`);
  console.log('02-drill-dusk: shot', shot, 'time', Math.round(s.time), 'bat', s.bat, 'sci', s.sci, 'carried', JSON.stringify(s.carried));
  const errs = page.consoleErrors();
  if (errs.length > 0) { console.log('!! 02-drill-dusk:', errs.length, 'console errors'); errors.push('02'); }
}

try {
  await shot02();
} catch (err) {
  console.error('RETAKES7 FAILED:', err);
  errors.push(String(err));
} finally {
  chrome.kill();
  server.close();
}
try {
  const buf = await readFile(`${SHOTS}02-drill-dusk.jpg`);
  console.log('02-drill-dusk.jpg', buf.length, 'bytes sha256', createHash('sha256').update(buf).digest('hex').slice(0, 16));
} catch { console.log('02-drill-dusk.jpg MISSING'); }
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES7 OK, no console errors');
process.exit(errors.length ? 1 : 0);
