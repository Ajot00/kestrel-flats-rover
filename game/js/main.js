// main.js — KESTREL FLATS: the game loop and the wiring between modules.
// One sol is 300 s. The rover drives, drills and scans; the battery pays
// for all of it, the sun pays it back by day, and nightfall far from the
// lander freezes hull and battery. State lives in one `game` object so
// every module reads the same numbers the HUD shows.
//
// Banner/shop rule (fixed 6 Des): the centre banner and the lander
// upgrade shop never share the screen. Opening the shop dismisses a live
// banner at once; a banner that fires while the shop is open is held in
// ui.pendingBanner and shown when the shop closes.

import { CONFIG, daylightAt, distanceToLander } from './config.js';
import { generateTerrain } from './terrain.js';
import { createRover, updateRover, collisionDamage, roverDistanceToLander } from './rover.js';
import { createDrill, updateDrill, drillableVein } from './drill.js';
import { createScanner, firePing, updateScanner, scannerReady } from './scanner.js';
import { createWeather, updateWeather, secondsToStorm, currentPhase } from './weather.js';
import { createMissions, updateMissions, completedCount } from './missions.js';
import { createEconomy, bankSamples, newSol, buyUpgrade, batteryCap, solarRate, carriedTotal } from './economy.js';
import { buildGroundCanvas, drawWorld } from './render.js';
import { createUI, updateHUD, addLog, showBanner, hideBanner, showPendingBanner, renderUpgrades, showScreen } from './ui.js';
import { createInput, consumePressed, endFrame } from './input.js';
import { createAudio, ensureAudio, updateAudio, playScanPing, playDiscovery, playDrillDone, playBump, playBuy, playStormHorn, setMuted } from './audio.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const SEED = params.get('seed') || String(CONFIG.DEFAULT_SEED);

function newGame() {
  const terrain = generateTerrain(SEED);
  const game = {
    seed: SEED,
    time: 0, // total seconds since the run started (drives animations)
    phase: 'title', // title | playing | paused | gameover
    terrain,
    rover: createRover(),
    drill: createDrill(),
    scanner: createScanner(),
    weather: createWeather(SEED),
    economy: createEconomy(),
    missions: createMissions(),
    battery: CONFIG.BATTERY_START,
    hull: 100,
    visited: { lake: false, wreck: false, mesa: false },
    stormIn: null,
    atLander: false,
    drillTarget: null,
    scannerReady: true,
    drilling: false,
    upgradeOpen: false,
    gameoverReason: '',
    camera: { x: 0, y: 0 },
  };
  game.groundCanvas = buildGroundCanvas(SEED, terrain);
  return game;
}

let game = newGame();
const input = createInput(canvas);
const audio = createAudio();
const ui = createUI();

// Exposed for playtesting and for the screenshot driver: the whole live
// state, read-only in spirit. It never sets game state itself.
window.__game = { get game() { return game; }, input };

// --- screens ------------------------------------------------------------

function startGame() {
  if (game.phase === 'title' || game.phase === 'gameover') {
    if (game.phase === 'gameover') game = newGame();
    game.phase = 'playing';
    showScreen(ui, '');
    addLog(ui, game.weather, 'SOL 1 — survey day begins. Drill cores, scan anomalies, be home by nightfall.');
  }
}

function gameOver(reason) {
  game.phase = 'gameover';
  game.gameoverReason = reason;
  const e = game.economy;
  ui.gameoverStats.innerHTML =
    `SOL ${game.weather.sol} · ${completedCount(game.missions)}/10 CONTRACTS · ${e.bankedTotal} SAMPLES BANKED · ${Math.floor(e.science)} SCIENCE<br>` +
    `<span class="go-reason">${reason}</span><br><br>Press R to run it back.`;
  showScreen(ui, 'gameover');
  addLog(ui, game.weather, `MISSION FAILED — ${reason}`);
}

// --- events -------------------------------------------------------------

function handleDrillEvents(events) {
  for (const ev of events) {
    if (ev.type === 'core') {
      const v = ev.vein;
      const far = distanceToLander(v.x, v.y) >= CONFIG.VEIN_VALUE_FAR_DIST;
      if (v.type === 'rare' && far) game.economy.farRareDrilled = true;
      addLog(ui, game.weather, `CORE UP — ${CONFIG.VEIN_TYPES[v.type].label} +${ev.value} sci (${Math.round(distanceToLander(v.x, v.y))}u out)`);
      playDrillDone(audio);
    } else if (ev.type === 'depleted') {
      addLog(ui, game.weather, `${CONFIG.VEIN_TYPES[ev.vein.type].label} vein exhausted — find another.`);
    }
  }
}

