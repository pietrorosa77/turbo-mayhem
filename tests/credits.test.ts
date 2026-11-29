import { describe, expect, it } from 'vitest';
import { rollAdvance, rollMove, rollSpeed, rollStart, type RollSize } from '../src/ui/creditsRoll';

const size: RollSize = { view: 700, roll: 1800 };

/** Steps the roll for `seconds` at 60 frames a second, the way the credits screen does. */
function run(y: number, seconds: number, s: RollSize = size): number {
  for (let i = 0; i < Math.round(seconds * 60); i++) y = rollAdvance(y, 1 / 60, s);
  return y;
}

describe('the credits roll', () => {
  it('starts with its first lines inside the window, not below it', () => {
    const y = rollStart(size);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(size.view * 0.5);
  });

  it('keeps moving up while nobody touches it', () => {
    const start = rollStart(size);
    expect(run(start, 1)).toBeLessThan(start - 30);
    expect(run(start, 10)).toBeLessThan(run(start, 5));
  });

  it('is faster in a taller window, so it crosses any window in about the same time', () => {
    expect(rollSpeed(1400)).toBeGreaterThan(rollSpeed(700));
    expect(rollSpeed(100)).toBeGreaterThan(0);
  });

  it('comes back in from the bottom once the last line has left the top', () => {
    const end = -size.roll + 1;
    const next = rollAdvance(end, 0.1, size);
    expect(next).toBe(size.view);
    expect(rollAdvance(next, 0.1, size)).toBeLessThan(size.view);
  });

  it('goes all the way through the roll before it starts over', () => {
    const seconds = (size.view + size.roll) / rollSpeed(size.view);
    let y = size.view;
    let wrapped = false;
    for (let i = 0; i < Math.round(seconds * 60) + 60; i++) {
      const next = rollAdvance(y, 1 / 60, size);
      if (next > y) wrapped = true;
      y = next;
    }
    expect(wrapped).toBe(true);
  });
});

describe('moving the roll by hand', () => {
  it('cannot be pushed above the first line, however far the wheel goes', () => {
    const top = rollStart(size);
    expect(rollMove(top, 5000, size)).toBe(top);
    expect(rollMove(top - 40, 100, size)).toBe(top);
  });

  it('cannot leave the last line behind, however far the wheel goes', () => {
    const y = rollMove(rollStart(size), -100000, size);
    expect(y).toBeLessThan(0);
    // The end of the roll stays in the window.
    expect(y + size.roll).toBeGreaterThan(0);
    expect(y + size.roll).toBeLessThan(size.view);
  });

  it('moves by exactly what was asked in between', () => {
    expect(rollMove(-300, 150, size)).toBe(-150);
    expect(rollMove(-300, -150, size)).toBe(-450);
  });

  it('shows the beginning again if the window was left empty while the roll came round', () => {
    expect(rollMove(size.view, -20, size)).toBeLessThanOrEqual(rollStart(size));
    expect(rollMove(size.view, -20, size)).toBeGreaterThan(0);
  });

  it('copes with a roll that is shorter than the window', () => {
    const short: RollSize = { view: 900, roll: 300 };
    const y = rollMove(rollStart(short), -1000, short);
    expect(Number.isFinite(y)).toBe(true);
    expect(y).toBeLessThanOrEqual(rollStart(short));
  });
});
