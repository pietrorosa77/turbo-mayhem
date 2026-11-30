import { CAR_MODELS, type CarModelId, type WeaponId } from '../game/data';
import { SPRITE_SCALE, bodyHalfWidth, carSpriteSize, createCanvas } from './sprites';

/**
 * The weapons mounted on a car: guns on the nose, a cannon or an oil tank at the back, the little dispensers for
 * mines. How they look depends on very little (the weapons, whether each is ready to fire and whether there is
 * anything left to drop), so each look is painted once and blitted from then on, which is much cheaper than a dozen
 * small drawings for every car in every view on every frame.
 */
export interface Mounts {
  modelId: CarModelId;
  front: WeaponId;
  rear: WeaponId;
  /** What the drop key carries; it sets the colour of the dispensers at the back. */
  drop: WeaponId;
  frontReady: boolean;
  rearReady: boolean;
  /** There is something left to drop. */
  hasDrop: boolean;
}

/** The little dispensers at the back of a car, in the colour of what the drop key carries: mines, bombs, oil or a shield. */
const DROP_COLORS: Readonly<Record<string, string>> = { mine: '#ffb347', bomb: '#ff5a47', oil: '#7a74ff', shield: '#59e0ff' };

/** Paints the mounts with the middle of the car at the origin and its nose along +x, in world units. */
export function paintMounts(ctx: CanvasRenderingContext2D, mounts: Mounts): void {
  const { modelId, front, rear, drop, frontReady, rearReady, hasDrop } = mounts;
  const m = CAR_MODELS[modelId];
  const L = m.length;
  const W = m.width;
  ctx.fillStyle = '#17171c';
  // Weapons that come in pairs are drawn closer together on a car whose nose or tail is narrow, so they stay on the bodywork.
  const apart = (frac: number, x: number, room: number): number => Math.min(frac * W, bodyHalfWidth(modelId, x) * room);

  // Everything is drawn for the front of the car (+x); the rear weapons are the same art turned around.
  const nozzle = (x: number, dir: 1 | -1, lit: boolean, glow: string, dim: string): void => {
    ctx.fillStyle = '#17171c';
    ctx.fillRect(x - 5 * dir - (dir < 0 ? 8 : 0), -2.6, 8, 5.2);
    ctx.fillStyle = '#2f2f38';
    ctx.beginPath();
    ctx.moveTo(x + 2 * dir, -2.6);
    ctx.lineTo(x + 6 * dir, -4);
    ctx.lineTo(x + 6 * dir, 4);
    ctx.lineTo(x + 2 * dir, 2.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = lit ? glow : dim;
    ctx.beginPath();
    ctx.arc(x + 5.6 * dir, 0, 1.9, 0, Math.PI * 2);
    ctx.fill();
  };
  const cannon = (x: number, dir: 1 | -1, lit: boolean): void => {
    ctx.fillStyle = '#1b1b22';
    ctx.fillRect(x - 6 * dir - (dir < 0 ? 12 : 0), -3.4, 12, 6.8);
    ctx.fillStyle = '#3a3a48';
    ctx.fillRect(x - 3 * dir - (dir < 0 ? 2 : 0), -4.4, 2, 8.8);
    ctx.fillRect(x + 1 * dir - (dir < 0 ? 2 : 0), -4.4, 2, 8.8);
    ctx.fillStyle = lit ? '#b98cff' : '#3a2f55';
    ctx.beginPath();
    ctx.arc(x + 6 * dir, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    if (lit) {
      ctx.fillStyle = '#e6f7ff';
      ctx.beginPath();
      ctx.arc(x + 6 * dir, 0, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // The projector of a magnetic shield: a small dish that glows cyan while the shield is ready.
  const emitter = (x: number, lit: boolean): void => {
    ctx.fillStyle = '#17171c';
    ctx.beginPath();
    ctx.arc(x, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = lit ? '#59e0ff' : '#245560';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, 0, 2.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = lit ? '#d9f7ff' : '#1d3b44';
    ctx.beginPath();
    ctx.arc(x, 0, 1, 0, Math.PI * 2);
    ctx.fill();
  };

  switch (front) {
    case 'gun': {
      const y = apart(0.2, L / 2 - 2, 0.8);
      ctx.fillRect(L / 2 - 4, -y - 1.1, 7, 2.2);
      ctx.fillRect(L / 2 - 4, y - 1.1, 7, 2.2);
      break;
    }
    case 'laser':
      ctx.beginPath();
      ctx.arc(L / 2 - 2, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = frontReady ? '#6fe6ff' : '#2b4650';
      ctx.beginPath();
      ctx.arc(L / 2 - 1.2, 0, 1.7, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'flame':
      nozzle(L / 2 - 1, 1, frontReady, '#ff9b2e', '#4a2c16');
      break;
    case 'plasma':
      cannon(L / 2 - 4, 1, frontReady);
      break;
    case 'shield':
      emitter(L / 2 - 4, frontReady);
      break;
    default: {
      const y = apart(0.27, L * 0.08 + 5, 0.85);
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#2a2a32';
        ctx.fillRect(L * 0.08, side * y - 2.2, 10, 4.4);
        ctx.fillStyle = frontReady ? '#ff4d3a' : '#5a2a25';
        ctx.fillRect(L * 0.08 + 10, side * y - 1.6, 1.8, 3.2);
      }
    }
  }

  ctx.fillStyle = '#17171c';
  switch (rear) {
    case 'gun': {
      const y = apart(0.2, -L / 2 + 2, 0.8);
      ctx.fillRect(-L / 2 - 3, -y - 1.1, 7, 2.2);
      ctx.fillRect(-L / 2 - 3, y - 1.1, 7, 2.2);
      break;
    }
    case 'laser':
      ctx.beginPath();
      ctx.arc(-L / 2 + 1.5, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rearReady ? '#ff6a6a' : '#4a2a2a';
      ctx.beginPath();
      ctx.arc(-L / 2 + 0.6, 0, 1.7, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'flame':
      nozzle(-L / 2 + 1, -1, rearReady, '#ff9b2e', '#4a2c16');
      break;
    case 'plasma':
      cannon(-L / 2 + 4, -1, rearReady);
      break;
    case 'shield':
      emitter(-L / 2 + 4, rearReady);
      break;
    case 'oil': {
      // A little tank with a spout over the back bumper.
      const half = Math.min(W * 0.22, bodyHalfWidth(modelId, -L / 2 + 4) * 0.9);
      ctx.fillStyle = '#1b1b22';
      ctx.beginPath();
      ctx.roundRect(-L / 2 + 1, -half, 6, half * 2, 2);
      ctx.fill();
      ctx.fillStyle = rearReady ? '#7a74ff' : '#34324f';
      ctx.beginPath();
      ctx.arc(-L / 2 + 2, 0, 1.9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      ctx.beginPath();
      ctx.arc(-L / 2 + 2, 0, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b6b78';
      ctx.lineWidth = 1;
      ctx.stroke();
  }
  if (hasDrop) {
    ctx.fillStyle = DROP_COLORS[drop] ?? DROP_COLORS.mine!;
    const y = apart(0.34, -L / 2 + 6, 0.85);
    for (const side of [-1, 1]) ctx.fillRect(-L / 2 + 5, side * y - 1.4, 2.8, 2.8);
  }
}

/** More looks than this are never in use at once (a car has a handful), so a full cache is just emptied. */
const MAX_LOOKS = 600;
const looks = new Map<string, HTMLCanvasElement>();

function mountSprite(mounts: Mounts): HTMLCanvasElement {
  const key = `${mounts.modelId}|${mounts.front}|${mounts.rear}|${mounts.drop}|${+mounts.frontReady}${+mounts.rearReady}${+mounts.hasDrop}`;
  let sprite = looks.get(key);
  if (!sprite) {
    if (looks.size >= MAX_LOOKS) {
      for (const old of looks.values()) {
        old.width = 0;
        old.height = 0;
      }
      looks.clear();
    }
    const size = carSpriteSize(mounts.modelId);
    const [cv, ctx] = createCanvas(size.w * SPRITE_SCALE, size.h * SPRITE_SCALE);
    ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
    ctx.translate(size.w / 2, size.h / 2);
    paintMounts(ctx, mounts);
    looks.set(key, cv);
    sprite = cv;
  }
  return sprite;
}

/** Draws the mounts of a car with its middle at the origin and its nose along +x. */
export function drawMounts(ctx: CanvasRenderingContext2D, mounts: Mounts): void {
  const size = carSpriteSize(mounts.modelId);
  ctx.drawImage(mountSprite(mounts), -size.w / 2, -size.h / 2, size.w, size.h);
}
