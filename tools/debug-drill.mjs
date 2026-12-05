// tools/debug-drill.mjs — drive to a vein, hold Space, print drill state.
import { serveGame, launchChrome, newPage, driveTo, gameState, sleep } from './cdp.mjs';

const server = await serveGame();
const chrome = await launchChrome();
try {
  const page = await newPage();
  await page.enable();
  await page.navigate('http://127.0.0.1:8931/index.html?seed=20261204');
  await sleep(1200);
  await page.tap('Enter', 'Enter');
  await sleep(400);
  const s0 = await gameState(page);
  const veins = s0.veins.filter((v) => !v.h);
  veins.sort((a, b) => Math.hypot(a.x - s0.x, a.y - s0.y) - Math.hypot(b.x - s0.x, b.y - s0.y));
  const v = veins[0];
  console.log('target vein', JSON.stringify(v));
  const arrived = await driveTo(page, v.x, v.y, { timeoutMs: 40000, arriveDist: 30 });
  console.log('arrived', JSON.stringify(arrived));
  await page.keyDown('Space', ' ');
  for (let i = 0; i < 12; i++) {
    const s = await page.eval(`(() => { const g = window.__game.game; return {
      x: Math.round(g.rover.x), y: Math.round(g.rover.y), sp: Math.round(g.rover.speed),
      keys: [...window.__game.input.keys],
      target: g.drillTarget ? g.drillTarget.type : null,
      active: g.drill.active, prog: g.drill.progress.toFixed(2),
      vein: g.drill.vein ? g.drill.vein.id : null, bat: Math.round(g.battery) }; })()`);
    console.log(i, JSON.stringify(s));
    await sleep(500);
  }
  await page.keyUp('Space', ' ');
} finally {
  chrome.kill();
  server.close();
}
