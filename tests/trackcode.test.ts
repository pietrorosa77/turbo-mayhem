import { describe, expect, it } from 'vitest';
import { THEME_ORDER, TRACK_WIDTH_ORDER } from '../src/game/data';
import { decodeTrackCode, encodeTrackCode } from '../src/game/trackCode';

describe('track codes', () => {
  it('say the seed and the scenery, and decode to the same', () => {
    for (const theme of THEME_ORDER) {
      for (const seed of [0, 1, 35, 36, 123456789, 0xfffffffe, 0xffffffff]) {
        const code = encodeTrackCode(seed, theme);
        expect(code).toMatch(/^[0-9A-Z]{1,7}-[A-Z]$/);
        expect(decodeTrackCode(code)).toEqual({ seed, theme, width: 'normal' });
      }
    }
    expect(encodeTrackCode(0xffffffff, 'volcano')).toBe('1Z141Z3-V');
  });

  it('say how wide the road is with a digit at the end, and none for the usual road, so that every code from before still means what it did', () => {
    expect(encodeTrackCode(0xffffffff, 'volcano', 'normal')).toBe('1Z141Z3-V');
    expect(encodeTrackCode(0xffffffff, 'volcano', 'wide')).toBe('1Z141Z3-V2');
    expect(encodeTrackCode(0xffffffff, 'volcano', 'extra')).toBe('1Z141Z3-V3');
    for (const width of TRACK_WIDTH_ORDER) {
      for (const theme of THEME_ORDER) {
        for (const seed of [0, 35, 36, 123456789, 0xffffffff]) expect(decodeTrackCode(encodeTrackCode(seed, theme, width))).toEqual({ seed, theme, width });
      }
    }
    // A seed that ends in a digit is not mistaken for a wide road: the scenery comes between them.
    expect(decodeTrackCode('ABCDE2-M')).toEqual({ seed: parseInt('ABCDE2', 36), theme: 'meadow', width: 'normal' });
  });

  it('give every scenery a letter of its own', () => {
    const letters = THEME_ORDER.map((theme) => encodeTrackCode(1, theme).slice(-1));
    expect(new Set(letters).size).toBe(THEME_ORDER.length);
  });

  it('are read however they were typed or pasted', () => {
    const want = { seed: 0xffffffff, theme: 'volcano', width: 'normal' };
    expect(decodeTrackCode('1z141z3-v')).toEqual(want);
    expect(decodeTrackCode('  1Z141Z3 - V  ')).toEqual(want);
    expect(decodeTrackCode('1Z141Z3V')).toEqual(want);
    expect(decodeTrackCode('1Z1 41Z3_V')).toEqual(want);
    expect(decodeTrackCode('1z141z3v2')).toEqual({ ...want, width: 'wide' });
    expect(decodeTrackCode(' 1Z141Z3 - V 3 ')).toEqual({ ...want, width: 'extra' });
  });

  it('are refused when they are not codes', () => {
    for (const text of ['', ' ', 'volcano', '-', 'V', '1234', 'ABC-1', 'ZZZZZZZ-V', '1Z141Z4-V', '!!!-V', '1Z141Z3-Q', '12345678-V']) {
      expect(decodeTrackCode(text)).toBeNull();
    }
    // Only the digits of a width mean something, and only one of them, after the scenery.
    for (const text of ['1Z141Z3-V0', '1Z141Z3-V1', '1Z141Z3-V4', '1Z141Z3-V9', '1Z141Z3-V22', '1Z141Z3-2V', '1Z141Z3-2']) {
      expect(decodeTrackCode(text), text).toBeNull();
    }
  });
});
