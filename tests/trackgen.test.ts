import { describe, expect, it } from 'vitest';
import { buildTrack, lapsFor } from '../src/game/championship';
import { THEME_ORDER, TRACK_WIDTHS, type ThemeId, type TrackWidth } from '../src/game/data';
import { Track, TrackLocation } from '../src/game/track';
import { TRACK_SCALE, generateTrack } from '../src/game/trackgen';
import { season } from './helpers/champ';

function checkTrack(track: Track): void {
  expect(track.n).toBeGreaterThan(300);
  expect(track.length).toBeGreaterThan(6000 * TRACK_SCALE);
  expect(track.length).toBeLessThan(18000 * TRACK_SCALE);
  const first = Math.hypot(track.x[0]! - track.x[track.n - 1]!, track.y[0]! - track.y[track.n - 1]!);
  expect(first).toBeLessThan(40);
  for (let i = 0; i < track.n; i++) {
    expect(Number.isFinite(track.x[i]!)).toBe(true);
    expect(track.hw[i]!).toBeGreaterThan(80 * TRACK_SCALE);
    expect(track.hw[i]!).toBeLessThan(150 * TRACK_SCALE);
    expect(track.shL[i]!).toBeGreaterThanOrEqual(15);
    expect(track.shR[i]!).toBeGreaterThanOrEqual(15);
    expect(track.shL[i]!).toBeLessThanOrEqual(125);
  }
}

describe('track generator', () => {
  it('builds valid tracks without falling back for most seeds', () => {
    let fallbacks = 0;
    let attemptsTotal = 0;
    const seeds = 80;
    for (let seed = 1; seed <= seeds; seed++) {
      const theme = THEME_ORDER[seed % THEME_ORDER.length]!;
      const stats = { attempts: 0, fallback: false };
      const track = generateTrack({ seed, theme, stats });
      checkTrack(track);
      attemptsTotal += stats.attempts;
      if (stats.fallback) fallbacks++;
    }
    expect(attemptsTotal / seeds).toBeLessThan(4);
    expect(fallbacks).toBeLessThanOrEqual(2);
  });

  it('makes the circuits bigger than the generator\'s native size, with the same number of laps as before', () => {
    expect(TRACK_SCALE).toBeGreaterThan(1);
    let total = 0;
    let width = 0;
    const seeds = 40;
    for (let seed = 1; seed <= seeds; seed++) {
      const track = generateTrack({ seed, theme: THEME_ORDER[seed % THEME_ORDER.length]! });
      total += track.length;
      width += track.hw.reduce((s, v) => s + v, 0) / track.n;
      const laps = lapsFor(track);
      expect(laps).toBeGreaterThanOrEqual(3);
      expect(laps).toBeLessThanOrEqual(5);
      // The lap count follows the length of the lap as it did at native size.
      expect(laps).toBe(Math.min(5, Math.max(3, Math.round(40000 / (track.length / TRACK_SCALE)))));
    }
    // Native circuits averaged about 11,000 units with a half-width of about 107.
    expect(total / seeds).toBeGreaterThan(11000 * TRACK_SCALE * 0.85);
    expect(width / seeds).toBeGreaterThan(107 * TRACK_SCALE * 0.9);
  });

  it('is deterministic for a given seed and different across seeds', () => {
    const a = generateTrack({ seed: 4242, theme: 'meadow' });
    const b = generateTrack({ seed: 4242, theme: 'meadow' });
    const c = generateTrack({ seed: 4243, theme: 'meadow' });
    expect(a.length).toBe(b.length);
    expect(a.x[10]).toBe(b.x[10]);
    expect(Math.abs(a.length - c.length) + Math.abs(a.x[10]! - c.x[10]!)).toBeGreaterThan(1);
  });

  it('locates points on the centerline with the right sign and arc length', () => {
    const track = generateTrack({ seed: 7, theme: 'city' });
    const loc = new TrackLocation();
    const i = Math.floor(track.n / 3);
    const px = track.x[i]! + track.nx[i]! * 30;
    const py = track.y[i]! + track.ny[i]! * 30;
    track.locate(px, py, -1, loc);
    expect(loc.lateral).toBeGreaterThan(25);
    expect(loc.lateral).toBeLessThan(35);
    expect(Math.abs(loc.s - track.s[i]!)).toBeLessThan(25);
    const windowed = track.locate(px, py, i - 3, new TrackLocation());
    expect(windowed.seg).toBe(loc.seg);
  });

  it('places the starting grid behind the line, on the road', () => {
    const track = generateTrack({ seed: 99, theme: 'arctic' });
    const loc = new TrackLocation();
    for (let k = 0; k < 15; k++) {
      const slot = track.gridSlot(k);
      track.locate(slot.x, slot.y, -1, loc);
      expect(loc.dist).toBeLessThan(loc.hw);
      expect(track.length - loc.s).toBeLessThan(700);
    }
  });
});

