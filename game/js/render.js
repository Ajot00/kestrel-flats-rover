// render.js — every pixel of Kestrel Flats is drawn in code: the rust
// ground (pre-rendered once per seed), craters, mesas, veins, the named
// sites, the lander, the rover with its dust and headlights, scan rings,
// and the day/night + storm light. No images, no external assets.
//
// Drill beam (fixed 6 Des): the old 3px gold line from rover to vein was
// invisible when the rover sat on top of the vein — the beam is now a
// layered shaft (wide halo + bright shaft + white-hot core) from the
// rover's nose to the bit, with a pulsing impact glow, bright sparks
// thrown off the bit, and a thicker progress arc, so drilling reads at
// a glance in any screenshot.

import { CONFIG, phaseAt } from './config.js';
import { noise2 } from './random.js';

// Pre-render the ground once: rust gradient, speckle noise, dune bands.
// The world is 2400x1800, drawn once into an offscreen canvas.
export function buildGroundCanvas(seed, terrain) {
  const W = CONFIG.WORLD_WIDTH;
  const H = CONFIG.WORLD_HEIGHT;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#a8542f');
  grad.addColorStop(0.5, '#96502c');
  grad.addColorStop(1, '#8a4526');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Dune bands: long soft darker/lighter strokes.
  for (let i = 0; i < 90; i++) {
    const y = (i / 90) * H + Math.sin(i * 1.7) * 40;
    g.strokeStyle = i % 2 ? 'rgba(60,25,10,0.10)' : 'rgba(255,180,110,0.06)';
    g.lineWidth = 14 + (i % 5) * 6;
    g.beginPath();
    g.moveTo(-40, y);
    g.bezierCurveTo(W * 0.3, y - 60, W * 0.7, y + 60, W + 40, y - 20);
    g.stroke();
  }

  // Speckle: thousands of tiny darker/lighter grains from value noise.
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const n = noise2(seed, x * 0.05, y * 0.05);
    g.fillStyle = n > 0.62 ? 'rgba(255,190,120,0.10)' : 'rgba(40,15,5,0.10)';
    g.fillRect(x, y, 2 + n * 3, 2 + n * 3);
  }

  // Craters: dark bowl + lit rim arc.
  for (const cr of terrain.craters) {
    g.fillStyle = 'rgba(50,20,8,0.35)';
    g.beginPath();
    g.arc(cr.x, cr.y, cr.r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,200,130,0.35)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(cr.x, cr.y, cr.r, Math.PI * 1.05, Math.PI * 1.75);
    g.stroke();
    g.strokeStyle = 'rgba(40,15,5,0.45)';
    g.beginPath();
    g.arc(cr.x, cr.y, cr.r, Math.PI * -0.25, Math.PI * 0.6);
    g.stroke();
  }
  return c;
}

// --- main draw ----------------------------------------------------------

