import { describe, expect, it } from 'vitest';
import { CAR_MODELS, CAR_MODEL_ORDER, type CarModel } from '../src/game/data';
import { bodyHalfWidth, paintCarBody, traceCarShadow } from '../src/render/sprites';

const MODELS = CAR_MODEL_ORDER.map((id) => CAR_MODELS[id]);

describe('the car models', () => {
  it('are all in the pick-a-car list, once each, with a name and a description of their own', () => {
    expect([...CAR_MODEL_ORDER].sort()).toEqual(Object.keys(CAR_MODELS).sort());
    expect(new Set(MODELS.map((m) => m.name)).size).toBe(MODELS.length);
    expect(new Set(MODELS.map((m) => m.blurb)).size).toBe(MODELS.length);
    for (const id of CAR_MODEL_ORDER) expect(CAR_MODELS[id].id).toBe(id);
    for (const m of MODELS) {
      for (const bar of Object.values(m.stats)) {
        expect(bar).toBeGreaterThanOrEqual(1);
        expect(bar).toBeLessThanOrEqual(10);
      }
      expect(m.length).toBeGreaterThan(m.width);
    }
  });

  it('never have one car that is simply better than another in every way', () => {
    const traits = (m: CarModel): number[] => [m.topSpeed, m.accel, m.brake, m.grip, m.steer, m.hp, -m.offroad];
    for (const a of MODELS) {
      for (const b of MODELS) {
        if (a === b) continue;
        const [ta, tb] = [traits(a), traits(b)];
        const dominates = ta.every((v, i) => v >= tb[i]!) && ta.some((v, i) => v > tb[i]!);
        expect(dominates, `${a.name} beats ${b.name} at everything`).toBe(false);
      }
    }
  });

  it('show stat bars that agree with the numbers behind them', () => {
    for (const a of MODELS) {
      for (const b of MODELS) {
        const why = `${a.name} against ${b.name}`;
        if (a.topSpeed > b.topSpeed) expect(a.stats.speed, `speed of ${why}`).toBeGreaterThanOrEqual(b.stats.speed);
        if (a.accel > b.accel) expect(a.stats.accel, `acceleration of ${why}`).toBeGreaterThanOrEqual(b.stats.accel);
        if (a.hp > b.hp) expect(a.stats.armor, `armour of ${why}`).toBeGreaterThanOrEqual(b.stats.armor);
        if (a.grip >= b.grip && a.steer >= b.steer) expect(a.stats.handling, `handling of ${why}`).toBeGreaterThanOrEqual(b.stats.handling);
      }
    }
  });
});

describe('the car silhouettes', () => {
  it('measure the body width from the middle of the car, and nothing beyond its ends', () => {
    for (const m of MODELS) {
      expect(bodyHalfWidth(m.id, -m.length / 2 - 1)).toBe(0);
      expect(bodyHalfWidth(m.id, m.length / 2 + 1)).toBe(0);
      for (let i = 0; i <= 20; i++) {
        const half = bodyHalfWidth(m.id, -m.length / 2 + (m.length * i) / 20);
        expect(half, `${m.name} at ${i}/20`).toBeGreaterThan(0);
        expect(half, `${m.name} at ${i}/20`).toBeLessThanOrEqual(m.width / 2);
      }
    }
    // The saloon has its full width a fifth of the way along and is a little narrower at the tail, halfway to that point.
    expect(bodyHalfWidth('cruiser', -15)).toBeCloseTo(13, 6);
    expect(bodyHalfWidth('cruiser', -18.75)).toBeCloseTo(12.48, 6);
  });
});

/** Everything a fake canvas was asked to draw, kept to see whether it is sensible. */
interface Drawing {
  points: [number, number][];
  problems: string[];
  calls: Record<string, number>;
  /** Currently open save() calls. */
  open: number;
}

/** A canvas context that draws nothing and only notes where it was asked to draw. There is no DOM in the tests. */
function fakeCanvas(): { ctx: CanvasRenderingContext2D; drawing: Drawing } {
  const drawing: Drawing = { points: [], problems: [], calls: {}, open: 0 };
  const point = (x: number, y: number): void => {
    drawing.points.push([x, y]);
  };
  const box = (x: number, y: number, w: number, h: number): void => {
    point(x, y);
    point(x + w, y + h);
  };
  const handlers: Record<string, (...args: number[]) => unknown> = {
    save: () => drawing.open++,
    restore: () => {
      if (--drawing.open < 0) drawing.problems.push('restore without save');
    },
    moveTo: point,
    lineTo: point,
    quadraticCurveTo: (cx, cy, x, y) => {
      point(cx, cy);
      point(x, y);
    },
    arcTo: (x1, y1, x2, y2, r) => {
      if (r < 0) drawing.problems.push('arcTo with a negative radius');
      point(x1, y1);
      point(x2, y2);
    },
    arc: (x, y, r) => {
      if (r < 0) drawing.problems.push('arc with a negative radius');
      box(x - r, y - r, r * 2, r * 2);
    },
    ellipse: (x, y, rx, ry) => {
      if (rx < 0 || ry < 0) drawing.problems.push('ellipse with a negative radius');
      box(x - rx, y - ry, rx * 2, ry * 2);
    },
    rect: box,
    fillRect: box,
    roundRect: (x, y, w, h, r) => {
      if (r < 0) drawing.problems.push('roundRect with a negative radius');
      box(x, y, w, h);
    },
    // The text comes first; only where it goes matters here.
    fillText: (_text, x, y) => point(x, y),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
  };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_target, name) => {
      const method = String(name);
      return (...args: number[]) => {
        drawing.calls[method] = (drawing.calls[method] ?? 0) + 1;
        if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) drawing.problems.push(`${method}(${args.join(', ')})`);
        return handlers[method]?.(...args);
      };
    },
    set: () => true,
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawing };
}

describe('painting the cars', () => {
  it('stays on the sprite, with numbers that make sense, for every model and every race number', () => {
    for (const id of CAR_MODEL_ORDER) {
      const m = CAR_MODELS[id];
      for (const number of [1, 8, 15]) {
        const { ctx, drawing } = fakeCanvas();
        paintCarBody(ctx, id, '#e63946', number);
        const label = `${m.name} number ${number}`;
        expect(drawing.problems, label).toEqual([]);
        expect(drawing.open, `${label} leaves a save() open`).toBe(0);
        expect(drawing.calls.fill, `${label} draws something`).toBeGreaterThan(5);
        // The sprite has eight units to spare around the car, and the wheels are drawn separately.
        for (const [x, y] of drawing.points) {
          expect(Math.abs(x), `${label} at x ${x.toFixed(1)}`).toBeLessThanOrEqual(m.length / 2 + 8);
          expect(Math.abs(y), `${label} at y ${y.toFixed(1)}`).toBeLessThanOrEqual(m.width / 2 + 8);
        }
      }
    }
  });

  it('puts a shadow under the body and all four wheels', () => {
    for (const id of CAR_MODEL_ORDER) {
      const { ctx, drawing } = fakeCanvas();
      traceCarShadow(ctx, id);
      expect(drawing.problems, id).toEqual([]);
      expect(drawing.calls.roundRect, id).toBe(4);
    }
  });
});
