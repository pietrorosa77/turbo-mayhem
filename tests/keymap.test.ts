import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BIND_ACTIONS,
  BIND_LABELS,
  DEFAULT_BINDINGS,
  MAX_KEYS_PER_ACTION,
  actionOf,
  bindKey,
  bindingLabel,
  clearKey,
  defaultBindings,
  isBindable,
  keyLabel,
  sanitizeBindings,
  tokenFor,
  type BindAction,
  type KeyBindings,
} from '../src/core/keymap';
import { Rng } from '../src/core/rng';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/core/storage';

function bound(map: KeyBindings, action: BindAction, position: number, token: string): KeyBindings {
  const result = bindKey(map, action, position, token);
  if (!result.ok) throw new Error(result.reason);
  return result.bindings;
}

/** Every action has one or two keys, every key can be bound and no key does two things. */
function expectConsistent(map: KeyBindings): void {
  const seen = new Set<string>();
  for (const action of BIND_ACTIONS) {
    const keys = map[action];
    expect(keys.length, action).toBeGreaterThanOrEqual(1);
    expect(keys.length, action).toBeLessThanOrEqual(MAX_KEYS_PER_ACTION);
    for (const key of keys) {
      expect(isBindable(key), key).toBe(true);
      expect(seen.has(key), `${key} used twice`).toBe(false);
      seen.add(key);
    }
  }
}

describe('telling keys apart', () => {
  it('uses the letter printed on the key, whatever the layout', () => {
    expect(tokenFor({ code: 'KeyZ', key: 'z' })).toBe('z');
    expect(tokenFor({ code: 'KeyA', key: 'A' })).toBe('a');
    // AZERTY: the physical W key prints Z.
    expect(tokenFor({ code: 'KeyW', key: 'z' })).toBe('z');
    expect(tokenFor({ code: 'KeyZ', key: 'w' })).toBe('w');
  });

  it('falls back to the QWERTY position when the key prints no Latin letter', () => {
    expect(tokenFor({ code: 'KeyZ', key: 'я' })).toBe('z');
    expect(tokenFor({ code: 'KeyQ', key: 'Process' })).toBe('q');
    expect(tokenFor({ code: 'KeyI', key: 'İ' })).toBe('i');
  });

  it('names every other key by its place on the keyboard', () => {
    expect(tokenFor({ code: 'ArrowUp', key: 'ArrowUp' })).toBe('ArrowUp');
    expect(tokenFor({ code: 'Digit5', key: '%' })).toBe('Digit5');
    expect(tokenFor({ code: 'Numpad4', key: '4' })).toBe('Numpad4');
    expect(tokenFor({ code: 'Numpad4', key: 'ArrowLeft' })).toBe('Numpad4');
    expect(tokenFor({ code: 'Space', key: ' ' })).toBe('Space');
    expect(tokenFor({ code: 'ShiftLeft', key: 'Shift' })).toBe('ShiftLeft');
  });

  it('gives up on keys it cannot identify', () => {
    expect(tokenFor({ code: '', key: 'Unidentified' })).toBeNull();
    expect(tokenFor({ code: 'Unidentified', key: 'Unidentified' })).toBeNull();
  });
});

describe('which keys can be chosen', () => {
  it('accepts letters, digits, the numpad, arrows, Space, Shift and punctuation', () => {
    for (const token of ['a', 'z', 'Digit0', 'Digit9', 'Numpad0', 'Numpad8', 'NumpadAdd', 'NumpadDecimal', 'ArrowLeft', 'Space', 'ShiftLeft', 'ShiftRight', 'Comma', 'Slash', 'BracketLeft', 'PageUp', 'Delete']) {
      expect(isBindable(token), token).toBe(true);
    }
  });

  it('keeps the menu keys, browser keys and lock keys out', () => {
    for (const token of ['Escape', 'Enter', 'NumpadEnter', 'Backspace', 'Tab', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'OSLeft', 'ContextMenu', 'F1', 'F5', 'F12', 'CapsLock', 'NumLock', 'PrintScreen', 'A', 'ab', '', 'Digit', 'constructor']) {
      expect(isBindable(token), token).toBe(false);
    }
  });

  it('shows readable names', () => {
    expect(keyLabel('z')).toBe('Z');
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('ArrowRight')).toBe('→');
    expect(keyLabel('Space')).toBe('SPACE');
    expect(keyLabel('ShiftLeft')).toBe('L-SHIFT');
    expect(keyLabel('Digit5')).toBe('5');
    expect(keyLabel('Numpad4')).toBe('NUM 4');
    expect(keyLabel('NumpadAdd')).toBe('NUM +');
    expect(keyLabel('Slash')).toBe('/');
    expect(keyLabel('PageUp')).toBe('PG UP');
  });
});

