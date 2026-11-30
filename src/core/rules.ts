import type {
  CatEntity,
  CatSpec,
  DogHazard,
  GridCell,
  LevelDefinition,
  YarnColorId,
} from './types';

export interface SimBoard {
  rows: number;
  cols: number;
  cells: GridCell[];
  trayColumns: CatEntity[][];
  cushions: Array<CatEntity | null>;
  maxCushions: number;
  dog: DogHazard | null;
  isNight: boolean;
  strictKnots: boolean;
  sleepThreshold: number;
  angryDuration: number;
  bellFocus: { row: number; col: number } | null;
}

export function cloneCells(cells: GridCell[]): GridCell[] {
  return cells.map((c) => ({ ...c }));
}

export function cloneTray(tray: CatEntity[][]): CatEntity[][] {
  return tray.map((col) => col.map((cat) => ({ ...cat })));
}

export function cloneCushions(cushions: Array<CatEntity | null>): Array<CatEntity | null> {
  return cushions.map((c) => (c ? { ...c } : null));
}

export function cloneDog(dog: DogHazard | null | undefined): DogHazard | null {
  if (!dog) return null;
  return {
    id: dog.id,
    active: dog.active,
    cells: dog.cells.map((p) => ({ ...p })),
  };
}

export function createCatEntities(trayColumns: CatSpec[][]): CatEntity[][] {
  return trayColumns.map((col) =>
    col.map((spec) => ({
      ...spec,
      remaining: spec.capacity,
      unlocked: !spec.lockedByButtonId,
      state: 'tray' as const,
      pulledCount: 0,
      sleepTurns: 0,
      angryTurnsLeft: 0,
    }))
  );
}

/**
 * Picks a deterministic initial exposed edge stitch for the Night Mode starter bell lantern.
 */
export function getInitialBellFocus(level: LevelDefinition): { row: number; col: number } {
  const firstExposed = level.cells.find(
    (c) => c.kind === 'yarn' && isCellExposed(level.cells, level.rows, level.cols, c, level.dog ?? null)
  );
  if (firstExposed) {
    return { row: firstExposed.row, col: firstExposed.col };
  }
  return { row: Math.floor(level.rows / 2), col: Math.floor(level.cols / 2) };
}

export function syncBellFocus(board: SimBoard): void {
  if (!board.isNight) return;
  // ONLY true when the tray itself has no unlocked front-row cats (empty tray or button-locked tail),
  // NEVER when cushions are simply full!
  const trayBlockedOrEmpty = board.trayColumns.every((col) => col.length === 0 || !col[0].unlocked);
  board.bellFocus = resolveActiveBellFocus(
    board.cells,
    board.rows,
    board.cols,
    board.cushions,
    board.bellFocus,
    board.dog,
    trayBlockedOrEmpty
  );
}

export function createSimBoard(level: LevelDefinition, maxCushions?: number): SimBoard {
  const slots = maxCushions ?? level.defaultCushions ?? 3;
  const board: SimBoard = {
    rows: level.rows,
    cols: level.cols,
    cells: cloneCells(level.cells),
    trayColumns: createCatEntities(level.trayColumns),
    cushions: Array.from({ length: slots }, () => null),
    maxCushions: slots,
    dog: cloneDog(level.dog),
    isNight: level.isNight,
    strictKnots: level.strictKnots,
    sleepThreshold: level.sleepThreshold ?? (level.id >= 21 ? 2 : 3),
    angryDuration: level.angryDuration ?? (level.id >= 21 ? 2 : 1),
    bellFocus: getInitialBellFocus(level),
  };
  syncBellFocus(board);
  return board;
}

export function getCell(
  cells: GridCell[],
  rows: number,
  cols: number,
  r: number,
  c: number
): GridCell | null {
  if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
  return cells[r * cols + c] ?? null;
}

export function isPinnedByDog(dog: DogHazard | null, r: number, c: number): boolean {
  if (!dog || !dog.active) return false;
  return dog.cells.some((p) => p.row === r && p.col === c);
}

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/**
 * TRUE DARKNESS Night Mode bell illumination (shared between rules, solver, AND renderer!):
 * Single bell radius = 2.0 + 0.5 * occupiedCushions centered on active bellFocus.
 * NEVER floods the whole hoop (even when tray is empty!).
 * If the current lit circle has no remaining yarn cells inside it, automatically glides to the nearest remaining exposed yarn stitch.
 */
