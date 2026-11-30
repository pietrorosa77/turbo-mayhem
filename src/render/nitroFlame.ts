import { SPRITE_SCALE, createCanvas } from './sprites';

/** The longest the flame of a burning nitro canister gets, and how wide, in world units. */
const FLAME_LENGTH = 130;
const FLAME_WIDTH = 30;
/** How far the flame is tucked under the bumper, so its root is hidden by the car. */
const TUCK = 4;

let sprite: HTMLCanvasElement | null = null;

/**
 * The flame as one picture, painted once: white-hot at the pipe, blue in the middle and orange at the tip, pointing left
 * (towards -x) from its root at the right-hand edge. Stirring up a stream of particles for it cost over a hundred
 * drawing calls a frame, which the graphics card feels, so a burning car costs this one picture instead.
 */
function flameSprite(): HTMLCanvasElement {
  if (sprite) return sprite;
  const [canvas, ctx] = createCanvas(Math.ceil(FLAME_LENGTH * SPRITE_SCALE), Math.ceil(FLAME_WIDTH * SPRITE_SCALE));
  ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
  const mid = FLAME_WIDTH / 2;
  /** A tongue of fire that starts at the right edge, swells quickly and tapers to a point `length` away. */
  const tongue = (length: number, half: number): void => {
    const x = FLAME_LENGTH;
    ctx.beginPath();
    ctx.moveTo(x, mid - half * 0.55);
    ctx.bezierCurveTo(x - length * 0.16, mid - half * 1.25, x - length * 0.45, mid - half * 0.85, x - length, mid);
    ctx.bezierCurveTo(x - length * 0.45, mid + half * 0.85, x - length * 0.16, mid + half * 1.25, x, mid + half * 0.55);
    ctx.closePath();
  };

  const body = ctx.createLinearGradient(FLAME_LENGTH, 0, 0, 0);
  body.addColorStop(0, 'rgba(215,242,255,0.95)');
  body.addColorStop(0.2, 'rgba(110,200,255,0.85)');
  body.addColorStop(0.6, 'rgba(255,165,70,0.55)');
  body.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = body;
  tongue(FLAME_LENGTH, mid * 0.9);
  ctx.fill();

  const core = ctx.createLinearGradient(FLAME_LENGTH, 0, FLAME_LENGTH * 0.4, 0);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(1, 'rgba(190,232,255,0)');
  ctx.fillStyle = core;
  tongue(FLAME_LENGTH * 0.62, mid * 0.45);
  ctx.fill();

  sprite = canvas;
  return canvas;
}

/**
 * Draws the flame of a car's nitro with the middle of the car at the origin and its nose along +x, before the body so that
 * the bumper covers its root. `burn` runs from 1 (a canister going strong) down to 0 as the last moments die away.
 * Leaves the blending and the transparency of the context as they were.
 */
export function drawNitroFlame(ctx: CanvasRenderingContext2D, carLength: number, burn: number): void {
  const flicker = 0.86 + Math.random() * 0.2;
  const length = FLAME_LENGTH * (0.4 + 0.6 * burn) * flicker;
  const width = FLAME_WIDTH * (0.55 + 0.45 * burn) * (0.9 + Math.random() * 0.2);
  const alpha = ctx.globalAlpha;
  const blend = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha * (0.55 + 0.45 * burn);
  // The picture is as long as the longest flame, with its root on its right edge.
  ctx.drawImage(flameSprite(), -carLength / 2 + TUCK - length, -width / 2, length, width);
  ctx.globalCompositeOperation = blend;
  ctx.globalAlpha = alpha;
}