describe('the default keys', () => {
  it('are a consistent set with one key per action', () => {
    expectConsistent(DEFAULT_BINDINGS);
    for (const action of BIND_ACTIONS) expect(DEFAULT_BINDINGS[action]).toHaveLength(1);
    expect(BIND_ACTIONS.every((a) => BIND_LABELS[a].length > 0)).toBe(true);
  });

  it('can be handed out without anyone changing the originals', () => {
    (defaultBindings().accel as string[]).push('w');
    expect(defaultBindings().accel).toEqual(['ArrowUp']);
    expect(DEFAULT_BINDINGS.accel).toEqual(['ArrowUp']);
  });

  it('look up by key and by action', () => {
    expect(actionOf(DEFAULT_BINDINGS, 'z')).toBe('front');
    expect(actionOf(DEFAULT_BINDINGS, 'ArrowLeft')).toBe('steerL');
    expect(actionOf(DEFAULT_BINDINGS, 'q')).toBeUndefined();
    expect(bindingLabel(DEFAULT_BINDINGS, 'accel')).toBe('↑');
    expect(bindingLabel(DEFAULT_BINDINGS, 'mine')).toBe('C');
  });
});

describe('choosing a key', () => {
  it('puts a free key in place of the old one', () => {
    const result = bindKey(DEFAULT_BINDINGS, 'front', 0, 'q');
    expect(result).toMatchObject({ ok: true, note: null });
    if (!result.ok) return;
    expect(result.bindings.front).toEqual(['q']);
    expect(actionOf(result.bindings, 'z')).toBeUndefined();
    expectConsistent(result.bindings);
  });

  it('adds a second key, and replaces the second key once there are two', () => {
    const two = bound(DEFAULT_BINDINGS, 'front', 1, 'q');
    expect(two.front).toEqual(['z', 'q']);
    expect(bound(DEFAULT_BINDINGS, 'front', 5, 'q').front).toEqual(['z', 'q']);
    expect(bound(two, 'front', 1, 'v').front).toEqual(['z', 'v']);
    // There is no third key: asking for one replaces the second.
    expect(bound(two, 'front', 2, 'v').front).toEqual(['z', 'v']);
  });

  it('swaps places with the action that had the key', () => {
    const result = bindKey(DEFAULT_BINDINGS, 'front', 0, 'x');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bindings.front).toEqual(['x']);
    expect(result.bindings.rear).toEqual(['z']);
    expect(result.note).toMatch(/REAR WEAPON now uses Z/);
    expectConsistent(result.bindings);
  });

  it('takes a key from an action that has another one to spare', () => {
    const base = bound(DEFAULT_BINDINGS, 'rear', 1, 'q');
    const result = bindKey(base, 'front', 1, 'q');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bindings.front).toEqual(['z', 'q']);
    expect(result.bindings.rear).toEqual(['x']);
    expect(result.note).toMatch(/taken from REAR WEAPON/);
    expectConsistent(result.bindings);
  });

  it('refuses to take the only key an action has', () => {
    const result = bindKey(DEFAULT_BINDINGS, 'front', 1, 'x');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/only key for REAR WEAPON/);
  });

  it('only reorders the keys when the key is already one of the action\'s own', () => {
    const two = bound(DEFAULT_BINDINGS, 'front', 1, 'q');
    expect(bound(two, 'front', 0, 'q').front).toEqual(['q', 'z']);
    expect(bound(two, 'front', 1, 'z').front).toEqual(['q', 'z']);
    // Nothing to change: the same map comes back.
    expect(bound(DEFAULT_BINDINGS, 'front', 0, 'z')).toBe(DEFAULT_BINDINGS);
    expect(bound(DEFAULT_BINDINGS, 'front', 1, 'z')).toBe(DEFAULT_BINDINGS);
  });

  it('refuses the keys the menus and the browser need', () => {
    for (const code of ['Escape', 'Enter', 'NumpadEnter', 'Backspace', 'Tab', 'ControlLeft', 'AltLeft', 'MetaLeft', 'F5', 'CapsLock']) {
      const result = bindKey(DEFAULT_BINDINGS, 'front', 0, code);
      expect(result.ok, code).toBe(false);
    }
  });

  it('does not change the map it was given', () => {
    const frozen = Object.freeze(
      Object.fromEntries(BIND_ACTIONS.map((a) => [a, Object.freeze([...DEFAULT_BINDINGS[a]])])),
    ) as KeyBindings;
    expect(bindKey(frozen, 'front', 0, 'x').ok).toBe(true);
    expect(bindKey(frozen, 'front', 1, 'q').ok).toBe(true);
    expect(frozen.front).toEqual(['z']);
    expect(frozen.rear).toEqual(['x']);
  });

  it('lets two actions trade keys', () => {
    const swapped = bound(bound(DEFAULT_BINDINGS, 'accel', 0, 'ArrowDown'), 'steerL', 0, 'ArrowRight');
    expect(swapped.accel).toEqual(['ArrowDown']);
    expect(swapped.brake).toEqual(['ArrowUp']);
    expect(swapped.steerL).toEqual(['ArrowRight']);
    expect(swapped.steerR).toEqual(['ArrowLeft']);
    expectConsistent(swapped);
  });

  it('stays consistent whatever the player does', () => {
    const rng = new Rng(12345);
    const tokens = ['a', 'b', 'c', 'd', 'w', 'z', 'x', 'r', 'p', 'm', 'f', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'Digit1', 'Numpad4', 'Escape', 'Enter', 'F5'];
    let map = defaultBindings();
    for (let i = 0; i < 800; i++) {
      const action = BIND_ACTIONS[rng.int(0, BIND_ACTIONS.length - 1)]!;
      const position = rng.int(0, 2);
      const result = rng.chance(0.2) ? clearKey(map, action, position) : bindKey(map, action, position, tokens[rng.int(0, tokens.length - 1)]!);
      if (result.ok) map = result.bindings;
      expectConsistent(map);
    }
  });
});

