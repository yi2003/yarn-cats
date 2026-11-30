import { ALL_YARN_COLORS } from './colors';
import { PIXEL_ART_TEMPLATES, type PixelArtTemplate } from './patterns';
import { hashStringToSeed, SeededRng } from './rng';
import {
  cloneCells,
  countRemainingPulls,
  getCell,
  getExposedCells,
  isCellExposed,
} from './rules';
import {
  runRulePlayer,
  simulateNoisyGreedy,
  simulateNoisySmart,
  simulateRandomPlay,
  simulateVisibleLookahead3,
  solveLevel,
} from './solver';
import type {
  CatSpec,
  DogHazard,
  GridCell,
  LevelDefinition,
  MechanicTag,
  YarnColorId,
} from './types';

export function getTargetColorCount(levelId: number): 3 | 4 | 5 | 6 {
  if (levelId <= 5) return 3;
  if (levelId <= 20) return 4;
  if (levelId <= 40) return 5;
  return 6;
}

/**
 * Smooth Cushion Progression (v5):
 * - Lv 1-10: 3 cushions
 * - Lv 11-17: 4 cushions (extended through Lv 17 for smoother ramp!)
 * - Lv 18-60: 3 cushions
 */
export function getDefaultCushions(levelId: number): 3 | 4 {
  if (levelId <= 10) return 3;
  if (levelId <= 17) return 4;
  return 3;
}

export function getSleepThreshold(levelId: number): 2 | 3 {
  return levelId >= 21 ? 2 : 3;
}

export function getAngryDuration(levelId: number): 1 | 2 {
  return levelId >= 21 ? 2 : 1;
}

export function getVisibleTrayRows(levelId: number): 2 | 4 {
  return levelId >= 31 ? 2 : 4;
}

export function getInterleaveIntensity(levelId: number): number {
  if (levelId <= 20) return 0.6;
  if (levelId <= 40) return 0.8;
  return 1.0;
}

export interface GenerationOptions {
  levelId: number;
  template: PixelArtTemplate;
  chapter: 1 | 2 | 3;
  mechanics: MechanicTag[];
  baseSeed: number;
  /** Require smart rule player to fail on this level (for Lv21+ >=30%, Lv41+ >=60%) */
  requireSmartRuleFail?: boolean;
  isDaily?: boolean;
  dailyDate?: string;
}

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

function pickPaletteColors(template: PixelArtTemplate, targetColors: number, rng: SeededRng): YarnColorId[] {
  const fromTpl = Array.from(new Set(Object.values(template.palette)));
  const pool = ALL_YARN_COLORS.filter((c) => !fromTpl.includes(c));
  rng.shuffle(pool);
  return [...fromTpl, ...pool].slice(0, targetColors);
}

/**
 * Builds a plump 11x11 or 12x12 embroidery medallion with:
 * - Exact `targetColors` distinct colors, every single color <= 35%
 * - >= 2 completely buried colors (0 stitches on Ring 0)
 * - TRAP COLORS on Ring 0 (Lv 11+): 2-3 exposed colors each have ONLY 2-3 stitches on Ring 0
 *   while their remaining 10+ stitches sit buried deep in Ring 2-3! That turns big (6-8) front-row
 *   cats of those colors into genuine appetite traps!
 */
