import {
  cloneCells,
  cloneCushions,
  cloneDog,
  cloneTray,
  countRemainingPulls,
  createSimBoard,
  evaluateBoardStatus,
  getPullableCellsForCat,
  getValidFrontRowMoves,
  isCellLitInNight,
  isTrayCatColorVisible,
  placeTrayCatOnCushion,
  resolveTurnSync,
  type SimBoard,
} from './rules';
import { SeededRng } from './rng';
import type { LevelDefinition, YarnColorId } from './types';

export interface RandomSimResult {
  trials: number;
  wins: number;
  losses: number;
  deadlockWithEmptyCushions: number;
  fullCushionLosses: number;
  hangs: number;
  winRate: number;
}

export interface RulePlayerResult {
  won: boolean;
  moves: number;
  deadlockWithEmptyCushions: boolean;
  hung: boolean;
}

export interface SolverResult {
  solvable: boolean;
  solutionMoves: number[];
  optimalMoves: number;
  minCushionsPeak: number;
  nodesExplored: number;
  sim: RandomSimResult;
  noisySmart: RandomSimResult;
  greedyRule: RulePlayerResult;
  smartRule: RulePlayerResult;
  lookahead3: RulePlayerResult;
  difficultyScore: number;
  difficultyTier: 1 | 2 | 3 | 4 | 5;
}

function hashBoard(board: SimBoard): string {
  let g = '';
  for (let i = 0; i < board.cells.length; i++) {
    const c = board.cells[i];
    if (c.kind === 'empty') g += '.';
    else if (c.kind === 'button') g += 'B';
    else g += String(c.layers);
  }
  const t = board.trayColumns.map((col) => col.length).join(',');
  const cs = board.cushions
    .filter((c): c is NonNullable<typeof c> => c !== null)
    .map((c) => `${c.color[0]}${c.remaining}${c.state === 'angry' ? `!${c.angryTurnsLeft}` : c.sleepTurns}`)
    .sort()
    .join('|');
  const d = board.dog?.active ? 'D' : '0';
  const f = board.isNight && board.bellFocus ? `@${board.bellFocus.row},${board.bellFocus.col}` : '';
  return `${g}#${t}#${cs}#${d}${f}`;
}

function cloneSimBoard(b: SimBoard): SimBoard {
  return {
    rows: b.rows,
    cols: b.cols,
    cells: cloneCells(b.cells),
    trayColumns: cloneTray(b.trayColumns),
    cushions: cloneCushions(b.cushions),
    maxCushions: b.maxCushions,
    dog: cloneDog(b.dog),
    isNight: b.isNight,
    strictKnots: b.strictKnots,
    sleepThreshold: b.sleepThreshold,
    angryDuration: b.angryDuration,
    bellFocus: b.bellFocus ? { ...b.bellFocus } : null,
  };
}

function scoreMoveForBot(sim: SimBoard, col: number, mode: 'greedy' | 'smart'): number {
  const cat = sim.trayColumns[col][0];
  let score = 0;

  if (sim.dog?.active && cat.isBrave) {
    score += 1000;
  }

  // Respect Night Mode visibility: front-row cat reveals its color ONLY when a lit exposed stitch matches!
  const colorVisible = isTrayCatColorVisible(sim, 0, cat.color);
  if (!colorVisible) {
    // Unknown color in dark night shadow -> only capacity & twins are known
    return score + (mode === 'greedy' ? -15 + cat.capacity : -40 + (10 - cat.capacity) * 2 - (cat.twinPartnerId ? 8 : 0));
  }

  const pullable = getPullableCellsForCat(sim, cat);
  const visiblePulls = pullable.reduce((s, cell) => s + cell.layers, 0);

  if (mode === 'greedy') {
    if (visiblePulls > 0) {
      score += 100 + visiblePulls * 6 + cat.capacity * 5;
    } else {
      score += -20 - cat.capacity;
    }
  } else {
    if (visiblePulls >= cat.capacity) {
      score += 300 + visiblePulls * 5 + (cat.twinPartnerId ? 15 : 0);
    } else if (visiblePulls > 0) {
      const deficit = cat.capacity - visiblePulls;
      score += 120 - deficit * 14 + visiblePulls * 3;
    } else {
      score += -50 - cat.capacity * 3;
    }
  }

  return score;
}

/**
 * Deterministic Rule-Based Players ('greedy' & 'smart').
 */
