// tools/smoke.mjs — load the game headless, start it, drive, drill,
// scan, and report console errors + live state. Exits 1 on any error.
import { serveGame, launchChrome, newPage, driveTo, drillHere, gameState, sleep } from './cdp.mjs';

const server = await serveGame();
const chrome = await launchChrome();
let failed = false;
try {
  const page = await newPage();
  await page.enable();
  await page.navigate('http://127.0.0.1:8931/index.html?seed=20261204');
  await sleep(1500);
  const boot = await page.eval(`(() => ({ hasGame: !!window.__game, title: document.title, canvas: !!document.getElementById('game-canvas') }))()`);
  console.log('boot:', JSON.stringify(boot));
  if (!boot.hasGame) throw new Error('game did not boot');

  // Start the run.
  await page.tap('Enter', 'Enter');
  await sleep(500);
  let s = await gameState(page);
  console.log('after start:', JSON.stringify({ phase: s.phase, time: s.time, bat: s.bat }));
  if (s.phase !== 'playing') throw new Error('game did not start');

  // Drive north for a few seconds.
  await page.keyDown('KeyW', 'w');
  await sleep(3000);
  await page.keyUp('KeyW', 'w');
  s = await gameState(page);
  console.log('after drive:', JSON.stringify({ x: s.x, y: s.y, bat: s.bat, time: s.time }));
  if (s.y >= 940) throw new Error('rover did not move north');

  // Scan ping.
  await page.tap('KeyE', 'e');
  await sleep(800);
  s = await gameState(page);
  console.log('after scan: bat', s.bat);

  // Drive to the nearest visible vein and drill it.
  const veins = s.veins.filter((v) => !v.h);
  veins.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
  const v = veins[0];
  console.log('nearest vein:', JSON.stringify(v));
  await driveTo(page, v.x, v.y, { timeoutMs: 40000, arriveDist: 30 });
  await drillHere(page, 25000);
  s = await gameState(page);
  console.log('after drill:', JSON.stringify({ carried: s.carried, sci: s.sci, bat: s.bat, missions: s.missions }));

  // Drive home to the lander and check banking.
  await driveTo(page, 1200, 900, { timeoutMs: 40000, arriveDist: 100 });
  await sleep(1500);
  s = await gameState(page);
  console.log('at lander:', JSON.stringify({ x: s.x, y: s.y, banked: s.banked, carried: s.carried, bat: s.bat }));

  // Open the upgrade panel.
  await page.tap('KeyU', 'u');
  await sleep(400);
  const panelOpen = await page.eval(`!document.getElementById('upgrade-panel').classList.contains('hidden')`);
  console.log('upgrade panel open:', panelOpen);

  await page.shot('/tmp/smoke.jpg');
  const errs = page.consoleErrors();
  console.log('console errors:', errs.length);
  for (const e of errs) console.log(JSON.stringify(e).slice(0, 400));
  if (errs.length > 0) failed = true;
} catch (err) {
  console.error('SMOKE FAILED:', err.message);
  failed = true;
} finally {
  chrome.kill();
  server.close();
}
process.exit(failed ? 1 : 0);
