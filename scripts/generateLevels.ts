import fs from 'node:fs';
import path from 'node:path';
import { generateAllCampaignLevels } from '../src/core/levelGenerator';

const outDir = path.resolve(process.cwd(), 'src/data');
fs.mkdirSync(outDir, { recursive: true });

console.log('Generating 60 v5 campaign levels with Visible-Only Lookahead3 & tight band calibration...');
const start = Date.now();
const levels = generateAllCampaignLevels();

const outPath = path.join(outDir, 'levels.json');
fs.writeFileSync(outPath, JSON.stringify(levels, null, 2), 'utf8');

const elapsed = ((Date.now() - start) / 1000).toFixed(2);
console.log(`\nGenerated ${levels.length} levels in ${elapsed}s -> ${outPath}\n`);

const bands = [
  { name: 'Lv  1-5 ', list: levels.slice(0, 5) },
  { name: 'Lv  6-10', list: levels.slice(5, 10) },
  { name: 'Lv 11-17', list: levels.slice(10, 17) },
  { name: 'Lv 18-20', list: levels.slice(17, 20) },
  { name: 'Lv 21-30', list: levels.slice(20, 30) },
  { name: 'Lv 31-40', list: levels.slice(30, 40) },
  { name: 'Lv 41-44', list: levels.slice(40, 44) },
  { name: 'Lv 45-60', list: levels.slice(44, 60) },
];

for (const b of bands) {
  const avgNoisy = ((b.list.reduce((s, l) => s + l.noisySmartWinRate, 0) / b.list.length) * 100).toFixed(1);
  const avgRand = ((b.list.reduce((s, l) => s + l.randomWinRate, 0) / b.list.length) * 100).toFixed(1);
  const avgVisLa3 = (
    (b.list.reduce((s, l) => s + (l.visibleLookahead3Rate ?? 0), 0) / b.list.length) *
    100
  ).toFixed(1);
  const greedyFail = b.list.filter((l) => !l.greedyRuleWin).length;
  const smartFail = b.list.filter((l) => !l.smartRuleWin).length;
  console.log(
    `  ${b.name} | visLA3 avg ${avgVisLa3}% | noisy avg ${avgNoisy}% | rand avg ${avgRand}% | greedyFail ${greedyFail}/${b.list.length} | smartFail ${smartFail}/${b.list.length}`
  );
}
