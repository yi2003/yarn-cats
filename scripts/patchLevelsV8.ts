import fs from 'node:fs';
import path from 'node:path';
import {
  generateVerifiedLevel,
  getCampaignConfigForLevel,
} from '../src/core/levelGenerator';
import { PIXEL_ART_TEMPLATES } from '../src/core/patterns';
import { hashStringToSeed } from '../src/core/rng';
import {
  runLookaheadPlayer,
  runRulePlayer,
  simulateNoisyGreedy,
  simulateNoisySmart,
  simulateRandomPlay,
  simulateVisibleLookahead3,
} from '../src/core/solver';
import type { LevelDefinition } from '../src/core/types';

const levelsPath = path.resolve(process.cwd(), 'src/data/levels.json');
const levels: LevelDefinition[] = JSON.parse(fs.readFileSync(levelsPath, 'utf8'));

// Only the seven leftover v7 tunings. Everything else stays as the tested v7 copy.
const TARGET_IDS = [6, 12, 23, 28, 39, 40, 50];
const AUDIT = 0xabcdef12;
const start = Date.now();

function trapCount(lv: LevelDefinition): number {
  return lv.trayColumns.flat().filter((c) => c.isTrap).length;
}

for (const id of TARGET_IDS) {
  const cfg = getCampaignConfigForLevel(id);
  const template = PIXEL_ART_TEMPLATES[id - 1];
  console.log(`Regenerating Lv ${id} (${template.key}) with independent 400-trial audit...`);

  let accepted: LevelDefinition | null = null;
  for (let round = 0; round < 24; round++) {
    let candidate: LevelDefinition;
    try {
      candidate = generateVerifiedLevel(
        {
          levelId: id,
          template,
          chapter: cfg.chapter,
          mechanics: cfg.mechanics,
          baseSeed: hashStringToSeed(`yarn-cats-v8-patch-${id}-${template.key}-r${round}`),
        },
        400,
        2600
      );
    } catch (e) {
      console.log(`  round ${round}: generate failed (${(e as Error).message?.slice(0, 80) ?? e})`);
      continue;
    }

    const indRand = simulateRandomPlay(candidate, 400, AUDIT);
    const indNG = simulateNoisyGreedy(candidate, 40, AUDIT);
    const indNS = simulateNoisySmart(candidate, 40, AUDIT);
    const g = runRulePlayer(candidate, 'greedy');
    const s = runRulePlayer(candidate, 'smart');
    const la3 = runLookaheadPlayer(candidate, 3);
    const traps = trapCount(candidate);

    let ok = false;
    let note = '';

    if (id === 6) {
      ok =
        traps === 1 &&
        g.won &&
        s.won &&
        indRand.winRate >= 0.42 &&
        indRand.winRate <= 0.58 &&
        la3.won;
      note = `traps=${traps} g/s=${g.won ? 'W' : 'L'}/${s.won ? 'W' : 'L'} la3=${la3.won ? 'W' : 'L'}`;
    } else if (id === 12) {
      ok =
        indRand.winRate >= 0.24 &&
        indRand.winRate <= 0.33 &&
        la3.won &&
        candidate.mechanics.includes('knotted');
      note = `la3=${la3.won ? 'W' : 'L'}`;
    } else if (id === 23 || id === 28) {
      ok =
        indRand.winRate >= 0.1 &&
        indRand.winRate <= 0.16 &&
        la3.won &&
        candidate.mechanics.includes('twins');
      if (id === 28) ok = ok && candidate.mechanics.includes('knotted') && candidate.mechanics.includes('button');
      note = `g=${(indNG.winRate * 100).toFixed(0)}% la3=${la3.won ? 'W' : 'L'}`;
    } else if (id === 39 || id === 40) {
      ok =
        indRand.winRate >= 0.12 &&
        indRand.winRate <= 0.165 &&
        indNG.winRate <= 0.5 &&
        la3.won;
      note = `ng=${(indNG.winRate * 100).toFixed(0)}% la3=${la3.won ? 'W' : 'L'}`;
    } else if (id === 50) {
      const indLA3 = simulateVisibleLookahead3(candidate, 30, AUDIT);
      ok =
        indRand.winRate >= 0.015 &&
        indRand.winRate <= 0.08 &&
        indLA3.winRate >= 0.5 &&
        candidate.mechanics.includes('night') &&
        candidate.mechanics.includes('twins');
      candidate.visibleLookahead3Rate = Number(indLA3.winRate.toFixed(4));
      note = `visLA3=${(indLA3.winRate * 100).toFixed(0)}%`;
    }

    console.log(
      `  round ${round}: rand400=${(indRand.winRate * 100).toFixed(1)}% ng=${(indNG.winRate * 100).toFixed(0)}% ns=${(indNS.winRate * 100).toFixed(0)}% ${note} -> ${ok ? 'ACCEPT' : 'reject'}`
    );
    if (ok) {
      accepted = candidate;
      break;
    }
  }

  if (!accepted) {
    throw new Error(`Could not find independent-verified candidate for Lv ${id}`);
  }
  levels[id - 1] = accepted;
}

fs.writeFileSync(levelsPath, JSON.stringify(levels, null, 2), 'utf8');
console.log(`\nPatched ${TARGET_IDS.length} levels in ${((Date.now() - start) / 1000).toFixed(2)}s -> ${levelsPath}`);