describe('removing a key', () => {
  it('drops the chosen key of an action that has two', () => {
    const two = bound(DEFAULT_BINDINGS, 'front', 1, 'q');
    const result = clearKey(two, 'front', 1);
    expect(result.ok && result.bindings.front).toEqual(['z']);
    const first = clearKey(two, 'front', 0);
    expect(first.ok && first.bindings.front).toEqual(['q']);
  });

  it('never leaves an action without a key', () => {
    const result = clearKey(DEFAULT_BINDINGS, 'front', 0);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/needs a key/);
    expect(clearKey(DEFAULT_BINDINGS, 'front', 1).ok).toBe(false);
  });
});

describe('keys read back from storage', () => {
  const custom = bound(bound(DEFAULT_BINDINGS, 'accel', 0, 'w'), 'brake', 1, 's');

  it('are kept when they make sense', () => {
    expect(sanitizeBindings(JSON.parse(JSON.stringify(custom)))).toEqual(custom);
    expect(sanitizeBindings(JSON.parse(JSON.stringify(DEFAULT_BINDINGS)))).toEqual(DEFAULT_BINDINGS);
  });

  it('give the defaults back when anything is wrong', () => {
    const broken = (patch: Record<string, unknown>): unknown => ({ ...JSON.parse(JSON.stringify(custom)), ...patch });
    for (const value of [
      undefined,
      null,
      7,
      'keys',
      [],
      {},
      broken({ accel: undefined }),
      broken({ accel: [] }),
      broken({ accel: 'w' }),
      broken({ accel: ['w', 'a', 'q'] }),
      broken({ accel: [7] }),
      broken({ accel: ['Escape'] }),
      broken({ accel: ['F5'] }),
      broken({ accel: ['W'] }),
      // The same key on two actions.
      broken({ front: ['w'] }),
      broken({ front: ['q', 'q'] }),
    ]) {
      expect(sanitizeBindings(value)).toEqual(DEFAULT_BINDINGS);
    }
  });

  it('ignore extra entries', () => {
    expect(sanitizeBindings({ ...JSON.parse(JSON.stringify(custom)), turbo: ['t'] })).toEqual(custom);
  });
});

describe('keys in the saved settings', () => {
  let stored: string | null = null;
  const store = (value: unknown): void => {
    stored = value === undefined ? null : JSON.stringify(value);
    vi.stubGlobal('localStorage', {
      getItem: () => stored,
      setItem: (_: string, v: string) => {
        stored = v;
      },
      removeItem: () => undefined,
    });
  };

  afterEach(() => vi.unstubAllGlobals());

  it('start as the defaults, also for settings saved before keys existed', () => {
    store(undefined);
    expect(loadSettings().keys).toEqual(DEFAULT_BINDINGS);
    store({ sound: false, music: true, aids: true });
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, sound: false });
  });

  it('come back as they were saved', () => {
    store(undefined);
    const keys = bound(bound(defaultBindings(), 'steerL', 0, 'a'), 'steerR', 0, 'd');
    saveSettings({ ...DEFAULT_SETTINGS, keys });
    expect(loadSettings().keys).toEqual(keys);
  });

  it('are replaced by the defaults when what was saved is damaged', () => {
    store({ keys: { accel: ['Escape'] } });
    expect(loadSettings().keys).toEqual(DEFAULT_BINDINGS);
  });
});