export function resolveActiveBellFocus(
  cells: GridCell[],
  rows: number,
  cols: number,
  cushions: Array<CatEntity | null>,
  bellFocus: { row: number; col: number } | null,
  dog: DogHazard | null,
  trayEmpty = false
): { row: number; col: number } {
  const occupiedCount = cushions.filter((c) => c !== null).length;
  const radius = 2.0 + 0.5 * occupiedCount;
  const curR = bellFocus?.row ?? Math.floor(rows / 2);
  const curC = bellFocus?.col ?? Math.floor(cols / 2);

  const exposed = getExposedCells(cells, rows, cols, dog);
  if (exposed.length === 0) return { row: curR, col: curC };

  // When tray is empty, prefer keeping the small bell spotlight on an exposed stitch matching an awake cushion cat!
  const awakeColors = new Set(
    cushions
      .filter((c): c is CatEntity => c !== null && c.remaining > 0 && c.state !== 'angry' && c.angryTurnsLeft === 0)
      .map((c) => c.color)
  );
  const targetPool =
    trayEmpty && awakeColors.size > 0
      ? exposed.filter((cell) => cell.color && awakeColors.has(cell.color))
      : exposed;
  const pool = targetPool.length > 0 ? targetPool : exposed;

  const hasTargetInCircle = pool.some(
    (cell) => Math.hypot(cell.row - curR, cell.col - curC) <= radius
  );
  if (hasTargetInCircle) {
    return { row: curR, col: curC };
  }

  // Current lit patch has no valid target -> bell softly drifts to the nearest valid exposed stitch (same small radius!)
  let nearest = pool[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const cell of pool) {
    const d = Math.hypot(cell.row - curR, cell.col - curC);
    if (d < bestDist) {
      bestDist = d;
      nearest = cell;
    }
  }
  return { row: nearest.row, col: nearest.col };
}

export function getNightBellLamps(
  rows: number,
  cols: number,
  cushions: Array<CatEntity | null>,
  bellFocus: { row: number; col: number } | null
): Array<{ row: number; col: number; radius: number }> {
  const occupiedCount = cushions.filter((c) => c !== null).length;
  const focusR = bellFocus?.row ?? Math.floor(rows / 2);
  const focusC = bellFocus?.col ?? Math.floor(cols / 2);
  const radius = 2.0 + 0.5 * occupiedCount;

  return [{ row: focusR, col: focusC, radius }];
}

export function isCellLitInNight(
  isNight: boolean,
  rows: number,
  cols: number,
  cushions: Array<CatEntity | null>,
  bellFocus: { row: number; col: number } | null,
  row: number,
  col: number
): boolean {
  if (!isNight) return true;
  const lamps = getNightBellLamps(rows, cols, cushions, bellFocus);
  for (const lamp of lamps) {
    if (Math.hypot(row - lamp.row, col - lamp.col) <= lamp.radius) {
      return true;
    }
  }
  return false;
}

/**
 * In Night Mode, a front-row cat (row === 0) faintly reveals its color once at least one
 * currently illuminated exposed stitch on the hoop matches its color!
 * (Back-row cats row >= 1 always remain hidden silhouettes.)
 */
export function getNightLitExposedColors(board: SimBoard): Set<YarnColorId> {
  const colors = new Set<YarnColorId>();
  const exposed = getExposedCells(board.cells, board.rows, board.cols, board.dog);
  for (const cell of exposed) {
    if (!cell.color) continue;
    if (
      !board.isNight ||
      isCellLitInNight(true, board.rows, board.cols, board.cushions, board.bellFocus, cell.row, cell.col)
    ) {
      colors.add(cell.color);
    }
  }
  return colors;
}

/**
 * In Night Mode, front-row cats (row === 0) faintly show their moonlit color so players
 * can reason without blind guessing, while ALL back-row cats (row >= 1) and all unlit
 * embroidery stitches remain completely hidden!
 */
export function isTrayCatColorVisible(board: SimBoard, row: number, _color: YarnColorId): boolean {
  if (!board.isNight) return true;
  return row === 0;
}

