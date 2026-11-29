import type { AlbumEntry, DailyRecord, Language, PropType, SaveData } from './types';

const STORAGE_KEY = 'yarn_cats_save_v3';
export const LIFE_REGEN_MS = 10 * 60 * 1000; // +1 life every 10 minutes
export const LIFE_REFILL_YARN_COST = 40;
export const MAX_ATTEMPTS_FOR_THREE_STARS = 3;

export function detectDefaultLanguage(): Language {
  if (typeof navigator === 'undefined') return 'zh';
  const lang = (navigator.language || 'zh').toLowerCase();
  if (lang.startsWith('ja')) return 'ja';
  if (lang.startsWith('en')) return 'en';
  return 'zh';
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Starter resources: 5 lives, Catnip 1, Wand 1, Scissors 1, Undo 2.
 */
export function createDefaultSave(): SaveData {
  return {
    language: detectDefaultLanguage(),
    muted: false,
    highestUnlockedLevel: 1,
    yarnCurrency: 40,
    lives: 5,
    maxLives: 5,
    lastLifeRegenAt: Date.now(),
    attemptsByLevel: {},
    props: {
      catnip: 1,
      wand: 1,
      scissors: 1,
      undo: 2,
    },
    album: {},
    unlockedSkins: ['classic'],
    equippedSkin: 'classic',
    unlockedHats: ['none'],
    equippedHat: 'none',
    dailyRecords: {},
    dailyStreak: 0,
    lastDailyDate: null,
  };
}

export function refreshLivesRegen(save: SaveData, now = Date.now()): boolean {
  if (save.lives >= save.maxLives) {
    save.lastLifeRegenAt = now;
    return false;
  }
  const elapsed = now - save.lastLifeRegenAt;
  if (elapsed < LIFE_REGEN_MS) return false;
  const gained = Math.floor(elapsed / LIFE_REGEN_MS);
  save.lives = Math.min(save.maxLives, save.lives + gained);
  save.lastLifeRegenAt = save.lives >= save.maxLives ? now : save.lastLifeRegenAt + gained * LIFE_REGEN_MS;
  return true;
}

export function loadSaveData(): SaveData {
  const def = createDefaultSave();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const merged: SaveData = {
      ...def,
      ...parsed,
      props: {
        ...def.props,
        ...(parsed.props ?? {}),
      },
      attemptsByLevel: parsed.attemptsByLevel ?? {},
      album: parsed.album ?? {},
      unlockedSkins: Array.from(new Set(['classic', ...(parsed.unlockedSkins ?? [])])),
      unlockedHats: Array.from(new Set(['none', ...(parsed.unlockedHats ?? [])])),
      dailyRecords: parsed.dailyRecords ?? {},
    };
    refreshLivesRegen(merged);
    return merged;
  } catch {
    return def;
  }
}

export function persistSaveData(save: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore quota errors in private browsing
  }
}

/**
 * Failure cost: deducts 1 life (if > 0) and records a failed attempt on that level.
 */
export function recordLevelFailure(save: SaveData, levelId: number): void {
  refreshLivesRegen(save);
  if (save.lives === save.maxLives) {
    save.lastLifeRegenAt = Date.now();
  }
  save.lives = Math.max(0, save.lives - 1);
  save.attemptsByLevel[levelId] = (save.attemptsByLevel[levelId] ?? 0) + 1;
  persistSaveData(save);
}

/**
 * Current attempt number (1-indexed: 0 previous fails => attempt #1).
 */
export function getCurrentAttemptNumber(save: SaveData, levelId: number): number {
  return (save.attemptsByLevel[levelId] ?? 0) + 1;
}

/**
 * Tightened 3-star condition:
 * - 0 props AND movesCount <= parMoves (catCount + 2) AND attemptNum <= 3 => 3 stars
 * - 0 props AND (movesCount > parMoves OR attemptNum > 3) => capped at 2 stars
 * - 1 prop => 2 stars
 * - 2+ props => 1 star
 */
export function calculateStars(
  propsUsed: number,
  movesCount = 0,
  parMoves = Number.POSITIVE_INFINITY,
  attemptNumber = 1
): 1 | 2 | 3 {
  if (propsUsed >= 2) return 1;
  if (propsUsed === 1) return 2;
  if (movesCount > parMoves || attemptNumber > MAX_ATTEMPTS_FOR_THREE_STARS) {
    return 2;
  }
  return 3;
}

export function recordLevelVictory(
  save: SaveData,
  levelId: number,
  chapter: 1 | 2 | 3,
  stars: number,
  moves: number,
  isDaily: boolean,
  dailyDate?: string,
  patternName?: Record<Language, string>
): { yarnEarned: number; isFirstClear: boolean } {
  if (isDaily && dailyDate) {
    const prev = save.dailyRecords[dailyDate];
    const isFirstClear = !prev;
    const yarnEarned = isFirstClear ? 35 + stars * 10 : 12;
    save.yarnCurrency += yarnEarned;

    const record: DailyRecord = {
      date: dailyDate,
      stars: Math.max(prev?.stars ?? 0, stars),
      moves: prev ? Math.min(prev.moves, moves) : moves,
      propsUsed: stars === 3 ? 0 : stars === 2 ? 1 : 2,
      patternName: patternName ?? { zh: '今日毛线', en: 'Daily Yarn', ja: '今日の毛糸' },
    };
    save.dailyRecords[dailyDate] = record;

    if (save.lastDailyDate !== dailyDate) {
      if (save.lastDailyDate && isYesterday(save.lastDailyDate, dailyDate)) {
        save.dailyStreak += 1;
      } else {
        save.dailyStreak = 1;
      }
      save.lastDailyDate = dailyDate;
    }

    persistSaveData(save);
    return { yarnEarned, isFirstClear };
  }

  const prev: AlbumEntry | undefined = save.album[levelId];
  const isFirstClear = !prev;
  const yarnEarned = isFirstClear ? 14 + stars * 8 + chapter * 5 : 6 + stars * 2;
  save.yarnCurrency += yarnEarned;

  save.album[levelId] = {
    levelId,
    stars: Math.max(prev?.stars ?? 0, stars),
    completedAt: prev?.completedAt ?? new Date().toISOString().slice(0, 10),
    bestMoves: prev ? Math.min(prev.bestMoves, moves) : moves,
  };

  if (levelId >= save.highestUnlockedLevel && levelId < 60) {
    save.highestUnlockedLevel = levelId + 1;
  }

  // Bonus prop every 10 new levels cleared
  if (isFirstClear && levelId % 10 === 0) {
    const bonusProps: PropType[] = ['catnip', 'wand', 'scissors', 'undo'];
    const grant = bonusProps[(levelId / 10) % bonusProps.length];
    save.props[grant] += 1;
  }

  persistSaveData(save);
  return { yarnEarned, isFirstClear };
}

function isYesterday(prevDate: string, currDate: string): boolean {
  const p = new Date(`${prevDate}T00:00:00`);
  const c = new Date(`${currDate}T00:00:00`);
  const diffDays = Math.round((c.getTime() - p.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays === 1;
}

export function getTotalStars(save: SaveData): number {
  return Object.values(save.album).reduce((sum, entry) => sum + entry.stars, 0);
}