export function runRulePlayer(level: LevelDefinition, mode: 'greedy' | 'smart'): RulePlayerResult {
  const sim = createSimBoard(level, level.defaultCushions);
  let moves = 0;

  for (let guard = 0; guard < 160; guard++) {
    const status = evaluateBoardStatus(sim);
    if (status === 'won') {
      return { won: true, moves, deadlockWithEmptyCushions: false, hung: false };
    }
    if (status === 'lost') {
      return { won: false, moves, deadlockWithEmptyCushions: sim.cushions.some((c) => c === null), hung: false };
    }

    const validCols = getValidFrontRowMoves(sim);
    if (validCols.length === 0) {
      return { won: false, moves, deadlockWithEmptyCushions: sim.cushions.some((c) => c === null), hung: false };
    }

    let bestCol = validCols[0];
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const col of validCols) {
      const sc = scoreMoveForBot(sim, col, mode) - col * 0.01;
      if (sc > bestScore) {
        bestScore = sc;
        bestCol = col;
      }
    }

    const placed = placeTrayCatOnCushion(sim, bestCol, 0, false);
    if (!placed.ok) {
      return { won: false, moves, deadlockWithEmptyCushions: true, hung: false };
    }
    moves++;
    resolveTurnSync(sim, new Set(placed.placed.map((p) => p.cat.id)));
  }

  return { won: false, moves, deadlockWithEmptyCushions: false, hung: true };
}

/**
 * Stochastic Greedy Bot ('noisyGreedy'):
 * Replaces single brittle deterministic greedy checks!
 * Represents a player who looks for visible matching front-row colors with random tie-breaking &
 * score noise (±55), so levels cannot overfit to a single deterministic tie-break order.
 */
export function simulateNoisyGreedy(
  level: LevelDefinition,
  trials = 30,
  seedOffset = 0x7f4a7c15
): RandomSimResult {
  let wins = 0;
  let losses = 0;
  let deadlockWithEmptyCushions = 0;
  let fullCushionLosses = 0;
  let hangs = 0;

  const rng = new SeededRng((level.seed ^ seedOffset) >>> 0);

  for (let t = 0; t < trials; t++) {
    const sim = createSimBoard(level, level.defaultCushions);
    let finished = false;

    for (let guard = 0; guard < 160; guard++) {
      const status = evaluateBoardStatus(sim);
      if (status === 'won') {
        wins++;
        finished = true;
        break;
      }
      if (status === 'lost') {
        losses++;
        if (sim.cushions.some((c) => c === null)) deadlockWithEmptyCushions++;
        else fullCushionLosses++;
        finished = true;
        break;
      }

      const validCols = getValidFrontRowMoves(sim);
      if (validCols.length === 0) {
        hangs++;
        finished = true;
        break;
      }

      // Among legal front-row cats, prefer Brave Cat if dog active, else pick among visible matching colors with jitter
      let pick = validCols[0];
      const braveCol = sim.dog?.active
        ? validCols.find((col) => sim.trayColumns[col][0].isBrave)
        : undefined;

      if (braveCol !== undefined) {
        pick = braveCol;
      } else {
        const matchingCols: Array<{ col: number; base: number }> = [];
        for (const col of validCols) {
          const cat = sim.trayColumns[col][0];
          if (!isTrayCatColorVisible(sim, 0, cat.color)) continue;
          const pullable = getPullableCellsForCat(sim, cat);
          const visPulls = pullable.reduce((s, c) => s + c.layers, 0);
          if (visPulls > 0) {
            matchingCols.push({ col, base: visPulls * 5 + cat.capacity * 4 });
          }
        }

        if (matchingCols.length > 0) {
          let bestScore = Number.NEGATIVE_INFINITY;
          for (const item of matchingCols) {
            const sc = item.base + (rng.next() - 0.5) * 65;
            if (sc > bestScore) {
              bestScore = sc;
              pick = item.col;
            }
          }
        } else {
          pick = rng.pick(validCols);
        }
      }

      const placed = placeTrayCatOnCushion(sim, pick, 0, false);
      resolveTurnSync(sim, new Set(placed.placed.map((p) => p.cat.id)));
    }
    if (!finished) hangs++;
  }

  return {
    trials,
    wins,
    losses,
    deadlockWithEmptyCushions,
    fullCushionLosses,
    hangs,
    winRate: trials > 0 ? wins / trials : 0,
  };
}

