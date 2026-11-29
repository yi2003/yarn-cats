import { YARN_PALETTE } from '../core/colors';
import type { EngineEvent, GameEngine } from '../core/engine';
import { getNightBellLamps, isCellExposed, isTrayCatColorVisible } from '../core/rules';
import type { YarnColorId } from '../core/types';
import {
  drawNaughtyDog,
  drawPlushCat,
  drawQuiltedBackground,
  drawRoundedRect,
  drawSweaterButton,
  drawYarnBall,
  drawYarnStitch,
} from './sprites';

interface YarnStrandAnim {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: YarnColorId;
  createdAt: number;
  duration: number;
}

interface PuffParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface CatJumpAnim {
  catId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  createdAt: number;
  duration: number;
}

interface CushionRect {
  cx: number;
  cy: number;
  r: number;
}

interface TraySlotHit {
  col: number;
  row: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface GameCanvasCallbacks {
  onTapTrayCat: (col: number, row: number) => void;
  onTapCanvasCell: (row: number, col: number) => void;
  getCosmetics: () => { skinId: string; hatId: string };
}

export class GameCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private engine: GameEngine;
  private callbacks: GameCanvasCallbacks;

  private width = 390;
  private height = 640;
  private rafId: number | null = null;
  private unsubEngine: (() => void) | null = null;

  // Layout cache for hit testing and animation coordinates
  private hoopCenter = { x: 195, y: 200, r: 120 };
  private gridOrigin = { x: 100, y: 100, cellSize: 20 };
  private cushionRects: CushionRect[] = [];
  private trayHits: TraySlotHit[] = [];
  private trayRect = { x: 14, y: 420, w: 362, h: 190 };

  // Live animations
  private strands: YarnStrandAnim[] = [];
  private particles: PuffParticle[] = [];
  private jumps: CatJumpAnim[] = [];
  private dogFlyAway: { x: number; y: number; vx: number; vy: number; createdAt: number } | null = null;
  private hoverTray: { col: number; row: number } | null = null;
  private winAnimStart: number | null = null;
  private loseAnimStart: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    engine: GameEngine,
    callbacks: GameCanvasCallbacks
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.engine = engine;
    this.callbacks = callbacks;

