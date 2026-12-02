import { THEME_ORDER, type ThemeId, type TrackWidth } from './data';

/**
 * The code of a track: the seed of the race in base 36, a dash, and a letter for the scenery ("1Z141Z3-V"), then a digit when the
 * road is wider than the usual one ("1Z141Z3-V2"). The same code brings back the same track (and the same computer drivers), on
 * any computer, so it can be sent to a friend.
 */
export interface TrackCode {
  seed: number;
  theme: ThemeId;
  /** A code without a digit is the usual road, which is all the codes there were before the road could be made wider. */
  width: TrackWidth;
}

const THEME_LETTER: Record<ThemeId, string> = { meadow: 'M', desert: 'D', arctic: 'A', volcano: 'V', city: 'C' };

/** The digit a code ends with for each width of the road (none for the usual one). */
const WIDTH_DIGIT: Record<TrackWidth, string> = { normal: '', wide: '2', extra: '3' };

/** The seeds are 32-bit numbers. */
const MAX_SEED = 0xffffffff;

export function encodeTrackCode(seed: number, theme: ThemeId, width: TrackWidth = 'normal'): string {
  return `${(seed >>> 0).toString(36).toUpperCase()}-${THEME_LETTER[theme]}${WIDTH_DIGIT[width] ?? ''}`;
}

/** The track a piece of text stands for, or null when it is not a track code. Capitals, spaces and dashes do not matter. */
export function decodeTrackCode(text: string): TrackCode | null {
  const match = /^([0-9A-Z]{1,7})([A-Z])([0-9]?)$/.exec(text.toUpperCase().replace(/[\s_-]+/g, ''));
  if (!match) return null;
  const theme = THEME_ORDER.find((id) => THEME_LETTER[id] === match[2]);
  const seed = parseInt(match[1]!, 36);
  const width = (Object.keys(WIDTH_DIGIT) as TrackWidth[]).find((id) => WIDTH_DIGIT[id] === match[3]);
  if (!theme || width === undefined || seed > MAX_SEED) return null;
  return { seed, theme, width };
}