export function drawWorld(ctx, state, camera, view) {
  const { terrain, rover, weather, scanner, drill, economy } = state;
  const light = phaseAt(weather.time).light;
  const storm = weather.stormActive;

  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  // Ground.
  ctx.drawImage(state.groundCanvas, 0, 0);

  // Crater lake: pale blue water in a bowl.
  const lake = terrain.sites.lake;
  ctx.fillStyle = '#5fb8c9';
  ctx.beginPath();
  ctx.ellipse(lake.x, lake.y, lake.r, lake.r * 0.72, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.ellipse(lake.x - 20, lake.y - 14, lake.r * 0.55, lake.r * 0.3, 0.3, 0, Math.PI * 2);
  ctx.fill();
  drawSiteLabel(ctx, lake.x, lake.y - lake.r - 12, 'CRATER LAKE');

  // Geyser field: pale vents + drifting steam puffs.
  const gey = terrain.sites.geyser;
  for (let i = 0; i < 6; i++) {
    const gx = gey.x + Math.cos(i * 1.05) * 46;
    const gy = gey.y + Math.sin(i * 1.05) * 34;
    ctx.fillStyle = '#d8cfc0';
    ctx.beginPath();
    ctx.arc(gx, gy, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(gx + Math.sin(state.time * 0.7 + i) * 6, gy - 18 - ((state.time * 8 + i * 17) % 26), 8, 0, Math.PI * 2);
    ctx.fill();
  }
  drawSiteLabel(ctx, gey.x, gey.y - gey.r - 12, 'GEYSER FIELD');

  // Mesas: flat-topped rock with a long shadow and a lit edge.
  for (const m of terrain.mesas) drawMesa(ctx, m);
  drawMesa(ctx, { ...terrain.sites.farMesa, rot: 0.15 });
  drawSiteLabel(ctx, terrain.sites.farMesa.x, terrain.sites.farMesa.y - 110, 'FAR MESA');

  // Rocks.
  ctx.fillStyle = '#5e3a22';
  for (const r of terrain.rocks) {
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,190,120,0.4)';
    ctx.beginPath();
    ctx.arc(r.x - r.r * 0.3, r.y - r.r * 0.3, r.r * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5e3a22';
  }

  // Veins: crystal clusters that glow in their type colour. Hidden veins
  // are invisible until the scanner finds them; spent veins are grey holes.
  for (const v of terrain.veins) {
    if (v.hidden && !v.found) continue;
    drawVein(ctx, v, state.time);
  }

  // Wreck of probe Vostok-9: a small tilted lander with a blinking beacon.
  const wreck = terrain.sites.wreck;
  ctx.save();
  ctx.translate(wreck.x, wreck.y);
  ctx.rotate(0.5);
  ctx.fillStyle = '#b8bcc4';
  ctx.fillRect(-16, -8, 32, 16);
  ctx.fillStyle = '#7a7f88';
  ctx.fillRect(-20, -3, 8, 6);
  ctx.fillStyle = '#d8b13c';
  ctx.beginPath();
  ctx.arc(10, -10, 3 + (Math.sin(state.time * 4) > 0 ? 1.5 : 0), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawSiteLabel(ctx, wreck.x, wreck.y - 30, 'VOSTOK-9 WRECK');

  // The lander: home base. Legs, body, dish, beacon, landing pad ring.
  drawLander(ctx, terrain.lander.x, terrain.lander.y, state.time);

  // Scan rings.
  for (const ring of scanner.rings) {
    ctx.strokeStyle = `rgba(127,212,232,${Math.max(0, ring.life)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(127,212,232,${Math.max(0, ring.life) * 0.5})`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r * 0.82, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Dust trail.
  for (const p of rover.dust) {
    ctx.fillStyle = `rgba(214,164,110,${Math.max(0, p.life) * 0.5})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - p.life), 0, Math.PI * 2);
    ctx.fill();
  }

  // The rover.
  drawRover(ctx, rover, drill, light, storm, state.time);

  // Drill beam + progress arc while drilling. The rover parks on top of
  // the vein, so a bare line from rover to vein is hidden under the
  // sprite: instead the beam is a layered shaft from the rover's nose to
  // the bit, with a pulsing impact glow, bright sparks thrown off the
  // bit, and a thick progress ring — drilling must read at a glance.
  if (drill.active && drill.vein) {
    const v = drill.vein;
    const nx = rover.x + Math.cos(rover.angle) * 22;
    const ny = rover.y + Math.sin(rover.angle) * 22;
    // Impact glow at the bit, pulsing with the drill.
    const pulse = 0.7 + Math.sin(state.time * 6) * 0.3;
    const glow = ctx.createRadialGradient(v.x, v.y, 4, v.x, v.y, 52);
    glow.addColorStop(0, `rgba(255,220,130,${0.55 * pulse})`);
    glow.addColorStop(1, 'rgba(255,210,127,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(v.x, v.y, 52, 0, Math.PI * 2);
    ctx.fill();
    // Beam: wide soft halo, bright shaft, white-hot core.
    ctx.lineCap = 'round';
    const beam = [[14, 'rgba(255,190,90,0.30)'], [7, '#ffd27f'], [3, '#fff3c9']];
    for (const [w, c] of beam) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(v.x, v.y);
      ctx.stroke();
    }
    // Sparks: bright chips thrown off the bit, animated by the clock.
    for (let i = 0; i < 14; i++) {
      const a = i * 2.399 + state.time * 2.5;
      const r = 20 + ((i * 37 + state.time * 110) % 46);
      const sx = v.x + Math.cos(a) * r;
      const sy = v.y + Math.sin(a) * r;
      ctx.fillStyle = i % 3 ? 'rgba(255,210,127,0.95)' : 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(sx, sy, i % 4 === 0 ? 3.5 : 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Progress arc: thick gold outside, white inside. Radius 40 clears
    // the vein label (drawn at +26) and rings the rover itself.
    ctx.strokeStyle = 'rgba(255,210,127,0.6)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(v.x, v.y, 40, -Math.PI / 2, -Math.PI / 2 + drill.progress * Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(v.x, v.y, 40, -Math.PI / 2, -Math.PI / 2 + drill.progress * Math.PI * 2);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  ctx.restore();

  // --- light & weather overlays (screen space) ---
  if (light < 1) {
    const night = light < 0.3;
    ctx.fillStyle = night ? `rgba(8,12,30,${(0.3 - light) * 2.2})` : `rgba(180,80,30,${(1 - light) * 0.25})`;
    ctx.fillRect(0, 0, view.w, view.h);
  }
  if (storm) {
    ctx.fillStyle = 'rgba(150,100,50,0.28)';
    ctx.fillRect(0, 0, view.w, view.h);
    // Wind streaks.
    ctx.strokeStyle = 'rgba(220,170,110,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const sx = ((i * 173 + state.time * 420) % (view.w + 200)) - 100;
      const sy = (i * 97) % view.h;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 60, sy + 12);
      ctx.stroke();
    }
  }

  // Vignette: the flats feel vast at the edges.
  const vg = ctx.createRadialGradient(view.w / 2, view.h / 2, view.h * 0.45, view.w / 2, view.h / 2, view.h * 0.85);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(20,8,2,0.35)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, view.w, view.h);
}

function drawSiteLabel(ctx, x, y, text) {
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText(text, x + 1, y + 1);
  ctx.fillStyle = '#ffe9c9';
  ctx.fillText(text, x, y);
}

function drawMesa(ctx, m) {
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(m.rot || 0);
  ctx.fillStyle = 'rgba(40,15,5,0.35)';
  ctx.fillRect(-m.w / 2 + 10, -m.h / 2 + 12, m.w, m.h);
  ctx.fillStyle = '#7a3d20';
  ctx.fillRect(-m.w / 2, -m.h / 2, m.w, m.h);
  ctx.fillStyle = '#a8542f';
  ctx.fillRect(-m.w / 2 + 6, -m.h / 2 + 6, m.w - 12, m.h * 0.4);
  ctx.strokeStyle = '#5e2c14';
  ctx.lineWidth = 3;
  ctx.strokeRect(-m.w / 2, -m.h / 2, m.w, m.h);
  ctx.restore();
}

function drawVein(ctx, v, time) {
  const type = CONFIG.VEIN_TYPES[v.type];
  const pulse = 0.55 + Math.sin(time * 2.2 + v.id) * 0.2;
  if (v.depleted) {
    ctx.fillStyle = '#3a2418';
    ctx.beginPath();
    ctx.arc(v.x, v.y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6a4a30';
    ctx.lineWidth = 2;
    ctx.stroke();
    return;
  }
  // Glow halo.
  const glow = ctx.createRadialGradient(v.x, v.y, 2, v.x, v.y, 30);
  glow.addColorStop(0, type.color + 'cc');
  glow.addColorStop(1, type.color + '00');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(v.x, v.y, 30, 0, Math.PI * 2);
  ctx.fill();
  // Crystal cluster: 3-5 shards.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + v.id;
    const cx = v.x + Math.cos(a) * 9;
    const cy = v.y + Math.sin(a) * 9;
    ctx.fillStyle = type.color;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx + 5, cy + 4);
    ctx.lineTo(cx - 5, cy + 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${type.label} x${v.cores}`, v.x, v.y + 26);
}

function drawLander(ctx, x, y, time) {
  // Landing pad ring.
  ctx.strokeStyle = '#e8d8a0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = 'rgba(232,216,160,0.5)';
  ctx.beginPath();
  ctx.arc(x, y, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Legs.
  ctx.strokeStyle = '#8a8f98';
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18);
    ctx.lineTo(x + Math.cos(a) * 46, y + Math.sin(a) * 46);
    ctx.stroke();
  }
  // Body + dish.
  ctx.fillStyle = '#c8ccd4';
  ctx.beginPath();
  ctx.arc(x, y, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5a7a9a';
  ctx.beginPath();
  ctx.arc(x, y, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c8ccd4';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 8, y - 8);
  ctx.lineTo(x + 26, y - 30);
  ctx.stroke();
  // Blinking beacon.
  ctx.fillStyle = Math.sin(time * 3) > 0 ? '#ff5a4a' : '#7a2020';
  ctx.beginPath();
  ctx.arc(x, y - 34, 4, 0, Math.PI * 2);
  ctx.fill();
  drawSiteLabel(ctx, x, y - 88, 'LANDER — HOME');
}

function drawRover(ctx, rover, drill, light, storm, time) {
  ctx.save();
  ctx.translate(rover.x, rover.y);
  // Headlight cone at night or in a storm.
  if (light < 0.3 || storm) {
    ctx.rotate(rover.angle);
    const beam = ctx.createLinearGradient(16, 0, 220, 0);
    beam.addColorStop(0, 'rgba(255,240,180,0.35)');
    beam.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(16, -8);
    ctx.lineTo(220, -70);
    ctx.lineTo(220, 70);
    ctx.lineTo(16, 8);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-rover.angle);
  }
  ctx.rotate(rover.angle);
  if (drill.shake > 0) ctx.translate((Math.random() - 0.5) * drill.shake, (Math.random() - 0.5) * drill.shake);
  // Wheels.
  ctx.fillStyle = '#2a2018';
  for (const [wx, wy] of [[-12, -13], [10, -13], [-12, 13], [10, 13]]) {
    ctx.fillRect(wx - 6, wy - 4, 12, 8);
  }
  // Body.
  ctx.fillStyle = '#d8cdb8';
  ctx.fillRect(-16, -11, 32, 22);
  ctx.fillStyle = '#b8452a';
  ctx.fillRect(-16, -11, 32, 6);
  // Solar deck.
  ctx.fillStyle = '#2a4a7a';
  ctx.fillRect(-8, -8, 16, 16);
  ctx.strokeStyle = '#7fb8e8';
  ctx.lineWidth = 1;
  ctx.strokeRect(-8, -8, 16, 16);
  // Drill mast at the nose.
  ctx.fillStyle = '#8a8f98';
  ctx.fillRect(14, -3, 10, 6);
  // Mast + camera eye.
  ctx.fillStyle = '#5a6068';
  ctx.fillRect(-4, -2, 4, 4);
  ctx.restore();
}

// --- minimap ------------------------------------------------------------
// Drawn in screen space by ui.js's caller: a scaled world with the
// lander, the rover, found veins and the named sites.
export function drawMinimap(ctx, state, x, y, w, h) {
  const sx = w / CONFIG.WORLD_WIDTH;
  const sy = h / CONFIG.WORLD_HEIGHT;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(20,10,5,0.85)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#e8b06a';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  // Craters + lake.
  ctx.fillStyle = 'rgba(60,25,10,0.8)';
  for (const c of state.terrain.craters) {
    ctx.beginPath();
    ctx.arc(c.x * sx, c.y * sy, Math.max(2, c.r * sx), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#5fb8c9';
  ctx.fillRect(state.terrain.sites.lake.x * sx - 3, state.terrain.sites.lake.y * sy - 2, 6, 4);
  // Found veins.
  for (const v of state.terrain.veins) {
    if (v.hidden && !v.found) continue;
    ctx.fillStyle = CONFIG.VEIN_TYPES[v.type].color;
    ctx.fillRect(v.x * sx - 2, v.y * sy - 2, 4, 4);
  }
  // Lander + rover.
  ctx.fillStyle = '#ffe9c9';
  ctx.beginPath();
  ctx.arc(state.terrain.lander.x * sx, state.terrain.lander.y * sy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(state.rover.x * sx, state.rover.y * sy, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(state.rover.x * sx, state.rover.y * sy, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
