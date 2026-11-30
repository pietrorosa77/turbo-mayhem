import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BIND_ACTIONS,
  DEFAULT_BINDINGS,
  DRIVE_ACTIONS,
  MAX_KEYS_PER_ACTION,
  SYSTEM_ACTIONS,
  actionLabel,
  actionOf,
  bindKey,
  bindingLabel,
  clearKey,
  defaultBindings,
  isBindable,
  keyLabel,
  partsOf,
  playerActions,
  sanitizeBindings,
  slotAction,
  tokenFor,
  type BindAction,
  type KeyBindings,
} from '../src/core/keymap';
import { Rng } from '../src/core/rng';
import { DEFAULT_SETTINGS, loadSettings, sanitizePads, saveSettings } from '../src/core/storage';
import { MAX_PLAYERS } from '../src/game/data';

function bound(map: KeyBindings, action: BindAction, position: number, token: string): KeyBindings {
  const result = bindKey(map, action, position, token);
  if (!result.ok) throw new Error(result.reason);
  return result.bindings;
}

/** Every action has one or two keys, every key can be bound and no key does two things, for any player. */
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

/** The keys of the version with a single player, which is what an old save holds. */
const LEGACY = {
  accel: ['ArrowUp'],
  brake: ['ArrowDown'],
  steerL: ['ArrowLeft'],
  steerR: ['ArrowRight'],
  front: ['z'],
  rear: ['x'],
  mine: ['c'],
  reset: ['r'],
  pause: ['p'],
  mute: ['m'],
  fps: ['f'],
};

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

describe('the actions of four players', () => {
  it('are the ten driving actions for each player and three shared ones', () => {
    expect(DRIVE_ACTIONS).toHaveLength(10);
    expect(SYSTEM_ACTIONS).toEqual(['pause', 'mute', 'fps']);
    expect(BIND_ACTIONS).toHaveLength(MAX_PLAYERS * DRIVE_ACTIONS.length + SYSTEM_ACTIONS.length);
    expect(new Set(BIND_ACTIONS).size).toBe(BIND_ACTIONS.length);
    // Player 1 and the shared actions come first, and every action an older version saved is still there.
    expect(BIND_ACTIONS.slice(0, 13)).toEqual([...DRIVE_ACTIONS, ...SYSTEM_ACTIONS]);
    for (const action of Object.keys(LEGACY)) expect(BIND_ACTIONS).toContain(action);
  });

  it('are named after the player, and tell back whose they are', () => {
    expect(slotAction(0, 'accel')).toBe('accel');
    expect(slotAction(1, 'accel')).toBe('accel2');
    expect(slotAction(3, 'mine')).toBe('mine4');
    expect(slotAction(2, 'nitro')).toBe('nitro3');
    expect(partsOf('front')).toEqual({ player: 0, action: 'front' });
    expect(partsOf('front3')).toEqual({ player: 2, action: 'front' });
    expect(partsOf('nitro2')).toEqual({ player: 1, action: 'nitro' });
    expect(partsOf('jump3')).toEqual({ player: 2, action: 'jump' });
    expect(partsOf('reset4')).toEqual({ player: 3, action: 'reset' });
    expect(partsOf('pause')).toEqual({ player: -1, action: 'pause' });
    for (const id of BIND_ACTIONS) {
      const { player, action } = partsOf(id);
      if (player >= 0) expect(slotAction(player, action as (typeof DRIVE_ACTIONS)[number])).toBe(id);
    }
  });

  it('list the ten actions of one player in screen order', () => {
    expect(playerActions(0)).toEqual(DRIVE_ACTIONS);
    expect(playerActions(1)).toEqual(['accel2', 'brake2', 'steerL2', 'steerR2', 'front2', 'rear2', 'mine2', 'nitro2', 'jump2', 'reset2']);
  });

  it('are called the same for everyone, with the number only for players 2 to 4', () => {
    expect(actionLabel('front')).toBe('FRONT WEAPON');
    expect(actionLabel('front3')).toBe('P3 FRONT WEAPON');
    expect(actionLabel('nitro4')).toBe('P4 NITRO');
    expect(actionLabel('jump2')).toBe('P2 TURBO JUMP');
    expect(actionLabel('pause')).toBe('PAUSE');
    for (const id of BIND_ACTIONS) expect(actionLabel(id).length).toBeGreaterThan(0);
  });
});

