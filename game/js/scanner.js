// scanner.js — the survey ping. Press E (or click the map) and a ring
// expands from the rover: hidden veins inside the radius light up and
// pop into the discovery log. Each ping costs battery and has a cooldown,
// so scanning is a decision, not a spam button.

import { CONFIG } from './config.js';

export function createScanner() {
  return {
    cooldown: 0, // seconds until the next ping is allowed
    rings: [], // {x, y, r, maxR, life} expanding circles the renderer draws
    pings: 0,
    anomaliesFound: 0, // hidden veins revealed (contract 2 counts this)
  };
}

// Fire a ping from (x, y). Returns the veins it revealed, or null when the
// scanner is still cooling down.
export function firePing(scanner, terrain, x, y, state) {
  if (scanner.cooldown > 0) return null;
  scanner.cooldown = CONFIG.SCAN_COOLDOWN_S;
  scanner.pings += 1;
  // Keep at most 3 rings on screen: older ones have already answered.
  if (scanner.rings.length >= 3) scanner.rings.shift();
  scanner.rings.push({ x, y, r: 10, maxR: CONFIG.SCAN_RADIUS, life: 1 });
  const revealed = [];
  for (const v of terrain.veins) {
    if (v.hidden && !v.found && Math.hypot(v.x - x, v.y - y) <= CONFIG.SCAN_RADIUS) {
      v.found = true;
      scanner.anomaliesFound += 1;
      revealed.push(v);
    }
  }
  // A ping also sweeps the named sites: being near one with the scanner
  // out "maps" it for the log.
  for (const [key, site] of Object.entries(terrain.sites)) {
    if (!site.mapped && Math.hypot(site.x - x, site.y - y) <= CONFIG.SCAN_RADIUS) {
      site.mapped = true;
      revealed.push({ site: key, name: site.name, x: site.x, y: site.y });
    }
  }
  return revealed;
}

export function updateScanner(scanner, dt) {
  scanner.cooldown = Math.max(0, scanner.cooldown - dt);
  for (const ring of scanner.rings) {
    ring.r += (CONFIG.SCAN_RADIUS / 1.1) * dt;
    ring.life -= dt / 1.1;
  }
  scanner.rings = scanner.rings.filter((r) => r.life > 0 && r.r < r.maxR);
}

// Can the rover ping right now?
export function scannerReady(scanner) {
  return scanner.cooldown <= 0;
}
