import { describe, expect, it } from 'vitest';
import { THEME_ORDER } from '../src/game/data';
import { TrackPoint, type Track } from '../src/game/track';
import { generateTrack } from '../src/game/trackgen';
import { BARRIER_WIDTH, TOLERANCE, TrackGeometry, type Box } from '../src/render/trackGeometry';

const tracks: Track[] = [];
for (let seed = 1; seed <= 10; seed++) tracks.push(generateTrack({ seed: seed * 37, theme: THEME_ORDER[seed % THEME_ORDER.length]! }));

/** The lines the painter draws, as distances from the centreline (positive to the left). */
function lineDistances(geometry: TrackGeometry, track: Track): ((i: number) => number)[] {
  return [
    () => 0,
    (i) => track.hw[i]!,
    (i) => -track.hw[i]!,
    (i) => track.hw[i]! + track.shL[i]!,
    (i) => -(track.hw[i]! + track.shR[i]!),
    (i) => geometry.barrierDistance(i, 1),
    (i) => -geometry.barrierDistance(i, -1),
  ];
}

/** A cheap but sure test for whether a segment's paint can reach a box: the box of its ends grown by `by`. */
function reaches(ax: number, ay: number, bx: number, by: number, rect: Box, grow: number): boolean {
  return (
    Math.max(ax, bx) + grow >= rect.x0 &&
    Math.min(ax, bx) - grow <= rect.x1 &&
    Math.max(ay, by) + grow >= rect.y0 &&
    Math.min(ay, by) - grow <= rect.y1
  );
}