function handleWeatherEvents(events) {
  for (const ev of events) {
    if (ev.type === 'storm-start') {
      showBanner(ui, 'DUST STORM', 'Visibility 40% · solar charging stopped');
      addLog(ui, game.weather, 'DUST STORM hits the flats — visibility 40%.');
      playStormHorn(audio);
    } else if (ev.type === 'storm-end') {
      addLog(ui, game.weather, 'Storm passed. The rover held together.');
    } else if (ev.type === 'sol-end') {
      newSol(game.economy);
      if (ev.home) {
        addLog(ui, game.weather, `SOL ${game.weather.sol - 1} complete — slept safe at the lander. Batteries full.`);
        game.battery = batteryCap(game.economy);
      } else {
        game.hull -= CONFIG.FREEZE_DAMAGE;
        game.battery = Math.max(5, game.battery - 30);
        showBanner(ui, 'FROZEN NIGHT', `Caught out on the flats: −${CONFIG.FREEZE_DAMAGE} hull, batteries drained`);
        addLog(ui, game.weather, `SOL ${game.weather.sol - 1} ended far from home — froze out: −${CONFIG.FREEZE_DAMAGE} hull.`);
        if (game.hull <= 0) gameOver('The rover froze solid on the flats, far from the lander.');
      }
    }
  }
}

// --- the loop -----------------------------------------------------------

let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;

  // Global keys work on every screen.
  if (consumePressed(input, 'KeyM')) setMuted(audio, !audio.muted);
  if (consumePressed(input, 'Enter') || consumePressed(input, 'Space')) {
    ensureAudio(audio);
    if (game.phase === 'title') startGame();
  }
  if (consumePressed(input, 'KeyR') && game.phase === 'gameover') startGame();
  if (consumePressed(input, 'KeyP') && (game.phase === 'playing' || game.phase === 'paused')) {
    game.phase = game.phase === 'playing' ? 'paused' : 'playing';
    showScreen(ui, game.phase === 'paused' ? 'pause' : '');
  }

  if (game.phase === 'playing') {
    game.time += dt;
    updatePlaying(dt);
  }

  // Camera follows the rover, clamped to the world.
  const camX = Math.max(0, Math.min(CONFIG.WORLD_WIDTH - CONFIG.VIEW_WIDTH, game.rover.x - CONFIG.VIEW_WIDTH / 2));
  const camY = Math.max(0, Math.min(CONFIG.WORLD_HEIGHT - CONFIG.VIEW_HEIGHT, game.rover.y - CONFIG.VIEW_HEIGHT / 2));
  game.camera.x = camX;
  game.camera.y = camY;
  input.camera.x = camX;
  input.camera.y = camY;

  drawWorld(ctx, game, game.camera, { w: CONFIG.VIEW_WIDTH, h: CONFIG.VIEW_HEIGHT });
  if (game.phase === 'playing' || game.phase === 'paused') updateHUD(ui, game, dt);
  endFrame(input);
}

