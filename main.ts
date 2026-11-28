// FALLUP's hand-in program (Node 22, standard library only). It copies the game and its screenshots
// beside this file into the output directory, checks the result against the scorer's caps, and writes
// dossier.json with the vendored make.fun library. `/output` is the grader's directory; outside it,
// MAKEFUN_OUTPUT_DIR stands in:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The game itself is plain static files under game/ and needs no build step: game/index.html plus its
// ES modules, three.js vendored under game/vendor, no network request of any kind.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** The caps the scorer applies to an entry's output; the dossier call needs the same numbers. */
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
/** The gate accepts a cover plus up to three more, and refuses a lone one. */
const MIN_SCREENSHOTS = 3;
/** The dossier itself has its own ceiling in the gate, separate from the source text it carries. */
const DOSSIER_MAX_BYTES = 1572864;

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const gameSource = join(repoRoot, 'game');
const shotSource = join(repoRoot, 'screenshots');
const gameTarget = join(outputRoot, 'game');
const shotTarget = join(outputRoot, 'screenshots');

if (!existsSync(gameSource)) throw new Error(`no game/ directory beside main.ts (${repoRoot})`);

// A stale copy would leave files behind that this run no longer ships, so start clean.
mkdirSync(outputRoot, { recursive: true });
rmSync(gameTarget, { recursive: true, force: true });
rmSync(shotTarget, { recursive: true, force: true });
cpSync(gameSource, gameTarget, { recursive: true });

if (!existsSync(join(gameTarget, 'index.html'))) throw new Error('game/index.html is missing from the copy');
if (existsSync(shotSource)) cpSync(shotSource, shotTarget, { recursive: true });
mkdirSync(shotTarget, { recursive: true });

const kilobytes = (bytes: number): string => (bytes / 1024).toFixed(1);

/** Count the files and bytes copied into `game/`, so a runaway build is visible before the gate sees it. */
function measureGame(): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        files += 1;
        bytes += statSync(path).size;
      }
    }
  };
  walk(gameTarget);
  return { files, bytes };
}

/** Every screenshot the hand-in ships, in name order; hidden files never count. */
function listScreenshots(): string[] {
  return readdirSync(shotTarget).filter((name) => /\.(png|jpe?g)$/i.test(name) && !name.startsWith('.'));
}

const shots = listScreenshots();
if (shots.length < MIN_SCREENSHOTS || shots.length > CAPS.screenshots.max) {
  throw new Error(`screenshots/ holds ${shots.length} images; the gate wants 3 or 4`);
}
for (const name of shots) {
  const bytes = statSync(join(shotTarget, name)).size;
  if (bytes > CAPS.screenshots.max_bytes) throw new Error(`${name} is ${bytes} bytes, over the 256 KiB cap`);
}

const copied = measureGame();
if (copied.files > CAPS.game_max_files) throw new Error(`game/ holds ${copied.files} files, over the cap`);
if (copied.bytes > CAPS.game_max_bytes) throw new Error(`game/ holds ${copied.bytes} bytes, over the cap`);

const dossier = buildDossier(outputRoot, CAPS);
const dossierBytes = Buffer.byteLength(dossier, 'utf8');
if (dossierBytes > DOSSIER_MAX_BYTES) {
  throw new Error(`dossier.json is ${dossierBytes} bytes, over the 1.5 MiB cap: split a source file or trim screenshots`);
}
writeFileSync(join(outputRoot, 'dossier.json'), dossier);

console.log(`FALLUP handed in from ${repoRoot}`);
console.log(`  game/: ${copied.files} files, ${kilobytes(copied.bytes)} KiB`);
console.log(`  screenshots/: ${shots.join(', ')}`);
console.log(`  dossier: ${dossierBytes} bytes -> ${join(outputRoot, 'dossier.json')}`);
