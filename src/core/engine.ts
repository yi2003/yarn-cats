import {
  checkAndPopButtons,
  cloneCells,
  cloneCushions,
  cloneDog,
  cloneTray,
  countRemainingPulls,
  createCatEntities,
  evaluateBoardStatus,
  executeSinglePullStep,
  finalizeTurnSleepStates,
  getExposedCells,
  getInitialBellFocus,
  hasAnyPullableCatOnCushions,
  isCellLitInNight,
  placeTrayCatOnCushion,
  syncBellFocus,
  type PickError,
  type SimBoard,
} from './rules';
import type {
  CatEntity,
  GameSnapshot,
  GameState,
  LevelDefinition,
  PropType,
  YarnColorId,
} from './types';

export type EngineEvent =
  | { type: 'stateChange' }
  | { type: 'catJump'; cats: Array<{ cat: CatEntity; cushionIndex: number; fromCol: number; fromRow: number }> }
  | {
      type: 'yarnPull';
      cushionIndex: number;
      color: YarnColorId;
      row: number;
      col: number;
      wasKnotted: boolean;
      cellCleared: boolean;
      catFinished: boolean;
      combo: number;
    }
  | { type: 'buttonPop'; row: number; col: number; unlockedCount: number }
  | { type: 'dogScare'; cells: Array<{ row: number; col: number }> }
  | { type: 'catAngry'; catIds: string[] }
  | { type: 'scissorsSnip'; cells: Array<{ row: number; col: number; color: YarnColorId }> }
  | { type: 'catnipAdd'; newCushionIndex: number }
  | { type: 'revive'; returnedCount: number }
  | { type: 'win' }
  | { type: 'lose' }
  | { type: 'toast'; key: string };

export class GameEngine {
  public state: GameState;
  private listeners = new Set<(ev: EngineEvent) => void>();
  private pullTimer: number | null = null;
  private pullCombo = 0;

  private pendingPlacedIds = new Set<string>();
  private pendingPulledIds = new Set<string>();
  private pendingIsPlacementTurn = false;

  constructor(level: LevelDefinition) {
    this.state = this.createInitialState(level);
  }

