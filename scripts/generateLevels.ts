import fs from 'node:fs';
import path from 'node:path';
import { generateAllCampaignLevels } from '../src/core/levelGenerator';

const outDir = path.resolve(process.cwd(), 'src/data');
fs.mkdirSync(outDir, { recursive: true });

console.log('Generating 60 v4 campaign levels with 4-Bot Ensemble (Greedy + Smart + NoisySmart + Lookahead3)...');
const start = Date.now();
const levels = generateAllCampaignLevels();

const outPath = path.join(outDir, 'levels.json');
fs.writeFileSync(outPath, JSON.stringify(levels, null, 2), 'utf8');

const elapsed = ((Date.now() - start) / 1000).toFixed(2);
console.log(`\nGenerated ${levels.length} levels in ${elapsed}s -> ${outPath}\n`);

const bands = [
  { name: 'Lv  1-10', list: levels.slice(0, 10) },
  { name: 'Lv 11-15', list: levels.slice(10, 15) },
  { name: 'Lv 16-20', list: levels.slice(15, 20) },
  { name: 'Lv 21-40', list: levels.slice(20, 40) },
  { name: 'Lv 41-60', list: levels.slice(40, 60) },
];

for (const b of bands) {
  const avgNoisy = ((b.list.reduce((s, l) => s + l.noisySmartWinRate, 0) / b.list.length) * 100).toFixed(1);
  const avgRand = ((b.list.reduce((s, l) => s + l.randomWinRate, 0) / b.list.length) * 100).toFixed(1);
  const la3Pass = b.list.filter((l) => l.lookahead3Win).length;
  const greedyFail = b.list.filter((l) => !l.greedyRuleWin).length;
  const smartFail = b.list.filter((l) => !l.smartRuleWin).length;
  console.log(
    `  ${b.name} | noisySmart avg ${avgNoisy}% | rand avg ${avgRand}% | lookahead3 ${la3Pass}/${b.list.length} | greedyFail ${greedyFail}/${b.list.length} | smartFail ${smartFail}/${b.list.length}`
  );
}