/**
 * Stochastic Human-Like Heuristic Bot ('noisySmart'):
 * Eliminates single-bot overfitting by adding controlled decision noise across `trials` runs!
 * ~72% follows smart heuristic with score noise, ~18% acts slightly greedy/impulsive, ~10% explores another legal move.
 */
export function simulateNoisySmart(
  level: LevelDefinition,
  trials = 30,
  seedOffset = 0x517cc1b7
): RandomSimResult {
  let wins = 0;
  let losses = 0;
  let deadlockWithEmptyCushions = 0;
  let fullCushionLosses = 0;
  let hangs = 0;

  const rng = new SeededRng((level.seed ^ seedOffset) >>> 0);

  for (let t = 0; t < trials; t++) {
    const sim = createSimBoard(level, level.defaultCushions);
    let finished = false;

    for (let guard = 0; guard < 160; guard++) {
      const status = evaluateBoardStatus(sim);
      if (status === 'won') {
        wins++;
        finished = true;
        break;
      }
      if (status === 'lost') {
        losses++;
        if (sim.cushions.some((c) => c === null)) deadlockWithEmptyCushions++;
        else fullCushionLosses++;
        finished = true;
        break;
      }

      const validCols = getValidFrontRowMoves(sim);
      if (validCols.length === 0) {
        hangs++;
        finished = true;
        break;
      }

      let pick = validCols[0];
      const roll = rng.next();
      if (roll < 0.1) {
        pick = rng.pick(validCols);
      } else {
        const mode: 'greedy' | 'smart' = roll < 0.28 ? 'greedy' : 'smart';
        let bestScore = Number.NEGATIVE_INFINITY;
        for (const col of validCols) {
          const jitter = (rng.next() - 0.5) * 48;
          const sc = scoreMoveForBot(sim, col, mode) + jitter;
          if (sc > bestScore) {
            bestScore = sc;
            pick = col;
          }
        }
      }

      const placed = placeTrayCatOnCushion(sim, pick, 0, false);
      resolveTurnSync(sim, new Set(placed.placed.map((p) => p.cat.id)));
    }
    if (!finished) hangs++;
  }

  return {
    trials,
    wins,
    losses,
    deadlockWithEmptyCushions,
    fullCushionLosses,
    hangs,
    winRate: trials > 0 ? wins / trials : 0,
  };
}

/**
 * Builds a strictly screen-visible belief board for Lookahead-3 planning:
 * - On Night Levels: unlit stitches are masked out (cannot be peeked!), unrevealed front-row
 *   cats get a masked placeholder color (cannot magically match stitches during lookahead!),
 *   and back-row cats (row >= 1) are masked!
 * - On Lv 31+ (visibleTrayRows = 2): rows >= 2 in the tray are masked!
 */
const UNKNOWN_CELL_COLOR = '__hidden_cell__' as YarnColorId;
const UNKNOWN_CAT_COLOR = '__hidden_cat__' as YarnColorId;

function maskBoardForVisiblePlanning(realBoard: SimBoard, visibleTrayRows: number): SimBoard {
  const belief = cloneSimBoard(realBoard);

  if (belief.isNight) {
    // Mask all unlit stitches on the hoop with UNKNOWN_CELL_COLOR (distinct from UNKNOWN_CAT_COLOR!)
    for (const cell of belief.cells) {
      if (cell.kind === 'yarn' && cell.layers > 0) {
        const lit = isCellLitInNight(
          true,
          belief.rows,
          belief.cols,
          belief.cushions,
          belief.bellFocus,
          cell.row,
          cell.col
        );
        if (!lit) {
          cell.color = UNKNOWN_CELL_COLOR;
        }
      }
    }

    // Mask tray cats whose colors are NOT visible on screen!
    for (let col = 0; col < belief.trayColumns.length; col++) {
      for (let row = 0; row < belief.trayColumns[col].length; row++) {
        const cat = belief.trayColumns[col][row];
        if (!isTrayCatColorVisible(realBoard, row, cat.color)) {
          cat.color = UNKNOWN_CAT_COLOR;
          if (row >= 1) {
            cat.capacity = 5;
            cat.remaining = 5;
          }
        }
      }
    }
  } else if (visibleTrayRows < 4) {
    // Daytime Lv 31-40: mask hidden tray rows >= visibleTrayRows
    for (let col = 0; col < belief.trayColumns.length; col++) {
      for (let row = visibleTrayRows; row < belief.trayColumns[col].length; row++) {
        const cat = belief.trayColumns[col][row];
        cat.color = UNKNOWN_CAT_COLOR;
      }
    }
  }

  return belief;
}

