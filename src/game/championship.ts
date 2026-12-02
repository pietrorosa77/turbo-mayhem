import { clamp } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import type { AIProfile, CarSetup, WeaponLevels } from './car';
import { mapWeaponLevels } from './car';
import { applyCheat } from './cheats';
import {
  CAR_COLORS,
  CAR_MODEL_ORDER,
  DIFFICULTIES,
  DRIVER_NAMES,
  FASTEST_LAP_BONUS,
  FIELD_SIZE,
  MAX_JUMPS,
  MAX_PLAYERS,
  MAX_NITRO,
  MIN_CONDITION,
  START_MONEY,
  THEME_ORDER,
  pointsFor,
  prizeFor,
  type CarModelId,
  type Difficulty,
  type ThemeId,
  type TrackWidth,
  type UpgradeLevels,
  type WeaponId,
} from './data';
import { Race, type RaceResultEntry } from './race';
import type { RaceRules } from './modes';
import { rivalGarage } from './rivals';
import { conditionOf } from './shop';
import type { Track } from './track';
import { TRACK_SCALE, generateTrack } from './trackgen';

export const SAVE_VERSION = 2;

export interface PlayerProfile {
  name: string;
  modelId: CarModelId;
  color: string;
  money: number;
  /** Everything earned in the season so far. */
  earnings: number;
  upgrades: UpgradeLevels;
  /** Weapon level; 0 means not owned. */
  weapons: WeaponLevels;
  front: WeaponId;
  rear: WeaponId;
  /** What the drop key carries: mines, or bombs or oil slicks instead. */
  mine: WeaponId;
  /** The special all-terrain wheels, which never lose their grip off the road. Bought once. */
  wheels: boolean;
  /** Canisters of nitro in the boot, 0 to MAX_NITRO. */
  nitro: number;
  /** Turbo jumps in the boot, 0 to MAX_JUMPS. */
  jumps: number;
  /**
   * How much of its full armor the car has between races, from 0 to 1: its condition. Only a hardcore championship
   * (`Championship.hardcore`) keeps damage from one race to the next; everywhere else this is missing and the car is as good
   * as new every time.
   */
  condition?: number;
}

export interface DriverProfile {
  slot: number;
  name: string;
  modelId: CarModelId;
  color: string;
  number: number;
  skill: number;
  aggression: number;
  laneBias: number;
}

export interface RaceOutcome {
  position: number;
  points: number;
  prize: number;
  cash: number;
  fastestBonus: number;
  total: number;
  kills: number;
  finished: boolean;
  /** The car's condition at the end of the race, as a share of its full armor (hardcore championships only). */
  condition?: number;
}

/** What the race recorded of one car, for the standings and for the computer drivers' wallets (see `rivals.ts`). */
export interface CarResult {
  car: number;
  position: number;
  points: number;
  /** Prize money, cash collected and the fastest-lap bonus together. Seasons saved before the computer drivers had wallets do not say. */
  earned?: number;
  /** Nitro canisters and turbo jumps left at the end of the race. */
  nitro?: number;
  jumps?: number;
}

export interface RaceSummary {
  round: number;
  trackName: string;
  theme: ThemeId;
  laps: number;
  positions: CarResult[];
  /** What each human earned, in player order. */
  outcomes: RaceOutcome[];
}

/**
 * A season. The humans take the first places of the field (car 0 is the first player), the computer drivers the rest,
 * so there are always FIELD_SIZE cars however many people play.
 */
export interface Championship {
  version: number;
  seed: number;
  difficulty: Difficulty;
  totalRaces: number;
  /** Index of the next race to run. Equals totalRaces once the season is over. */
  round: number;
  players: PlayerProfile[];
  drivers: DriverProfile[];
  points: number[];
  history: RaceSummary[];
  /** The car's condition lasts from race to race and repairs cost money (see `PlayerProfile.condition`). Missing in every other kind of season. */
  hardcore?: boolean;
}

export interface PlayerOptions {
  name: string;
  modelId: CarModelId;
  color: string;
}

export interface NewChampionshipOptions {
  /** One to MAX_PLAYERS people sharing the screen. */
  players: PlayerOptions[];
  difficulty: Difficulty;
  totalRaces: number;
  seed?: number;
  /** A hardcore season: armor lasts from race to race and repairs cost money. */
  hardcore?: boolean;
}

