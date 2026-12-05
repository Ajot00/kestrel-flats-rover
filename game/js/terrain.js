// terrain.js — builds Kestrel Flats from a seed: craters, mesas, rock
// fields, 40+ mineral veins, and the named sites (crater lake, far mesa,
// geyser field, wreck of probe Vostok-9). Also answers the questions the
// rover and the renderer ask: is this point blocked, how steep is it,
// which vein is under the drill.

import { CONFIG, distanceToLander } from './config.js';
import { rngFromSeed, intBetween, floatBetween, weightedPick } from './random.js';

// Vein type by distance from the lander: basalt near home, rare-earth far.
// A vein's value multiplier (config.veinValue) follows the same gradient,
// so the map rewards going further.
function typeForDistance(rng, dist) {
  if (dist < 450) return weightedPick(rng, [['basalt', 7], ['hematite', 2], ['ice', 1]]);
  if (dist < 900) return weightedPick(rng, [['basalt', 4], ['hematite', 4], ['ice', 2]]);
  if (dist < 1300) return weightedPick(rng, [['basalt', 2], ['hematite', 4], ['ice', 3], ['rare', 1]]);
  return weightedPick(rng, [['hematite', 3], ['ice', 3], ['rare', 4]]);
}

export function generateTerrain(seed) {
  const rng = rngFromSeed(seed);
  const W = CONFIG.WORLD_WIDTH;
  const H = CONFIG.WORLD_HEIGHT;

  // --- craters: shallow bowls that slow the rover (slope) ---
  const craters = [];
  for (let i = 0; i < 9; i++) {
    craters.push({
      x: floatBetween(rng, 120, W - 120),
      y: floatBetween(rng, 120, H - 120),
      r: floatBetween(rng, 55, 130),
    });
  }

  // --- mesas: solid rock obstacles the rover must drive around ---
  const mesas = [];
  for (let i = 0; i < 7; i++) {
    mesas.push({
      x: floatBetween(rng, 200, W - 200),
      y: floatBetween(rng, 200, H - 200),
      w: floatBetween(rng, 90, 190),
      h: floatBetween(rng, 70, 150),
      rot: floatBetween(rng, 0, Math.PI),
    });
  }

  // --- rock fields: small boulders, hard hits at speed ---
  const rocks = [];
  for (let i = 0; i < 70; i++) {
    rocks.push({
      x: floatBetween(rng, 60, W - 60),
      y: floatBetween(rng, 60, H - 60),
      r: floatBetween(rng, 5, 13),
    });
  }

  // --- the named sites, placed far apart so each is a trip ---
  const lake = { x: floatBetween(rng, 250, 700), y: floatBetween(rng, 250, 650), r: 110, name: 'CRATER LAKE' };
  const farMesa = { x: floatBetween(rng, W - 550, W - 220), y: floatBetween(rng, H - 450, H - 200), w: 260, h: 170, name: 'FAR MESA' };
  const geyser = { x: floatBetween(rng, 300, 700), y: floatBetween(rng, H - 500, H - 220), r: 90, name: 'GEYSER FIELD' };
  const wreck = { x: floatBetween(rng, W - 650, W - 300), y: floatBetween(rng, 250, 550), name: 'VOSTOK-9 WRECK' };

  // --- veins: 44 of them, scattered, richer further out ---
  const veins = [];
  let guard = 0;
  while (veins.length < 44 && guard < 900) {
    guard++;
    const x = floatBetween(rng, 80, W - 80);
    const y = floatBetween(rng, 80, H - 80);
    const d = distanceToLander(x, y);
    if (d < 180) continue; // keep the lander's doorstep clear
    if (mesas.some((m) => Math.hypot(x - m.x, y - m.y) < 120)) continue;
    if (veins.some((v) => Math.hypot(x - v.x, y - v.y) < 90)) continue;
    const type = typeForDistance(rng, d);
    // A third of the veins start hidden: only the scanner finds them.
    const hidden = rng() < 0.33;
    veins.push({
      id: veins.length + 1,
      x, y, type,
      cores: type === 'rare' ? 2 : intBetween(rng, 2, 4),
      hidden,
      found: !hidden,
      depleted: false,
    });
  }
  // Guarantee one rare-earth vein beyond 1500u for contract 6.
  const farRare = veins.find((v) => v.type === 'rare' && distanceToLander(v.x, v.y) >= 1500);
  if (!farRare) {
    const v = veins[veins.length - 1];
    v.type = 'rare';
    v.x = Math.min(W - 120, CONFIG.LANDER_X + 1560);
    v.y = Math.min(H - 120, CONFIG.LANDER_Y - 320);
    v.cores = 2;
  }

  return {
    seed,
    craters,
    mesas,
    rocks,
    veins,
    sites: { lake, farMesa, geyser, wreck },
    lander: { x: CONFIG.LANDER_X, y: CONFIG.LANDER_Y },
  };
}

// --- queries ------------------------------------------------------------

// Is a point inside a mesa (a rotated rectangle)? Used for collisions.
export function insideMesa(mesa, x, y) {
  const dx = x - mesa.x;
  const dy = y - mesa.y;
  const c = Math.cos(-mesa.rot);
  const s = Math.sin(-mesa.rot);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) < mesa.w / 2 && Math.abs(ly) < mesa.h / 2;
}

// The nearest solid obstacle to a point, or null when clear.
// Returns {kind, ref, dist} where dist is the overlap depth when inside.
export function obstacleAt(terrain, x, y, radius) {
  for (const m of terrain.mesas) {
    if (insideMesa(m, x, y)) return { kind: 'mesa', ref: m };
  }
  if (Math.hypot(x - terrain.sites.farMesa.x, y - terrain.sites.farMesa.y) < 150) {
    return { kind: 'mesa', ref: terrain.sites.farMesa };
  }
  for (const r of terrain.rocks) {
    if (Math.hypot(x - r.x, y - r.y) < r.r + radius * 0.5) return { kind: 'rock', ref: r };
  }
  return null;
}

// Slope 0..1 at a point: crater rims and mesa skirts are steep, open
// flats are near zero. Slope costs extra battery while driving.
export function slopeAt(terrain, seed, x, y) {
  let slope = 0;
  for (const c of terrain.craters) {
    const d = Math.hypot(x - c.x, y - c.y);
    const rim = Math.abs(d - c.r * 0.85);
    if (rim < 26) slope = Math.max(slope, 1 - rim / 26);
  }
  for (const m of terrain.mesas) {
    const d = Math.hypot(x - m.x, y - m.y);
    if (d < 160) slope = Math.max(slope, 0.7 * (1 - d / 160) + 0.3);
  }
  return Math.min(1, slope);
}

// The closest vein with cores left within range of a point.
export function veinNear(terrain, x, y, range) {
  let best = null;
  let bestD = range;
  for (const v of terrain.veins) {
    if (v.depleted || v.cores <= 0) continue;
    const d = Math.hypot(x - v.x, y - v.y);
    if (d < bestD) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

// How many veins are still undiscovered (hidden and not yet scanned).
export function hiddenVeinCount(terrain) {
  return terrain.veins.filter((v) => v.hidden && !v.found).length;
}
