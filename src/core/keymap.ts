/**
 * Which keys do what. Pure data and rules, no DOM, so it can be tested and saved with the settings.
 *
 * A key is identified by a "token": the typed letter for a-z (so the key labelled Z is Z on Dvorak or AZERTY too),
 * otherwise the physical key name from KeyboardEvent.code ("ArrowUp", "Space", "Digit5", "Numpad4"...).
 *
 * Up to four players can share the keyboard. Every player has the ten driving actions; players 2-4 name theirs with
 * their number on the end (accel2, front3...), and pausing, muting and the frame rate belong to everybody. All of
 * them live in one list, so a key can only ever do one thing, whoever it belongs to.
 */
import { MAX_PLAYERS } from '../game/data';

export const DRIVE_ACTIONS = ['accel', 'brake', 'steerL', 'steerR', 'front', 'rear', 'mine', 'nitro', 'jump', 'reset'] as const;
export type DriveAction = (typeof DRIVE_ACTIONS)[number];

export const SYSTEM_ACTIONS = ['pause', 'mute', 'fps'] as const;
export type SystemAction = (typeof SYSTEM_ACTIONS)[number];

export type BindAction = DriveAction | SystemAction | `${DriveAction}${2 | 3 | 4}`;

/** The binding for a driving action of a player (0 is the first player). */
export function slotAction(player: number, action: DriveAction): BindAction {
  return (player <= 0 ? action : `${action}${player + 1}`) as BindAction;
}

export interface ActionParts {
  /** Which player the action is for, or -1 for the actions everybody shares. */
  player: number;
  action: DriveAction | SystemAction;
}

const PARTS = new Map<BindAction, ActionParts>();
for (let player = 0; player < MAX_PLAYERS; player++) {
  for (const action of DRIVE_ACTIONS) PARTS.set(slotAction(player, action), { player, action });
}
for (const action of SYSTEM_ACTIONS) PARTS.set(action, { player: -1, action });

export function partsOf(id: BindAction): ActionParts {
  return PARTS.get(id)!;
}

/** Player 1's actions and the shared ones first (the order the settings were saved in), then players 2-4. */
export const BIND_ACTIONS: readonly BindAction[] = [
  ...DRIVE_ACTIONS,
  ...SYSTEM_ACTIONS,
  ...Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => playerActions(i + 1)).flat(),
];

/** The driving actions of one player, in the order they are listed on screen. */
export function playerActions(player: number): BindAction[] {
  return DRIVE_ACTIONS.map((action) => slotAction(player, action));
}

export const BIND_LABELS: Readonly<Record<DriveAction | SystemAction, string>> = {
  accel: 'ACCELERATE',
  brake: 'BRAKE / REVERSE',
  steerL: 'STEER LEFT',
  steerR: 'STEER RIGHT',
  front: 'FRONT WEAPON',
  rear: 'REAR WEAPON',
  mine: 'DROP WEAPON',
  nitro: 'NITRO',
  jump: 'TURBO JUMP',
  reset: 'RESET CAR',
  pause: 'PAUSE',
  mute: 'SOUND ON / OFF',
  fps: 'SHOW FRAME RATE',
};

/** What an action is called in messages. Player 1 (and the shared actions) need no number. */
export function actionLabel(id: BindAction): string {
  const { player, action } = partsOf(id);
  return player > 0 ? `P${player + 1} ${BIND_LABELS[action]}` : BIND_LABELS[action];
}

/** Every action always has at least one key and at most this many. */
export const MAX_KEYS_PER_ACTION = 2;

export type KeyBindings = { readonly [A in BindAction]: readonly string[] };

/**
 * Player 1: arrows and Z X C, with the space bar for nitro and B for the turbo jump. Player 2: W A S D with Q E V, G and N.
 * Player 3: I J K L with U O the comma, H and Y. Player 4: the numpad, with its plus and minus keys. Everyone gets a
 * different corner of the keyboard (and a game pad is better still for three or four).
 */
