import fs from 'node:fs';
import path from 'node:path';
import {
  generateVerifiedLevel,
  getCampaignConfigForLevel,
  getEnsembleTarget,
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

// Levels explicitly requested to be regenerated + any level that fails new v6 criteria!
const FORCE_REGEN = new Set([3, 4, 5, 6, 7, 8, 9, 10, 21, 30, 31, 33, 35, 40, 50, 51, 55]);

let regenerated = 0;
const start = Date.now();

for (let i = 0; i < levels.length; i++) {
  const lvl = levels[i];
  const id = lvl.id;
  const requireSmartFail =
    (id >= 21 && id <= 40 && (id % 2 === 1 || id === 30)) ||
    (id >= 45 && id <= 60 && id % 5 !== 0);
  const target = getEnsembleTarget(id, requireSmartFail, false);

  let needsRegen = FORCE_REGEN.has(id);

  if (!needsRegen) {
    const trapCount = lvl.trayColumns.flat().filter((c) => c.isTrap).length;
    const ng = simulateNoisyGreedy(lvl, 30);
    const ns = simulateNoisySmart(lvl, 30);
    const smart = runRulePlayer(lvl, 'smart');
    const la = simulateVisibleLookahead3(lvl, lvl.isNight ? 20 : 8);
    const rand = simulateRandomPlay(lvl, 160);

    if (
      trapCount < target.minTraps ||
      ng.winRate > target.noisyGreedyMax + 0.03 ||
      (target.mustBeatSmart && smart.won) ||
      ns.winRate < target.noisyMin - 0.03 ||
      ns.winRate > target.noisyMax + 0.03 ||
      la.winRate < (lvl.isNight ? 0.42 : target.minVisibleLA3Rate) ||
      rand.winRate < (id >= 31 && id <= 40 ? 0.085 : target.randomMin - 0.01) ||
      rand.winRate > target.randomMax + 0.02
    ) {
      needsRegen = true;
    }
  }

  if (needsRegen) {
    const cfg = getCampaignConfigForLevel(id);
    const template = PIXEL_ART_TEMPLATES[id - 1];
    console.log(`Regenerating Lv ${id} (${template.key})...`);
    const fresh = generateVerifiedLevel(
      {
        levelId: id,
        template,
        chapter: cfg.chapter,
        mechanics: cfg.mechanics,
        requireSmartRuleFail: requireSmartFail,
        baseSeed: hashStringToSeed(`yarn-cats-v6-patch-${id}-${template.key}`),
      },
      160,
      1800
    );
    levels[i] = fresh;
    regenerated++;
  }
}

fs.writeFileSync(levelsPath, JSON.stringify(levels, null, 2), 'utf8');
console.log(`\nPatched ${regenerated} level(s) in ${((Date.now() - start) / 1000).toFixed(2)}s -> ${levelsPath}`);
