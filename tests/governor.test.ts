import { describe, expect, it } from 'vitest';
import { MIN_QUALITY, QualityGovernor } from '../src/core/governor';

/** Feeds one second of statistics at a steady frame rate. */
const second = (g: QualityGovernor, fps: number): number | null => g.update(fps, fps < 55 ? 0.9 : 0);

describe('quality governor', () => {
  it('never touches the resolution on a machine that holds 60 fps', () => {
    const g = new QualityGovernor();
    for (let i = 0; i < 120; i++) expect(second(g, 60)).toBeNull();
    expect(g.quality).toBe(1);
  });

  it('ignores a single bad second', () => {
    const g = new QualityGovernor();
    second(g, 20);
    for (let i = 0; i < 30; i++) second(g, 60);
    expect(g.quality).toBe(1);
  });

  it('steps down after sustained slowness and keeps the change when it helps', () => {
    const g = new QualityGovernor();
    second(g, 25);
    expect(second(g, 25)).toBeLessThan(1);
    const lowered = g.quality;
    second(g, 58);
    for (let i = 0; i < 20; i++) second(g, 58);
    expect(g.quality).toBe(lowered);
  });

  it('keeps stepping down while it helps but never below the floor', () => {
    const g = new QualityGovernor();
    let fps = 20;
    for (let i = 0; i < 60; i++) {
      const before = g.quality;
      second(g, fps);
      if (g.quality < before) fps += 10;
      if (fps > 40) fps = 20;
    }
    expect(g.quality).toBeGreaterThanOrEqual(MIN_QUALITY);
    expect(g.quality).toBeLessThan(1);
  });

  it('undoes a reduction that did not help, since the slowness was not caused by load', () => {
    const g = new QualityGovernor();
    second(g, 20);
    second(g, 20);
    expect(g.quality).toBeLessThan(1);
    // A throttled tab or 30 Hz display stays slow whatever the resolution.
    let restored: number | null = null;
    for (let i = 0; i < 5 && restored === null; i++) restored = second(g, 20);
    expect(restored).toBe(1);
    for (let i = 0; i < 30; i++) second(g, 20);
    expect(g.quality).toBe(1);
  });

  it('judges again after the window is resized', () => {
    const g = new QualityGovernor();
    second(g, 20);
    second(g, 20);
    for (let i = 0; i < 5; i++) second(g, 20);
    expect(g.quality).toBe(1);
    g.reset();
    second(g, 20);
    second(g, 20);
    expect(g.quality).toBeLessThan(1);
  });
});
