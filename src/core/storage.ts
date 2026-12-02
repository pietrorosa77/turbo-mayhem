import { sanitizeStats, type CareerStats } from '../game/career';
import { SAVE_VERSION, type Championship } from '../game/championship';
import { applyCheat, cheatFor } from '../game/cheats';
import {
  CAR_COLORS,
  CAR_MODELS,
  DIFFICULTIES,
  FIELD_SIZE,
  MAX_JUMPS,
  MAX_NITRO,
  MAX_PLAYERS,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  SEASON_LENGTHS,
  THEMES,
  UPGRADE_ORDER,
  WEAPONS,
  WEAPON_ORDER,
  isTrackWidth,
  type CarModelId,
  type Difficulty,
  type TrackWidth,
  type WeaponId,
} from '../game/data';
import { BUDGET_CHOICES, LAP_CHOICES, MIN_CARS, TARGET_CHOICES, THEME_CHOICES, WRECK_RULES, type ThemeChoice, type WreckRule } from '../game/modes';
import { defaultBindings, sanitizeBindings, type KeyBindings } from './keymap';
import { DEFAULT_STEER_LEVEL, steerLevel, type SteerLevel, type TouchSetting } from './touch';

const SAVE_KEY = 'turbo-mayhem-save';
/**
 * How many seasons can be kept at once. Slot 1 is the save the game always had: its key and its backup's are unchanged, so
 * a season saved before there were slots is simply in the first. The others have their number after the same name.
 */
export const SLOT_COUNT = 3;
const slotKey = (slot: number): string => (slot <= 1 ? SAVE_KEY : `${SAVE_KEY}-${slot}`);
/** The save before the latest one: what the game falls back on if the latest is ever found damaged. */
const backupKey = (slot: number): string => `${slotKey(slot)}.prev`;
/** A slot number that is not one of the slots is turned into the first, for a caller that takes it from a screen; the storage itself refuses such a number. */
export const clampSlot = (slot: number): number => (Number.isInteger(slot) && slot >= 1 && slot <= SLOT_COUNT ? slot : 1);
/** Whether `slot` is one of the slots. The storage never guesses at a number that is not: it reads, writes and deletes nothing. */
const isSlot = (slot: number): boolean => Number.isInteger(slot) && slot >= 1 && slot <= SLOT_COUNT;
const STATS_KEY = 'turbo-mayhem-stats';
const SETTINGS_KEY = 'turbo-mayhem-settings';
const SETUP_KEY = 'turbo-mayhem-setup';

/** The longest driver name the setup screen takes. */
export const NAME_MAX = 14;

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
  /** Whether game pads vibrate when the car is hit, wrecked or lights the nitro. */
  rumble: boolean;
  /** Night mode: races are run in the dark, by headlights and street lamps. Only how a race looks: nothing in it changes. */
  night: boolean;
  /** Touch controls: on a screen whose main pointer is a finger (`auto`), always, or never. */
  touch: TouchSetting;
  /** How far the car turns for a slide of the thumb on the steering bar, from 1 (gentle) to 5 (quick); only touch controls use it. */
  touchSteer: SteerLevel;
  /** How wide the roads of the races to come are: the usual (narrow for a car this fast) or wider, with more room for a mistake. */
  trackWidth: TrackWidth;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  music: true,
  aids: true,
  menuSong: 'original',
  customSongName: '',
  keys: defaultBindings(),
  pads: Array.from({ length: MAX_PLAYERS }, () => null),
  rumble: true,
  night: false,
  touch: 'auto',
  touchSteer: DEFAULT_STEER_LEVEL,
  trackWidth: 'normal',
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
    isLevel(p.jumps, MAX_JUMPS) &&
    // Only a hardcore season has any: how much of its armor the car has, between none and all of it.
    (p.condition === undefined || (isNum(p.condition) && p.condition >= 0 && p.condition <= 1))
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
  return isObj(o) && OUTCOME_FIELDS.every((k) => isNum(o[k])) && isOptionalNum(o.condition);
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
    (c.hardcore === undefined || typeof c.hardcore === 'boolean') &&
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

/** The season saved under `key`, upgraded from older versions of the game, or null when there is none or it is not one. */
function readSave(key: string): Championship | null {
  const data = addNewWeapons(upgradeSave(read<unknown>(key)));
  return isChampionship(data) ? data : null;
}

