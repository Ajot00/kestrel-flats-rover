// tools/cdp.mjs — a minimal Chrome DevTools driver using only Node's
// standard library (global WebSocket, node:http, node:child_process).
// Launches the Playwright chromium binary headless, serves game/ over
// HTTP, and drives the game with real keyboard events. Used for the
// smoke test and for taking the four screenshots by playing the game.
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const GAME_DIR = join(ROOT, 'game');
const CHROME = join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const PORT = 8931;
const CDP_PORT = 9333;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

export function serveGame() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const file = join(GAME_DIR, path === '/' ? 'index.html' : path);
    if (!file.startsWith(GAME_DIR)) { res.writeHead(403); res.end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((resolve) => {
    // A previous run's server may still hold the port briefly; it serves
    // the same directory, so reuse it instead of hanging.
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') resolve({ close: () => {} });
      else throw err;
    });
    server.listen(PORT, () => resolve(server));
  });
}

export async function launchChrome() {
  // A previous run's chrome may still hold the DevTools port; the poll
  // below would then succeed against the STALE chrome while the new one
  // dies on the port conflict. Kill leftovers first. (The [3] trick keeps
  // pkill from matching its own command line.)
  try { execSync('pkill -f "remote-debugging-port=933[3]" || true'); } catch { /* none */ }
  await new Promise((r) => setTimeout(r, 800));
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${CDP_PORT}`, '--window-size=1280,800',
    '--autoplay-policy=no-user-gesture-required', 'about:blank',
  ], { stdio: 'ignore' });
  // Wait for the DevTools HTTP endpoint.
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      if (res.ok) return chrome;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('chrome did not start');
}

export async function newPage() {
  const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && pending.has(data.id)) {
      const { resolve: res2, reject: rej } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) rej(new Error(JSON.stringify(data.error)));
      else res2(data.result);
    } else if (data.method) {
      events.push(data);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const page = {
    ws, events, send,
    async enable() {
      await send('Runtime.enable');
      await send('Page.enable');
      await send('Log.enable');
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    },
    async navigate(url) {
      await send('Page.navigate', { url });
      await new Promise((r) => setTimeout(r, 1200));
    },
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    },
    async key(code, key, type) {
      await send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCodeOf(key) });
    },
    async keyDown(code, key) { await this.key(code, key, 'keyDown'); },
    async keyUp(code, key) { await this.key(code, key, 'keyUp'); },
    async tap(code, key, ms = 120) {
      await this.keyDown(code, key);
      await new Promise((r) => setTimeout(r, ms));
      await this.keyUp(code, key);
    },
    async mouse(x, y, button = 'left', clickCount = 1) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount });
    },
    async shot(path, quality = 82) {
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality });
      await writeFile(path, Buffer.from(r.data, 'base64'));
    },
    consoleErrors() {
      return events.filter((e) =>
        (e.method === 'Runtime.exceptionThrown') ||
        (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') ||
        (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error'));
    },
    failedRequests() {
      return events.filter((e) => e.method === 'Network.loadingFailed' || (e.method === 'Network.responseReceived' && e.params.response.status >= 400));
    },
  };
  return page;
}

function keyCodeOf(key) {
  const map = { Enter: 13, ' ': 32, w: 87, a: 65, s: 83, d: 68, e: 69, u: 85, p: 80, m: 77, r: 82, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
  return map[key] ?? 0;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- driving helpers ----------------------------------------------------

// Hold keys to steer the rover toward (tx, ty): turn toward the target,
// thrust when roughly aligned. Reads live state via window.__game.
export async function driveTo(page, tx, ty, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 60000;
  const arriveDist = opts.arriveDist ?? 60;
  const start = Date.now();
  let held = new Set();
  const setKeys = async (want) => {
    for (const k of [...held].filter((k) => !want.has(k))) { await page.keyUp(k.code, k.key); held.delete(k); }
    for (const k of [...want].filter((k) => ![...held].some((h) => h.code === k.code))) { await page.keyDown(k.code, k.key); held.add(k); }
  };
  const W = { code: 'KeyW', key: 'w' };
  const A = { code: 'KeyA', key: 'a' };
  const D = { code: 'KeyD', key: 'd' };
  const S = { code: 'KeyS', key: 's' };
  let bestDist = Infinity;
  let lastImprove = Date.now();
  try {
    while (Date.now() - start < timeoutMs) {
      const s = await page.eval(`(() => { const g = window.__game.game; if (!g) return null; return { x: g.rover.x, y: g.rover.y, a: g.rover.angle, sp: g.rover.speed, phase: g.phase, bat: g.battery, hull: g.hull }; })()`);
      if (!s || s.phase !== 'playing') return s;
      const dx = tx - s.x;
      const dy = ty - s.y;
      const dist = Math.hypot(dx, dy);
      // Stuck on a mesa or rock: back up and turn away, then retry.
      if (dist < bestDist - 8) { bestDist = dist; lastImprove = Date.now(); }
      if (Date.now() - lastImprove > 2500) {
        await setKeys(new Set([S, A]));
        await sleep(900);
        await setKeys(new Set());
        lastImprove = Date.now();
        bestDist = dist;
        continue;
      }
      // Only stop when close AND slow: breaking inside the circle at full
      // speed coasts the rover hundreds of units past the target.
      if (dist < arriveDist && s.sp < 45) break;
      let want = new Set();
      const desired = Math.atan2(dy, dx);
      let diff = desired - s.a;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (diff > 0.25) want.add(D);
      else if (diff < -0.25) want.add(A);
      // Speed control: target speed grows with distance, so the rover
      // creeps in close instead of blasting past. Brake with reverse.
      const targetSpeed = Math.min(190, Math.max(18, dist * 0.9));
      if (s.sp > targetSpeed + 15) want.add(S);
      else if (Math.abs(diff) < 1.0) want.add(W);
      await setKeys(want);
      await sleep(120);
    }
    // Settle: wait until the rover has (nearly) stopped.
    await setKeys(new Set());
    const settleStart = Date.now();
    while (Date.now() - settleStart < 4000) {
      const s = await page.eval(`window.__game.game.rover.speed`);
      if (s < 25) break;
      await sleep(200);
    }
  } finally {
    await setKeys(new Set());
  }
  return page.eval(`(() => { const g = window.__game.game; return { x: g.rover.x, y: g.rover.y, phase: g.phase }; })()`);
}

// Hold Space to drill until the vein under the rover is depleted or the
// timeout hits. Returns the drill state.
export async function drillHere(page, timeoutMs = 30000) {
  const start = Date.now();
  await page.keyDown('Space', ' ');
  try {
    while (Date.now() - start < timeoutMs) {
      const s = await page.eval(`(() => { const g = window.__game.game; return { active: g.drill.active, vein: g.drill.vein ? { cores: g.drill.vein.cores, type: g.drill.vein.type } : null, target: g.drillTarget ? g.drillTarget.type : null, bat: g.battery }; })()`);
      // The drill target is set by the game's next frame after Space is
      // held; a first poll before that frame sees no target. Only
      // conclude "nothing to drill" after a 2 s grace period.
      if (!s.target && !s.active) {
        if (Date.now() - start > 2000) break;
      }
      if (s.vein && s.vein.cores <= 0) break;
      await sleep(200);
    }
  } finally {
    await page.keyUp('Space', ' ');
  }
}

export async function gameState(page) {
  return page.eval(`(() => { const g = window.__game && window.__game.game; if (!g) return null; return {
    phase: g.phase, time: g.weather.time, sol: g.weather.sol, bat: Math.round(g.battery),
    hull: Math.round(g.hull), x: Math.round(g.rover.x), y: Math.round(g.rover.y),
    sci: Math.floor(g.economy.science), carried: g.economy.samples,
    banked: g.economy.bankedTotal, storm: g.weather.stormActive, stormIn: g.stormIn,
    missions: g.missions.map(m => m.done ? 1 : 0).join(''),
    veins: g.terrain.veins.filter(v => !v.depleted).map(v => ({ t: v.type, x: Math.round(v.x), y: Math.round(v.y), c: v.cores, h: v.hidden && !v.found })),
  }; })()`);
}
