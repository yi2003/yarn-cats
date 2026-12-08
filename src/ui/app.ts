import levelsJson from '../data/levels.json';
import { track } from '@vercel/analytics';
import { SoundManager } from '../core/audio';
import { CAT_HATS, CAT_SKINS } from '../core/colors';
import { GameEngine } from '../core/engine';
import { generateDailyLevel } from '../core/levelGenerator';
import {
  calculateStars,
  getCurrentAttemptNumber,
  getTodayDateString,
  getTotalStars,
  LIFE_REFILL_YARN_COST,
  loadSaveData,
  MAX_ATTEMPTS_FOR_THREE_STARS,
  persistSaveData,
  recordLevelFailure,
  recordLevelVictory,
  refreshLivesRegen,
} from '../core/storage';
import type {
  Language,
  LevelDefinition,
  MechanicTag,
  PropType,
  SaveData,
} from '../core/types';
import { fmt, TRANSLATIONS, type Translations } from '../i18n';
import { CatCafeRenderer } from '../render/cafeCanvas';
import { GameCanvasRenderer } from '../render/gameCanvas';
import { buildSharePostText, renderShareCardDataUrl } from '../render/shareCard';
import { drawMiniArtwork } from '../render/sprites';

type TabView = 'cafe' | 'levels' | 'album' | 'daily';

const CAMPAIGN_LEVELS: LevelDefinition[] = levelsJson as LevelDefinition[];

const MECHANIC_ICONS: Record<MechanicTag, string> = {
  knotted: '🪢',
  button: '🔘',
  twins: '🎀',
  dog: '🐶',
  night: '🌙',
};

const HAT_ICONS: Record<string, string> = {
  none: '🐱',
  ribbon: '🎀',
  beret: '🎨',
  straw: '👒',
  beanie: '🧶',
  frog: '🐸',
  crown: '👑',
  witch: '🧙',
};

const PROP_PRICES: Record<PropType, number> = {
  catnip: 70,
  wand: 60,
  scissors: 70,
  undo: 40,
};

export class YarnCatsApp {
  private root: HTMLElement;
  private save: SaveData;
  private sound: SoundManager;

  private screen: 'home' | 'game' = 'home';
  private activeTab: TabView = 'cafe';
  private activeChapter: 1 | 2 | 3 = 1;
  private albumChapter: 1 | 2 | 3 = 1;
  private cafeSubTab: 'skins' | 'hats' | 'props' = 'skins';
  private demoUnlockAll = false;

  // Game session
  private engine: GameEngine | null = null;
  private gameCanvas: GameCanvasRenderer | null = null;
  private cafeRenderer: CatCafeRenderer | null = null;
  private dailyLevelCache: { date: string; level: LevelDefinition } | null = null;