/**
 * A yarn cell is exposed if it has layers > 0, is not pinned by an active dog,
 * and at least one of its 4 orthogonal neighbors is outside the grid or empty.
 */
export function isCellExposed(
  cells: GridCell[],
  rows: number,
  cols: number,
  cell: GridCell,
  dog: DogHazard | null
): boolean {
  if (cell.kind !== 'yarn' || cell.layers <= 0) return false;
  if (isPinnedByDog(dog, cell.row, cell.col)) return false;

  for (const [dr, dc] of DIRS) {
    const nr = cell.row + dr;
    const nc = cell.col + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) return true;
    const neighbor = cells[nr * cols + nc];
    if (!neighbor || neighbor.kind === 'empty') return true;
  }
  return false;
}

export function getExposedCells(
  cells: GridCell[],
  rows: number,
  cols: number,
  dog: DogHazard | null,
  color?: YarnColorId
): GridCell[] {
  const result: GridCell[] = [];
  for (const cell of cells) {
    if (color && cell.color !== color) continue;
    if (isCellExposed(cells, rows, cols, cell, dog)) {
      result.push(cell);
    }
  }
  return result;
}

/**
 * PURE READ-ONLY QUERY (zero side effects!):
 * Returns exposed cells that a specific cat on a cushion is legally allowed to pull right now.
 * Never mutates board.bellFocus!
 */
export function getPullableCellsForCat(board: Readonly<SimBoard>, cat: Readonly<CatEntity>): GridCell[] {
  if (cat.remaining <= 0) return [];
  if (cat.state === 'angry' || cat.angryTurnsLeft > 0) return [];

  const exposed = getExposedCells(board.cells, board.rows, board.cols, board.dog, cat.color);
  return exposed.filter((cell) => {
    if (board.strictKnots && cell.layers >= 2 && cat.remaining < 2) {
      return false;
    }
    if (
      board.isNight &&
      !isCellLitInNight(
        true,
        board.rows,
        board.cols,
        board.cushions,
        board.bellFocus,
        cell.row,
        cell.col
      )
    ) {
      return false;
    }
    return true;
  });
}

export function hasAnyPullableCatOnCushions(board: SimBoard): boolean {
  for (const cat of board.cushions) {
    if (!cat || cat.remaining <= 0) continue;
    if (getPullableCellsForCat(board, cat).length > 0) return true;
  }
  return false;
}

export function countRemainingPulls(cells: GridCell[]): number {
  let total = 0;
  for (const cell of cells) {
    if (cell.kind === 'yarn' && cell.layers > 0) {
      total += cell.layers;
    }
  }
  return total;
}

export function findFreeCushionIndices(cushions: Array<CatEntity | null>): number[] {
  const res: number[] = [];
  for (let i = 0; i < cushions.length; i++) {
    if (cushions[i] === null) res.push(i);
  }
  return res;
}

export function findCatInTray(
  trayColumns: CatEntity[][],
  catId: string
): { col: number; row: number; cat: CatEntity } | null {
  for (let col = 0; col < trayColumns.length; col++) {
    for (let row = 0; row < trayColumns[col].length; row++) {
      if (trayColumns[col][row].id === catId) {
        return { col, row, cat: trayColumns[col][row] };
      }
    }
  }
  return null;
}

export type PickError =
  | 'invalid'
  | 'onlyFrontRow'
  | 'catLocked'
  | 'twinNotReady'
  | 'needTwoCushions'
  | 'noFreeCushion';

export function validatePickCat(
  trayColumns: CatEntity[][],
  cushions: Array<CatEntity | null>,
  colIndex: number,
  rowIndex: number,
  allowBackRow: boolean
): { ok: true; partnerPos?: { col: number; row: number } } | { ok: false; reason: PickError } {
  const col = trayColumns[colIndex];
  if (!col || rowIndex < 0 || rowIndex >= col.length) {
    return { ok: false, reason: 'invalid' };
  }
  if (!allowBackRow && rowIndex !== 0) {
    return { ok: false, reason: 'onlyFrontRow' };
  }
  const cat = col[rowIndex];
  if (!cat.unlocked) {
    return { ok: false, reason: 'catLocked' };
  }

  const freeSlots = findFreeCushionIndices(cushions);

  if (cat.twinPartnerId) {
    const partner = findCatInTray(trayColumns, cat.twinPartnerId);
    if (partner) {
      if (!allowBackRow && partner.row !== 0) {
        return { ok: false, reason: 'twinNotReady' };
      }
      if (!partner.cat.unlocked) {
        return { ok: false, reason: 'catLocked' };
      }
      if (freeSlots.length < 2) {
        return { ok: false, reason: 'needTwoCushions' };
      }
      return { ok: true, partnerPos: { col: partner.col, row: partner.row } };
    }
  }

  if (freeSlots.length < 1) {
    return { ok: false, reason: 'noFreeCushion' };
  }
  return { ok: true };
}