/**
 * Visible-Only 3-Step Lookahead Planner:
 * Strictly reads ONLY colors visible on screen (NEVER peeks at unlit stitches or hidden cat colors!).
 * Runs `trials` games (breaking ties among equally-unknown hidden cats randomly) to measure
 * a true honest win rate on Night Levels (>= 30% required!) and Daytime Levels.
 */
export function simulateVisibleLookahead3(
  level: LevelDefinition,
  trials = 20,
  seedOffset = 0x243f6a88
): RandomSimResult {
  let wins = 0;
  let losses = 0;
  let deadlockWithEmptyCushions = 0;
  let fullCushionLosses = 0;
  let hangs = 0;

  const rng = new SeededRng((level.seed ^ seedOffset) >>> 0);
  const visibleRows = level.visibleTrayRows ?? 4;

  function evalBelief(b: SimBoard): number {
    const st = evaluateBoardStatus(b);
    if (st === 'won') return 100000;
    if (st === 'lost') return -400;

    const remPulls = countRemainingPulls(b.cells);
    const freeCushions = b.cushions.filter((c) => c === null).length;
    const angryCount = b.cushions.filter((c) => c && c.state === 'angry').length;
    const sleepRisk = b.cushions.reduce((s, c) => s + (c ? c.sleepTurns : 0), 0);
    // Penalize stranding high-remaining cats on cushions (helps LA3 avoid big appetite traps!)
    const strandedRemPenalty = b.cushions.reduce((s, c) => s + (c ? c.remaining * 12 : 0), 0);
    const dogPenalty = b.dog?.active ? -18 : 0;
    const lockedCount = b.trayColumns.flat().filter((c) => !c.unlocked).length;

    return (
      -remPulls * 18 +
      freeCushions * 95 -
      angryCount * 65 -
      sleepRisk * 14 -
      strandedRemPenalty -
      lockedCount * 15 +
      dogPenalty
    );
  }

  function searchBelief(b: SimBoard, depth: number): number {
    const st = evaluateBoardStatus(b);
    if (st === 'won') return 100000 + depth * 2000;
    // In deep masked belief, hitting full cushions is only a soft penalty (-400),
    // NOT -100000, so it never wipes out real Move-1 progress!
    if (st === 'lost') return -400 - countRemainingPulls(b.cells) * 18;
    const here = evalBelief(b);
    if (depth === 0) return here;

    const validCols = getValidFrontRowMoves(b);
    if (validCols.length === 0) return -400 - countRemainingPulls(b.cells) * 18;

    let bestNext = Number.NEGATIVE_INFINITY;
    for (const col of validCols) {
      const next = cloneSimBoard(b);
      const placed = placeTrayCatOnCushion(next, col, 0, false);
      if (!placed.ok) continue;
      resolveTurnSync(next, new Set(placed.placed.map((p) => p.cat.id)));
      const sc = searchBelief(next, depth - 1);
      if (sc > bestNext) bestNext = sc;
      if (bestNext >= 100000) break;
    }
    if (bestNext >= 90000) return bestNext;
    return here * 0.5 + bestNext * 0.5;
  }

  for (let t = 0; t < trials; t++) {
    const realSim = createSimBoard(level, level.defaultCushions);
    let finished = false;

    for (let guard = 0; guard < 160; guard++) {
      const status = evaluateBoardStatus(realSim);
      if (status === 'won') {
        wins++;
        finished = true;
        break;
      }
      if (status === 'lost') {
        losses++;
        if (realSim.cushions.some((c) => c === null)) deadlockWithEmptyCushions++;
        else fullCushionLosses++;
        finished = true;
        break;
      }

      const validCols = getValidFrontRowMoves(realSim);
      if (validCols.length === 0) {
        hangs++;
        finished = true;
        break;
      }

      // Plan 3 steps ahead STRICTLY on the masked screen-visible belief board!
      const belief = maskBoardForVisiblePlanning(realSim, visibleRows);
      let bestVal = Number.NEGATIVE_INFINITY;
      let tiedBestCols: number[] = [];

      for (const col of validCols) {
        const nextBelief = cloneSimBoard(belief);
        const placed = placeTrayCatOnCushion(nextBelief, col, 0, false);
        if (!placed.ok) continue;
        resolveTurnSync(nextBelief, new Set(placed.placed.map((p) => p.cat.id)));
        // Immediate 1-move defeat is still strictly avoided (-100000)!
        const immediateSt = evaluateBoardStatus(nextBelief);
        const val = immediateSt === 'lost' ? -100000 : searchBelief(nextBelief, 2);

        if (val > bestVal + 0.001) {
          bestVal = val;
          tiedBestCols = [col];
        } else if (Math.abs(val - bestVal) <= 0.001) {
          tiedBestCols.push(col);
        }
      }

      const chosenCol = tiedBestCols.length > 0 ? rng.pick(tiedBestCols) : validCols[0];
      const realPlaced = placeTrayCatOnCushion(realSim, chosenCol, 0, false);
      if (!realPlaced.ok) {
        hangs++;
        finished = true;
        break;
      }
      resolveTurnSync(realSim, new Set(realPlaced.placed.map((p) => p.cat.id)));
    }
    if (!finished) hangs++;
  }

  return {
    trials,
    wins,
    losses,
    deadlockWithEmptyCushions,
    fullCushionLosses,
    hangs,
    winRate: trials > 0 ? wins / trials : 0,
  };
}

