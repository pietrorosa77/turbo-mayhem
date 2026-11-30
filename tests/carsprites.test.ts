import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CAR_MODELS, CAR_MODEL_ORDER, type CarModelId, type WeaponId } from '../src/game/data';
import { paintMounts, type Mounts } from '../src/render/carMounts';
import { SPRITE_SCALE, STEER_LEVELS, carSpriteSize, carUnderSize, drawCarSprite, getShadowSprite, getWheelSprite, prepareCarSprites, wheelLayout } from '../src/render/sprites';

/** Records how far from the origin everything painted reaches. */
class Reach {
  x = 0;
  y = 0;
  calls = 0;
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  private at(x: number, y: number): void {
    this.x = Math.max(this.x, Math.abs(x));
    this.y = Math.max(this.y, Math.abs(y));
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    this.calls++;
    this.at(x, y);
    this.at(x + w, y + h);
  }
  roundRect(x: number, y: number, w: number, h: number): void {
    this.fillRect(x, y, w, h);
  }
  arc(x: number, y: number, r: number): void {
    this.calls++;
    this.at(x - r, y - r);
    this.at(x + r, y + r);
  }
  moveTo(x: number, y: number): void {
    this.at(x, y);
  }
  lineTo(x: number, y: number): void {
    this.at(x, y);
  }
  beginPath(): void {}
  closePath(): void {}
  fill(): void {}
  stroke(): void {}
}

const WEAPONS: WeaponId[] = ['gun', 'laser', 'missile', 'bomb', 'mine', 'flame', 'oil', 'plasma', 'shield'];
const DROPS: WeaponId[] = ['mine', 'bomb', 'oil', 'shield'];

describe('weapon mounts', () => {
  it('stay inside the picture they are painted on, for every car, weapon and state', () => {
    for (const modelId of CAR_MODEL_ORDER) {
      const size = carSpriteSize(modelId);
      for (const front of WEAPONS) {
        for (const rear of WEAPONS) {
          for (const drop of DROPS) {
            for (const flags of [0, 1, 2, 3, 4, 5, 6, 7]) {
              const r = new Reach();
              const mounts: Mounts = { modelId, front, rear, drop, frontReady: !!(flags & 1), rearReady: !!(flags & 2), hasDrop: !!(flags & 4) };
              paintMounts(r as never, mounts);
              const label = `${modelId} ${front}/${rear}/${drop}`;
              expect(r.x, label).toBeLessThanOrEqual(size.w / 2);
              expect(r.y, label).toBeLessThanOrEqual(size.h / 2);
            }
          }
        }
      }
    }
  });

  it('paint nothing for the drop dispensers when there is nothing left to drop', () => {
    const base: Mounts = { modelId: 'cruiser', front: 'gun', rear: 'gun', drop: 'mine', frontReady: true, rearReady: true, hasDrop: false };
    const without = new Reach();
    const withDrop = new Reach();
    paintMounts(without as never, base);
    paintMounts(withDrop as never, { ...base, hasDrop: true });
    expect(withDrop.calls - without.calls).toBe(2);
  });
});

const fakeCanvases: { width: number; height: number; drawn: unknown[] }[] = [];
const savedDocument = (globalThis as { document?: unknown }).document;

