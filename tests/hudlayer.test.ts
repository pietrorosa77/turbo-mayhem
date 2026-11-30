import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HudLayer } from '../src/render/hudLayer';

class FakeCtx {
  blits = 0;
  clears = 0;
  clearRect(): void {
    this.clears++;
  }
  drawImage(): void {
    this.blits++;
  }
}

const target = (): CanvasRenderingContext2D => new FakeCtx() as never;
const saved = (globalThis as { document?: unknown }).document;

beforeEach(() => {
  Object.assign(globalThis, {
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => new FakeCtx() }) },
  });
});

afterEach(() => {
  Object.assign(globalThis, { document: saved });
});

describe('HUD layer', () => {
  it('paints the first time it is drawn, then shows the picture until the period has passed', () => {
    const layer = new HudLayer(0, 1, 0.05);
    const out = new FakeCtx();
    let painted = 0;
    const paint = (): void => {
      painted++;
    };
    expect(layer.draw(out as never, 400, 300, paint)).toBe(true);
    expect(painted).toBe(1);
    for (let i = 0; i < 2; i++) {
      layer.tick(1 / 60);
      layer.draw(out as never, 400, 300, paint);
    }
    expect(painted).toBe(1);
    layer.tick(1 / 60);
    layer.draw(out as never, 400, 300, paint);
    expect(painted).toBe(2);
    expect(out.blits).toBe(4);
  });

  it('paints about every period however many frames that is', () => {
    for (const fps of [30, 60, 144]) {
      const layer = new HudLayer(0, 1, 0.05);
      let painted = 0;
      const frames = fps * 10;
      for (let i = 0; i < frames; i++) {
        layer.tick(1 / fps);
        layer.draw(target(), 400, 300, () => painted++);
      }
      expect(painted).toBeGreaterThan(10 / 0.06);
      expect(painted).toBeLessThan(10 / 0.04);
    }
  });

  it('lets the views take turns instead of all painting on the same frame', () => {
    const count = 4;
    const layers = Array.from({ length: count }, (_, i) => new HudLayer(i, count, 0.05));
    let worst = 0;
    let total = 0;
    for (let frame = 0; frame < 600; frame++) {
      let paintedNow = 0;
      for (const layer of layers) {
        layer.tick(1 / 60);
        layer.draw(target(), 960, 540, () => paintedNow++);
      }
      // The first frame has to paint everything; after that the turns are staggered.
      if (frame > 0) {
        worst = Math.max(worst, paintedNow);
        total += paintedNow;
      }
    }
    expect(worst).toBeLessThanOrEqual(2);
    // About 20 times a second each, so 4 views cost about a third of the paintings that 4 views each frame would.
    expect(total / 599).toBeLessThan(1.6);
    expect(total / 599).toBeGreaterThan(1);
  });

  it('keeps taking turns after a long frame, which the game cuts to 0.1 s for every view alike', () => {
    const count = 4;
    const layers = Array.from({ length: count }, (_, i) => new HudLayer(i, count, 0.05));
    const play = (frames: number, dt: number): { worst: number; mean: number } => {
      let worst = 0;
      let total = 0;
      for (let frame = 0; frame < frames; frame++) {
        let paintedNow = 0;
        for (const layer of layers) {
          layer.tick(dt);
          layer.draw(target(), 960, 540, () => paintedNow++);
        }
        worst = Math.max(worst, paintedNow);
        total += paintedNow;
      }
      return { worst, mean: total / frames };
    };
    play(1, 1 / 60);
    play(100, 1 / 60);
    for (const stall of [0.1, 0.07, 0.1, 0.09]) {
      // Every view is due on the long frame itself; it is the frames after it that must still be spread out.
      play(1, stall);
      const after = play(300, 1 / 60);
      expect(after.worst, `after a ${stall} s frame`).toBeLessThanOrEqual(2);
      expect(after.mean, `after a ${stall} s frame`).toBeLessThan(1.6);
    }
  });

  it('paints again when the view changes size', () => {
    const layer = new HudLayer(0, 1, 10);
    let painted = 0;
    const paint = (): void => {
      painted++;
    };
    layer.draw(target(), 400, 300, paint);
    layer.draw(target(), 400, 300, paint);
    expect(painted).toBe(1);
    layer.draw(target(), 500, 300, paint);
    expect(painted).toBe(2);
  });

  it('does not try to catch up after a long stall', () => {
    const layer = new HudLayer(0, 1, 0.05);
    let painted = 0;
    layer.draw(target(), 400, 300, () => painted++);
    layer.tick(5.03);
    layer.draw(target(), 400, 300, () => painted++);
    // A stall of a hundred periods costs one repaint, not a hundred.
    expect(painted).toBe(2);
    // And the repaints go on at the usual pace afterwards: ten seconds of frames at 60 fps.
    for (let i = 0; i < 600; i++) {
      layer.tick(1 / 60);
      layer.draw(target(), 400, 300, () => painted++);
    }
    expect(painted - 2).toBeGreaterThan(10 / 0.06);
    expect(painted - 2).toBeLessThan(10 / 0.04);
  });

  it('says so when there is nowhere to keep the picture', () => {
    Object.assign(globalThis, { document: undefined });
    let painted = 0;
    expect(new HudLayer(0, 1, 0.05).draw(target(), 400, 300, () => painted++)).toBe(false);
    expect(painted).toBe(0);
  });

  it('lets go of its canvas when disposed and starts over when drawn again', () => {
    const layer = new HudLayer(0, 1, 10);
    let painted = 0;
    layer.draw(target(), 400, 300, () => painted++);
    layer.dispose();
    layer.draw(target(), 400, 300, () => painted++);
    expect(painted).toBe(2);
  });
});
