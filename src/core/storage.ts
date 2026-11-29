import { SAVE_VERSION, type Championship } from '../game/championship';
import { applyCheat } from '../game/cheats';
import {
  CAR_MODELS,
  DIFFICULTIES,
  FIELD_SIZE,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  THEMES,
  UPGRADE_ORDER,
  WEAPONS,
  WEAPON_ORDER,
} from '../game/data';
import { defaultBindings, sanitizeBindings, type KeyBindings } from './keymap';

const SAVE_KEY = 'turbo-mayhem-save';
const SETTINGS_KEY = 'turbo-mayhem-settings';

export interface Settings {
  sound: boolean;
  music: boolean;
  /** Driving aids: brake automatically before corners that would be taken too fast. */
  aids: boolean;
  /** Which tune plays in the menus. "custom" is an audio file the player picked on their own computer. */
  menuSong: 'original' | 'custom';
  /** Name of that file (the file itself lives in IndexedDB), empty when there is none. */
  customSongName: string;
  /** The keys chosen for each action. */
  keys: KeyBindings;
}

export const DEFAULT_SETTINGS: Settings = { sound: true, music: true, aids: true, menuSong: 'original', customSongName: '', keys: defaultBindings() };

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
    isKeyOf(CAR_MODELS, p.modelId) &&
    UPGRADE_ORDER.every((id) => isLevel(upgrades[id], MAX_UPGRADE_LEVEL)) &&
    WEAPON_ORDER.every((id) => isLevel(weapons[id], MAX_WEAPON_LEVEL)) &&
    isKeyOf(WEAPONS, p.front) &&
    isKeyOf(WEAPONS, p.rear)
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

function isRaceSummary(r: unknown): boolean {
  if (!isObj(r) || !isObj(r.outcome) || !Array.isArray(r.positions)) return false;
  const outcome = r.outcome;
  return (
    isNum(r.round) &&
    isNum(r.laps) &&
    isStr(r.trackName) &&
    isKeyOf(THEMES, r.theme) &&
    OUTCOME_FIELDS.every((k) => isNum(outcome[k])) &&
    r.positions.every((p) => isObj(p) && isNum(p.car) && isNum(p.position) && isNum(p.points))
  );
}

/** Deep check of a stored save: anything malformed is rejected so it can never crash the title screen. */
export function isChampionship(value: unknown): value is Championship {
  if (!isObj(value)) return false;
  const c = value;
  return (
    c.version === SAVE_VERSION &&
    isNum(c.seed) &&
    isNum(c.totalEarnings) &&
    isKeyOf(DIFFICULTIES, c.difficulty) &&
    isNum(c.totalRaces) &&
    Number.isInteger(c.totalRaces) &&
    c.totalRaces >= 1 &&
    isNum(c.round) &&
    Number.isInteger(c.round) &&
    c.round >= 0 &&
    c.round <= c.totalRaces &&
    isPlayer(c.player) &&
    Array.isArray(c.drivers) &&
    c.drivers.length === FIELD_SIZE - 1 &&
    c.drivers.every(isDriver) &&
    Array.isArray(c.points) &&
    c.points.length === FIELD_SIZE &&
    c.points.every(isNum) &&
    Array.isArray(c.history) &&
    c.history.every(isRaceSummary)
  );
}

export function loadChampionship(): Championship | null {
  const data = read<unknown>(SAVE_KEY);
  if (!isChampionship(data)) return null;
  // Secret driver names work on old saves too.
  applyCheat(data.player, false);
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

export function loadSettings(): Settings {
  const saved = read<Partial<Settings>>(SETTINGS_KEY) ?? {};
  const settings: Settings = { ...DEFAULT_SETTINGS, ...saved };
  // The saved values come from disk: make sure the newer fields are what the code expects.
  if (settings.menuSong !== 'original' && settings.menuSong !== 'custom') settings.menuSong = 'original';
  if (typeof settings.customSongName !== 'string') settings.customSongName = '';
  if (settings.menuSong === 'custom' && !settings.customSongName) settings.menuSong = 'original';
  settings.keys = sanitizeBindings(saved.keys);
  return settings;
}

export function saveSettings(settings: Settings): void {
  write(SETTINGS_KEY, settings);
}