describe('the default keys', () => {
  it('are a consistent set with one key per action, none shared between players', () => {
    expectConsistent(DEFAULT_BINDINGS);
    for (const action of BIND_ACTIONS) expect(DEFAULT_BINDINGS[action]).toHaveLength(1);
  });

  it('give every player a nitro key and a turbo jump key of their own', () => {
    expect([0, 1, 2, 3].map((p) => DEFAULT_BINDINGS[slotAction(p, 'nitro')])).toEqual([['Space'], ['g'], ['h'], ['NumpadAdd']]);
    expect([0, 1, 2, 3].map((p) => DEFAULT_BINDINGS[slotAction(p, 'jump')])).toEqual([['b'], ['n'], ['y'], ['NumpadSubtract']]);
  });

  it('can be handed out without anyone changing the originals', () => {
    (defaultBindings().accel as string[]).push('b');
    expect(defaultBindings().accel).toEqual(['ArrowUp']);
    expect(DEFAULT_BINDINGS.accel).toEqual(['ArrowUp']);
  });

  it('look up by key and by action, for any player', () => {
    expect(actionOf(DEFAULT_BINDINGS, 'z')).toBe('front');
    expect(actionOf(DEFAULT_BINDINGS, 'ArrowLeft')).toBe('steerL');
    expect(actionOf(DEFAULT_BINDINGS, 'w')).toBe('accel2');
    expect(actionOf(DEFAULT_BINDINGS, 'l')).toBe('steerR3');
    expect(actionOf(DEFAULT_BINDINGS, 'Numpad8')).toBe('accel4');
    expect(actionOf(DEFAULT_BINDINGS, 'b')).toBe('jump');
    expect(actionOf(DEFAULT_BINDINGS, 'Digit1')).toBeUndefined();
    expect(bindingLabel(DEFAULT_BINDINGS, 'accel')).toBe('↑');
    expect(bindingLabel(DEFAULT_BINDINGS, 'mine')).toBe('C');
    expect(bindingLabel(DEFAULT_BINDINGS, 'accel2')).toBe('W');
    expect(bindingLabel(DEFAULT_BINDINGS, 'accel4')).toBe('NUM 8');
    expect(bindingLabel(DEFAULT_BINDINGS, 'jump4')).toBe('NUM -');
  });
});

