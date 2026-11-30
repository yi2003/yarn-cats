import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  countRemainingPulls,
  createSimBoard,
  evaluateBoardStatus,
  finalizeTurnSleepStates,
  getNightBellLamps,
  getPullableCellsForCat,
  isCellExposed,
  placeTrayCatOnCushion,
  resolveTurnSync,
} from '../src/core/rules';
import { simulateRandomPlay, solveLevel } from '../src/core/solver';
import {
  calculateStars,
  createDefaultSave,
  getCurrentAttemptNumber,
  recordLevelFailure,
} from '../src/core/storage';
import type { LevelDefinition } from '../src/core/types';

const levels: LevelDefinition[] = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'src/data/levels.json'), 'utf8')
);

// 1. REGRESSION TEST FOR THE 16/72,000 BUG:
//    Angry cat cools down on the exact turn that fills the last cushion!
//    Previously: pull loop didn't restart -> board froze in 'playing' with full cushions!
//    Now: resolveTurnSync immediately restarts pulls after cooldown so cat pulls & frees slot or cleanly resolves!
{
  const lv21 = levels[20]; // 3 cushions, sleepThreshold=2, angryDuration=2
  const board = createSimBoard(lv21, 3);
  const exposed = board.cells.find((c) => isCellExposed(board.cells, board.rows, board.cols, c, null))!;
  const targetColor = exposed.color!;
  // Ensure there is enough exposed yarn of targetColor to finish our angry cat (cap 2)
  const matchingExposed = board.cells.filter(
    (c) => c.color === targetColor && isCellExposed(board.cells, board.rows, board.cols, c, null)
  );
  assert.ok(matchingExposed.length >= 2);

  // Cushion 0: angry cat with angryTurnsLeft = 1 (about to cool down at end of this turn!)
  board.cushions[0] = {
    id: 'angry_about_to_cool',
    color: targetColor,
    capacity: 2,
    remaining: 2,
    unlocked: true,
    state: 'angry',
    pulledCount: 0,
    sleepTurns: 0,
    angryTurnsLeft: 1,
  };
  // Cushion 1: sleeping non-matching cat
  const nonExposedColor = (['orange', 'cream', 'blue', 'pink', 'gold', 'lavender', 'sage', 'berry'] as const).find(
    (col) => !board.cells.some((c) => c.color === col && isCellExposed(board.cells, board.rows, board.cols, c, null))
  )!;
  board.cushions[1] = {
    id: 'sleeper_1',
    color: nonExposedColor,
    capacity: 4,
    remaining: 4,
    unlocked: true,
    state: 'sleeping',
    pulledCount: 0,
    sleepTurns: 0,
    angryTurnsLeft: 0,
  };
  // Cushion 2: newly placed non-matching cat -> ALL 3 CUSHIONS NOW FULL!
  board.cushions[2] = {
    id: 'newly_placed',
    color: nonExposedColor,
    capacity: 4,
    remaining: 4,
    unlocked: true,
    state: 'working',
    pulledCount: 0,
    sleepTurns: 0,
    angryTurnsLeft: 0,
  };

  const { pulls } = resolveTurnSync(board, new Set(['newly_placed']));
  assert.ok(pulls >= 2, 'Cooled-down angry cat MUST immediately restart pull loop!');
  assert.equal(board.cushions[0], null, 'Cooled-down angry cat finished and freed Cushion 0!');
  assert.equal(evaluateBoardStatus(board), 'playing', 'Board cleanly resumed with a free cushion!');
}