function buildTrapLayeredCells(
  template: PixelArtTemplate,
  targetColors: number,
  levelId: number,
  rng: SeededRng
): {
  rows: number;
  cols: number;
  cells: GridCell[];
  exposedColors: YarnColorId[];
  trapColors: YarnColorId[];
  buriedColors: YarnColorId[];
  layerDepthMap: Map<string, number>;
} {
  const size = levelId >= 21 ? 12 : 11;
  const rows = size;
  const cols = size;
  const center = (size - 1) / 2;
  const radius = size === 12 ? 5.85 : 5.45;

  const colors = pickPaletteColors(template, targetColors, rng);

  // Determine how many colors are on Ring 0 vs completely buried (>= 2 buried ALWAYS!)
  let exposedCount = 1;
  if (targetColors === 3) exposedCount = 1; // 1 outer + 2 buried
  else if (targetColors === 4) exposedCount = 2; // 2 outer + 2 buried
  else if (targetColors === 5) exposedCount = 3; // 3 outer (2 traps + 1 main!) + 2 buried
  else exposedCount = 4; // 6 colors: 4 outer (2-3 traps + 1 main!) + 2 buried

  // Keep 3+ buried on half of 6-color levels for extra variety
  if (targetColors === 6 && levelId % 2 === 0) exposedCount = 3;

  const exposedColors = colors.slice(0, exposedCount);
  const buriedColors = colors.slice(exposedCount);

  // From Lv 6+ (when exposedCount >= 2): designate exposedColors[1..] as APPETITE TRAP COLORS
  // (only 2-3 stitches on Ring 0, rest buried in Ring 2-3!)
  const trapColors: YarnColorId[] =
    levelId >= 6 && exposedColors.length >= 2
      ? exposedColors.slice(1)
      : [];

  const cells: GridCell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dist = Math.hypot(r - center, c - center);
      if (dist <= radius) {
        cells.push({ row: r, col: c, kind: 'yarn', color: exposedColors[0], layers: 1 });
      } else {
        cells.push({ row: r, col: c, kind: 'empty', layers: 0 });
      }
    }
  }

  // Compute onion layer depths (depth 0 = outer exposed Ring 0!)
  const layerDepthMap = new Map<string, number>();
  const remaining = new Set<string>(
    cells.filter((c) => c.kind === 'yarn').map((c) => `${c.row},${c.col}`)
  );
  let depth = 0;
  while (remaining.size > 0) {
    const ring: string[] = [];
    for (const key of remaining) {
      const [r, c] = key.split(',').map(Number);
      let isEdge = false;
      for (const [dr, dc] of DIRS) {
        if (!remaining.has(`${r + dr},${c + dc}`)) {
          isEdge = true;
          break;
        }
      }
      if (isEdge) ring.push(key);
    }
    for (const k of ring) {
      layerDepthMap.set(k, depth);
      remaining.delete(k);
    }
    depth++;
  }

  // Paint Ring 0:
  // - Each trapColor gets EXACTLY 2 or 3 contiguous stitches on Ring 0!
  // - Main exposedColors[0] gets the remaining Ring 0 stitches (around 20-26 cells, always <= 32% of 97-112!)
  const ring0 = cells.filter((c) => c.kind === 'yarn' && layerDepthMap.get(`${c.row},${c.col}`) === 0);
  ring0.sort(
    (a, b) => Math.atan2(a.row - center, a.col - center) - Math.atan2(b.row - center, b.col - center)
  );
  const startIdx = rng.int(0, Math.max(1, ring0.length - 1));
  for (const c of ring0) c.color = exposedColors[0];

  if (trapColors.length > 0) {
    // Space trap patches evenly around Ring 0, each 2-3 stitches wide!
    const spacing = Math.floor(ring0.length / trapColors.length);
    for (let t = 0; t < trapColors.length; t++) {
      const patchLen = rng.int(2, 3);
      const basePos = (startIdx + t * spacing) % ring0.length;
      for (let k = 0; k < patchLen; k++) {
        ring0[(basePos + k) % ring0.length].color = trapColors[t];
      }
    }
  } else if (exposedColors.length >= 2) {
    // Lv 6-10 gentle split on Ring 0
    for (let i = 0; i < ring0.length; i++) {
      const idx = (i + startIdx) % ring0.length;
      const band = Math.floor((i * exposedColors.length) / ring0.length);
      ring0[idx].color = exposedColors[Math.min(exposedColors.length - 1, band)];
    }
  }

  // Paint Interior (depth >= 1):
  // - Map template silhouette into interior!
  // - Keep trapColors' remaining stitches mostly in depth >= 2 (deep inside, NOT right next to Ring 0!)
  //   so clicking a big trap cat on Turn 1 only gets those 2-3 Ring 0 stitches and gets STRANDED!
  const tplH = template.grid.length;
  const tplW = Math.max(...template.grid.map((l) => l.length));
  const offR = Math.floor((rows - tplH) / 2);
  const offC = Math.floor((cols - tplW) / 2);

  const interior = cells.filter(
    (c) => c.kind === 'yarn' && (layerDepthMap.get(`${c.row},${c.col}`) ?? 0) >= 1
  );
  const totalYarn = ring0.length + interior.length;
  const maxAllowedPerColor = Math.floor(totalYarn * 0.34);

  const interiorPalette = [...buriedColors, ...trapColors];
  const tplSymbols = Array.from(
    new Set(
      template.grid
        .join('')
        .split('')
        .filter((ch) => ch !== '.')
    )
  );
  const symToColor = new Map<string, YarnColorId>();
  tplSymbols.forEach((sym, i) => {
    symToColor.set(sym, interiorPalette[i % interiorPalette.length]);
  });

  for (const cell of interior) {
    const d = layerDepthMap.get(`${cell.row},${cell.col}`) ?? 1;
    const tr = cell.row - offR;
    const tc = cell.col - offC;
    const ch = tr >= 0 && tr < tplH && tc >= 0 && tc < tplW ? (template.grid[tr][tc] ?? '.') : '.';

    if (d === 1) {
      // If this Ring-1 cell sits right behind a Ring-0 trap patch, shield it with exposedColors[0]
      // so taking a Turn-1 trap cat does NOT accidentally unlock buried colors!
      let touchesTrapOnRing0 = false;
      if (trapColors.length > 0) {
        for (const [dr, dc] of DIRS) {
          const n = getCell(cells, rows, cols, cell.row + dr, cell.col + dc);
          if (
            n &&
            n.kind === 'yarn' &&
            (layerDepthMap.get(`${n.row},${n.col}`) ?? 1) === 0 &&
            n.color &&
            trapColors.includes(n.color)
          ) {
            touchesTrapOnRing0 = true;
            break;
          }
        }
      }
      cell.color = touchesTrapOnRing0
        ? exposedColors[0]
        : buriedColors[(cell.row + cell.col) % buriedColors.length];
    } else if (ch !== '.' && symToColor.has(ch)) {
      cell.color = symToColor.get(ch)!;
    } else {
      // Deep core (depth >= 2): distribute across trapColors + buriedColors!
      const pool = trapColors.length > 0 && d >= 2 ? [...trapColors, ...buriedColors] : buriedColors;
      cell.color = pool[(cell.row * 3 + cell.col + d) % pool.length];
    }
  }

  // Rebalance interior cells so EVERY color is >= 9 cells and NO color exceeds 34%!
  const countMap = () => {
    const m = new Map<YarnColorId, number>();
    for (const col of colors) m.set(col, 0);
    for (const cell of cells) {
      if (cell.kind === 'yarn' && cell.color) {
        m.set(cell.color, (m.get(cell.color) ?? 0) + 1);
      }
    }
    return m;
  };

  // Prefer editing depth >= 2 first so Ring 1 buffer & Ring 0 trap patches stay intact!
  const deepInterior = [...interior].sort(
    (a, b) => (layerDepthMap.get(`${b.row},${b.col}`) ?? 1) - (layerDepthMap.get(`${a.row},${a.col}`) ?? 1)
  );

  for (let iter = 0; iter < 160; iter++) {
    const counts = countMap();
    const over = colors.find((c) => (counts.get(c) ?? 0) > maxAllowedPerColor);
    const minColor = [...colors].sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0))[0];
    const minCount = counts.get(minColor) ?? 0;

    if (!over && minCount >= Math.max(9, Math.floor(totalYarn / (targetColors * 1.45)))) {
      break;
    }

    const donor = over ?? [...colors].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))[0];
    if (donor === minColor) break;

    let candidate = deepInterior.find((c) => {
      if (c.color !== donor) return false;
      // Don't put trapColors in Ring 1 adjacent to Ring 0 trap stitches if avoidable
      if (trapColors.includes(minColor) && (layerDepthMap.get(`${c.row},${c.col}`) ?? 1) === 1) {
        return false;
      }
      return true;
    });
    if (!candidate) {
      candidate = deepInterior.find((c) => c.color === donor);
    }
    if (!candidate) break;
    candidate.color = minColor;
  }

  return { rows, cols, cells, exposedColors, trapColors, buriedColors, layerDepthMap };
}

export interface CandidateTuning {
  decoyCount: 1 | 2;
  /** Number of front-row appetite-trap cats (capacity 6-8 on colors with only 2-3 edge stitches!) */
  frontTrapCats: number;
  /** Number of buried decoy cats placed at row 0 */
  frontRowDecoys: number;
  /** Extra buried-color cats riffled into the front half */
  buriedFrontMix: number;
  shufflePasses: number;
  targetCatCount: number;
}