/** A context that draws nothing and notes the pictures it was asked to draw. */
function spriteCtx(target: { drawn: unknown[] }): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  return new Proxy({} as Record<string, unknown>, {
    get: (_store, name) => {
      const method = String(name);
      if (method === 'drawImage') return (img: unknown) => target.drawn.push(img);
      if (method === 'createLinearGradient' || method === 'createRadialGradient') return () => gradient;
      return () => undefined;
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
}

beforeEach(() => {
  fakeCanvases.length = 0;
  Object.assign(globalThis, {
    document: {
      createElement: () => {
        const c = { width: 0, height: 0, drawn: [] as unknown[], getContext: () => spriteCtx(c) };
        fakeCanvases.push(c);
        return c;
      },
    },
  });
});

afterEach(() => {
  Object.assign(globalThis, { document: savedDocument });
});

describe('the wheels and the shadow of a car', () => {
  it('have room for the wheels, even the front ones turned as far as they go', () => {
    for (const id of CAR_MODEL_ORDER) {
      const m = CAR_MODELS[id];
      const w = wheelLayout(id);
      const size = carUnderSize(id);
      const len = w.len * m.length;
      const wid = w.wid * m.width;
      for (const axle of [1, -1]) {
        for (const side of [1, -1]) {
          const angles = axle === 1 ? [-0.5, 0, 0.5] : [0];
          for (const a of angles) {
            // The corners of the wheel, turned about its middle and placed on the car.
            for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
              const lx = (cx * len) / 2;
              const ly = (cy * wid) / 2;
              const x = axle * w.axle * m.length + lx * Math.cos(a) - ly * Math.sin(a);
              const y = side * w.track * m.width + lx * Math.sin(a) + ly * Math.cos(a);
              expect(Math.abs(x), `${id} wheel x`).toBeLessThanOrEqual(size.w / 2);
              expect(Math.abs(y), `${id} wheel y`).toBeLessThanOrEqual(size.h / 2);
            }
          }
        }
      }
      expect(size.w).toBeGreaterThanOrEqual(carSpriteSize(id).w);
      expect(size.h).toBeGreaterThanOrEqual(carSpriteSize(id).h);
    }
  });

  it('are painted once and kept, the special ones apart from the plain ones', () => {
    const id: CarModelId = 'cruiser';
    expect(getWheelSprite(id, 0)).toBe(getWheelSprite(id, 0));
    expect(getWheelSprite(id, 1)).not.toBe(getWheelSprite(id, 0));
    expect(getShadowSprite(id)).toBe(getShadowSprite(id));
    expect(getWheelSprite(id, 0, SPRITE_SCALE, true)).toBe(getWheelSprite(id, 0, SPRITE_SCALE, true));
    expect(getWheelSprite(id, 0, SPRITE_SCALE, true)).not.toBe(getWheelSprite(id, 0));
  });

  it('are the special ones for a car that has them', () => {
    const id: CarModelId = 'cruiser';
    const target = { drawn: [] as unknown[] };
    drawCarSprite(spriteCtx(target), id, '#e63946', 7, 0, SPRITE_SCALE, true);
    expect(target.drawn[0]).toBe(getWheelSprite(id, 0, SPRITE_SCALE, true));
    expect(target.drawn).toHaveLength(2);
  });

  it('show steering in a few steps, so a car does not need a picture for every angle', () => {
    const id: CarModelId = 'cruiser';
    const sprites = (steer: number): unknown[] => {
      const target = { drawn: [] as unknown[] };
      drawCarSprite(spriteCtx(target), id, '#e63946', 7, steer);
      return target.drawn;
    };
    const [wheelsNone] = sprites(0.03);
    expect(sprites(-0.05)[0]).toBe(wheelsNone);
    expect(sprites(0.8)[0]).toBe(getWheelSprite(id, 3));
    // Beyond full lock is still full lock.
    expect(sprites(5)[0]).toBe(getWheelSprite(id, STEER_LEVELS));
    expect(sprites(-5)[0]).toBe(getWheelSprite(id, -STEER_LEVELS));
    // The body goes on top of the wheels.
    expect(sprites(0)).toHaveLength(2);
  });

  it('are all made ahead of the race for the cars in it', () => {
    const ids: CarModelId[] = ['cruiser', 'dart'];
    prepareCarSprites([
      { modelId: ids[0]!, color: '#aa0000', number: 3 },
      { modelId: ids[0]!, color: '#00aa00', number: 4 },
      { modelId: ids[1]!, color: '#0000aa', number: 5 },
    ]);
    // Three bodies, and for each of the two models a shadow and a wheel picture for each steering position (the cruiser's
    // are already there from the tests above).
    const made = fakeCanvases.length;
    expect(made).toBeGreaterThanOrEqual(3);
    expect(made).toBeLessThanOrEqual(3 + 2 * (1 + 2 * STEER_LEVELS + 1));
    const before = fakeCanvases.length;
    prepareCarSprites([{ modelId: ids[1]!, color: '#0000aa', number: 5 }]);
    expect(fakeCanvases.length).toBe(before);
  });

  it('are made ahead of the race in the special kind too, for the cars that have the special wheels', () => {
    const id: CarModelId = 'phantom';
    prepareCarSprites([{ modelId: id, color: '#123456', number: 9, wheels: true }]);
    const before = fakeCanvases.length;
    for (let level = -STEER_LEVELS; level <= STEER_LEVELS; level++) getWheelSprite(id, level, SPRITE_SCALE, true);
    expect(fakeCanvases.length).toBe(before);
  });
});
