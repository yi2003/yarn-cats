import fs from 'node:fs';
import path from 'node:path';
import {
  generateDailyLevel,
  getAngryDuration,
  getDefaultCushions,
  getSleepThreshold,
  getTargetColorCount,
  getVisibleTrayRows,
} from '../src/core/levelGenerator';
import { isCellExposed } from '../src/core/rules';
import {
  runLookaheadPlayer,
  runRulePlayer,
  simulateNoisySmart,
  simulateRandomPlay,
  solveLevel,
} from '../src/core/solver';
import type { LevelDefinition, YarnColorId } from '../src/core/types';

const TRIALS_PER_LEVEL = 120;
const levelsPath = path.resolve(process.cwd(), 'src/data/levels.json');
const levels: LevelDefinition[] = JSON.parse(fs.readFileSync(levelsPath, 'utf8'));

let failures = 0;
let greedyFails16 = 0;
let smartFails21 = 0;
let smartFails41 = 0;
let la3WinsTotal = 0;
let la3WinsNight = 0;
let totalHangs = 0;

console.log(`Verifying all ${levels.length} v4 levels with 4-Bot Ensemble (Greedy, Smart, NoisySmart x30, Lookahead3, Random x${TRIALS_PER_LEVEL})...\n`);
console.log('Lv | Name           | Cush | Trap | Greedy | Smart | Noisy% | LA3  | Rand% | Hang | Solv');
console.log('---+----------------+------+------+--------+-------+--------+------+-------+------+-----');

for (const lvl of levels) {
  const errors: string[] = [];

  if (lvl.defaultCushions !== getDefaultCushions(lvl.id)) errors.push(`cush=${lvl.defaultCushions}`);
  if (lvl.sleepThreshold !== getSleepThreshold(lvl.id)) errors.push(`slp=${lvl.sleepThreshold}`);
  if (lvl.angryDuration !== getAngryDuration(lvl.id)) errors.push(`ang=${lvl.angryDuration}`);
  if (lvl.visibleTrayRows !== getVisibleTrayRows(lvl.id)) errors.push(`vis=${lvl.visibleTrayRows}`);

  const allCats = lvl.trayColumns.flat();
  if (lvl.parMoves !== allCats.length + 2) errors.push(`par=${lvl.parMoves}`);

  const trapCount = allCats.filter((c) => c.isTrap).length;
  if (lvl.id >= 11 && lvl.id <= 20 && trapCount < 2) errors.push(`traps=${trapCount}<2`);

  const yarnCells = lvl.cells.filter((c) => c.kind === 'yarn' && c.color);
  const colorCounts = new Map<YarnColorId, number>();
  const colorPulls = new Map<YarnColorId, number>();
  const exposedColors = new Set<YarnColorId>();
  for (const c of yarnCells) {
    const col = c.color!;
    colorCounts.set(col, (colorCounts.get(col) ?? 0) + 1);
    colorPulls.set(col, (colorPulls.get(col) ?? 0) + c.layers);
    if (isCellExposed(lvl.cells, lvl.rows, lvl.cols, c, null)) exposedColors.add(col);
  }
  if (colorCounts.size !== getTargetColorCount(lvl.id)) errors.push(`cols=${colorCounts.size}`);
  for (const [col, cnt] of colorCounts) {
    if (cnt / yarnCells.length > 0.3501 || (colorPulls.get(col) ?? 0) / lvl.totalPulls > 0.3501) {
      errors.push(`${col}>35%`);
    }
  }
  const buriedCount = Array.from(colorCounts.keys()).filter((c) => !exposedColors.has(c)).length;
  if (buriedCount < 2) errors.push(`buried=${buriedCount}`);

  const capSum = allCats.reduce((s, c) => s + c.capacity, 0);
  if (capSum !== lvl.totalPulls) errors.push(`cap=${capSum}!=${lvl.totalPulls}`);

  const solveRes = solveLevel(lvl, 12000, 0);
  if (!solveRes.solvable) errors.push('UNSOLVABLE');

  const greedy = runRulePlayer(lvl, 'greedy');
  const smart = runRulePlayer(lvl, 'smart');
  const noisy = simulateNoisySmart(lvl, 30);
  const la3 = runLookaheadPlayer(lvl, 3);
  const rand = simulateRandomPlay(lvl, TRIALS_PER_LEVEL);

  totalHangs += (greedy.hung ? 1 : 0) + (smart.hung ? 1 : 0) + noisy.hangs + (la3.hung ? 1 : 0) + rand.hangs;
  if (greedy.hung || smart.hung || noisy.hangs > 0 || la3.hung || rand.hangs > 0) errors.push('HANG');

  if (lvl.id >= 16 && greedy.won) errors.push('GREEDY_WIN_16+');
  if (lvl.id >= 16 && !greedy.won) greedyFails16++;
  if (lvl.id >= 21 && lvl.id <= 40 && !smart.won) smartFails21++;
  if (lvl.id >= 41 && lvl.id <= 60 && !smart.won) smartFails41++;
  if (la3.won) {
    la3WinsTotal++;
    if (lvl.id >= 41) la3WinsNight++;
  } else {
    errors.push('LA3_FAIL');
  }

  if (lvl.id >= 41 && noisy.winRate < 0.08) errors.push(`nightNoisy=${(noisy.winRate * 100).toFixed(1)}%`);

  console.log(
    `${String(lvl.id).padStart(2)} | ${lvl.nameKey.padEnd(14)} |  ${lvl.defaultCushions}   |  ${trapCount}   |  ${greedy.won ? 'WIN ' : 'FAIL'}  | ${smart.won ? 'WIN ' : 'FAIL'}  | ${(noisy.winRate * 100).toFixed(1).padStart(5)}% | ${la3.won ? 'PASS' : 'FAIL'} | ${(rand.winRate * 100).toFixed(1).padStart(5)} |  ${String(rand.hangs).padStart(2)}  | ${solveRes.solvable ? 'OK' : 'FAIL'}${errors.length ? `  <-- ${errors.join('; ')}` : ''}`
  );

  if (errors.length > 0) failures++;
}