export function buildCandidateLevel(
  opts: GenerationOptions,
  attemptSeed: number,
  tuning: CandidateTuning
): LevelDefinition | null {
  const rng = new SeededRng(attemptSeed);
  const targetColors = getTargetColorCount(opts.levelId);
  const defaultCushions = getDefaultCushions(opts.levelId);
  const sleepThreshold = getSleepThreshold(opts.levelId);
  const angryDuration = getAngryDuration(opts.levelId);
  const visibleTrayRows = getVisibleTrayRows(opts.levelId);
  const strictKnots = opts.levelId >= 21;
  const interleaveIntensity = getInterleaveIntensity(opts.levelId);

  const { rows, cols, cells, trapColors, layerDepthMap } = buildTrapLayeredCells(
    opts.template,
    targetColors,
    opts.levelId,
    rng
  );

  // 1. Place Sweater Button in Ring 1
  let buttonId: string | undefined;
  const buttonNeighborColors = new Set<YarnColorId>();
  if (opts.mechanics.includes('button')) {
    const ring1Candidates = cells.filter((c) => {
      if (c.kind !== 'yarn') return false;
      if ((layerDepthMap.get(`${c.row},${c.col}`) ?? 0) !== 1) return false;
      let yn = 0;
      for (const [dr, dc] of DIRS) {
        const n = getCell(cells, rows, cols, c.row + dr, c.col + dc);
        if (n && n.kind === 'yarn') yn++;
      }
      return yn === 4;
    });
    if (ring1Candidates.length > 0) {
      const chosen = rng.pick(ring1Candidates);
      buttonId = `btn_${opts.levelId}_1`;
      chosen.kind = 'button';
      chosen.buttonId = buttonId;
      chosen.buttonColor = chosen.color ?? 'gold';
      chosen.color = undefined;
      chosen.layers = 0;
      for (const [dr, dc] of DIRS) {
        const n = getCell(cells, rows, cols, chosen.row + dr, chosen.col + dc);
        if (n && n.kind === 'yarn' && n.color) buttonNeighborColors.add(n.color);
      }
    }
  }

  // 2. Apply Knotted Yarn evenly across colors (keep Ring 0 trap stitches single-layer so only 2-3 pulls are exposed!)
  if (opts.mechanics.includes('knotted')) {
    const yarnCells = cells.filter(
      (c) =>
        c.kind === 'yarn' &&
        !(
          trapColors.includes(c.color!) &&
          (layerDepthMap.get(`${c.row},${c.col}`) ?? 0) === 0
        )
    );
    const ratio = opts.chapter === 1 ? 0.14 : opts.chapter === 2 ? 0.18 : 0.2;
    const targetKnots = Math.max(3, Math.round(yarnCells.length * ratio));
    const byColor = new Map<YarnColorId, GridCell[]>();
    for (const c of yarnCells) {
      if (!c.color) continue;
      const arr = byColor.get(c.color) ?? [];
      arr.push(c);
      byColor.set(c.color, arr);
    }
    const colorList = Array.from(byColor.keys());
    colorList.forEach((col) => rng.shuffle(byColor.get(col)!));
    let placedKnots = 0;
    let round = 0;
    while (placedKnots < targetKnots && round < 10) {
      for (const col of colorList) {
        if (placedKnots >= targetKnots) break;
        const arr = byColor.get(col)!;
        if (round < arr.length) {
          arr[round].layers = 2;
          placedKnots++;
        }
      }
      round++;
    }
  }

  // Validate strict color cap <= 35% & >= 2 buried colors
  const yarnCellsNow = cells.filter((c) => c.kind === 'yarn' && c.color);
  const totalPullsNow = countRemainingPulls(cells);
  const colorCellCounts = new Map<YarnColorId, number>();
  const colorPullCounts = new Map<YarnColorId, number>();
  const exposedPullsByColor = new Map<YarnColorId, number>();

  for (const cell of yarnCellsNow) {
    const c = cell.color!;
    colorCellCounts.set(c, (colorCellCounts.get(c) ?? 0) + 1);
    colorPullCounts.set(c, (colorPullCounts.get(c) ?? 0) + cell.layers);
    if (isCellExposed(cells, rows, cols, cell, null)) {
      exposedPullsByColor.set(c, (exposedPullsByColor.get(c) ?? 0) + cell.layers);
    }
  }

  if (colorCellCounts.size !== targetColors) return null;
  for (const [col, cnt] of colorCellCounts) {
    if (cnt / yarnCellsNow.length > 0.35) return null;
    if ((colorPullCounts.get(col) ?? 0) / totalPullsNow > 0.35) return null;
  }
  const actualBuriedColors = Array.from(colorCellCounts.keys()).filter(
    (c) => (exposedPullsByColor.get(c) ?? 0) === 0
  );
  if (actualBuriedColors.length < 2) return null;

  // 3. Place Naughty Dog on a 2x2 interior patch
  let dog: DogHazard | undefined;
  if (opts.mechanics.includes('dog')) {
    const dogCandidates: Array<Array<{ row: number; col: number }>> = [];
    for (let r = 1; r < rows - 2; r++) {
      for (let c = 1; c < cols - 2; c++) {
        const block = [
          { row: r, col: c },
          { row: r, col: c + 1 },
          { row: r + 1, col: c },
          { row: r + 1, col: c + 1 },
        ];
        const hasBtn = block.some((p) => getCell(cells, rows, cols, p.row, p.col)?.kind === 'button');
        const allYarn = block.every((p) => getCell(cells, rows, cols, p.row, p.col)?.kind === 'yarn');
        if (!hasBtn && allYarn) dogCandidates.push(block);
      }
    }
    if (dogCandidates.length > 0) {
      dog = {
        id: `dog_${opts.levelId}`,
        cells: rng.pick(dogCandidates),
        active: true,
      };
    }
  }

  // 4. Reverse-peel the board to produce exact-sum cat specs!
  //    For trapColors, force their FIRST cat to have large appetite (6-8 capacity!)
  //    by peeling their 2-3 edge stitches + deep stitches together when available (or merging)!
  const simCells = cloneCells(cells);
  const simDog: DogHazard | null = dog ? { ...dog, active: false, cells: [...dog.cells] } : null;
  const orderedCats: Array<{ spec: CatSpec; stage: number; afterButton: boolean }> = [];

  let catCounter = 1;
  let buttonPoppedStage = -1;
  let stage = 0;
  const avgCap = Math.max(4, Math.min(8, Math.round(totalPullsNow / tuning.targetCatCount)));

  while (countRemainingPulls(simCells) > 0) {
    for (const c of simCells) {
      if (c.kind === 'button') {
        let hasYarnN = false;
        for (const [dr, dc] of DIRS) {
          const n = getCell(simCells, rows, cols, c.row + dr, c.col + dc);
          if (n && n.kind === 'yarn' && n.layers > 0) {
            hasYarnN = true;
            break;
          }
        }
        if (!hasYarnN) {
          c.kind = 'empty';
          c.buttonId = undefined;
          if (buttonPoppedStage === -1) buttonPoppedStage = stage;
        }
      }
    }

    const exposed = getExposedCells(simCells, rows, cols, simDog);
    if (exposed.length === 0) break;

    const byColor = new Map<YarnColorId, GridCell[]>();
    for (const c of exposed) {
      if (!c.color) continue;
      const arr = byColor.get(c.color) ?? [];
      arr.push(c);
      byColor.set(c.color, arr);
    }

    const colorKeys = Array.from(byColor.keys());
    colorKeys.sort((a, b) => (byColor.get(b)?.length ?? 0) - (byColor.get(a)?.length ?? 0));
    const chosenColor = rng.next() < 0.65 ? colorKeys[0] : rng.pick(colorKeys);

    const desiredCap = rng.int(Math.max(3, avgCap - 2), Math.min(9, avgCap + 2));
    let pulled = 0;

    while (pulled < desiredCap) {
      const expOfColor = getExposedCells(simCells, rows, cols, simDog, chosenColor);
      if (expOfColor.length === 0) break;
      const cell = expOfColor[0];
      if (strictKnots && cell.layers >= 2 && desiredCap - pulled === 1 && pulled >= 2) break;
      if (cell.layers >= 2) {
        cell.layers = 0;
        cell.kind = 'empty';
        cell.color = undefined;
        pulled += 2;
      } else {
        cell.layers = 0;
        cell.kind = 'empty';
        cell.color = undefined;
        pulled += 1;
      }
    }

    if (pulled > 0) {
      orderedCats.push({
        spec: {
          id: `cat_${opts.levelId}_${catCounter++}`,
          color: chosenColor,
          capacity: pulled,
        },
        stage,
        afterButton: buttonPoppedStage !== -1,
      });
      stage++;
    }
  }

  // Merge small chunks of trapColors so each trap color has at least ONE big 6-8 capacity cat!
  const cats: Array<{ spec: CatSpec; stage: number; afterButton: boolean }> = [];
  for (const item of orderedCats) {
    const prev = cats[cats.length - 1];
    if (
      prev &&
      prev.spec.color === item.spec.color &&
      prev.spec.capacity + item.spec.capacity <= 9 &&
      (prev.spec.capacity <= 3 || item.spec.capacity <= 2)
    ) {
      prev.spec.capacity += item.spec.capacity;
    } else {
      cats.push(item);
    }
  }

  // Ensure trapColors have enough big-appetite cats (capacity 6-8):
  // If only 1 trapColor exists (Lv 6-20, 4 colors), form TWO 6-8 cats so 2 front-row traps are available!
  // Lv 6 is a 1-trap transition; Lv 7+ still need two big trap cats when only 1 trapColor exists.
  const neededBigPerTrap = trapColors.length === 1 && opts.levelId >= 7 ? 2 : 1;
  for (const tc of trapColors) {
    let bigCount = cats.filter((c) => c.spec.color === tc && c.spec.capacity >= 6 && c.spec.capacity <= 9).length;
    let guard = 0;
    while (bigCount < neededBigPerTrap && guard++ < 4) {
      const smallIndices = cats
        .map((c, idx) => ({ idx, cap: c.spec.capacity }))
        .filter((x) => cats[x.idx].spec.color === tc && x.cap < 6);
      if (smallIndices.length >= 2) {
        const a = smallIndices[0];
        const b = smallIndices[1];
        const sum = a.cap + b.cap;
        if (sum >= 6 && sum <= 9) {
          cats[a.idx].spec.capacity = sum;
          cats.splice(b.idx, 1);
        } else if (sum > 9) {
          const targetBig = rng.int(6, 8);
          cats[a.idx].spec.capacity = targetBig;
          cats[b.idx].spec.capacity = sum - targetBig;
        } else {
          cats[a.idx].spec.capacity = sum;
          cats.splice(b.idx, 1);
        }
      } else {
        // Also try splitting a huge cat (>= 12) or rebalancing between a big cat (> 7) and a small cat
        const tcIndices = cats
          .map((c, idx) => ({ idx, cap: c.spec.capacity }))
          .filter((x) => cats[x.idx].spec.color === tc);
        if (tcIndices.length >= 2) {
          tcIndices.sort((x, y) => y.cap - x.cap);
          const hi = tcIndices[0];
          const lo = tcIndices[tcIndices.length - 1];
          const sum = hi.cap + lo.cap;
          if (sum >= 12) {
            cats[hi.idx].spec.capacity = Math.min(8, Math.floor(sum / 2));
            cats[lo.idx].spec.capacity = sum - cats[hi.idx].spec.capacity;
          } else {
            break;
          }
        } else {
          break;
        }
      }
      bigCount = cats.filter((c) => c.spec.color === tc && c.spec.capacity >= 6 && c.spec.capacity <= 9).length;
    }
  }

  const minCats = opts.levelId >= 21 ? 16 : 10;
  const maxCats = opts.levelId >= 21 ? 24 : 18;

  while (cats.length < minCats) {
    let bestIdx = -1;
    let bestCap = 0;
    for (let i = 0; i < cats.length; i++) {
      // Avoid splitting a 6-8 trap cat if we need it intact
      if (trapColors.includes(cats[i].spec.color) && cats[i].spec.capacity <= 8) continue;
      if (cats[i].spec.capacity >= 6 && cats[i].spec.capacity > bestCap) {
        bestCap = cats[i].spec.capacity;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) {
      // Fallback: allow splitting any >= 6
      bestIdx = cats.findIndex((c) => c.spec.capacity >= 6);
    }
    if (bestIdx === -1) break;
    const orig = cats[bestIdx];
    const halfA = Math.floor(orig.spec.capacity / 2);
    const halfB = orig.spec.capacity - halfA;
    orig.spec.capacity = halfA;
    cats.splice(bestIdx + 1, 0, {
      spec: {
        id: `cat_${opts.levelId}_${catCounter++}`,
        color: orig.spec.color,
        capacity: halfB,
      },
      stage: orig.stage,
      afterButton: orig.afterButton,
    });
  }

  while (cats.length > maxCats) {
    let merged = false;
    for (let i = 0; i < cats.length - 1; i++) {
      for (let j = i + 1; j < cats.length; j++) {
        if (
          cats[i].spec.color === cats[j].spec.color &&
          cats[i].spec.capacity + cats[j].spec.capacity <= 10
        ) {
          cats[i].spec.capacity += cats[j].spec.capacity;
          cats.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
    if (!merged) break;
  }

  if (opts.levelId >= 21 && (cats.length < 16 || cats.length > 24)) {
    return null;
  }

  // 5. Assign Button Lock (never lock a color needed for button neighbors!)
  let lockedCatId: string | undefined;
  if (buttonId) {
    const safePool = cats.filter((c) => c.afterButton && !buttonNeighborColors.has(c.spec.color));
    const fallbackPool = cats
      .slice(Math.floor(cats.length * 0.65))
      .filter((c) => !buttonNeighborColors.has(c.spec.color));
    const chosen =
      safePool.length > 0
        ? safePool[safePool.length - 1]
        : fallbackPool.length > 0
          ? fallbackPool[fallbackPool.length - 1]
          : cats[cats.length - 1];
    if (chosen) {
      chosen.spec.lockedByButtonId = buttonId;
      lockedCatId = chosen.spec.id;
    }
  }

  // 6. Pull out 2-3 APPETITE-TRAP CATS (visible exposed color with only 2-3 edge stitches, capacity 6-9!)
  //    Allow taking multiple big cats across trapColors so even 4-color levels (1 trapColor) get 2+ trap cats!
  const trapSpecs: CatSpec[] = [];
  if (tuning.frontTrapCats > 0 && trapColors.length > 0) {
    let round = 0;
    while (trapSpecs.length < tuning.frontTrapCats && round < 3) {
      for (const tc of trapColors) {
        if (trapSpecs.length >= tuning.frontTrapCats) break;
        const exposedOfTc = exposedPullsByColor.get(tc) ?? 0;
        if (exposedOfTc < 2 || exposedOfTc > 4) continue;
        const idx = cats.findIndex(
          (c) =>
            !c.spec.lockedByButtonId &&
            c.spec.color === tc &&
            c.spec.capacity >= 6 &&
            c.spec.capacity <= 9
        );
        if (idx !== -1) {
          cats[idx].spec.isTrap = true;
          trapSpecs.push(cats[idx].spec);
          cats.splice(idx, 1);
        }
      }
      round++;
    }
  }

  // 7. Pull out 1-2 Buried Decoy Cats
  const decoySpecs: CatSpec[] = [];
  const usedDecoyColors = new Set<YarnColorId>();
  for (let i = cats.length - 1; i >= 0 && decoySpecs.length < tuning.decoyCount; i--) {
    const c = cats[i].spec;
    if (c.lockedByButtonId) continue;
    if (!actualBuriedColors.includes(c.color)) continue;
    if (tuning.decoyCount === 2 && usedDecoyColors.has(c.color) && actualBuriedColors.length >= 2) {
      continue;
    }
    usedDecoyColors.add(c.color);
    c.isDecoy = true;
    decoySpecs.push(c);
    cats.splice(i, 1);
  }

  // 8. Overlapping 6-8 window shuffle with interleaveIntensity (0.6 / 0.8 / 1.0)
  const remainingSpecs = cats.map((c) => c.spec);
  const lockedSpec = lockedCatId
    ? remainingSpecs.splice(
        remainingSpecs.findIndex((s) => s.id === lockedCatId),
        1
      )[0]
    : undefined;

  if (tuning.buriedFrontMix > 0) {
    let moved = 0;
    for (
      let i = remainingSpecs.length - 1;
      i >= Math.floor(remainingSpecs.length * 0.3) && moved < tuning.buriedFrontMix;
      i--
    ) {
      if (actualBuriedColors.includes(remainingSpecs[i].color)) {
        const [item] = remainingSpecs.splice(i, 1);
        const dest = rng.int(0, Math.min(7, remainingSpecs.length));
        remainingSpecs.splice(dest, 0, item);
        moved++;
      }
    }
  }

  for (let pass = 0; pass < tuning.shufflePasses; pass++) {
    const winSize = rng.int(6, 8);
    const step = Math.max(3, Math.floor(winSize / 2));
    for (let i = 0; i < remainingSpecs.length; i += step) {
      const end = Math.min(remainingSpecs.length, i + winSize);
      const slice = remainingSpecs.slice(i, end);
      if (slice.length >= 2 && rng.next() < interleaveIntensity) {
        rng.shuffle(slice);
        for (let j = 0; j < slice.length; j++) {
          remainingSpecs[i + j] = slice[j];
        }
      }
    }
  }

  // 9. Deal into 4 columns
  const colCount = 4;
  const trayColumns: CatSpec[][] = Array.from({ length: colCount }, () => []);
  for (const spec of remainingSpecs) {
    const minLen = Math.min(...trayColumns.map((c) => c.length));
    const shortest = trayColumns
      .map((c, idx) => ({ idx, len: c.length }))
      .filter((x) => x.len <= minLen);
    trayColumns[rng.pick(shortest).idx].push(spec);
  }

  // Place APPETITE-TRAP CATS right into Row 0 of distinct columns!
  const colOrder = rng.shuffle([0, 1, 2, 3]);
  let usedFrontCols = 0;
  for (let i = 0; i < trapSpecs.length && usedFrontCols < 3; i++) {
    const colIdx = colOrder[usedFrontCols++];
    trayColumns[colIdx].splice(0, 0, trapSpecs[i]);
  }

  // Place Decoy Cats at row 0 (up to 4 columns when digging to row 1 is intended!) or row 1
  for (let i = 0; i < decoySpecs.length; i++) {
    if (i < tuning.frontRowDecoys && usedFrontCols < 4) {
      const colIdx = colOrder[usedFrontCols++];
      trayColumns[colIdx].splice(0, 0, decoySpecs[i]);
    } else {
      const colIdx = colOrder[(usedFrontCols + i) % colCount];
      trayColumns[colIdx].splice(Math.min(1, trayColumns[colIdx].length), 0, decoySpecs[i]);
    }
  }

  // Place locked cat at deepest bottom of shortest column
  if (lockedSpec) {
    let shortestCol = 0;
    for (let c = 1; c < colCount; c++) {
      if (trayColumns[c].length < trayColumns[shortestCol].length) shortestCol = c;
    }
    trayColumns[shortestCol].push(lockedSpec);
  }

  if (opts.levelId >= 21) {
    const maxDepth = Math.max(...trayColumns.map((c) => c.length));
    if (maxDepth < 4 || maxDepth > 6) return null;
  }

  // 10. Assign Twin Cats (adjacent columns, never locked, never bottom!
  //     On 3-cushion boards, prefer row 0 so twins are always accessible early and don't get orphaned!)
  if (opts.mechanics.includes('twins')) {
    const allowedRows = defaultCushions === 3 ? [0] : [0, 1];
    const pairCandidates: Array<{ c1: CatSpec; c2: CatSpec }> = [];
    for (let c = 0; c < colCount - 1; c++) {
      for (const r of allowedRows) {
        if (r >= trayColumns[c].length - 1 || r >= trayColumns[c + 1].length - 1) continue;
        const a = trayColumns[c][r];
        const b = trayColumns[c + 1][r];
        const frontBlocked =
          trayColumns[c].slice(0, r).some((x) => x.lockedByButtonId) ||
          trayColumns[c + 1].slice(0, r).some((x) => x.lockedByButtonId);
        if (
          a &&
          b &&
          !frontBlocked &&
          !a.lockedByButtonId &&
          !b.lockedByButtonId &&
          !a.twinPartnerId &&
          !b.twinPartnerId
        ) {
          pairCandidates.push({ c1: a, c2: b });
        }
      }
    }
    if (pairCandidates.length === 0) return null;
    const chosenPair = rng.pick(pairCandidates);
    chosenPair.c1.twinPartnerId = chosenPair.c2.id;
    chosenPair.c2.twinPartnerId = chosenPair.c1.id;
  }

  // 11. Assign Brave Cat at row >= 2 (NEVER row 0 or 1!)
  if (dog) {
    const backCandidates: CatSpec[] = [];
    for (let c = 0; c < colCount; c++) {
      for (let r = 2; r < trayColumns[c].length; r++) {
        const cat = trayColumns[c][r];
        if (!cat.lockedByButtonId && !cat.twinPartnerId) {
          backCandidates.push(cat);
        }
      }
    }
    if (backCandidates.length === 0) return null;
    const row2Pool = backCandidates.filter((cand) =>
      trayColumns.some((col) => col[2]?.id === cand.id)
    );
    const brave = row2Pool.length > 0 ? rng.pick(row2Pool) : rng.pick(backCandidates);
    brave.isBrave = true;
  }

  const activeMechanics: MechanicTag[] = [];
  if (cells.some((c) => c.kind === 'yarn' && c.layers > 1)) activeMechanics.push('knotted');
  if (cells.some((c) => c.kind === 'button')) activeMechanics.push('button');
  if (trayColumns.some((col) => col.some((c) => Boolean(c.twinPartnerId)))) activeMechanics.push('twins');
  if (dog) activeMechanics.push('dog');
  if (opts.mechanics.includes('night')) activeMechanics.push('night');

  const totalCats = trayColumns.flat().length;

  return {
    id: opts.levelId,
    chapter: opts.chapter,
    nameKey: opts.template.key,
    names: opts.template.names,
    rows,
    cols,
    defaultCushions,
    sleepThreshold,
    angryDuration,
    visibleTrayRows,
    strictKnots,
    cells,
    trayColumns,
    dog,
    isNight: opts.mechanics.includes('night'),
    mechanics: activeMechanics,
    difficultyScore: 50,
    difficultyTier: 3,
    totalPulls: totalPullsNow,
    solverMinCushions: defaultCushions,
    solverOptimalMoves: totalCats,
    // Star par standard = catCount + 2!
    parMoves: totalCats + 2,
    randomWinRate: 0.5,
    noisySmartWinRate: 0.5,
    greedyRuleWin: false,
    smartRuleWin: false,
    lookahead3Win: true,
    seed: attemptSeed,
    isDaily: opts.isDaily,
    dailyDate: opts.dailyDate,
  };
}

/**
 * Smooth multi-bot ensemble targets per band (v5):
 * - Lv 1-5: random capped at 0.75 (0.45-0.75)
 * - Lv 6-10: 1 trap cat each, random capped at 0.75 (0.40-0.75)
 * - Lv 11-17: 4 cushions, 2 trap cats, gentler Lv 16-17
 * - Lv 18-20: 3 cushions, moderate bridge (not too harsh)
 * - Lv 21-30: tougher; Lv 25, 29, 30 strictly defeat BOTH greedy & smart rule players
 * - Lv 31-40: tight ceiling (eliminates easy Lv 37)
 * - Lv 41-44: Night transition levels (gentler, visibleLA3 >= 50%)
 * - Lv 45-60: Night main levels (strictly screen-visible 3-step lookahead >= 30%, eliminates easy Lv 52 & 54)
 * - Daily Yarn: tight random band 0.10-0.35!
 */
export interface EnsembleTarget {
  minTraps: number;
  /** Maximum allowed win rate for the stochastic greedy player (0..1) */
  noisyGreedyMax: number;
  /** Tutorial levels (Lv 1-5): require greedy & smart rule players to win! */
  requireRulePlayersWin?: boolean;
  mustBeatSmart: boolean;
  minVisibleLA3Rate: number;
  noisyMin: number;
  noisyMax: number;
  randomMin: number;
  randomMax: number;
  /** Required Monte Carlo verification trials (400 for Lv1-5, Lv31-40, Daily, and tight floors) */
  verifyTrials: number;
}

export function getEnsembleTarget(levelId: number, requireSmartRuleFail = false, isDaily = false): EnsembleTarget {
  if (isDaily) {
    return {
      minTraps: 1,
      noisyGreedyMax: 0.85,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.55,
      noisyMin: 0.3,
      noisyMax: 0.72,
      randomMin: 0.125,
      randomMax: 0.335,
      verifyTrials: 400,
    };
  }
  if (levelId <= 5) {
    // Lv 1-5: Pure Tutorial Levels!
    // - 0 traps (traps start at Lv 6)
    // - Rule players MUST win (greedy & smart win, noisyGreedy ~90-100%)
    // - 400-trial uniform random >= 52% (comfortably >= 50% on independent audits!)
    return {
      minTraps: 0,
      noisyGreedyMax: 1.0,
      requireRulePlayersWin: true,
      mustBeatSmart: false,
      minVisibleLA3Rate: 1.0,
      noisyMin: 0.9,
      noisyMax: 1.0,
      randomMin: 0.52,
      randomMax: 0.78,
      verifyTrials: 400,
    };
  }
  if (levelId === 6) {
    // Lv 6 transition: exactly 1 trap cat, lands between tutorial (~65%) and Lv 7-10 (~28-38%).
    return {
      minTraps: 1,
      noisyGreedyMax: 0.92,
      requireRulePlayersWin: true,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.9,
      noisyMin: 0.7,
      noisyMax: 0.98,
      randomMin: 0.42,
      randomMax: 0.58,
      verifyTrials: 400,
    };
  }
  if (levelId <= 10) {
    return {
      minTraps: 2,
      noisyGreedyMax: 0.82,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.85,
      noisyMin: 0.52,
      noisyMax: 0.92,
      randomMin: 0.25,
      randomMax: 0.7,
      verifyTrials: 200,
    };
  }
  if (levelId === 12) {
    // Lv 12 was an 11-15 outlier (~47%); keep peers ~25-31%.
    return {
      minTraps: 2,
      noisyGreedyMax: 0.9,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.85,
      noisyMin: 0.52,
      noisyMax: 0.86,
      randomMin: 0.24,
      randomMax: 0.33,
      verifyTrials: 400,
    };
  }
  if (levelId <= 15) {
    return {
      minTraps: 2,
      noisyGreedyMax: 0.9,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.85,
      noisyMin: 0.52,
      noisyMax: 0.86,
      randomMin: 0.25,
      randomMax: 0.62,
      verifyTrials: 200,
    };
  }
  if (levelId <= 20) {
    return {
      minTraps: 2,
      noisyGreedyMax: levelId >= 18 ? 0.65 : 0.85,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.85,
      noisyMin: 0.42,
      noisyMax: 0.78,
      randomMin: 0.16,
      randomMax: 0.48,
      verifyTrials: 200,
    };
  }
  if (levelId === 23 || levelId === 28) {
    // Soften the too-hard twins outliers into the 10-16% peer band.
    return {
      minTraps: 2,
      noisyGreedyMax: 0.5,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.65,
      noisyMin: 0.12,
      noisyMax: 0.44,
      randomMin: 0.1,
      randomMax: 0.16,
      verifyTrials: 400,
    };
  }
  if (levelId <= 30) {
    const forceSmartFail = levelId === 25 || levelId === 29 || levelId === 30;
    return {
      minTraps: 2,
      noisyGreedyMax: 0.5,
      mustBeatSmart: forceSmartFail || requireSmartRuleFail,
      minVisibleLA3Rate: 0.65,
      noisyMin: 0.12,
      noisyMax: 0.44,
      randomMin: 0.04,
      randomMax: 0.24,
      verifyTrials: 240,
    };
  }
  if (levelId === 39 || levelId === 40) {
    // Tighten the too-loose end of 31-40 into ~15%.
    return {
      minTraps: 2,
      noisyGreedyMax: 0.5,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.6,
      noisyMin: 0.16,
      noisyMax: 0.48,
      randomMin: 0.12,
      randomMax: 0.165,
      verifyTrials: 400,
    };
  }
  if (levelId <= 40) {
    // Lv 31-40 tightened ceiling to 18% (0.095..0.18), noisyGreedy <= 50%, verified with 400 trials!
    return {
      minTraps: 2,
      noisyGreedyMax: 0.5,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.6,
      noisyMin: 0.16,
      noisyMax: 0.48,
      randomMin: 0.095,
      randomMax: 0.18,
      verifyTrials: 400,
    };
  }
  if (levelId <= 44) {
    return {
      minTraps: 1,
      noisyGreedyMax: 0.65,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.55,
      noisyMin: 0.18,
      noisyMax: 0.58,
      randomMin: 0.02,
      randomMax: 0.22,
      verifyTrials: 400,
    };
  }
  if (levelId === 50) {
    // Night floor: independent random >= 1.5%, keep visible LA3 winnable.
    return {
      minTraps: 1,
      noisyGreedyMax: 0.5,
      mustBeatSmart: false,
      minVisibleLA3Rate: 0.5,
      noisyMin: 0.16,
      noisyMax: 0.46,
      randomMin: 0.015,
      randomMax: 0.08,
      verifyTrials: 400,
    };
  }
  // Lv 45-60: Main Night levels — visible-only 3-step lookahead >= 50% (comfortably >= 45% on re-runs!), 400 trials!
  return {
    minTraps: 1,
    noisyGreedyMax: 0.5,
    mustBeatSmart: false,
    minVisibleLA3Rate: 0.5,
    noisyMin: 0.16,
    noisyMax: 0.46,
    randomMin: 0.015,
    randomMax: 0.15,
    verifyTrials: 400,
  };
}

export function generateVerifiedLevel(
  opts: GenerationOptions,
  verifyTrials = 140,
  maxAttempts = 1500
): LevelDefinition {
  const target = getEnsembleTarget(opts.levelId, opts.requireSmartRuleFail, opts.isDaily);

  const profiles: CandidateTuning[] =
    opts.levelId <= 5
      ? [
          { decoyCount: 1, frontTrapCats: 0, frontRowDecoys: 0, buriedFrontMix: 1, shufflePasses: 1, targetCatCount: 13 },
          { decoyCount: 1, frontTrapCats: 0, frontRowDecoys: 1, buriedFrontMix: 1, shufflePasses: 1, targetCatCount: 14 },
          { decoyCount: 2, frontTrapCats: 0, frontRowDecoys: 0, buriedFrontMix: 2, shufflePasses: 1, targetCatCount: 14 },
        ]
      : opts.levelId === 6
          ? [
              { decoyCount: 1, frontTrapCats: 1, frontRowDecoys: 1, buriedFrontMix: 2, shufflePasses: 2, targetCatCount: 14 },
              { decoyCount: 2, frontTrapCats: 1, frontRowDecoys: 1, buriedFrontMix: 2, shufflePasses: 2, targetCatCount: 15 },
              { decoyCount: 1, frontTrapCats: 1, frontRowDecoys: 0, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 14 },
            ]
          : opts.levelId <= 10
            ? [
                { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 15 },
                { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 2, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 15 },
                { decoyCount: 1, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 4, shufflePasses: 2, targetCatCount: 15 },
              ]
          : opts.levelId <= 17
            ? [
                { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 16 },
                { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 2, buriedFrontMix: 4, shufflePasses: 2, targetCatCount: 16 },
                { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 4, shufflePasses: 2, targetCatCount: 15 },
              ]
            : opts.levelId <= 20
              ? [
                  { decoyCount: 1, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 15 },
                  { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 16 },
                  { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 2, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 16 },
                ]
              : opts.levelId <= 30
                ? [
                    { decoyCount: 2, frontTrapCats: 3, frontRowDecoys: 1, buriedFrontMix: 6, shufflePasses: 3, targetCatCount: 20 },
                    { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 2, buriedFrontMix: 6, shufflePasses: 3, targetCatCount: 20 },
                    { decoyCount: 2, frontTrapCats: 3, frontRowDecoys: 1, buriedFrontMix: 5, shufflePasses: 3, targetCatCount: 21 },
                    { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 2, buriedFrontMix: 5, shufflePasses: 2, targetCatCount: 19 },
                  ]
                : opts.levelId <= 40
                  ? [
                      { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 4, shufflePasses: 2, targetCatCount: 19 },
                      { decoyCount: 1, frontTrapCats: 2, frontRowDecoys: 0, buriedFrontMix: 2, shufflePasses: 1, targetCatCount: 18 },
                      { decoyCount: 1, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 18 },
                      { decoyCount: 2, frontTrapCats: 2, frontRowDecoys: 1, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 19 },
                      { decoyCount: 2, frontTrapCats: 3, frontRowDecoys: 0, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 19 },
                      { decoyCount: 1, frontTrapCats: 2, frontRowDecoys: 0, buriedFrontMix: 3, shufflePasses: 2, targetCatCount: 17 },
                    ]
                  : opts.levelId <= 44
                    ? [
                        { decoyCount: 1, frontTrapCats: 1, frontRowDecoys: 0, buriedFrontMix: 1, shufflePasses: 1, targetCatCount: 18 },
                        { decoyCount: 1, frontTrapCats: 1, frontRowDecoys: 0, buriedFrontMix: 2, shufflePasses: 1, targetCatCount: 18 },
                        { decoyCount: 1, frontTrapCats: 2, frontRowDecoys: 0, buriedFrontMix: 1, shufflePasses: 1, targetCatCount: 18 },
                      ]
                    : [
                        { decoyCount: 1, frontTrapCats: 1, frontRowDecoys: 0, buriedFrontMix: 1, shufflePasses: 1, targetCatCount: 18 },
                        { decoyCount: 1, frontTrapCats: 2, frontRowDecoys: 0, buriedFrontMix: 1, shufflePasses: 2, targetCatCount: 19 },
                        { decoyCount: 1, frontTrapCats: 1, frontRowDecoys: 0, buriedFrontMix: 2, shufflePasses: 1, targetCatCount: 18 },
                        { decoyCount: 1, frontTrapCats: 2, frontRowDecoys: 0, buriedFrontMix: 1, shufflePasses: 1, targetCatCount: 18 },
                      ];

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const profile = profiles[attempt % profiles.length];
    const attemptSeed = (opts.baseSeed + attempt * 7919 + 97) >>> 0;
    const candidate = buildCandidateLevel(opts, attemptSeed, profile);
    if (!candidate) continue;

    const trapCount = candidate.trayColumns.flat().filter((c) => c.isTrap).length;
    if (trapCount < target.minTraps) continue;

    // 1. Deterministic rule-player checks
    const smart = runRulePlayer(candidate, 'smart');
    if (smart.hung || smart.deadlockWithEmptyCushions) continue;
    if (target.mustBeatSmart && smart.won) continue;
    if (target.requireRulePlayersWin) {
      const greedyCheck = runRulePlayer(candidate, 'greedy');
      if (!smart.won || !greedyCheck.won) continue;
    }

    // 2. Quick random screening
    const quickSim = simulateRandomPlay(candidate, 80);
    if (quickSim.hangs > 0 || quickSim.deadlockWithEmptyCushions > 0) continue;
    if (quickSim.winRate < target.randomMin - 0.04 || quickSim.winRate > target.randomMax + 0.05) continue;

    // 3. Stochastic Greedy Bot (40 trials!)
    const noisyGreedy = simulateNoisyGreedy(candidate, 40);
    if (noisyGreedy.hangs > 0 || noisyGreedy.deadlockWithEmptyCushions > 0) continue;
    if (noisyGreedy.winRate > target.noisyGreedyMax) continue;
    if (target.requireRulePlayersWin && noisyGreedy.winRate < 0.9) continue;

    // 4. Stochastic Smart Bot (30 trials)
    const noisy = simulateNoisySmart(candidate, 30);
    if (noisy.hangs > 0 || noisy.deadlockWithEmptyCushions > 0) continue;
    if (noisy.winRate < target.noisyMin || noisy.winRate > target.noisyMax) continue;

    // 5. Visible-Only 3-Step Lookahead Planner (30 trials on Night Levels for robust >= 0.45!)
    const laTrials = candidate.isNight ? 30 : 8;
    const la3 = simulateVisibleLookahead3(candidate, laTrials);
    if (la3.hangs > 0) continue;
    if (la3.winRate < target.minVisibleLA3Rate) continue;

    // 6. Full DFS solver check (100% no-prop solvable!)
    const solveRes = solveLevel(candidate, 12000, 0);
    if (!solveRes.solvable) continue;

    // 7. Full verification random playouts (400 trials on Lv1-5, Lv31-40, Lv41-60, and Daily!)
    const trials = Math.max(verifyTrials, target.verifyTrials);
    const fullSim = simulateRandomPlay(candidate, trials);
    if (fullSim.hangs > 0 || fullSim.deadlockWithEmptyCushions > 0) continue;
    if (fullSim.winRate < target.randomMin || fullSim.winRate > target.randomMax) continue;

    const greedy = runRulePlayer(candidate, 'greedy');
    const totalCats = candidate.trayColumns.flat().length;
    candidate.difficultyScore = Math.max(5, Math.min(100, Math.round((1 - noisy.winRate) * 100)));
    candidate.difficultyTier =
      noisy.winRate <= 0.25
        ? 5
        : noisy.winRate <= 0.45
          ? 4
          : noisy.winRate <= 0.65
            ? 3
            : noisy.winRate <= 0.82
              ? 2
              : 1;
    candidate.solverMinCushions = solveRes.minCushionsPeak;
    candidate.solverOptimalMoves = solveRes.optimalMoves;
    candidate.parMoves = totalCats + 2;
    candidate.randomWinRate = Number(fullSim.winRate.toFixed(4));
    candidate.noisySmartWinRate = Number(noisy.winRate.toFixed(4));
    candidate.noisyGreedyWinRate = Number(noisyGreedy.winRate.toFixed(4));
    candidate.greedyRuleWin = greedy.won;
    candidate.smartRuleWin = smart.won;
    candidate.lookahead3Win = la3.winRate >= target.minVisibleLA3Rate;
    candidate.visibleLookahead3Rate = Number(la3.winRate.toFixed(4));
    return candidate;
  }

  throw new Error(
    `Failed to generate v6 level ${opts.levelId} (${opts.template.key}) [ngMax=${target.noisyGreedyMax}, smartFail=${target.mustBeatSmart}]`
  );
}

export function getCampaignConfigForLevel(levelId: number): {
  chapter: 1 | 2 | 3;
  mechanics: MechanicTag[];
} {
  if (levelId <= 4) return { chapter: 1, mechanics: [] };
  if (levelId <= 12) return { chapter: 1, mechanics: ['knotted'] };
  if (levelId <= 20) {
    return { chapter: 1, mechanics: levelId % 2 === 0 ? ['button', 'knotted'] : ['button'] };
  }
  if (levelId <= 30) {
    const mechs: MechanicTag[] = ['twins'];
    if (levelId >= 24) mechs.push('knotted');
    if (levelId >= 28) mechs.push('button');
    return { chapter: 2, mechanics: mechs };
  }
  if (levelId <= 40) {
    const mechs: MechanicTag[] = ['dog'];
    if (levelId >= 33) mechs.push('knotted');
    if (levelId >= 36) mechs.push('twins');
    if (levelId >= 39) mechs.push('button');
    return { chapter: 2, mechanics: mechs };
  }
  if (levelId <= 50) {
    const mechs: MechanicTag[] = ['night'];
    if (levelId >= 43) mechs.push('knotted');
    if (levelId >= 46) mechs.push('button');
    if (levelId >= 49) mechs.push('twins');
    return { chapter: 3, mechanics: mechs };
  }
  const mixes: MechanicTag[][] = [
    ['night', 'dog', 'knotted'],
    ['twins', 'button', 'knotted'],
    ['night', 'twins', 'knotted'],
    ['dog', 'button', 'knotted'],
    ['night', 'dog', 'twins'],
    ['night', 'button', 'twins'],
    ['dog', 'twins', 'button'],
    ['night', 'dog', 'button', 'knotted'],
    ['night', 'twins', 'button', 'knotted'],
    ['night', 'dog', 'twins', 'button', 'knotted'],
  ];
  return { chapter: 3, mechanics: mixes[(levelId - 51) % mixes.length] };
}

export function generateAllCampaignLevels(): LevelDefinition[] {
  const levels: LevelDefinition[] = [];
  for (let i = 0; i < PIXEL_ART_TEMPLATES.length; i++) {
    const levelId = i + 1;
    const template = PIXEL_ART_TEMPLATES[i];
    const cfg = getCampaignConfigForLevel(levelId);

    // Enforce Smart Rule Player failure targets cleanly:
    // - Lv 21-40: at least 50% (10/20 >= 30%) require even the Smart Rule Player to fail!
    // - Lv 41-60: at least 80% (16/20 >= 60%) require even the Smart Rule Player to fail!
    const requireSmartRuleFail =
      (levelId >= 21 && levelId <= 40 && (levelId % 2 === 1 || levelId === 30)) ||
      (levelId >= 45 && levelId <= 60 && levelId % 5 !== 0);

    const level = generateVerifiedLevel({
      levelId,
      template,
      chapter: cfg.chapter,
      mechanics: cfg.mechanics,
      requireSmartRuleFail,
      baseSeed: hashStringToSeed(`yarn-cats-v5-level-${levelId}-${template.key}`),
    });
    levels.push(level);
  }
  return levels;
}

export function generateDailyLevel(dateStr: string): LevelDefinition {
  const seed = hashStringToSeed(`yarn-cats-v5-daily-${dateStr}`);
  const rng = new SeededRng(seed);
  const template = rng.pick(PIXEL_ART_TEMPLATES);

  const combos: MechanicTag[][] = [
    ['knotted', 'button'],
    ['twins', 'knotted'],
    ['dog', 'knotted'],
    ['night', 'knotted'],
    ['twins', 'button'],
    ['dog', 'twins'],
    ['night', 'button'],
  ];
  const mechanics = rng.pick(combos);

  // Daily generation with 400-trial random verification so 10%-35% band is rock-solid!
  return generateVerifiedLevel(
    {
      levelId: 25 + (seed % 15),
      template,
      chapter: template.chapter,
      mechanics,
      baseSeed: seed,
      isDaily: true,
      dailyDate: dateStr,
    },
    400,
    700
  );
}
