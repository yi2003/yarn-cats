import { YARN_PALETTE } from '../core/colors';
import type { LevelDefinition, YarnColorId } from '../core/types';

export interface CatDrawOptions {
  color: YarnColorId;
  remaining: number;
  sleeping?: boolean;
  angry?: boolean;
  sleepTurns?: number;
  sleepThreshold?: number;
  angryTurnsLeft?: number;
  hiddenColor?: boolean;
  /** Faintly reveals front-row cat color in Night Mode when its stitch is illuminated! */
  faintNightReveal?: boolean;
  /** When true (Night back rows), hides collar number as '?' too */
  hideCollarNumber?: boolean;
  locked?: boolean;
  isBrave?: boolean;
  isNightBell?: boolean;
  pulledCount?: number;
  skinId?: string;
  hatId?: string;
  dimmed?: boolean;
  highlight?: boolean;
  time?: number;
  showCollarNumber?: boolean;
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Cozy quilted fabric background matching the reference concept art.
 */
export function drawQuiltedBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isNight: boolean
): void {
  ctx.save();
  ctx.fillStyle = isNight ? '#1f2544' : '#f3e5d2';
  ctx.fillRect(0, 0, w, h);

  // Diagonal quilted stitch lines
  ctx.strokeStyle = isNight ? 'rgba(130, 148, 210, 0.14)' : 'rgba(181, 142, 102, 0.22)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  const step = 36;
  ctx.beginPath();
  for (let x = -h; x < w + h; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.moveTo(x + h, 0);
    ctx.lineTo(x, h);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Decorative stitched pastel fabric patches along edges
  const patches = [
    { x: 14, y: 62, s: 34, rot: -0.22, col: isNight ? '#3c4373' : '#d6b289' },
    { x: w - 42, y: 84, s: 36, rot: 0.18, col: isNight ? '#4d3f6b' : '#e5b0b6' },
    { x: 10, y: h * 0.34, s: 30, rot: -0.15, col: isNight ? '#354866' : '#c6b1cd' },
    { x: w - 36, y: h * 0.48, s: 32, rot: 0.25, col: isNight ? '#365459' : '#b2c8b0' },
    { x: 16, y: h * 0.62, s: 28, rot: 0.12, col: isNight ? '#445275' : '#9eb8c7' },
    { x: w - 38, y: h * 0.66, s: 30, rot: -0.2, col: isNight ? '#594258' : '#e2ab87' },
  ];

  for (const p of patches) {
    ctx.save();
    ctx.translate(p.x + p.s / 2, p.y + p.s / 2);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.col;
    ctx.globalAlpha = isNight ? 0.55 : 0.72;
    drawRoundedRect(ctx, -p.s / 2, -p.s / 2, p.s, p.s, 4);
    ctx.fill();
    ctx.strokeStyle = isNight ? 'rgba(255,240,210,0.28)' : 'rgba(116, 77, 45, 0.38)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(-p.s / 2 + 3, -p.s / 2 + 3, p.s - 6, p.s - 6);
    ctx.restore();
  }

  // Subtle decorative paw prints
  const paws = [
    { x: w * 0.16, y: h * 0.14, rot: -0.35 },
    { x: w * 0.86, y: h * 0.24, rot: 0.3 },
    { x: w * 0.12, y: h * 0.49, rot: -0.2 },
  ];
  ctx.fillStyle = isNight ? 'rgba(235, 220, 175, 0.12)' : 'rgba(165, 128, 92, 0.18)';
  for (const pw of paws) {
    ctx.save();
    ctx.translate(pw.x, pw.y);
    ctx.rotate(pw.rot);
    ctx.beginPath();
    ctx.ellipse(0, 3, 6, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [dx, dy] of [
      [-6, -3],
      [-2, -6],
      [2, -6],
      [6, -3],
    ]) {
      ctx.beginPath();
      ctx.arc(dx, dy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Twinkling stars in night mode
  if (isNight) {
    ctx.fillStyle = 'rgba(255, 240, 180, 0.55)';
    for (let i = 0; i < 18; i++) {
      const sx = ((i * 89 + 23) % 100) * 0.01 * w;
      const sy = ((i * 53 + 17) % 100) * 0.01 * h;
      ctx.beginPath();
      ctx.arc(sx, sy, (i % 3 === 0 ? 1.8 : 1.1), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Tactile plump cross-stitch yarn knot cell!
 */
export function drawYarnStitch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colorId: YarnColorId,
  layers: number,
  exposed: boolean,
  lit: boolean,
  time = 0
): void {
  const pal = YARN_PALETTE[colorId];
  const pad = size * 0.07;
  const cx = x + size / 2;
  const cy = y + size / 2;
  const half = size / 2 - pad;

  ctx.save();

  const base = lit ? pal.base : '#444c6e';
  const dark = lit ? pal.dark : '#2b314c';
  const light = lit ? pal.light : '#626c94';

  // Soft fabric drop shadow
  ctx.fillStyle = 'rgba(72, 44, 22, 0.22)';
  drawRoundedRect(ctx, x + pad + 1, y + pad + 1.8, size - pad * 2, size - pad * 2, size * 0.26);
  ctx.fill();

  // Plump stitch cushion backing
  ctx.fillStyle = dark;
  drawRoundedRect(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, size * 0.28);
  ctx.fill();

  // Diagonal yarn loop 1 (\)
  ctx.lineCap = 'round';
  ctx.lineWidth = size * 0.34;
  ctx.strokeStyle = base;
  ctx.beginPath();
  ctx.moveTo(cx - half * 0.62, cy - half * 0.62);
  ctx.lineTo(cx + half * 0.62, cy + half * 0.62);
  ctx.stroke();

  // Diagonal yarn loop 2 (/)
  ctx.strokeStyle = base;
  ctx.beginPath();
  ctx.moveTo(cx + half * 0.62, cy - half * 0.62);
  ctx.lineTo(cx - half * 0.62, cy + half * 0.62);
  ctx.stroke();

  // Yarn twist highlight
  ctx.lineWidth = size * 0.11;
  ctx.strokeStyle = light;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.moveTo(cx + half * 0.5, cy - half * 0.52);
  ctx.lineTo(cx - half * 0.45, cy + half * 0.42);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Exposed perimeter subtle warm shimmer border
  if (exposed && lit) {
    const pulse = 0.45 + Math.sin(time * 0.005 + x * 0.1 + y * 0.1) * 0.2;
    ctx.strokeStyle = `rgba(255, 252, 240, ${pulse})`;
    ctx.lineWidth = 1.3;
    drawRoundedRect(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, size * 0.28);
    ctx.stroke();
  }

  // Knotted Yarn (layers === 2): chunky double-knot twist in the center!
  if (layers > 1) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#fff5e4';
    ctx.strokeStyle = '#5c361a';
    ctx.lineWidth = Math.max(1.4, size * 0.08);
    // Bow / double knot loops
    ctx.beginPath();
    ctx.ellipse(-size * 0.14, 0, size * 0.16, size * 0.12, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(size * 0.14, 0, size * 0.16, size * 0.12, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Center knot bead
    ctx.fillStyle = lit ? light : '#7a85ad';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Stitched wooden/pastel Sweater Button!
 */
export function drawSweaterButton(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colorId: YarnColorId = 'gold',
  time = 0
): void {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = size * 0.45;
  const pal = YARN_PALETTE[colorId];

  ctx.save();
  const pulse = 1 + Math.sin(time * 0.004) * 0.04;
  ctx.translate(cx, cy);
  ctx.scale(pulse, pulse);

  // Drop shadow
  ctx.fillStyle = 'rgba(65, 38, 16, 0.32)';
  ctx.beginPath();
  ctx.arc(1.2, 2, r, 0, Math.PI * 2);
  ctx.fill();

  // Outer rim
  ctx.fillStyle = pal.dark;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Inner dish
  ctx.fillStyle = pal.light;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#5c371c';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  // 4 button holes + X thread
  const hOff = r * 0.28;
  ctx.fillStyle = '#4e2e16';
  for (const [hx, hy] of [
    [-hOff, -hOff],
    [hOff, -hOff],
    [-hOff, hOff],
    [hOff, hOff],
  ]) {
    ctx.beginPath();
    ctx.arc(hx, hy, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#fff5e6';
  ctx.lineWidth = Math.max(1.5, r * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-hOff, -hOff);
  ctx.lineTo(hOff, hOff);
  ctx.moveTo(hOff, -hOff);
  ctx.lineTo(-hOff, hOff);
  ctx.stroke();

  ctx.restore();
}

/**
 * Chubby plush Naughty Dog sitting on pinned stitches!
 */
export function drawNaughtyDog(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  time = 0
): void {
  ctx.save();
  const bob = Math.sin(time * 0.006) * 2;
  ctx.translate(cx, cy + bob);

  const r = size * 0.44;

  // Shadow
  ctx.fillStyle = 'rgba(65, 38, 16, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.65, r * 0.92, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Floppy ears
  ctx.fillStyle = '#8b5732';
  ctx.strokeStyle = '#4e2d15';
  ctx.lineWidth = 2;
  const earWag = Math.sin(time * 0.01) * 0.12;
  ctx.save();
  ctx.translate(-r * 0.72, -r * 0.2);
  ctx.rotate(0.25 + earWag);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.2, r * 0.28, r * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(r * 0.72, -r * 0.2);
  ctx.rotate(-0.25 - earWag);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.2, r * 0.28, r * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Plump body & head
  ctx.fillStyle = '#d9a46b';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.25, r * 0.8, r * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e7b982';
  ctx.beginPath();
  ctx.arc(0, -r * 0.16, r * 0.68, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Eye patch
  ctx.fillStyle = '#a4693b';
  ctx.beginPath();
  ctx.ellipse(-r * 0.26, -r * 0.22, r * 0.24, r * 0.2, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Snout
  ctx.fillStyle = '#fbf2e3';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.04, r * 0.34, r * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#331d0e';
  ctx.beginPath();
  ctx.arc(-r * 0.24, -r * 0.22, r * 0.1, 0, Math.PI * 2);
  ctx.arc(r * 0.24, -r * 0.22, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-r * 0.21, -r * 0.25, r * 0.035, 0, Math.PI * 2);
  ctx.arc(r * 0.27, -r * 0.25, r * 0.035, 0, Math.PI * 2);
  ctx.fill();

  // Nose & playful pink tongue
  ctx.fillStyle = '#3a2214';
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.03, r * 0.14, r * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ec7a8c';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.18, r * 0.11, r * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5c3018';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Little paws resting on yarn
  ctx.fillStyle = '#fbf2e3';
  ctx.beginPath();
  ctx.ellipse(-r * 0.42, r * 0.62, r * 0.22, r * 0.14, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.42, r * 0.62, r * 0.22, r * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * Plump hand-wound Yarn Ball with curved threads!
 */
export function drawYarnBall(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  colorId: YarnColorId,
  spinAngle = 0
): void {
  const pal = YARN_PALETTE[colorId];
  ctx.save();
  ctx.translate(cx, cy);

  // Drop shadow
  ctx.fillStyle = 'rgba(72, 42, 18, 0.24)';
  ctx.beginPath();
  ctx.ellipse(1, radius * 0.85, radius * 0.85, radius * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(spinAngle);

  // Base sphere
  ctx.fillStyle = pal.base;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Clip wrapped yarn bands inside sphere
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();

  ctx.strokeStyle = pal.dark;
  ctx.lineWidth = Math.max(1.2, radius * 0.14);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(i * radius * 0.35, -radius * 0.2, radius * 0.95, 0.1, Math.PI * 1.1);
    ctx.stroke();
  }

  ctx.strokeStyle = pal.light;
  ctx.lineWidth = Math.max(1, radius * 0.11);
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.arc(-radius * 0.25, i * radius * 0.4, radius * 0.9, -0.5, 1.4);
    ctx.stroke();
  }
  ctx.restore();

  // Warm stitched outline
  ctx.strokeStyle = '#5e391e';
  ctx.lineWidth = Math.max(1.3, radius * 0.11);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

/**
 * Super cute knitted Plush Cat with fur skins, hats, collar number tag,
 * sleeping Zzz state, locked state, brave bandana, and growing yarn ball!
 */
function blendHex(hexA: string, hexB: string, t: number): string {
  const pa = parseInt(hexA.slice(1), 16);
  const pb = parseInt(hexB.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const b = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function drawPlushCat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  opts: CatDrawOptions
): void {
  const realPal = YARN_PALETTE[opts.color];
  const pal = opts.hiddenColor
    ? {
        id: opts.color,
        base: '#40486d',
        dark: '#262c47',
        light: '#5b6591',
        catFur: '#3c4469',
        catStripe: '#2a304d',
        catBelly: '#4c5580',
        collar: '#333b5c',
        emoji: '❓',
      }
    : opts.faintNightReveal
      ? {
          ...realPal,
          // Soft moonlit tint (blended 42% toward cozy night indigo so it reads as faintly illuminated!)
          catFur: blendHex(realPal.catFur, '#3c4469', 0.42),
          catStripe: blendHex(realPal.catStripe, '#2a304d', 0.45),
          catBelly: blendHex(realPal.catBelly, '#4c5580', 0.35),
          collar: blendHex(realPal.collar, '#333b5c', 0.35),
        }
      : realPal;
  const t = opts.time ?? 0;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (opts.dimmed) {
    ctx.globalAlpha = 0.78;
  }

  if (opts.highlight) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 224, 128, 0.45)';
    ctx.beginPath();
    ctx.arc(0, 2, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft shadow
  ctx.fillStyle = 'rgba(84, 52, 25, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 20, 22, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const outline = opts.hiddenColor ? '#1c2138' : '#5a361c';

  if (opts.angry) {
    // Grumpy puffed-up angry kitty (slept 3 turns -> locked 1 extra turn!)
    const shake = Math.sin(t * 0.035) * 1.4;
    ctx.translate(shake, 0);

    // Puffed crimson aura
    ctx.fillStyle = 'rgba(224, 72, 72, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 2, 27, 0, Math.PI * 2);
    ctx.fill();

    // Curled-up tense body
    ctx.fillStyle = pal.catFur;
    ctx.strokeStyle = '#7a1f1f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, 8, 20, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ears pinned slightly back
    ctx.beginPath();
    ctx.moveTo(-14, -8);
    ctx.lineTo(-20, -17);
    ctx.lineTo(-6, -13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(14, -8);
    ctx.lineTo(20, -17);
    ctx.lineTo(6, -13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.beginPath();
    ctx.ellipse(0, -4, 15.5, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Furrowed angry eyes (> <)
    ctx.strokeStyle = '#4a1212';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-9, -7);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-9, -1);
    ctx.moveTo(9, -7);
    ctx.lineTo(4, -4);
    ctx.lineTo(9, -1);
    ctx.stroke();

    // Grumpy frown
    ctx.beginPath();
    ctx.arc(0, 3.5, 3.5, Math.PI + 0.3, -0.3);
    ctx.stroke();

    // Floating anger mark 💢 + remaining locked turns count
    ctx.fillStyle = '#e0353b';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    const lockTag = (opts.angryTurnsLeft ?? 1) > 1 ? `💢${opts.angryTurnsLeft}` : '💢';
    ctx.fillText(lockTag, 15, -14);

    if (opts.showCollarNumber !== false) {
      drawCollarBadge(ctx, 0, 12, opts.remaining, '#c7343a', 0.9);
    }

    ctx.restore();
    return;
  }

  if (opts.sleeping) {
    // Curled up sleeping kitty!
    const breathe = 1 + Math.sin(t * 0.003 + cx) * 0.03;
    ctx.scale(breathe, 2 - breathe);

    // Curled body
    ctx.fillStyle = pal.catFur;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 7, 21, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tail curled around front
    ctx.beginPath();
    ctx.arc(10, 11, 8, -0.3, Math.PI * 1.1);
    ctx.strokeStyle = pal.catStripe;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Tucked head
    ctx.fillStyle = pal.catFur;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.arc(-8, 4, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tiny ears
    ctx.beginPath();
    ctx.moveTo(-17, -4);
    ctx.lineTo(-19, -13);
    ctx.lineTo(-10, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-4, -7);
    ctx.lineTo(1, -13);
    ctx.lineTo(3, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Closed peaceful eyes (- -)
    ctx.strokeStyle = '#3d2210';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-13, 5, 3, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-4, 5, 3, 0.2, Math.PI - 0.2);
    ctx.stroke();

    // Floating Zzz (turns warning red when 1 move away from turning angry!)
    const zFloat = (t * 0.018) % 16;
    const sleepTurns = opts.sleepTurns ?? 0;
    const sleepMax = opts.sleepThreshold ?? 3;
    const almostAngry = sleepTurns >= sleepMax - 1;
    ctx.fillStyle = almostAngry ? '#d9483b' : '#735394';
    ctx.font = 'bold 10px sans-serif';
    ctx.globalAlpha = Math.max(0.2, 1 - zFloat / 16);
    ctx.fillText('z', 10, -4 - zFloat * 0.5);
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(almostAngry ? 'Z!' : 'Z', 16, -9 - zFloat * 0.8);
    ctx.globalAlpha = opts.dimmed ? 0.78 : 1;

    // Sleep patience pips (2 dots on Lv21+, 3 dots on Lv1-20)
    if (sleepTurns > 0) {
      const startPipX = sleepMax === 2 ? -12 : -15;
      for (let d = 0; d < sleepMax; d++) {
        ctx.fillStyle = d < sleepTurns ? (almostAngry ? '#df433b' : '#e08b36') : 'rgba(130, 96, 66, 0.25)';
        ctx.beginPath();
        ctx.arc(startPipX + d * 6, -15, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Small badge showing remaining count even when sleeping!
    if (opts.showCollarNumber !== false) {
      drawCollarBadge(ctx, 13, 14, opts.remaining, pal.collar, 0.82);
    }

    ctx.restore();
    return;
  }

  // ============ AWAKE SITTING PLUSH CAT ============
  const bounce = Math.sin(t * 0.004 + cx * 0.05) * 0.9;
  ctx.translate(0, bounce);

  // Cute curved tail behind body
  ctx.strokeStyle = pal.catFur;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(14, 14);
  ctx.quadraticCurveTo(26, 12, 23, 0);
  ctx.stroke();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Plump sitting body
  ctx.fillStyle = pal.catFur;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.ellipse(0, 9, 17, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Belly patch (or tuxedo bib)
  ctx.fillStyle = opts.skinId === 'tuxedo' ? '#ffffff' : pal.catBelly;
  ctx.beginPath();
  ctx.ellipse(0, 12, opts.skinId === 'tuxedo' ? 10 : 8.5, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ears
  const drawEar = (flip: number) => {
    ctx.fillStyle = opts.skinId === 'siamese' ? '#5e4334' : pal.catFur;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(flip * 6, -15);
    ctx.lineTo(flip * 15, -26);
    ctx.lineTo(flip * 16, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner pink ear
    ctx.fillStyle = '#f2b1ba';
    ctx.beginPath();
    ctx.moveTo(flip * 8.5, -14.5);
    ctx.lineTo(flip * 13.5, -21.5);
    ctx.lineTo(flip * 14, -12);
    ctx.closePath();
    ctx.fill();
  };
  drawEar(-1);
  drawEar(1);

  // Plump head
  ctx.fillStyle = pal.catFur;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.ellipse(0, -6.5, 17, 13.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Fur skin overlays (skipped when hidden in Night Mode!)
  if (!opts.hiddenColor) {
    drawSkinOverlay(ctx, opts.skinId ?? 'classic', pal.catStripe);
  }

  // Forehead tabby stripes
  ctx.strokeStyle = pal.catStripe;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -19);
  ctx.lineTo(0, -14);
  ctx.moveTo(-4.5, -18);
  ctx.lineTo(-3.5, -14.5);
  ctx.moveTo(4.5, -18);
  ctx.lineTo(3.5, -14.5);
  ctx.stroke();

  // Eyes (glowing golden eyes for shadowed Night Mode cats!)
  ctx.fillStyle = opts.hiddenColor ? '#ffe484' : '#331d0e';
  ctx.beginPath();
  ctx.arc(-6.2, -6.5, 2.7, 0, Math.PI * 2);
  ctx.arc(6.2, -6.5, 2.7, 0, Math.PI * 2);
  ctx.fill();

  // Eye sparkles
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-5.3, -7.5, 1, 0, Math.PI * 2);
  ctx.arc(7.1, -7.5, 1, 0, Math.PI * 2);
  ctx.fill();

  // Rosy cheeks
  ctx.fillStyle = opts.skinId === 'sakura' ? 'rgba(242, 128, 154, 0.55)' : 'rgba(236, 146, 150, 0.35)';
  ctx.beginPath();
  ctx.ellipse(-10.5, -3, 3.2, 1.9, 0, 0, Math.PI * 2);
  ctx.ellipse(10.5, -3, 3.2, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Nose & cute 'w' mouth
  ctx.fillStyle = '#ea838d';
  ctx.beginPath();
  ctx.moveTo(-2.3, -3.6);
  ctx.lineTo(2.3, -3.6);
  ctx.lineTo(0, -1.3);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#5a361c';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(-2.1, -0.5, 2.1, 0, Math.PI * 0.85);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(2.1, -0.5, 2.1, Math.PI * 0.15, Math.PI);
  ctx.stroke();

  // Whiskers
  ctx.strokeStyle = 'rgba(90, 54, 28, 0.55)';
  ctx.lineWidth = 1;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 12, -4.5);
    ctx.lineTo(s * 20, -5.5);
    ctx.moveTo(s * 12, -2);
    ctx.lineTo(s * 19.5, -1);
    ctx.stroke();
  }

  // Front paws
  ctx.fillStyle = pal.catBelly;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(-8, 18, 5, 3.5, 0, 0, Math.PI * 2);
  ctx.ellipse(8, 18, 5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Brave Cat red hero bandana!
  if (opts.isBrave) {
    ctx.fillStyle = '#d63f47';
    ctx.strokeStyle = '#68191e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-13, 3.5);
    ctx.lineTo(13, 3.5);
    ctx.lineTo(0, 14.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Little gold star on bandana
    ctx.fillStyle = '#ffe066';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★', 0, 10.5);
  }

  // Collar band
  ctx.strokeStyle = pal.collar;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, -1, 13.5, 0.35, Math.PI - 0.35);
  ctx.stroke();

  // Night bell glow on cushion!
  if (opts.isNightBell) {
    ctx.save();
    const glow = ctx.createRadialGradient(0, 8, 2, 0, 8, 18);
    glow.addColorStop(0, 'rgba(255, 232, 128, 0.75)');
    glow.addColorStop(1, 'rgba(255, 232, 128, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 8, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Collar Number Medallion
  if (opts.showCollarNumber !== false) {
    drawCollarBadge(
      ctx,
      0,
      10.5,
      opts.hideCollarNumber ? '?' : opts.remaining,
      pal.collar,
      1,
      opts.hiddenColor
    );
  }

  // Growing Yarn Ball beside cat on cushion!
  if ((opts.pulledCount ?? 0) > 0) {
    const ballR = Math.min(11, 5.5 + (opts.pulledCount ?? 0) * 0.8);
    drawYarnBall(ctx, 18, 13, ballR, opts.color, t * 0.004);
  }

  // Equipped Hat!
  if (opts.hatId && opts.hatId !== 'none') {
    drawCatHat(ctx, opts.hatId);
  }

  // Locked overlay (Sweater Button lock)
  if (opts.locked) {
    ctx.save();
    // Subtle yarn chains
    ctx.strokeStyle = '#6c4928';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(-18, -2);
    ctx.lineTo(18, 16);
    ctx.moveTo(18, -2);
    ctx.lineTo(-18, 16);
    ctx.stroke();
    ctx.setLineDash([]);

    // Golden padlock icon
    ctx.fillStyle = '#e7b34c';
    ctx.strokeStyle = '#5a361c';
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, -8, -4, 16, 13, 3.5);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -4, 5, Math.PI, 0);
    ctx.stroke();

    ctx.fillStyle = '#5a361c';
    ctx.beginPath();
    ctx.arc(0, 2, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawCollarBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  num: number | string,
  ringColor: string,
  scale: number,
  darkBadge = false
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = darkBadge ? '#272e4a' : '#fff4e0';
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 8.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = darkBadge ? '#171c30' : '#5a361c';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 9.6, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = darkBadge ? '#c9d3f5' : '#4a2910';
  ctx.font = '800 11px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 0, 0.8);
  ctx.restore();
}

function drawSkinOverlay(ctx: CanvasRenderingContext2D, skinId: string, stripeColor: string): void {
  ctx.save();
  if (skinId === 'calico') {
    ctx.fillStyle = '#d9782e';
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(-9, -12, 6.5, 5, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#47362b';
    ctx.beginPath();
    ctx.ellipse(10, -11, 5.5, 4.5, 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId === 'siamese') {
    ctx.fillStyle = '#5e4334';
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.ellipse(0, -4, 9, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId === 'starry') {
    ctx.fillStyle = '#fff4b8';
    for (const [sx, sy] of [
      [-9, -12],
      [9, -13],
      [-11, 6],
      [11, 5],
    ]) {
      ctx.beginPath();
      ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (skinId === 'tabby_gold') {
    ctx.strokeStyle = '#b97e1c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-14, -6);
    ctx.lineTo(-10, -5);
    ctx.moveTo(14, -6);
    ctx.lineTo(10, -5);
    ctx.stroke();
  } else if (skinId === 'matcha') {
    ctx.fillStyle = '#6da36f';
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(8, -12, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (skinId !== 'classic' && skinId !== 'tuxedo' && skinId !== 'sakura') {
    ctx.fillStyle = stripeColor;
  }
  ctx.restore();
}

function drawCatHat(ctx: CanvasRenderingContext2D, hatId: string): void {
  ctx.save();
  ctx.translate(0, -19);
  ctx.strokeStyle = '#5a361c';
  ctx.lineWidth = 1.6;

  switch (hatId) {
    case 'ribbon': {
      ctx.fillStyle = '#e56372';
      ctx.beginPath();
      ctx.ellipse(-5, 0, 5, 3.2, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(5, 0, 5, 3.2, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8c967';
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'beret': {
      ctx.fillStyle = '#c8505b';
      ctx.beginPath();
      ctx.ellipse(-1, -1, 11.5, 5.2, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1, -6);
      ctx.lineTo(1, -9);
      ctx.stroke();
      break;
    }
    case 'straw': {
      ctx.fillStyle = '#edd082';
      ctx.beginPath();
      ctx.ellipse(0, 1, 14, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#d95b5b';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-7.2, 0);
      ctx.lineTo(7.2, 0);
      ctx.stroke();
      break;
    }
    case 'beanie': {
      ctx.fillStyle = '#6c91ba';
      ctx.beginPath();
      ctx.arc(0, 1, 9, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f7efe3';
      drawRoundedRect(ctx, -10, -1, 20, 4, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -9.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'frog': {
      ctx.fillStyle = '#7db57b';
      ctx.beginPath();
      ctx.arc(0, 1, 9.5, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      for (const sx of [-5.5, 5.5]) {
        ctx.fillStyle = '#7db57b';
        ctx.beginPath();
        ctx.arc(sx, -7, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx, -7, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2d1c10';
        ctx.beginPath();
        ctx.arc(sx, -7, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'crown': {
      ctx.fillStyle = '#f5c542';
      ctx.beginPath();
      ctx.moveTo(-8, 2);
      ctx.lineTo(-9, -7);
      ctx.lineTo(-3, -3);
      ctx.lineTo(0, -9);
      ctx.lineTo(3, -3);
      ctx.lineTo(9, -7);
      ctx.lineTo(8, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e05363';
      ctx.beginPath();
      ctx.arc(0, -2, 1.7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'witch': {
      ctx.fillStyle = '#4e4278';
      ctx.beginPath();
      ctx.ellipse(0, 1, 14, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7.5, 0.5);
      ctx.lineTo(1, -14);
      ctx.lineTo(7.5, 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#f0c451';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6.5, -0.5);
      ctx.lineTo(6.5, -0.5);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/**
 * Renders a crisp miniature embroidery hoop artwork for the Yarn Album & Share Card!
 */
export function drawMiniArtwork(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  level: LevelDefinition,
  unlocked: boolean
): void {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  const hoopR = Math.min(w, h) * 0.44;

  // Wooden hoop
  ctx.fillStyle = '#b98653';
  ctx.beginPath();
  ctx.arc(cx, cy, hoopR + 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6c4522';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Cream aida cloth
  ctx.fillStyle = unlocked ? '#faf2e4' : '#e8dcc9';
  ctx.beginPath();
  ctx.arc(cx, cy, hoopR - 1, 0, Math.PI * 2);
  ctx.fill();

  const innerSize = hoopR * 1.42;
  const cellSize = Math.min(innerSize / level.cols, innerSize / level.rows);
  const gridW = cellSize * level.cols;
  const gridH = cellSize * level.rows;
  const ox = cx - gridW / 2;
  const oy = cy - gridH / 2;

  for (const cell of level.cells) {
    if (cell.kind === 'yarn' && cell.color) {
      if (unlocked) {
        drawYarnStitch(
          ctx,
          ox + cell.col * cellSize,
          oy + cell.row * cellSize,
          cellSize,
          cell.color,
          1,
          false,
          true,
          0
        );
      } else {
        ctx.fillStyle = 'rgba(138, 108, 82, 0.25)';
        ctx.beginPath();
        ctx.arc(
          ox + (cell.col + 0.5) * cellSize,
          oy + (cell.row + 0.5) * cellSize,
          cellSize * 0.3,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  }
}