/** A number that changes when any point, width or shoulder of a track changes by a thousandth of a unit. */
function fingerprint(track: Track): number {
  let h = 2166136261;
  for (const values of [track.x, track.y, track.hw, track.shL, track.shR, [track.length, track.scenery.length]]) {
    for (let i = 0; i < values.length; i++) {
      h ^= Math.round(values[i]! * 1000) & 0xffffffff;
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h;
}

describe('the width of the road', () => {
  it('leaves the usual road exactly as it always was, so that a track code from before the option still brings the same track', () => {
    // Taken from the generator as it was before the road could be made wider.
    const before: [number, ThemeId, number, string, number][] = [
      [7932, 'meadow', 720, '14407.252', 1166816384],
      [261340, 'desert', 792, '15835.361', 190182279],
      [609776, 'city', 833, '16656.739', 1891817090],
      [950293, 'arctic', 849, '16967.396', 4122239941],
      [1979763, 'volcano', 686, '13727.120', 4022629834],
    ];
    for (const [seed, theme, n, length, print] of before) {
      for (const track of [generateTrack({ seed, theme }), generateTrack({ seed, theme, width: 'normal' })]) {
        expect([track.n, track.length.toFixed(3), fingerprint(track)]).toEqual([n, length, print]);
        expect(track.width).toBe('normal');
      }
    }
  });

  it('is wider as asked, with corners and gaps that still fit it, and never falls back to the oval', () => {
    const seeds = 40;
    const meanWidth = (width: TrackWidth): number => {
      let total = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        const stats = { attempts: 0, fallback: false };
        const track = generateTrack({ seed, theme: THEME_ORDER[seed % THEME_ORDER.length]!, width, stats });
        expect(track.width).toBe(width);
        expect(stats.fallback, `${width} ${seed}`).toBe(false);
        expect(stats.attempts, `${width} ${seed}`).toBeLessThan(40);
        const factor = TRACK_WIDTHS[width].factor;
        expect(track.n).toBeGreaterThan(300);
        expect(track.length).toBeGreaterThan(6000 * TRACK_SCALE);
        expect(track.length).toBeLessThan(18000 * TRACK_SCALE);
        let narrowest = Infinity;
        let widest = 0;
        let thinnest = Infinity;
        let thickest = 0;
        // How close the sharpest bend comes to the road: 1 would be a corner with nothing but the road in it.
        let tightest = 0;
        for (let i = 0; i < track.n; i++) {
          narrowest = Math.min(narrowest, track.hw[i]!);
          widest = Math.max(widest, track.hw[i]!);
          thinnest = Math.min(thinnest, track.shL[i]!, track.shR[i]!);
          thickest = Math.max(thickest, track.shL[i]!);
          tightest = Math.max(tightest, Math.abs(track.kappa[i]!) * (track.hw[i]! + 40));
        }
        expect(narrowest).toBeGreaterThan(80 * TRACK_SCALE * factor);
        expect(widest).toBeLessThan(150 * TRACK_SCALE * factor);
        expect(thinnest).toBeGreaterThanOrEqual(15);
        expect(thickest).toBeLessThanOrEqual(125);
        // Every corner is wider than half the road with the shoulder to spare: the inner edge never folds over itself.
        expect(tightest).toBeLessThanOrEqual(1);
        total += track.hw.reduce((s, v) => s + v, 0) / track.n;
      }
      return total / seeds;
    };
    const usual = meanWidth('normal');
    for (const width of ['wide', 'extra'] as const) {
      const ratio = meanWidth(width) / usual;
      expect(ratio, width).toBeGreaterThan(TRACK_WIDTHS[width].factor * 0.93);
      expect(ratio, width).toBeLessThan(TRACK_WIDTHS[width].factor * 1.07);
    }
    expect(TRACK_WIDTHS.wide.factor).toBeGreaterThan(1);
    expect(TRACK_WIDTHS.extra.factor).toBeGreaterThan(TRACK_WIDTHS.wide.factor);
  });

  it('is as deterministic as the usual road, and takes a width it does not know for the usual one', () => {
    for (const width of ['wide', 'extra'] as const) {
      expect(fingerprint(generateTrack({ seed: 4242, theme: 'meadow', width }))).toBe(fingerprint(generateTrack({ seed: 4242, theme: 'meadow', width })));
    }
    const usual = fingerprint(generateTrack({ seed: 4242, theme: 'meadow' }));
    for (const odd of ['huge', 'constructor', '__proto__', '', 7, null]) {
      const track = generateTrack({ seed: 4242, theme: 'meadow', width: odd as unknown as TrackWidth });
      expect(fingerprint(track), String(odd)).toBe(usual);
      expect(track.width).toBe('normal');
    }
  });

  it('is what a championship builds its tracks with, when it is told', () => {
    const champ = season();
    expect(buildTrack(champ, 2).width).toBe('normal');
    for (const width of ['normal', 'wide', 'extra'] as const) expect(buildTrack(champ, 2, 'desert', width).width).toBe(width);
    expect(buildTrack(champ, 2, 'desert', 'extra').hw[0]!).toBeGreaterThan(buildTrack(champ, 2, 'desert').hw[0]! * 1.3);
  });
});
