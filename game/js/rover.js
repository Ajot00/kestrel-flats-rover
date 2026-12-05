// rover.js — the survey rover: top-down drive physics, dust trail,
// slope cost, and hull damage on fast rock collisions. The rover is a
// solar survey rig: it turns like a vehicle, drifts a little, and its
// battery pays for every metre it drives.

import { CONFIG, distanceToLander } from './config.js';
import { obstacleAt, slopeAt, insideMesa } from './terrain.js';

export function createRover() {
  return {
    x: CONFIG.LANDER_X + 90,
    y: CONFIG.LANDER_Y + 40,
    angle: -Math.PI / 2, // facing north, away from the lander
    vx: 0,
    vy: 0,
    speed: 0,
    slope: 0,
    impactSpeed: 0, // speed at the moment of a collision, for damage math
    dust: [], // {x, y, life, size} trail particles
    collided: false, // set for one frame on a hard hit
    drillTarget: null,
  };
}

// One physics step. Returns {drove, slopeDrain} for the battery math.
export function updateRover(rover, input, terrain, seed, dt, upgrades) {
  const fwd = (input.keys.has('KeyW') || input.keys.has('ArrowUp')) ? 1 : 0;
  const back = (input.keys.has('KeyS') || input.keys.has('ArrowDown')) ? 1 : 0;
  const left = (input.keys.has('KeyA') || input.keys.has('ArrowLeft')) ? 1 : 0;
  const right = (input.keys.has('KeyD') || input.keys.has('ArrowRight')) ? 1 : 0;

  // Steering: turn rate eases off a little at speed, like a real rig.
  const steer = (right - left) * CONFIG.TURN_RATE * dt * (0.6 + 0.4 * Math.min(1, rover.speed / 120));
  rover.angle += steer;

  // Thrust along the nose; reverse is half power.
  const thrust = (fwd - back * 0.5) * CONFIG.THRUST_ACCEL;
  rover.vx += Math.cos(rover.angle) * thrust * dt;
  rover.vy += Math.sin(rover.angle) * thrust * dt;

  // Drag + speed cap, so it coasts and drifts instead of stopping dead.
  const drag = Math.pow(CONFIG.DRAG, dt);
  rover.vx *= drag;
  rover.vy *= drag;
  const speed = Math.hypot(rover.vx, rover.vy);
  if (speed > CONFIG.MAX_SPEED) {
    rover.vx = (rover.vx / speed) * CONFIG.MAX_SPEED;
    rover.vy = (rover.vy / speed) * CONFIG.MAX_SPEED;
  }
  rover.speed = Math.hypot(rover.vx, rover.vy);

  const prevX = rover.x;
  const prevY = rover.y;
  rover.x += rover.vx * dt;
  rover.y += rover.vy * dt;

  // World edge: a soft bounce, the flats end at a fence of dunes.
  const R = CONFIG.ROVER_RADIUS;
  if (rover.x < R) { rover.x = R; rover.vx = Math.abs(rover.vx) * 0.4; }
  if (rover.x > CONFIG.WORLD_WIDTH - R) { rover.x = CONFIG.WORLD_WIDTH - R; rover.vx = -Math.abs(rover.vx) * 0.4; }
  if (rover.y < R) { rover.y = R; rover.vy = Math.abs(rover.vy) * 0.4; }
  if (rover.y > CONFIG.WORLD_HEIGHT - R) { rover.y = CONFIG.WORLD_HEIGHT - R; rover.vy = -Math.abs(rover.vy) * 0.4; }

  // Collisions: mesas and the far mesa are walls, rocks are bumps.
  rover.collided = false;
  rover.impactSpeed = 0;
  const hit = obstacleAt(terrain, rover.x, rover.y, R);
  if (hit) {
    // Step back to the pre-move spot and kill the into-wall velocity.
    rover.impactSpeed = rover.speed;
    rover.x = prevX;
    rover.y = prevY;
    rover.vx *= -0.25;
    rover.vy *= -0.25;
    if (rover.speed > CONFIG.COLLISION_SPEED) rover.collided = true;
    rover.speed = Math.hypot(rover.vx, rover.vy);
  }

  // Slope under the wheels, for the battery drain and the HUD readout.
  rover.slope = slopeAt(terrain, seed, rover.x, rover.y);

  // Dust trail: kicked up while moving, more on slopes and at speed.
  if (rover.speed > 30 && rover.dust.length < 90) {
    rover.dust.push({
      x: rover.x - Math.cos(rover.angle) * 14 + (Math.random() - 0.5) * 10,
      y: rover.y - Math.sin(rover.angle) * 14 + (Math.random() - 0.5) * 10,
      life: 0.9,
      size: 3 + Math.random() * 5 + rover.slope * 4,
    });
  }
  for (const p of rover.dust) p.life -= dt;
  rover.dust = rover.dust.filter((p) => p.life > 0);

  const drove = fwd > 0 || back > 0;
  const slopeMult = 1 + rover.slope * (upgrades.wheels ? CONFIG.SLOPE_DRAIN_WHEELS : CONFIG.SLOPE_DRAIN_MULT);
  return { drove, slopeMult };
}

// Hull damage from a hard collision, in hull points.
export function collisionDamage(speed) {
  if (speed <= CONFIG.COLLISION_SPEED) return 0;
  return Math.round((speed - CONFIG.COLLISION_SPEED) / CONFIG.COLLISION_DAMAGE_DIV);
}

export function roverDistanceToLander(rover) {
  return distanceToLander(rover.x, rover.y);
}