function updatePlaying(dt) {
  const { rover, terrain, weather, economy, scanner, drill } = game;

  // --- drive ---
  const drive = updateRover(rover, input, terrain, game.seed, dt, economy.upgrades);
  if (rover.collided) {
    game.hull -= collisionDamage(rover.impactSpeed);
    addLog(ui, weather, `HARD HIT on rock — hull ${Math.max(0, Math.floor(game.hull))}%.`);
    playBump(audio);
  }

  // --- battery: drive, drill, solar, night heat, lander charge ---
  const cap = batteryCap(economy);
  const distLander = roverDistanceToLander(rover);
  const atLander = distLander <= CONFIG.LANDER_RADIUS;
  game.atLander = atLander;
  const light = daylightAt(weather.time);
  if (drive.drove) {
    game.battery -= CONFIG.DRIVE_DRAIN_PER_S * drive.slopeMult * dt;
  }
  if (drill.active) game.battery -= CONFIG.DRILL_DRAIN_PER_S * dt;
  // Solar: full rate parked, half rate while driving (dust on the panels).
  if (light > 0 && !weather.stormActive) {
    game.battery += solarRate(economy) * light * (drive.drove ? CONFIG.SOLAR_DRIVE_FACTOR : 1) * dt;
  }
  if (currentPhase(weather).name === 'NIGHT') {
    game.battery -= CONFIG.NIGHT_HEAT_DRAIN_PER_S * dt;
  }
  if (atLander) game.battery += CONFIG.LANDER_CHARGE_PER_S * dt;
  game.battery = Math.max(0, Math.min(cap, game.battery));
  if (game.battery <= 0) {
    gameOver('Batteries dead on the flats — the rover went dark.');
    return;
  }

  // --- drill ---
  const drillEvents = updateDrill(drill, rover, terrain, input, dt, economy.upgrades, economy);
  game.drilling = drill.active;
  game.drillTarget = drillableVein(rover, terrain);
  handleDrillEvents(drillEvents);

  // --- scanner: E or a click on the map ---
  const clicked = input.mouse.clicked;
  if ((consumePressed(input, 'KeyE') || clicked) && scannerReady(scanner)) {
    const px = clicked ? input.mouse.clickWorldX : rover.x;
    const py = clicked ? input.mouse.clickWorldY : rover.y;
    if (game.battery >= CONFIG.SCAN_COST) {
      game.battery -= CONFIG.SCAN_COST;
      const revealed = firePing(scanner, terrain, px, py, game);
      playScanPing(audio);
      if (revealed && revealed.length > 0) {
        for (const r of revealed) {
          if (r.type) {
            addLog(ui, weather, `SCAN — hidden ${CONFIG.VEIN_TYPES[r.type].label} vein found ${Math.round(distanceToLander(r.x, r.y))}u out`);
          } else {
            addLog(ui, weather, `SCAN — ${r.name} mapped`);
          }
        }
        playDiscovery(audio);
      }
    }
  }
  updateScanner(scanner, dt);
  game.scannerReady = scannerReady(scanner);

  // --- weather + clock ---
  handleWeatherEvents(updateWeather(weather, dt, distLander));
  game.stormIn = secondsToStorm(weather);

  // --- banking at the lander ---
  if (distLander <= CONFIG.BANK_RADIUS && carriedTotal(economy) > 0) {
    const moved = bankSamples(economy, weather.time);
    if (moved > 0) addLog(ui, game.weather, `BANKED ${moved} samples at the lander (total ${economy.bankedTotal}).`);
  }

  // --- site visits (contracts 4, 5, 9) ---
  const lake = terrain.sites.lake;
  if (!game.visited.lake && Math.hypot(rover.x - lake.x, rover.y - lake.y) < lake.r + 20) {
    game.visited.lake = true;
    addLog(ui, weather, 'CRATER LAKE mapped — pale water under rust cliffs.');
    playDiscovery(audio);
  }
  const wreck = terrain.sites.wreck;
  if (!game.visited.wreck && Math.hypot(rover.x - wreck.x, rover.y - wreck.y) < 70) {
    game.visited.wreck = true;
    addLog(ui, weather, 'VOSTOK-9 recovered — its black box is intact. Science team will be pleased.');
    playDiscovery(audio);
  }
  const mesa = terrain.sites.farMesa;
  if (!game.visited.mesa && Math.hypot(rover.x - mesa.x, rover.y - mesa.y) < 190) {
    game.visited.mesa = true;
    addLog(ui, weather, 'FAR MESA reached — the whole plain behind you.');
    playDiscovery(audio);
  }

  // --- contracts ---
  for (const m of updateMissions(game.missions, game)) {
    showBanner(ui, `CONTRACT ${m.id} COMPLETE`, `${m.name} — +${m.bonus} science`);
    addLog(ui, weather, `CONTRACT ${m.id} COMPLETE — ${m.name} (+${m.bonus} sci).`);
    playDiscovery(audio);
  }

  // --- upgrades: U toggles the shop at the lander; 1-4 buy ---
  if (consumePressed(input, 'KeyU') && atLander) {
    game.upgradeOpen = !game.upgradeOpen;
    ui.upgradePanel.classList.toggle('hidden', !game.upgradeOpen);
    if (game.upgradeOpen) {
      // The banner and the shop never overlap: opening the shop
      // dismisses a live banner at once.
      hideBanner(ui);
      renderUpgrades(ui, game);
    } else {
      // Closing the shop releases a banner that fired while it was open.
      showPendingBanner(ui);
    }
  }
  if (game.upgradeOpen) {
    for (let i = 0; i < CONFIG.UPGRADES.length; i++) {
      if (consumePressed(input, `Digit${i + 1}`)) {
        const up = buyUpgrade(economy, CONFIG.UPGRADES[i].id, atLander);
        if (up) {
          addLog(ui, weather, `UPGRADE INSTALLED — ${up.name}.`);
          playBuy(audio);
          renderUpgrades(ui, game);
        }
      }
    }
    if (!atLander) {
      game.upgradeOpen = false;
      ui.upgradePanel.classList.add('hidden');
      showPendingBanner(ui);
    }
  }

  // --- audio follows the rover ---
  updateAudio(audio, rover.speed, weather.stormActive, drill.active);

  if (game.hull <= 0) gameOver('Hull failure — the rover broke apart on the rocks.');
}

// Upgrade buttons are DOM: clicks buy, and never reach the canvas scan.
ui.upgradeList.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-up]');
  if (!btn || game.phase !== 'playing') return;
  ensureAudio(audio);
  const up = buyUpgrade(game.economy, btn.dataset.up, game.atLander);
  if (up) {
    addLog(ui, game.weather, `UPGRADE INSTALLED — ${up.name}.`);
    playBuy(audio);
    renderUpgrades(ui, game);
  }
});

// Clicking anywhere on the title screen starts the run (and the audio).
ui.titleScreen.addEventListener('click', () => {
  ensureAudio(audio);
  startGame();
});

showScreen(ui, 'title');
requestAnimationFrame(frame);
