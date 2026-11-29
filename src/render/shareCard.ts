import { YARN_PALETTE } from '../core/colors';
import type { Language, LevelDefinition } from '../core/types';
import { drawMiniArtwork, drawQuiltedBackground, drawRoundedRect } from './sprites';

export interface ShareCardOptions {
  level: LevelDefinition;
  stars: number;
  moves: number;
  language: Language;
  streak?: number;
  dateStr?: string;
}

/**
 * Generates a vertical 720x960 social check-in PNG card (ideal for Xiaohongshu & X!).
 */
export function renderShareCardDataUrl(opts: ShareCardOptions): string {
  const w = 720;
  const h = 960;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Cozy quilted backdrop
  drawQuiltedBackground(ctx, w, h, opts.level.isNight);

  // Inner stitched card frame
  ctx.fillStyle = opts.level.isNight ? 'rgba(34, 41, 74, 0.88)' : 'rgba(252, 246, 236, 0.92)';
  drawRoundedRect(ctx, 44, 44, w - 88, h - 88, 36);
  ctx.fill();
  ctx.strokeStyle = '#9c6e41';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(156, 110, 65, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 8]);
  drawRoundedRect(ctx, 60, 60, w - 120, h - 120, 26);
  ctx.stroke();
  ctx.setLineDash([]);

  // Title banner
  ctx.fillStyle = opts.level.isNight ? '#f8e9c8' : '#5c361a';
  ctx.font = '800 46px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  const titleText =
    opts.language === 'zh'
      ? '拆线喵 · Yarn Cats'
      : opts.language === 'ja'
        ? 'ヤーンキャッツ · Yarn Cats'
        : 'Yarn Cats';
  ctx.fillText(titleText, w / 2, 134);

  // Date or Level badge
  const badgeText = opts.dateStr
    ? opts.language === 'zh'
      ? `今日毛线 · ${opts.dateStr}`
      : opts.language === 'ja'
        ? `今日の毛糸 · ${opts.dateStr}`
        : `Daily Yarn · ${opts.dateStr}`
    : opts.language === 'zh'
      ? `第 ${opts.level.id} 关 · ${opts.level.names.zh}`
      : opts.language === 'ja'
        ? `ステージ ${opts.level.id} · ${opts.level.names.ja}`
        : `Level ${opts.level.id} · ${opts.level.names.en}`;

  ctx.fillStyle = '#a87645';
  drawRoundedRect(ctx, w / 2 - 210, 162, 420, 52, 26);
  ctx.fill();
  ctx.fillStyle = '#fff8ee';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText(badgeText, w / 2, 196);

  // Large embroidery hoop artwork
  const artCanvas = document.createElement('canvas');
  artCanvas.width = 420;
  artCanvas.height = 420;
  drawMiniArtwork(artCanvas.getContext('2d')!, 420, 420, opts.level, true);
  ctx.drawImage(artCanvas, (w - 420) / 2, 242);

  // Pattern title
  ctx.fillStyle = opts.level.isNight ? '#fcecd2' : '#5a3519';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText(opts.level.names[opts.language], w / 2, 710);

  // Stars row
  ctx.font = '48px sans-serif';
  const starStr = '★'.repeat(opts.stars) + '☆'.repeat(3 - opts.stars);
  ctx.fillStyle = '#eba426';
  ctx.fillText(starStr, w / 2, 772);

  // Stats line
  ctx.fillStyle = opts.level.isNight ? '#c8d1f0' : '#855a36';
  ctx.font = '700 24px system-ui, sans-serif';
  const statsText =
    opts.language === 'zh'
      ? `步数 ${opts.moves}${opts.streak ? `  ·  连续打卡 ${opts.streak} 天` : ''}`
      : opts.language === 'ja'
        ? `手数 ${opts.moves}${opts.streak ? `  ·  連続 ${opts.streak} 日` : ''}`
        : `Moves: ${opts.moves}${opts.streak ? `  ·  Streak: ${opts.streak}d` : ''}`;
  ctx.fillText(statsText, w / 2, 822);

  // Footer hashtag
  ctx.fillStyle = '#b47a49';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText('#YarnCats  #拆线喵  🧶🐱', w / 2, 880);

  return canvas.toDataURL('image/png');
}

/**
 * Generates emoji-rich copyable share text for X & Xiaohongshu check-ins!
 */
export function buildSharePostText(opts: ShareCardOptions): string {
  const stars = '⭐'.repeat(opts.stars);
  const usedColors = Array.from(
    new Set(opts.level.cells.filter((c) => c.color).map((c) => c.color!))
  )
    .slice(0, 5)
    .map((c) => YARN_PALETTE[c].emoji)
    .join('');

  if (opts.language === 'zh') {
    return [
      `🧶《拆线喵》${opts.dateStr ? `今日毛线 ${opts.dateStr}` : `第 ${opts.level.id} 关`}通关！`,
      `🎨 作品：《${opts.level.names.zh}》 ${usedColors}`,
      `${stars} | 步数 ${opts.moves}${opts.streak ? ` | 连续打卡 ${opts.streak} 天` : ''}`,
      `猫猫把毛线团乖乖卷好啦~ #拆线喵 #YarnCats #治愈小游戏`,
    ].join('\n');
  }
  if (opts.language === 'ja') {
    return [
      `🧶 ヤーンキャッツ ${opts.dateStr ? `今日の毛糸 ${opts.dateStr}` : `ステージ ${opts.level.id}`} クリア！`,
      `🎨 作品：「${opts.level.names.ja}」 ${usedColors}`,
      `${stars} | 手数 ${opts.moves}${opts.streak ? ` | 連続 ${opts.streak}日` : ''}`,
      `まんまる毛糸玉完成🐱 #YarnCats #ヤーンキャッツ`,
    ].join('\n');
  }
  return [
    `🧶 Yarn Cats ${opts.dateStr ? `Daily ${opts.dateStr}` : `Level ${opts.level.id}`} Cleared!`,
    `🎨 Pattern: ${opts.level.names.en} ${usedColors}`,
    `${stars} | ${opts.moves} moves${opts.streak ? ` | ${opts.streak}-day streak` : ''}`,
    `Purrfect yarn ball rolled! 🐱 #YarnCats #CozyPuzzle`,
  ].join('\n');
}