  public on(listener: (ev: EngineEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(ev: EngineEvent): void {
    for (const l of this.listeners) {
      l(ev);
    }
  }

  public destroy(): void {
    this.stopPullLoop();
    this.listeners.clear();
  }

  public loadLevel(level: LevelDefinition): void {
    this.stopPullLoop();
    this.pullCombo = 0;
    this.pendingPlacedIds.clear();
    this.pendingPulledIds.clear();
    this.pendingIsPlacementTurn = false;
    this.state = this.createInitialState(level);
    this.emit({ type: 'stateChange' });
  }

  private createInitialState(level: LevelDefinition): GameState {
    const slots = level.defaultCushions ?? 3;
    return {
      level,
      cells: cloneCells(level.cells),
      trayColumns: createCatEntities(level.trayColumns),
      cushions: Array.from({ length: slots }, () => null),
      maxCushions: slots,
      dog: cloneDog(level.dog),
      status: 'playing',
      activePropMode: null,
      propsUsed: 0,
      catnipUsed: false,
      revivedUsed: false,
      movesCount: 0,
      totalPullsDone: 0,
      undoStack: [],
      bellFocus: getInitialBellFocus(level),
    };
  }

  private createSnapshot(): GameSnapshot {
    return {
      cells: cloneCells(this.state.cells),
      trayColumns: cloneTray(this.state.trayColumns),
      cushions: cloneCushions(this.state.cushions),
      maxCushions: this.state.maxCushions,
      dog: cloneDog(this.state.dog),
      propsUsed: this.state.propsUsed,
      catnipUsed: this.state.catnipUsed,
      movesCount: this.state.movesCount,
      totalPullsDone: this.state.totalPullsDone,
      bellFocus: this.state.bellFocus ? { ...this.state.bellFocus } : null,
    };
  }

  public asSimBoard(): SimBoard {
    return {
      rows: this.state.level.rows,
      cols: this.state.level.cols,
      cells: this.state.cells,
      trayColumns: this.state.trayColumns,
      cushions: this.state.cushions,
      maxCushions: this.state.maxCushions,
      dog: this.state.dog,
      isNight: this.state.level.isNight,
      strictKnots: this.state.level.strictKnots,
      sleepThreshold: this.state.level.sleepThreshold ?? (this.state.level.id >= 21 ? 2 : 3),
      angryDuration: this.state.level.angryDuration ?? (this.state.level.id >= 21 ? 2 : 1),
      bellFocus: this.state.bellFocus,
    };
  }

  public isAnimatingPulls(): boolean {
    return this.pullTimer !== null;
  }

  public getRemainingPulls(): number {
    return countRemainingPulls(this.state.cells);
  }

  /**
   * PURE READ-ONLY QUERY (zero side effects!):
   * Reads illumination directly from current state.bellFocus without mutating state.
   */
  public isCellLit(row: number, col: number): boolean {
    return isCellLitInNight(
      this.state.level.isNight,
      this.state.level.rows,
      this.state.level.cols,
      this.state.cushions,
      this.state.bellFocus,
      row,
      col
    );
  }

  public tapTrayCat(
    colIndex: number,
    rowIndex: number,
    consumeProp?: (prop: PropType) => boolean
  ): boolean {
    if (this.state.status !== 'playing') return false;
    if (this.pullTimer !== null) return false;

    const usingWand = this.state.activePropMode === 'wand';
    const snapshot = this.createSnapshot();
    const dogCellsBefore = this.state.dog?.active ? [...this.state.dog.cells] : [];

    const board = this.asSimBoard();
    const res = placeTrayCatOnCushion(board, colIndex, rowIndex, usingWand);

    if (!res.ok) {
      this.emitPickErrorToast(res.reason);
      return false;
    }
    this.state.bellFocus = board.bellFocus;

    if (usingWand) {
      if (consumeProp && !consumeProp('wand')) {
        this.restoreSnapshot(snapshot);
        return false;
      }
      this.state.propsUsed += 1;
      this.state.activePropMode = null;
    }

    this.state.undoStack.push(snapshot);
    if (this.state.undoStack.length > 25) this.state.undoStack.shift();
    this.state.movesCount += 1;

    this.pendingPlacedIds = new Set(res.placed.map((p) => p.cat.id));
    this.pendingPulledIds = new Set<string>();
    this.pendingIsPlacementTurn = true;

    this.emit({
      type: 'catJump',
      cats: res.placed.map((p) => ({
        cat: p.cat,
        cushionIndex: p.cushionIndex,
        fromCol: colIndex,
        fromRow: rowIndex,
      })),
    });

    if (res.dogScared) {
      this.emit({ type: 'dogScare', cells: dogCellsBefore });
      this.emit({ type: 'toast', key: 'dogScared' });
    }

    this.emit({ type: 'stateChange' });
    this.startPullLoop();
    return true;
  }

  private emitPickErrorToast(reason?: PickError): void {
    if (!reason || reason === 'invalid') return;
    this.emit({ type: 'toast', key: reason });
  }

  public useCatnip(consumeProp: (prop: PropType) => boolean): boolean {
    if (this.state.status !== 'playing') return false;
    if (this.state.catnipUsed) {
      this.emit({ type: 'toast', key: 'catnipUsed' });
      return false;
    }
    if (!consumeProp('catnip')) {
      this.emit({ type: 'toast', key: 'emptyProp' });
      return false;
    }

    const snapshot = this.createSnapshot();
    this.state.undoStack.push(snapshot);

    this.state.catnipUsed = true;
    this.state.maxCushions = this.state.level.defaultCushions + 1;
    this.state.cushions.push(null);
    this.state.propsUsed += 1;
    this.state.activePropMode = null;

    const boardAfterSnip = this.asSimBoard();
    syncBellFocus(boardAfterSnip);
    this.state.bellFocus = boardAfterSnip.bellFocus;

    this.emit({ type: 'catnipAdd', newCushionIndex: this.state.cushions.length - 1 });
    this.emit({ type: 'stateChange' });
    return true;
  }

  public togglePropMode(mode: 'wand' | 'scissors', hasStock: boolean): void {
    if (this.state.status !== 'playing') return;
    if (this.state.activePropMode === mode) {
      this.state.activePropMode = null;
      this.emit({ type: 'stateChange' });
      return;
    }
    if (!hasStock) {
      this.emit({ type: 'toast', key: 'emptyProp' });
      return;
    }
    this.state.activePropMode = mode;
    this.emit({ type: 'stateChange' });
  }

  public cancelPropMode(): void {
    if (this.state.activePropMode !== null) {
      this.state.activePropMode = null;
      this.emit({ type: 'stateChange' });
    }
  }

  public tapCanvasCell(
    row: number,
    col: number,
    consumeProp: (prop: PropType) => boolean
  ): boolean {
    if (this.state.status !== 'playing') return false;
    if (this.pullTimer !== null) return false;
    if (this.state.activePropMode !== 'scissors') return false;

    const exposed = getExposedCells(
      this.state.cells,
      this.state.level.rows,
      this.state.level.cols,
      this.state.dog
    );
    if (exposed.length === 0) return false;

    const sorted = [...exposed].sort(
      (a, b) => Math.hypot(a.row - row, a.col - col) - Math.hypot(b.row - row, b.col - col)
    );
    if (Math.hypot(sorted[0].row - row, sorted[0].col - col) > 2.5) {
      return false;
    }

    if (!consumeProp('scissors')) {
      this.emit({ type: 'toast', key: 'emptyProp' });
      return false;
    }

    const snapshot = this.createSnapshot();
    this.state.undoStack.push(snapshot);

    const snipped: Array<{ row: number; col: number; color: YarnColorId }> = [];
    for (let step = 0; step < 3; step++) {
      const currExposed = getExposedCells(
        this.state.cells,
        this.state.level.rows,
        this.state.level.cols,
        this.state.dog
      );
      if (currExposed.length === 0) break;
      currExposed.sort(
        (a, b) => Math.hypot(a.row - row, a.col - col) - Math.hypot(b.row - row, b.col - col)
      );
      const target = currExposed[0];
      const color = target.color ?? 'orange';
      target.layers -= 1;
      if (target.layers <= 0) {
        target.kind = 'empty';
        target.layers = 0;
        target.color = undefined;
      }
      this.state.totalPullsDone += 1;
      snipped.push({ row: target.row, col: target.col, color });
    }

    const popped = checkAndPopButtons(
      this.state.cells,
      this.state.level.rows,
      this.state.level.cols,
      this.state.trayColumns,
      this.state.dog
    );
    for (const b of popped) {
      this.emit({ type: 'buttonPop', row: b.row, col: b.col, unlockedCount: b.unlockedCatIds.length });
      this.emit({ type: 'toast', key: 'buttonPopped' });
    }

    this.state.propsUsed += 1;
    this.state.activePropMode = null;

    const boardAfterSnip = this.asSimBoard();
    syncBellFocus(boardAfterSnip);
    this.state.bellFocus = boardAfterSnip.bellFocus;

    this.pendingPlacedIds.clear();
    this.pendingPulledIds.clear();
    this.pendingIsPlacementTurn = false;

    this.emit({ type: 'scissorsSnip', cells: snipped });
    this.emit({ type: 'stateChange' });
    this.startPullLoop();
    return true;
  }

  public useUndo(consumeProp: (prop: PropType) => boolean): boolean {
    if (this.state.status !== 'playing') return false;
    if (this.state.undoStack.length === 0) {
      this.emit({ type: 'toast', key: 'cantUndo' });
      return false;
    }
    if (!consumeProp('undo')) {
      this.emit({ type: 'toast', key: 'emptyProp' });
      return false;
    }

    this.stopPullLoop();
    const nextPropsUsed = this.state.propsUsed + 1;
    const prevMoves = this.state.movesCount;
    const snap = this.state.undoStack.pop()!;
    this.restoreSnapshot(snap);
    this.state.propsUsed = nextPropsUsed;
    this.state.movesCount = prevMoves;
    this.state.activePropMode = null;
    this.emit({ type: 'stateChange' });
    return true;
  }

  private restoreSnapshot(snap: GameSnapshot): void {
    this.state.cells = cloneCells(snap.cells);
    this.state.trayColumns = cloneTray(snap.trayColumns);
    this.state.cushions = cloneCushions(snap.cushions);
    this.state.maxCushions = snap.maxCushions;
    this.state.dog = cloneDog(snap.dog);
    this.state.propsUsed = snap.propsUsed;
    this.state.catnipUsed = snap.catnipUsed;
    this.state.movesCount = snap.movesCount;
    this.state.totalPullsDone = snap.totalPullsDone;
    this.state.bellFocus = snap.bellFocus ? { ...snap.bellFocus } : null;
    this.state.status = 'playing';
  }

  public reviveAfterLose(): boolean {
    if (this.state.status !== 'lost' || this.state.revivedUsed) return false;

    this.state.revivedUsed = true;
    this.state.status = 'playing';
    let returned = 0;

    for (let i = this.state.cushions.length - 1; i >= 0 && returned < 2; i--) {
      const cat = this.state.cushions[i];
      if (!cat) continue;
      this.state.cushions[i] = null;
      cat.state = 'tray';
      cat.cushionIndex = undefined;
      cat.sleepTurns = 0;
      cat.angryTurnsLeft = 0;
      cat.twinPartnerId = undefined;

      let bestCol = 0;
      for (let c = 1; c < this.state.trayColumns.length; c++) {
        if (this.state.trayColumns[c].length < this.state.trayColumns[bestCol].length) {
          bestCol = c;
        }
      }
      this.state.trayColumns[bestCol].unshift(cat);
      returned++;
    }

    const boardAfterRevive = this.asSimBoard();
    syncBellFocus(boardAfterRevive);
    this.state.bellFocus = boardAfterRevive.bellFocus;

    this.emit({ type: 'revive', returnedCount: returned });
    this.emit({ type: 'stateChange' });
    return true;
  }

  private startPullLoop(): void {
    if (this.pullTimer !== null) return;
    this.pullCombo = 0;

    const tick = () => {
      const board = this.asSimBoard();
      const step = executeSinglePullStep(board);

      if (step) {
        this.pullCombo++;
        this.state.totalPullsDone += 1;
        this.state.bellFocus = board.bellFocus;
        this.pendingPulledIds.add(step.catId);

        this.emit({
          type: 'yarnPull',
          cushionIndex: step.cushionIndex,
          color: step.color,
          row: step.cellRow,
          col: step.cellCol,
          wasKnotted: step.wasKnotted,
          cellCleared: step.cellCleared,
          catFinished: step.catFinished,
          combo: this.pullCombo,
        });

        for (const b of step.poppedButtons) {
          this.emit({
            type: 'buttonPop',
            row: b.row,
            col: b.col,
            unlockedCount: b.unlockedCatIds.length,
          });
          this.emit({ type: 'toast', key: 'buttonPopped' });
        }

        this.emit({ type: 'stateChange' });

        if (countRemainingPulls(this.state.cells) === 0) {
          this.stopPullLoop();
          this.finishWin();
          return;
        }

        const delay = Math.max(72, 118 - this.pullCombo * 5);
        this.pullTimer = window.setTimeout(tick, delay);
      } else {
        this.stopPullLoop();

        let shouldRestartAfterCooldown = false;

        if (this.pendingIsPlacementTurn) {
          const finBoard = this.asSimBoard();
          const { newlyAngryIds, cooledDownIds } = finalizeTurnSleepStates(
            finBoard,
            this.pendingPlacedIds,
            this.pendingPulledIds
          );
          this.state.bellFocus = finBoard.bellFocus;
          if (newlyAngryIds.length > 0) {
            // Each angry cat adds frustration penalty moves toward parMoves!
            this.state.movesCount += newlyAngryIds.length * this.state.level.angryDuration;
            this.emit({ type: 'catAngry', catIds: newlyAngryIds });
            this.emit({ type: 'toast', key: 'catAngry' });
          }
          this.pendingIsPlacementTurn = false;

          // Restart pull loop if any cat finished angry cooldown OR got illuminated by bell drift!
          if (hasAnyPullableCatOnCushions(this.asSimBoard())) {
            shouldRestartAfterCooldown = true;
          }
        } else {
          for (const cat of this.state.cushions) {
            if (cat && cat.remaining > 0 && cat.state !== 'angry') {
              cat.state = 'sleeping';
            }
          }
        }

        if (shouldRestartAfterCooldown) {
          this.emit({ type: 'stateChange' });
          this.startPullLoop();
          return;
        }

        const status = evaluateBoardStatus(this.asSimBoard());
        if (status === 'won') {
          this.finishWin();
        } else if (status === 'lost') {
          this.state.status = 'lost';
          this.emit({ type: 'stateChange' });
          this.emit({ type: 'lose' });
        } else {
          this.emit({ type: 'stateChange' });
        }
      }
    };

    this.pullTimer = window.setTimeout(tick, 88);
  }

  private finishWin(): void {
    this.state.status = 'won';
    for (let i = 0; i < this.state.cushions.length; i++) {
      this.state.cushions[i] = null;
    }
    this.emit({ type: 'stateChange' });
    this.emit({ type: 'win' });
  }

  private stopPullLoop(): void {
    if (this.pullTimer !== null) {
      window.clearTimeout(this.pullTimer);
      this.pullTimer = null;
    }
  }
}