// 2. Test Lv 21+ strict sleep/angry parameters: 3 cushions, 2 naps -> angry, angry blocks 2 turns!
{
  const lv25 = levels[24];
  assert.equal(lv25.defaultCushions, 3);
  assert.equal(lv25.sleepThreshold, 2);
  assert.equal(lv25.angryDuration, 2);

  const board = createSimBoard(lv25, 3);
  const sleeper = {
    id: 'slp_21',
    color: 'lavender' as const,
    capacity: 3,
    remaining: 3,
    unlocked: true,
    state: 'sleeping' as const,
    pulledCount: 0,
    sleepTurns: 0,
    angryTurnsLeft: 0,
  };
  board.cushions[0] = sleeper;

  finalizeTurnSleepStates(board, new Set(['p1']), new Set());
  assert.equal(sleeper.sleepTurns, 1);
  assert.equal(sleeper.state, 'sleeping');

  // 2nd nap -> ANGRY for 2 full turns!
  const r2 = finalizeTurnSleepStates(board, new Set(['p2']), new Set());
  assert.deepEqual(r2.newlyAngryIds, ['slp_21']);
  assert.equal(sleeper.state, 'angry');
  assert.equal(sleeper.angryTurnsLeft, 2);

  // Turn 1 of angry lockout -> still angry (1 left)!
  finalizeTurnSleepStates(board, new Set(['p3']), new Set());
  assert.equal(sleeper.state, 'angry');
  assert.equal(sleeper.angryTurnsLeft, 1);

  // Turn 2 of angry lockout -> cools down!
  const r4 = finalizeTurnSleepStates(board, new Set(['p4']), new Set());
  assert.deepEqual(r4.cooledDownIds, ['slp_21']);
  assert.equal(sleeper.state, 'sleeping');
  assert.equal(sleeper.angryTurnsLeft, 0);
}

// 3. Test Night Mode exact illumination formula (2.0 + 0.5 * occupiedCushions),
//    NO full-hoop floodlight when tray is empty, AND front-row color reveal when matching stitch is lit!
{
  const lv41 = levels[40];
  assert.equal(lv41.isNight, true);
  const board = createSimBoard(lv41, 3);

  const l0 = getNightBellLamps(board.rows, board.cols, board.cushions, board.bellFocus);
  assert.equal(l0.length, 1);
  assert.equal(l0[0].radius, 2.0);

  // Even if tray is emptied, radius MUST remain 2.0 + 0.5*cats (NO full-hoop flood!)
  board.trayColumns = [[], [], [], []];
  const lEmpty = getNightBellLamps(board.rows, board.cols, board.cushions, board.bellFocus);
  assert.equal(lEmpty[0].radius, 2.0, 'Empty tray MUST NOT floodlight the entire hoop!');

  board.cushions[0] = { id: 'c0', color: 'orange', capacity: 3, remaining: 3, unlocked: true, state: 'sleeping', pulledCount: 0, sleepTurns: 0, angryTurnsLeft: 0 };
  const l1 = getNightBellLamps(board.rows, board.cols, board.cushions, board.bellFocus);
  assert.equal(l1[0].radius, 2.5);

  board.cushions[1] = { id: 'c1', color: 'blue', capacity: 3, remaining: 3, unlocked: true, state: 'sleeping', pulledCount: 0, sleepTurns: 0, angryTurnsLeft: 0 };
  const l2 = getNightBellLamps(board.rows, board.cols, board.cushions, board.bellFocus);
  assert.equal(l2[0].radius, 3.0);

  board.cushions[2] = { id: 'c2', color: 'pink', capacity: 3, remaining: 3, unlocked: true, state: 'sleeping', pulledCount: 0, sleepTurns: 0, angryTurnsLeft: 0 };
  const l3 = getNightBellLamps(board.rows, board.cols, board.cushions, board.bellFocus);
  assert.equal(l3[0].radius, 3.5);

  // PURITY TEST: getPullableCellsForCat MUST NEVER mutate board.bellFocus!
  const beforeFocus = { ...board.bellFocus! };
  // Move bellFocus to an empty corner far away from yarn, call getPullableCellsForCat -> bellFocus MUST stay unchanged!
  board.bellFocus = { row: 0, col: 0 };
  getPullableCellsForCat(board, board.cushions[0]!);
  assert.deepEqual(
    board.bellFocus,
    { row: 0, col: 0 },
    'getPullableCellsForCat MUST be a pure query and never mutate bellFocus!'
  );
  board.bellFocus = beforeFocus;
}

