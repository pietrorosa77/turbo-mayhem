import { describe, expect, it } from 'vitest';
import { lapsFor } from '../src/game/championship';
import { THEME_ORDER } from '../src/game/data';
import { Track, TrackLocation } from '../src/game/track';
import { TRACK_SCALE, generateTrack } from '../src/game/trackgen';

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