export const DEFAULT_BINDINGS: KeyBindings = {
  accel: ['ArrowUp'],
  brake: ['ArrowDown'],
  steerL: ['ArrowLeft'],
  steerR: ['ArrowRight'],
  front: ['z'],
  rear: ['x'],
  mine: ['c'],
  nitro: ['Space'],
  jump: ['b'],
  reset: ['r'],
  pause: ['p'],
  mute: ['m'],
  fps: ['f'],
  accel2: ['w'],
  brake2: ['s'],
  steerL2: ['a'],
  steerR2: ['d'],
  front2: ['q'],
  rear2: ['e'],
  mine2: ['v'],
  nitro2: ['g'],
  jump2: ['n'],
  reset2: ['t'],
  accel3: ['i'],
  brake3: ['k'],
  steerL3: ['j'],
  steerR3: ['l'],
  front3: ['u'],
  rear3: ['o'],
  mine3: ['Comma'],
  nitro3: ['h'],
  jump3: ['y'],
  reset3: ['Period'],
  accel4: ['Numpad8'],
  brake4: ['Numpad5'],
  steerL4: ['Numpad4'],
  steerR4: ['Numpad6'],
  front4: ['Numpad7'],
  rear4: ['Numpad9'],
  mine4: ['Numpad0'],
  nitro4: ['NumpadAdd'],
  jump4: ['NumpadSubtract'],
  reset4: ['NumpadDecimal'],
};

type Draft = Record<BindAction, string[]>;

function draftOf(map: KeyBindings): Draft {
  const out = {} as Draft;
  for (const action of BIND_ACTIONS) out[action] = [...map[action]];
  return out;
}

export function defaultBindings(): KeyBindings {
  return draftOf(DEFAULT_BINDINGS);
}

/* ------------------------------------------------------------------- keys */

export interface KeyLike {
  code: string;
  key: string;
}

/**
 * The key a keyboard event stands for, or null if it cannot be told. On Latin layouts the typed letter wins, on
 * other layouts (Cyrillic, Greek, IME...) the letter at the same place on a QWERTY keyboard is used.
 */
export function tokenFor(e: KeyLike): string | null {
  if (e.key.length === 1) {
    const typed = e.key.toLowerCase();
    if (/^[a-z]$/.test(typed)) return typed;
  }
  const physical = /^Key([A-Z])$/.exec(e.code);
  if (physical) return physical[1]!.toLowerCase();
  return e.code && e.code !== 'Unidentified' ? e.code : null;
}

/** Keys that may be bound, with the text shown for them. Anything else is kept for the menus or the browser. */
const NAMED_KEYS = new Map<string, string>([
  ['ArrowUp', '↑'],
  ['ArrowDown', '↓'],
  ['ArrowLeft', '←'],
  ['ArrowRight', '→'],
  ['Space', 'SPACE'],
  ['ShiftLeft', 'L-SHIFT'],
  ['ShiftRight', 'R-SHIFT'],
  ['Insert', 'INS'],
  ['Delete', 'DEL'],
  ['Home', 'HOME'],
  ['End', 'END'],
  ['PageUp', 'PG UP'],
  ['PageDown', 'PG DN'],
  ['Minus', '-'],
  ['Equal', '='],
  ['BracketLeft', '['],
  ['BracketRight', ']'],
  ['Backslash', '\\'],
  ['Semicolon', ';'],
  ['Quote', "'"],
  ['Backquote', '`'],
  ['Comma', ','],
  ['Period', '.'],
  ['Slash', '/'],
  ['IntlBackslash', '<'],
  ['NumpadAdd', 'NUM +'],
  ['NumpadSubtract', 'NUM -'],
  ['NumpadMultiply', 'NUM *'],
  ['NumpadDivide', 'NUM /'],
  ['NumpadDecimal', 'NUM .'],
]);

/**
 * Escape, Enter and Backspace always work the same in the menus; Tab moves the focus; Ctrl, Alt, the Windows/Command
 * key and the function keys belong to the browser and the system; the lock keys do not report being held.
 */
export function isBindable(token: string): boolean {
  return /^[a-z]$/.test(token) || /^(Digit|Numpad)\d$/.test(token) || NAMED_KEYS.has(token);
}

