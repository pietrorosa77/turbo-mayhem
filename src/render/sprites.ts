import { TAU, clamp } from '../core/math';
import { Rng } from '../core/rng';
import { CAR_MODELS, type CarModelId, type SceneryKind, type ThemeId, type WeaponId } from '../game/data';
import { drawRoundel, polyPath, type CarKit, type Pt } from './carArt';
import { paintBubble, paintFiamma, paintFormula, paintHauler, paintHotRod, paintStiletto } from './carPaint';
import { rgba, shade } from './color';

export { rgba, shade };

export function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d')!];
}

/* ----------------------------------------------------------------- textures */

/** Seamless speckled texture used for ground, shoulder and tarmac. */
export function makeNoiseTile(base: string, specks: string[], seed: number, size = 256, count = 1100, blobs = 18): HTMLCanvasElement {
  const rng = new Rng(seed);
  const [cv, ctx] = createCanvas(size, size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  const wrapped = (x: number, y: number, r: number, draw: (px: number, py: number) => void): void => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px + r < 0 || py + r < 0 || px - r > size || py - r > size) continue;
        draw(px, py);
      }
    }
  };

  for (let i = 0; i < blobs; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const r = rng.range(30, 80);
    const color = rng.pick(specks);
    wrapped(x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, rgba(color, 0.22));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < count; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const s = rng.range(0.8, 2.6);
    ctx.globalAlpha = rng.range(0.25, 0.75);
    ctx.fillStyle = rng.pick(specks);
    wrapped(x, y, s, (px, py) => ctx.fillRect(px, py, s, s));
  }
  ctx.globalAlpha = 1;
  return cv;
}

/* --------------------------------------------------------------------- cars */

export const SPRITE_SCALE = 3;
const SPRITE_PAD = 8;

interface Look {
  /** The outline from the tail (t = 0) to the nose (t = 1) as [t, half width as a fraction of the car's half width]. */
  profile: [number, number][];
  /** Straight edges with small rounded corners, instead of a smooth curve through the points. */
  angular?: boolean;
  /** Draws the cabin, lights and details of a car that is not a saloon; the template below is skipped. */
  paint?: (k: CarKit) => void;
  wing: 'none' | 'big' | 'small';
  scoop: boolean;
  lightBar: boolean;
  stripes: 0 | 1 | 2;
  cage: boolean;
  wheel: { len: number; wid: number; axle: number; track: number };
}

const LOOKS: Record<CarModelId, Look> = {
  cruiser: {
    profile: [[0, 0.8], [0.05, 0.92], [0.2, 1], [0.5, 1], [0.75, 0.93], [0.92, 0.74], [1, 0.56]],
    wing: 'none', scoop: false, lightBar: false, stripes: 1, cage: false,
    wheel: { len: 0.22, wid: 0.2, axle: 0.3, track: 0.5 },
  },
  dart: {
    profile: [[0, 0.62], [0.08, 0.78], [0.3, 0.92], [0.55, 0.76], [0.8, 0.5], [0.95, 0.34], [1, 0.26]],
    wing: 'big', scoop: false, lightBar: false, stripes: 1, cage: false,
    wheel: { len: 0.24, wid: 0.24, axle: 0.32, track: 0.55 },
  },
  bruiser: {
    profile: [[0, 0.88], [0.04, 0.96], [0.15, 1], [0.7, 1], [0.88, 0.92], [0.98, 0.78], [1, 0.66]],
    wing: 'small', scoop: true, lightBar: false, stripes: 2, cage: false,
    wheel: { len: 0.22, wid: 0.22, axle: 0.3, track: 0.52 },
  },
  rally: {
    profile: [[0, 0.86], [0.05, 0.96], [0.2, 1], [0.65, 1], [0.85, 0.88], [0.97, 0.72], [1, 0.62]],
    wing: 'small', scoop: false, lightBar: true, stripes: 0, cage: false,
    wheel: { len: 0.22, wid: 0.21, axle: 0.3, track: 0.5 },
  },
  phantom: {
    profile: [[0, 0.74], [0.1, 0.9], [0.3, 1], [0.55, 0.92], [0.8, 0.66], [0.95, 0.42], [1, 0.3]],
    wing: 'big', scoop: false, lightBar: false, stripes: 1, cage: false,
    wheel: { len: 0.23, wid: 0.22, axle: 0.31, track: 0.52 },
  },
  monster: {
    profile: [[0, 0.9], [0.03, 0.98], [0.12, 1], [0.8, 1], [0.93, 0.96], [1, 0.84]],
    wing: 'none', scoop: false, lightBar: true, stripes: 0, cage: true,
    wheel: { len: 0.26, wid: 0.3, axle: 0.3, track: 0.58 },
  },
  stiletto: {
    profile: [[0, 0.74], [0.03, 0.9], [0.1, 1], [0.46, 1], [0.6, 0.93], [0.81, 0.8], [0.94, 0.5], [1, 0.34]],
    angular: true, paint: paintStiletto,
    wing: 'none', scoop: false, lightBar: false, stripes: 0, cage: false,
    wheel: { len: 0.22, wid: 0.22, axle: 0.31, track: 0.52 },
  },
  fiamma: {
    profile: [[0, 0.66], [0.05, 0.84], [0.16, 0.98], [0.27, 1], [0.42, 0.93], [0.55, 0.9], [0.68, 0.95], [0.8, 0.96], [0.92, 0.76], [1, 0.46]],
    paint: paintFiamma,
    wing: 'none', scoop: false, lightBar: false, stripes: 0, cage: false,
    wheel: { len: 0.22, wid: 0.21, axle: 0.31, track: 0.51 },
  },
  formula: {
    profile: [[0, 0.28], [0.08, 0.4], [0.2, 0.48], [0.36, 0.6], [0.5, 0.58], [0.62, 0.42], [0.75, 0.3], [0.9, 0.22], [1, 0.16]],
    paint: paintFormula,
    wing: 'none', scoop: false, lightBar: false, stripes: 0, cage: false,
    wheel: { len: 0.27, wid: 0.27, axle: 0.3, track: 0.5 },
  },
  hotrod: {
    profile: [[0, 0.78], [0.03, 0.92], [0.1, 0.96], [0.4, 0.96], [0.46, 0.74], [0.52, 0.64], [0.9, 0.64], [0.97, 0.56], [1, 0.46]],
    paint: paintHotRod,
    wing: 'none', scoop: false, lightBar: false, stripes: 0, cage: false,
    wheel: { len: 0.21, wid: 0.22, axle: 0.3, track: 0.53 },
  },
  hauler: {
    profile: [[0, 0.9], [0.03, 0.98], [0.07, 1], [0.78, 1], [0.84, 0.96], [0.97, 0.94], [1, 0.86]],
    angular: true, paint: paintHauler,
    wing: 'none', scoop: false, lightBar: false, stripes: 0, cage: false,
    wheel: { len: 0.2, wid: 0.22, axle: 0.3, track: 0.52 },
  },
  bubble: {
    profile: [[0, 0.55], [0.07, 0.82], [0.2, 0.97], [0.45, 1], [0.7, 0.98], [0.88, 0.88], [0.97, 0.7], [1, 0.55]],
    paint: paintBubble,
    wing: 'none', scoop: false, lightBar: false, stripes: 0, cage: false,
    wheel: { len: 0.2, wid: 0.2, axle: 0.27, track: 0.5 },
  },
};