/**
 * Returns all legal front-row column moves (deduplicating twin pairs).
 */
export function getValidFrontRowMoves(board: SimBoard): number[] {
  const moves: number[] = [];
  const seenTwinPair = new Set<string>();

  for (let col = 0; col < board.trayColumns.length; col++) {
    if (board.trayColumns[col].length === 0) continue;
    const cat = board.trayColumns[col][0];
    if (cat.twinPartnerId) {
      const pairKey = [cat.id, cat.twinPartnerId].sort().join(':');
      if (seenTwinPair.has(pairKey)) continue;
      seenTwinPair.add(pairKey);
    }
    const check = validatePickCat(board.trayColumns, board.cushions, col, 0, false);
    if (check.ok) moves.push(col);
  }
  return moves;
}

/**
 * Checks sweater buttons: if a button has no remaining orthogonal yarn neighbors
 * (and isn't pinned by dog), it pops and unlocks matching tray cats!
 */
export function checkAndPopButtons(
  cells: GridCell[],
  rows: number,
  cols: number,
  trayColumns: CatEntity[][],
  dog: DogHazard | null
): Array<{ buttonId: string; row: number; col: number; unlockedCatIds: string[] }> {
  const popped: Array<{ buttonId: string; row: number; col: number; unlockedCatIds: string[] }> = [];

  for (const cell of cells) {
    if (cell.kind !== 'button' || !cell.buttonId) continue;
    if (isPinnedByDog(dog, cell.row, cell.col)) continue;

    let surroundedByYarn = false;
    for (const [dr, dc] of DIRS) {
      const n = getCell(cells, rows, cols, cell.row + dr, cell.col + dc);
      if (n && n.kind === 'yarn' && n.layers > 0) {
        surroundedByYarn = true;
        break;
      }
    }

    if (!surroundedByYarn) {
      const btnId = cell.buttonId;
      cell.kind = 'empty';
      cell.layers = 0;
      cell.buttonId = undefined;

      const unlockedCatIds: string[] = [];
      for (const col of trayColumns) {
        for (const cat of col) {
          if (cat.lockedByButtonId === btnId && !cat.unlocked) {
            cat.unlocked = true;
            unlockedCatIds.push(cat.id);
          }
        }
      }
      popped.push({ buttonId: btnId, row: cell.row, col: cell.col, unlockedCatIds });
    }
  }

  return popped;
}

export interface PullStepResult {
  cushionIndex: number;
  catId: string;
  color: YarnColorId;
  cellRow: number;
  cellCol: number;
  wasKnotted: boolean;
  cellCleared: boolean;
  catFinished: boolean;
  poppedButtons: Array<{ buttonId: string; row: number; col: number; unlockedCatIds: string[] }>;
}

/**
 * Finds and executes exactly ONE deterministic stitch pull from any eligible cat on cushions.
 */
