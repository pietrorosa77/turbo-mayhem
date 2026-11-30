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
  MAX_PLAYERS,
  MAX_NITRO,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  NITRO_PRICE,
  START_MONEY,
  THEME_ORDER,
  UPGRADES,
  WEAPONS,
  WHEELS_PRICE,
  pointsFor,
  prizeFor,
  type CarModelId,
  type Difficulty,
  type SlotId,
  type ThemeId,
  type UpgradeId,
  type UpgradeLevels,
  type WeaponId,
} from './data';
import { Race, type RaceResultEntry } from './race';
import type { RaceRules } from './modes';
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
}

export interface RaceSummary {
  round: number;
  trackName: string;
  theme: ThemeId;
  laps: number;
  positions: { car: number; position: number; points: number }[];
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

export function buildTrack(champ: Championship, round: number = champ.round, theme: ThemeId = roundTheme(champ, round)): Track {
  return generateTrack({ seed: roundSeed(champ, round), theme });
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

/** The car of the player at `index` (0 is the first player). */
export function playerSetup(champ: Championship, index = 0): CarSetup {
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
    human: true,
    ai: PLAYER_AUTOPILOT,
  };
}

/** How strong the computer opponents are at the start of a given round (0-5 upgrade levels). */
export function opponentLevel(champ: Championship, driver: DriverProfile, round: number = champ.round): number {
  const diff = DIFFICULTIES[champ.difficulty];
  return clamp(diff.aiLevelBase + diff.aiLevelPerRound * round + (driver.skill - 0.9) * 5, 0, MAX_UPGRADE_LEVEL);
}

export function opponentSetup(champ: Championship, driver: DriverProfile, round: number = champ.round): CarSetup {
  const diff = DIFFICULTIES[champ.difficulty];
  const level = opponentLevel(champ, driver, round);
  const rng = new Rng(hashInts(champ.seed, driver.slot, round, 0x3a7));
  const fronts: WeaponId[] = ['gun', 'gun'];
  if (round >= 1) fronts.push('laser');
  if (round >= 2) fronts.push('missile', 'missile', 'flame');
  const rears: WeaponId[] = ['gun', 'gun'];
  if (round >= 1) rears.push('bomb');
  if (round >= 2) rears.push('oil');
  if (round >= 3) rears.push('laser', 'flame');
  const wLevel = (): number => clamp(Math.floor(1 + level * 0.8 + rng.range(-0.4, 0.8)), 1, MAX_WEAPON_LEVEL);
  const levels = mapWeaponLevels(wLevel);
  let front = rng.pick(fronts);
  let rear = rng.pick(rears);
  // The plasma cannon kills in one hit, so only a few of the hardest computer drivers carry one, late in a season.
  if (champ.difficulty === 'hard' && round >= 4 && rng.chance(0.07 + 0.01 * (round - 4))) {
    if (rng.chance(0.5)) front = 'plasma';
    else rear = 'plasma';
  }
  return {
    index: driver.slot,
    name: driver.name,
    color: driver.color,
    number: driver.number,
    modelId: driver.modelId,
    upgrades: { engine: level, tires: level * 0.9, armor: level * 0.8 },
    front,
    rear,
    mine: 'mine',
    levels,
    human: false,
    ai: {
      skill: driver.skill,
      aggression: clamp(driver.aggression * diff.aggression, 0.1, 1),
      laneBias: driver.laneBias,
      speedMul: 0.9 + 0.1 * driver.skill,
    },
  };
}

/** Pole to back, shuffled every round so a bad result never locks a player into the back of the pack. */
export function gridOrder(champ: Championship): number[] {
  const indices = Array.from({ length: FIELD_SIZE }, (_, i) => i);
  return new Rng(hashInts(champ.seed, champ.round, 0x9e1d)).shuffle(indices);
}

export interface RaceOptions {
  /** Computer drivers only, for the race behind the menus. */
  attract?: boolean;
  assist?: boolean;
  /** Set for a single race or a practice session; a race of a championship has none. */
  rules?: RaceRules | null;
}

export function createRace(champ: Championship, track: Track, opts: RaceOptions = {}): Race {
  const rules = opts.rules ?? null;
  const practice = rules?.practice ?? null;
  const players = champ.players.map((_, i) => playerSetup(champ, i));
  if (opts.attract) for (const p of players) p.human = false;
  // A practice session only has as many computer cars as the players asked for.
  const drivers = practice ? champ.drivers.slice(0, practice.targets) : champ.drivers;
  const strength = rules?.strength ?? champ.round;
  const setups: CarSetup[] = [...players, ...drivers.map((d) => opponentSetup(champ, d, strength))];
  // In practice the targets start in front and the players at the back, with the whole pack to chase.
  const grid = practice ? [...drivers.map((d) => d.slot), ...players.map((_, i) => i).reverse()] : gridOrder(champ);
  return new Race({
    track,
    laps: raceLaps(track, rules),
    setups,
    grid,
    seed: roundSeed(champ, champ.round),
    difficulty: champ.difficulty,
    assist: opts.assist ?? false,
    practice: practice ? { fightBack: practice.fightBack } : undefined,
  });
}

/* --------------------------------------------------------------------- shop */

export function upgradeCost(player: PlayerProfile, id: UpgradeId): number | null {
  const level = player.upgrades[id];
  return level >= MAX_UPGRADE_LEVEL ? null : UPGRADES[id].costs[level]!;
}

export function buyUpgrade(player: PlayerProfile, id: UpgradeId): boolean {
  const cost = upgradeCost(player, id);
  if (cost === null || player.money < cost) return false;
  player.money -= cost;
  player.upgrades[id] += 1;
  return true;
}

export type WeaponOffer = { kind: 'buy' | 'upgrade'; cost: number } | { kind: 'max'; cost: 0 };

export function weaponOffer(player: PlayerProfile, id: WeaponId): WeaponOffer {
  const level = player.weapons[id];
  if (level <= 0) return { kind: 'buy', cost: WEAPONS[id].buyPrice };
  if (level >= MAX_WEAPON_LEVEL) return { kind: 'max', cost: 0 };
  return { kind: 'upgrade', cost: WEAPONS[id].upgradePrices[level - 1]! };
}

export function buyOrUpgradeWeapon(player: PlayerProfile, id: WeaponId): boolean {
  const offer = weaponOffer(player, id);
  if (offer.kind === 'max' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.weapons[id] += 1;
  return true;
}

export function canMount(player: PlayerProfile, slot: SlotId, id: WeaponId): boolean {
  return player.weapons[id] > 0 && WEAPONS[id].mounts.includes(slot);
}

export function equipWeapon(player: PlayerProfile, slot: SlotId, id: WeaponId): boolean {
  if (!canMount(player, slot, id)) return false;
  player[slot] = id;
  return true;
}

/** The special wheels are bought once; they are never lost. */
export type WheelsOffer = { kind: 'buy'; cost: number } | { kind: 'owned'; cost: 0 };

export function wheelsOffer(player: PlayerProfile): WheelsOffer {
  return player.wheels ? { kind: 'owned', cost: 0 } : { kind: 'buy', cost: WHEELS_PRICE };
}

export function buyWheels(player: PlayerProfile): boolean {
  const offer = wheelsOffer(player);
  if (offer.kind === 'owned' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.wheels = true;
  return true;
}

/** Nitro is sold one canister at a time, up to what the boot holds. */
export type NitroOffer = { kind: 'buy'; cost: number } | { kind: 'full'; cost: 0 };

export function nitroOffer(player: PlayerProfile): NitroOffer {
  return player.nitro >= MAX_NITRO ? { kind: 'full', cost: 0 } : { kind: 'buy', cost: NITRO_PRICE };
}

export function buyNitro(player: PlayerProfile): boolean {
  const offer = nitroOffer(player);
  if (offer.kind === 'full' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.nitro += 1;
  return true;
}

/* ------------------------------------------------------------------ results */

/** Scores a finished race: points for everybody, prize money for each human. Returns what each human earned. */
export function recordRace(champ: Championship, results: RaceResultEntry[], track: Track, laps: number): RaceOutcome[] {
  const round = champ.round;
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
    // The secret names keep the boot full as well.
    applyCheat(player, false);
    return outcome;
  });
  champ.history.push({
    round,
    trackName: track.name,
    theme: track.theme,
    laps,
    positions: results.map((r) => ({ car: r.car, position: r.position, points: pointsFor(r.position) })),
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
