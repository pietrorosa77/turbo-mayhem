import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TILE_INNER, TileCache, chooseTileLayout, type TileRequest } from '../src/render/tileCache';
import type { ViewRect } from '../src/render/trackView';

class FakeCtx {
  blits = 0;
  save(): void {}
  restore(): void {}
  beginPath(): void {}
  rect(): void {}
  clip(): void {}
  setTransform(): void {}
  drawImage(): void {
    this.blits++;
  }
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: { createElement: () => ({ width: 0, height: 0, addEventListener: () => undefined, getContext: () => new FakeCtx() }) },
  });
});

afterEach(() => vi.restoreAllMocks());

const request = (over: Partial<TileRequest> = {}): TileRequest => ({ ppu: 1.4, spanW: 1730, spanH: 973, lookX: 0, lookY: 0, budgetMs: 1000, ...over });
const viewAt = (cx: number, cy: number, w = 1500, h = 850): ViewRect => ({ x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 });
const visibleTiles = (v: ViewRect, worldSize: number): number =>
  (Math.floor(v.x1 / worldSize) - Math.floor(v.x0 / worldSize) + 1) * (Math.floor(v.y1 / worldSize) - Math.floor(v.y0 / worldSize) + 1);

describe('tile layout', () => {
  it('keeps the tiles covering the biggest possible view within the atlas', () => {
    for (const [wanted, w, h] of [[1, 1730, 973], [1.4, 1730, 973], [2, 1730, 973], [3, 1730, 973], [4, 3400, 973]] as const) {
      const { ppu, worldSize } = chooseTileLayout(wanted, w, h);
      expect(worldSize).toBeCloseTo(TILE_INNER / ppu);
      expect((Math.ceil(w / worldSize) + 1) * (Math.ceil(h / worldSize) + 1)).toBeLessThanOrEqual(40);
      expect(Number.isInteger(ppu * 8)).toBe(true);
      expect(ppu).toBeLessThanOrEqual(Math.max(0.75, Math.ceil(wanted * 8) / 8));
    }
  });

  it('trades some sharpness for fewer tiles only when the view is very large', () => {
    expect(chooseTileLayout(1.4, 1730, 973).ppu).toBe(1.5);
    expect(chooseTileLayout(3, 1730, 973).ppu).toBeLessThan(3);
  });
});

describe('tile cache', () => {
  it('paints each visible tile once and reuses it afterwards', () => {
    const painted: number[] = [];
    const cache = new TileCache((_ctx, _view, ppu) => painted.push(ppu));
    const ctx = new FakeCtx();
    expect(cache.draw(ctx as never, viewAt(0, 0), request())).toBe(true);
    const first = painted.length;
    expect(first).toBeGreaterThan(0);
    expect(ctx.blits).toBeGreaterThanOrEqual(visibleTiles(viewAt(0, 0), TILE_INNER / painted[0]!));
    cache.draw(ctx as never, viewAt(0, 0), request());
    expect(painted.length).toBe(first);
  });

  it('paints every tile with an apron of real content around it so blits can overlap', () => {
    const rects: ViewRect[] = [];
    const cache = new TileCache((_ctx, view) => rects.push({ ...view }));
    cache.draw(new FakeCtx() as never, viewAt(0, 0), request({ ppu: 1 }));
    const side = TILE_INNER / 1;
    for (const r of rects) {
      expect(r.x1 - r.x0).toBeGreaterThan(side);
      expect(r.x1 - r.x0).toBeLessThan(side + 20);
    }
  });

  it('rebuilds everything when the resolution changes', () => {
    const ppus: number[] = [];
    const cache = new TileCache((_ctx, _view, ppu) => ppus.push(ppu));
    const ctx = new FakeCtx();
    cache.draw(ctx as never, viewAt(0, 0), request({ ppu: 1 }));
    const before = ppus.length;
    cache.draw(ctx as never, viewAt(0, 0), request({ ppu: 2 }));
    expect(ppus.length).toBeGreaterThan(before);
    expect(new Set(ppus).size).toBe(2);
  });

  it('keeps ahead of a fast camera so nothing is built on demand after the first frame', () => {
    // Each tile "costs" 3 ms of a fake clock, so the 2.5 ms budget allows one tile per frame, like the real thing.
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const cache = new TileCache(() => {
      clock += 3;
    });
    const ctx = new FakeCtx();
    let onDemand = 0;
    for (let frame = 0; frame < 900; frame++) {
      const x = frame * 10;
      const y = Math.sin(frame / 90) * 600;
      const before = ctx.blits;
      const v = viewAt(x, y);
      cache.draw(ctx as never, v, request({ lookX: 720, lookY: Math.cos(frame / 90) * 90, budgetMs: 2.5 }));
      if (frame > 0) onDemand += cache.built - cache.ahead;
      expect(ctx.blits - before).toBe(visibleTiles(v, TILE_INNER / chooseTileLayout(1.4, 1730, 973).ppu));
      clock += 1;
    }
    expect(onDemand).toBe(0);
    expect(cache.size).toBeLessThanOrEqual(64);
  });

  it('never exceeds the atlas and always draws what is visible, even when the camera jumps around', () => {
    const cache = new TileCache(() => undefined);
    const ctx = new FakeCtx();
    const ws = TILE_INNER / chooseTileLayout(1.4, 1730, 973).ppu;
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 300; i++) {
      const v = viewAt((rnd() - 0.5) * 20000, (rnd() - 0.5) * 20000);
      const before = ctx.blits;
      cache.draw(ctx as never, v, request({ lookX: (rnd() - 0.5) * 1500, lookY: (rnd() - 0.5) * 1500, budgetMs: 0 }));
      expect(ctx.blits - before).toBe(visibleTiles(v, ws));
      expect(cache.size).toBeLessThanOrEqual(64);
    }
  });
});
