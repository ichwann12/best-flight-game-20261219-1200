// main.ts — Garuda Meridian hand-in program.
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json with the kit's buildDossier.
// Deterministic: sorted traversal, no timestamps, byte-identical reruns.
import { cpSync, mkdirSync, readdirSync, statSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Gate caps for this bounty (see RULES.txt): dossier text, screenshots, game tree.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyTreeSorted(sourceDir: string, destDir: string): void {
  mkdirSync(destDir, { recursive: true });
  const entries = readdirSync(sourceDir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const from = join(sourceDir, entry.name);
    const to = join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyTreeSorted(from, to);
    } else if (entry.isFile()) {
      cpSync(from, to);
      chmodSync(to, 0o644);
    }
  }
  chmodSync(destDir, 0o755);
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });
  copyTreeSorted(join(repoRoot, 'game'), join(outputDir, 'game'));
  copyTreeSorted(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
  const dossier = buildDossier(outputDir, CAPS);
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  chmodSync(dossierPath, 0o644);
  const rel = relative(process.cwd(), outputDir) || outputDir;
  console.log(`Garuda Meridian handed in: game/ + screenshots/ + dossier.json (${dossier.length} bytes) -> ${rel}`);
  // Sanity: the output tree must hold the entry page.
  statSync(join(outputDir, 'game', 'index.html'));
}

main();
