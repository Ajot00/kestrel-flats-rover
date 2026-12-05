// tools/retakes5.mjs — fifth retake pass, shot 02 only.
// The lesson from attempts 1-4: every wait refills the battery (solar
// +0.5/s) and every early arrival leaves the rare vein drilled dry before
// dusk. So: drain by drilling veins until bat ~48, then BURN THE CLOCK by
// driving a long site tour (far mesa -> geyser -> lake -> wreck), arrive at
// the rare vein at ~t=200 with the battery already low, drill it, and
// shoot while it turns at dusk with bat <= 35.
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

function carriedSum(c) {
  return Object.values(c).reduce((a, b) => a + b, 0);
}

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
  // 1. Drain: drill veins until bat <= 48 or t > 160 (max 4 veins).
  let guard = 0;
  while (guard++ < 4) {
    const s = await gameState(page);
    if (s.bat <= 48 || s.time > 160) break;
    const n = await drillNearest(page, 1200);
    console.log('02 drain vein:', n, 'cores, bat', (await gameState(page)).bat, 'time', Math.round((await gameState(page)).time));
    if (n === 0) break;
  }
  let s = await gameState(page);
  console.log('02 drained: bat', s.bat, 'time', Math.round(s.time));
  // 2. Tour the named sites (live coords) to burn the clock; driving
  //    costs a little battery, solar cannot refill it while moving.
  const sites = await page.eval(`(() => { const t = window.__game.game.terrain.sites; return { lake: [Math.round(t.lake.x), Math.round(t.lake.y)], mesa: [Math.round(t.farMesa.x), Math.round(t.farMesa.y)], geyser: [Math.round(t.geyser.x), Math.round(t.geyser.y)], wreck: [Math.round(t.wreck.x), Math.round(t.wreck.y)] }; })()`);
  console.log('02 sites:', JSON.stringify(sites));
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
  // If still early, repeat the longest leg.
  s = await gameState(page);
  if (s.time < 185) {
    await driveTo(page, sites.geyser[0] + 130, sites.geyser[1], { timeoutMs: 70000, arriveDist: 60 });
    s = await gameState(page);
    console.log('02 extra leg: bat', s.bat, 'time', Math.round(s.time));
  }
  // 3. Drive to the rare vein; scan-hold if still before t=200.
  await driveTo(page, rare.x, rare.y, { timeoutMs: 90000, arriveDist: 25 });
  s = await gameState(page);
  console.log('02 at rare: bat', s.bat, 'time', Math.round(s.time), 'pos', s.x, s.y);
  let lastScan = 0;
  while (s.time < 200) {
    if (Date.now() - lastScan > 6500) { await page.tap('KeyE', 'e'); lastScan = Date.now(); }
    await sleep(400);
    s = await gameState(page);
  }
  // 4. Drill the rare vein; if it depletes first, drill the nearest found
  //    vein instead so the beam stays on. Shoot while drilling at dusk
  //    with a low battery.
  let shot = false;
  const drillStart = Date.now();
  while (Date.now() - drillStart < 60000 && !shot) {
    await page.keyDown('Space', ' ');
    let lastScan2 = 0;
    while (Date.now() - drillStart < 60000 && !shot) {
      const d = await page.eval(`(() => { const g = window.__game.game; return { active: g.drill.active, type: g.drillTarget ? g.drillTarget.type : null, prog: g.drill.progress, time: g.weather.time, bat: g.battery, carried: Object.values(g.economy.samples).reduce((a, b) => a + b, 0) }; })()`);
      if (d.active && d.prog > 0.05) {
        if (Date.now() - lastScan2 > 6500) { await page.tap('KeyE', 'e'); lastScan2 = Date.now(); }
        if (d.time >= 210 && d.bat <= 35) { shot = true; break; }
        if (d.time >= 252) { shot = true; break; }
        if (d.bat <= 12) { shot = true; break; }
      } else if (!d.active) {
        // Vein exhausted: find another one nearby and keep drilling.
        await page.keyUp('Space', ' ');
        const n = await drillNearest(page, 600);
        console.log('02 re-drill nearby vein:', n, 'cores');
        if (n === 0) { shot = true; break; }
        break; // outer loop re-holds Space
      }
      await sleep(250);
    }
    await page.keyUp('Space', ' ');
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
  console.error('RETAKES5 FAILED:', err);
  errors.push(String(err));
} finally {
  chrome.kill();
  server.close();
}
try {
  const buf = await readFile(`${SHOTS}02-drill-dusk.jpg`);
  console.log('02-drill-dusk.jpg', buf.length, 'bytes sha256', createHash('sha256').update(buf).digest('hex').slice(0, 16));
} catch { console.log('02-drill-dusk.jpg MISSING'); }
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES5 OK, no console errors');
process.exit(errors.length ? 1 : 0);
