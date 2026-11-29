import { describe, expect, it } from 'vitest';
import { isChampionship } from '../src/core/storage';
import {
  buildTrack,
  buyOrUpgradeWeapon,
  buyUpgrade,
  championshipOver,
  createChampionship,
  equipWeapon,
  gridOrder,
  opponentLevel,
  opponentSetup,
  recordRace,
  roundTheme,
  standings,
  upgradeCost,
  weaponOffer,
  type Championship,
} from '../src/game/championship';
import {
  CAR_MODEL_ORDER,
  FASTEST_LAP_BONUS,
  FIELD_SIZE,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  UPGRADES,
  WEAPONS,
  pointsFor,
  prizeFor,
} from '../src/game/data';
import type { RaceResultEntry } from '../src/game/race';

function fresh(seed = 100, totalRaces = 4): Championship {
  return createChampionship({ name: 'Tester', modelId: 'rally', color: '#1d6fe5', difficulty: 'normal', totalRaces, seed });
}

function fakeResults(playerPosition: number, opts: { cash?: number; fastest?: boolean } = {}): RaceResultEntry[] {
  const order = Array.from({ length: FIELD_SIZE }, (_, i) => i).filter((c) => c !== 0);
  order.splice(playerPosition - 1, 0, 0);
  return order.map((car, i) => ({
    car,
    name: `car ${car}`,
    color: '#fff',
    position: i + 1,
    finished: true,
    time: 60 + i,
    bestLap: 20 + i,
    fastestLap: car === 0 && !!opts.fastest,
    kills: 0,
    cash: car === 0 ? (opts.cash ?? 0) : 0,
    lapsDone: 3,
  }));
}

describe('championship setup', () => {
  it('creates 14 distinct rivals with a balanced mix of cars and unique colours', () => {
    const champ = fresh();
    expect(champ.drivers).toHaveLength(FIELD_SIZE - 1);
    expect(new Set(champ.drivers.map((d) => d.name)).size).toBe(FIELD_SIZE - 1);
    expect(new Set(champ.drivers.map((d) => d.color)).size).toBe(FIELD_SIZE - 1);
    expect(champ.drivers.some((d) => d.color === champ.player.color)).toBe(false);
    for (const id of CAR_MODEL_ORDER) expect(champ.drivers.filter((d) => d.modelId === id).length).toBeGreaterThanOrEqual(2);
    expect(champ.points).toHaveLength(FIELD_SIZE);
    expect(champ.player.weapons.gun).toBe(1);
    expect(champ.player.weapons.mine).toBe(1);
  });

  it('is reproducible from a seed, and every round gets a different track', () => {
    const a = fresh(77);
    const b = fresh(77);
    expect(a.drivers.map((d) => d.name)).toEqual(b.drivers.map((d) => d.name));
    const tracks = [0, 1, 2, 3].map((round) => buildTrack(a, round));
    expect(buildTrack(b, 2).length).toBe(tracks[2]!.length);
    const signatures = new Set(tracks.map((t) => `${Math.round(t.length)}:${Math.round(t.x[7]!)}`));
    expect(signatures.size).toBe(tracks.length);
    expect(new Set([0, 1, 2, 3, 4].map((r) => roundTheme(a, r))).size).toBe(5);
  });

  it('shuffles the starting grid every round', () => {
    const champ = fresh();
    const first = gridOrder(champ);
    expect([...first].sort((x, y) => x - y)).toEqual(Array.from({ length: FIELD_SIZE }, (_, i) => i));
    champ.round = 1;
    expect(gridOrder(champ)).not.toEqual(first);
  });

  it('makes rivals stronger as the season goes on', () => {
    const champ = fresh();
    const driver = champ.drivers[3]!;
    expect(opponentLevel(champ, driver, 5)).toBeGreaterThan(opponentLevel(champ, driver, 0));
    const early = opponentSetup(champ, driver, 0);
    const late = opponentSetup(champ, driver, 6);
    expect(late.upgrades.engine).toBeGreaterThan(early.upgrades.engine);
  });
});