export const wheelLayout = (modelId: CarModelId): Look['wheel'] => LOOKS[modelId].wheel;

/** The outline of a car: a closed loop around the middle of the car, starting at the tail and going over the nose. */
function bodyLoop(look: Look, L: number, W: number): Pt[] {
  const pts = look.profile.map(([t, f]): Pt => [-L / 2 + t * L, (f * W) / 2]);
  return [...pts.map(([x, y]): Pt => [x, -y]), ...pts.slice().reverse().map(([x, y]): Pt => [x, y])];
}

function traceBody(ctx: CanvasRenderingContext2D, look: Look, L: number, W: number): void {
  const loop = bodyLoop(look, L, W);
  ctx.beginPath();
  if (look.angular) {
    polyPath(ctx, loop, 1.1);
    return;
  }
  // A smooth curve through the middle of every edge, with the points of the loop as its controls.
  const n = loop.length;
  const first = loop[n - 1]!;
  const second = loop[0]!;
  ctx.moveTo((first[0] + second[0]) / 2, (first[1] + second[1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = loop[i]!;
    const q = loop[(i + 1) % n]!;
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}

/** Traces the outline of a car as the current path, with the car's middle at the origin and its nose along +x. */
export function traceCarBody(ctx: CanvasRenderingContext2D, modelId: CarModelId): void {
  const m = CAR_MODELS[modelId];
  traceBody(ctx, LOOKS[modelId], m.length, m.width);
}

/** The body and the four wheels as one path, for a shadow that follows the shape of the car. */
export function traceCarShadow(ctx: CanvasRenderingContext2D, modelId: CarModelId): void {
  const m = CAR_MODELS[modelId];
  const wheel = LOOKS[modelId].wheel;
  traceBody(ctx, LOOKS[modelId], m.length, m.width);
  const wl = wheel.len * m.length;
  const ww = wheel.wid * m.width;
  for (const axle of [1, -1]) {
    for (const side of [1, -1]) {
      ctx.roundRect(axle * wheel.axle * m.length - wl / 2, side * wheel.track * m.width - ww / 2, wl, ww, ww * 0.3);
    }
  }
}

/** Half the width of the body at x (measured from the middle of the car, nose at +x), or 0 beyond the tail and nose. */
export function bodyHalfWidth(modelId: CarModelId, x: number): number {
  const m = CAR_MODELS[modelId];
  const t = x / m.length + 0.5;
  const profile = LOOKS[modelId].profile;
  if (t < 0 || t > 1) return 0;
  for (let i = 1; i < profile.length; i++) {
    const [t1, f1] = profile[i]!;
    if (t > t1) continue;
    const [t0, f0] = profile[i - 1]!;
    const f = t1 > t0 ? f0 + ((f1 - f0) * (t - t0)) / (t1 - t0) : f1;
    return (f * m.width) / 2;
  }
  return (profile[profile.length - 1]![1] * m.width) / 2;
}

const carCache = new Map<string, HTMLCanvasElement>();

export function carSpriteSize(modelId: CarModelId): { w: number; h: number } {
  const m = CAR_MODELS[modelId];
  return { w: m.length + SPRITE_PAD * 2, h: m.width + SPRITE_PAD * 2 };
}

export function getCarSprite(modelId: CarModelId, color: string, number: number, scale: number = SPRITE_SCALE): HTMLCanvasElement {
  const key = `${modelId}|${color}|${number}|${scale}`;
  const cached = carCache.get(key);
  if (cached) return cached;

  const size = carSpriteSize(modelId);
  const [cv, ctx] = createCanvas(size.w * scale, size.h * scale);
  ctx.scale(scale, scale);
  ctx.translate(size.w / 2, size.h / 2);
  paintCarBody(ctx, modelId, color, number);
  carCache.set(key, cv);
  return cv;
}

/** How far the front wheels turn either way, in steps: a car's steering is shown in nine positions. */
export const STEER_LEVELS = 4;
/** The full lock of the front wheels, in radians. */
const WHEEL_LOCK = 0.5;

/**
 * The room the wheels and the shadow of a car need around its middle: the wheels can reach past the body, and a
 * turned front wheel sticks out a little further both ways.
 */
export function carUnderSize(modelId: CarModelId): { w: number; h: number } {
  const m = CAR_MODELS[modelId];
  const wheel = LOOKS[modelId].wheel;
  const wl = wheel.len * m.length;
  const ww = wheel.wid * m.width;
  const sin = Math.sin(WHEEL_LOCK);
  const cos = Math.cos(WHEEL_LOCK);
  const halfL = wheel.axle * m.length + (wl * cos + ww * sin) / 2 + 2;
  const halfW = wheel.track * m.width + (wl * sin + ww * cos) / 2 + 2;
  const body = carSpriteSize(modelId);
  return { w: Math.max(body.w, halfL * 2), h: Math.max(body.h, halfW * 2) };
}

const underCache = new Map<string, HTMLCanvasElement>();

function underSprite(key: string, modelId: CarModelId, scale: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const cached = underCache.get(key);
  if (cached) return cached;
  const size = carUnderSize(modelId);
  const [cv, ctx] = createCanvas(size.w * scale, size.h * scale);
  ctx.scale(scale, scale);
  ctx.translate(size.w / 2, size.h / 2);
  paint(ctx);
  underCache.set(key, cv);
  return cv;
}

/** The rims of the special all-terrain wheels. */
export const SPECIAL_RIM_COLOR = '#b57bff';

/** The four wheels as one picture, the front pair turned by `level` steps (-STEER_LEVELS to STEER_LEVELS). */
export function getWheelSprite(modelId: CarModelId, level: number, scale: number = SPRITE_SCALE, special = false): HTMLCanvasElement {
  return underSprite(`wheels|${modelId}|${level}|${scale}|${special ? 'special' : ''}`, modelId, scale, (ctx) => {
    const m = CAR_MODELS[modelId];
    const wheel = LOOKS[modelId].wheel;
    const wl = wheel.len * m.length;
    const ww = wheel.wid * m.width;
    for (const axle of [1, -1]) {
      for (const side of [1, -1]) {
        ctx.save();
        ctx.translate(axle * wheel.axle * m.length, side * wheel.track * m.width);
        if (axle === 1) ctx.rotate((level / STEER_LEVELS) * WHEEL_LOCK);
        ctx.fillStyle = '#121214';
        ctx.beginPath();
        ctx.roundRect(-wl / 2, -ww / 2, wl, ww, ww * 0.3);
        ctx.fill();
        if (special) {
          // A glowing stripe down the tread, so a car on the special wheels can be told from afar.
          ctx.fillStyle = SPECIAL_RIM_COLOR;
          ctx.beginPath();
          ctx.roundRect(-wl * 0.36, -ww * 0.16, wl * 0.72, ww * 0.32, ww * 0.16);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  });
}

/** The soft shadow of the body and the wheels together, as it falls on the ground. */
export function getShadowSprite(modelId: CarModelId, scale: number = SPRITE_SCALE): HTMLCanvasElement {
  return underSprite(`shadow|${modelId}|${scale}`, modelId, scale, (ctx) => {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    traceCarShadow(ctx, modelId);
    ctx.fill();
  });
}

/** Draws the shadow of a car, with its middle at the origin and its nose along +x. */
export function drawCarShadow(ctx: CanvasRenderingContext2D, modelId: CarModelId): void {
  const size = carUnderSize(modelId);
  ctx.drawImage(getShadowSprite(modelId), -size.w / 2, -size.h / 2, size.w, size.h);
}

/**
 * Makes the pictures a race will need up front (the bodies of its cars, and the shadows and wheels of their models), so
 * that none of them has to be painted in the middle of a frame while the cars are on the move.
 */
export function prepareCarSprites(cars: readonly { modelId: CarModelId; color: string; number: number; wheels?: boolean }[]): void {
  const models = new Map<CarModelId, { plain: boolean; special: boolean }>();
  for (const c of cars) {
    getCarSprite(c.modelId, c.color, c.number);
    const need = models.get(c.modelId) ?? { plain: false, special: false };
    if (c.wheels) need.special = true;
    else need.plain = true;
    models.set(c.modelId, need);
  }
  for (const [id, need] of models) {
    getShadowSprite(id);
    for (let level = -STEER_LEVELS; level <= STEER_LEVELS; level++) {
      if (need.plain) getWheelSprite(id, level);
      if (need.special) getWheelSprite(id, level, SPRITE_SCALE, true);
    }
  }
}

/** Paints a car without its wheels, with its middle at the origin and its nose along +x, in world units. */
export function paintCarBody(ctx: CanvasRenderingContext2D, modelId: CarModelId, color: string, number: number): void {
  const m = CAR_MODELS[modelId];
  const look = LOOKS[modelId];
  const L = m.length;
  const W = m.width;
  const bodyPath = (): void => traceBody(ctx, look, L, W);

  const g = ctx.createLinearGradient(0, -W / 2, 0, W / 2);
  g.addColorStop(0, shade(color, -0.3));
  g.addColorStop(0.32, shade(color, 0.2));
  g.addColorStop(0.68, shade(color, 0.06));
  g.addColorStop(1, shade(color, -0.36));
  bodyPath();
  ctx.fillStyle = g;
  ctx.fill();

  if (look.paint) {
    look.paint({ ctx, L, W, color, number, x: (t) => -L / 2 + t * L, body: bodyPath });
    bodyPath();
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    return;
  }

  ctx.save();
  bodyPath();
  ctx.clip();
  if (look.stripes) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    const x0 = -L / 2 + 0.03 * L;
    const len = L * 0.94;
    if (look.stripes === 1) ctx.fillRect(x0, -0.07 * W, len, 0.14 * W);
    else {
      ctx.fillRect(x0, -0.2 * W, len, 0.09 * W);
      ctx.fillRect(x0, 0.11 * W, len, 0.09 * W);
    }
  }
  if (look.cage) {
    ctx.fillStyle = shade(color, -0.38);
    ctx.fillRect(-L / 2 + 0.03 * L, -0.38 * W, 0.26 * L, 0.76 * W);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.5;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-L / 2 + 0.03 * L + (i * 0.26 * L) / 4, -0.38 * W);
      ctx.lineTo(-L / 2 + 0.03 * L + (i * 0.26 * L) / 4, 0.38 * W);
      ctx.stroke();
    }
  }
  ctx.restore();

  const rx0 = -L / 2 + (look.cage ? 0.34 : 0.17) * L;
  const rx1 = -L / 2 + (look.cage ? 0.42 : 0.3) * L;
  const wx0 = -L / 2 + 0.41 * L;
  const wx1 = -L / 2 + 0.58 * L;

  ctx.save();
  bodyPath();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(wx1, -W / 2, L / 2 - wx1, W);
  ctx.fillRect(-L / 2, -W / 2, rx0 + L / 2, W);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 0.5;
  for (const x of [wx1, rx0]) {
    ctx.beginPath();
    ctx.moveTo(x, -W / 2);
    ctx.lineTo(x, W / 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = shade(color, -0.22);
  for (const side of [-1, 1]) ctx.fillRect(wx0 - 1.6, side * (W * 0.5 + 0.4) - 0.9, 3, 1.8);

  ctx.fillStyle = shade(color, 0.12);
  ctx.beginPath();
  ctx.roundRect(rx1 - 0.5, -0.33 * W, wx0 - rx1 + 1, 0.66 * W, 1.4);
  ctx.fill();
  const glass = ctx.createLinearGradient(0, -W * 0.4, 0, W * 0.4);
  glass.addColorStop(0, '#16283a');
  glass.addColorStop(0.5, '#0a131d');
  glass.addColorStop(1, '#16283a');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(wx0, -0.35 * W);
  ctx.lineTo(wx1, -0.26 * W);
  ctx.lineTo(wx1, 0.26 * W);
  ctx.lineTo(wx0, 0.35 * W);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(rx0, -0.27 * W);
  ctx.lineTo(rx1, -0.35 * W);
  ctx.lineTo(rx1, 0.35 * W);
  ctx.lineTo(rx0, 0.27 * W);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(170,215,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(wx0 + 0.4, -0.3 * W);
  ctx.lineTo(wx0 + (wx1 - wx0) * 0.5, -0.24 * W);
  ctx.lineTo(wx0 + (wx1 - wx0) * 0.28, 0.02 * W);
  ctx.lineTo(wx0 + 0.4, 0.08 * W);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(rx1, -0.35 * W);
  ctx.lineTo(wx0, -0.35 * W);
  ctx.moveTo(rx1, 0.35 * W);
  ctx.lineTo(wx0, 0.35 * W);
  ctx.stroke();

  if (look.scoop) {
    ctx.fillStyle = '#16161a';
    ctx.fillRect(-L / 2 + 0.66 * L, -0.15 * W, 0.16 * L, 0.3 * W);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 0.4;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-L / 2 + 0.66 * L + (i * 0.16 * L) / 4, -0.15 * W);
      ctx.lineTo(-L / 2 + 0.66 * L + (i * 0.16 * L) / 4, 0.15 * W);
      ctx.stroke();
    }
  }
  if (look.lightBar) {
    ctx.fillStyle = '#ffe9a8';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(wx1 + 1.2, i * 0.11 * W, 0.9, 0, TAU);
      ctx.fill();
    }
  }
  if (look.wing !== 'none') {
    const big = look.wing === 'big';
    ctx.fillStyle = '#141418';
    ctx.fillRect(-L / 2 - (big ? 1.6 : 0.6), (big ? -0.58 : -0.5) * W, big ? 0.13 * L : 0.07 * L, (big ? 1.16 : 1) * W);
    ctx.fillStyle = shade(color, -0.1);
    ctx.fillRect(-L / 2 - (big ? 1.6 : 0.6), (big ? -0.58 : -0.5) * W, 0.9, (big ? 1.16 : 1) * W);
  }

  ctx.fillStyle = '#fff6c4';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(L / 2 - 0.07 * L, side * 0.27 * W, 0.045 * L, 0.075 * W, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ff3b30';
  for (const side of [-1, 1]) ctx.fillRect(-L / 2 + 0.012 * L, side * 0.3 * W - 1.2, 0.04 * L, 2.4);

  drawRoundel(ctx, number, (rx1 + wx0) / 2, 0, 0.19 * W);

  bodyPath();
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/* ------------------------------------------------------------- weapon icons */

export function drawWeaponIcon(ctx: CanvasRenderingContext2D, id: WeaponId, cx: number, cy: number, size: number, color = '#ffffff'): void {
  ctx.save();
  ctx.translate(cx, cy);
  const u = size / 24;
  ctx.scale(u, u);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (id) {
    case 'gun':
      for (const y of [-7, 0, 7]) {
        ctx.beginPath();
        ctx.moveTo(-10, y - 2.2);
        ctx.lineTo(5, y - 2.2);
        ctx.lineTo(10, y);
        ctx.lineTo(5, y + 2.2);
        ctx.lineTo(-10, y + 2.2);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case 'laser':
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-11, 6);
      ctx.lineTo(8, -7);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-11, 10);
      ctx.lineTo(11, -4);
      ctx.moveTo(-8, 3);
      ctx.lineTo(11, -9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(10, -8, 3, 0, TAU);
      ctx.fill();
      break;
    case 'missile':
      ctx.beginPath();
      ctx.moveTo(-11, -3);
      ctx.lineTo(4, -3);
      ctx.lineTo(11, 0);
      ctx.lineTo(4, 3);
      ctx.lineTo(-11, 3);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-11, -3);
      ctx.lineTo(-6, -9);
      ctx.lineTo(-3, -3);
      ctx.moveTo(-11, 3);
      ctx.lineTo(-6, 9);
      ctx.lineTo(-3, 3);
      ctx.fill();
      break;
    case 'bomb':
      ctx.beginPath();
      ctx.arc(-1, 2, 8, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(4, -4);
      ctx.quadraticCurveTo(8, -9, 11, -7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(11, -8, 1.8, 0, TAU);
      ctx.fill();
      break;
    case 'mine':
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, TAU);
      ctx.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.22) * 6, Math.sin(a - 0.22) * 6);
        ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
        ctx.lineTo(Math.cos(a + 0.22) * 6, Math.sin(a + 0.22) * 6);
        ctx.fill();
      }
      break;
    case 'flame':
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(1, -11.5);
      ctx.bezierCurveTo(1, -6, 8, -3, 8, 3);
      ctx.bezierCurveTo(8, 8, 4.5, 11.5, 0, 11.5);
      ctx.bezierCurveTo(-4.5, 11.5, -8, 8, -8, 3.5);
      ctx.bezierCurveTo(-8, 0, -5.5, -2, -5, -5.5);
      ctx.bezierCurveTo(-2.5, -3.5, -1.5, -7, 1, -11.5);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0.5, -1);
      ctx.bezierCurveTo(0.5, 1.5, 4, 3, 4, 6);
      ctx.bezierCurveTo(4, 8.5, 2.2, 9.5, 0, 9.5);
      ctx.bezierCurveTo(-2.4, 9.5, -4, 8, -4, 6);
      ctx.bezierCurveTo(-4, 4, -1.5, 3, 0.5, -1);
      ctx.closePath();
      ctx.fill();
      break;
    case 'oil':
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.bezierCurveTo(3, -6, 7, -2, 7, 2);
      ctx.bezierCurveTo(7, 5.5, 4, 7.5, 0, 7.5);
      ctx.bezierCurveTo(-4, 7.5, -7, 5.5, -7, 2);
      ctx.bezierCurveTo(-7, -2, -3, -6, 0, -11);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 10.6, 10.5, 2.2, 0, 0, TAU);
      ctx.stroke();
      break;
    case 'plasma':
      ctx.beginPath();
      ctx.arc(4.5, 0, 5.5, 0, TAU);
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-11, 0);
      ctx.lineTo(-1, 0);
      ctx.stroke();
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(-9, -5.5);
      ctx.lineTo(-2.5, -3.4);
      ctx.moveTo(-9, 5.5);
      ctx.lineTo(-2.5, 3.4);
      ctx.stroke();
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(4.5, 0, 9.2, -1.0, 1.0);
      ctx.stroke();
      break;
    case 'shield':
      // A car inside its bubble, with the field lines bending round it.
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(0, 0, 10.4, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-6, -3.4, 12, 6.8, 3);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 7.4, -2.3, -0.9);
      ctx.moveTo(Math.cos(0.9) * 7.4, Math.sin(0.9) * 7.4);
      ctx.arc(0, 0, 7.4, 0.9, 2.3);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

