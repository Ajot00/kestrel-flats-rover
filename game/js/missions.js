// missions.js — the 10 numbered survey contracts. Each has a live
// progress counter the HUD shows, and completing one pays a science
// bonus and writes a banner + discovery-log line. Progress is read from
// the live game state every frame (economy, scanner, weather, visited
// flags), so the numbers on screen are always the real ones.

export function createMissions() {
  const c = (id, name, desc, target, key) => ({
    id, name, desc, target, key,
    progress: 0,
    done: false,
    bonus: 10, // science paid on completion
  });
  return [
    c(1, 'BASALT CORES', 'Drill 3 basalt cores', 3, 'basalt'),
    c(2, 'ANOMALY SWEEP', 'Scan 5 hidden anomalies', 5, 'anomalies'),
    c(3, 'WATER ICE', 'Collect 10 water-ice cores', 10, 'ice'),
    c(4, 'MAP THE LAKE', 'Reach the crater lake', 1, 'lake'),
    c(5, 'RECOVER VOSTOK-9', 'Find the lost probe', 1, 'wreck'),
    c(6, 'DEEP RARE-EARTH', 'Drill 1 rare-earth vein beyond 1500u', 1, 'farRare'),
    c(7, 'STORM RIDER', 'Survive a dust storm', 1, 'storm'),
    c(8, 'FULL MANIFEST', 'Bank 25 samples at the lander', 25, 'banked'),
    c(9, 'FAR MESA', 'Reach the far mesa', 1, 'mesa'),
    c(10, 'HOME BEFORE DARK', 'Bank 5 samples before nightfall in one sol', 5, 'beforeDark'),
  ];
}

// Recompute every contract's progress from live state. Returns the
// contracts that completed on this call (for banners + bonus).
export function updateMissions(missions, game) {
  const newlyDone = [];
  const e = game.economy;
  const counts = {
    basalt: e.samplesDrilled.basalt || 0,
    ice: e.samplesDrilled.ice || 0,
    anomalies: game.scanner.anomaliesFound,
    lake: game.visited.lake ? 1 : 0,
    wreck: game.visited.wreck ? 1 : 0,
    farRare: e.farRareDrilled ? 1 : 0,
    storm: game.weather.stormSurvived,
    banked: e.bankedTotal,
    mesa: game.visited.mesa ? 1 : 0,
    beforeDark: e.bankedBeforeDark,
  };
  for (const m of missions) {
    m.progress = Math.min(m.target, counts[m.key] || 0);
    if (!m.done && m.progress >= m.target) {
      m.done = true;
      e.science += m.bonus;
      newlyDone.push(m);
    }
  }
  return newlyDone;
}

export function completedCount(missions) {
  return missions.filter((m) => m.done).length;
}