export function executeSinglePullStep(board: SimBoard): PullStepResult | null {
  for (let i = 0; i < board.cushions.length; i++) {
    const cat = board.cushions[i];
    if (!cat || cat.remaining <= 0) continue;

    const pullable = getPullableCellsForCat(board, cat);
    if (pullable.length === 0) continue;

    let target = pullable[0];
    let bestScore = -1;
    for (const cell of pullable) {
      let score = cell.layers > 1 ? 3 : 0;
      for (const [dr, dc] of DIRS) {
        const n = getCell(board.cells, board.rows, board.cols, cell.row + dr, cell.col + dc);
        if (n && n.kind === 'button') score += 6;
      }
      if (score > bestScore) {
        bestScore = score;
        target = cell;
      }
    }

    const wasKnotted = target.layers > 1;
    target.layers -= 1;
    const cellCleared = target.layers <= 0;
    if (cellCleared) {
      target.kind = 'empty';
      target.layers = 0;
      target.color = undefined;
    }

    cat.remaining -= 1;
    cat.pulledCount += 1;
    cat.state = 'working';
    cat.sleepTurns = 0;
    board.bellFocus = { row: target.row, col: target.col };

    const catFinished = cat.remaining <= 0;
    if (catFinished) {
      cat.state = 'done';
      board.cushions[i] = null;
    }

    const poppedButtons = checkAndPopButtons(
      board.cells,
      board.rows,
      board.cols,
      board.trayColumns,
      board.dog
    );

    syncBellFocus(board);

    return {
      cushionIndex: i,
      catId: cat.id,
      color: cat.color,
      cellRow: target.row,
      cellCol: target.col,
      wasKnotted,
      cellCleared,
      catFinished,
      poppedButtons,
    };
  }

  return null;
}

/**
 * Places a tray cat (and its twin partner if applicable) onto cushion(s).
 */
export function placeTrayCatOnCushion(
  board: SimBoard,
  colIndex: number,
  rowIndex: number,
  allowBackRow: boolean
): {
  ok: boolean;
  reason?: PickError;
  placed: Array<{ cat: CatEntity; cushionIndex: number }>;
  dogScared: boolean;
} {
  const check = validatePickCat(board.trayColumns, board.cushions, colIndex, rowIndex, allowBackRow);
  if (!check.ok) {
    return { ok: false, reason: check.reason, placed: [], dogScared: false };
  }

  const freeSlots = findFreeCushionIndices(board.cushions);
  const placed: Array<{ cat: CatEntity; cushionIndex: number }> = [];
  let dogScared = false;

  if (check.partnerPos) {
    const p1 = { col: colIndex, row: rowIndex };
    const p2 = check.partnerPos;
    const cat1 = board.trayColumns[p1.col][p1.row];
    const cat2 = board.trayColumns[p2.col][p2.row];

    if (p1.col === p2.col) {
      const high = Math.max(p1.row, p2.row);
      const low = Math.min(p1.row, p2.row);
      board.trayColumns[p1.col].splice(high, 1);
      board.trayColumns[p1.col].splice(low, 1);
    } else {
      board.trayColumns[p1.col].splice(p1.row, 1);
      board.trayColumns[p2.col].splice(p2.row, 1);
    }

    cat1.cushionIndex = freeSlots[0];
    cat1.state = 'working';
    cat1.sleepTurns = 0;
    cat1.angryTurnsLeft = 0;
    board.cushions[freeSlots[0]] = cat1;
    placed.push({ cat: cat1, cushionIndex: freeSlots[0] });

    cat2.cushionIndex = freeSlots[1];
    cat2.state = 'working';
    cat2.sleepTurns = 0;
    cat2.angryTurnsLeft = 0;
    board.cushions[freeSlots[1]] = cat2;
    placed.push({ cat: cat2, cushionIndex: freeSlots[1] });
  } else {
    const [cat] = board.trayColumns[colIndex].splice(rowIndex, 1);
    cat.cushionIndex = freeSlots[0];
    cat.state = 'working';
    cat.sleepTurns = 0;
    cat.angryTurnsLeft = 0;
    board.cushions[freeSlots[0]] = cat;
    placed.push({ cat, cushionIndex: freeSlots[0] });
  }

  // Brave Cat scares away the Naughty Dog!
  if (board.dog && board.dog.active && placed.some((p) => p.cat.isBrave)) {
    board.dog.active = false;
    dogScared = true;
  }

  // Update Night Mode bell focus cleanly during state mutation (since occupiedCushions changed!)
  syncBellFocus(board);

  return { ok: true, placed, dogScared };
}

/**
 * Applies end-of-placement sleep/angry aging to cats remaining on cushions!
 * - Lv1-20: sleepThreshold=3, angryDuration=1
 * - Lv21-60: sleepThreshold=2, angryDuration=2
 */
