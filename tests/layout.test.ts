import { describe, expect, it } from 'vitest';
import { BASE_VIEW_HEIGHT, splitLayout, viewScale, type Rect } from '../src/render/layout';

const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r: Rect, W: number, H: number): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H && r.w > 0 && r.h > 0;

const SIZES: [number, number][] = [[1920, 1080], [1366, 768], [1280, 720], [2560, 1440], [3840, 2160], [800, 1200], [1000, 1000], [641, 479]];

describe('the split screen layout', () => {
  it('gives a lone player the whole window', () => {
    for (const [W, H] of SIZES) {
      const l = splitLayout(1, W, H);
      expect(l.views).toEqual([{ x: 0, y: 0, w: W, h: H }]);
      expect(l.spare).toBeNull();
      expect(l.gap).toBe(0);
    }
  });

  it('gives every player a separate rectangle inside the window, with a gap between them', () => {
    for (const count of [2, 3, 4]) {
      for (const [W, H] of SIZES) {
        const l = splitLayout(count, W, H);
        expect(l.views, `${count} players in ${W}x${H}`).toHaveLength(count);
        expect(l.gap).toBeGreaterThanOrEqual(2);
        const all = l.spare ? [...l.views, l.spare] : l.views;
        for (const r of all) expect(inside(r, W, H), `${JSON.stringify(r)} in ${W}x${H}`).toBe(true);
        for (let i = 0; i < all.length; i++) {
          for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!), `${i} and ${j}`).toBe(false);
        }
        // The views fill the window apart from the dividing lines.
        const area = all.reduce((sum, r) => sum + r.w * r.h, 0);
        expect(area).toBeGreaterThan(W * H * 0.97);
      }
    }
  });

  it('puts two players side by side on a wide window and one above the other on a tall one', () => {
    const wide = splitLayout(2, 1920, 1080);
    expect(wide.views[0]!.h).toBe(1080);
    expect(wide.views[0]!.x).toBe(0);
    expect(wide.views[1]!.x).toBeGreaterThan(wide.views[0]!.x + wide.views[0]!.w - 1);
    expect(wide.views[0]!.w).toBeGreaterThan(900);
    const tall = splitLayout(2, 800, 1200);
    expect(tall.views[0]!.w).toBe(800);
    expect(tall.views[1]!.y).toBeGreaterThan(tall.views[0]!.y + tall.views[0]!.h - 1);
  });

  it('keeps two players side by side in the usual wide windows', () => {
    for (const [W, H] of [[1920, 1080], [1366, 768], [1280, 720], [1440, 900], [1024, 768], [641, 479]] as const) {
      const [a, b] = splitLayout(2, W, H).views as [Rect, Rect];
      expect(a.h, `${W}x${H}`).toBe(H);
      expect(b.x, `${W}x${H}`).toBeGreaterThan(a.x + a.w - 1);
    }
  });

  it('stacks two players in a nearly square window, where halves side by side would be two narrow strips', () => {
    for (const [W, H] of [[614, 610], [1000, 1000], [900, 800], [700, 700]] as const) {
      const [a, b] = splitLayout(2, W, H).views as [Rect, Rect];
      expect(a.w, `${W}x${H}`).toBe(W);
      expect(b.y, `${W}x${H}`).toBeGreaterThan(a.y + a.h - 1);
    }
  });

  it('gives two players the bigger of the two possible pictures, whatever the window', () => {
    for (let W = 400; W <= 2600; W += 150) {
      for (let H = 400; H <= 1500; H += 130) {
        const [a] = splitLayout(2, W, H).views as [Rect, Rect];
        const gap = splitLayout(2, W, H).gap;
        const side = viewScale(Math.floor((W - gap) / 2), H, 2);
        const stack = viewScale(W, Math.floor((H - gap) / 2), 2);
        expect(viewScale(a.w, a.h, 2), `${W}x${H}`).toBeCloseTo(Math.max(side, stack), 6);
      }
    }
  });

  it('uses a 2x2 grid for three and four players, in reading order', () => {
    const four = splitLayout(4, 1920, 1080);
    const [a, b, c, d] = four.views as [Rect, Rect, Rect, Rect];
    expect(four.spare).toBeNull();
    expect([a.x, a.y]).toEqual([0, 0]);
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.y).toBe(a.y);
    expect(c.x).toBe(a.x);
    expect(c.y).toBeGreaterThan(a.y);
    expect(d.x).toBe(b.x);
    expect(d.y).toBe(c.y);
    expect(a.w).toBeCloseTo(960, -1);
    expect(a.h).toBeCloseTo(540, -1);

    const three = splitLayout(3, 1920, 1080);
    expect(three.views).toEqual(four.views.slice(0, 3));
    // The fourth cell is left for the shared minimap.
    expect(three.spare).toEqual(four.views[3]);
  });

  it('keeps every view of a grid the shape of the window, so nothing is squashed', () => {
    for (const [W, H] of SIZES) {
      const [a] = splitLayout(4, W, H).views;
      expect(a!.w / a!.h).toBeCloseTo(W / H, 1);
    }
  });
});

describe('the size of the world in a view', () => {
  it('is set by the height alone for one player, as it always was', () => {
    for (const [W, H] of SIZES) expect(viewScale(W, H, 1)).toBe(H / BASE_VIEW_HEIGHT);
  });

  it('shows a narrow view a little more sideways when the screen is shared', () => {
    // 1080p side by side: each half is 960 x 1080, narrower than the single-player picture.
    const half = viewScale(960, 1080, 2);
    expect(half).toBeLessThan(1080 / BASE_VIEW_HEIGHT);
    expect(960 / half).toBeGreaterThanOrEqual(899);
    // A very wide view is still limited by its height only.
    expect(viewScale(3000, 540, 2)).toBe(540 / BASE_VIEW_HEIGHT);
  });

  it('draws cars a little bigger when three or four people share the screen', () => {
    const two = viewScale(960, 540, 2);
    const four = viewScale(960, 540, 4);
    expect(four).toBeCloseTo(two * 1.2);
    expect(viewScale(960, 540, 3)).toBe(four);
  });

  it('never gets too small to play, even in a small window with four players', () => {
    for (const [W, H] of SIZES) {
      const l = splitLayout(4, W, H);
      const scale = viewScale(l.views[0]!.w, l.views[0]!.h, 4);
      // A car some 60 units long must stay at least a dozen pixels long even at the zoomed-out end.
      expect(scale * 0.6 * 60, `${W}x${H}`).toBeGreaterThan(11);
    }
  });
});
