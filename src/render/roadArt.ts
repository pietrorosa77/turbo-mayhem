/**
 * How the things that lie on the road are painted: the crates and the tire power-up, mines, bombs and oil slicks. The race
 * draws them where they are; the track guide draws the same pictures small. (The pads are in `padArt.ts`.)
 */
import type { PickupKind } from '../game/race';
import { MINE_ARM } from '../game/weapons';
import { SPECIAL_RIM_COLOR } from './sprites';

/** What the ground weapons need to be painted: where they lie and for how long they have been there. */
export interface GroundThing {
  x: number;
  y: number;
  age: number;
}

export interface OilThing extends GroundThing {
  radius: number;
  /** Seconds left before it dries up. */
  life: number;
  id: number;
}

/** The colour a pickup glows with, and a crate is painted in. */
export function pickupColor(kind: PickupKind): string {
  return kind === 'cash' ? '#ffd23f' : kind === 'ammo' ? '#4cc3ff' : kind === 'tires' ? SPECIAL_RIM_COLOR : kind === 'mystery' ? '#ff6bdc' : '#4cff8a';
}

/**
 * A crate, or the tire power-up, at the origin: a glow, a shadow that stays on the ground while the pickup bobs by `bob`,
 * and the thing itself. `time` is the clock of the race (the tire turns on it).
 */
export function drawPickupArt(ctx: CanvasRenderingContext2D, kind: PickupKind, time: number, bob: number): void {
  const color = pickupColor(kind);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
  g.addColorStop(0, `${color}88`);
  g.addColorStop(1, `${color}00`);
  ctx.fillStyle = g;
  ctx.fillRect(-30, -30, 60, 60);
  ctx.globalCompositeOperation = 'source-over';

  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(3, 5 - bob, 13, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 2;
  if (kind === 'ammo') {
    ctx.beginPath();
    ctx.roundRect(-12, -12, 24, 24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0b2b3d';
    for (const x of [-6, 0, 6]) ctx.fillRect(x - 1.6, -7, 3.2, 14);
  } else if (kind === 'tires') {
    drawTireArt(ctx, time);
  } else if (kind === 'mystery') {
    drawMysteryArt(ctx, time);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = kind === 'cash' ? '#5a3d00' : '#0d4a22';
    ctx.font = `900 20px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(kind === 'cash' ? '$' : '+', 0, 1);
  }
  ctx.restore();
}

/** A pink diamond with a question mark on it, and a few sparkles that circle it. */
function drawMysteryArt(ctx: CanvasRenderingContext2D, time: number): void {
  const TAU = Math.PI * 2;
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(15, 0);
  ctx.lineTo(0, 17);
  ctx.lineTo(-15, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // The lit side of the crate.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(15, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#4a0f3d';
  ctx.font = `900 20px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 1);
  ctx.fillStyle = '#ffe6f8';
  for (let i = 0; i < 3; i++) {
    const a = time * 2.2 + (i / 3) * TAU;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 22, Math.sin(a) * 22, 1.8, 0, TAU);
    ctx.fill();
  }
}

/** The tire power-up, seen from above and turning slowly: black rubber with a tread, a steel rim and four bolts. */
function drawTireArt(ctx: CanvasRenderingContext2D, time: number): void {
  const TAU = Math.PI * 2;
  ctx.rotate(time * 1.6);
  ctx.fillStyle = '#16161b';
  ctx.beginPath();
  ctx.arc(0, 0, 15.5, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // A dashed ring is the row of tread blocks.
  ctx.strokeStyle = '#4a4a55';
  ctx.lineWidth = 4;
  ctx.setLineDash([3.4, 3.4]);
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = SPECIAL_RIM_COLOR;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 9.2, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#c3c8d4';
  ctx.beginPath();
  ctx.arc(0, 0, 6.6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#16161b';
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#5b606d';
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 4.4, Math.sin(a) * 4.4, 0.95, 0, TAU);
    ctx.fill();
  }
}

/** A dark, glossy puddle that spreads when it lands and thins out before it dries up. */
export function drawOilArt(ctx: CanvasRenderingContext2D, p: OilThing): void {
  const spread = Math.min(1, p.age / 0.35);
  const r = p.radius * (0.3 + 0.7 * spread);
  const seed = p.id * 2.399;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.globalAlpha = 0.92 * Math.min(1, p.life / 3);
  ctx.fillStyle = '#0c0a12';
  for (let i = 0; i < 6; i++) {
    const a = seed + i * 1.047;
    const k = 0.42 + 0.14 * Math.sin(seed * 3 + i * 2.3);
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, r * (0.62 + 0.12 * Math.sin(seed + i * 1.7)), r * k, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha *= 0.5;
  ctx.fillStyle = '#5b5fc9';
  ctx.beginPath();
  ctx.ellipse(-r * 0.22, -r * 0.2, r * 0.32, r * 0.16, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3fbf9a';
  ctx.beginPath();
  ctx.ellipse(r * 0.24, r * 0.2, r * 0.2, r * 0.09, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A spiked disc with a light that blinks slowly once it is armed (and fast before). */
export function drawMineArt(ctx: CanvasRenderingContext2D, p: GroundThing, time: number): void {
  const armed = p.age >= MINE_ARM;
  const blink = Math.floor(time * (armed ? 4 : 10)) % 2 === 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(2.5, 3.5, 10, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26262d';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.25) * 7, Math.sin(a - 0.25) * 7);
    ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
    ctx.lineTo(Math.cos(a + 0.25) * 7, Math.sin(a + 0.25) * 7);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#3a3a44';
  ctx.fill();
  ctx.strokeStyle = '#0d0d10';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = armed ? (blink ? '#ff3b30' : '#661510') : '#ffb347';
  ctx.beginPath();
  ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
  ctx.fill();
  if (armed) {
    ctx.strokeStyle = `rgba(255,70,50,${blink ? 0.35 : 0.12})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** A black ball with a light that blinks faster and faster until it goes off. */
export function drawBombArt(ctx: CanvasRenderingContext2D, p: GroundThing): void {
  const blink = Math.floor(p.age * (6 + p.age * 8)) % 2 === 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(2.5, 3.5, 9, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-2, -2, 1, 0, 0, 9);
  g.addColorStop(0, '#5b5b66');
  g.addColorStop(1, '#121216');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = blink ? '#ff3b30' : '#661510';
  ctx.beginPath();
  ctx.arc(0, -1, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
