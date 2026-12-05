// tools/retakes10.mjs — tenth retake pass, shot 04 only.
// Shot 04 from shots.mjs verbatim: drill 5 cores near home, drive back,
// bank them (contract 10 completes AT the lander), then open the shop.
// With the banner/shop fix, pressing U now dismisses the live banner, so
// the frame shows the upgrade panel alone — no overlapping UI.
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
  const errs = page.consoleErrors();
  if (errs.length > 0) { console.log('!! 04-lander:', errs.length, 'console errors'); errors.push('04'); }
}

try {
  await shot04();
} catch (err) {
  console.error('RETAKES10 FAILED:', err);
  errors.push(String(err));
} finally {
  chrome.kill();
  server.close();
}
try {
  const buf = await readFile(`${SHOTS}04-lander.jpg`);
  console.log('04-lander.jpg', buf.length, 'bytes sha256', createHash('sha256').update(buf).digest('hex').slice(0, 16));
} catch { console.log('04-lander.jpg MISSING'); }
console.log(errors.length ? `ERRORS: ${errors.join('; ')}` : 'ALL RETAKES10 OK, no console errors');
process.exit(errors.length ? 1 : 0);