export function keyLabel(token: string): string {
  const digit = /^(Digit|Numpad)(\d)$/.exec(token);
  if (digit) return digit[1] === 'Digit' ? digit[2]! : `NUM ${digit[2]}`;
  return NAMED_KEYS.get(token) ?? token.toUpperCase();
}

/** The text for the first key of an action, which is the one shown on screen. */
export function bindingLabel(map: KeyBindings, action: BindAction): string {
  return keyLabel(map[action][0] ?? '');
}

/** The action a key is bound to. A key does one thing only, so there is at most one. */
export function actionOf(map: KeyBindings, token: string): BindAction | undefined {
  for (const action of BIND_ACTIONS) if (map[action].includes(token)) return action;
  return undefined;
}

/* ----------------------------------------------------------------- editing */

export type BindResult =
  | { ok: true; bindings: KeyBindings; note: string | null }
  | { ok: false; reason: string };

const refuse = (reason: string): BindResult => ({ ok: false, reason });

/**
 * Puts a key on an action, in the first or second key position (a position past the last key adds one).
 * A key that already does something else is swapped with the key being replaced; when the position was empty the
 * key is taken from the other action instead, unless that was its only key. Never changes the map it is given.
 */
export function bindKey(map: KeyBindings, action: BindAction, position: number, token: string): BindResult {
  if (!isBindable(token)) return refuse('That key is reserved - try another one');
  const keys = [...map[action]];
  const at = Math.max(0, Math.min(position, keys.length, MAX_KEYS_PER_ACTION - 1));
  const replaced = keys[at];
  if (replaced === token) return { ok: true, bindings: map, note: null };

  const draft = draftOf(map);
  const owner = actionOf(map, token);
  let note: string | null = null;

  if (owner === action) {
    // Already one of this action's keys: just change their order.
    if (replaced === undefined) return { ok: true, bindings: map, note: null };
    draft[action] = keys.map((k) => (k === token ? replaced : k === replaced ? token : k));
    return { ok: true, bindings: draft, note: null };
  }

  if (owner !== undefined) {
    const theirs = draft[owner];
    const index = theirs.indexOf(token);
    if (replaced !== undefined) {
      theirs[index] = replaced;
      note = `${actionLabel(owner)} now uses ${keyLabel(replaced)}`;
    } else if (theirs.length > 1) {
      theirs.splice(index, 1);
      note = `${keyLabel(token)} taken from ${actionLabel(owner)}`;
    } else {
      return refuse(`${keyLabel(token)} is the only key for ${actionLabel(owner)}`);
    }
  }

  if (replaced === undefined) draft[action] = [...keys, token];
  else draft[action] = keys.map((k, i) => (i === at ? token : k));
  return { ok: true, bindings: draft, note };
}

/** Removes one of an action's keys. The last key cannot be removed: change it instead. */
export function clearKey(map: KeyBindings, action: BindAction, position: number): BindResult {
  const keys = map[action];
  if (position >= keys.length) return refuse('There is no key there');
  if (keys.length === 1) return refuse(`${actionLabel(action)} needs a key - pick another one instead`);
  const draft = draftOf(map);
  draft[action] = keys.filter((_, i) => i !== position);
  return { ok: true, bindings: draft, note: null };
}

/** The actions that existed before there were four players: those of player 1, without nitro or jump, and the shared ones. */
const LEGACY_ACTIONS: readonly BindAction[] = ['accel', 'brake', 'steerL', 'steerR', 'front', 'rear', 'mine', 'reset', ...SYSTEM_ACTIONS];

/**
 * The driving actions the versions with four players saved before nitro and before the turbo jump. Their keys are
 * kept just as they are, and the actions that came later are handed keys of their own.
 */
const OLDER_DRIVE_SETS: readonly (readonly DriveAction[])[] = [
  ['accel', 'brake', 'steerL', 'steerR', 'front', 'rear', 'mine', 'reset'],
  ['accel', 'brake', 'steerL', 'steerR', 'front', 'rear', 'mine', 'nitro', 'reset'],
];

/** Where a new action's key goes when the key it would have by default is taken: the first of these that nothing else uses. */
const SPARE_KEYS: readonly string[] = [...'abcdefghijklmnopqrstuvwxyz', ...Array.from({ length: 10 }, (_, i) => `Digit${i}`)];