export function finalizeTurnSleepStates(
  board: SimBoard,
  placedIds: ReadonlySet<string>,
  pulledCatIds: ReadonlySet<string>
): { newlyAngryIds: string[]; cooledDownIds: string[] } {
  const newlyAngryIds: string[] = [];
  const cooledDownIds: string[] = [];

  for (const cat of board.cushions) {
    if (!cat || cat.remaining <= 0) continue;

    if (cat.state === 'angry' || cat.angryTurnsLeft > 0) {
      cat.angryTurnsLeft = Math.max(0, cat.angryTurnsLeft - 1);
      if (cat.angryTurnsLeft === 0) {
        cat.state = 'sleeping';
        cat.sleepTurns = 0;
        cooledDownIds.push(cat.id);
      }
      continue;
    }

    if (pulledCatIds.has(cat.id)) {
      cat.sleepTurns = 0;
      cat.state = 'sleeping';
      continue;
    }

    if (placedIds.has(cat.id)) {
      cat.sleepTurns = 0;
      cat.state = 'sleeping';
      continue;
    }

    cat.sleepTurns += 1;
    if (cat.sleepTurns >= board.sleepThreshold) {
      cat.state = 'angry';
      cat.angryTurnsLeft = board.angryDuration;
      cat.sleepTurns = 0;
      newlyAngryIds.push(cat.id);
    } else {
      cat.state = 'sleeping';
    }
  }

  // If the tray itself has no unlocked front-row cats left (empty tray or only button-locked tail)
  // while empty cushions still exist, calm down remaining angry cats so they can finish!
  const trayBlockedOrEmpty = board.trayColumns.every((col) => col.length === 0 || !col[0].unlocked);
  if (trayBlockedOrEmpty && board.cushions.some((c) => c === null)) {
    for (const cat of board.cushions) {
      if (cat && cat.remaining > 0 && (cat.state === 'angry' || cat.angryTurnsLeft > 0)) {
        cat.angryTurnsLeft = 0;
        cat.state = 'sleeping';
        cat.sleepTurns = 0;
        if (!cooledDownIds.includes(cat.id)) cooledDownIds.push(cat.id);
      }
    }
  }

  // Sync Night Mode bell focus after turn sleep/angry updates
  syncBellFocus(board);

  return { newlyAngryIds, cooledDownIds };
}

/**
 * Resolves all immediate chain-reaction pulls on cushions synchronously,
 * applies sleeping/angry transitions, and restarts pulls if any cat cooled down
 * or was newly illuminated by bell focus drift!
 */
export function resolveTurnSync(
  board: SimBoard,
  placedIds: ReadonlySet<string>
): { pulls: number; newlyAngryIds: string[] } {
  let pulls = 0;
  const pulledIds = new Set<string>();

  // Phase 1: Pulls while angry cats stay locked for this placement turn
  while (true) {
    const step = executeSinglePullStep(board);
    if (!step) break;
    pulls++;
    pulledIds.add(step.catId);
  }

  // Phase 2: Age sleeping & angry cats at end of placement turn + sync bell focus
  const { newlyAngryIds } = finalizeTurnSleepStates(board, placedIds, pulledIds);

  // Phase 3: If any cat just finished angry cooldown or got illuminated by bell drift and can NOW pull,
  // restart the pull chain immediately without re-aging sleep turns!
  if (hasAnyPullableCatOnCushions(board)) {
    while (true) {
      const step = executeSinglePullStep(board);
      if (!step) break;
      pulls++;
    }
    for (const cat of board.cushions) {
      if (cat && cat.remaining > 0 && cat.state !== 'angry') {
        cat.state = 'sleeping';
      }
    }
    syncBellFocus(board);
  }

  return { pulls, newlyAngryIds };
}

/**
 * Evaluates win / loss / playing strictly!
 * - Won: 0 remaining pulls on the canvas.
 * - Playing: either a non-angry cushion cat can currently pull, OR at least 1 valid front-row move exists.
 * - Lost: IMMEDIATELY lost whenever no cushion cat can pull AND no legal front-row move exists.
 */
export function evaluateBoardStatus(board: SimBoard): 'playing' | 'won' | 'lost' {
  if (countRemainingPulls(board.cells) === 0) {
    return 'won';
  }

  if (hasAnyPullableCatOnCushions(board)) {
    return 'playing';
  }

  if (getValidFrontRowMoves(board).length > 0) {
    return 'playing';
  }

  return 'lost';
}
