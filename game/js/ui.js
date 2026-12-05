// ui.js — the HUD and panels: battery/hull bars, the sol clock, the
// sample + science readouts, distance-to-lander, the 10-contract mission
// log, the discovery log with sol timestamps, the lander upgrade shop,
// and the title / pause / game-over screens. All numbers come from the
// live game state, so every figure on screen is backed by code.
//
// Clipping rules (fixed 6 Des): a panel never shows a half-cut line.
// The discovery log drops whole oldest entries until the list fits the
// space under its header, and the contracts panel is tall enough for all
// ten rows. The centre banner and the upgrade shop never share the
// screen: opening the shop dismisses a live banner, and a banner that
// fires while the shop is open waits until the shop closes.

import { CONFIG, phaseAt, distanceToLander } from './config.js';
import { drawMinimap } from './render.js';
import { completedCount } from './missions.js';
import { carriedTotal } from './economy.js';

const $ = (id) => document.getElementById(id);

export function createUI() {
  const ui = {
    batteryFill: $('battery-fill'),
    batteryText: $('battery-text'),
    hullFill: $('hull-fill'),
    hullText: $('hull-text'),
    clockPhase: $('clock-phase'),
    clockTime: $('clock-time'),
    clockFill: $('clock-fill'),
    scienceText: $('science-text'),
    samplesText: $('samples-text'),
    distText: $('dist-text'),
    stormText: $('storm-text'),
    missionsPanel: $('missions'),
    missionList: $('mission-list'),
    missionCount: $('mission-count'),
    discoveriesPanel: $('discoveries'),
    logList: $('log-list'),
    prompt: $('prompt'),
    banner: $('banner'),
    bannerTitle: $('banner-title'),
    bannerSub: $('banner-sub'),
    upgradePanel: $('upgrade-panel'),
    upgradeList: $('upgrade-list'),
    upgradeHint: $('upgrade-hint'),
    minimap: $('minimap'),
    titleScreen: $('title-screen'),
    pauseScreen: $('pause-screen'),
    gameoverScreen: $('gameover-screen'),
    gameoverStats: $('gameover-stats'),
    bannerTimer: 0,
    pendingBanner: null, // a banner that fired while the shop was open
  };
  // Contracts panel: ten rows at the compact line-height below measure
  // ~370px of list + ~36px of header and padding, so 440px holds every
  // contract whole with room to spare. The minimap starts near y=620,
  // so the panel (top 64 + 440 = 504) never reaches it.
  ui.missionsPanel.style.maxHeight = '440px';
  ui.missionList.style.lineHeight = '1.35';
  return ui;
}

// Sol timestamp for the discovery log, e.g. "SOL 2 · T+03:41".
export function solStamp(weather) {
  const t = Math.floor(weather.time);
  const mm = String(Math.floor(t / 60)).padStart(2, '0');
  const ss = String(t % 60).padStart(2, '0');
  return `SOL ${weather.sol} · T+${mm}:${ss}`;
}

// Height available for log rows: the panel's own height minus its
// header and its top/bottom padding.
function logAvailableHeight(ui) {
  const panel = ui.discoveriesPanel;
  const head = panel.querySelector('h3');
  const headH = head ? head.offsetHeight + 4 : 20; // h3 + its bottom margin
  return panel.clientHeight - headH - 16; // panel padding is 8px top + 8px bottom
}

// Append one line to the discovery log (newest on top, max 8 kept).
// Only whole lines ever show: after prepending, drop the oldest rows
// until the list fits the space under the header. Removing whole <li>
// rows can never leave a half-cut line at the panel's bottom edge.
export function addLog(ui, weather, text) {
  const li = document.createElement('li');
  li.innerHTML = `<span class="log-time">${solStamp(weather)}</span> ${text}`;
  ui.logList.prepend(li);
  const avail = logAvailableHeight(ui);
  // If layout is not measurable yet (avail <= 0, e.g. before the first
  // paint), skip the fit-trim only: the next log line re-checks with
  // real numbers, and the 8-entry cap below still applies.
  if (avail > 0) {
    while (ui.logList.children.length > 1 && ui.logList.scrollHeight > avail) {
      ui.logList.removeChild(ui.logList.lastChild);
    }
  }
  while (ui.logList.children.length > 8) ui.logList.removeChild(ui.logList.lastChild);
}

// Dismiss the centre banner right now (used when the shop opens).
export function hideBanner(ui) {
  ui.banner.classList.remove('show');
  ui.bannerTimer = 0;
}

// A big centre banner (mission complete, storm warning...), fades after
// 5 s: banners carry the news of the run, and the driver needs time to
// read one while the rover is still moving. If the upgrade shop is open
// the banner waits instead of colliding with it — it is shown when the
// shop closes.
export function showBanner(ui, title, sub) {
  if (!ui.upgradePanel.classList.contains('hidden')) {
    ui.pendingBanner = { title, sub: sub || '' };
    return;
  }
  ui.bannerTitle.textContent = title;
  ui.bannerSub.textContent = sub || '';
  ui.banner.classList.add('show');
  ui.bannerTimer = 5;
}

// Show a banner that was held back while the shop was open, if any.
export function showPendingBanner(ui) {
  if (!ui.pendingBanner) return;
  const { title, sub } = ui.pendingBanner;
  ui.pendingBanner = null;
  showBanner(ui, title, sub);
}