export function weaponIconUrl(id: WeaponId, size = 48, color = '#ffffff'): string {
  const [cv, ctx] = createCanvas(size, size);
  drawWeaponIcon(ctx, id, size / 2, size / 2, size * 0.85, color);
  return cv.toDataURL();
}

export type EquipmentId = 'wheels' | 'nitro' | 'jump';

/** The icons of the special equipment: the all-terrain wheels, the nitro canisters and the turbo jump. Drawn in 24 units, centred. */
export function drawEquipmentIcon(ctx: CanvasRenderingContext2D, id: EquipmentId, cx: number, cy: number, size: number, color = '#ffffff'): void {
  ctx.save();
  ctx.translate(cx, cy);
  const u = size / 24;
  ctx.scale(u, u);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (id === 'wheels') {
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(0, 0, 8.6, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1.7;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 2.6, Math.sin(a) * 2.6);
      ctx.lineTo(Math.cos(a) * 6.2, Math.sin(a) * 6.2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, TAU);
    ctx.fill();
  } else if (id === 'jump') {
    // Two chevrons leaping up, over the shadow the car leaves on the ground.
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-7.5, -2.4);
    ctx.lineTo(0, -9.9);
    ctx.lineTo(7.5, -2.4);
    ctx.moveTo(-7.5, 4.4);
    ctx.lineTo(0, -3.1);
    ctx.lineTo(7.5, 4.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 10.4, 7.6, 2.2, 0, 0, TAU);
    ctx.fill();
  } else {
    // A bolt of lightning.
    ctx.beginPath();
    ctx.moveTo(3.2, -11.5);
    ctx.lineTo(-6.6, 1.4);
    ctx.lineTo(-0.9, 1.4);
    ctx.lineTo(-3.4, 11.5);
    ctx.lineTo(6.8, -2.2);
    ctx.lineTo(1.1, -2.2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function equipmentIconUrl(id: EquipmentId, size = 48, color = '#ffffff'): string {
  const [cv, ctx] = createCanvas(size, size);
  drawEquipmentIcon(ctx, id, size / 2, size / 2, size * 0.85, color);
  return cv.toDataURL();
}

export function upgradeIconUrl(id: 'engine' | 'tires' | 'armor', size = 48, color = '#ffffff'): string {
  const [cv, ctx] = createCanvas(size, size);
  ctx.translate(size / 2, size / 2);
  const u = size / 24;
  ctx.scale(u, u);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  if (id === 'engine') {
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i / 8) * TAU);
      ctx.fillRect(-2.2, -10.5, 4.4, 5);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, TAU);
    ctx.arc(0, 0, 3.2, 0, TAU, true);
    ctx.fill('evenodd');
  } else if (id === 'tires') {
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 5.4, Math.sin(a) * 5.4);
      ctx.lineTo(Math.cos(a) * 10.6, Math.sin(a) * 10.6);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(9, -7.5);
    ctx.lineTo(8, 2);
    ctx.quadraticCurveTo(6, 8, 0, 11);
    ctx.quadraticCurveTo(-6, 8, -8, 2);
    ctx.lineTo(-9, -7.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(0, 7);
    ctx.lineTo(5.5, 1);
    ctx.lineTo(5.5, -4.5);
    ctx.closePath();
    ctx.fill();
  }
  return cv.toDataURL();
}

