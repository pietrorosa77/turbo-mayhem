import { describe, expect, it } from 'vitest';
import { SkidTrails } from '../src/render/skidMarks';

describe('skid trails', () => {
  it('turns the points a wheel passes into a polyline with its darkness and a box around it', () => {
    const t = new SkidTrails();
    t.add(0, 0, 0, 0.9);
    t.add(0, 10, 0, 0.3);
    t.add(0, 20, 5, 0.5);
    const trails = t.take();
    expect(trails).toHaveLength(1);
    expect(trails[0]!.pts).toEqual([0, 0, 10, 0, 20, 5]);
    // The first point is only where the mark starts: the darkness is that of the two pieces drawn from it.
    expect(trails[0]!.alpha).toBeCloseTo(0.4);
    expect(trails[0]).toMatchObject({ x0: 0, y0: 0, x1: 20, y1: 5 });
  });

  it('makes no mark from a single point', () => {
    const t = new SkidTrails();
    t.add(3, 5, 5, 0.4);
    expect(t.take()).toEqual([]);
    t.end(3);
    expect(t.take()).toEqual([]);
  });

  it('cuts a trail that is still being drawn and carries on from there, so the pieces join up', () => {
    const t = new SkidTrails();
    t.add(0, 0, 0, 0.3);
    t.add(0, 10, 0, 0.3);
    expect(t.take()[0]!.pts).toEqual([0, 0, 10, 0]);
    expect(t.take()).toEqual([]);
    t.add(0, 20, 0, 0.3);
    t.add(0, 30, 0, 0.3);
    expect(t.take()[0]!.pts).toEqual([10, 0, 20, 0, 30, 0]);
  });

  it('starts a new trail, somewhere else, when a wheel stops marking and marks again', () => {
    const t = new SkidTrails();
    t.add(0, 0, 0, 0.3);
    t.add(0, 10, 0, 0.3);
    t.end(0);
    t.add(0, 500, 500, 0.3);
    t.add(0, 510, 500, 0.3);
    expect(t.take().map((x) => x.pts)).toEqual([
      [0, 0, 10, 0],
      [500, 500, 510, 500],
    ]);
  });

  it('keeps the trails of different wheels apart even when their points arrive mixed up', () => {
    const t = new SkidTrails();
    for (let i = 0; i < 4; i++) {
      t.add(0, i * 10, 0, 0.3);
      t.add(1, i * 10, 100, 0.3);
    }
    const trails = t.take();
    expect(trails).toHaveLength(2);
    expect(trails.map((x) => x.pts.length)).toEqual([8, 8]);
    expect(trails.map((x) => x.y0).sort((a, b) => a - b)).toEqual([0, 100]);
  });

  it('drops the oldest finished trails when nobody collects them', () => {
    const t = new SkidTrails();
    for (let i = 0; i < 1000; i++) {
      t.add(i, i, 0, 0.3);
      t.add(i, i + 1, 0, 0.3);
      t.end(i);
    }
    const trails = t.take();
    expect(trails.length).toBeLessThan(1000);
    expect(trails[trails.length - 1]!.x0).toBe(999);
  });

  it('forgets everything when cleared', () => {
    const t = new SkidTrails();
    t.add(0, 0, 0, 0.3);
    t.add(0, 1, 0, 0.3);
    t.clear();
    expect(t.take()).toEqual([]);
    t.add(0, 50, 0, 0.3);
    t.add(0, 60, 0, 0.3);
    expect(t.take()[0]!.pts).toEqual([50, 0, 60, 0]);
  });
});