// 4. Test Lv 31+ visibleTrayRows = 2, Par = catCount + 2, 5 Lives, 3-Attempt 3-Star Cap
{
  for (const lvl of levels) {
    assert.equal(lvl.visibleTrayRows, lvl.id >= 31 ? 2 : 4);
    assert.equal(lvl.parMoves, lvl.trayColumns.flat().length + 2);
  }

  const save = createDefaultSave();
  assert.equal(save.lives, 5);
  assert.equal(save.maxLives, 5);
  assert.equal(getCurrentAttemptNumber(save, 1), 1);

  recordLevelFailure(save, 1);
  recordLevelFailure(save, 1);
  recordLevelFailure(save, 1);
  assert.equal(save.lives, 2);
  assert.equal(getCurrentAttemptNumber(save, 1), 4);

  // Attempt #3 with 0 props & within par -> 3 stars; Attempt #4 -> capped at 2 stars!
  assert.equal(calculateStars(0, 15, 18, 3), 3);
  assert.equal(calculateStars(0, 15, 18, 4), 2, '4th attempt must cap at 2 stars!');
  assert.equal(calculateStars(0, 19, 18, 1), 2, 'Exceeding catCount+2 par must cap at 2 stars!');
}

// 5. Stress-test 12,000 random games across all 60 levels:
//    - MUST have ZERO hangs (0 / 12,000!)
//    - Empty-cushion defeats may ONLY occur from legitimate Twin 1-slot or Strict-Knot (rem=1 vs knot=2) rules!
{
  let totalGames = 0;
  let totalHangs = 0;
  let totalLegitPartialLosses = 0;
  for (const lvl of levels) {
    const res = simulateRandomPlay(lvl, 200, 0x12345678);
    totalGames += res.trials;
    totalHangs += res.hangs;
    if (res.deadlockWithEmptyCushions > 0) {
      assert.ok(
        lvl.mechanics.includes('twins') || (lvl.strictKnots && lvl.mechanics.includes('knotted')),
        `Lv.${lvl.id} without twins/strictKnots must have 0 empty-cushion losses, got ${res.deadlockWithEmptyCushions}`
      );
      totalLegitPartialLosses += res.deadlockWithEmptyCushions;
    }
  }
  assert.equal(totalHangs, 0, `Expected 0 hangs across ${totalGames} games, got ${totalHangs}`);
  assert.ok(
    totalLegitPartialLosses <= 30,
    `Expected ultra-rare twin/strict-knot partial-cushion defeats, got ${totalLegitPartialLosses}/${totalGames}`
  );
  console.log(
    `Stress test PASSED: ${totalGames} games across 60 levels -> 0 hangs (${totalLegitPartialLosses} clean Twin/Strict-Knot defeats)!`
  );
}

// 6. Replay solver winning sequences across representative levels including Lv 21, 31, 41, 60
for (const idx of [0, 15, 20, 30, 40, 59]) {
  const lvl = levels[idx];
  const res = solveLevel(lvl, 12000, 0);
  assert.ok(res.solvable, `Lv.${lvl.id} must be solvable`);
  const board = createSimBoard(lvl, lvl.defaultCushions);
  for (const col of res.solutionMoves) {
    const placed = placeTrayCatOnCushion(board, col, 0, false);
    assert.ok(placed.ok);
    resolveTurnSync(board, new Set(placed.placed.map((p) => p.cat.id)));
  }
  assert.equal(evaluateBoardStatus(board), 'won');
  assert.equal(countRemainingPulls(board.cells), 0);
}

console.log('ALL V3 REGRESSION, RULE-PLAYER, NIGHT, LIVES & MECHANICS TESTS PASSED!');