    this.bindInput();
    this.unsubEngine = this.engine.on((ev) => this.handleEngineEvent(ev));
    this.resize();
    this.startLoop();
  }

  public destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.unsubEngine) this.unsubEngine();
    window.removeEventListener('resize', this.onResizeBound);
  }

  private onResizeBound = () => this.resize();

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(460, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.computeLayout();
  }

  private computeLayout(): void {
    const w = this.width;
    const h = this.height;
    const level = this.engine.state.level;

    // 1. Embroidery Hoop (top ~48% of canvas area)
    const hoopR = Math.min(w * 0.415, h * 0.245);
    const hoopCx = w / 2;
    const hoopCy = Math.max(hoopR + 18, h * 0.265);
    this.hoopCenter = { x: hoopCx, y: hoopCy, r: hoopR };

    const usable = hoopR * 1.44;
    const cellSize = Math.floor(Math.min(usable / level.cols, usable / level.rows));
    const gridW = cellSize * level.cols;
    const gridH = cellSize * level.rows;
    this.gridOrigin = {
      x: hoopCx - gridW / 2,
      y: hoopCy - gridH / 2,
      cellSize,
    };

    // 2. Cat Cushions Row (middle ~16%)
    const count = this.engine.state.maxCushions;
    const sidePad = 14;
    const availW = w - sidePad * 2;
    const gap = count >= 6 ? 6 : 8;
    const r = Math.min((availW - gap * (count - 1)) / (count * 2), 34, h * 0.058);
    const totalRowW = count * r * 2 + (count - 1) * gap;
    const startX = (w - totalRowW) / 2 + r;
    const cushionCy = hoopCy + hoopR + r + Math.max(14, h * 0.028);

    this.cushionRects = [];
    for (let i = 0; i < count; i++) {
      this.cushionRects.push({
        cx: startX + i * (r * 2 + gap),
        cy: cushionCy,
        r,
      });
    }

    // 3. Wooden Cat Bed Tray (bottom area)
    const trayTop = cushionCy + r + Math.max(14, h * 0.025);
    const trayMarginX = 12;
    const trayH = Math.max(138, h - trayTop - 10);
    this.trayRect = {
      x: trayMarginX,
      y: trayTop,
      w: w - trayMarginX * 2,
      h: trayH,
    };
  }

  private getCellCenter(row: number, col: number): { x: number; y: number } {
    return {
      x: this.gridOrigin.x + (col + 0.5) * this.gridOrigin.cellSize,
      y: this.gridOrigin.y + (row + 0.5) * this.gridOrigin.cellSize,
    };
  }

  private handleEngineEvent(ev: EngineEvent): void {
    const now = performance.now();
    if (ev.type === 'stateChange') {
      this.computeLayout();
      if (this.engine.state.status === 'playing') {
        this.winAnimStart = null;
        this.loseAnimStart = null;
      }
      return;
    }

    if (ev.type === 'catJump') {
      this.computeLayout();
      for (const item of ev.cats) {
        const target = this.cushionRects[item.cushionIndex];
        const hit = this.trayHits.find((h) => h.col === item.fromCol && h.row === item.fromRow);
        if (target) {
          this.jumps.push({
            catId: item.cat.id,
            fromX: hit?.cx ?? this.width / 2,
            fromY: hit?.cy ?? this.trayRect.y + 45,
            toX: target.cx,
            toY: target.cy,
            createdAt: now,
            duration: 210,
          });
        }
      }
      return;
    }

    if (ev.type === 'yarnPull') {
      const from = this.getCellCenter(ev.row, ev.col);
      const cushion = this.cushionRects[ev.cushionIndex];
      const pal = YARN_PALETTE[ev.color];
      if (cushion) {
        this.strands.push({
          fromX: from.x,
          fromY: from.y,
          toX: cushion.cx,
          toY: cushion.cy,
          color: ev.color,
          createdAt: now,
          duration: 230,
        });
      }
      this.spawnPuff(from.x, from.y, pal.base, 6);
      if (ev.catFinished && cushion) {
        this.spawnPuff(cushion.cx, cushion.cy, '#ffe47a', 12);
      }
      return;
    }

    if (ev.type === 'buttonPop') {
      const pos = this.getCellCenter(ev.row, ev.col);
      this.spawnPuff(pos.x, pos.y, '#f5d184', 14);
      return;
    }

    if (ev.type === 'dogScare' && ev.cells.length > 0) {
      const avgR = ev.cells.reduce((s, p) => s + p.row, 0) / ev.cells.length;
      const avgC = ev.cells.reduce((s, p) => s + p.col, 0) / ev.cells.length;
      const pos = this.getCellCenter(avgR, avgC);
      this.dogFlyAway = { x: pos.x, y: pos.y, vx: 4.5, vy: -5.2, createdAt: now };
      this.spawnPuff(pos.x, pos.y, '#fff5e4', 14);
      return;
    }

    if (ev.type === 'scissorsSnip') {
      for (const c of ev.cells) {
        const pos = this.getCellCenter(c.row, c.col);
        this.spawnPuff(pos.x, pos.y, YARN_PALETTE[c.color].light, 8);
      }
      return;
    }

    if (ev.type === 'catnipAdd') {
      this.computeLayout();
      const c = this.cushionRects[ev.newCushionIndex];
      if (c) this.spawnPuff(c.cx, c.cy, '#7fd17c', 16);
      return;
    }

    if (ev.type === 'win') {
      this.winAnimStart = now;
      this.spawnPuff(this.hoopCenter.x, this.hoopCenter.y, '#ffd75e', 26);
      return;
    }

    if (ev.type === 'lose') {
      this.loseAnimStart = now;
      return;
    }
  }

  private spawnPuff(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const speed = 1.1 + Math.random() * 2.4;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.6,
        r: 2.5 + Math.random() * 3,
        color,
        life: 0,
        maxLife: 24 + Math.random() * 16,
      });
    }
  }

  private bindInput(): void {
    window.addEventListener('resize', this.onResizeBound);

    const getLocalPos = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    this.canvas.addEventListener('pointermove', (e) => {
      const { x, y } = getLocalPos(e);
      // Update hover cat
      let found: { col: number; row: number } | null = null;
      for (const h of this.trayHits) {
        if (Math.abs(x - h.cx) <= h.w * 0.5 && Math.abs(y - h.cy) <= h.h * 0.5) {
          found = { col: h.col, row: h.row };
          break;
        }
      }
      this.hoverTray = found;

      // Update cursor (no Night Mode hover peeking — bell lamps strictly follow rules!)
      if (found) {
        this.canvas.style.cursor = 'pointer';
      } else if (this.engine.state.activePropMode === 'scissors') {
        this.canvas.style.cursor = 'crosshair';
      } else {
        this.canvas.style.cursor = 'default';
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      const { x, y } = getLocalPos(e);

      // 1. Check Tray Cat hits (front rows checked first)
      for (const h of this.trayHits) {
        if (Math.abs(x - h.cx) <= h.w * 0.5 && Math.abs(y - h.cy) <= h.h * 0.5) {
          this.callbacks.onTapTrayCat(h.col, h.row);
          return;
        }
      }

      // 2. Check Embroidery Hoop Grid hits (Scissors / Night Bell focus)
      const col = Math.floor((x - this.gridOrigin.x) / this.gridOrigin.cellSize);
      const row = Math.floor((y - this.gridOrigin.y) / this.gridOrigin.cellSize);
      if (
        row >= 0 &&
        row < this.engine.state.level.rows &&
        col >= 0 &&
        col < this.engine.state.level.cols
      ) {
        this.callbacks.onTapCanvasCell(row, col);
      }
    });
  }

  private startLoop(): void {
    const loop = (now: number) => {
      this.render(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private render(now: number): void {
    const ctx = this.ctx;
    const state = this.engine.state;
    const cosmetics = this.callbacks.getCosmetics();

    // 1. Quilted fabric background
    drawQuiltedBackground(ctx, this.width, this.height, state.level.isNight);

    // 2. Wooden Embroidery Hoop
    this.drawEmbroideryHoop(ctx, now);

    // 3. Cat Cushions Row
    this.drawCushions(ctx, now, cosmetics);

    // 4. Wooden Cat Bed Tray
    this.drawCatTray(ctx, now, cosmetics);

    // 5. Animated flying yarn strands
    this.drawYarnStrands(ctx, now);

    // 6. Flying scared dog animation
    if (this.dogFlyAway) {
      const elapsed = now - this.dogFlyAway.createdAt;
      if (elapsed < 750) {
        const prog = elapsed / 750;
        const dx = this.dogFlyAway.x + this.dogFlyAway.vx * (elapsed / 16);
        const dy = this.dogFlyAway.y + this.dogFlyAway.vy * (elapsed / 16) + 0.14 * (elapsed / 16) ** 2;
        ctx.save();
        ctx.globalAlpha = 1 - prog;
        drawNaughtyDog(ctx, dx, dy, this.gridOrigin.cellSize * 1.9, now);
        ctx.restore();
      } else {
        this.dogFlyAway = null;
      }
    }

    // 7. Fluff particles
    this.updateAndDrawParticles(ctx);

    // 8. Victory rolling yarn ball / Defeat tangled yarn mess overlay on hoop
    if (state.status === 'won' && this.winAnimStart !== null) {
      this.drawVictoryYarnBall(ctx, now - this.winAnimStart);
    } else if (state.status === 'lost' && this.loseAnimStart !== null) {
      this.drawDefeatTangle(ctx, now - this.loseAnimStart);
    }
  }

  private drawEmbroideryHoop(ctx: CanvasRenderingContext2D, now: number): void {
    const { x: cx, y: cy, r } = this.hoopCenter;
    const state = this.engine.state;
    const level = state.level;

    ctx.save();

    // Outer shadow
    ctx.fillStyle = 'rgba(72, 42, 18, 0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy + 5, r + 11, 0, Math.PI * 2);
    ctx.fill();

    // Top brass tightening bracket screw
    ctx.fillStyle = '#c89e4b';
    ctx.strokeStyle = '#624317';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, cx - 16, cy - r - 18, 32, 14, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e7c36c';
    ctx.beginPath();
    ctx.arc(cx, cy - r - 11, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Outer wooden hoop ring
    const woodGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    woodGrad.addColorStop(0, '#c89763');
    woodGrad.addColorStop(0.5, '#a87645');
    woodGrad.addColorStop(1, '#8c5d32');
    ctx.fillStyle = woodGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5c3818';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Inner hoop bevel
    ctx.strokeStyle = '#dfb585';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.stroke();

    // Cream Aida Cross-Stitch Cloth inside hoop
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = level.isNight ? '#282f4e' : '#faf2e3';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // Subtle Aida weave grid
    const cs = this.gridOrigin.cellSize;
    ctx.strokeStyle = level.isNight ? 'rgba(130, 148, 204, 0.16)' : 'rgba(182, 152, 118, 0.25)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let gx = this.gridOrigin.x; gx <= this.gridOrigin.x + cs * level.cols; gx += cs) {
      ctx.moveTo(gx, cy - r);
      ctx.lineTo(gx, cy + r);
    }
    for (let gy = this.gridOrigin.y; gy <= this.gridOrigin.y + cs * level.rows; gy += cs) {
      ctx.moveTo(cx - r, gy);
      ctx.lineTo(cx + r, gy);
    }
    ctx.stroke();

    // Lace/stitch rim inside hoop
    ctx.strokeStyle = level.isNight ? 'rgba(205, 212, 245, 0.25)' : 'rgba(196, 158, 120, 0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw Yarn Stitches & Sweater Buttons!
    const scissorsMode = state.activePropMode === 'scissors';
    for (const cell of state.cells) {
      const px = this.gridOrigin.x + cell.col * cs;
      const py = this.gridOrigin.y + cell.row * cs;

      if (cell.kind === 'yarn' && cell.color && cell.layers > 0) {
        const exposed = isCellExposed(state.cells, level.rows, level.cols, cell, state.dog);
        const lit = this.engine.isCellLit(cell.row, cell.col);
        drawYarnStitch(ctx, px, py, cs, cell.color, cell.layers, exposed, lit, now);

        if (scissorsMode && exposed) {
          ctx.strokeStyle = '#ffdf5c';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        }
      } else if (cell.kind === 'button') {
        drawSweaterButton(ctx, px, py, cs, cell.buttonColor ?? 'gold', now);
      }
    }

    // Draw Naughty Dog on top of its pinned cells!
    if (state.dog && state.dog.active && state.dog.cells.length > 0) {
      const avgR = state.dog.cells.reduce((s, p) => s + p.row, 0) / state.dog.cells.length;
      const avgC = state.dog.cells.reduce((s, p) => s + p.col, 0) / state.dog.cells.length;
      const dogCenter = this.getCellCenter(avgR, avgC);
      drawNaughtyDog(ctx, dogCenter.x, dogCenter.y, cs * 2.15, now);
    }

    // Night mode cozy warm bell lantern aura — renders EXACT 2.0+0.5*cats lamp from rules.ts (never full-hoop flood!)
    if (level.isNight) {
      const lamps = getNightBellLamps(level.rows, level.cols, state.cushions, state.bellFocus);
      for (const lamp of lamps) {
        const lx = this.gridOrigin.x + (lamp.col + 0.5) * cs;
        const ly = this.gridOrigin.y + (lamp.row + 0.5) * cs;
        const lr = lamp.radius * cs;
        const grad = ctx.createRadialGradient(lx, ly, cs * 0.25, lx, ly, lr);
        grad.addColorStop(0, 'rgba(255, 224, 130, 0.28)');
        grad.addColorStop(0.75, 'rgba(255, 224, 130, 0.1)');
        grad.addColorStop(1, 'rgba(255, 224, 130, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Inner hoop shadow rim
    ctx.strokeStyle = 'rgba(72, 42, 18, 0.38)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawCushions(
    ctx: CanvasRenderingContext2D,
    now: number,
    cosmetics: { skinId: string; hatId: string }
  ): void {
    const state = this.engine.state;
    const isNight = state.level.isNight;

    for (let i = 0; i < this.cushionRects.length; i++) {
      const c = this.cushionRects[i];
      const cat = state.cushions[i];
      const isExtraCatnip = i >= state.level.defaultCushions;

      ctx.save();
      // Cushion shadow
      ctx.fillStyle = 'rgba(72, 42, 18, 0.22)';
      ctx.beginPath();
      ctx.arc(c.cx, c.cy + 3, c.r + 1, 0, Math.PI * 2);
      ctx.fill();

      // Woven braided outer ring
      ctx.fillStyle = isExtraCatnip ? '#b8d7a6' : '#e4cfb3';
      ctx.strokeStyle = isExtraCatnip ? '#4d7a47' : '#8c643c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner soft fabric mat
      ctx.fillStyle = isExtraCatnip ? '#e2f2d8' : '#f4e8d6';
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, c.r * 0.78, 0, Math.PI * 2);
      ctx.fill();

      // Dashed stitch circle
      ctx.strokeStyle = isExtraCatnip ? 'rgba(77,122,71,0.5)' : 'rgba(150, 110, 72, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, c.r * 0.87, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw Cat on cushion (with smooth jump interpolation if recently placed!)
      if (cat) {
        let drawX = c.cx;
        let drawY = c.cy + 1;

        const jumpIdx = this.jumps.findIndex((j) => j.catId === cat.id);
        if (jumpIdx !== -1) {
          const j = this.jumps[jumpIdx];
          const p = Math.min(1, (now - j.createdAt) / j.duration);
          if (p >= 1) {
            this.jumps.splice(jumpIdx, 1);
          } else {
            const ease = 1 - (1 - p) * (1 - p);
            drawX = j.fromX + (j.toX - j.fromX) * ease;
            drawY = j.fromY + (j.toY - j.fromY) * ease - Math.sin(p * Math.PI) * 32;
          }
        }

        const catScale = Math.min(0.92, (c.r * 1.48) / 46);
        drawPlushCat(ctx, drawX, drawY, catScale, {
          color: cat.color,
          remaining: cat.remaining,
          sleeping: cat.state === 'sleeping',
          angry: cat.state === 'angry',
          sleepTurns: cat.sleepTurns,
          sleepThreshold: state.level.sleepThreshold,
          angryTurnsLeft: cat.angryTurnsLeft,
          isBrave: cat.isBrave,
          isNightBell: isNight,
          pulledCount: cat.pulledCount,
          skinId: cosmetics.skinId,
          hatId: cosmetics.hatId,
          time: now,
        });
      }

      ctx.restore();
    }
  }

  private drawCatTray(
    ctx: CanvasRenderingContext2D,
    now: number,
    cosmetics: { skinId: string; hatId: string }
  ): void {
    const state = this.engine.state;
    const { x, y, w, h } = this.trayRect;
    this.trayHits = [];

    ctx.save();

    // Tray drop shadow
    ctx.fillStyle = 'rgba(65, 38, 16, 0.28)';
    drawRoundedRect(ctx, x, y + 4, w, h, 16);
    ctx.fill();

    // Wooden outer frame (matching reference wooden cat-bed crate!)
    const frameGrad = ctx.createLinearGradient(x, y, x, y + h);
    frameGrad.addColorStop(0, '#c28f5c');
    frameGrad.addColorStop(1, '#98663a');
    ctx.fillStyle = frameGrad;
    drawRoundedRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = '#5d3819';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Inner cozy padded linen bed
    const pad = 10;
    const innerX = x + pad;
    const innerY = y + pad;
    const innerW = w - pad * 2;
    const innerH = h - pad * 2 - 8;
    ctx.fillStyle = state.level.isNight ? '#353d63' : '#f1e1c8';
    drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(93, 56, 25, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Carved paw prints on bottom wood plank
    ctx.fillStyle = 'rgba(92, 54, 24, 0.45)';
    for (const px of [x + w * 0.24, x + w * 0.76]) {
      const py = y + h - 9;
      ctx.beginPath();
      ctx.ellipse(px, py + 1.5, 4.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const [dx, dy] of [
        [-4.5, -2],
        [-1.5, -3.5],
        [1.5, -3.5],
        [4.5, -2],
      ]) {
        ctx.beginPath();
        ctx.arc(px + dx, py + dy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw Columns of Cats: Lv 1-30 show up to 4 rows; Lv 31-60 ONLY show front 2 rows!
    const colCount = state.trayColumns.length;
    const colW = innerW / colCount;
    const maxVisibleRows = state.level.visibleTrayRows ?? 4;
    const rowStepY =
      maxVisibleRows === 2
        ? Math.min(58, (innerH - 28) / 2)
        : Math.min(44, (innerH - 12) / maxVisibleRows);
    const catScale = Math.min(0.94, (colW * 0.85) / 52, (rowStepY * 1.1) / 48);
    const wandActive = state.activePropMode === 'wand';

    // Track twin positions so we can draw adorable ribbon connecting twins!
    const catScreenPositions = new Map<string, { x: number; y: number }>();

    // First compute positions
    for (let col = 0; col < colCount; col++) {
      const column = state.trayColumns[col];
      const visCount = Math.min(maxVisibleRows, column.length);
      for (let row = 0; row < visCount; row++) {
        const cx = innerX + (col + 0.5) * colW;
        const cy = innerY + 30 + row * rowStepY;
        catScreenPositions.set(column[row].id, { x: cx, y: cy });
        this.trayHits.push({
          col,
          row,
          cx,
          cy,
          w: colW * 0.94,
          h: rowStepY * 0.96,
        });
      }
    }

    // Draw twin ribbons underneath cats
    const drawnPairs = new Set<string>();
    for (const column of state.trayColumns) {
      for (const cat of column) {
        if (!cat.twinPartnerId) continue;
        const pairKey = [cat.id, cat.twinPartnerId].sort().join(':');
        if (drawnPairs.has(pairKey)) continue;
        drawnPairs.add(pairKey);
        const p1 = catScreenPositions.get(cat.id);
        const p2 = catScreenPositions.get(cat.twinPartnerId);
        if (p1 && p2) {
          ctx.save();
          ctx.strokeStyle = '#e45c72';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y + 4);
          ctx.quadraticCurveTo((p1.x + p2.x) / 2, (p1.y + p2.y) / 2 - 12, p2.x, p2.y + 4);
          ctx.stroke();
          // Center bow knot
          const mx = (p1.x + p2.x) / 2;
          const my = (p1.y + p2.y) / 2 - 4;
          ctx.fillStyle = '#ff8598';
          ctx.strokeStyle = '#6c2432';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Draw cats back-to-front so front row overlaps slightly naturally
    for (let row = maxVisibleRows - 1; row >= 0; row--) {
      for (let col = 0; col < colCount; col++) {
        const column = state.trayColumns[col];
        if (row >= column.length) continue;
        const cat = column[row];
        const pos = catScreenPositions.get(cat.id);
        if (!pos) continue;

        const isFront = row === 0;
        const isHovered = this.hoverTray?.col === col && this.hoverTray?.row === row;
        const pickable = (isFront || wandActive) && cat.unlocked;
        // Night Mode (v4): front-row cat faintly reveals its color once a matching lit stitch is illuminated!
        // Unlit front-row cats & all back-row cats stay shadowed!
        const simBoard = this.engine.asSimBoard();
        const colorVisibleInNight = isTrayCatColorVisible(simBoard, row, cat.color);
        const hideColorInNight = state.level.isNight && !colorVisibleInNight;
        const faintRevealInNight = state.level.isNight && isFront && colorVisibleInNight;
        const hideNumberInNight = state.level.isNight && row >= 1;

        // Subtle front-row pillow highlight (warm lantern glimmer when faint-revealed in Night Mode!)
        if (isFront && cat.unlocked) {
          ctx.fillStyle = wandActive
            ? 'rgba(186, 148, 232, 0.25)'
            : faintRevealInNight
              ? 'rgba(255, 226, 132, 0.35)'
              : 'rgba(255, 248, 224, 0.45)';
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y + 15 * catScale, 20 * catScale, 7 * catScale, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        drawPlushCat(ctx, pos.x, pos.y, catScale * (isHovered && pickable ? 1.07 : 1), {
          color: cat.color,
          remaining: cat.remaining,
          hiddenColor: hideColorInNight,
          faintNightReveal: faintRevealInNight,
          hideCollarNumber: hideNumberInNight,
          locked: !cat.unlocked,
          isBrave: cat.isBrave,
          skinId: cosmetics.skinId,
          hatId: cosmetics.hatId,
          dimmed: !isFront && !wandActive,
          highlight: wandActive && cat.unlocked,
          time: now,
        });
      }
    }

    // Show hidden-queue blanket badge if column has > maxVisibleRows cats
    // (In Feather Wand mode, tapping the hidden-queue badge picks the next hidden cat at row = maxVisibleRows!)
    for (let col = 0; col < colCount; col++) {
      const extra = state.trayColumns[col].length - maxVisibleRows;
      if (extra > 0) {
        const bx = innerX + (col + 0.5) * colW;
        const by = innerY + innerH - 13;
        const hasHiddenBrave = state.trayColumns[col].slice(maxVisibleRows).some((c) => c.isBrave);
        ctx.fillStyle = wandActive ? '#8d5db8' : '#7b502d';
        drawRoundedRect(ctx, bx - 24, by - 9, 48, 18, 8);
        ctx.fill();
        ctx.fillStyle = '#fff5e4';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hasHiddenBrave ? `★ +${extra}` : `🧶 +${extra}`, bx, by);

        if (wandActive) {
          this.trayHits.push({
            col,
            row: maxVisibleRows,
            cx: bx,
            cy: by,
            w: 52,
            h: 22,
          });
        }
      }
    }

    ctx.restore();
  }

  private drawYarnStrands(ctx: CanvasRenderingContext2D, now: number): void {
    for (let i = this.strands.length - 1; i >= 0; i--) {
      const s = this.strands[i];
      const p = (now - s.createdAt) / s.duration;
      if (p >= 1) {
        this.strands.splice(i, 1);
        continue;
      }

      const pal = YARN_PALETTE[s.color];
      const curX = s.fromX + (s.toX - s.fromX) * p;
      const curY = s.fromY + (s.toY - s.fromY) * p;
      const midX = (s.fromX + curX) / 2 + Math.sin(p * Math.PI * 3) * 18;
      const midY = (s.fromY + curY) / 2 - 22;

      ctx.save();
      ctx.globalAlpha = Math.max(0.15, 1 - p * 0.65);
      ctx.strokeStyle = pal.dark;
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.fromX, s.fromY);
      ctx.quadraticCurveTo(midX, midY, curX, curY);
      ctx.stroke();

      ctx.strokeStyle = pal.base;
      ctx.lineWidth = 3.6;
      ctx.stroke();

      ctx.strokeStyle = pal.light;
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
    }
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life++;
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.08;

      const alpha = 1 - pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * alpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawVictoryYarnBall(ctx: CanvasRenderingContext2D, elapsed: number): void {
    const { x: cx, y: cy, r } = this.hoopCenter;
    const grow = Math.min(1, elapsed / 420);
    const ease = 1 - (1 - grow) ** 3;
    const ballR = r * 0.48 * ease;
    const spin = elapsed * 0.004;

    ctx.save();
    // Cozy warm radiance
    const glow = ctx.createRadialGradient(cx, cy, ballR * 0.2, cx, cy, r * 0.85);
    glow.addColorStop(0, 'rgba(255, 234, 152, 0.55)');
    glow.addColorStop(1, 'rgba(255, 234, 152, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
    ctx.fill();

    // Rolling yarn tail
    ctx.strokeStyle = '#e87e2c';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + ballR * 0.7, cy + ballR * 0.5);
    ctx.bezierCurveTo(cx + ballR * 1.4, cy + ballR * 0.2, cx + ballR * 1.1, cy + ballR * 1.1, cx + ballR * 1.6, cy + ballR * 0.8);
    ctx.stroke();

    // Main rolled yarn ball
    const mainColor = this.engine.state.level.cells.find((c) => c.color)?.color ?? 'orange';
    drawYarnBall(ctx, cx, cy, Math.max(4, ballR), mainColor, spin);
    ctx.restore();
  }

  private drawDefeatTangle(ctx: CanvasRenderingContext2D, elapsed: number): void {
    const { x: cx, y: cy, r } = this.hoopCenter;
    const prog = Math.min(1, elapsed / 450);
    const colors: YarnColorId[] = ['orange', 'pink', 'blue', 'gold', 'lavender'];

    ctx.save();
    ctx.globalAlpha = 0.85 * prog;
    for (let i = 0; i < 12; i++) {
      const col = YARN_PALETTE[colors[i % colors.length]].base;
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const a0 = i * 0.65;
      const rad = r * 0.58 * prog;
      ctx.moveTo(cx + Math.cos(a0) * rad, cy + Math.sin(a0) * rad);
      ctx.bezierCurveTo(
        cx + Math.cos(a0 + 1.8) * rad * 1.2,
        cy + Math.sin(a0 + 1.3) * rad * 0.9,
        cx + Math.cos(a0 + 3.1) * rad * 0.8,
        cy + Math.sin(a0 + 2.7) * rad * 1.1,
        cx + Math.cos(a0 + 4.4) * rad,
        cy + Math.sin(a0 + 4.1) * rad
      );
      ctx.stroke();
    }
    ctx.restore();
  }
}
