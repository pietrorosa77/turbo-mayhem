import { SHIELD_REACH } from '../game/data';
import { SPRITE_SCALE, createCanvas } from './sprites';

/** The body of a car as the bubble of a magnetic shield sees it: a capsule of this radius around the axis from nose to tail. */
interface Capsule {
  half: number;
  radius: number;
}

interface Bubble {
  canvas: HTMLCanvasElement;
  /** Size in world units. */
  w: number;
  h: number;
}

const GLOW = 4;
const cache = new Map<string, Bubble>();

/** The bubble of a shield, painted once for each size of car: the capsule of the car grown by the reach of the shield. */
function bubbleOf(spec: Capsule): Bubble {
  const key = `${spec.half.toFixed(1)}|${spec.radius.toFixed(1)}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const r = spec.radius + SHIELD_REACH;
  const hw = spec.half + r;
  const w = (hw + GLOW) * 2;
  const h = (r + GLOW) * 2;
  const [canvas, ctx] = createCanvas(Math.ceil(w * SPRITE_SCALE), Math.ceil(h * SPRITE_SCALE));
  ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
  ctx.translate(w / 2, h / 2);
  const outline = (grow: number): void => {
    ctx.beginPath();
    ctx.roundRect(-hw - grow, -r - grow, (hw + grow) * 2, (r + grow) * 2, r + grow);
  };
  outline(0);
  ctx.fillStyle = 'rgba(89,224,255,0.15)';
  ctx.fill();
  // A soft glow just inside the rim, the rim itself, and a thin inner line that makes the field look like a shell.
  ctx.save();
  ctx.clip();
  outline(0);
  ctx.strokeStyle = 'rgba(89,224,255,0.3)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.restore();
  outline(0);
  ctx.strokeStyle = 'rgba(190,243,255,0.95)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  outline(-3.2);
  ctx.strokeStyle = 'rgba(120,232,255,0.3)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  const bubble = { canvas, w, h };
  cache.set(key, bubble);
  return bubble;
}

/**
 * Draws the bubble of a magnetic shield around a car, with the middle of the car at the origin and its nose along +x.
 * `alpha` fades it (it blinks when about to go); `flash` (0 to 1) lights it up for a moment when it has stopped something.
 */
export function drawShieldBubble(ctx: CanvasRenderingContext2D, spec: Capsule, alpha: number, flash: number): void {
  const b = bubbleOf(spec);
  ctx.globalAlpha = alpha;
  ctx.drawImage(b.canvas, -b.w / 2, -b.h / 2, b.w, b.h);
  if (flash > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * flash;
    ctx.drawImage(b.canvas, -b.w / 2, -b.h / 2, b.w, b.h);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = 1;
}