/**
 * Single-run deterministic wrapper (calls visible-only 3-step lookahead).
 */
export function runLookaheadPlayer(level: LevelDefinition, maxDepth = 3): RulePlayerResult {
  const res = simulateVisibleLookahead3(level, 1, 0x243f6a88 + maxDepth);
  return {
    won: res.wins > 0,
    moves: 0,
    deadlockWithEmptyCushions: res.deadlockWithEmptyCushions > 0,
    hung: res.hangs > 0,
  };
}

/**
 * Pure uniform random player over legal front-row moves (0 props).
 */
export function simulateRandomPlay(
  level: LevelDefinition,
  trials = 100,
  seedOffset = 0x9e3779b9
): RandomSimResult {
  let wins = 0;
  let losses = 0;
  let deadlockWithEmptyCushions = 0;
  let fullCushionLosses = 0;
  let hangs = 0;

  const rng = new SeededRng((level.seed ^ seedOffset) >>> 0);

  for (let t = 0; t < trials; t++) {
    const sim = createSimBoard(level, level.defaultCushions);
    let finished = false;
    for (let guard = 0; guard < 160; guard++) {
      const status = evaluateBoardStatus(sim);
      if (status === 'won') {
        wins++;
        finished = true;
        break;
      }
      if (status === 'lost') {
        losses++;
        if (sim.cushions.some((c) => c === null)) deadlockWithEmptyCushions++;
        else fullCushionLosses++;
        finished = true;
        break;
      }

      const moves = getValidFrontRowMoves(sim);
      if (moves.length === 0) {
        hangs++;
        finished = true;
        break;
      }

      const pick = rng.pick(moves);
      const placed = placeTrayCatOnCushion(sim, pick, 0, false);
      resolveTurnSync(sim, new Set(placed.placed.map((p) => p.cat.id)));
    }
    if (!finished) hangs++;
  }

  return {
    trials,
    wins,
    losses,
    deadlockWithEmptyCushions,
    fullCushionLosses,
    hangs,
    winRate: trials > 0 ? wins / trials : 0,
  };
}

/**
 * Automated DFS puzzle solver with transposition table.
 * Verifies 100% no-prop solvability under level.defaultCushions.
 */