describe('painted track geometry', () => {
  it('goes through far fewer vertices than the track has samples, in order, from the start round to the start again', () => {
    let vertices = 0;
    let samples = 0;
    for (const track of tracks) {
      const g = new TrackGeometry(track);
      expect(g.stations[0]).toBe(0);
      expect(g.stations[g.count]).toBe(track.n);
      for (let v = 1; v <= g.count; v++) {
        const skipped = g.stations[v]! - g.stations[v - 1]!;
        expect(skipped).toBeGreaterThanOrEqual(1);
        expect(skipped).toBeLessThanOrEqual(8);
      }
      vertices += g.count;
      samples += track.n;
    }
    expect(vertices / samples).toBeLessThan(0.6);
  });

  it('never strays from where the samples put the road, the shoulder and the barrier', () => {
    for (const track of tracks) {
      const g = new TrackGeometry(track);
      for (const dist of lineDistances(g, track)) {
        for (let v = 0; v < g.count; v++) {
          const a = g.stations[v]!;
          const b = g.stations[v + 1]!;
          const ax = g.pointX(a, dist(a % track.n));
          const ay = g.pointY(a, dist(a % track.n));
          const dx = g.pointX(b, dist(b % track.n)) - ax;
          const dy = g.pointY(b, dist(b % track.n)) - ay;
          const len2 = dx * dx + dy * dy || 1;
          for (let i = a + 1; i < b; i++) {
            const ex = g.pointX(i, dist(i)) - ax;
            const ey = g.pointY(i, dist(i)) - ay;
            const t = Math.min(1, Math.max(0, (ex * dx + ey * dy) / len2));
            expect(Math.hypot(ex - dx * t, ey - dy * t)).toBeLessThanOrEqual(TOLERANCE + 1e-9);
          }
        }
      }
    }
  });

  it('gives a rectangle every stretch of the track that paint can reach it from', () => {
    let rects = 0;
    for (const track of tracks) {
      const g = new TrackGeometry(track);
      // Half the widest stroke (a snow barrier is 20 wide), and the drop shadow.
      const grow = (BARRIER_WIDTH + 6) / 2 + 5;
      for (let k = 0; k < 40; k++) {
        const i = Math.floor((k / 40) * track.n);
        const size = 150 + (k % 5) * 130;
        const cx = track.x[i]! + (((k * 7919) % 11) - 5) * 40;
        const cy = track.y[i]! + (((k * 104729) % 11) - 5) * 40;
        const rect: Box = { x0: cx - size, y0: cy - size, x1: cx + size, y1: cy + size };
        const runs = g.runsIn(rect);
        for (let v = 0; v < g.count; v++) {
          const a = g.stations[v]!;
          const b = g.stations[v + 1]!;
          for (const side of [0, 1, -1]) {
            const da = side === 0 ? 0 : side * g.barrierDistance(a, side as 1 | -1);
            const db = side === 0 ? 0 : side * g.barrierDistance(b, side as 1 | -1);
            if (!reaches(g.pointX(a, da), g.pointY(a, da), g.pointX(b, db), g.pointY(b, db), rect, grow)) continue;
            expect(runs.some((r) => r.a <= v && v + 1 <= r.b), `segment ${v} of ${track.name} for rectangle ${k}`).toBe(true);
          }
        }
        rects++;
      }
    }
    expect(rects).toBe(400);
  });

  it('keeps the runs in order, apart, and cut where the loop closes', () => {
    for (const track of tracks) {
      const g = new TrackGeometry(track);
      const everything: Box = { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 };
      expect(g.runsIn(everything)).toEqual([{ a: 0, b: g.count }]);
      expect(g.runsIn({ x0: 1e8, y0: 1e8, x1: 1e8 + 1, y1: 1e8 + 1 })).toEqual([]);
      for (let k = 0; k < 30; k++) {
        const i = Math.floor((k / 30) * track.n);
        const rect: Box = { x0: track.x[i]! - 300, y0: track.y[i]! - 300, x1: track.x[i]! + 300, y1: track.y[i]! + 300 };
        let last = -1;
        for (const r of g.runsIn(rect)) {
          expect(r.a).toBeGreaterThan(last);
          expect(r.b).toBeGreaterThan(r.a);
          expect(r.b).toBeLessThanOrEqual(g.count);
          last = r.b;
        }
      }
    }
  });

  it('paints only a small part of the track for a tile', () => {
    for (const track of tracks) {
      const g = new TrackGeometry(track);
      let share = 0;
      for (let k = 0; k < 20; k++) {
        const i = Math.floor((k / 20) * track.n);
        // A tile of the cache: 366 world units.
        const rect: Box = { x0: track.x[i]! - 190, y0: track.y[i]! - 190, x1: track.x[i]! + 190, y1: track.y[i]! + 190 };
        share += g.runsIn(rect).reduce((sum, r) => sum + (r.b - r.a), 0) / g.count;
      }
      expect(share / 20).toBeLessThan(0.2);
    }
  });

  it('counts the dashes of every line from where its run starts in the whole loop', () => {
    for (const track of tracks) {
      const g = new TrackGeometry(track);
      for (const [lengths, side] of [[g.centerLength, 0], [g.barrierLeft, 1], [g.barrierRight, -1]] as const) {
        expect(lengths[0]).toBe(0);
        let sum = 0;
        for (let v = 1; v <= g.count; v++) {
          const a = g.stations[v - 1]!;
          const b = g.stations[v]!;
          const da = side === 0 ? 0 : side * g.barrierDistance(a, side);
          const db = side === 0 ? 0 : side * g.barrierDistance(b, side);
          sum += Math.hypot(g.pointX(b, db) - g.pointX(a, da), g.pointY(b, db) - g.pointY(a, da));
          expect(lengths[v]).toBeCloseTo(sum, 6);
        }
        // About as long as the track itself, whichever side of the bends the line is on.
        expect(lengths[g.count]! / track.length).toBeGreaterThan(0.8);
        expect(lengths[g.count]! / track.length).toBeLessThan(1.3);
      }
    }
  });

  it('puts the curbs on the inside of bends, through the same samples as the rest', () => {
    for (const track of tracks) {
      const g = new TrackGeometry(track);
      expect(g.curbs.length).toBeGreaterThan(0);
      for (const c of g.curbs) {
        expect(c.stations.length).toBeGreaterThanOrEqual(2);
        for (let k = 1; k < c.stations.length; k++) expect(c.stations[k]).toBeGreaterThan(c.stations[k - 1]!);
        for (const i of c.stations) {
          expect(c.side === -1 ? track.kappa[i]! > 1 / 650 : track.kappa[i]! < -1 / 650).toBe(true);
        }
        expect(g.curbsIn(c.box)).toContain(c);
      }
    }
  });

  it('covers the start line and the grid behind it', () => {
    for (const track of tracks) {
      const g = new TrackGeometry(track);
      const p = new TrackPoint();
      track.pointAt(0, p);
      expect(p.x).toBeGreaterThan(g.start.x0);
      expect(p.x).toBeLessThan(g.start.x1);
      expect(p.y).toBeGreaterThan(g.start.y0);
      expect(p.y).toBeLessThan(g.start.y1);
      for (let k = 0; k < 15; k++) {
        const slot = track.gridSlot(k);
        expect(slot.x).toBeGreaterThan(g.start.x0 + 20);
        expect(slot.x).toBeLessThan(g.start.x1 - 20);
        expect(slot.y).toBeGreaterThan(g.start.y0 + 20);
        expect(slot.y).toBeLessThan(g.start.y1 - 20);
      }
    }
  });
});