/** Names that two players picked alike get a number, so the results always say who is who. */
function distinctNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw, i) => {
    const base = raw.trim() || (names.length === 1 ? 'Player' : `Player ${i + 1}`);
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

export function createChampionship(opts: NewChampionshipOptions): Championship {
  const seed = opts.seed ?? Math.floor(Math.random() * 0xffffffff);
  const rng = new Rng(hashInts(seed, 0xc4a3));
  const picked = opts.players.slice(0, MAX_PLAYERS);
  if (!picked.length) throw new Error('A championship needs at least one player');
  const humans = picked.length;
  const rivals = FIELD_SIZE - humans;
  const names = rng.shuffle([...DRIVER_NAMES]).slice(0, rivals);
  const taken = new Set(picked.map((p) => p.color));
  const colors = rng.shuffle(CAR_COLORS.filter((c) => !taken.has(c)));
  // Every season gets about the same spread of car models and the same spread of driver skill, only the pairing is
  // shuffled. Which models are doubled, or left out when there are fewer rivals than models, changes from season to season.
  const firstModel = rng.int(0, CAR_MODEL_ORDER.length - 1);
  const models = rng.shuffle(Array.from({ length: rivals }, (_, i) => CAR_MODEL_ORDER[(firstModel + i) % CAR_MODEL_ORDER.length]!));
  const skills = rng.shuffle(Array.from({ length: rivals }, (_, i) => 0.78 + 0.22 * (i / Math.max(1, rivals - 1))));
  const drivers: DriverProfile[] = names.map((name, i) => ({
    slot: humans + i,
    name,
    modelId: models[i]!,
    color: colors[i % colors.length]!,
    number: humans + i + 1,
    skill: skills[i]!,
    aggression: rng.range(0.3, 1),
    laneBias: rng.range(-0.7, 0.7),
  }));

  const playerNames = distinctNames(picked.map((p) => p.name));
  const players: PlayerProfile[] = picked.map((p, i) => ({
    name: playerNames[i]!,
    modelId: p.modelId,
    color: p.color,
    money: START_MONEY,
    earnings: 0,
    upgrades: { engine: 0, tires: 0, armor: 0 },
    weapons: mapWeaponLevels((id) => (id === 'gun' || id === 'mine' ? 1 : 0)),
    front: 'gun',
    rear: 'gun',
    mine: 'mine',
    wheels: false,
    nitro: 0,
    jumps: 0,
  }));
  for (const player of players) applyCheat(player, true);

  return {
    version: SAVE_VERSION,
    seed,
    difficulty: opts.difficulty,
    totalRaces: opts.totalRaces,
    round: 0,
    players,
    drivers,
    points: new Array<number>(FIELD_SIZE).fill(0),
    history: [],
    ...(opts.hardcore ? { hardcore: true } : {}),
  };
}

export function championshipOver(champ: Championship): boolean {
  return champ.round >= champ.totalRaces;
}

/* ------------------------------------------------------------------- rounds */

function themeOrder(champ: Championship): ThemeId[] {
  return new Rng(hashInts(champ.seed, 0x7e)).shuffle([...THEME_ORDER]);
}

export function roundTheme(champ: Championship, round: number): ThemeId {
  const order = themeOrder(champ);
  return order[round % order.length]!;
}

export function roundSeed(champ: Championship, round: number): number {
  return hashInts(champ.seed, round, 0x7aac);
}

export function buildTrack(champ: Championship, round: number = champ.round, theme: ThemeId = roundTheme(champ, round), width: TrackWidth = 'normal'): Track {
  return generateTrack({ seed: roundSeed(champ, round), theme, width });
}

/** Aim for races of a similar duration regardless of how long the lap is. */
export function lapsFor(track: Track): number {
  return clamp(Math.round((40000 * TRACK_SCALE) / track.length), 3, 5);
}

/** Laps of a practice session, which only ends when the players quit. */
const ENDLESS_LAPS = 9999;

/** How many laps a race has: the track decides in a championship, the rules may say otherwise elsewhere. */
export function raceLaps(track: Track, rules: RaceRules | null = null): number {
  if (rules?.practice) return ENDLESS_LAPS;
  return rules && rules.laps > 0 ? rules.laps : lapsFor(track);
}

/* ------------------------------------------------------------------ setups */

const PLAYER_AUTOPILOT: AIProfile = { skill: 0.9, aggression: 0.5, laneBias: 0, speedMul: 0.99 };

/** The car of the player at `index` (0 is the first player). `damaged` starts it with the armor it has left from the last race. */
export function playerSetup(champ: Championship, index = 0, damaged = false): CarSetup {
  const p = champ.players[index]!;
  return {
    index,
    name: p.name,
    color: p.color,
    number: index + 1,
    modelId: p.modelId,
    upgrades: { ...p.upgrades },
    front: p.front,
    rear: p.rear,
    mine: p.mine,
    levels: mapWeaponLevels((id) => Math.max(1, p.weapons[id])),
    wheels: p.wheels,
    nitro: p.nitro,
    jumps: p.jumps,
    ...(damaged ? { condition: conditionOf(p) } : {}),
    human: true,
    ai: PLAYER_AUTOPILOT,
  };
}

/**
 * The car of a computer driver at the start of `round`: what it has bought with the money it has won so far, in the same
 * garage as the players (see `rivals.ts`). Practice targets carry no special equipment.
 */
export function opponentSetup(champ: Championship, driver: DriverProfile, round: number = champ.round, practice = false): CarSetup {
  const diff = DIFFICULTIES[champ.difficulty];
  const garage = rivalGarage(champ, driver, round, !practice);
  return {
    index: driver.slot,
    name: driver.name,
    color: driver.color,
    number: driver.number,
    modelId: driver.modelId,
    upgrades: { ...garage.upgrades },
    front: garage.front,
    rear: garage.rear,
    mine: garage.mine,
    levels: mapWeaponLevels((id) => Math.max(1, garage.weapons[id])),
    wheels: garage.wheels,
    nitro: garage.nitro,
    jumps: garage.jumps,
    human: false,
    ai: {
      skill: driver.skill,
      aggression: clamp(driver.aggression * diff.aggression, 0.1, 1),
      laneBias: driver.laneBias,
      speedMul: 0.9 + 0.1 * driver.skill,
    },
  };
}

/** Pole to back, shuffled every round so a bad result never locks a player into the back of the pack. `cars` is how many are racing. */
export function gridOrder(champ: Championship, cars: number = FIELD_SIZE): number[] {
  const indices = Array.from({ length: cars }, (_, i) => i);
  return new Rng(hashInts(champ.seed, champ.round, 0x9e1d)).shuffle(indices);
}

export interface RaceOptions {
  /** Computer drivers only, for the race behind the menus. */
  attract?: boolean;
  assist?: boolean;
  /** Set for a single race or a practice session; a race of a championship has none. */
  rules?: RaceRules | null;
  /** Boost strips and ramps on the straights (on unless this says otherwise). */
  pads?: boolean;
  /** Armor that lasts from race to race in a hardcore championship (on unless this says otherwise: the kill switch of the option). */
  damage?: boolean;
  /** Mystery crates, and patches of mud and ice, on the road (off unless asked for: the app asks, and `?off=mystery` / `?off=hazards` keep them out). */
  mystery?: boolean;
  hazards?: boolean;
}

export function createRace(champ: Championship, track: Track, opts: RaceOptions = {}): Race {
  const rules = opts.rules ?? null;
  const practice = rules?.practice ?? null;
  // Only a race of a hardcore championship starts the cars as the last race left them.
  const damaged = champ.hardcore === true && !rules && !opts.attract && (opts.damage ?? true);
  const players = champ.players.map((_, i) => playerSetup(champ, i, damaged));
  if (opts.attract) for (const p of players) p.human = false;
  // A single race or a practice session may have fewer cars than the grid has places: the people come first, then as many
  // computer drivers as it takes (none at all in a race between people only).
  const cars = rules ? clamp(Math.round(rules.cars), players.length, FIELD_SIZE) : FIELD_SIZE;
  const drivers = champ.drivers.slice(0, cars - players.length);
  const strength = rules?.strength ?? champ.round;
  const setups: CarSetup[] = [...players, ...drivers.map((d) => opponentSetup(champ, d, strength, practice !== null))];
  // In practice the targets start in front and the players at the back, with the whole pack to chase.
  const grid = practice ? [...drivers.map((d) => d.slot), ...players.map((_, i) => i).reverse()] : gridOrder(champ, cars);
  return new Race({
    track,
    laps: raceLaps(track, rules),
    setups,
    grid,
    seed: roundSeed(champ, champ.round),
    difficulty: champ.difficulty,
    assist: opts.assist ?? false,
    practice: practice ? { fightBack: practice.fightBack } : undefined,
    wrecksOut: rules?.mode === 'race' && rules.wrecks === 'out',
    pads: opts.pads ?? true,
    mystery: (opts.mystery ?? false) && !opts.attract,
    hazards: (opts.hazards ?? false) && !opts.attract,
  });
}

/* --------------------------------------------------------------------- shop */

// The garage lives in `shop.ts`, so that the computer drivers can shop by the same rules (see `rivals.ts`).
export {
  buyCar,
  buyJump,
  buyNitro,
  buyOrUpgradeWeapon,
  buyRepair,
  buyUpgrade,
  buyWheels,
  canMount,
  carOffer,
  conditionOf,
  equipWeapon,
  jumpOffer,
  nitroOffer,
  repairOffer,
  upgradeCost,
  weaponOffer,
  wheelsOffer,
  type CarOffer,
  type JumpOffer,
  type NitroOffer,
  type RepairOffer,
  type WeaponOffer,
  type WheelsOffer,
} from './shop';

/* ------------------------------------------------------------------ results */

/**
 * Scores a finished race: points for everybody, prize money for each human. Returns what each human earned. In a hardcore
 * championship the armor the cars have left is kept for the next race (`keepDamage` is the kill switch of that option).
 */
export function recordRace(champ: Championship, results: RaceResultEntry[], track: Track, laps: number, keepDamage = true): RaceOutcome[] {
  const round = champ.round;
  const hardcore = champ.hardcore === true && keepDamage;
  for (const r of results) champ.points[r.car] = (champ.points[r.car] ?? 0) + pointsFor(r.position);

  const outcomes = champ.players.map((player, index) => {
    const mine = results.find((r) => r.car === index)!;
    const prize = prizeFor(mine.position, round);
    const fastestBonus = mine.fastestLap ? FASTEST_LAP_BONUS : 0;
    const outcome: RaceOutcome = {
      position: mine.position,
      points: pointsFor(mine.position),
      prize,
      cash: mine.cash,
      fastestBonus,
      total: prize + mine.cash + fastestBonus,
      kills: mine.kills,
      finished: mine.finished,
    };
    player.money += outcome.total;
    player.earnings += outcome.total;
    // What is left in the boot carries over to the next race.
    player.nitro = clamp(Math.floor(mine.nitroLeft), 0, MAX_NITRO);
    player.jumps = clamp(Math.floor(mine.jumpsLeft), 0, MAX_JUMPS);
    // In a hardcore season so does the damage, down to what the mechanics can always get going again.
    if (hardcore) {
      player.condition = clamp(mine.conditionLeft ?? 1, MIN_CONDITION, 1);
      outcome.condition = player.condition;
    }
    // The secret names keep the boot full as well.
    applyCheat(player, false);
    return outcome;
  });
  champ.history.push({
    round,
    trackName: track.name,
    theme: track.theme,
    laps,
    positions: results.map((r) => ({
      car: r.car,
      position: r.position,
      points: pointsFor(r.position),
      earned: prizeFor(r.position, round) + r.cash + (r.fastestLap ? FASTEST_LAP_BONUS : 0),
      nitro: r.nitroLeft,
      jumps: r.jumpsLeft,
    })),
    outcomes,
  });
  champ.round += 1;
  return outcomes;
}

export interface StandingRow {
  car: number;
  name: string;
  color: string;
  modelId: CarModelId;
  points: number;
  wins: number;
  /** True for every human. */
  isPlayer: boolean;
  /** Which player (0 is the first) or -1 for a computer driver. */
  player: number;
}

export function driverInfo(champ: Championship, car: number): { name: string; color: string; modelId: CarModelId } {
  const human = champ.players[car];
  if (human) return { name: human.name, color: human.color, modelId: human.modelId };
  const d = champ.drivers[car - champ.players.length]!;
  return { name: d.name, color: d.color, modelId: d.modelId };
}

export function standings(champ: Championship): StandingRow[] {
  const rows: StandingRow[] = [];
  for (let car = 0; car < FIELD_SIZE; car++) {
    const info = driverInfo(champ, car);
    const wins = champ.history.filter((h) => h.positions.some((p) => p.car === car && p.position === 1)).length;
    const isPlayer = car < champ.players.length;
    rows.push({ car, ...info, points: champ.points[car] ?? 0, wins, isPlayer, player: isPlayer ? car : -1 });
  }
  rows.sort((a, b) => b.points - a.points || b.wins - a.wins || a.car - b.car);
  return rows;
}
