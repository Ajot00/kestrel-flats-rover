// config.js — every tuned number for KESTREL FLATS in one place.
// Nothing here reads the network, the clock or the DOM: pure constants
// so the whole game can be reasoned about from this file alone.

export const CONFIG = {
  // World: one rust-desert survey plain, in world units.
  WORLD_WIDTH: 2400,
  WORLD_HEIGHT: 1800,
  LANDER_X: 1200,
  LANDER_Y: 900,
  LANDER_RADIUS: 150, // recharge + banking + upgrade range
  BANK_RADIUS: 120,

  // Sol clock: one sol is 300 real seconds.
  SOL_SECONDS: 300,
  PHASES: [
    { name: 'DAWN', start: 0, end: 60, light: 0.55, sky: '#c98a4b' },
    { name: 'DAY', start: 60, end: 210, light: 1.0, sky: '#e8b06a' },
    { name: 'DUSK', start: 210, end: 270, light: 0.45, sky: '#b45a2e' },
    { name: 'NIGHT', start: 270, end: 300, light: 0.14, sky: '#1a2238' },
  ],

  // Battery: 0-100, drained by driving and drilling, charged by the sun.
  BATTERY_START: 100,
  BATTERY_CAP: 100,
  BATTERY_CAP_II: 150,
  DRIVE_DRAIN_PER_S: 0.35,
  DRILL_DRAIN_PER_S: 2.0,
  SCAN_COST: 3,
  SOLAR_CHARGE_PER_S: 0.5,
  SOLAR_II_MULT: 1.5,
  SOLAR_DRIVE_FACTOR: 0.5, // solar rate while driving (dust on the panels)
  NIGHT_HEAT_DRAIN_PER_S: 0.8,
  LANDER_CHARGE_PER_S: 3.0,
  FREEZE_DAMAGE: 25, // hull lost when a sol ends far from the lander

  // Rover handling.
  ROVER_RADIUS: 16,
  THRUST_ACCEL: 260,
  TURN_RATE: 3.4, // radians per second
  MAX_SPEED: 210,
  DRAG: 0.55, // velocity kept per second while coasting
  SLOPE_DRAIN_MULT: 1.0, // extra drain at slope 1.0
  SLOPE_DRAIN_WHEELS: 0.5, // halved with all-terrain wheels
  COLLISION_DAMAGE_DIV: 10, // (speed - 120) / 10 hull per hard hit
  COLLISION_SPEED: 120,

  // Drilling.
  DRILL_TIME_S: 4.0,
  DRILL_TIME_II_S: 2.0,
  DRILL_RANGE: 46,

  // Scanner.
  SCAN_RADIUS: 450,
  SCAN_COOLDOWN_S: 6,

  // Veins: base science per core, scaled by distance from the lander.
  VEIN_TYPES: {
    basalt: { science: 1, color: '#8a7f78', label: 'BASALT' },
    hematite: { science: 3, color: '#c65a3c', label: 'HEMATITE' },
    ice: { science: 4, color: '#7fd4e8', label: 'WATER ICE' },
    rare: { science: 8, color: '#d8b13c', label: 'RARE-EARTH' },
  },
  VEIN_VALUE_NEAR: 1.0, // multiplier at the lander
  VEIN_VALUE_FAR: 2.5, // multiplier at the map edge
  VEIN_VALUE_FAR_DIST: 1500,

  // Upgrades sold at the lander, priced in science.
  UPGRADES: [
    { id: 'battery2', name: 'BATTERY II', cost: 30, desc: 'Battery cap 100 -> 150' },
    { id: 'drill2', name: 'DRILL II', cost: 25, desc: 'Drill twice as fast' },
    { id: 'wheels', name: 'ALL-TERRAIN WHEELS', cost: 20, desc: 'Slope drain halved' },
    { id: 'solar2', name: 'SOLAR II', cost: 25, desc: '+50% solar charge' },
  ],

  // Dust storms: seeded per sol, forecast 30 s ahead on the HUD.
  STORM_FORECAST_S: 30,
  STORM_MIN_LEN_S: 22,
  STORM_MAX_LEN_S: 34,

  // Camera + canvas.
  VIEW_WIDTH: 1280,
  VIEW_HEIGHT: 800,
  MINIMAP_W: 210,
  MINIMAP_H: 158,

  // Default world seed (overridable with ?seed= for determinism).
  DEFAULT_SEED: 20261204,
};

// Distance from the lander, in world units.
export function distanceToLander(x, y) {
  const dx = x - CONFIG.LANDER_X;
  const dy = y - CONFIG.LANDER_Y;
  return Math.hypot(dx, dy);
}

// A vein's science value: base x a multiplier that grows with distance,
// so the map rewards going further (x1 near the lander, x2.5 far out).
export function veinValue(type, x, y) {
  const base = CONFIG.VEIN_TYPES[type].science;
  const d = distanceToLander(x, y);
  const t = Math.min(1, d / CONFIG.VEIN_VALUE_FAR_DIST);
  const mult = CONFIG.VEIN_VALUE_NEAR + (CONFIG.VEIN_VALUE_FAR - CONFIG.VEIN_VALUE_NEAR) * t;
  return Math.round(base * mult * 10) / 10;
}

// Which phase of the sol a given sol-time falls in.
export function phaseAt(solTime) {
  for (const p of CONFIG.PHASES) {
    if (solTime >= p.start && solTime < p.end) return p;
  }
  return CONFIG.PHASES[CONFIG.PHASES.length - 1];
}

// Daylight factor 0..1 for solar charging and the light overlay.
export function daylightAt(solTime) {
  return phaseAt(solTime).light;
}
