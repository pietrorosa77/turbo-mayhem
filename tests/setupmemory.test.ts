import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, NAME_MAX, loadSettings, loadSetup, sanitizeSetup, saveSetup } from '../src/core/storage';
import { CAR_COLORS, CAR_MODEL_ORDER, FIELD_SIZE } from '../src/game/data';

/** A localStorage that lives in a map, so that what one call saves the next one reads. */
function stubStorage(initial: Record<string, string> = {}): Map<string, string> {
  const data = new Map(Object.entries(initial));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
  return data;
}

afterEach(() => vi.unstubAllGlobals());

const driver = (name: string, i = 0) => ({ name, modelId: CAR_MODEL_ORDER[i]!, color: CAR_COLORS[i]! });

describe('the remembered setup', () => {
  it('keeps what was chosen, and brings it back', () => {
    stubStorage();
    const memory = {
      drivers: [driver('Ana', 3), driver('Bo', 5)],
      difficulty: 'hard' as const,
      totalRaces: 8,
      laps: 5,
      theme: 'volcano' as const,
      budget: 15000,
      cars: 7,
      wrecks: 'out' as const,
      targets: 10,
      fightBack: true,
    };
    saveSetup(memory);
    expect(loadSetup()).toEqual(memory);
  });

  it('starts empty when nothing was saved, or what was saved is not readable', () => {
    stubStorage();
    expect(loadSetup()).toEqual({ drivers: [] });
    stubStorage({ 'turbo-mayhem-setup': '{not json' });
    expect(loadSetup()).toEqual({ drivers: [] });
    stubStorage({ 'turbo-mayhem-setup': '[1,2]' });
    expect(loadSetup()).toEqual({ drivers: [] });
  });

  it('only keeps choices that are still on offer, each on its own', () => {
    const memory = sanitizeSetup({
      drivers: [driver('Ana'), { name: 'Cy', modelId: 'flying-saucer', color: CAR_COLORS[0] }, { name: 'Di', modelId: CAR_MODEL_ORDER[1], color: 'not-a-color' }, 'nobody', driver('Ed', 2)],
      difficulty: 'impossible',
      totalRaces: 7,
      laps: 4,
      theme: 'moon',
      budget: 123,
      cars: 99,
      wrecks: 'sometimes',
      targets: 5,
      fightBack: 'yes',
    });
    expect(memory.drivers).toEqual([driver('Ana'), null, null, null]);
    expect(memory).toEqual({ drivers: memory.drivers });
    expect(sanitizeSetup({ wrecks: 'respawn' }).wrecks).toBe('respawn');
    expect(sanitizeSetup({ wrecks: 'out' }).wrecks).toBe('out');
    expect(sanitizeSetup({ cars: 1 }).cars).toBeUndefined();
    expect(sanitizeSetup({ cars: FIELD_SIZE }).cars).toBe(FIELD_SIZE);
    expect(sanitizeSetup({ cars: 2.5 }).cars).toBeUndefined();
    expect(sanitizeSetup({ theme: 'random' }).theme).toBe('random');
  });

  it('keeps at most one driver for each place, with names that fit the setup', () => {
    const five = sanitizeSetup({ drivers: [0, 1, 2, 3, 4].map((i) => driver(`P${i}`, i)) });
    expect(five.drivers).toHaveLength(4);
    const long = sanitizeSetup({ drivers: [driver('x'.repeat(40))] });
    expect(long.drivers[0]!.name).toHaveLength(NAME_MAX);
    expect(sanitizeSetup({ drivers: [driver('  Ana  ')] }).drivers[0]!.name).toBe('Ana');
    expect(sanitizeSetup({ drivers: [{ modelId: CAR_MODEL_ORDER[0], color: CAR_COLORS[0] }] }).drivers[0]!.name).toBe('');
  });

  it('never remembers a secret driver name, since it would turn a cheat on for every game after', () => {
    for (const secret of ['pietro', ' Champion ', 'PIETRO']) {
      const kept = sanitizeSetup({ drivers: [driver(secret, 2)] }).drivers[0]!;
      expect(kept.name).toBe('');
      // The car and colour are still remembered.
      expect(kept.modelId).toBe(CAR_MODEL_ORDER[2]);
    }
    const data = stubStorage();
    saveSetup({ drivers: [driver('pietro')] });
    expect(data.get('turbo-mayhem-setup')).not.toMatch(/pietro/i);
  });
});

describe('pad rumble in the settings', () => {
  it('is on unless it was switched off, also for settings saved before it existed', () => {
    stubStorage();
    expect(loadSettings().rumble).toBe(true);
    stubStorage({ 'turbo-mayhem-settings': JSON.stringify({ sound: false }) });
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, sound: false });
    stubStorage({ 'turbo-mayhem-settings': JSON.stringify({ rumble: false }) });
    expect(loadSettings().rumble).toBe(false);
    stubStorage({ 'turbo-mayhem-settings': JSON.stringify({ rumble: 'sometimes' }) });
    expect(loadSettings().rumble).toBe(true);
  });
});

describe('the width of the roads in the settings', () => {
  it('is the usual one unless another was chosen, and the usual one again for anything that is not a width', () => {
    stubStorage();
    expect(DEFAULT_SETTINGS.trackWidth).toBe('normal');
    expect(loadSettings().trackWidth).toBe('normal');
    for (const [stored, expected] of [['normal', 'normal'], ['wide', 'wide'], ['extra', 'extra'], ['huge', 'normal'], ['constructor', 'normal'], ['', 'normal'], [2, 'normal'], [null, 'normal'], [true, 'normal']] as const) {
      stubStorage({ 'turbo-mayhem-settings': JSON.stringify({ trackWidth: stored }) });
      expect(loadSettings().trackWidth, String(stored)).toBe(expected);
    }
    // Settings saved before the roads could be wider have none to read, and are as they were.
    stubStorage({ 'turbo-mayhem-settings': JSON.stringify({ sound: false }) });
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, sound: false });
  });
});