export function solveLevel(
  level: LevelDefinition,
  maxNodes = 12000,
  simTrials = 100
): SolverResult {
  const slots = level.defaultCushions ?? 3;
  const initialBoard = createSimBoard(level, slots);
  const visited = new Set<string>();
  let nodesExplored = 0;
  let foundMoves: number[] | null = null;
  let foundPeak: number = slots;

  function dfs(board: SimBoard, path: number[], peakCushions: number): boolean {
    if (nodesExplored >= maxNodes) return false;
    nodesExplored++;

    const status = evaluateBoardStatus(board);
    if (status === 'won') {
      foundMoves = [...path];
      foundPeak = peakCushions;
      return true;
    }
    if (status === 'lost') return false;

    const key = hashBoard(board);
    if (visited.has(key)) return false;
    visited.add(key);

    const validCols = getValidFrontRowMoves(board);
    if (validCols.length === 0) return false;

    const candidates: Array<{
      col: number;
      nextBoard: SimBoard;
      nextPeak: number;
      score: number;
    }> = [];

    for (const col of validCols) {
      const nextBoard = cloneSimBoard(board);
      const beforePulls = countRemainingPulls(nextBoard.cells);
      const beforeDog = Boolean(nextBoard.dog?.active);

      const res = placeTrayCatOnCushion(nextBoard, col, 0, false);
      if (!res.ok) continue;

      const placedIds = new Set(res.placed.map((p) => p.cat.id));
      const occupiedBeforeResolve = nextBoard.cushions.filter((c) => c !== null).length;
      const { pulls, newlyAngryIds } = resolveTurnSync(nextBoard, placedIds);
      const occupiedAfterResolve = nextBoard.cushions.filter((c) => c !== null).length;
      const nextPeak = Math.max(peakCushions, occupiedBeforeResolve, occupiedAfterResolve);

      const nextStatus = evaluateBoardStatus(nextBoard);
      if (nextStatus === 'lost') continue;

      const afterPulls = countRemainingPulls(nextBoard.cells);
      const dogClearedBonus = beforeDog && !nextBoard.dog?.active ? 90 : 0;
      const freedCushionsBonus = (slots - occupiedAfterResolve) * 26;
      const immediatePullBonus = pulls > 0 ? 22 + (beforePulls - afterPulls) * 5 : -24;
      const angryPenalty = newlyAngryIds.length * -42;
      const winBonus = nextStatus === 'won' ? 10000 : 0;

      let braveProgressBonus = 0;
      if (nextBoard.dog?.active) {
        const braveIdx = nextBoard.trayColumns[col].findIndex((c) => c.isBrave);
        if (braveIdx >= 0) braveProgressBonus = 24 - braveIdx * 4;
      }

      let wakePotential = 0;
      for (const c of nextBoard.cushions) {
        if (c && getPullableCellsForCat(nextBoard, c).length > 0) {
          wakePotential += 10;
        }
      }

      candidates.push({
        col,
        nextBoard,
        nextPeak,
        score:
          winBonus +
          dogClearedBonus +
          braveProgressBonus +
          freedCushionsBonus +
          immediatePullBonus +
          angryPenalty +
          wakePotential,
      });
    }

    candidates.sort((a, b) => b.score - a.score);

    for (const cand of candidates) {
      path.push(cand.col);
      if (dfs(cand.nextBoard, path, cand.nextPeak)) return true;
      path.pop();
    }
    return false;
  }

  const solvable = dfs(initialBoard, [], 0);
  const emptySim: RandomSimResult = {
    trials: 0,
    wins: 0,
    losses: 0,
    deadlockWithEmptyCushions: 0,
    fullCushionLosses: 0,
    hangs: 0,
    winRate: 0,
  };
  const sim = solvable && simTrials > 0 ? simulateRandomPlay(level, simTrials) : emptySim;
  const noisySmart = solvable && simTrials > 0 ? simulateNoisySmart(level, 30) : emptySim;
  const greedyRule = runRulePlayer(level, 'greedy');
  const smartRule = runRulePlayer(level, 'smart');
  const lookahead3 = runLookaheadPlayer(level, 3);

  const difficultyScore = Math.max(5, Math.min(100, Math.round((1 - noisySmart.winRate) * 100)));
  let difficultyTier: 1 | 2 | 3 | 4 | 5 = 1;
  if (noisySmart.winRate <= 0.25) difficultyTier = 5;
  else if (noisySmart.winRate <= 0.45) difficultyTier = 4;
  else if (noisySmart.winRate <= 0.65) difficultyTier = 3;
  else if (noisySmart.winRate <= 0.82) difficultyTier = 2;

  const resolvedMoves: number[] = foundMoves ?? [];
  const optimalMoves = resolvedMoves.length > 0 ? resolvedMoves.length : level.trayColumns.flat().length;

  return {
    solvable,
    solutionMoves: resolvedMoves,
    optimalMoves,
    minCushionsPeak: foundPeak,
    nodesExplored,
    sim,
    noisySmart,
    greedyRule,
    smartRule,
    lookahead3,
    difficultyScore,
    difficultyTier,
  };
}
