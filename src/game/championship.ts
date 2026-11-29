import { clamp } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import type { AIProfile, CarSetup, WeaponLevels } from './car';
import { applyCheat } from './cheats';
import {
  CAR_COLORS,
  CAR_MODEL_ORDER,
  DIFFICULTIES,
  DRIVER_NAMES,
  FASTEST_LAP_BONUS,
  FIELD_SIZE,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  START_MONEY,
  THEME_ORDER,
  UPGRADES,
  WEAPONS,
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
import type { Track } from './track';
import { TRACK_SCALE, generateTrack } from './trackgen';

export const SAVE_VERSION = 1;
export const PLAYER_INDEX = 0;

export interface PlayerProfile {
  name: string;
  modelId: CarModelId;
  color: string;
  money: number;
  upgrades: UpgradeLevels;
  /** Weapon level; 0 means not owned. */
  weapons: WeaponLevels;
  front: WeaponId;
  rear: WeaponId;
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
  outcome: RaceOutcome;
}

export interface Championship {
  version: number;
  seed: number;
  difficulty: Difficulty;
  totalRaces: number;
  /** Index of the next race to run. Equals totalRaces once the season is over. */
  round: number;
  player: PlayerProfile;
  drivers: DriverProfile[];
  points: number[];
  history: RaceSummary[];
  totalEarnings: number;
}

export interface NewChampionshipOptions {
  name: string;
  modelId: CarModelId;
  color: string;
  difficulty: Difficulty;
  totalRaces: number;
  seed?: number;
}

export function createChampionship(opts: NewChampionshipOptions): Championship {
  const seed = opts.seed ?? Math.floor(Math.random() * 0xffffffff);
  const rng = new Rng(hashInts(seed, 0xc4a3));
  const rivals = FIELD_SIZE - 1;
  const names = rng.shuffle([...DRIVER_NAMES]).slice(0, rivals);
  const colors = rng.shuffle(CAR_COLORS.filter((c) => c !== opts.color));
  // Every season gets the same spread of car models and driver skill, only the pairing is shuffled.
  const models = rng.shuffle(Array.from({ length: rivals }, (_, i) => CAR_MODEL_ORDER[i % CAR_MODEL_ORDER.length]!));
  const skills = rng.shuffle(Array.from({ length: rivals }, (_, i) => 0.78 + 0.22 * (i / (rivals - 1))));
  const drivers: DriverProfile[] = names.map((name, i) => ({
    slot: i + 1,
    name,
    modelId: models[i]!,
    color: colors[i % colors.length]!,
    number: i + 2,
    skill: skills[i]!,
    aggression: rng.range(0.3, 1),
    laneBias: rng.range(-0.7, 0.7),
  }));

  const champ: Championship = {
    version: SAVE_VERSION,
    seed,
    difficulty: opts.difficulty,
    totalRaces: opts.totalRaces,
    round: 0,
    player: {
      name: opts.name.trim() || 'Player',
      modelId: opts.modelId,
      color: opts.color,
      money: START_MONEY,
      upgrades: { engine: 0, tires: 0, armor: 0 },
      weapons: { gun: 1, laser: 0, missile: 0, bomb: 0, mine: 1 },
      front: 'gun',
      rear: 'gun',
    },
    drivers,
    points: new Array<number>(FIELD_SIZE).fill(0),
    history: [],
    totalEarnings: 0,
  };
  applyCheat(champ.player, true);
  return champ;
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

export function buildTrack(champ: Championship, round: number = champ.round): Track {
  return generateTrack({ seed: roundSeed(champ, round), theme: roundTheme(champ, round) });
}

/** Aim for races of a similar duration regardless of how long the lap is. */
export function lapsFor(track: Track): number {
  return clamp(Math.round((40000 * TRACK_SCALE) / track.length), 3, 5);
}

/* ------------------------------------------------------------------ setups */

const PLAYER_AUTOPILOT: AIProfile = { skill: 0.9, aggression: 0.5, laneBias: 0, speedMul: 0.99 };

export function playerSetup(champ: Championship): CarSetup {
  const p = champ.player;
  return {
    index: PLAYER_INDEX,
    name: p.name,
    color: p.color,
    number: 1,
    modelId: p.modelId,
    upgrades: { ...p.upgrades },
    front: p.front,
    rear: p.rear,
    levels: {
      gun: Math.max(1, p.weapons.gun),
      laser: Math.max(1, p.weapons.laser),
      missile: Math.max(1, p.weapons.missile),
      bomb: Math.max(1, p.weapons.bomb),
      mine: Math.max(1, p.weapons.mine),
    },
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
  if (round >= 2) fronts.push('missile', 'missile');
  const rears: WeaponId[] = ['gun', 'gun'];
  if (round >= 1) rears.push('bomb');
  if (round >= 3) rears.push('laser');
  const wLevel = (): number => clamp(Math.floor(1 + level * 0.8 + rng.range(-0.4, 0.8)), 1, MAX_WEAPON_LEVEL);
  const levels: WeaponLevels = { gun: wLevel(), laser: wLevel(), missile: wLevel(), bomb: wLevel(), mine: wLevel() };
  return {
    index: driver.slot,
    name: driver.name,
    color: driver.color,
    number: driver.number,
    modelId: driver.modelId,
    upgrades: { engine: level, tires: level * 0.9, armor: level * 0.8 },
    front: rng.pick(fronts),
    rear: rng.pick(rears),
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

/** Pole to back, shuffled every round so a bad result never locks the player into the back of the pack. */
export function gridOrder(champ: Championship): number[] {
  const indices = Array.from({ length: FIELD_SIZE }, (_, i) => i);
  return new Rng(hashInts(champ.seed, champ.round, 0x9e1d)).shuffle(indices);
}

export function createRace(champ: Championship, track: Track, opts: { attract?: boolean; assist?: boolean } = {}): Race {
  const player = playerSetup(champ);
  if (opts.attract) player.human = false;
  const setups: CarSetup[] = [player, ...champ.drivers.map((d) => opponentSetup(champ, d))];
  return new Race({
    track,
    laps: lapsFor(track),
    setups,
    grid: gridOrder(champ),
    seed: roundSeed(champ, champ.round),
    difficulty: champ.difficulty,
    assist: opts.assist ?? false,
  });
}

/* --------------------------------------------------------------------- shop */

export function upgradeCost(player: PlayerProfile, id: UpgradeId): number | null {
  const level = player.upgrades[id];
  return level >= MAX_UPGRADE_LEVEL ? null : UPGRADES[id].costs[level]!;
}

export function buyUpgrade(champ: Championship, id: UpgradeId): boolean {
  const cost = upgradeCost(champ.player, id);
  if (cost === null || champ.player.money < cost) return false;
  champ.player.money -= cost;
  champ.player.upgrades[id] += 1;
  return true;
}

export type WeaponOffer = { kind: 'buy' | 'upgrade'; cost: number } | { kind: 'max'; cost: 0 };

export function weaponOffer(player: PlayerProfile, id: WeaponId): WeaponOffer {
  const level = player.weapons[id];
  if (level <= 0) return { kind: 'buy', cost: WEAPONS[id].buyPrice };
  if (level >= MAX_WEAPON_LEVEL) return { kind: 'max', cost: 0 };
  return { kind: 'upgrade', cost: WEAPONS[id].upgradePrices[level - 1]! };
}

export function buyOrUpgradeWeapon(champ: Championship, id: WeaponId): boolean {
  const offer = weaponOffer(champ.player, id);
  if (offer.kind === 'max' || champ.player.money < offer.cost) return false;
  champ.player.money -= offer.cost;
  champ.player.weapons[id] += 1;
  return true;
}

export function canMount(player: PlayerProfile, slot: SlotId, id: WeaponId): boolean {
  return player.weapons[id] > 0 && WEAPONS[id].mounts.includes(slot);
}

export function equipWeapon(champ: Championship, slot: SlotId, id: WeaponId): boolean {
  if (slot === 'mine' || !canMount(champ.player, slot, id)) return false;
  champ.player[slot] = id;
  return true;
}

/* ------------------------------------------------------------------ results */

export function recordRace(champ: Championship, results: RaceResultEntry[], track: Track, laps: number): RaceOutcome {
  const round = champ.round;
  for (const r of results) champ.points[r.car] = (champ.points[r.car] ?? 0) + pointsFor(r.position);

  const mine = results.find((r) => r.car === PLAYER_INDEX)!;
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
  champ.player.money += outcome.total;
  champ.totalEarnings += outcome.total;
  champ.history.push({
    round,
    trackName: track.name,
    theme: track.theme,
    laps,
    positions: results.map((r) => ({ car: r.car, position: r.position, points: pointsFor(r.position) })),
    outcome,
  });
  champ.round += 1;
  return outcome;
}

export interface StandingRow {
  car: number;
  name: string;
  color: string;
  modelId: CarModelId;
  points: number;
  wins: number;
  isPlayer: boolean;
}

export function driverInfo(champ: Championship, car: number): { name: string; color: string; modelId: CarModelId } {
  if (car === PLAYER_INDEX) return { name: champ.player.name, color: champ.player.color, modelId: champ.player.modelId };
  const d = champ.drivers[car - 1]!;
  return { name: d.name, color: d.color, modelId: d.modelId };
}

export function standings(champ: Championship): StandingRow[] {
  const rows: StandingRow[] = [];
  for (let car = 0; car < FIELD_SIZE; car++) {
    const info = driverInfo(champ, car);
    const wins = champ.history.filter((h) => h.positions.some((p) => p.car === car && p.position === 1)).length;
    rows.push({ car, ...info, points: champ.points[car] ?? 0, wins, isPlayer: car === PLAYER_INDEX });
  }
  rows.sort((a, b) => b.points - a.points || b.wins - a.wins || a.car - b.car);
  return rows;
}