export function updateHUD(ui, state, dt) {
  const { economy, rover, weather } = state;
  const cap = economy.upgrades.battery2 ? CONFIG.BATTERY_CAP_II : CONFIG.BATTERY_CAP;

  // Battery bar: green > amber > red, with the live number. A lightning
  // mark shows when the rover is charging right now (sun or lander).
  const bpct = Math.max(0, Math.min(100, (state.battery / cap) * 100));
  ui.batteryFill.style.width = `${bpct}%`;
  ui.batteryFill.className = 'fill ' + (bpct > 50 ? 'ok' : bpct > 25 ? 'warn' : 'bad');
  const charging = state.atLander || (phaseAt(weather.time).light > 0 && !weather.stormActive);
  ui.batteryText.textContent = `BATTERY ${Math.floor(state.battery)}/${cap}${charging ? ' ⚡' : ''}`;

  const hpct = Math.max(0, state.hull);
  ui.hullFill.style.width = `${hpct}%`;
  ui.hullFill.className = 'fill ' + (hpct > 50 ? 'ok' : hpct > 25 ? 'warn' : 'bad');
  ui.hullText.textContent = `HULL ${Math.floor(state.hull)}%`;

  // Sol clock: phase name + time left in the sol + progress bar.
  const phase = phaseAt(weather.time);
  const left = Math.max(0, CONFIG.SOL_SECONDS - weather.time);
  ui.clockPhase.textContent = `${phase.name} · SOL ${weather.sol}`;
  ui.clockTime.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} LEFT`;
  ui.clockFill.style.width = `${(weather.time / CONFIG.SOL_SECONDS) * 100}%`;

  ui.scienceText.textContent = `SCIENCE ${Math.floor(economy.science)}`;
  const s = economy.samples;
  ui.samplesText.textContent = `CORES ${carriedTotal(economy)} · BAS ${s.basalt} HEM ${s.hematite} ICE ${s.ice} RARE ${s.rare} · BANKED ${economy.bankedTotal}`;

  const dist = distanceToLander(rover.x, rover.y);
  ui.distText.textContent = `LANDER ${Math.round(dist)}u`;
  ui.distText.classList.toggle('warn', dist > 1000); // far from home: the return leg is the gamble

  // Storm forecast: warning 30 s ahead, live warning while it blows.
  if (weather.stormActive) {
    ui.stormText.textContent = '⚠ DUST STORM — VISIBILITY 40% · SOLAR 0';
    ui.stormText.className = 'storm live';
  } else if (state.stormIn !== null && state.stormIn <= CONFIG.STORM_FORECAST_S) {
    ui.stormText.textContent = `⚠ DUST STORM IN ${Math.ceil(state.stormIn)}s — HEAD HOME OR HUNKER DOWN`;
    ui.stormText.className = 'storm warn';
  } else {
    ui.stormText.textContent = '';
    ui.stormText.className = 'storm';
  }

  // Context prompt: what the rover can do right here, right now.
  const parts = [];
  if (state.drillTarget) parts.push(`[SPACE] DRILL ${CONFIG.VEIN_TYPES[state.drillTarget.type].label} (${state.drillTarget.cores} cores)`);
  if (state.scannerReady) parts.push('[E] SCAN');
  if (state.atLander) parts.push('[U] UPGRADES AT LANDER');
  if (state.drilling) parts.push('DRILLING… HOLD SPACE');
  ui.prompt.textContent = parts.join('   ');
  ui.prompt.classList.toggle('show', parts.length > 0);

  // Mission panel + counter.
  renderMissions(ui, state);

  // Minimap.
  const mctx = ui.minimap.getContext('2d');
  drawMinimap(mctx, state, 0, 0, CONFIG.MINIMAP_W, CONFIG.MINIMAP_H);

  // Banner fade.
  if (ui.bannerTimer > 0) {
    ui.bannerTimer -= dt;
    if (ui.bannerTimer <= 0) ui.banner.classList.remove('show');
  }
}

function renderMissions(ui, state) {
  ui.missionCount.textContent = `CONTRACTS ${completedCount(state.missions)}/10`;
  const html = state.missions.map((m) => {
    const cls = m.done ? 'done' : m.progress > 0 ? 'active' : '';
    const mark = m.done ? '✓' : '·';
    return `<li class="${cls}"><span class="m-mark">${mark}</span><span class="m-num">${m.id}.</span> ${m.name} <span class="m-prog">${m.progress}/${m.target}</span><br><span class="m-desc">${m.desc}</span></li>`;
  }).join('');
  if (ui.missionList.dataset.html !== html) {
    ui.missionList.innerHTML = html;
    ui.missionList.dataset.html = html;
  }
}

// The upgrade shop, shown when the rover is at the lander and U is pressed.
export function renderUpgrades(ui, state) {
  const { economy } = state;
  ui.upgradeList.innerHTML = CONFIG.UPGRADES.map((u, i) => {
    const owned = economy.upgrades[u.id];
    const afford = economy.science >= u.cost;
    const cls = owned ? 'owned' : afford ? 'afford' : 'poor';
    const label = owned ? 'INSTALLED' : `[${i + 1}] BUY — ${u.cost} SCI`;
    return `<li class="${cls}"><b>${u.name}</b><span>${u.desc}</span><button data-up="${u.id}" ${owned || !afford ? 'disabled' : ''}>${label}</button></li>`;
  }).join('');
  ui.upgradeHint.textContent = `SCIENCE ${Math.floor(economy.science)} · click a button or press 1–4 · U closes`;
}

export function showScreen(ui, name) {
  ui.titleScreen.classList.toggle('hidden', name !== 'title');
  ui.pauseScreen.classList.toggle('hidden', name !== 'pause');
  ui.gameoverScreen.classList.toggle('hidden', name !== 'gameover');
}
