// Entry build for "When the Mountain Calls: The ASCII Roguelike" (Node 22, stdlib only).
// Copies game/ and screenshots/ from this repository into the output directory, then
// writes the make.fun dossier (makefun/dossier/v1) from what landed there, so the
// dossier always describes exactly what is handed in.
//
//   MAKEFUN_OUTPUT_DIR=/output node main.ts
//
// The output directory itself is never deleted and recreated: it is created when it is
// missing, and its contents are emptied before the fresh copy lands.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
} from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: GAME_PATH_MAX_BYTES,
};

function refuse(message: string): never {
  console.error(`refused: ${message}`);
  process.exit(1);
}

function emptyDirectory(dir: string): void {
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

/** Refuse a cap past a limit the dossier itself holds, and refuse a page too big to hand in. */
function checkCapsAndIndex(): void {
  if (caps.screenshots !== undefined && caps.screenshots.max > DOSSIER_MAX_IMAGES) {
    refuse(`screenshots.max ${caps.screenshots.max} is past the ${DOSSIER_MAX_IMAGES} a dossier holds`);
  }
  const indexPath = join(repoRoot, 'game', 'index.html');
  let indexBytes = 0;
  try {
    indexBytes = statSync(indexPath).size;
  } catch {
    refuse('game/index.html: no such file in this repository');
  }
  if (indexBytes > INDEX_HTML_MAX_BYTES) {
    refuse(`game/index.html is ${indexBytes} bytes, over the ${INDEX_HTML_MAX_BYTES} a page may be`);
  }
}

/** Empty the output directory (creating it when it is missing) and land a fresh copy. */
function copyEntry(): void {
  if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });
  emptyDirectory(outputDir);
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

function main(): void {
  checkCapsAndIndex();
  copyEntry();

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outputDir, caps);
  } catch (err) {
    if (err instanceof DossierError) refuse(err.message);
    throw err;
  }
  if (dossier.length > DOSSIER_MAX_BYTES) {
    refuse(`the dossier is ${dossier.length} bytes, over the ${DOSSIER_MAX_BYTES} one holds`);
  }
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`wrote ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);
}

main();