console.log('\n--- 4-Bot Ensemble Summary ---');
console.log(`Lv  1-60 Lookahead-3 Planner Pass: ${la3WinsTotal}/60 (Night Lv41-60: ${la3WinsNight}/20)`);
console.log(`Lv 16-60 Greedy Rule Player Fail : ${greedyFails16}/45 (${((greedyFails16 / 45) * 100).toFixed(1)}%)`);
console.log(`Lv 21-40 Smart  Rule Player Fail : ${smartFails21}/20 (${((smartFails21 / 20) * 100).toFixed(1)}%)`);
console.log(`Lv 41-60 Smart  Rule Player Fail : ${smartFails41}/20 (${((smartFails41 / 20) * 100).toFixed(1)}%)`);
console.log(`Total Hangs across ALL bots      : ${totalHangs}`);

console.log('\nVerifying 7 sample Daily Yarn puzzles (including 2026-11-30, floor rand >= 8%, LA3 PASS)...');
for (const d of ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) {
  const daily = generateDailyLevel(d);
  const res = solveLevel(daily, 12000, 0);
  const rand = simulateRandomPlay(daily, 100);
  const noisy = simulateNoisySmart(daily, 30);
  const la3 = runLookaheadPlayer(daily, 3);
  if (!res.solvable || rand.hangs > 0 || rand.winRate < 0.08 || !la3.won) {
    failures++;
    console.error(
      `  FAIL Daily ${d} (${daily.nameKey}): solv=${res.solvable}, rand=${(rand.winRate * 100).toFixed(1)}%, noisy=${(noisy.winRate * 100).toFixed(1)}%, la3=${la3.won}`
    );
  } else {
    console.log(
      `  Daily ${d} (${daily.nameKey.padEnd(10)}): solv=OK | cushions=${daily.defaultCushions} | rand=${(rand.winRate * 100).toFixed(1).padStart(4)}% | noisy=${(noisy.winRate * 100).toFixed(1).padStart(4)}% | LA3=PASS | hangs=0`
    );
  }
}

if (failures > 0) {
  console.error(`\nVerification FAILED (${failures} issue(s)).`);
  process.exit(1);
}

console.log('\nPASS: All 60 v4 levels + 7 daily puzzles passed ALL 4-Bot Ensemble, Fair Night, Smooth Ramp & Zero-Hang checks!');