export function carPreviewUrl(modelId: CarModelId, color: string, number: number, px = 240, specialWheels = false): string {
  const m = CAR_MODELS[modelId];
  const wheel = LOOKS[modelId].wheel;
  const height = Math.round(px * 0.55);
  const [cv, ctx] = createCanvas(px, height);
  // The wheels reach out beyond the body on some cars, so the picture is scaled to keep them in view.
  const reach = Math.max(m.width / 2, (wheel.track + wheel.wid / 2) * m.width);
  const scale = Math.min((px * 0.82) / m.length, (height * 0.46) / reach);
  ctx.translate(px / 2, height / 2);
  ctx.scale(scale, scale);
  drawCarSprite(ctx, modelId, color, number, 0, Math.min(10, Math.ceil(scale * 1.5)), specialWheels);
  return cv.toDataURL();
}

/** Draws wheels and body at the origin, nose pointing +x, in world units. Rotate/translate the context first. */
export function drawCarSprite(
  ctx: CanvasRenderingContext2D,
  modelId: CarModelId,
  color: string,
  number: number,
  steer: number,
  spriteScale: number = SPRITE_SCALE,
  specialWheels = false,
): void {
  const level = Math.round(clamp(steer, -1, 1) * STEER_LEVELS);
  const under = carUnderSize(modelId);
  ctx.drawImage(getWheelSprite(modelId, level, spriteScale, specialWheels), -under.w / 2, -under.h / 2, under.w, under.h);
  const sprite = getCarSprite(modelId, color, number, spriteScale);
  const size = carSpriteSize(modelId);
  ctx.drawImage(sprite, -size.w / 2, -size.h / 2, size.w, size.h);
}

