// economy.js — science and the lander upgrade shop. Science is earned by
// drilling cores (vein value x distance multiplier) and by completing
// contracts. Samples ride in the rover until the rover comes home: within
// the lander's bank radius they are banked automatically, and banked
// samples are what contract 8 counts.

import { CONFIG } from './config.js';

export function createEconomy() {
  return {
    science: 0,
    samples: { basalt: 0, hematite: 0, ice: 0, rare: 0 }, // carried
    samplesDrilled: { basalt: 0, hematite: 0, ice: 0, rare: 0 }, // lifetime
    banked: { basalt: 0, hematite: 0, ice: 0, rare: 0 },
    bankedTotal: 0,
    bankedThisSol: 0, // resets each sol (contract 10 counts these)
    bankedBeforeDark: 0, // best single-sol, pre-nightfall banking
    totalDrilled: 0, // lifetime cores drilled
    upgrades: { battery2: false, drill2: false, wheels: false, solar2: false },
    farRareDrilled: false,
  };
}

export function carriedTotal(economy) {
  return Object.values(economy.samples).reduce((a, b) => a + b, 0);
}

// Bank everything the rover is carrying. Returns how many samples moved.
export function bankSamples(economy, solTime) {
  let moved = 0;
  for (const k of Object.keys(economy.samples)) {
    const n = economy.samples[k];
    if (n > 0) {
      economy.banked[k] += n;
      economy.bankedTotal += n;
      economy.bankedThisSol += n;
      moved += n;
      economy.samples[k] = 0;
    }
  }
  // Contract 10: banked before nightfall (sol time < 270) in one sol.
  if (solTime < 270 && economy.bankedThisSol > economy.bankedBeforeDark) {
    economy.bankedBeforeDark = economy.bankedThisSol;
  }
  return moved;
}

// A new sol starts: the per-sol banking counter resets.
export function newSol(economy) {
  economy.bankedThisSol = 0;
}

// Can this upgrade be bought right now? (At the lander, unowned, affordable.)
export function canBuy(economy, upgradeId, atLander) {
  const up = CONFIG.UPGRADES.find((u) => u.id === upgradeId);
  if (!up || economy.upgrades[upgradeId] || !atLander) return false;
  return economy.science >= up.cost;
}

// Buy it: deduct science, flip the flag. Returns the upgrade or null.
export function buyUpgrade(economy, upgradeId, atLander) {
  const up = CONFIG.UPGRADES.find((u) => u.id === upgradeId);
  if (!up || !canBuy(economy, upgradeId, atLander)) return null;
  economy.science -= up.cost;
  economy.upgrades[upgradeId] = true;
  return up;
}

// The rover's battery cap, with Battery II fitted.
export function batteryCap(economy) {
  return economy.upgrades.battery2 ? CONFIG.BATTERY_CAP_II : CONFIG.BATTERY_CAP;
}

// Solar charge per second, with Solar II fitted.
export function solarRate(economy) {
  return CONFIG.SOLAR_CHARGE_PER_S * (economy.upgrades.solar2 ? CONFIG.SOLAR_II_MULT : 1);
}
