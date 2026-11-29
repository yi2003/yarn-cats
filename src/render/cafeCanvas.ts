import { ALL_YARN_COLORS } from '../core/colors';
import type { YarnColorId } from '../core/types';
import { drawPlushCat, drawRoundedRect, drawYarnBall } from './sprites';

interface CafeCat {
  color: YarnColorId;
  x: number;
  y: number;
  targetX: number;
  sleeping: boolean;
  hopUntil: number;
  hearts: Array<{ x: number; y: number; born: number }>;
  scale: number;
}

export class CatCafeRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 360;
  private height = 220;
  private rafId: number | null = null;
  private cats: CafeCat[] = [];
  private getCosmetics: () => { skinId: string; hatId: string; unlockedCount: number };
  private onPetCat: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    getCosmetics: () => { skinId: string; hatId: string; unlockedCount: number },
    onPetCat: () => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Cafe canvas context missing');
    this.ctx = ctx;
    this.getCosmetics = getCosmetics;
    this.onPetCat = onPetCat;

    this.initCats();
    this.bindInput();
    this.resize();
    this.start();
  }

  private initCats(): void {
    const spots = [
      { x: 0.17, y: 0.76, sleep: false, scale: 0.92 },
      { x: 0.36, y: 0.81, sleep: true, scale: 0.88 },
      { x: 0.54, y: 0.74, sleep: false, scale: 0.95 },
      { x: 0.74, y: 0.8, sleep: false, scale: 0.9 },
      { x: 0.88, y: 0.74, sleep: true, scale: 0.85 },
      { x: 0.25, y: 0.44, sleep: false, scale: 0.8 },
      { x: 0.62, y: 0.44, sleep: true, scale: 0.8 },
      { x: 0.83, y: 0.44, sleep: false, scale: 0.78 },
    ];
    this.cats = ALL_YARN_COLORS.map((color, i) => ({
      color,
      x: spots[i].x,
      y: spots[i].y,
      targetX: spots[i].x,
      sleeping: spots[i].sleep,
      hopUntil: 0,
      hearts: [],
      scale: spots[i].scale,
    }));
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(280, Math.floor(rect.width));
    const h = Math.max(190, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private bindInput(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const now = performance.now();

      for (const cat of this.cats) {
        const cx = cat.x * this.width;
        const cy = cat.y * this.height;
        if (Math.hypot(px - cx, py - cy) < 34) {
          cat.sleeping = false;
          cat.hopUntil = now + 450;
          cat.hearts.push({ x: cx, y: cy - 22, born: now });
          this.onPetCat();
          return;
        }
      }
    });
  }

  public destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
  }

  private start(): void {
    const tick = (now: number) => {
      this.render(now);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private render(now: number): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const { skinId, hatId } = this.getCosmetics();

    ctx.clearRect(0, 0, w, h);

    // Cozy warm cafe wall
    ctx.fillStyle = '#f8ecd9';
    ctx.fillRect(0, 0, w, h);

    // Subtle wallpaper vertical stripes
    ctx.fillStyle = 'rgba(218, 185, 146, 0.2)';
    for (let x = 0; x < w; x += 28) {
      ctx.fillRect(x, 0, 12, h * 0.65);
    }

    // Sunny cafe window
    const winX = w * 0.34;
    const winY = 18;
    const winW = w * 0.32;
    const winH = h * 0.36;
    ctx.fillStyle = '#d7ecfa';
    drawRoundedRect(ctx, winX, winY, winW, winH, 12);
    ctx.fill();
    // Sunbeams
    ctx.fillStyle = 'rgba(255, 246, 200, 0.55)';
    ctx.beginPath();
    ctx.arc(winX + winW * 0.72, winY + winH * 0.3, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9b6b3e';
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, winX, winY, winW, winH, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(winX + winW / 2, winY);
    ctx.lineTo(winX + winW / 2, winY + winH);
    ctx.moveTo(winX, winY + winH / 2);
    ctx.lineTo(winX + winW, winY + winH / 2);
    ctx.stroke();

    // Wooden cat shelves
    ctx.fillStyle = '#b98552';
    ctx.strokeStyle = '#6c4520';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, w * 0.08, h * 0.5, w * 0.32, 9, 4);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, w * 0.52, h * 0.5, w * 0.4, 9, 4);
    ctx.fill();
    ctx.stroke();

    // Wooden cafe floor
    ctx.fillStyle = '#d8b083';
    ctx.fillRect(0, h * 0.64, w, h * 0.36);
    ctx.strokeStyle = '#8b5e34';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.64);
    ctx.lineTo(w, h * 0.64);
    ctx.stroke();

    // Floor planks
    ctx.strokeStyle = 'rgba(139, 94, 52, 0.25)';
    ctx.lineWidth = 1.2;
    for (let y = h * 0.73; y < h; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Cozy braided rug on floor
    ctx.fillStyle = '#e8c4c9';
    ctx.strokeStyle = '#b4747e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.84, w * 0.34, h * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Scattered yarn balls on the rug
    drawYarnBall(ctx, w * 0.44, h * 0.89, 10, 'orange', now * 0.0012);
    drawYarnBall(ctx, w * 0.63, h * 0.88, 9, 'pink', -now * 0.001);
    drawYarnBall(ctx, w * 0.12, h * 0.87, 9, 'blue', now * 0.0008);

    // Cute awning scallops at top
    const stripeW = 26;
    for (let i = 0; i * stripeW < w + stripeW; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#e3968e' : '#fbf3e6';
      ctx.beginPath();
      ctx.arc(i * stripeW + stripeW / 2, 0, stripeW / 2, 0, Math.PI);
      ctx.fill();
    }

    // Gentle cat wandering on floor
    for (let i = 0; i < this.cats.length; i++) {
      const cat = this.cats[i];
      if (!cat.sleeping && i < 5) {
        if (Math.abs(cat.x - cat.targetX) < 0.005) {
          if (Math.random() < 0.004) {
            cat.targetX = 0.14 + Math.random() * 0.72;
          }
        } else {
          cat.x += Math.sign(cat.targetX - cat.x) * 0.0006;
        }
      }
    }

    // Draw cats sorted by Y
    const sorted = [...this.cats].sort((a, b) => a.y - b.y);
    for (const cat of sorted) {
      const cx = cat.x * w;
      let cy = cat.y * h;
      if (now < cat.hopUntil) {
        const p = 1 - (cat.hopUntil - now) / 450;
        cy -= Math.sin(p * Math.PI) * 18;
      }

      drawPlushCat(ctx, cx, cy, cat.scale, {
        color: cat.color,
        remaining: 0,
        sleeping: cat.sleeping,
        skinId,
        hatId,
        showCollarNumber: false,
        time: now,
      });

      // Floating hearts when petted
      for (let hi = cat.hearts.length - 1; hi >= 0; hi--) {
        const ht = cat.hearts[hi];
        const age = now - ht.born;
        if (age > 900) {
          cat.hearts.splice(hi, 1);
          continue;
        }
        const prog = age / 900;
        ctx.save();
        ctx.globalAlpha = 1 - prog;
        ctx.fillStyle = '#e85a6f';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('♥', ht.x + Math.sin(prog * 6) * 5, ht.y - prog * 28);
        ctx.restore();
      }
    }
  }
}