/* ----------------------------------------------------------------- scenery */

export interface SceneryArt {
  canvas: HTMLCanvasElement;
  /** World size of the sprite's width/height at scale 1. */
  w: number;
  h: number;
  /** Solid footprint (buildings only), used to cast a shadow along world axes. */
  footprint?: { w: number; h: number };
}

const sceneryCache = new Map<string, SceneryArt>();
const SCENERY_RES = 2;

const ROCK_PALETTE: Record<ThemeId, [string, string]> = {
  meadow: ['#8a8f98', '#c0c5cc'],
  desert: ['#b9966b', '#dcc197'],
  arctic: ['#8794a3', '#dfe9f2'],
  volcano: ['#3a3236', '#6b5a5c'],
  city: ['#7b8088', '#aab0b9'],
};

function blob(ctx: CanvasRenderingContext2D, rng: Rng, cx: number, cy: number, radius: number, verts: number, jitter: number): void {
  ctx.beginPath();
  for (let i = 0; i < verts; i++) {
    const a = (i / verts) * TAU;
    const r = radius * (1 - jitter + rng.next() * jitter * 2);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawScenery(kind: SceneryKind, theme: ThemeId, variant: number): SceneryArt {
  const rng = new Rng(variant * 7919 + kind.length * 131 + theme.length);
  const R = SCENERY_RES;
  const dims: Record<SceneryKind, [number, number]> = {
    tree: [96, 96], bush: [64, 64], rock: [56, 56], flowers: [64, 64], cactus: [60, 60],
    pine: [88, 88], ice: [72, 72], lavarock: [64, 64], building: [190, 150], crates: [64, 64],
  };
  const [w, h] = dims[kind];
  const [cv, ctx] = createCanvas(w * R, h * R);
  ctx.scale(R, R);
  ctx.translate(w / 2, h / 2);
  let footprint: { w: number; h: number } | undefined;

  const shadow = (rx: number, ry: number, ox = 5, oy = 7): void => {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.ellipse(ox, oy, rx, ry, 0, 0, TAU);
    ctx.fill();
  };

  switch (kind) {
    case 'tree': {
      shadow(34, 30);
      const greens = ['#1f5e2a', '#2f7d32', '#3e9a3c', '#58b04b'];
      for (let i = 0; i < 7; i++) {
        const a = rng.range(0, TAU);
        const d = rng.range(0, 18);
        const r = rng.range(15, 22);
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const g = ctx.createRadialGradient(x - 5, y - 6, 1, x, y, r);
        g.addColorStop(0, greens[3]!);
        g.addColorStop(0.55, greens[rng.int(1, 2)]!);
        g.addColorStop(1, greens[0]!);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'bush': {
      shadow(22, 18, 3, 5);
      for (let i = 0; i < 5; i++) {
        const a = rng.range(0, TAU);
        const d = rng.range(0, 11);
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        const g = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 12);
        g.addColorStop(0, '#5cb552');
        g.addColorStop(1, '#25652f');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rng.range(9, 13), 0, TAU);
        ctx.fill();
      }
      if (variant % 2 === 1) {
        ctx.fillStyle = '#e8445a';
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.arc(rng.range(-12, 12), rng.range(-12, 12), 1.6, 0, TAU);
          ctx.fill();
        }
      }
      break;
    }
    case 'rock': {
      const [dark, light] = ROCK_PALETTE[theme];
      shadow(20, 16, 4, 6);
      blob(ctx, rng, 0, 0, 19, 8, 0.22);
      const g = ctx.createLinearGradient(-16, -16, 16, 16);
      g.addColorStop(0, light);
      g.addColorStop(1, dark);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (theme === 'arctic') {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        blob(ctx, rng, -3, -4, 10, 7, 0.3);
        ctx.fill();
      }
      break;
    }
    case 'flowers': {
      ctx.fillStyle = 'rgba(40,110,45,0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, TAU);
      ctx.fill();
      const colors = ['#ffffff', '#ffd23f', '#ff7aa8', '#b48cff'];
      for (let i = 0; i < 22; i++) {
        const a = rng.range(0, TAU);
        const d = Math.sqrt(rng.next()) * 22;
        ctx.fillStyle = colors[rng.int(0, 3)]!;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * d, Math.sin(a) * d, rng.range(2, 3.6), 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'cactus': {
      shadow(15, 15, 3, 5);
      ctx.fillStyle = '#3f8a3c';
      ctx.strokeStyle = '#27602a';
      ctx.lineWidth = 1.2;
      const arm = (angle: number, len: number): void => {
        ctx.save();
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.roundRect(0, -3.2, len, 6.4, 3.2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      arm(0, 20);
      arm(Math.PI * 0.9, 17);
      arm(-Math.PI * 0.55, 14);
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff6fa0';
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, TAU);
      ctx.fill();
      break;
    }
    case 'pine': {
      shadow(30, 28);
      for (let layer = 0; layer < 3; layer++) {
        const r = 32 - layer * 8;
        ctx.fillStyle = ['#17482f', '#1f6040', '#2a7a4f'][layer]!;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU + layer * 0.2;
          const rr = i % 2 === 0 ? r : r * 0.62;
          ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(rng.range(-14, 6), rng.range(-14, 6), rng.range(3, 6), 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'ice': {
      for (let i = 0; i < 4; i++) {
        const x = rng.range(-12, 12);
        const y = rng.range(-12, 12);
        ctx.fillStyle = `rgba(${150 + i * 18},${205 + i * 10},255,0.85)`;
        blob(ctx, rng, x, y, rng.range(10, 16), 6, 0.12);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      break;
    }
    case 'lavarock': {
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 30);
      glow.addColorStop(0, 'rgba(255,110,30,0.35)');
      glow.addColorStop(1, 'rgba(255,110,30,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-32, -32, 64, 64);
      shadow(20, 16, 4, 6);
      blob(ctx, rng, 0, 0, 19, 9, 0.25);
      ctx.fillStyle = '#2a2124';
      ctx.fill();
      ctx.strokeStyle = '#120c0e';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = '#ff7a2f';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(rng.range(-10, 10), rng.range(-10, 10));
        ctx.lineTo(rng.range(-10, 10), rng.range(-10, 10));
        ctx.lineTo(rng.range(-10, 10), rng.range(-10, 10));
        ctx.stroke();
      }
      break;
    }
    case 'building': {
      const bw = rng.range(120, 170);
      const bh = rng.range(84, 120);
      footprint = { w: bw, h: bh };
      const roofs = ['#7d8794', '#9a8f84', '#6f7a88', '#a1887f'];
      const roof = roofs[variant % roofs.length]!;
      ctx.fillStyle = shade(roof, 0.22);
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
      ctx.fillStyle = roof;
      ctx.fillRect(-bw / 2 + 5, -bh / 2 + 5, bw - 10, bh - 10);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      for (let i = 0; i < 3; i++) {
        const ux = rng.range(-bw / 2 + 12, bw / 2 - 30);
        const uy = rng.range(-bh / 2 + 12, bh / 2 - 26);
        ctx.fillRect(ux, uy, rng.range(14, 26), rng.range(12, 20));
      }
      if (variant === 2) {
        ctx.strokeStyle = '#ffd23f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(bw, bh) * 0.3, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#ffd23f';
        ctx.font = 'bold 22px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('H', 0, 1);
      }
      break;
    }
    case 'crates': {
      shadow(26, 22, 4, 6);
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.translate(rng.range(-9, 9), rng.range(-9, 9));
        ctx.rotate(rng.range(-0.5, 0.5));
        ctx.fillStyle = '#a47a43';
        ctx.strokeStyle = '#5b3f1d';
        ctx.lineWidth = 1.4;
        ctx.fillRect(-10, -10, 20, 20);
        ctx.strokeRect(-10, -10, 20, 20);
        ctx.beginPath();
        ctx.moveTo(-10, -10);
        ctx.lineTo(10, 10);
        ctx.moveTo(10, -10);
        ctx.lineTo(-10, 10);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
  }
  return { canvas: cv, w, h, footprint };
}

export function getSceneryArt(kind: SceneryKind, theme: ThemeId, variant: number): SceneryArt {
  const key = `${kind}|${theme}|${variant}`;
  let art = sceneryCache.get(key);
  if (!art) {
    art = drawScenery(kind, theme, variant);
    sceneryCache.set(key, art);
  }
  return art;
}
