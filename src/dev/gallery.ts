import { THEME_ORDER, THEMES, isTrackWidth } from '../game/data';
import type { Track } from '../game/track';
import { generateTrack, type TrackStyle } from '../game/trackgen';

const params = new URLSearchParams(location.search);
const first = Number(params.get('seed') ?? 1);
const count = Number(params.get('count') ?? 16);
const styleParam = params.get('style');
const forcedStyle = styleParam === 'grid' || styleParam === 'blob' || styleParam === 'wavy' ? styleParam : undefined;
// ?width=wide or ?width=extra shows the tracks on a wider road.
const widthParam = params.get('width');
const width = isTrackWidth(widthParam) ? widthParam : undefined;

function ring(ctx: CanvasRenderingContext2D, track: Track, reachL: (i: number) => number, reachR: (i: number) => number): void {
  ctx.beginPath();
  for (let i = 0; i < track.n; i++) {
    const x = track.x[i]! + track.nx[i]! * reachL(i);
    const y = track.y[i]! + track.ny[i]! * reachL(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  for (let i = 0; i < track.n; i++) {
    const x = track.x[i]! - track.nx[i]! * reachR(i);
    const y = track.y[i]! - track.ny[i]! * reachR(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function draw(canvas: HTMLCanvasElement, track: Track): void {
  const ctx = canvas.getContext('2d')!;
  const b = track.bounds;
  const pad = 80;
  const w = b.maxX - b.minX + pad * 2;
  const h = b.maxY - b.minY + pad * 2;
  const scale = Math.min(canvas.width / w, canvas.height / h);
  const theme = THEMES[track.theme];
  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2);

  for (const it of track.scenery) {
    ctx.fillStyle = it.kind === 'building' ? '#555' : '#1f5a1f';
    ctx.beginPath();
    ctx.arc(it.x, it.y, 22 * it.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = theme.shoulder;
  ring(ctx, track, (i) => track.hw[i]! + track.shL[i]!, (i) => track.hw[i]! + track.shR[i]!);
  ctx.fill('evenodd');
  ctx.fillStyle = theme.road;
  ring(ctx, track, (i) => track.hw[i]!, (i) => track.hw[i]!);
  ctx.fill('evenodd');

  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 6;
  ctx.setLineDash([40, 40]);
  ctx.beginPath();
  for (let i = 0; i < track.n; i++) {
    if (i === 0) ctx.moveTo(track.x[i]!, track.y[i]!);
    else ctx.lineTo(track.x[i]!, track.y[i]!);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#ff0';
  for (let k = 0; k < 15; k++) {
    const g = track.gridSlot(k);
    ctx.fillRect(g.x - 12, g.y - 6, 24, 12);
  }
  ctx.fillStyle = '#f0f';
  ctx.beginPath();
  ctx.arc(track.x[0]!, track.y[0]!, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const grid = document.getElementById('grid')!;
for (let k = 0; k < count; k++) {
  const seed = first + k;
  const theme = THEME_ORDER[seed % THEME_ORDER.length]!;
  const stats: { attempts: number; fallback: boolean; style?: TrackStyle } = { attempts: 0, fallback: false };
  const t0 = performance.now();
  const track = generateTrack({ seed, theme, stats, style: forcedStyle, width });
  const ms = performance.now() - t0;
  const fig = document.createElement('figure');
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 420;
  const cap = document.createElement('figcaption');
  cap.textContent = `seed ${seed} ${theme} ${stats.style ?? ''} | L=${Math.round(track.length)} n=${track.n} | attempts=${stats.attempts}${stats.fallback ? ' FALLBACK' : ''} | ${ms.toFixed(0)}ms`;
  fig.append(canvas, cap);
  grid.append(fig);
  draw(canvas, track);
}
