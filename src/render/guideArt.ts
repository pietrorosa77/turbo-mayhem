/**
 * The little pictures of the track guide. Each is the thing as it looks in a race (the crates, mines, bombs, oil and pads are
 * painted by the very code the race uses), lying on a piece of tarmac, or on the ground it belongs to.
 */
import { THEMES } from '../game/data';
import type { GuideId } from '../game/guide';
import type { Pad } from '../game/pads';
import { drawPad } from './padArt';
import { drawBombArt, drawMineArt, drawOilArt, drawPickupArt } from './roadArt';
import { createCanvas, drawCarSprite, makeNoiseTile, traceCarBody } from './sprites';

const THEME = THEMES.meadow;

/** Paints a picture on a square canvas `size` pixels wide. */
type Painter = (ctx: CanvasRenderingContext2D, size: number) => void;

/** A speckled patch of ground the size of the picture, from `x0` to `x1` across. */
function ground(ctx: CanvasRenderingContext2D, size: number, base: string, specks: string[], seed: number, x0 = 0, x1 = size): void {
  ctx.drawImage(makeNoiseTile(base, specks, seed, size, Math.round(size * 2.2), 6), x0, 0, x1 - x0, size, x0, 0, x1 - x0, size);
}

/** A picture that lies on tarmac, scaled so that what reaches `reach` world units from its middle just fits. */
function onRoad(reach: number, draw: (ctx: CanvasRenderingContext2D) => void): Painter {
  return (ctx, size) => {
    ground(ctx, size, THEME.road, THEME.roadSpecks, 7);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    const k = (size * 0.44) / reach;
    ctx.scale(k, k);
    draw(ctx);
    ctx.restore();
  };
}

/** A pad as the guide shows it: the way to drive is up the picture. */
const pad = (kind: Pad['kind'], halfLength: number, halfWidth: number): Pad => ({ kind, x: 0, y: 0, angle: -Math.PI / 2, s: 0, halfLength, halfWidth });

/** A burnt-out car, crooked on the road, with the fire still going and a little smoke. */
function drawWreck(ctx: CanvasRenderingContext2D): void {
  ctx.rotate(-0.55);
  drawCarSprite(ctx, 'cruiser', '#d9472b', 7, 0);
  ctx.fillStyle = 'rgba(8, 8, 8, 0.62)';
  traceCarBody(ctx, 'cruiser');
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  for (const [x, y, r] of [[-8, 3, 13], [5, -4, 11], [14, 5, 8], [-17, -5, 7]] as const) {
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, 'rgba(255, 220, 90, 0.95)');
    g.addColorStop(0.45, 'rgba(255, 110, 20, 0.7)');
    g.addColorStop(1, 'rgba(255, 60, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(30, 30, 34, 0.45)';
  for (const [x, y, r] of [[-22, -12, 7], [-30, -18, 5]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The chequered line across the road, with the dashes of the middle line either side of it. */
function drawLine(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = THEME.centerLine;
  for (const y of [-42, 28]) ctx.fillRect(-2.5, y, 5, 14);
  const cell = 12;
  for (let row = 0; row < 2; row++) {
    for (let col = -4; col < 4; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#f4f4f4' : '#15151a';
      ctx.fillRect(col * cell, (row - 1) * cell, cell, cell);
    }
  }
}

/** Tarmac, then the rough shoulder and the grass, with the marks of a car that has left the road. */
function drawRough(ctx: CanvasRenderingContext2D, size: number): void {
  const u = size / 96;
  const edge = size * 0.36;
  ground(ctx, size, THEME.road, THEME.roadSpecks, 7, 0, edge);
  ground(ctx, size, THEME.shoulder, THEME.shoulderSpecks, 11, edge, size * 0.68);
  ground(ctx, size, THEME.ground, THEME.groundSpecks, 13, size * 0.68, size);
  ctx.fillStyle = THEME.edgeLine;
  ctx.fillRect(edge - 3 * u, 0, 3 * u, size);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.lineWidth = 3.5 * u;
  ctx.setLineDash([7 * u, 5 * u]);
  for (const dx of [-6, 6]) {
    ctx.beginPath();
    ctx.moveTo(size * 0.2 + dx * u, size * 1.02);
    ctx.lineTo(size * 0.8 + dx * u, size * 0.2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

/** The edge of the track: shoulder, a wall of tires and the ground beyond it. */
function drawBarrier(ctx: CanvasRenderingContext2D, size: number): void {
  const u = size / 96;
  const half = size / 2;
  ground(ctx, size, THEME.shoulder, THEME.shoulderSpecks, 11, 0, half);
  ground(ctx, size, THEME.ground, THEME.groundSpecks, 13, half, size);
  const wide = 20 * u;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(half - wide / 2 + 4 * u, 5 * u, wide, size);
  ctx.fillStyle = '#17171b';
  ctx.fillRect(half - wide / 2, 0, wide, size);
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#383840';
  ctx.lineWidth = 14 * u;
  ctx.setLineDash([9 * u, 5 * u]);
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.stroke();
  ctx.strokeStyle = THEME.barrierColors[1];
  ctx.lineWidth = 3 * u;
  ctx.setLineDash([14 * u, 22 * u]);
  ctx.stroke();
  ctx.setLineDash([]);
}

const ICONS: Record<GuideId, Painter> = {
  cash: onRoad(20, (ctx) => drawPickupArt(ctx, 'cash', 0, 0)),
  ammo: onRoad(20, (ctx) => drawPickupArt(ctx, 'ammo', 0, 0)),
  repair: onRoad(20, (ctx) => drawPickupArt(ctx, 'repair', 0, 0)),
  tires: onRoad(20, (ctx) => drawPickupArt(ctx, 'tires', 0.4, 0)),
  mystery: onRoad(20, (ctx) => drawPickupArt(ctx, 'mystery', 0.5, 0)),
  boost: onRoad(66, (ctx) => drawPad(ctx, pad('boost', 56, 62), 0)),
  ramp: onRoad(62, (ctx) => drawPad(ctx, pad('ramp', 52, 46), 0)),
  mud: onRoad(96, (ctx) => drawPad(ctx, pad('mud', 90, 58), 0)),
  ice: onRoad(108, (ctx) => drawPad(ctx, pad('ice', 100, 60), 1.1)),
  mine: onRoad(20, (ctx) => drawMineArt(ctx, { x: 0, y: 0, age: 5 }, 0)),
  oil: onRoad(60, (ctx) => drawOilArt(ctx, { x: 0, y: 0, age: 5, life: 10, radius: 58, id: 3 })),
  bomb: onRoad(14, (ctx) => drawBombArt(ctx, { x: 0, y: 0, age: 0.3 })),
  wreck: onRoad(36, drawWreck),
  line: onRoad(48, drawLine),
  rough: drawRough,
  barrier: drawBarrier,
};

const urls = new Map<string, string>();

/** The picture of a guide entry as a data URL, `size` pixels square. Painted once and kept. */
export function guideIconUrl(id: GuideId, size = 96): string {
  const key = `${id}@${size}`;
  let url = urls.get(key);
  if (url === undefined) {
    const [canvas, ctx] = createCanvas(size, size);
    ICONS[id](ctx, size);
    url = canvas.toDataURL();
    urls.set(key, url);
  }
  return url;
}
