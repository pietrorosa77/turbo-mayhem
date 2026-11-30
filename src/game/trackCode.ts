import { THEME_ORDER, type ThemeId } from './data';

/**
 * The code of a track: the seed of the race in base 36, a dash, and a letter for the scenery ("1Z141Z3-V"). The
 * same code brings back the same track (and the same computer drivers), on any computer, so it can be sent to a friend.
 */
export interface TrackCode {
  seed: number;
  theme: ThemeId;
}

const THEME_LETTER: Record<ThemeId, string> = { meadow: 'M', desert: 'D', arctic: 'A', volcano: 'V', city: 'C' };

/** The seeds are 32-bit numbers. */
const MAX_SEED = 0xffffffff;

export function encodeTrackCode(seed: number, theme: ThemeId): string {
  return `${(seed >>> 0).toString(36).toUpperCase()}-${THEME_LETTER[theme]}`;
}

/** The track a piece of text stands for, or null when it is not a track code. Capitals, spaces and dashes do not matter. */
export function decodeTrackCode(text: string): TrackCode | null {
  const match = /^([0-9A-Z]{1,7})([A-Z])$/.exec(text.toUpperCase().replace(/[\s_-]+/g, ''));
  if (!match) return null;
  const theme = THEME_ORDER.find((id) => THEME_LETTER[id] === match[2]);
  const seed = parseInt(match[1]!, 36);
  if (!theme || seed > MAX_SEED) return null;
  return { seed, theme };
}
