import { SAVE_VERSION, type Championship } from '../game/championship';
import { applyCheat } from '../game/cheats';
import {
  CAR_MODELS,
  DIFFICULTIES,
  FIELD_SIZE,
  MAX_JUMPS,
  MAX_NITRO,
  MAX_PLAYERS,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  THEMES,
  UPGRADE_ORDER,
  WEAPONS,
  WEAPON_ORDER,
  type WeaponId,
} from '../game/data';
import { defaultBindings, sanitizeBindings, type KeyBindings } from './keymap';

const SAVE_KEY = 'turbo-mayhem-save';
const SETTINGS_KEY = 'turbo-mayhem-settings';

/** Game pads are numbered 0-3 in the order the browser reports them. */
export const MAX_PADS = 4;

export interface Settings {
  sound: boolean;
  music: boolean;
  /** Driving aids: brake automatically before corners that would be taken too fast. */
  aids: boolean;
  /** Which tune plays in the menus. "custom" is an audio file the player picked on their own computer. */
  menuSong: 'original' | 'custom';
  /** Name of that file (the file itself lives in IndexedDB), empty when there is none. */
  customSongName: string;
  /** The keys chosen for each action, for every player. */
  keys: KeyBindings;
  /** The game pad each player uses (0-3), or null to play on the keyboard. One entry per player. */
  pads: (number | null)[];
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  music: true,
  aids: true,
  menuSong: 'original',
  customSongName: '',
  keys: defaultBindings(),
  pads: Array.from({ length: MAX_PLAYERS }, () => null),
};

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode, quota); the game still works without saving.
  }
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isOptionalNum = (v: unknown): boolean => v === undefined || isNum(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isLevel = (v: unknown, max: number): boolean => isNum(v) && Number.isInteger(v) && v >= 0 && v <= max;
const isKeyOf = (table: object, v: unknown): boolean => isStr(v) && Object.hasOwn(table, v);

function isPlayer(p: unknown): boolean {
  if (!isObj(p) || !isObj(p.upgrades) || !isObj(p.weapons)) return false;
  const { upgrades, weapons } = p;
  return (
    isStr(p.name) &&
    isStr(p.color) &&
    isNum(p.money) &&
    isNum(p.earnings) &&
    isKeyOf(CAR_MODELS, p.modelId) &&
    UPGRADE_ORDER.every((id) => isLevel(upgrades[id], MAX_UPGRADE_LEVEL)) &&
    WEAPON_ORDER.every((id) => isLevel(weapons[id], MAX_WEAPON_LEVEL)) &&
    isKeyOf(WEAPONS, p.front) &&
    isKeyOf(WEAPONS, p.rear) &&
    isKeyOf(WEAPONS, p.mine) &&
    WEAPONS[p.mine as WeaponId].mounts.includes('mine') &&
    typeof p.wheels === 'boolean' &&
    isLevel(p.nitro, MAX_NITRO) &&
    isLevel(p.jumps, MAX_JUMPS)
  );
}

function isDriver(d: unknown): boolean {
  return (
    isObj(d) &&
    isStr(d.name) &&
    isStr(d.color) &&
    isKeyOf(CAR_MODELS, d.modelId) &&
    [d.slot, d.number, d.skill, d.aggression, d.laneBias].every(isNum)
  );
}

const OUTCOME_FIELDS = ['position', 'points', 'prize', 'cash', 'fastestBonus', 'total', 'kills'];

function isOutcome(o: unknown): boolean {
  return isObj(o) && OUTCOME_FIELDS.every((k) => isNum(o[k]));
}

/**
 * `humans` is how many people played, so the race holds one result for each of them. A result may carry what the car
 * earned and what it had left of its nitro and turbo jumps (seasons saved before the computer drivers had wallets do not).
 */
function isRaceSummary(r: unknown, humans: number): boolean {
  if (!isObj(r) || !Array.isArray(r.outcomes) || !Array.isArray(r.positions)) return false;
  return (
    isNum(r.round) &&
    isNum(r.laps) &&
    isStr(r.trackName) &&
    isKeyOf(THEMES, r.theme) &&
    r.outcomes.length === humans &&
    r.outcomes.every(isOutcome) &&
    r.positions.every(
      (p) => isObj(p) && isNum(p.car) && isNum(p.position) && isNum(p.points) && isOptionalNum(p.earned) && isOptionalNum(p.nitro) && isOptionalNum(p.jumps),
    )
  );
}

/** Deep check of a stored save: anything malformed is rejected so it can never crash the title screen. */
export function isChampionship(value: unknown): value is Championship {
  if (!isObj(value)) return false;
  const c = value;
  if (!Array.isArray(c.players) || c.players.length < 1 || c.players.length > MAX_PLAYERS) return false;
  const humans = c.players.length;
  return (
    c.version === SAVE_VERSION &&
    isNum(c.seed) &&
    isKeyOf(DIFFICULTIES, c.difficulty) &&
    isNum(c.totalRaces) &&
    Number.isInteger(c.totalRaces) &&
    c.totalRaces >= 1 &&
    isNum(c.round) &&
    Number.isInteger(c.round) &&
    c.round >= 0 &&
    c.round <= c.totalRaces &&
    c.players.every(isPlayer) &&
    Array.isArray(c.drivers) &&
    c.drivers.length === FIELD_SIZE - humans &&
    c.drivers.every(isDriver) &&
    Array.isArray(c.points) &&
    c.points.length === FIELD_SIZE &&
    c.points.every(isNum) &&
    Array.isArray(c.history) &&
    c.history.every((r) => isRaceSummary(r, humans))
  );
}

/** A season saved when there was only one player: that player becomes a season of one. */
function upgradeSave(data: unknown): unknown {
  if (!isObj(data) || data.version !== 1 || !isObj(data.player)) return data;
  const { player, totalEarnings, history, ...rest } = data;
  return {
    ...rest,
    version: SAVE_VERSION,
    players: [{ ...player, earnings: isNum(totalEarnings) ? totalEarnings : 0 }],
    history: Array.isArray(history)
      ? history.map((race: unknown) => {
          if (!isObj(race) || !('outcome' in race)) return race;
          const { outcome, ...others } = race;
          return { ...others, outcomes: [outcome] };
        })
      : history,
  };
}

/**
 * Saves from before a weapon existed don't list it: the player just doesn't own that weapon yet. Saves from before the
 * drop key could carry bombs and oil don't say what it carries: mines, as it always did. Saves from before the special
 * wheels and the nitro have neither, and saves from before the turbo jump carry no jumps.
 */
function addNewWeapons(data: unknown): unknown {
  if (!isObj(data) || !Array.isArray(data.players)) return data;
  return {
    ...data,
    players: data.players.map((player: unknown) => {
      if (!isObj(player) || !isObj(player.weapons)) return player;
      const weapons = { ...player.weapons };
      for (const id of WEAPON_ORDER) if (weapons[id] === undefined) weapons[id] = 0;
      return { ...player, weapons, mine: player.mine ?? 'mine', wheels: player.wheels ?? false, nitro: player.nitro ?? 0, jumps: player.jumps ?? 0 };
    }),
  };
}

export function loadChampionship(): Championship | null {
  const data = addNewWeapons(upgradeSave(read<unknown>(SAVE_KEY)));
  if (!isChampionship(data)) return null;
  // Secret driver names work on old saves too.
  for (const player of data.players) applyCheat(player, false);
  return data;
}

export function saveChampionship(champ: Championship): void {
  write(SAVE_KEY, champ);
}

export function clearChampionship(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}

/** One entry per player: a game pad number nobody else uses, or null for the keyboard. */
export function sanitizePads(value: unknown): (number | null)[] {
  const pads: (number | null)[] = Array.from({ length: MAX_PLAYERS }, () => null);
  if (!Array.isArray(value)) return pads;
  const used = new Set<number>();
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const pad: unknown = value[i];
    if (typeof pad !== 'number' || !Number.isInteger(pad) || pad < 0 || pad >= MAX_PADS || used.has(pad)) continue;
    used.add(pad);
    pads[i] = pad;
  }
  return pads;
}

export function loadSettings(): Settings {
  const saved = read<Partial<Settings>>(SETTINGS_KEY) ?? {};
  const settings: Settings = { ...DEFAULT_SETTINGS, ...saved };
  // The saved values come from disk: make sure the newer fields are what the code expects.
  if (settings.menuSong !== 'original' && settings.menuSong !== 'custom') settings.menuSong = 'original';
  if (typeof settings.customSongName !== 'string') settings.customSongName = '';
  if (settings.menuSong === 'custom' && !settings.customSongName) settings.menuSong = 'original';
  settings.keys = sanitizeBindings(saved.keys);
  settings.pads = sanitizePads(saved.pads);
  return settings;
}

export function saveSettings(settings: Settings): void {
  write(SETTINGS_KEY, settings);
}
