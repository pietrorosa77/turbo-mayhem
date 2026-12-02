import { Rng, hashInts } from '../core/rng';
import { applyCheat } from './cheats';
import { createChampionship, type Championship, type PlayerOptions } from './championship';
import {
  FIELD_SIZE,
  INFINITE_MONEY,
  MAX_JUMPS,
  MAX_NITRO,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  START_MONEY,
  THEME_ORDER,
  UPGRADE_ORDER,
  WEAPON_ORDER,
  type Difficulty,
  type ThemeId,
  type TrackWidth,
} from './data';

/** The ways to play: a season, one race, or an endless practice session. Only the season is saved. */
export type GameMode = 'championship' | 'race' | 'practice';

export const MODE_ORDER: GameMode[] = ['championship', 'race', 'practice'];

export const MODES: Record<GameMode, { name: string; blurb: string }> = {
  championship: { name: 'Championship', blurb: 'A season of races. Prize money pays for upgrades.' },
  race: { name: 'Single race', blurb: 'One race on a track of your choice, with as many cars as you like. Nothing is saved.' },
  practice: { name: 'Practice', blurb: 'Endless driving with every weapon, to try on the computer cars.' },
};

/** Laps of a single race. 0 lets the track decide how many. */
export const LAP_CHOICES = [0, 2, 3, 5, 8];
/** The cash a player starts a single race with, to spend in the garage. The special wheels cost more than the middle choices. */
export const BUDGET_CHOICES = [0, START_MONEY, 5000, 15000, 30000, INFINITE_MONEY];
/** How many computer cars drive around as targets in practice. */
export const TARGET_CHOICES = [3, 6, 10, 14];

/** A race needs at least two cars: a person and an opponent, or two people. */
export const MIN_CARS = 2;

/** The fewest cars a field can have when `players` people share the screen: they all need one, and there are always two. */
export const minCars = (players: number): number => Math.max(MIN_CARS, players);

/** Puts a number of cars in the range the grid allows for that many people: from `minCars` to the whole grid. */
export function clampCars(cars: number, players: number): number {
  const wanted = Number.isFinite(cars) ? Math.round(cars) : FIELD_SIZE;
  return Math.max(minCars(players), Math.min(FIELD_SIZE, wanted));
}

/** One step through the numbers of cars the setup offers, wrapping from the whole grid round to the fewest. */
export function stepCars(cars: number, dir: number, players: number): number {
  const lowest = minCars(players);
  const choices = FIELD_SIZE - lowest + 1;
  return lowest + ((((clampCars(cars, players) - lowest + dir) % choices) + choices) % choices);
}

/**
 * The number of cars after the number of people changed. A field with nobody but people in it stays that way (it grows
 * and shrinks with them); any other keeps its size, or as many cars as the people need.
 */
export function carsAfterPlayersChange(cars: number, before: number, after: number): number {
  return clampCars(cars <= before ? after : cars, after);
}

export type ThemeChoice = ThemeId | 'random';
export const THEME_CHOICES: ThemeChoice[] = ['random', ...THEME_ORDER];

/** What happens to a car that is wrecked in a single race: it comes back after a moment, or it is out of the race for good. */
export type WreckRule = 'respawn' | 'out';
export const WRECK_RULES: WreckRule[] = ['respawn', 'out'];

/** How strong the computer drivers of a single race are, as the round of a season they stand for. */
const SINGLE_RACE_STRENGTH: Record<Difficulty, number> = { easy: 1, normal: 2, hard: 3 };
const PRACTICE_STRENGTH = 3;

/** What is special about a race that is not part of a championship. */
export interface RaceRules {
  mode: Exclude<GameMode, 'championship'>;
  /** Laps to drive; 0 lets the track decide. */
  laps: number;
  theme: ThemeId;
  /** How wide the road is; without it the road is as wide as the setting says. A track code brings its own. */
  width?: TrackWidth;
  /** How strong the computer drivers are, as a round of a season. */
  strength: number;
  /** How many cars are on the grid: the people take the first places and computer drivers fill the rest. */
  cars: number;
  /** Whether a wrecked car comes back (always in practice) or is out for good. */
  wrecks: WreckRule;
  /** Set for practice: how many computer cars are on the track and whether they shoot back. */
  practice: { targets: number; fightBack: boolean } | null;
}

/** Whether a single race has nothing but people in it, with two or more of them: a death race. */
export const isDeathRace = (rules: Pick<RaceRules, 'mode' | 'cars'> | null, players: number): boolean =>
  rules?.mode === 'race' && players >= 2 && rules.cars <= players;

/** A game that is not a season: the people playing hold their cars in a throwaway championship. */
export interface Session {
  champ: Championship;
  rules: RaceRules;
}

export interface SingleRaceOptions {
  players: PlayerOptions[];
  difficulty: Difficulty;
  laps: number;
  theme: ThemeChoice;
  /** Cash each player has in the garage before the race. */
  budget: number;
  /** How many cars race, the people included: two to the whole grid. As many as there are people leaves no computer drivers at all. */
  cars?: number;
  /** Whether a wrecked car comes back after a moment (the usual) or is out of the race for good. */
  wrecks?: WreckRule;
  /** The width of the road: the one the setting asks for when it is left out. */
  width?: TrackWidth;
  seed?: number;
}

export interface PracticeOptions {
  players: PlayerOptions[];
  theme: ThemeChoice;
  targets: number;
  fightBack: boolean;
  seed?: number;
}

function pickTheme(champ: Championship, choice: ThemeChoice): ThemeId {
  return choice === 'random' ? new Rng(hashInts(champ.seed, 0x7e3a)).pick(THEME_ORDER) : choice;
}

export function createSingleRace(opts: SingleRaceOptions): Session {
  const champ = createChampionship({ players: opts.players, difficulty: opts.difficulty, totalRaces: 1, seed: opts.seed });
  for (const player of champ.players) {
    player.money = opts.budget;
    // The secret names still work: unlimited money, or a fully upgraded car.
    applyCheat(player, true);
  }
  return {
    champ,
    rules: {
      mode: 'race',
      laps: opts.laps,
      theme: pickTheme(champ, opts.theme),
      ...(opts.width ? { width: opts.width } : {}),
      strength: SINGLE_RACE_STRENGTH[opts.difficulty],
      cars: clampCars(opts.cars ?? FIELD_SIZE, champ.players.length),
      wrecks: opts.wrecks === 'out' ? 'out' : 'respawn',
      practice: null,
    },
  };
}

export function createPractice(opts: PracticeOptions): Session {
  const champ = createChampionship({ players: opts.players, difficulty: 'normal', totalRaces: 1, seed: opts.seed });
  // Nothing to buy: every car is fully upgraded and every weapon owned at its top level, with special wheels and nitro to spare.
  for (const player of champ.players) {
    for (const id of UPGRADE_ORDER) player.upgrades[id] = MAX_UPGRADE_LEVEL;
    for (const id of WEAPON_ORDER) player.weapons[id] = MAX_WEAPON_LEVEL;
    player.wheels = true;
    player.nitro = MAX_NITRO;
    player.jumps = MAX_JUMPS;
    player.front = 'missile';
    player.rear = 'bomb';
    player.money = 0;
  }
  const targets = Math.max(1, Math.min(Math.round(opts.targets), FIELD_SIZE - champ.players.length));
  return {
    champ,
    rules: {
      mode: 'practice',
      laps: 0,
      theme: pickTheme(champ, opts.theme),
      strength: PRACTICE_STRENGTH,
      cars: champ.players.length + targets,
      wrecks: 'respawn',
      practice: { targets, fightBack: opts.fightBack },
    },
  };
}
