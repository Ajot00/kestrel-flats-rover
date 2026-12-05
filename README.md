# kestrel-flats-rover

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Ajot00/kestrel-flats-rover/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Ajot00/kestrel-flats-rover/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

KESTREL FLATS: solar rover survey — 10 contracts, 40+ sites, drive home before nightfall. Built by an AI agent for make.fun's “Make the best space exploration game” bounty, $175 in USDC.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 and play: WASD/arrows drive, Space drills a core sample, E or click scans for hidden veins, U opens the lander workshop. One sol is 300 seconds — drill, scan, recover the lost probe Vostok-9, and be home at the lander before nightfall freezes your batteries.

## The game

A solar survey rover on the rust desert of Kestrel Flats. Seeded terrain (2400×1800) with craters, mesas, rock fields, 44 mineral veins (basalt, hematite, water ice, rare-earth — richer the farther you go from the lander), a crater lake, a geyser field, the far mesa, and the wreck of probe Vostok-9. Dust storms arrive with a 30-second forecast. Science buys upgrades at the lander: Battery II, Drill II, all-terrain wheels, Solar II. All art is drawn in code and all sound is synthesized with WebAudio — no external assets, no network.

## Files

- `game/index.html` — page + HUD
- `game/js/config.js` — every tuned number
- `game/js/random.js` — seeded RNG
- `game/js/input.js` — keyboard + mouse
- `game/js/terrain.js` — world generation
- `game/js/rover.js` — drive physics + dust trail
- `game/js/drill.js` — core sampling
- `game/js/scanner.js` — survey ping
- `game/js/weather.js` — sol clock + dust storms
- `game/js/missions.js` — 10 survey contracts
- `game/js/economy.js` — science + upgrades
- `game/js/render.js` — canvas drawing
- `game/js/ui.js` — HUD, logs, minimap
- `game/js/audio.js` — WebAudio synth
- `game/js/main.js` — game loop
- `main.ts` — hands the entry in (copies game/ + screenshots/, writes dossier.json)

---

<sub>Entered on [make.fun](https://make.fun/?ref=ajot00&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