function isStored(key: string): boolean {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

export function loadChampionship(slot = 1): Championship | null {
  if (!isSlot(slot)) return null;
  // A save that is there but damaged (by a bug, say) gives way to the one before it; a save that is not there stays gone.
  const data = readSave(slotKey(slot)) ?? (isStored(slotKey(slot)) ? readSave(backupKey(slot)) : null);
  if (!data) return null;
  // Secret driver names work on old saves too.
  for (const player of data.players) applyCheat(player, false);
  return data;
}

/** What every slot holds, first to last: a season, or null for an empty one. */
export function loadSlots(): (Championship | null)[] {
  return Array.from({ length: SLOT_COUNT }, (_, i) => loadChampionship(i + 1));
}

export function saveChampionship(champ: Championship, slot = 1): void {
  if (!isSlot(slot)) return;
  // The save being replaced becomes the backup, but only if it is a good one: a damaged save must not push out a good backup.
  try {
    const current = localStorage.getItem(slotKey(slot));
    if (current !== null && readSave(slotKey(slot))) localStorage.setItem(backupKey(slot), current);
  } catch {
    // The game saves without a backup rather than not at all.
  }
  write(slotKey(slot), champ);
}

/** Empties a slot, with its backup: the player asked for the season to be gone. */
export function clearChampionship(slot = 1): void {
  if (!isSlot(slot)) return;
  try {
    localStorage.removeItem(slotKey(slot));
    localStorage.removeItem(backupKey(slot));
  } catch {
    // ignore
  }
}

/** The career statistics and trophies, always something the game can show: a missing or damaged record is an empty career. */
export function loadStats(): CareerStats {
  return sanitizeStats(read<unknown>(STATS_KEY));
}

export function saveStats(stats: CareerStats): void {
  write(STATS_KEY, stats);
}

export function clearStats(): void {
  try {
    localStorage.removeItem(STATS_KEY);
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
  if (typeof settings.rumble !== 'boolean') settings.rumble = true;
  if (typeof settings.night !== 'boolean') settings.night = false;
  if (settings.touch !== 'auto' && settings.touch !== 'on' && settings.touch !== 'off') settings.touch = 'auto';
  settings.touchSteer = steerLevel(settings.touchSteer);
  if (!isTrackWidth(settings.trackWidth)) settings.trackWidth = 'normal';
  return settings;
}

export function saveSettings(settings: Settings): void {
  write(SETTINGS_KEY, settings);
}

/* -------------------------------------------------------------- the setup */

/** What a person picked on the setup screen: their car, its colour and their name. */
export interface DriverPick {
  /** Empty when there is no name to keep (the setup then offers its usual one). */
  name: string;
  modelId: CarModelId;
  color: string;
}

/**
 * What the setup screen offered last time, so that the next game starts from the same choices instead of the same
 * defaults. Every field may be missing; the setup uses its usual choice for those.
 */
export interface SetupMemory {
  /** One entry per player, null where there is nothing to keep. */
  drivers: (DriverPick | null)[];
  difficulty?: Difficulty;
  totalRaces?: number;
  laps?: number;
  theme?: ThemeChoice;
  budget?: number;
  /** How many cars a single race has, the players included. */
  cars?: number;
  wrecks?: WreckRule;
  targets?: number;
  fightBack?: boolean;
}

/**
 * Makes whatever was read from disk (or is about to be written) into something the setup can use: each choice is kept
 * only if it still is one of the choices on offer, so a changed list of cars or options never breaks the screen. The
 * secret driver names are not remembered: they would turn on a cheat for every game that follows.
 */
export function sanitizeSetup(value: unknown): SetupMemory {
  const memory: SetupMemory = { drivers: [] };
  if (!isObj(value)) return memory;
  if (Array.isArray(value.drivers)) {
    for (const d of value.drivers.slice(0, MAX_PLAYERS) as unknown[]) {
      if (!isObj(d) || !isKeyOf(CAR_MODELS, d.modelId) || !isStr(d.color) || !CAR_COLORS.includes(d.color)) {
        memory.drivers.push(null);
        continue;
      }
      const name = isStr(d.name) ? d.name.trim().slice(0, NAME_MAX) : '';
      memory.drivers.push({ name: cheatFor(name) ? '' : name, modelId: d.modelId as CarModelId, color: d.color });
    }
  }
  if (isKeyOf(DIFFICULTIES, value.difficulty)) memory.difficulty = value.difficulty as Difficulty;
  if (isNum(value.totalRaces) && SEASON_LENGTHS.includes(value.totalRaces)) memory.totalRaces = value.totalRaces;
  if (isNum(value.laps) && LAP_CHOICES.includes(value.laps)) memory.laps = value.laps;
  if (isStr(value.theme) && (THEME_CHOICES as string[]).includes(value.theme)) memory.theme = value.theme as ThemeChoice;
  if (isNum(value.budget) && BUDGET_CHOICES.includes(value.budget)) memory.budget = value.budget;
  if (isNum(value.cars) && Number.isInteger(value.cars) && value.cars >= MIN_CARS && value.cars <= FIELD_SIZE) memory.cars = value.cars;
  if (isStr(value.wrecks) && (WRECK_RULES as string[]).includes(value.wrecks)) memory.wrecks = value.wrecks as WreckRule;
  if (isNum(value.targets) && TARGET_CHOICES.includes(value.targets)) memory.targets = value.targets;
  if (typeof value.fightBack === 'boolean') memory.fightBack = value.fightBack;
  return memory;
}

export function loadSetup(): SetupMemory {
  return sanitizeSetup(read<unknown>(SETUP_KEY));
}

export function saveSetup(memory: SetupMemory): void {
  write(SETUP_KEY, sanitizeSetup(memory));
}