describe('garage economy', () => {
  it('charges for upgrades, refuses when broke and stops at the maximum level', () => {
    const champ = fresh();
    champ.player.money = 700;
    expect(buyUpgrade(champ, 'engine')).toBe(true);
    expect(champ.player.money).toBe(0);
    expect(champ.player.upgrades.engine).toBe(1);
    expect(buyUpgrade(champ, 'engine')).toBe(false);
    expect(champ.player.upgrades.engine).toBe(1);

    champ.player.money = 1e9;
    for (let i = 0; i < 10; i++) buyUpgrade(champ, 'tires');
    expect(champ.player.upgrades.tires).toBe(MAX_UPGRADE_LEVEL);
    expect(upgradeCost(champ.player, 'tires')).toBeNull();
    const spent = 1e9 - champ.player.money;
    expect(spent).toBe(UPGRADES.tires.costs.reduce((a, b) => a + b, 0));
  });

  it('sells weapons once, then upgrades them up to the maximum level', () => {
    const champ = fresh();
    champ.player.money = 1e6;
    expect(weaponOffer(champ.player, 'laser').kind).toBe('buy');
    expect(buyOrUpgradeWeapon(champ, 'laser')).toBe(true);
    expect(champ.player.weapons.laser).toBe(1);
    expect(weaponOffer(champ.player, 'laser').kind).toBe('upgrade');
    for (let i = 0; i < 10; i++) buyOrUpgradeWeapon(champ, 'laser');
    expect(champ.player.weapons.laser).toBe(MAX_WEAPON_LEVEL);
    expect(weaponOffer(champ.player, 'laser').kind).toBe('max');
    expect(1e6 - champ.player.money).toBe(WEAPONS.laser.buyPrice + WEAPONS.laser.upgradePrices.reduce((a, b) => a + b, 0));
  });

  it('only mounts owned weapons in slots they fit', () => {
    const champ = fresh();
    champ.player.money = 1e6;
    expect(equipWeapon(champ, 'front', 'missile')).toBe(false);
    buyOrUpgradeWeapon(champ, 'missile');
    buyOrUpgradeWeapon(champ, 'bomb');
    expect(equipWeapon(champ, 'front', 'missile')).toBe(true);
    expect(equipWeapon(champ, 'rear', 'missile')).toBe(false);
    expect(equipWeapon(champ, 'front', 'bomb')).toBe(false);
    expect(equipWeapon(champ, 'rear', 'bomb')).toBe(true);
    expect(equipWeapon(champ, 'mine', 'gun')).toBe(false);
    expect(champ.player.front).toBe('missile');
    expect(champ.player.rear).toBe('bomb');
  });
});

describe('race results', () => {
  it('pays prize money, bonuses and points and advances the season', () => {
    const champ = fresh();
    const before = champ.player.money;
    const track = buildTrack(champ);
    const outcome = recordRace(champ, fakeResults(3, { cash: 450, fastest: true }), track, 3);

    expect(outcome.position).toBe(3);
    expect(outcome.points).toBe(pointsFor(3));
    expect(outcome.prize).toBe(prizeFor(3, 0));
    expect(outcome.fastestBonus).toBe(FASTEST_LAP_BONUS);
    expect(outcome.total).toBe(outcome.prize + 450 + FASTEST_LAP_BONUS);
    expect(champ.player.money).toBe(before + outcome.total);
    expect(champ.totalEarnings).toBe(outcome.total);
    expect(champ.round).toBe(1);
    expect(champ.points[0]).toBe(pointsFor(3));
    expect(champ.points.reduce((a, b) => a + b, 0)).toBe(Array.from({ length: FIELD_SIZE }, (_, i) => pointsFor(i + 1)).reduce((a, b) => a + b, 0));
  });

  it('pays more for a better finish and more in later rounds', () => {
    expect(prizeFor(1, 0)).toBeGreaterThan(prizeFor(2, 0));
    expect(prizeFor(14, 0)).toBeGreaterThan(prizeFor(15, 0));
    expect(prizeFor(5, 4)).toBeGreaterThan(prizeFor(5, 0));
    expect(prizeFor(16, 0)).toBe(0);
  });

  it('ranks standings by points and ends the season after the last race', () => {
    const champ = fresh(5, 2);
    const track = buildTrack(champ);
    expect(championshipOver(champ)).toBe(false);
    recordRace(champ, fakeResults(1), track, 3);
    recordRace(champ, fakeResults(2), track, 3);
    expect(championshipOver(champ)).toBe(true);
    const table = standings(champ);
    expect(table).toHaveLength(FIELD_SIZE);
    for (let i = 1; i < table.length; i++) expect(table[i - 1]!.points).toBeGreaterThanOrEqual(table[i]!.points);
    expect(table[0]!.isPlayer).toBe(true);
    expect(table[0]!.points).toBe(pointsFor(1) + pointsFor(2));
    expect(table[0]!.wins).toBe(1);
  });

  it('survives a JSON round trip (save and load)', () => {
    const champ = fresh();
    champ.player.money = 4321;
    buyUpgrade(champ, 'armor');
    recordRace(champ, fakeResults(4), buildTrack(champ), 3);
    const copy = JSON.parse(JSON.stringify(champ)) as Championship;
    expect(copy).toEqual(champ);
    expect(standings(copy).map((r) => r.car)).toEqual(standings(champ).map((r) => r.car));
  });

  it('accepts real saves and rejects malformed ones before they can crash the title screen', () => {
    const champ = fresh();
    buyUpgrade(champ, 'armor');
    recordRace(champ, fakeResults(4), buildTrack(champ), 3);
    expect(isChampionship(JSON.parse(JSON.stringify(fresh())))).toBe(true);
    expect(isChampionship(JSON.parse(JSON.stringify(champ)))).toBe(true);

    const accepted = (damage: (c: any) => void): boolean => {
      const copy = JSON.parse(JSON.stringify(champ));
      damage(copy);
      return isChampionship(copy);
    };
    expect(accepted((c) => (c.player = {}))).toBe(false);
    expect(accepted((c) => (c.player.modelId = 'toString'))).toBe(false);
    expect(accepted((c) => (c.player.upgrades.engine = 9))).toBe(false);
    expect(accepted((c) => (c.drivers[3].skill = 'fast'))).toBe(false);
    expect(accepted((c) => (c.history[0].outcome = null))).toBe(false);
    expect(accepted((c) => (c.round = c.totalRaces + 1))).toBe(false);
    expect(isChampionship(null)).toBe(false);
    expect(isChampionship('save')).toBe(false);
  });
});