describe('choosing a key', () => {
  it('puts a free key in place of the old one', () => {
    const result = bindKey(DEFAULT_BINDINGS, 'front', 0, 'Digit1');
    expect(result).toMatchObject({ ok: true, note: null });
    if (!result.ok) return;
    expect(result.bindings.front).toEqual(['Digit1']);
    expect(actionOf(result.bindings, 'z')).toBeUndefined();
    expectConsistent(result.bindings);
  });

  it('adds a second key, and replaces the second key once there are two', () => {
    const two = bound(DEFAULT_BINDINGS, 'front', 1, 'Digit1');
    expect(two.front).toEqual(['z', 'Digit1']);
    expect(bound(DEFAULT_BINDINGS, 'front', 5, 'Digit1').front).toEqual(['z', 'Digit1']);
    expect(bound(two, 'front', 1, 'Digit2').front).toEqual(['z', 'Digit2']);
    // There is no third key: asking for one replaces the second.
    expect(bound(two, 'front', 2, 'Digit2').front).toEqual(['z', 'Digit2']);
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

  it('swaps with another player when that player had the key', () => {
    const result = bindKey(DEFAULT_BINDINGS, 'accel', 0, 'w');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bindings.accel).toEqual(['w']);
    expect(result.bindings.accel2).toEqual(['ArrowUp']);
    expect(result.note).toMatch(/P2 ACCELERATE now uses ↑/);
    expectConsistent(result.bindings);

    // And the other way round: player 3 takes a key from player 1.
    const back = bindKey(DEFAULT_BINDINGS, slotAction(2, 'front'), 0, 'z');
    expect(back.ok && back.bindings.front3).toEqual(['z']);
    expect(back.ok && back.bindings.front).toEqual(['u']);
    expect(back.ok && back.note).toMatch(/FRONT WEAPON now uses U/);
  });

  it('takes a key from an action that has another one to spare', () => {
    const base = bound(DEFAULT_BINDINGS, 'rear', 1, 'Digit1');
    const result = bindKey(base, 'front', 1, 'Digit1');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.bindings.front).toEqual(['z', 'Digit1']);
    expect(result.bindings.rear).toEqual(['x']);
    expect(result.note).toMatch(/taken from REAR WEAPON/);
    expectConsistent(result.bindings);

    const other = bound(DEFAULT_BINDINGS, 'front2', 1, 'Digit2');
    const fromSecond = bindKey(other, 'front', 1, 'Digit2');
    expect(fromSecond.ok && fromSecond.note).toMatch(/taken from P2 FRONT WEAPON/);
    expect(fromSecond.ok && fromSecond.bindings.front2).toEqual(['q']);
  });

  it('refuses to take the only key an action has', () => {
    const result = bindKey(DEFAULT_BINDINGS, 'front', 1, 'x');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toMatch(/only key for REAR WEAPON/);
    const second = bindKey(DEFAULT_BINDINGS, 'front', 1, 'q');
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.reason).toMatch(/only key for P2 FRONT WEAPON/);
  });

  it("only reorders the keys when the key is already one of the action's own", () => {
    const two = bound(DEFAULT_BINDINGS, 'front', 1, 'Digit1');
    expect(bound(two, 'front', 0, 'Digit1').front).toEqual(['Digit1', 'z']);
    expect(bound(two, 'front', 1, 'z').front).toEqual(['Digit1', 'z']);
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
    expect(bindKey(frozen, 'front', 1, 'Digit1').ok).toBe(true);
    expect(bindKey(frozen, 'accel', 0, 'w').ok).toBe(true);
    expect(frozen.front).toEqual(['z']);
    expect(frozen.rear).toEqual(['x']);
    expect(frozen.accel2).toEqual(['w']);
  });

  it('lets two actions trade keys', () => {
    const swapped = bound(bound(DEFAULT_BINDINGS, 'accel', 0, 'ArrowDown'), 'steerL', 0, 'ArrowRight');
    expect(swapped.accel).toEqual(['ArrowDown']);
    expect(swapped.brake).toEqual(['ArrowUp']);
    expect(swapped.steerL).toEqual(['ArrowRight']);
    expect(swapped.steerR).toEqual(['ArrowLeft']);
    expectConsistent(swapped);
  });

  it('stays consistent whatever the players do', () => {
    const rng = new Rng(12345);
    const tokens = ['a', 'b', 'c', 'd', 'w', 'z', 'x', 'r', 'p', 'm', 'f', 'i', 'Comma', 'Numpad5', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'Digit1', 'Numpad4', 'Escape', 'Enter', 'F5'];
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
    const two = bound(DEFAULT_BINDINGS, 'front', 1, 'Digit1');
    const result = clearKey(two, 'front', 1);
    expect(result.ok && result.bindings.front).toEqual(['z']);
    const first = clearKey(two, 'front', 0);
    expect(first.ok && first.bindings.front).toEqual(['Digit1']);
  });

  it('never leaves an action without a key', () => {
    const result = clearKey(DEFAULT_BINDINGS, 'front', 0);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/needs a key/);
    expect(clearKey(DEFAULT_BINDINGS, 'front', 1).ok).toBe(false);
    const third = clearKey(DEFAULT_BINDINGS, slotAction(2, 'front'), 0);
    expect(!third.ok && third.reason).toMatch(/P3 FRONT WEAPON needs a key/);
  });
});

