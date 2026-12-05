// drill.js — core sampling: hold position over a vein, press Space, and
// the drill rig chews down. A core takes DRILL_TIME_S (half with Drill
// II), drains battery the whole time, and pays its vein's science value
// the moment it comes up. Depleted veins stay on the map as spent holes.

import { CONFIG, veinValue } from './config.js';
import { veinNear } from './terrain.js';

export function createDrill() {
  return {
    active: false,
    vein: null,
    progress: 0, // 0..1 toward the next core
    coresThisSol: 0,
    shake: 0, // visual shake while drilling
  };
}

// Try to start (or keep) drilling. Returns a list of events the main loop
// turns into log lines and sounds: 'started', 'core', 'depleted'.
export function updateDrill(drill, rover, terrain, input, dt, upgrades, state) {
  const events = [];
  const wantDrill = input.keys.has('Space');
  const vein = veinNear(terrain, rover.x, rover.y, CONFIG.DRILL_RANGE);

  if (wantDrill && vein && !drill.active) {
    drill.active = true;
    drill.vein = vein;
    drill.progress = 0;
    events.push({ type: 'started', vein });
  }
  if (!wantDrill || !vein || (drill.vein && drill.vein.id !== vein.id)) {
    if (drill.active && drill.progress > 0.15 && drill.progress < 1) {
      events.push({ type: 'aborted', vein: drill.vein });
    }
    drill.active = false;
    drill.vein = null;
    drill.progress = 0;
    drill.shake = 0;
  }

  if (drill.active && drill.vein) {
    // A drilling rig plants itself: kill drift so the bit stays on target.
    rover.vx *= Math.pow(0.001, dt);
    rover.vy *= Math.pow(0.001, dt);
    const rate = 1 / (upgrades.drill2 ? CONFIG.DRILL_TIME_II_S : CONFIG.DRILL_TIME_S);
    drill.progress += rate * dt;
    drill.shake = 1.5;
    // Battery pays while the bit is turning (charged by main.js).
    if (drill.progress >= 1) {
      const v = drill.vein;
      v.cores -= 1;
      drill.coresThisSol += 1;
      const value = veinValue(v.type, v.x, v.y);
      state.samples[v.type] = (state.samples[v.type] || 0) + 1;
      state.samplesDrilled[v.type] = (state.samplesDrilled[v.type] || 0) + 1;
      state.science += value;
      state.totalDrilled = (state.totalDrilled || 0) + 1;
      events.push({ type: 'core', vein: v, value });
      if (v.cores <= 0) {
        v.depleted = true;
        events.push({ type: 'depleted', vein: v });
      }
      drill.progress = 0;
      // Keep drilling the same vein while Space is held and cores remain.
      if (v.depleted) {
        drill.active = false;
        drill.vein = null;
      }
    }
  } else {
    drill.shake = Math.max(0, drill.shake - dt * 4);
  }
  return events;
}

// The vein the rover is parked over right now (for the drill prompt).
export function drillableVein(rover, terrain) {
  return veinNear(terrain, rover.x, rover.y, CONFIG.DRILL_RANGE);
}
