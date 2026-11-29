import { THEMES } from '../game/data';
import type { Track } from '../game/track';

function ring(ctx: CanvasRenderingContext2D, track: Track, left: (i: number) => number, right: (i: number) => number): void {
  ctx.beginPath();
  for (let i = 0; i < track.n; i++) {
    const x = track.x[i]! + track.nx[i]! * left(i);
    const y = track.y[i]! + track.ny[i]! * left(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  for (let i = 0; i < track.n; i++) {
    const x = track.x[i]! - track.nx[i]! * right(i);
    const y = track.y[i]! - track.ny[i]! * right(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Small top-down map of a track in its theme colours. */
export function drawTrackPreview(canvas: HTMLCanvasElement, track: Track): void {
  const ctx = canvas.getContext('2d')!;
  const theme = THEMES[track.theme];
  const b = track.bounds;
  const pad = 60;
  const scale = Math.min(canvas.width / (b.maxX - b.minX + pad * 2), canvas.height / (b.maxY - b.minY + pad * 2));

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2);

  ctx.fillStyle = theme.shoulder;
  ring(ctx, track, (i) => track.hw[i]! + track.shL[i]!, (i) => track.hw[i]! + track.shR[i]!);
  ctx.fill('evenodd');
  ctx.fillStyle = theme.road;
  ring(ctx, track, (i) => track.hw[i]!, (i) => track.hw[i]!);
  ctx.fill('evenodd');

  ctx.strokeStyle = theme.centerLine;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 5 / scale;
  ctx.setLineDash([34, 40]);
  ctx.beginPath();
  for (let i = 0; i < track.n; i++) {
    if (i === 0) ctx.moveTo(track.x[i]!, track.y[i]!);
    else ctx.lineTo(track.x[i]!, track.y[i]!);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(track.x[0]!, track.y[0]!);
  ctx.rotate(Math.atan2(track.sdy[0]!, track.sdx[0]!));
  const hw = track.hw[0]!;
  const rows = 6;
  const cell = (hw * 2) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(-cell + c * cell, -hw + r * cell, cell, cell);
    }
  }
  ctx.restore();
  ctx.restore();
}
