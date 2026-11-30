import { describe, expect, it } from 'vitest';
import { THEME_ORDER } from '../src/game/data';
import { decodeTrackCode, encodeTrackCode } from '../src/game/trackCode';

describe('track codes', () => {
  it('say the seed and the scenery, and decode to the same', () => {
    for (const theme of THEME_ORDER) {
      for (const seed of [0, 1, 35, 36, 123456789, 0xfffffffe, 0xffffffff]) {
        const code = encodeTrackCode(seed, theme);
        expect(code).toMatch(/^[0-9A-Z]{1,7}-[A-Z]$/);
        expect(decodeTrackCode(code)).toEqual({ seed, theme });
      }
    }
    expect(encodeTrackCode(0xffffffff, 'volcano')).toBe('1Z141Z3-V');
  });

  it('give every scenery a letter of its own', () => {
    const letters = THEME_ORDER.map((theme) => encodeTrackCode(1, theme).slice(-1));
    expect(new Set(letters).size).toBe(THEME_ORDER.length);
  });

  it('are read however they were typed or pasted', () => {
    const want = { seed: 0xffffffff, theme: 'volcano' };
    expect(decodeTrackCode('1z141z3-v')).toEqual(want);
    expect(decodeTrackCode('  1Z141Z3 - V  ')).toEqual(want);
    expect(decodeTrackCode('1Z141Z3V')).toEqual(want);
    expect(decodeTrackCode('1Z1 41Z3_V')).toEqual(want);
  });

  it('are refused when they are not codes', () => {
    for (const text of ['', ' ', 'volcano', '-', 'V', '1234', 'ABC-1', 'ZZZZZZZ-V', '1Z141Z4-V', '!!!-V', '1Z141Z3-Q', '12345678-V']) {
      expect(decodeTrackCode(text)).toBeNull();
    }
  });
});