describe('keys read back from storage', () => {
  const custom = bound(bound(DEFAULT_BINDINGS, 'accel', 0, 'Digit2'), 'brake2', 1, 'Digit3');
  const stored = (map: KeyBindings): Record<string, unknown> => JSON.parse(JSON.stringify(map));
  /** What the version that had nitro but no turbo jump saved. */
  const beforeJump = (map: KeyBindings): Record<string, unknown> => {
    const old = stored(map);
    for (const player of [0, 1, 2, 3]) delete old[slotAction(player, 'jump')];
    return old;
  };
  /** What the version that had four players but no nitro saved. */
  const beforeNitro = (map: KeyBindings): Record<string, unknown> => {
    const old = beforeJump(map);
    for (const player of [0, 1, 2, 3]) delete old[slotAction(player, 'nitro')];
    return old;
  };

  it('are kept when they make sense', () => {
    expect(sanitizeBindings(stored(custom))).toEqual(custom);
    expect(sanitizeBindings(stored(DEFAULT_BINDINGS))).toEqual(DEFAULT_BINDINGS);
  });

  it('give the defaults back when anything is wrong', () => {
    const broken = (patch: Record<string, unknown>): unknown => ({ ...stored(custom), ...patch });
    for (const value of [
      undefined,
      null,
      7,
      'keys',
      [],
      {},
      broken({ accel: undefined }),
      broken({ accel: [] }),
      broken({ accel: 'g' }),
      broken({ accel: ['g', 'a', 'n'] }),
      broken({ accel: [7] }),
      broken({ accel: ['Escape'] }),
      broken({ accel: ['F5'] }),
      broken({ accel: ['G'] }),
      broken({ accel2: undefined }),
      broken({ reset4: [] }),
      broken({ mine3: ['Enter'] }),
      // Nitro and jump keys that are missing, or not usable, once any of them is there.
      broken({ nitro: undefined }),
      broken({ nitro3: [] }),
      broken({ jump: undefined }),
      broken({ jump3: [] }),
      // The same key on two actions, of one player or of two.
      broken({ front: ['Digit2'] }),
      broken({ front: ['Digit1', 'Digit1'] }),
      broken({ front4: ['Digit2'] }),
      broken({ nitro2: ['Digit2'] }),
      broken({ jump4: ['Digit3'] }),
    ]) {
      expect(sanitizeBindings(value)).toEqual(DEFAULT_BINDINGS);
    }
  });

  it('ignore extra entries', () => {
    expect(sanitizeBindings({ ...stored(custom), turbo: ['t'] })).toEqual(custom);
  });

  it('from the version with nitro but no turbo jump keep every key and give the jump its own', () => {
    const old = beforeJump(custom);
    const upgraded = sanitizeBindings(old);
    expectConsistent(upgraded);
    for (const action of Object.keys(old)) expect(upgraded[action as BindAction], action).toEqual(old[action]);
    expect([0, 1, 2, 3].map((p) => upgraded[slotAction(p, 'jump')])).toEqual([['b'], ['n'], ['y'], ['NumpadSubtract']]);
    expect(sanitizeBindings(beforeJump(DEFAULT_BINDINGS))).toEqual(DEFAULT_BINDINGS);
  });

  it('from the version with no jump look for a spare key when the one the jump would get is in use', () => {
    // Player 1 put the front weapon on B (the jump went to Z) and player 3 the accelerator on N (player 2's jump went to I).
    const old = beforeJump(bound(bound(DEFAULT_BINDINGS, 'front', 0, 'b'), slotAction(2, 'accel'), 0, 'n'));
    const upgraded = sanitizeBindings(old);
    expectConsistent(upgraded);
    for (const action of Object.keys(old)) expect(upgraded[action as BindAction], action).toEqual(old[action]);
    // Players 3 and 4 keep their default jump keys; the first letters nobody uses are I (player 3's accelerator let go of it) and Z.
    expect(upgraded.jump).toEqual(['i']);
    expect(upgraded.jump2).toEqual(['z']);
    expect(upgraded.jump3).toEqual(['y']);
    expect(upgraded.jump4).toEqual(['NumpadSubtract']);
  });

  it('from the version with no jump are refused when damaged', () => {
    for (const patch of [{ accel: [] }, { accel: ['Escape'] }, { front: ['x'] }, { reset4: undefined }, { mute: 'm' }, { nitro3: [] }]) {
      expect(sanitizeBindings({ ...beforeJump(DEFAULT_BINDINGS), ...patch })).toEqual(DEFAULT_BINDINGS);
    }
  });

  it('from the version with four players but no nitro keep every key and give nitro and the jump their own', () => {
    const old = beforeNitro(custom);
    const upgraded = sanitizeBindings(old);
    expectConsistent(upgraded);
    for (const action of Object.keys(old)) expect(upgraded[action as BindAction], action).toEqual(old[action]);
    expect([0, 1, 2, 3].map((p) => upgraded[slotAction(p, 'nitro')])).toEqual([['Space'], ['g'], ['h'], ['NumpadAdd']]);
    expect([0, 1, 2, 3].map((p) => upgraded[slotAction(p, 'jump')])).toEqual([['b'], ['n'], ['y'], ['NumpadSubtract']]);
    expect(sanitizeBindings(beforeNitro(DEFAULT_BINDINGS))).toEqual(DEFAULT_BINDINGS);
  });

  it('from the version with no nitro look for a spare key when the one nitro would get is in use', () => {
    // Player 1 put the front weapon on the space bar and player 2 the rear weapon on G.
    const old = beforeNitro(bound(bound(DEFAULT_BINDINGS, 'front', 0, 'Space'), 'rear2', 0, 'g'));
    const upgraded = sanitizeBindings(old);
    expectConsistent(upgraded);
    for (const action of Object.keys(old)) expect(upgraded[action as BindAction], action).toEqual(old[action]);
    // The jumps keep their defaults, then the first letter nobody uses is E (player 2's rear weapon let go of it) and the next is Z.
    expect(upgraded.nitro).toEqual(['e']);
    expect(upgraded.nitro2).toEqual(['z']);
    expect(upgraded.nitro3).toEqual(['h']);
    expect(upgraded.nitro4).toEqual(['NumpadAdd']);
    expect([0, 1, 2, 3].map((p) => upgraded[slotAction(p, 'jump')])).toEqual([['b'], ['n'], ['y'], ['NumpadSubtract']]);
  });

  it('from the version with no nitro are refused when damaged', () => {
    for (const patch of [{ accel: [] }, { accel: ['Escape'] }, { front: ['x'] }, { reset4: undefined }, { mute: 'm' }]) {
      expect(sanitizeBindings({ ...beforeNitro(DEFAULT_BINDINGS), ...patch })).toEqual(DEFAULT_BINDINGS);
    }
  });

  it('from the version with one player keep that player’s keys and add the others', () => {
    expect(sanitizeBindings(LEGACY)).toEqual(DEFAULT_BINDINGS);

    const wasd = { ...LEGACY, accel: ['w'], brake: ['s'], steerL: ['a'], steerR: ['d'], front: ['Space'] };
    const upgraded = sanitizeBindings(wasd);
    expectConsistent(upgraded);
    for (const action of Object.keys(wasd) as (keyof typeof wasd)[]) expect(upgraded[action], action).toEqual(wasd[action]);
    // Player 2's default keys were in the way, so they trade for the arrows player 1 let go of.
    expect(upgraded.accel2).toEqual(['ArrowUp']);
    expect(upgraded.steerR2).toEqual(['ArrowRight']);
    // The space bar was the nitro key: it trades for the Z that the front weapon let go of.
    expect(upgraded.nitro).toEqual(['z']);
    // Everything else of the other players is as it was.
    expect(upgraded.front2).toEqual(['q']);
    expect(upgraded.accel3).toEqual(['i']);
    expect(upgraded.nitro4).toEqual(['NumpadAdd']);
    expect(upgraded.jump).toEqual(['b']);
    expect(upgraded.jump4).toEqual(['NumpadSubtract']);
    expect(upgraded.reset4).toEqual(['NumpadDecimal']);
  });

  it('from the version with one player keep second keys when there is room and drop them when not', () => {
    const upgraded = sanitizeBindings({ ...LEGACY, front: ['z', 'Digit1'] });
    expect(upgraded.front).toEqual(['z', 'Digit1']);
    expectConsistent(upgraded);
    // The second key is player 2's only key for accelerating, which cannot be taken away.
    const clash = sanitizeBindings({ ...LEGACY, accel: ['ArrowUp', 'w'] });
    expect(clash.accel).toEqual(['ArrowUp']);
    expect(clash.accel2).toEqual(['w']);
    expectConsistent(clash);
  });

  it('from the version with one player are refused when damaged', () => {
    for (const patch of [{ accel: [] }, { accel: ['Escape'] }, { front: ['x'] }, { mute: 'm' }, { fps: undefined }]) {
      expect(sanitizeBindings({ ...LEGACY, ...patch })).toEqual(DEFAULT_BINDINGS);
    }
    // Some of the new keys without the others is not something this game ever saved.
    expect(sanitizeBindings({ ...LEGACY, accel2: ['w'] })).toEqual(DEFAULT_BINDINGS);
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
    const keys = bound(bound(defaultBindings(), 'steerL', 0, 'Digit2'), slotAction(1, 'steerR'), 0, 'Digit3');
    saveSettings({ ...DEFAULT_SETTINGS, keys });
    expect(loadSettings().keys).toEqual(keys);
  });

  it('are replaced by the defaults when what was saved is damaged', () => {
    store({ keys: { accel: ['Escape'] } });
    expect(loadSettings().keys).toEqual(DEFAULT_BINDINGS);
  });

  it('saved by the version with one player carry over to player 1', () => {
    store({ sound: true, keys: { ...LEGACY, accel: ['w'], steerL: ['a'], brake: ['s'], steerR: ['d'] } });
    const keys = loadSettings().keys;
    expect(keys.accel).toEqual(['w']);
    expect(keys.steerR).toEqual(['d']);
    expect(keys.accel2).toEqual(['ArrowUp']);
    expectConsistent(keys);
  });
});

describe('game pads in the saved settings', () => {
  it('start with every player on the keyboard', () => {
    expect(DEFAULT_SETTINGS.pads).toEqual([null, null, null, null]);
    expect(sanitizePads(undefined)).toEqual([null, null, null, null]);
  });

  it('keep each player’s pad when they make sense', () => {
    expect(sanitizePads([2, null, 0, 1])).toEqual([2, null, 0, 1]);
    expect(sanitizePads([1])).toEqual([1, null, null, null]);
  });

  it('drop pads that are repeated, out of range or not numbers', () => {
    expect(sanitizePads([1, 1, 2, 2])).toEqual([1, null, 2, null]);
    expect(sanitizePads([-1, 9, 1.5, 'one'])).toEqual([null, null, null, null]);
    expect(sanitizePads('pad')).toEqual([null, null, null, null]);
    expect(sanitizePads([0, 1, 2, 3, 0, 1])).toEqual([0, 1, 2, 3]);
  });

  it('are never shared between the defaults and loaded settings', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    const loaded = loadSettings();
    loaded.pads[0] = 3;
    expect(DEFAULT_SETTINGS.pads[0]).toBeNull();
    vi.unstubAllGlobals();
  });
});
