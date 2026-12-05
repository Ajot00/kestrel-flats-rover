// main.ts — hands in KESTREL FLATS (Node 22+, standard library only).
// Copies this repository's game/ and screenshots/ into the output
// directory and writes /output/dossier.json with the kit's vendored
// buildDossier. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for
// /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The grader runs this program twice and requires identical bytes both
// times, and it runs as an unprivileged user with /output owned by root:
// the program therefore clears only the CONTENTS of the output directory
// and never removes the directory itself.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (from the bounty's gate): only text_max_bytes
// shapes the dossier's bytes; the others refuse an entry the scorer
// would refuse — more than 4 screenshots or one over 256 KiB; more than
// 993 files in game/ or 48 MiB of game files in all; a path under game/
// over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function clearOutputContents(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const entry of readdirSync(dir)) {
    // Remove the entry inside the output directory, never the directory.
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

clearOutputContents(out);
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
} else {
  mkdirSync(join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`KESTREL FLATS handed in to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    console.error('main.ts: check game/ (plain files, index.html present), screenshots/ (3-4 PNG/JPEG, each <= 256 KiB), and the caps above.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