/** The keys of one action as stored, or null when they are not one or two usable keys. */
function storedKeys(source: Record<string, unknown>, action: BindAction): string[] | null {
  const keys = source[action];
  if (!Array.isArray(keys) || keys.length < 1 || keys.length > MAX_KEYS_PER_ACTION) return null;
  return keys.every((k) => typeof k === 'string' && isBindable(k)) ? (keys as string[]) : null;
}

/**
 * Keys saved by the version with a single player. They keep working for player 1, and the other players get their
 * default keys, trading places with anything of player 1's that is in the way.
 */
function upgradeLegacy(source: Record<string, unknown>): KeyBindings {
  const seen = new Set<string>();
  for (const action of LEGACY_ACTIONS) {
    const keys = storedKeys(source, action);
    if (!keys) return defaultBindings();
    for (const key of keys) {
      if (seen.has(key)) return defaultBindings();
      seen.add(key);
    }
  }
  let map = defaultBindings();
  for (const action of LEGACY_ACTIONS) {
    storedKeys(source, action)!.forEach((key, position) => {
      const result = bindKey(map, action, position, key);
      if (result.ok) map = result.bindings;
    });
  }
  return map;
}

/**
 * Keys saved by a version that had four players but fewer actions (`saved` lists the ones it knew). Every key stays where
 * the player put it; each action that is new gets its default key, or a spare one when something else already uses that key.
 */
function upgradeOlder(source: Record<string, unknown>, saved: readonly BindAction[]): KeyBindings {
  const seen = new Set<string>();
  const kept = new Map<BindAction, string[]>();
  for (const action of saved) {
    const keys = storedKeys(source, action);
    if (!keys) return defaultBindings();
    for (const key of keys) {
      if (seen.has(key)) return defaultBindings();
      seen.add(key);
    }
    kept.set(action, [...keys]);
  }
  const fresh = BIND_ACTIONS.filter((action) => !kept.has(action));
  // Every new action gets its default key first, so that a spare key never takes the default of an action that comes later.
  const given = new Map<BindAction, string>();
  for (const action of fresh) {
    const key = DEFAULT_BINDINGS[action][0]!;
    if (seen.has(key)) continue;
    seen.add(key);
    given.set(action, key);
  }
  for (const action of fresh) {
    if (given.has(action)) continue;
    const key = SPARE_KEYS.find((k) => !seen.has(k));
    if (!key) return defaultBindings();
    seen.add(key);
    given.set(action, key);
  }
  const out = {} as Draft;
  for (const action of BIND_ACTIONS) out[action] = kept.get(action) ?? [given.get(action)!];
  return out;
}

/**
 * Checks bindings that came from storage. Anything off at all gives the defaults back, never a half-broken setup.
 * Bindings saved by older versions (one player, or four players without nitro or the jump) are upgraded rather than thrown away.
 */
export function sanitizeBindings(value: unknown): KeyBindings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return defaultBindings();
  const source = value as Record<string, unknown>;
  const has = (action: BindAction): boolean => Object.hasOwn(source, action);
  // Saved before there were four players: only the actions of player 1 and the shared ones.
  if (BIND_ACTIONS.every((action) => LEGACY_ACTIONS.includes(action) || !has(action))) return upgradeLegacy(source);
  // Saved by a version with four players but fewer actions: exactly the actions that version knew, no more and no fewer.
  const present = BIND_ACTIONS.filter(has).length;
  for (const drive of OLDER_DRIVE_SETS) {
    const saved: BindAction[] = [...Array.from({ length: MAX_PLAYERS }, (_, player) => drive.map((action) => slotAction(player, action))).flat(), ...SYSTEM_ACTIONS];
    if (present === saved.length && saved.every(has)) return upgradeOlder(source, saved);
  }

  const seen = new Set<string>();
  const out = {} as Draft;
  for (const action of BIND_ACTIONS) {
    const keys = storedKeys(source, action);
    if (!keys) return defaultBindings();
    for (const key of keys) {
      if (seen.has(key)) return defaultBindings();
      seen.add(key);
    }
    out[action] = [...keys];
  }
  return out;
}
