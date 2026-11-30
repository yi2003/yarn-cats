export type YarnColorId =
  | 'orange'
  | 'cream'
  | 'blue'
  | 'pink'
  | 'gold'
  | 'lavender'
  | 'sage'
  | 'berry';

export type Language = 'zh' | 'en' | 'ja';

export type CellKind = 'empty' | 'yarn' | 'button';

export interface GridCell {
  row: number;
  col: number;
  kind: CellKind;
  color?: YarnColorId;
  /** 1 = normal stitch, 2 = knotted yarn (requires 2 pulls; on Lv21+ requires cat remaining >= 2) */
  layers: number;
  /** For sweater button cells: links to locked cat IDs in tray */
  buttonId?: string;
  /** Button color for visual flair */
  buttonColor?: YarnColorId;
}

export interface DogHazard {
  id: string;
  /** Grid cells pinned by the dog */
  cells: Array<{ row: number; col: number }>;
  active: boolean;
}

export interface CatSpec {
  id: string;
  color: YarnColorId;
  capacity: number;
  /** Unlocked once linked sweater button pops */
  lockedByButtonId?: string;
  /** Twin partner cat id (must jump together when both are at front row) */
  twinPartnerId?: string;
  /** Brave cat scares away the naughty dog upon jumping to cushion */
  isBrave?: boolean;
  /** Buried decoy cat placed near front row */
  isDecoy?: boolean;
  /** Appetite-trap cat: color is exposed (2-3 stitches), but capacity is large (6-8) */
  isTrap?: boolean;
}

export interface CatEntity extends CatSpec {
  remaining: number;
  unlocked: boolean;
  /** Cushion index (0..maxCushions-1) when on cushion */
  cushionIndex?: number;
  state: 'tray' | 'working' | 'sleeping' | 'angry' | 'leaving' | 'done';
  /** Number of stitches pulled so far (used for growing yarn ball visual) */
  pulledCount: number;
  /** Consecutive placement moves spent sleeping without pulling */
  sleepTurns: number;
  /** Remaining placement moves locked in angry state (cannot wake up immediately) */
  angryTurnsLeft: number;
}

export type MechanicTag = 'knotted' | 'button' | 'twins' | 'dog' | 'night';

export interface LevelDefinition {
  id: number;
  chapter: 1 | 2 | 3;
  nameKey: string;
  names: Record<Language, string>;
  rows: number;
  cols: number;
  /** Default cushion slots without Catnip: 3 (Lv1-10), 4 (Lv11-20), 3 (Lv21-60) */
  defaultCushions: 3 | 4;
  /** Consecutive sleeping turns before turning angry: 3 (Lv1-20), 2 (Lv21-60) */
  sleepThreshold: 2 | 3;
  /** Turns locked while angry: 1 (Lv1-20), 2 (Lv21-60) */
  angryDuration: 1 | 2;
  /** Visible rows in tray: 4 (Lv1-30), 2 (Lv31-60) */
  visibleTrayRows: 2 | 4;
  /** True on Lv21+: knotted cells require pulling cat remaining >= 2 */
  strictKnots: boolean;
  /** Initial grid cells */
  cells: GridCell[];
  /** Tray columns: each column is ordered front-to-back (index 0 = front row) */
  trayColumns: CatSpec[][];
  /** Optional naughty dog pinning cells */
  dog?: DogHazard;
  /** Night level with cat bell illumination (2.0 + 0.5*cats) & hidden front-row colors */
  isNight: boolean;
  /** Tags for UI badges */
  mechanics: MechanicTag[];
  /** Computed difficulty score */
  difficultyScore: number;
  /** Difficulty tier 1-5 */
  difficultyTier: 1 | 2 | 3 | 4 | 5;
  /** Total pulls required to clear */
  totalPulls: number;
  /** Minimum cushions needed by solver */
  solverMinCushions: number;
  /** Solver optimal placement moves */
  solverOptimalMoves: number;
  /** Par moves for 3-star limit: totalCats + 2 */
  parMoves: number;
  /** Measured uniform random win rate (0..1) */
  randomWinRate: number;
  /** Stochastic human-like heuristic bot win rate (0..1) */
  noisySmartWinRate: number;
  /** Stochastic greedy bot win rate (0..1) */
  noisyGreedyWinRate?: number;
  /** Whether the greedy rule player cleared on first try */
  greedyRuleWin: boolean;
  /** Whether the smart exact-clear rule player cleared on first try */
  smartRuleWin: boolean;
  /** Whether the 3-step lookahead planner cleared */
  lookahead3Win: boolean;
  /** Screen-visible-only 3-step lookahead win rate (0..1) */
  visibleLookahead3Rate?: number;
  /** Seed used for reproducibility */
  seed: number;
  /** True if generated for Daily Yarn */
  isDaily?: boolean;
  dailyDate?: string;
}

export type PropType = 'catnip' | 'wand' | 'scissors' | 'undo';

export interface GameSnapshot {
  cells: GridCell[];
  trayColumns: CatEntity[][];
  cushions: Array<CatEntity | null>;
  maxCushions: number;
  dog: DogHazard | null;
  propsUsed: number;
  catnipUsed: boolean;
  movesCount: number;
  totalPullsDone: number;
  bellFocus: { row: number; col: number } | null;
}

export interface GameState {
  level: LevelDefinition;
  cells: GridCell[];
  trayColumns: CatEntity[][];
  cushions: Array<CatEntity | null>;
  maxCushions: number;
  dog: DogHazard | null;
  status: 'playing' | 'won' | 'lost';
  activePropMode: 'wand' | 'scissors' | null;
  propsUsed: number;
  catnipUsed: boolean;
  revivedUsed: boolean;
  movesCount: number;
  totalPullsDone: number;
  undoStack: GameSnapshot[];
  /** Night mode bell focus (moves with pulled stitches) */
  bellFocus: { row: number; col: number } | null;
}

export interface AlbumEntry {
  levelId: number;
  stars: number;
  completedAt: string;
  bestMoves: number;
}

export interface DailyRecord {
  date: string;
  stars: number;
  moves: number;
  propsUsed: number;
  patternName: Record<Language, string>;
}

export interface CatSkin {
  id: string;
  names: Record<Language, string>;
  cost: number;
  pattern: 'classic' | 'calico' | 'tuxedo' | 'siamese' | 'sakura' | 'starry' | 'tabby_gold' | 'matcha';
  accentColor: string;
}

export interface CatHat {
  id: string;
  names: Record<Language, string>;
  cost: number;
  style: 'none' | 'straw' | 'beret' | 'crown' | 'frog' | 'beanie' | 'ribbon' | 'witch';
}

export interface SaveData {
  language: Language;
  muted: boolean;
  highestUnlockedLevel: number;
  yarnCurrency: number;
  /** Lives system: max 5 hearts, losing deducts 1 heart, regenerates over time or via Cat Cafe */
  lives: number;
  maxLives: number;
  lastLifeRegenAt: number;
  /** Tracks attempts per level (must clear within 3 attempts for 3 stars!) */
  attemptsByLevel: Record<number, number>;
  props: Record<PropType, number>;
  album: Record<number, AlbumEntry>;
  unlockedSkins: string[];
  equippedSkin: string;
  unlockedHats: string[];
  equippedHat: string;
  dailyRecords: Record<string, DailyRecord>;
  dailyStreak: number;
  lastDailyDate: string | null;
}
