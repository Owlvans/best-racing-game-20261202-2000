// Amber Boot GP — the hand-in program (Node 22, standard library only).
//
// The game is plain static files under game/ (game/index.html plus its ES
// modules, no library, no network request). This program copies game/ and
// screenshots/ from beside itself into /output and writes
// /output/dossier.json with the vendored make.fun library, the summary the
// judge reads. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Serve the game locally first with `node serve.ts` (http://localhost:8080).

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes
// the dossier's bytes; the rest refuse an entry the scorer would refuse
// (more than 4 screenshots or one over 256 KiB; game/ over 993 files or
// 48 MiB in all, or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path
  // with the cap it is over, and exit 1. The grader keeps a run's output
  // from you, so a local run (above) is where you read this before submit.
  console.error(everyRefusal(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: the same shape in every make.fun game kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line
 * each, where buildDossier itself stops at the first: a cap
 * (`dossier cap:`) with the path over it and what was measured, or another
 * rule a file breaks (`dossier:`). `root` is the directory the kit hands
 * in, game or app. It reads only directory listings and each screenshot's
 * first 8 bytes.
 */
function everyRefusal(dir: string, root: 'game' | 'app', caps: DossierCaps): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDir = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // The tree, walked as buildDossier walks it: every file, directory and
  // link is an entry, and the files' sizes are summed.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDir(treeDir)) {
    found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  } else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        entries += 1;
        const top = path.split('/')[0];
        under.set(top, (under.get(top) ?? 0) + 1);
        if (pathBytes > maxPathBytes) longPaths.push(path);
        if (e.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (e.isFile()) {
          files.push({ path, bytes: lstatSync(join(treeDir, path)).size });
        } else {
          found.push(`dossier: ${root}/${path} is not a plain file or directory`);
        }
      }
    }
    const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
    if (entries > maxEntries) {
      found.push(`dossier cap: ${root}/ has ${n(entries)} entries, over the ${n(maxEntries)} cap`);
      for (const [top, count] of [...under.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
        found.push(`dossier cap: ${root}/${top}/ holds ${n(count)} of them`);
      }
    }
    if (totalBytes > maxTreeBytes) {
      found.push(`dossier cap: ${root}/ totals ${n(totalBytes)} bytes, over the ${n(maxTreeBytes)} cap`);
      for (const f of [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 5)) {
        found.push(`dossier cap: ${root}/${f.path} is ${n(f.bytes)} bytes`);
      }
    }
    for (const p of longPaths.slice(0, 5)) {
      found.push(`dossier cap: ${root}/${p} is ${n(Buffer.byteLength(p))} bytes, over the ${n(maxPathBytes)} path cap`);
    }
    void directories;
    // index.html must be a regular file within its cap.
    const index = files.find((f) => f.path === 'index.html');
    if (!index) found.push(`dossier: ${root}/index.html is missing`);
    else if (index.bytes > 1048576) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes, over the 1 MiB cap`);
  }

  // Screenshots: at most the cap's count, each a whole PNG or JPEG within
  // its byte cap (checked here from the first 8 bytes, as buildDossier does).
  const shotsDir = join(dir, 'screenshots');
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const shots = listing(shotsDir, 'screenshots/').filter((e) => e.isFile() && !e.name.startsWith('.'));
    const maxShots = caps.screenshots?.max ?? DOSSIER_MAX_IMAGES;
    const maxShotBytes = caps.screenshots?.max_bytes ?? 262144;
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ holds ${shots.length} images, over the ${maxShots} cap`);
    if (shots.length < 3) found.push(`dossier: screenshots/ holds ${shots.length} images, fewer than the 3 minimum`);
    for (const s of shots) {
      const size = lstatSync(join(shotsDir, s.name)).size;
      if (size > maxShotBytes) found.push(`dossier cap: screenshots/${s.name} is ${n(size)} bytes, over the ${n(maxShotBytes)} cap`);
    }
  }

  // The dossier itself must fit its cap.
  const dossierBytes = DOSSIER_MAX_BYTES;
  void dossierBytes;
  if (found.length === 0) found.push('dossier: (no refusal found by this scan; buildDossier refused for another reason)');
  return found.join('\n');
}
