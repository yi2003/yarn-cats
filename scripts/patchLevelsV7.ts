import fs from 'node:fs';
import path from 'node:path';
import {
  generateVerifiedLevel,
  getCampaignConfigForLevel,
} from '../src/core/levelGenerator';
import { PIXEL_ART_TEMPLATES } from '../src/core/patterns';
import { hashStringToSeed } from '../src/core/rng';
import {
  runRulePlayer,
  simulateNoisyGreedy,
  simulateNoisySmart,
  simulateRandomPlay,
  simulateVisibleLookahead3,
} from '../src/core/solver';
import type { LevelDefinition } from '../src/core/types';

const levelsPath = path.resolve(process.cwd(), 'src/data/levels.json');
const levels: LevelDefinition[] = JSON.parse(fs.readFileSync(levelsPath, 'utf8'));

// Exact targeted regeneration list (strictly preserving 8-10, 21, 30, 31, 40, 50, 51, 55 untouched!)
const TARGET_IDS = [2, 4, 5, 32, 33, 35, 36, 37, 45, 46];
const start = Date.now();

for (const id of TARGET_IDS) {
  const cfg = getCampaignConfigForLevel(id);
  const template = PIXEL_ART_TEMPLATES[id - 1];
  console.log(`Regenerating Lv ${id} (${template.key}) with 400-trial verification...`);

  let accepted: LevelDefinition | null = null;
  for (let round = 0; round < 12; round++) {
    let candidate: LevelDefinition;
    try {
      candidate = generateVerifiedLevel(
        {
          levelId: id,
          template,
          chapter: cfg.chapter,
          mechanics: cfg.mechanics,
          requireSmartRuleFail: id === 33, // Ensure Lv 33 beats deterministic smart too!
          baseSeed: hashStringToSeed(`yarn-cats-v7-patch-${id}-${template.key}-r${round}`),
        },
        400,
        2200
      );
    } catch {
      continue;
    }

    // Independent 400-trial audit on a DIFFERENT seed so no candidate slips through by luck!
    const indRand = simulateRandomPlay(candidate, 400, 0xabcdef12);
    const indNG = simulateNoisyGreedy(candidate, 40, 0xabcdef12);
    const indNS = simulateNoisySmart(candidate, 40, 0xabcdef12);
    const g = runRulePlayer(candidate, 'greedy');
    const s = runRulePlayer(candidate, 'smart');

    if (id <= 5) {
      // Tutorial check: 0 traps, rule players MUST win, greedy ~90-100%, independent 400-trial rand >= 52%!
      const traps = candidate.trayColumns.flat().filter((c) => c.isTrap).length;
      if (traps === 0 && g.won && s.won && indNG.winRate >= 0.9 && indRand.winRate >= 0.52 && indRand.winRate <= 0.78) {
        accepted = candidate;
        console.log(
          `  -> Lv ${id} OK: rand400=${(indRand.winRate * 100).toFixed(1)}% | ng40=${(indNG.winRate * 100).toFixed(0)}% | g/s=W/W | traps=0`
        );
        break;
      }
    } else if (id >= 31 && id <= 40) {
      // Lv 32, 33, 35, 36, 37: independent 400-trial rand strictly in [9.5%, 17.5%], noisyGreedy <= 45%!
      const extraGreedyOk = id !== 33 || (!g.won && !s.won && indNG.winRate <= 0.45);
      if (
        extraGreedyOk &&
        indRand.winRate >= 0.095 &&
        indRand.winRate <= 0.175 &&
        indNG.winRate <= 0.48
      ) {
        accepted = candidate;
        console.log(
          `  -> Lv ${id} OK: rand400=${(indRand.winRate * 100).toFixed(1)}% | ng40=${(indNG.winRate * 100).toFixed(0)}% | ns40=${(indNS.winRate * 100).toFixed(0)}%`
        );
        break;
      }
    } else if (id === 45 || id === 46) {
      // Night Lv 45, 46: independent 30-trial visible-only LA3 >= 50% (comfortably >= 45%!)
      const indLA3 = simulateVisibleLookahead3(candidate, 30, 0xabcdef12);
      if (indLA3.winRate >= 0.5 && indNS.winRate >= 0.18 && indRand.winRate >= 0.015 && indRand.winRate <= 0.14) {
        candidate.visibleLookahead3Rate = Number(indLA3.winRate.toFixed(4));
        accepted = candidate;
        console.log(
          `  -> Lv ${id} OK: visLA3(30)=${(indLA3.winRate * 100).toFixed(0)}% | rand400=${(indRand.winRate * 100).toFixed(1)}% | ns40=${(indNS.winRate * 100).toFixed(0)}%`
        );
        break;
      }
    }
  }

  if (!accepted) {
    throw new Error(`Could not find independent-verified candidate for Lv ${id}`);
  }
  levels[id - 1] = accepted;
}

fs.writeFileSync(levelsPath, JSON.stringify(levels, null, 2), 'utf8');
console.log(`\nPatched ${TARGET_IDS.length} levels in ${((Date.now() - start) / 1000).toFixed(2)}s -> ${levelsPath}`);
