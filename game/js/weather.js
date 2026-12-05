// weather.js — the sol clock, the day/night light cycle, and dust storms.
// Storms are seeded per sol so the forecast is honest: the HUD warns 30 s
// ahead, visibility drops to 40% and solar charging stops while one blows.
// Surviving a storm is contract 7.

import { CONFIG, phaseAt } from './config.js';
import { rngFromSeed, floatBetween, chance } from './random.js';

// Plan the storms for a sol from the world seed + sol number, so the same
// seed always brings the same weather. Sol 1's storm is placed in the
// night window on purpose: the first night is always a storm night.
export function planStorms(seed, sol) {
  const rng = rngFromSeed(`${seed}-sol${sol}`);
  if (sol === 1) {
    const start = 262 + Math.floor(rng() * 8); // night, 262-269
    return [{ start, end: Math.min(start + 28, 298) }];
  }
  const storms = [];
  const count = chance(rng, 0.55) ? 1 : 2;
  for (let i = 0; i < count; i++) {
    const start = floatBetween(rng, 40, 250);
    const len = floatBetween(rng, CONFIG.STORM_MIN_LEN_S, CONFIG.STORM_MAX_LEN_S);
    storms.push({ start, end: start + len });
  }
  return storms.sort((a, b) => a.start - b.start);
}

export function createWeather(seed) {
  return {
    seed,
    sol: 1,
    time: 0, // seconds into the current sol, 0..300
    storms: planStorms(seed, 1),
    stormActive: false,
    stormSurvived: 0, // storms the rover lived through (contract 7)
    _wasStorm: false,
  };
}

// Advance the clock by dt. Returns events: 'storm-start', 'storm-end',
// 'sol-end' (with whether the rover made it home before nightfall).
export function updateWeather(weather, dt, roverDistToLander) {
  const events = [];
  weather.time += dt;

  const active = weather.storms.some((s) => weather.time >= s.start && weather.time < s.end);
  if (active && !weather._wasStorm) events.push({ type: 'storm-start' });
  if (!active && weather._wasStorm) {
    weather.stormSurvived += 1;
    events.push({ type: 'storm-end' });
  }
  weather._wasStorm = active;
  weather.stormActive = active;

  if (weather.time >= CONFIG.SOL_SECONDS) {
    const home = roverDistToLander <= CONFIG.LANDER_RADIUS;
    events.push({ type: 'sol-end', home });
    weather.sol += 1;
    weather.time = 0;
    weather.storms = planStorms(weather.seed, weather.sol);
    weather._wasStorm = false;
    weather.stormActive = false;
  }
  return events;
}

// The next storm, if one is coming within the forecast window.
export function nextStorm(weather) {
  for (const s of weather.storms) {
    if (weather.time < s.start) return s;
  }
  return null;
}

// Seconds until the next storm starts, or null when none is coming.
export function secondsToStorm(weather) {
  const s = nextStorm(weather);
  return s ? Math.max(0, s.start - weather.time) : null;
}

// Is a storm forecast inside the warning window (30 s)?
export function stormForecast(weather) {
  const t = secondsToStorm(weather);
  return t !== null && t <= CONFIG.STORM_FORECAST_S;
}

export function currentPhase(weather) {
  return phaseAt(weather.time);
}

// Visibility 0..1: 1 in clear air, 0.4 inside a dust storm.
export function visibility(weather) {
  return weather.stormActive ? 0.4 : 1;
}