  // Overlays & modals
  private toastMessage: string | null = null;
  private toastTimer: number | null = null;
  private modal:
    | null
    | { type: 'win'; stars: number; yarnEarned: number; isFirstClear: boolean; attemptNum: number }
    | { type: 'lose'; reviving: boolean }
    | { type: 'noLives' }
    | { type: 'mechanic'; tag: MechanicTag }
    | { type: 'albumDetail'; level: LevelDefinition }
    | { type: 'shareCard'; level: LevelDefinition; stars: number; moves: number; dateStr?: string } = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.save = loadSaveData();
    this.sound = new SoundManager(this.save.muted);
    this.render();
  }

  private t(): Translations {
    return TRANSLATIONS[this.save.language];
  }

  private getDailyLevel(): LevelDefinition {
    const today = getTodayDateString();
    if (!this.dailyLevelCache || this.dailyLevelCache.date !== today) {
      this.dailyLevelCache = {
        date: today,
        level: generateDailyLevel(today),
      };
    }
    return this.dailyLevelCache.level;
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.updateToastDom();
    this.toastTimer = window.setTimeout(() => {
      this.toastMessage = null;
      this.updateToastDom();
    }, 2200);
  }

  private updateToastDom(): void {
    const shell = this.root.querySelector('.phone-shell');
    if (!shell) return;
    shell.querySelectorAll('.toast-banner').forEach((el) => el.remove());
    if (this.toastMessage) {
      const div = document.createElement('div');
      div.className = 'toast-banner';
      div.textContent = this.toastMessage;
      shell.appendChild(div);
    }
  }

  private cycleLanguage(): void {
    const order: Language[] = ['zh', 'en', 'ja'];
    const next = order[(order.indexOf(this.save.language) + 1) % order.length];
    this.save.language = next;
    persistSaveData(this.save);
    this.sound.playClick();
    this.render();
  }

  private toggleMute(): void {
    this.save.muted = !this.save.muted;
    this.sound.muted = this.save.muted;
    persistSaveData(this.save);
    if (!this.save.muted) this.sound.playClick();
    this.render();
  }

  private startLevel(level: LevelDefinition): void {
    refreshLivesRegen(this.save);
    if (!level.isDaily && this.save.lives <= 0) {
      this.showToast(this.t().lose.noLivesLeft);
      this.modal = { type: 'noLives' };
      this.renderModalOnly();
      return;
    }

    track('level_start', {
      level_id: level.id,
      chapter: level.chapter,
      is_daily: Boolean(level.isDaily)
    });

    this.cleanupRenderers();
    this.modal = null;
    this.screen = 'game';
    this.engine = new GameEngine(level);

    this.engine.on((ev) => {
      if (ev.type === 'catJump') {
        this.sound.playMeow(0.92 + Math.random() * 0.22);
      } else if (ev.type === 'yarnPull') {
        this.sound.playPluck(ev.combo);
      } else if (ev.type === 'buttonPop') {
        this.sound.playButtonPop();
      } else if (ev.type === 'dogScare') {
        this.sound.playDogScare();
      } else if (ev.type === 'scissorsSnip') {
        this.sound.playSnip();
      } else if (ev.type === 'catnipAdd') {
        this.sound.playButtonPop();
      } else if (ev.type === 'toast') {
        const toastMap = this.t().toast as Record<string, string>;
        const propHints = this.t().propHints as Record<string, string>;
        this.showToast(toastMap[ev.key] ?? propHints[ev.key] ?? ev.key);
      } else if (ev.type === 'stateChange') {
        this.updateGameHud();
      } else if (ev.type === 'win') {
        this.sound.playWin();
        const st = this.engine!.state;
        const attemptNum = st.level.isDaily ? 1 : getCurrentAttemptNumber(this.save, st.level.id);
        const stars = calculateStars(st.propsUsed, st.movesCount, st.level.parMoves, attemptNum);
        const rec = recordLevelVictory(
          this.save,
          st.level.id,
          st.level.chapter,
          stars,
          st.movesCount,
          Boolean(st.level.isDaily),
          st.level.dailyDate,
          st.level.names
        );
        track('level_complete', {
          level_id: st.level.id,
          chapter: st.level.chapter,
          stars,
          moves: st.movesCount,
          is_daily: Boolean(st.level.isDaily),
          first_clear: rec.isFirstClear
        });
        window.setTimeout(() => {
          if (this.screen === 'game' && this.engine?.state.status === 'won') {
            this.modal = {
              type: 'win',
              stars,
              yarnEarned: rec.yarnEarned,
              isFirstClear: rec.isFirstClear,
              attemptNum,
            };
            this.renderModalOnly();
          }
        }, 720);
      } else if (ev.type === 'lose') {
        this.sound.playLose();
        const st = this.engine!.state;
        if (!st.level.isDaily) {
          recordLevelFailure(this.save, st.level.id);
        }
        window.setTimeout(() => {
          if (this.screen === 'game' && this.engine?.state.status === 'lost') {
            this.modal = { type: 'lose', reviving: false };
            this.renderModalOnly();
          }
        }, 550);
      }
    });

    this.render();
  }

  private exitToHome(tab?: TabView): void {
    this.cleanupRenderers();
    this.engine?.destroy();
    this.engine = null;
    this.modal = null;
    this.screen = 'home';
    if (tab) this.activeTab = tab;
    this.render();
  }

  private cleanupRenderers(): void {
    if (this.gameCanvas) {
      this.gameCanvas.destroy();
      this.gameCanvas = null;
    }
    if (this.cafeRenderer) {
      this.cafeRenderer.destroy();
      this.cafeRenderer = null;
    }
  }

  private consumeProp = (prop: PropType): boolean => {
    if (this.save.props[prop] <= 0) return false;
    this.save.props[prop] -= 1;
    persistSaveData(this.save);
    return true;
  };

  private render(): void {
    this.cleanupRenderers();
    this.root.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'phone-shell';
    this.root.appendChild(shell);

    if (this.screen === 'game' && this.engine) {
      this.renderGameScreen(shell);
    } else {
      this.renderHomeScreen(shell);
    }

    this.renderModalInto(shell);
    this.updateToastDom();
  }

  /* ==================== HOME SHELL ==================== */
  private renderHomeScreen(shell: HTMLElement): void {
    const tr = this.t();
    const langLabel = this.save.language === 'zh' ? '中' : this.save.language === 'en' ? 'EN' : '日';

    refreshLivesRegen(this.save);
    // Top bar
    const topBar = document.createElement('div');
    topBar.className = 'top-bar';
    topBar.innerHTML = `
      <div class="brand-ribbon">🧶 ${tr.appTitle}</div>
      <div style="display:flex;align-items:center;gap:5px;">
        <div class="currency-pill" style="padding:3px 7px;font-size:12px;">❤️ ${this.save.lives}/${this.save.maxLives}</div>
        <div class="currency-pill" style="padding:3px 7px;font-size:12px;">🧶 <span id="yarn-bal">${this.save.yarnCurrency}</span></div>
        <div class="currency-pill" style="padding:3px 7px;font-size:12px;">⭐ ${getTotalStars(this.save)}</div>
        <button class="icon-btn" id="btn-lang">${langLabel}</button>
        <button class="icon-btn" id="btn-mute">${this.save.muted ? '🔇' : '🔊'}</button>
      </div>
    `;
    shell.appendChild(topBar);
    topBar.querySelector('#btn-lang')!.addEventListener('click', () => this.cycleLanguage());
    topBar.querySelector('#btn-mute')!.addEventListener('click', () => this.toggleMute());

    // Scrollable tab view
    const content = document.createElement('div');
    content.className = 'view-scroll';
    shell.appendChild(content);

    if (this.activeTab === 'cafe') {
      this.renderCafeTab(content);
    } else if (this.activeTab === 'levels') {
      this.renderLevelsTab(content);
    } else if (this.activeTab === 'album') {
      this.renderAlbumTab(content);
    } else if (this.activeTab === 'daily') {
      this.renderDailyTab(content);
    }

    // Bottom Navigation
    const nav = document.createElement('div');
    nav.className = 'bottom-nav';
    const tabs: Array<{ id: TabView; icon: string; label: string }> = [
      { id: 'cafe', icon: '🐱', label: tr.catCafe },
      { id: 'levels', icon: '🗺️', label: tr.chapters },
      { id: 'album', icon: '🖼️', label: tr.album },
      { id: 'daily', icon: '📅', label: tr.dailyYarn },
    ];
    for (const tb of tabs) {
      const btn = document.createElement('button');
      btn.className = `nav-btn ${this.activeTab === tb.id ? 'active' : ''}`;
      btn.innerHTML = `<span class="nav-ico">${tb.icon}</span><span>${tb.label}</span>`;
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.activeTab = tb.id;
        this.render();
      });
      nav.appendChild(btn);
    }
    shell.appendChild(nav);
  }

  /* ==================== TAB 1: CAT CAFE HOME ==================== */
  private renderCafeTab(container: HTMLElement): void {
    const tr = this.t();
    const nextLv = Math.min(60, this.save.highestUnlockedLevel);
    const today = getTodayDateString();
    const dailyCleared = Boolean(this.save.dailyRecords[today]);

    // Interactive Cat Cafe Canvas Stage
    const stageWrap = document.createElement('div');
    stageWrap.className = 'cafe-stage-wrap';
    const canvas = document.createElement('canvas');
    stageWrap.appendChild(canvas);
    const tip = document.createElement('div');
    tip.className = 'cafe-tip';
    tip.textContent = tr.cafeView.petCatTip;
    stageWrap.appendChild(tip);
    container.appendChild(stageWrap);

    this.cafeRenderer = new CatCafeRenderer(
      canvas,
      () => ({
        skinId: this.save.equippedSkin,
        hatId: this.save.equippedHat,
        unlockedCount: Object.keys(this.save.album).length,
      }),
      () => {
        if (Math.random() < 0.5) this.sound.playPurr();
        else this.sound.playMeow(1.05);
      }
    );

    // Quick Play CTAs
    const ctaGrid = document.createElement('div');
    ctaGrid.className = 'home-cta-grid';
    ctaGrid.innerHTML = `
      <button class="wood-btn" id="btn-play-next">▶ ${
        nextLv === 1 && Object.keys(this.save.album).length === 0
          ? tr.play
          : fmt(tr.continueLevel, { n: nextLv })
      }</button>
      <button class="wood-btn pink" id="btn-play-daily">📅 ${tr.dailyYarn}${dailyCleared ? ' ✓' : ''}</button>
    `;
    container.appendChild(ctaGrid);

    ctaGrid.querySelector('#btn-play-next')!.addEventListener('click', () => {
      this.sound.playClick();
      this.startLevel(CAMPAIGN_LEVELS[nextLv - 1]);
    });
    ctaGrid.querySelector('#btn-play-daily')!.addEventListener('click', () => {
      this.sound.playClick();
      this.activeTab = 'daily';
      track('daily_puzzle_view');
      this.render();
    });

    // Wardrobe & Prop Shop Card
    const card = document.createElement('div');
    card.className = 'stitched-card';
    card.innerHTML = `
      <div style="font-weight:900;font-size:15px;margin-bottom:3px;">☕ ${tr.cafeView.title}</div>
      <div style="font-size:12px;color:var(--ink-soft);margin-bottom:10px;">${tr.cafeView.subtitle}</div>
      <div class="shop-tabs">
        <button class="tab-pill ${this.cafeSubTab === 'skins' ? 'active' : ''}" data-sub="skins">🐾 ${tr.cafeView.skinsTab}</button>
        <button class="tab-pill ${this.cafeSubTab === 'hats' ? 'active' : ''}" data-sub="hats">👒 ${tr.cafeView.hatsTab}</button>
        <button class="tab-pill ${this.cafeSubTab === 'props' ? 'active' : ''}" data-sub="props">🎒 ${tr.cafeView.propsTab}</button>
      </div>
      <div class="wardrobe-grid" id="wardrobe-grid"></div>
    `;
    container.appendChild(card);

    card.querySelectorAll('.tab-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.cafeSubTab = (btn as HTMLElement).dataset.sub as 'skins' | 'hats' | 'props';
        this.render();
      });
    });

    const grid = card.querySelector('#wardrobe-grid')!;

    if (this.cafeSubTab === 'skins') {
      for (const skin of CAT_SKINS) {
        const owned = this.save.unlockedSkins.includes(skin.id);
        const equipped = this.save.equippedSkin === skin.id;
        const item = document.createElement('div');
        item.className = `wardrobe-item ${equipped ? 'equipped' : ''}`;
        item.innerHTML = `
          <div class="wardrobe-swatch" style="background:${skin.accentColor};">🐱</div>
          <div style="font-weight:800;font-size:12px;">${skin.names[this.save.language]}</div>
          <button class="wood-btn small ${equipped ? 'sage' : owned ? 'secondary' : ''}">
            ${equipped ? `✓ ${tr.cafeView.equipped}` : owned ? tr.cafeView.equip : `🧶 ${skin.cost}`}
          </button>
        `;
        item.querySelector('button')!.addEventListener('click', () => {
          if (equipped) return;
          if (owned) {
            this.save.equippedSkin = skin.id;
            persistSaveData(this.save);
            this.sound.playMeow(1.1);
            this.render();
          } else if (this.save.yarnCurrency >= skin.cost) {
            this.save.yarnCurrency -= skin.cost;
            this.save.unlockedSkins.push(skin.id);
            this.save.equippedSkin = skin.id;
            persistSaveData(this.save);
            this.sound.playWin();
            this.render();
          } else {
            this.showToast(tr.cafeView.notEnoughYarn);
          }
        });
        grid.appendChild(item);
      }
    } else if (this.cafeSubTab === 'hats') {
      for (const hat of CAT_HATS) {
        const owned = this.save.unlockedHats.includes(hat.id);
        const equipped = this.save.equippedHat === hat.id;
        const item = document.createElement('div');
        item.className = `wardrobe-item ${equipped ? 'equipped' : ''}`;
        item.innerHTML = `
          <div class="wardrobe-swatch" style="background:#f6e7cf;">${HAT_ICONS[hat.style] ?? '🎩'}</div>
          <div style="font-weight:800;font-size:12px;">${hat.names[this.save.language]}</div>
          <button class="wood-btn small ${equipped ? 'sage' : owned ? 'secondary' : ''}">
            ${equipped ? `✓ ${tr.cafeView.equipped}` : owned ? tr.cafeView.equip : `🧶 ${hat.cost}`}
          </button>
        `;
        item.querySelector('button')!.addEventListener('click', () => {
          if (equipped) return;
          if (owned) {
            this.save.equippedHat = hat.id;
            persistSaveData(this.save);
            this.sound.playMeow(1.12);
            this.render();
          } else if (this.save.yarnCurrency >= hat.cost) {
            this.save.yarnCurrency -= hat.cost;
            this.save.unlockedHats.push(hat.id);
            this.save.equippedHat = hat.id;
            persistSaveData(this.save);
            this.sound.playWin();
            this.render();
          } else {
            this.showToast(tr.cafeView.notEnoughYarn);
          }
        });
        grid.appendChild(item);
      }
    } else {
      const propList: Array<{ key: PropType; icon: string }> = [
        { key: 'catnip', icon: '🌿' },
        { key: 'wand', icon: '🪶' },
        { key: 'scissors', icon: '✂️' },
        { key: 'undo', icon: '↩️' },
      ];
      for (const p of propList) {
        const cost = PROP_PRICES[p.key];
        const item = document.createElement('div');
        item.className = 'wardrobe-item';
        item.innerHTML = `
          <div class="wardrobe-swatch" style="background:#f5e9d3;">${p.icon}</div>
          <div style="font-weight:800;font-size:12px;">${tr.props[p.key]} (×${this.save.props[p.key]})</div>
          <button class="wood-btn small">🧶 ${cost} · +1</button>
        `;
        item.querySelector('button')!.addEventListener('click', () => {
          if (this.save.yarnCurrency >= cost) {
            this.save.yarnCurrency -= cost;
            this.save.props[p.key] += 1;
            persistSaveData(this.save);
            this.sound.playButtonPop();
            this.render();
          } else {
            this.showToast(tr.cafeView.notEnoughYarn);
          }
        });
        grid.appendChild(item);
      }
      // Heart refill pack in Prop Shop!
      const lifeItem = document.createElement('div');
      lifeItem.className = 'wardrobe-item';
      lifeItem.style.gridColumn = 'span 2';
      lifeItem.innerHTML = `
        <div class="wardrobe-swatch" style="background:#fde3e6;">❤️</div>
        <div style="font-weight:800;font-size:12px;">${tr.lose.refillLivesBtn} (${this.save.lives}/${this.save.maxLives})</div>
        <button class="wood-btn small pink" ${this.save.lives >= this.save.maxLives ? 'disabled' : ''}>
          ${this.save.lives >= this.save.maxLives ? '✓ Full' : `🧶 ${LIFE_REFILL_YARN_COST}`}
        </button>
      `;
      lifeItem.querySelector('button')!.addEventListener('click', () => {
        if (this.save.lives >= this.save.maxLives) return;
        if (this.save.yarnCurrency >= LIFE_REFILL_YARN_COST) {
          this.save.yarnCurrency -= LIFE_REFILL_YARN_COST;
          this.save.lives = this.save.maxLives;
          persistSaveData(this.save);
          this.sound.playWin();
          this.render();
        } else {
          this.showToast(tr.cafeView.notEnoughYarn);
        }
      });
      grid.appendChild(lifeItem);
    }
  }

  /* ==================== TAB 2: 60 LEVELS (3 CHAPTERS) ==================== */
  private renderLevelsTab(container: HTMLElement): void {
    const tr = this.t();

    // Chapter Selector
    const chTabs = document.createElement('div');
    chTabs.className = 'chapter-tabs';
    for (const ch of [1, 2, 3] as const) {
      const btn = document.createElement('button');
      btn.className = `tab-pill ${this.activeChapter === ch ? 'active' : ''}`;
      btn.textContent = `Ch.${ch} (${(ch - 1) * 20 + 1}-${ch * 20})`;
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.activeChapter = ch;
        track('chapter_view', { chapter: ch });
        this.render();
      });
      chTabs.appendChild(btn);
    }
    container.appendChild(chTabs);

    // Chapter Banner Card
    const card = document.createElement('div');
    card.className = 'stitched-card';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div style="font-weight:900;font-size:15px;">${tr.chapterNames[this.activeChapter]}</div>
        <button class="icon-btn" id="btn-demo-unlock" style="font-size:10px;padding:3px 7px;">
          ${this.demoUnlockAll ? '🔓 All 60' : '🔑 Demo All'}
        </button>
      </div>
      <div style="font-size:12px;color:var(--ink-soft);margin-top:4px;">${tr.chapterDescs[this.activeChapter]}</div>
      <div style="font-size:11px;color:#7a4c22;background:#f5e6cf;border-radius:10px;padding:6px 8px;margin-top:7px;line-height:1.4;font-weight:700;">
        ${tr.starRuleNote}
      </div>
    `;
    card.querySelector('#btn-demo-unlock')!.addEventListener('click', () => {
      this.demoUnlockAll = !this.demoUnlockAll;
      this.sound.playClick();
      this.render();
    });
    container.appendChild(card);

    // 20 Level Tiles
    const grid = document.createElement('div');
    grid.className = 'level-grid';
    const chapterLevels = CAMPAIGN_LEVELS.filter((l) => l.chapter === this.activeChapter);

    for (const lvl of chapterLevels) {
      const entry = this.save.album[lvl.id];
      const unlocked = this.demoUnlockAll || lvl.id <= this.save.highestUnlockedLevel;
      const isCurrent = lvl.id === this.save.highestUnlockedLevel;
      const mechEmojis = lvl.mechanics.slice(0, 2).map((m) => MECHANIC_ICONS[m]).join('');

      const tile = document.createElement('button');
      tile.className = `level-tile ${unlocked ? '' : 'locked'} ${isCurrent ? 'current' : ''}`;
      tile.innerHTML = `
        <div style="position:absolute;top:3px;right:4px;font-size:10px;">${mechEmojis}</div>
        <div class="lv-num">${unlocked ? lvl.id : '🔒'}</div>
        <div class="lv-name">${lvl.names[this.save.language]}</div>
        <div class="lv-stars">${entry ? '★'.repeat(entry.stars) + '☆'.repeat(3 - entry.stars) : '☆☆☆'}</div>
      `;
      if (unlocked) {
        tile.addEventListener('click', () => {
          this.sound.playClick();
          this.startLevel(lvl);
        });
      }
      grid.appendChild(tile);
    }
    container.appendChild(grid);
  }

  /* ==================== TAB 3: YARN ALBUM ==================== */
  private renderAlbumTab(container: HTMLElement): void {
    const tr = this.t();
    const collectedCount = Object.keys(this.save.album).length;

    const header = document.createElement('div');
    header.className = 'stitched-card';
    header.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-weight:900;font-size:16px;">🖼️ ${tr.albumView.title}</div>
        <div class="currency-pill">${fmt(tr.albumView.collected, { c: collectedCount, t: 60 })}</div>
      </div>
      <div style="font-size:12px;color:var(--ink-soft);margin-top:4px;">${tr.albumView.lockedHint}</div>
    `;
    container.appendChild(header);

    const chTabs = document.createElement('div');
    chTabs.className = 'chapter-tabs';
    for (const ch of [1, 2, 3] as const) {
      const btn = document.createElement('button');
      btn.className = `tab-pill ${this.albumChapter === ch ? 'active' : ''}`;
      btn.textContent = `Ch.${ch}`;
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.albumChapter = ch;
        this.render();
      });
      chTabs.appendChild(btn);
    }
    container.appendChild(chTabs);

    const grid = document.createElement('div');
    grid.className = 'album-grid';
    const chLevels = CAMPAIGN_LEVELS.filter((l) => l.chapter === this.albumChapter);

    for (const lvl of chLevels) {
      const entry = this.save.album[lvl.id];
      const card = document.createElement('div');
      card.className = `album-card ${entry ? '' : 'locked'}`;

      const thumb = document.createElement('canvas');
      thumb.width = 160;
      thumb.height = 160;
      thumb.className = 'album-thumb';
      drawMiniArtwork(thumb.getContext('2d')!, 160, 160, lvl, Boolean(entry));
      card.appendChild(thumb);

      const meta = document.createElement('div');
      meta.style.textAlign = 'center';
      meta.innerHTML = `
        <div style="font-size:11px;font-weight:900;">#${lvl.id} ${lvl.names[this.save.language]}</div>
        <div style="font-size:11px;color:#e6a324;">${entry ? '★'.repeat(entry.stars) + '☆'.repeat(3 - entry.stars) : '🔒'}</div>
      `;
      card.appendChild(meta);

      if (entry) {
        card.addEventListener('click', () => {
          this.sound.playClick();
          this.modal = { type: 'albumDetail', level: lvl };
          this.renderModalOnly();
        });
      }
      grid.appendChild(card);
    }
    container.appendChild(grid);
  }

  /* ==================== TAB 4: DAILY YARN ==================== */
  private renderDailyTab(container: HTMLElement): void {
    const tr = this.t();
    const today = getTodayDateString();
    const dailyLvl = this.getDailyLevel();
    const record = this.save.dailyRecords[today];

    const card = document.createElement('div');
    card.className = 'stitched-card';
    card.style.textAlign = 'center';
    card.innerHTML = `
      <div style="font-weight:900;font-size:18px;margin-bottom:4px;">📅 ${tr.dailyView.title}</div>
      <div style="font-size:12px;color:var(--ink-soft);margin-bottom:10px;">${tr.dailyView.subtitle}</div>
      <div style="display:flex;justify-content:center;gap:8px;margin-bottom:12px;">
        <div class="currency-pill">📆 ${today}</div>
        <div class="currency-pill">🔥 ${tr.dailyView.streak}: ${this.save.dailyStreak} ${tr.dailyView.days}</div>
      </div>
      <div id="daily-hoop-wrap" style="display:flex;justify-content:center;margin-bottom:8px;"></div>
      <div style="font-weight:900;font-size:16px;margin-bottom:4px;">${dailyLvl.names[this.save.language]}</div>
      <div class="mech-badges" style="justify-content:center;margin-bottom:12px;">
        ${dailyLvl.mechanics.map((m) => `<span class="mech-chip">${MECHANIC_ICONS[m]} ${tr.mechanics[m]}</span>`).join('')}
      </div>
      <button class="wood-btn" id="btn-start-daily">
        ▶ ${record ? tr.dailyView.completedToday : tr.dailyView.playToday}
      </button>
    `;
    container.appendChild(card);

    const previewCanvas = document.createElement('canvas');
    previewCanvas.width = 240;
    previewCanvas.height = 240;
    previewCanvas.style.width = '155px';
    previewCanvas.style.height = '155px';
    drawMiniArtwork(previewCanvas.getContext('2d')!, 240, 240, dailyLvl, true);
    card.querySelector('#daily-hoop-wrap')!.appendChild(previewCanvas);

    card.querySelector('#btn-start-daily')!.addEventListener('click', () => {
      this.sound.playClick();
      this.startLevel(dailyLvl);
    });

    if (record) {
      const shareBox = document.createElement('div');
      shareBox.className = 'stitched-card';
      shareBox.style.textAlign = 'center';
      shareBox.innerHTML = `
        <div style="font-weight:900;font-size:14px;margin-bottom:6px;">✨ ${tr.dailyView.shareTagline}</div>
        <div style="font-size:24px;color:#eba426;margin-bottom:8px;">${'★'.repeat(record.stars)}${'☆'.repeat(3 - record.stars)}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button class="wood-btn small secondary" id="btn-copy-post">📋 ${tr.dailyView.copyShareText}</button>
          <button class="wood-btn small sage" id="btn-dl-card">🖼️ ${tr.dailyView.downloadCard}</button>
        </div>
      `;
      container.appendChild(shareBox);

      shareBox.querySelector('#btn-copy-post')!.addEventListener('click', () => {
        const text = buildSharePostText({
          level: dailyLvl,
          stars: record.stars,
          moves: record.moves,
          language: this.save.language,
          streak: this.save.dailyStreak,
          dateStr: today,
        });
        void navigator.clipboard?.writeText(text);
        this.showToast(tr.dailyView.copied);
      });

      shareBox.querySelector('#btn-dl-card')!.addEventListener('click', () => {
        this.modal = {
          type: 'shareCard',
          level: dailyLvl,
          stars: record.stars,
          moves: record.moves,
          dateStr: today,
        };
        this.renderModalOnly();
      });
    }
  }

  /* ==================== GAMEPLAY SCREEN ==================== */
  private renderGameScreen(shell: HTMLElement): void {
    const tr = this.t();
    const engine = this.engine!;
    const lvl = engine.state.level;

    const view = document.createElement('div');
    view.className = 'game-view';
    shell.appendChild(view);

    // Header
    const header = document.createElement('div');
    header.className = 'game-header';
    const titleLabel = lvl.isDaily
      ? `📅 ${tr.dailyYarn} · ${lvl.names[this.save.language]}`
      : `🐾 ${fmt(tr.levelLabel, { n: lvl.id })} · ${lvl.names[this.save.language]}`;

    header.innerHTML = `
      <button class="icon-btn" id="btn-back">←</button>
      <div class="level-pill">${titleLabel}</div>
      <div style="display:flex;gap:5px;">
        <button class="icon-btn" id="btn-restart" title="${tr.hud.restart}">↻</button>
        <button class="icon-btn" id="btn-mute-g">${this.save.muted ? '🔇' : '🔊'}</button>
      </div>
    `;
    view.appendChild(header);

    header.querySelector('#btn-back')!.addEventListener('click', () => {
      this.sound.playClick();
      this.exitToHome(lvl.isDaily ? 'daily' : 'levels');
    });
    header.querySelector('#btn-restart')!.addEventListener('click', () => {
      this.sound.playClick();
      if (!lvl.isDaily && engine.state.movesCount > 0 && engine.state.status === 'playing') {
        recordLevelFailure(this.save, lvl.id);
      }
      if (!lvl.isDaily && this.save.lives <= 0) {
        this.modal = { type: 'noLives' };
        this.renderModalOnly();
        return;
      }
      this.modal = null;
      engine.loadLevel(lvl);
      this.render();
    });
    header.querySelector('#btn-mute-g')!.addEventListener('click', () => this.toggleMute());

    // Sub-HUD: live stars, moves/par, remaining knots, mechanic chips
    const subbar = document.createElement('div');
    subbar.className = 'game-subbar';
    subbar.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;">
        <div class="live-stars" id="hud-stars">★★★</div>
        <div class="currency-pill" style="padding:2px 7px;font-size:11px;">
          🐾 <span id="hud-moves">0/${lvl.parMoves}</span>
        </div>
      </div>
      <div class="mech-badges" id="hud-mechs">
        ${lvl.mechanics
          .map(
            (m) =>
              `<button class="mech-chip" data-mech="${m}">${MECHANIC_ICONS[m]} ${tr.mechanics[m]}</button>`
          )
          .join('')}
      </div>
      <div class="currency-pill" style="padding:2px 8px;font-size:12px;">
        🧶 <span id="hud-left">${engine.getRemainingPulls()}</span>
      </div>
    `;
    view.appendChild(subbar);

    subbar.querySelectorAll('[data-mech]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const tag = (chip as HTMLElement).dataset.mech as MechanicTag;
        this.sound.playClick();
        this.modal = { type: 'mechanic', tag };
        this.renderModalOnly();
      });
    });

    // Level 1 gentle hint strip
    if (lvl.id === 1 && !lvl.isDaily) {
      const tipStrip = document.createElement('div');
      tipStrip.style.cssText =
        'margin:0 12px 4px;padding:5px 10px;border-radius:10px;background:rgba(255,247,228,0.9);border:1.5px dashed #b98754;font-size:11px;font-weight:700;color:#6b411c;text-align:center;';
      tipStrip.textContent = `💡 ${tr.tutorialTip}`;
      view.appendChild(tipStrip);
    }

    // Active Prop Banner (hidden unless wand/scissors active)
    const propBanner = document.createElement('div');
    propBanner.className = 'prop-mode-banner';
    propBanner.id = 'prop-mode-banner';
    propBanner.style.display = 'none';
    view.appendChild(propBanner);

    // Canvas Host
    const host = document.createElement('div');
    host.className = 'canvas-host';
    const canvas = document.createElement('canvas');
    host.appendChild(canvas);
    view.appendChild(host);

    this.gameCanvas = new GameCanvasRenderer(canvas, engine, {
      onTapTrayCat: (col, row) => {
        engine.tapTrayCat(col, row, this.consumeProp);
      },
      onTapCanvasCell: (row, col) => {
        engine.tapCanvasCell(row, col, this.consumeProp);
      },
      getCosmetics: () => ({
        skinId: this.save.equippedSkin,
        hatId: this.save.equippedHat,
      }),
    });

    // Bottom Stitched Prop Dock
    const dock = document.createElement('div');
    dock.className = 'prop-dock';
    dock.id = 'prop-dock';
    dock.innerHTML = `
      <button class="prop-btn" data-prop="catnip" title="${tr.propHints.catnip}">
        <span class="prop-icon">🌿</span>
        <span class="prop-label">${tr.props.catnip}</span>
        <span class="prop-count" id="cnt-catnip">${this.save.props.catnip}</span>
      </button>
      <button class="prop-btn" data-prop="scissors" title="${tr.propHints.scissors}">
        <span class="prop-icon">✂️</span>
        <span class="prop-label">${tr.props.scissors}</span>
        <span class="prop-count" id="cnt-scissors">${this.save.props.scissors}</span>
      </button>
      <button class="prop-btn" data-prop="wand" title="${tr.propHints.wand}">
        <span class="prop-icon">🪶</span>
        <span class="prop-label">${tr.props.wand}</span>
        <span class="prop-count" id="cnt-wand">${this.save.props.wand}</span>
      </button>
      <button class="prop-btn" data-prop="undo" title="${tr.propHints.undo}">
        <span class="prop-icon">↩️</span>
        <span class="prop-label">${tr.props.undo}</span>
        <span class="prop-count" id="cnt-undo">${this.save.props.undo}</span>
      </button>
    `;
    view.appendChild(dock);

    dock.querySelector('[data-prop="catnip"]')!.addEventListener('click', () => {
      engine.useCatnip(this.consumeProp);
    });
    dock.querySelector('[data-prop="scissors"]')!.addEventListener('click', () => {
      this.sound.playClick();
      engine.togglePropMode('scissors', this.save.props.scissors > 0);
    });
    dock.querySelector('[data-prop="wand"]')!.addEventListener('click', () => {
      this.sound.playClick();
      engine.togglePropMode('wand', this.save.props.wand > 0);
    });
    dock.querySelector('[data-prop="undo"]')!.addEventListener('click', () => {
      this.sound.playClick();
      engine.useUndo(this.consumeProp);
    });

    this.updateGameHud();
  }

  private updateGameHud(): void {
    if (!this.engine) return;
    const tr = this.t();
    const st = this.engine.state;
    const attemptNum = st.level.isDaily ? 1 : getCurrentAttemptNumber(this.save, st.level.id);
    const stars = calculateStars(st.propsUsed, st.movesCount, st.level.parMoves, attemptNum);

    const starsEl = this.root.querySelector('#hud-stars');
    if (starsEl) starsEl.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);

    const movesEl = this.root.querySelector('#hud-moves') as HTMLElement | null;
    if (movesEl) {
      movesEl.textContent = `${st.movesCount}/${st.level.parMoves} · #${attemptNum}`;
      movesEl.style.color =
        st.movesCount > st.level.parMoves || attemptNum > MAX_ATTEMPTS_FOR_THREE_STARS
          ? '#c43e32'
          : '';
    }

    const leftEl = this.root.querySelector('#hud-left');
    if (leftEl) leftEl.textContent = String(this.engine.getRemainingPulls());

    for (const p of ['catnip', 'scissors', 'wand', 'undo'] as PropType[]) {
      const cnt = this.root.querySelector(`#cnt-${p}`);
      if (cnt) cnt.textContent = String(this.save.props[p]);
      const btn = this.root.querySelector(`[data-prop="${p}"]`);
      if (btn) {
        btn.classList.toggle('active', st.activePropMode === p);
        btn.classList.toggle('disabled', (p === 'catnip' && st.catnipUsed) || this.save.props[p] <= 0);
      }
    }

    const banner = this.root.querySelector('#prop-mode-banner') as HTMLElement | null;
    if (banner) {
      if (st.activePropMode === 'wand' || st.activePropMode === 'scissors') {
        banner.style.display = 'flex';
        const msg = st.activePropMode === 'wand' ? tr.propHints.wandActive : tr.propHints.scissorsActive;
        banner.innerHTML = `<span>✨ ${msg}</span><button class="icon-btn" id="btn-cancel-prop" style="padding:2px 8px;">${tr.propHints.cancel}</button>`;
        banner.querySelector('#btn-cancel-prop')!.addEventListener('click', () => {
          this.engine?.cancelPropMode();
        });
      } else {
        banner.style.display = 'none';
      }
    }
  }

  /* ==================== MODALS ==================== */
  private renderModalOnly(): void {
    const shell = this.root.querySelector('.phone-shell') as HTMLElement | null;
    if (!shell) return;
    shell.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());
    this.renderModalInto(shell);
  }

  private renderModalInto(shell: HTMLElement): void {
    if (!this.modal) return;
    const tr = this.t();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const box = document.createElement('div');
    box.className = 'modal-box';
    backdrop.appendChild(box);

    if (this.modal.type === 'win' && this.engine) {
      const lvl = this.engine.state.level;
      const st = this.engine.state;
      const { stars, yarnEarned, attemptNum } = this.modal;
      const hasNext = !lvl.isDaily && lvl.id < CAMPAIGN_LEVELS.length;
      const overPar = st.propsUsed === 0 && st.movesCount > lvl.parMoves;
      const overAttempts = st.propsUsed === 0 && attemptNum > MAX_ATTEMPTS_FOR_THREE_STARS;

      box.innerHTML = `
        <div style="font-size:44px;line-height:1;">🧶✨</div>
        <h3 class="modal-title">${tr.win.title}</h3>
        <div class="modal-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        <p class="modal-sub">${
          stars === 3
            ? tr.win.perfectThreeStars
            : overAttempts
              ? tr.win.overAttemptsNote
              : overPar
                ? tr.win.overParNote
                : tr.win.subtitle
        }</p>
        <div style="display:flex;justify-content:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
          <span class="currency-pill">🧶 ${fmt(tr.win.yarnEarned, { n: yarnEarned })}</span>
          <span class="currency-pill">🐾 ${st.movesCount}/${lvl.parMoves}</span>
          <span class="currency-pill">🎯 #${attemptNum}</span>
          <span class="currency-pill">🖼️ ${lvl.names[this.save.language]}</span>
        </div>
        <div class="modal-actions">
          ${hasNext ? `<button class="wood-btn" id="m-next">▶ ${tr.win.nextLevel}</button>` : ''}
          ${lvl.isDaily ? `<button class="wood-btn pink" id="m-share">🖼️ ${tr.win.shareDaily}</button>` : ''}
          <button class="wood-btn small secondary" id="m-replay">↻ ${tr.win.replay}</button>
          <button class="wood-btn small sage" id="m-home">🐱 ${tr.win.backHome}</button>
        </div>
      `;

      box.querySelector('#m-next')?.addEventListener('click', () => {
        this.sound.playClick();
        this.startLevel(CAMPAIGN_LEVELS[lvl.id]);
      });
      box.querySelector('#m-share')?.addEventListener('click', () => {
        this.modal = {
          type: 'shareCard',
          level: lvl,
          stars,
          moves: this.engine!.state.movesCount,
          dateStr: lvl.dailyDate,
        };
        this.renderModalOnly();
      });
      box.querySelector('#m-replay')!.addEventListener('click', () => {
        this.sound.playClick();
        this.startLevel(lvl);
      });
      box.querySelector('#m-home')!.addEventListener('click', () => {
        this.sound.playClick();
        this.exitToHome('cafe');
      });
    } else if (this.modal.type === 'lose' && this.engine) {
      const lvl = this.engine.state.level;
      const canRevive = !this.engine.state.revivedUsed;
      const outOfLives = !lvl.isDaily && this.save.lives <= 0;

      box.innerHTML = `
        <div style="font-size:44px;line-height:1;">😵‍💫🧶</div>
        <h3 class="modal-title">${tr.lose.title}</h3>
        <p class="modal-sub">${tr.lose.subtitle}</p>
        ${
          !lvl.isDaily
            ? `<div class="currency-pill" style="margin-bottom:8px;">${fmt(tr.lose.lifeLostNote, { n: this.save.lives })}</div>`
            : ''
        }
        ${
          this.modal.reviving
            ? `<div style="font-weight:800;font-size:13px;color:var(--accent-orange);">${tr.lose.revivingAd}</div>
               <div class="revive-bar"><div class="revive-bar-fill" id="revive-fill"></div></div>`
            : `<div class="modal-actions">
                ${
                  canRevive
                    ? `<button class="wood-btn" id="m-revive">🎬 ${tr.lose.reviveBtn}</button>
                       <div style="font-size:11px;color:var(--ink-soft);margin-top:-4px;">${tr.lose.reviveSub}</div>`
                    : ''
                }
                ${
                  outOfLives
                    ? `<button class="wood-btn pink" id="m-refill">${tr.lose.refillLivesBtn}</button>`
                    : `<button class="wood-btn secondary" id="m-retry">↻ ${tr.lose.retry}</button>`
                }
                <button class="wood-btn small sage" id="m-back">🗺️ ${tr.lose.backHome}</button>
              </div>`
        }
      `;

      if (this.modal.reviving) {
        requestAnimationFrame(() => {
          const fill = box.querySelector('#revive-fill') as HTMLElement | null;
          if (fill) fill.style.width = '100%';
        });
      } else {
        box.querySelector('#m-revive')?.addEventListener('click', () => {
          this.sound.playClick();
          this.modal = { type: 'lose', reviving: true };
          this.renderModalOnly();
          window.setTimeout(() => {
            if (this.engine) {
              this.engine.reviveAfterLose();
              this.sound.playMeow(1.15);
              this.modal = null;
              this.renderModalOnly();
            }
          }, 1550);
        });
        box.querySelector('#m-refill')?.addEventListener('click', () => {
          if (this.save.yarnCurrency >= LIFE_REFILL_YARN_COST) {
            this.save.yarnCurrency -= LIFE_REFILL_YARN_COST;
            this.save.lives = this.save.maxLives;
            persistSaveData(this.save);
            this.sound.playWin();
            this.startLevel(lvl);
          } else {
            this.showToast(tr.cafeView.notEnoughYarn);
          }
        });
        box.querySelector('#m-retry')?.addEventListener('click', () => {
          this.sound.playClick();
          this.startLevel(lvl);
        });
        box.querySelector('#m-back')!.addEventListener('click', () => {
          this.sound.playClick();
          this.exitToHome('levels');
        });
      }
    } else if (this.modal.type === 'noLives') {
      box.innerHTML = `
        <div style="font-size:44px;line-height:1;">💔🧶</div>
        <h3 class="modal-title">❤️ 0 / ${this.save.maxLives}</h3>
        <p class="modal-sub">${tr.lose.noLivesLeft}</p>
        <div class="modal-actions">
          <button class="wood-btn pink" id="m-refill-nl">${tr.lose.refillLivesBtn}</button>
          <button class="wood-btn small secondary" id="m-close-nl">✕</button>
        </div>
      `;
      box.querySelector('#m-refill-nl')!.addEventListener('click', () => {
        if (this.save.yarnCurrency >= LIFE_REFILL_YARN_COST) {
          this.save.yarnCurrency -= LIFE_REFILL_YARN_COST;
          this.save.lives = this.save.maxLives;
          persistSaveData(this.save);
          this.sound.playWin();
          this.modal = null;
          this.render();
        } else {
          this.showToast(tr.cafeView.notEnoughYarn);
        }
      });
      box.querySelector('#m-close-nl')!.addEventListener('click', () => {
        this.modal = null;
        this.renderModalOnly();
      });
    } else if (this.modal.type === 'mechanic') {
      const tag = this.modal.tag;
      box.innerHTML = `
        <div style="font-size:40px;margin-bottom:4px;">${MECHANIC_ICONS[tag]}</div>
        <h3 class="modal-title">${tr.mechanics[tag]}</h3>
        <p class="modal-sub">${tr.mechanicHints[tag]}</p>
        <div class="modal-actions">
          <button class="wood-btn small" id="m-ok">OK</button>
        </div>
      `;
      box.querySelector('#m-ok')!.addEventListener('click', () => {
        this.modal = null;
        this.renderModalOnly();
      });
    } else if (this.modal.type === 'albumDetail') {
      const lvl = this.modal.level;
      const entry = this.save.album[lvl.id];
      box.innerHTML = `
        <h3 class="modal-title">#${lvl.id} ${lvl.names[this.save.language]}</h3>
        <div id="album-big-hoop" style="display:flex;justify-content:center;margin:8px 0;"></div>
        <div class="modal-stars" style="font-size:26px;">${'★'.repeat(entry?.stars ?? 3)}${'☆'.repeat(3 - (entry?.stars ?? 3))}</div>
        <div class="modal-actions">
          <button class="wood-btn small pink" id="m-card">🖼️ ${tr.albumView.shareCard}</button>
          <button class="wood-btn small" id="m-play">▶ ${tr.albumView.playAgain}</button>
          <button class="wood-btn small secondary" id="m-close">✕</button>
        </div>
      `;
      const c = document.createElement('canvas');
      c.width = 280;
      c.height = 280;
      c.style.width = '180px';
      c.style.height = '180px';
      drawMiniArtwork(c.getContext('2d')!, 280, 280, lvl, true);
      box.querySelector('#album-big-hoop')!.appendChild(c);

      box.querySelector('#m-card')!.addEventListener('click', () => {
        this.modal = {
          type: 'shareCard',
          level: lvl,
          stars: entry?.stars ?? 3,
          moves: entry?.bestMoves ?? 10,
        };
        this.renderModalOnly();
      });
      box.querySelector('#m-play')!.addEventListener('click', () => {
        this.sound.playClick();
        this.startLevel(lvl);
      });
      box.querySelector('#m-close')!.addEventListener('click', () => {
        this.modal = null;
        this.renderModalOnly();
      });
    } else if (this.modal.type === 'shareCard') {
      const m = this.modal;
      const dataUrl = renderShareCardDataUrl({
        level: m.level,
        stars: m.stars,
        moves: m.moves,
        language: this.save.language,
        streak: m.dateStr ? this.save.dailyStreak : undefined,
        dateStr: m.dateStr,
      });

      box.innerHTML = `
        <h3 class="modal-title">🧶 ${tr.dailyView.title}</h3>
        <img class="share-preview-img" src="${dataUrl}" alt="Yarn Cats Share Card" />
        <div class="modal-actions">
          <button class="wood-btn small" id="m-dl">⬇ ${tr.dailyView.downloadCard}</button>
          <button class="wood-btn small secondary" id="m-copy">📋 ${tr.dailyView.copyShareText}</button>
          <button class="wood-btn small sage" id="m-close">✕</button>
        </div>
      `;

      box.querySelector('#m-dl')!.addEventListener('click', () => {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `yarn-cats-${m.dateStr ?? `lv${m.level.id}`}.png`;
        a.click();
      });
      box.querySelector('#m-copy')!.addEventListener('click', () => {
        const txt = buildSharePostText({
          level: m.level,
          stars: m.stars,
          moves: m.moves,
          language: this.save.language,
          streak: m.dateStr ? this.save.dailyStreak : undefined,
          dateStr: m.dateStr,
        });
        void navigator.clipboard?.writeText(txt);
        this.showToast(tr.dailyView.copied);
      });
      box.querySelector('#m-close')!.addEventListener('click', () => {
        this.modal = null;
        this.renderModalOnly();
      });
    }

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && this.modal?.type !== 'win' && this.modal?.type !== 'lose') {
        this.modal = null;
        this.renderModalOnly();
      }
    });

    shell.appendChild(backdrop);
  }
}
