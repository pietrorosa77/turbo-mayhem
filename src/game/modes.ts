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
} from './data';

/** The ways to play: a season, one race, or an endless practice session. Only the season is saved. */
export type GameMode = 'championship' | 'race' | 'practice';

export const MODE_ORDER: GameMode[] = ['championship', 'race', 'practice'];

export const MODES: Record<GameMode, { name: string; blurb: string }> = {
  championship: { name: 'Championship', blurb: 'A season of races. Prize money pays for upgrades.' },
  race: { name: 'Single race', blurb: 'One race on a track of your choice. Nothing is saved.' },
  practice: { name: 'Practice', blurb: 'Endless driving with every weapon, to try on the computer cars.' },
};

/** Laps of a single race. 0 lets the track decide how many. */
export const LAP_CHOICES = [0, 2, 3, 5, 8];
/** The cash a player starts a single race with, to spend in the garage. The special wheels cost more than the middle choices. */
export const BUDGET_CHOICES = [0, START_MONEY, 5000, 15000, 30000, INFINITE_MONEY];
/** How many computer cars drive around as targets in practice. */
export const TARGET_CHOICES = [3, 6, 10, 14];

export type ThemeChoice = ThemeId | 'random';
export const THEME_CHOICES: ThemeChoice[] = ['random', ...THEME_ORDER];

/** How strong the computer drivers of a single race are, as the round of a season they stand for. */
const SINGLE_RACE_STRENGTH: Record<Difficulty, number> = { easy: 1, normal: 2, hard: 3 };
const PRACTICE_STRENGTH = 3;

/** What is special about a race that is not part of a championship. */
export interface RaceRules {
  mode: Exclude<GameMode, 'championship'>;
  /** Laps to drive; 0 lets the track decide. */
  laps: number;
  theme: ThemeId;
  /** How strong the computer drivers are, as a round of a season. */
  strength: number;
  /** Set for practice: how many computer cars are on the track and whether they shoot back. */
  practice: { targets: number; fightBack: boolean } | null;
}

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
    rules: { mode: 'race', laps: opts.laps, theme: pickTheme(champ, opts.theme), strength: SINGLE_RACE_STRENGTH[opts.difficulty], practice: null },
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
      practice: { targets, fightBack: opts.fightBack },
    },
  };
}
