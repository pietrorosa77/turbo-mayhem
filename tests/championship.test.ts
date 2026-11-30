import { afterEach, describe, expect, it, vi } from 'vitest';
import { isChampionship, loadChampionship } from '../src/core/storage';
import { buildSpec, type Car } from '../src/game/car';
import {
  buildTrack,
  buyCar,
  buyJump,
  buyNitro,
  buyOrUpgradeWeapon,
  buyUpgrade,
  buyWheels,
  carOffer,
  championshipOver,
  createChampionship,
  createRace,
  driverInfo,
  equipWeapon,
  gridOrder,
  jumpOffer,
  nitroOffer,
  opponentSetup,
  playerSetup,
  recordRace,
  roundTheme,
  standings,
  upgradeCost,
  weaponOffer,
  wheelsOffer,
  type Championship,
} from '../src/game/championship';
import { applyCheat } from '../src/game/cheats';
import {
  CAR_MODEL_ORDER,
  CAR_SWAP_PRICE,
  FASTEST_LAP_BONUS,
  FIELD_SIZE,
  JUMP_PRICE,
  MAX_JUMPS,
  MAX_NITRO,
  MAX_PLAYERS,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  NITRO_PRICE,
  UPGRADES,
  WEAPONS,
  WHEELS_PRICE,
  isInfiniteMoney,
  pointsFor,
  prizeFor,
  weaponStats,
} from '../src/game/data';
import type { RaceResultEntry } from '../src/game/race';
import { LOOKS, season } from './helpers/champ';

const rally = [{ name: 'Tester', modelId: 'rally' as const, color: '#1d6fe5' }];

function fresh(seed = 100, totalRaces = 4): Championship {
  return season({ players: rally, seed, totalRaces });
}

/** Results where player `i` finishes in `places[i]` and the computer drivers fill the other places in order. */
function fakeResults(places: number[], opts: { cash?: number[]; fastest?: number; nitro?: number[]; jumps?: number[] } = {}): RaceResultEntry[] {
  const order = new Array<number>(FIELD_SIZE).fill(-1);
  places.forEach((place, car) => (order[place - 1] = car));
  let next = places.length;
  for (let i = 0; i < FIELD_SIZE; i++) if (order[i] === -1) order[i] = next++;
  return order.map((car, i) => ({
    car,
    name: `car ${car}`,
    color: '#fff',
    position: i + 1,
    finished: true,
    out: false,
    survived: false,
    time: 60 + i,
    bestLap: 20 + i,
    fastestLap: car === opts.fastest,
    kills: 0,
    cash: opts.cash?.[car] ?? 0,
    lapsDone: 3,
    nitroLeft: opts.nitro?.[car] ?? 0,
    jumpsLeft: opts.jumps?.[car] ?? 0,
  }));
}

describe('championship setup', () => {
  it('creates 14 distinct rivals with a balanced mix of cars and unique colours', () => {
    const champ = fresh();
    expect(champ.drivers).toHaveLength(FIELD_SIZE - 1);
    expect(new Set(champ.drivers.map((d) => d.name)).size).toBe(FIELD_SIZE - 1);
    expect(new Set(champ.drivers.map((d) => d.color)).size).toBe(FIELD_SIZE - 1);
    expect(champ.drivers.some((d) => d.color === champ.players[0]!.color)).toBe(false);
    // Every model drives at least once and none drives more than twice (14 rivals, 12 models).
    const perModel = CAR_MODEL_ORDER.map((id) => champ.drivers.filter((d) => d.modelId === id).length);
    expect(Math.min(...perModel)).toBeGreaterThanOrEqual(Math.floor((FIELD_SIZE - 1) / CAR_MODEL_ORDER.length));
    expect(Math.max(...perModel)).toBeLessThanOrEqual(Math.ceil((FIELD_SIZE - 1) / CAR_MODEL_ORDER.length));
    expect(champ.points).toHaveLength(FIELD_SIZE);
    expect(champ.players[0]!.weapons.gun).toBe(1);
    expect(champ.players[0]!.weapons.mine).toBe(1);
    // With one player the numbering is what it always was: the player is #1, the rivals #2 to #15.
    expect(champ.drivers.map((d) => d.slot)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(champ.drivers.map((d) => d.number)).toEqual(Array.from({ length: 14 }, (_, i) => i + 2));
  });

  it('varies which cars are doubled from season to season, and never repeats the same field of cars every time', () => {
    const lineups = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const champ = season({ seed });
      lineups.add(CAR_MODEL_ORDER.map((id) => champ.drivers.filter((d) => d.modelId === id).length).join(''));
    }
    expect(lineups.size).toBeGreaterThan(3);
  });

  it('fills the rest of the field with computer drivers however many people play', () => {
    for (let count = 1; count <= MAX_PLAYERS; count++) {
      const champ = season({ players: count, seed: 7 });
      expect(champ.players).toHaveLength(count);
      expect(champ.drivers).toHaveLength(FIELD_SIZE - count);
      // Humans take the first cars, the rivals the places after them.
      expect(champ.drivers.map((d) => d.slot)).toEqual(Array.from({ length: FIELD_SIZE - count }, (_, i) => count + i));
      expect(new Set(champ.drivers.map((d) => d.number)).size).toBe(FIELD_SIZE - count);
      for (let i = 0; i < count; i++) {
        const setup = playerSetup(champ, i);
        expect(setup.index).toBe(i);
        expect(setup.number).toBe(i + 1);
        expect(setup.human).toBe(true);
        expect(setup.name).toBe(champ.players[i]!.name);
      }
      expect(champ.drivers.every((d) => d.number > count)).toBe(true);
      // Every car on the grid has a colour of its own.
      const colors = [...champ.players.map((p) => p.color), ...champ.drivers.map((d) => d.color)];
      expect(new Set(colors).size).toBe(FIELD_SIZE);
      expect(champ.drivers.every((d) => !champ.players.some((p) => p.color === d.color))).toBe(true);
      expect(champ.drivers.every((d) => !champ.players.some((p) => p.name === d.name))).toBe(true);
      for (let car = 0; car < FIELD_SIZE; car++) expect(driverInfo(champ, car).name.length).toBeGreaterThan(0);
    }
  });

  it('gives every player a profile of their own to spend and race with', () => {
    const champ = season({ players: 3 });
    expect(champ.players.map((p) => p.name)).toEqual(['Tester', 'Second', 'Third']);
    expect(champ.players.map((p) => p.modelId)).toEqual(['cruiser', 'dart', 'bruiser']);
    champ.players[0]!.money = 5;
    expect(champ.players[1]!.money).toBeGreaterThan(5);
    expect(champ.players[0]!.upgrades).not.toBe(champ.players[1]!.upgrades);
    expect(champ.players[0]!.weapons).not.toBe(champ.players[1]!.weapons);
  });

  it('numbers players who picked the same name, names the unnamed and allows at most four', () => {
    const same = createChampionship({
      players: [
        { name: 'Alex', modelId: 'cruiser', color: LOOKS[0]!.color },
        { name: ' alex ', modelId: 'dart', color: LOOKS[1]!.color },
        { name: '', modelId: 'rally', color: LOOKS[2]!.color },
      ],
      difficulty: 'easy',
      totalRaces: 4,
      seed: 3,
    });
    expect(same.players.map((p) => p.name)).toEqual(['Alex', 'alex 2', 'Player 3']);
    const lone = createChampionship({ players: [{ name: '  ', modelId: 'cruiser', color: '#fff' }], difficulty: 'easy', totalRaces: 4, seed: 3 });
    expect(lone.players[0]!.name).toBe('Player');

    const crowd = createChampionship({
      players: Array.from({ length: 6 }, (_, i) => ({ name: `P${i}`, modelId: 'cruiser' as const, color: `#00000${i}` })),
      difficulty: 'easy',
      totalRaces: 4,
      seed: 3,
    });
    expect(crowd.players).toHaveLength(MAX_PLAYERS);
    expect(() => createChampionship({ players: [], difficulty: 'easy', totalRaces: 4 })).toThrow();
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

  it('shuffles the grid of a smaller field among its own cars, the same way each time', () => {
    const champ = fresh();
    for (const cars of [2, 5, 9]) {
      const grid = gridOrder(champ, cars);
      expect([...grid].sort((x, y) => x - y)).toEqual(Array.from({ length: cars }, (_, i) => i));
      expect(gridOrder(champ, cars)).toEqual(grid);
    }
  });

  it('makes rivals stronger as the season goes on', () => {
    const champ = fresh();
    const driver = champ.drivers[3]!;
    const early = opponentSetup(champ, driver, 0);
    const late = opponentSetup(champ, driver, 6);
    expect(late.upgrades.engine).toBeGreaterThan(early.upgrades.engine);
  });

  it('builds a race with every player in their own car', () => {
    const champ = season({ players: 4 });
    const race = createRace(champ, buildTrack(champ));
    expect(race.humans.map((h) => h.car.name)).toEqual(champ.players.map((p) => p.name));
    expect(race.cars).toHaveLength(FIELD_SIZE);
    const spectators = createRace(champ, buildTrack(champ), { attract: true });
    expect(spectators.humans).toHaveLength(0);
  });
});

describe('garage economy', () => {
  it('charges for upgrades, refuses when broke and stops at the maximum level', () => {
    const player = fresh().players[0]!;
    player.money = 700;
    expect(buyUpgrade(player, 'engine')).toBe(true);
    expect(player.money).toBe(0);
    expect(player.upgrades.engine).toBe(1);
    expect(buyUpgrade(player, 'engine')).toBe(false);
    expect(player.upgrades.engine).toBe(1);

    player.money = 1e9;
    for (let i = 0; i < 10; i++) buyUpgrade(player, 'tires');
    expect(player.upgrades.tires).toBe(MAX_UPGRADE_LEVEL);
    expect(upgradeCost(player, 'tires')).toBeNull();
    const spent = 1e9 - player.money;
    expect(spent).toBe(UPGRADES.tires.costs.reduce((a, b) => a + b, 0));
  });

  it('sells weapons once, then upgrades them up to the maximum level', () => {
    const player = fresh().players[0]!;
    player.money = 1e6;
    expect(weaponOffer(player, 'laser').kind).toBe('buy');
    expect(buyOrUpgradeWeapon(player, 'laser')).toBe(true);
    expect(player.weapons.laser).toBe(1);
    expect(weaponOffer(player, 'laser').kind).toBe('upgrade');
    for (let i = 0; i < 10; i++) buyOrUpgradeWeapon(player, 'laser');
    expect(player.weapons.laser).toBe(MAX_WEAPON_LEVEL);
    expect(weaponOffer(player, 'laser').kind).toBe('max');
    expect(1e6 - player.money).toBe(WEAPONS.laser.buyPrice + WEAPONS.laser.upgradePrices.reduce((a, b) => a + b, 0));
  });

  it('only mounts owned weapons in slots they fit', () => {
    const player = fresh().players[0]!;
    player.money = 1e6;
    expect(equipWeapon(player, 'front', 'missile')).toBe(false);
    buyOrUpgradeWeapon(player, 'missile');
    buyOrUpgradeWeapon(player, 'bomb');
    expect(equipWeapon(player, 'front', 'missile')).toBe(true);
    expect(equipWeapon(player, 'rear', 'missile')).toBe(false);
    expect(equipWeapon(player, 'front', 'bomb')).toBe(false);
    expect(equipWeapon(player, 'rear', 'bomb')).toBe(true);
    expect(equipWeapon(player, 'mine', 'gun')).toBe(false);
    expect(player.front).toBe('missile');
    expect(player.rear).toBe('bomb');
  });

  it('lets the drop key carry mines, or bombs and oil once they are owned', () => {
    const player = fresh().players[0]!;
    player.money = 1e6;
    expect(player.mine).toBe('mine');
    expect(equipWeapon(player, 'mine', 'bomb')).toBe(false);
    buyOrUpgradeWeapon(player, 'bomb');
    buyOrUpgradeWeapon(player, 'oil');
    buyOrUpgradeWeapon(player, 'laser');
    expect(equipWeapon(player, 'mine', 'bomb')).toBe(true);
    expect(player.mine).toBe('bomb');
    // Bombs may be on the rear as well, and the oil slick goes wherever the bombs went.
    expect(equipWeapon(player, 'rear', 'bomb')).toBe(true);
    expect(equipWeapon(player, 'mine', 'oil')).toBe(true);
    expect(player.mine).toBe('oil');
    // Only what is dropped fits: not a laser (owned) or a gun.
    expect(equipWeapon(player, 'mine', 'laser')).toBe(false);
    expect(equipWeapon(player, 'mine', 'gun')).toBe(false);
    expect(player.mine).toBe('oil');
    expect(equipWeapon(player, 'mine', 'mine')).toBe(true);
    expect(player.mine).toBe('mine');
    expect(equipWeapon(player, 'front', 'mine')).toBe(false);
    expect(equipWeapon(player, 'rear', 'mine')).toBe(false);
  });

  it('puts what is on the drop key into the race car, with that weapon\'s ammunition', () => {
    const champ = season({ players: 2 });
    const [a, b] = champ.players as [(typeof champ.players)[number], (typeof champ.players)[number]];
    a.money = 1e6;
    buyOrUpgradeWeapon(a, 'bomb');
    equipWeapon(a, 'mine', 'bomb');
    const race = createRace(champ, buildTrack(champ));
    const [carA, carB] = race.humans.map((h) => h.car) as [Car, Car];
    expect(carA.mine).toBe('bomb');
    expect(carA.ammo.mine).toBe(weaponStats('bomb', 1).maxAmmo);
    expect(carB.mine).toBe(b.mine);
    expect(carB.mine).toBe('mine');
    expect(race.cars.filter((c) => !c.human).every((c) => c.mine === 'mine')).toBe(true);
  });

  it("keeps one player's shopping out of the others' garages", () => {
    const champ = season({ players: 2 });
    const [a, b] = champ.players as [(typeof champ.players)[number], (typeof champ.players)[number]];
    a.money = 10_000;
    buyUpgrade(a, 'engine');
    buyOrUpgradeWeapon(a, 'missile');
    equipWeapon(a, 'front', 'missile');
    expect(a.upgrades.engine).toBe(1);
    expect(a.front).toBe('missile');
    expect(b.upgrades.engine).toBe(0);
    expect(b.weapons.missile).toBe(0);
    expect(b.front).toBe('gun');
    expect(b.money).toBeLessThan(a.money);
    // The race cars follow the profiles.
    const race = createRace(champ, buildTrack(champ));
    expect(race.humans[0]!.car.front).toBe('missile');
    expect(race.humans[1]!.car.front).toBe('gun');
  });
});

describe('special equipment', () => {
  it('has wheels that cost a fortune and are bought once and for all', () => {
    const player = fresh().players[0]!;
    expect(player.wheels).toBe(false);
    expect(wheelsOffer(player)).toEqual({ kind: 'buy', cost: WHEELS_PRICE });
    // Dearer than a fully upgraded engine, and by far the dearest thing in the garage.
    expect(WHEELS_PRICE).toBeGreaterThan(UPGRADES.engine.costs.reduce((a, b) => a + b, 0));
    const priciest = Math.max(...Object.values(WEAPONS).flatMap((w) => [w.buyPrice, ...w.upgradePrices]), ...Object.values(UPGRADES).flatMap((u) => u.costs));
    expect(WHEELS_PRICE).toBeGreaterThan(priciest * 2);

    expect(buyWheels(player)).toBe(false);
    expect(player.wheels).toBe(false);
    player.money = WHEELS_PRICE + 5;
    expect(buyWheels(player)).toBe(true);
    expect([player.wheels, player.money]).toEqual([true, 5]);
    expect(wheelsOffer(player)).toEqual({ kind: 'owned', cost: 0 });
    player.money = 1e6;
    expect(buyWheels(player)).toBe(false);
    expect(player.money).toBe(1e6);
  });

  it('sells nitro one canister at a time, up to ten', () => {
    const player = fresh().players[0]!;
    expect(player.nitro).toBe(0);
    player.money = NITRO_PRICE * 3 + 10;
    for (let i = 1; i <= 3; i++) {
      expect(buyNitro(player)).toBe(true);
      expect(player.nitro).toBe(i);
    }
    expect(player.money).toBe(10);
    expect(buyNitro(player)).toBe(false);
    expect(player.nitro).toBe(3);

    player.money = 1e6;
    while (player.nitro < MAX_NITRO) expect(buyNitro(player)).toBe(true);
    expect(nitroOffer(player)).toEqual({ kind: 'full', cost: 0 });
    expect(buyNitro(player)).toBe(false);
    expect([player.nitro, player.money]).toEqual([MAX_NITRO, 1e6 - (MAX_NITRO - 3) * NITRO_PRICE]);
  });

  it('sells a magnetic shield that goes in any slot', () => {
    const player = fresh().players[0]!;
    player.money = 1e6;
    expect(equipWeapon(player, 'front', 'shield')).toBe(false);
    expect(buyOrUpgradeWeapon(player, 'shield')).toBe(true);
    for (const slot of ['front', 'rear', 'mine'] as const) expect(equipWeapon(player, slot, 'shield'), slot).toBe(true);
    expect([player.front, player.rear, player.mine]).toEqual(['shield', 'shield', 'shield']);
  });

  it('sells turbo jumps one at a time, up to five', () => {
    const player = fresh().players[0]!;
    expect(player.jumps).toBe(0);
    player.money = JUMP_PRICE * 2 + 10;
    for (let i = 1; i <= 2; i++) {
      expect(buyJump(player)).toBe(true);
      expect(player.jumps).toBe(i);
    }
    expect(player.money).toBe(10);
    expect(buyJump(player)).toBe(false);
    expect(player.jumps).toBe(2);

    player.money = 1e6;
    while (player.jumps < MAX_JUMPS) expect(buyJump(player)).toBe(true);
    expect(jumpOffer(player)).toEqual({ kind: 'full', cost: 0 });
    expect(buyJump(player)).toBe(false);
    expect([player.jumps, player.money]).toEqual([MAX_JUMPS, 1e6 - (MAX_JUMPS - 2) * JUMP_PRICE]);
  });

  it('goes into the race car of the player who bought it, and nobody else’s', () => {
    const champ = season({ players: 2 });
    const [a, b] = champ.players as [(typeof champ.players)[number], (typeof champ.players)[number]];
    a.wheels = true;
    a.nitro = 6;
    a.jumps = 4;
    const race = createRace(champ, buildTrack(champ));
    const [carA, carB] = race.humans.map((h) => h.car) as [Car, Car];
    expect([carA.wheels, carA.nitro, carA.jumps]).toEqual([true, 6, 4]);
    expect([carB.wheels, carB.nitro, carB.jumps]).toEqual([b.wheels, b.nitro, b.jumps]);
    expect([carB.wheels, carB.nitro, carB.jumps]).toEqual([false, 0, 0]);
    // In the first race the computer drivers have not earned any of it yet.
    expect(race.cars.filter((c) => !c.human).every((c) => !c.wheels && c.nitro === 0 && c.jumps === 0)).toBe(true);
  });
});

describe('dealership', () => {
  it('swaps the car for any other model for a flat fee, and the car you drive is not for sale', () => {
    const player = fresh().players[0]!;
    expect(player.modelId).toBe('rally');
    expect(carOffer(player, 'rally')).toEqual({ kind: 'owned', cost: 0 });
    for (const id of CAR_MODEL_ORDER.filter((m) => m !== 'rally')) expect(carOffer(player, id), id).toEqual({ kind: 'swap', cost: CAR_SWAP_PRICE });

    player.money = CAR_SWAP_PRICE - 1;
    expect(buyCar(player, 'phantom')).toBe(false);
    expect([player.modelId, player.money]).toEqual(['rally', CAR_SWAP_PRICE - 1]);
    player.money = CAR_SWAP_PRICE;
    expect(buyCar(player, 'phantom')).toBe(true);
    expect([player.modelId, player.money]).toEqual(['phantom', 0]);

    player.money = 1e6;
    expect(buyCar(player, 'phantom')).toBe(false);
    expect(player.money).toBe(1e6);
  });

  it('pays nothing back for the old car, so going back is another fee', () => {
    const player = fresh().players[0]!;
    player.money = CAR_SWAP_PRICE * 3;
    expect(buyCar(player, 'monster')).toBe(true);
    expect(buyCar(player, 'rally')).toBe(true);
    expect([player.modelId, player.money]).toEqual(['rally', CAR_SWAP_PRICE]);
  });

  it('carries everything fitted to the old car over to the new one', () => {
    const player = fresh().players[0]!;
    player.money = 1e6;
    for (const id of ['engine', 'engine', 'tires', 'armor', 'armor', 'armor'] as const) expect(buyUpgrade(player, id)).toBe(true);
    for (const id of ['laser', 'missile', 'shield', 'laser'] as const) expect(buyOrUpgradeWeapon(player, id)).toBe(true);
    expect([equipWeapon(player, 'front', 'missile'), equipWeapon(player, 'rear', 'laser'), equipWeapon(player, 'mine', 'shield')]).toEqual([true, true, true]);
    expect(buyWheels(player)).toBe(true);
    for (let i = 0; i < 4; i++) expect(buyNitro(player)).toBe(true);
    for (let i = 0; i < 2; i++) expect(buyJump(player)).toBe(true);
    const fitted = (): unknown =>
      structuredClone({ upgrades: player.upgrades, weapons: player.weapons, slots: [player.front, player.rear, player.mine], wheels: player.wheels, nitro: player.nitro, jumps: player.jumps });
    const before = fitted();

    expect(buyCar(player, 'stiletto')).toBe(true);
    expect(fitted()).toEqual(before);
  });

  it('puts the new car on the grid with the upgrades on it, and names it in the standings', () => {
    const champ = fresh();
    const player = champ.players[0]!;
    player.money = 1e6;
    buyUpgrade(player, 'engine');
    buyUpgrade(player, 'engine');
    expect(buyCar(player, 'phantom')).toBe(true);
    const car = createRace(champ, buildTrack(champ)).humans[0]!.car;
    expect(car.spec.modelId).toBe('phantom');
    expect(car.spec.topSpeed).toBeCloseTo(buildSpec('phantom', player.upgrades).topSpeed, 6);
    expect(driverInfo(champ, 0).modelId).toBe('phantom');
  });

  it('is saved with the championship, and a driver with endless money stays rich', () => {
    const champ = season({ players: [{ name: 'Pietro', modelId: 'rally', color: '#1d6fe5' }], seed: 100 });
    const player = champ.players[0]!;
    applyCheat(player, true);
    expect(buyCar(player, 'bubble')).toBe(true);
    expect(isInfiniteMoney(player.money)).toBe(true);
    const saved = JSON.parse(JSON.stringify(champ)) as unknown;
    expect(isChampionship(saved)).toBe(true);
    expect((saved as Championship).players[0]!.modelId).toBe('bubble');
  });
});

describe('race results', () => {
  it('keeps the nitro and the turbo jumps that were not used for the next race', () => {
    const champ = season({ players: 2, seed: 4 });
    champ.players[0]!.nitro = 8;
    champ.players[1]!.nitro = 2;
    champ.players[0]!.jumps = 5;
    recordRace(champ, fakeResults([2, 9], { nitro: [5, 0], jumps: [3, 0] }), buildTrack(champ), 3);
    expect(champ.players.map((p) => p.nitro)).toEqual([5, 0]);
    expect(champ.players.map((p) => p.jumps)).toEqual([3, 0]);
    // Never more than a car can carry, whatever the race says.
    recordRace(champ, fakeResults([2, 9], { nitro: [99, 0], jumps: [99, 0] }), buildTrack(champ), 3);
    expect(champ.players[0]!.nitro).toBe(MAX_NITRO);
    expect(champ.players[0]!.jumps).toBe(MAX_JUMPS);
  });

  it('writes down what every car earned and had left, the computer drivers’ too', () => {
    const champ = season({ players: 2, seed: 4 });
    recordRace(champ, fakeResults([2, 9], { cash: [0, 0, 120, 0, 40], fastest: 4, nitro: [0, 0, 3, 0, 1], jumps: [0, 0, 1, 0, 0] }), buildTrack(champ), 3);
    const byCar = (car: number) => champ.history[0]!.positions.find((p) => p.car === car)!;
    expect(champ.history[0]!.positions).toHaveLength(FIELD_SIZE);
    // A computer driver: prize for the place, cash collected, and the bonus for the fastest lap.
    expect(byCar(2)).toMatchObject({ earned: prizeFor(byCar(2).position, 0) + 120, nitro: 3, jumps: 1 });
    expect(byCar(4)).toMatchObject({ earned: prizeFor(byCar(4).position, 0) + 40 + FASTEST_LAP_BONUS, nitro: 1, jumps: 0 });
    // A person: the same figure the outcome pays.
    expect(byCar(1).earned).toBe(champ.history[0]!.outcomes[1]!.total);
  });

  it('refills the boot of the champion, and only the champion’s', () => {
    const champ = season({ players: 2, seed: 4 });
    champ.players[0]!.name = 'Champion';
    applyCheat(champ.players[0]!, true);
    expect(champ.players[0]!.nitro).toBe(MAX_NITRO);
    recordRace(champ, fakeResults([2, 9], { nitro: [1, 3] }), buildTrack(champ), 3);
    expect(champ.players.map((p) => p.nitro)).toEqual([MAX_NITRO, 3]);
  });

  it('pays prize money, bonuses and points and advances the season', () => {
    const champ = fresh();
    const player = champ.players[0]!;
    const before = player.money;
    const track = buildTrack(champ);
    const [outcome] = recordRace(champ, fakeResults([3], { cash: [450], fastest: 0 }), track, 3) as [ReturnType<typeof recordRace>[number]];

    expect(outcome.position).toBe(3);
    expect(outcome.points).toBe(pointsFor(3));
    expect(outcome.prize).toBe(prizeFor(3, 0));
    expect(outcome.fastestBonus).toBe(FASTEST_LAP_BONUS);
    expect(outcome.total).toBe(outcome.prize + 450 + FASTEST_LAP_BONUS);
    expect(player.money).toBe(before + outcome.total);
    expect(player.earnings).toBe(outcome.total);
    expect(champ.round).toBe(1);
    expect(champ.points[0]).toBe(pointsFor(3));
    expect(champ.points.reduce((a, b) => a + b, 0)).toBe(Array.from({ length: FIELD_SIZE }, (_, i) => pointsFor(i + 1)).reduce((a, b) => a + b, 0));
  });

  it('pays every player for their own finish', () => {
    const champ = season({ players: 3, seed: 4 });
    const before = champ.players.map((p) => p.money);
    const outcomes = recordRace(champ, fakeResults([2, 9, 1], { cash: [0, 300, 120], fastest: 1 }), buildTrack(champ), 3);

    expect(outcomes.map((o) => o.position)).toEqual([2, 9, 1]);
    expect(outcomes.map((o) => o.prize)).toEqual([prizeFor(2, 0), prizeFor(9, 0), prizeFor(1, 0)]);
    expect(outcomes.map((o) => o.fastestBonus)).toEqual([0, FASTEST_LAP_BONUS, 0]);
    expect(outcomes.map((o) => o.cash)).toEqual([0, 300, 120]);
    champ.players.forEach((player, i) => {
      expect(player.money).toBe(before[i]! + outcomes[i]!.total);
      expect(player.earnings).toBe(outcomes[i]!.total);
    });
    expect(champ.points.slice(0, 3)).toEqual([pointsFor(2), pointsFor(9), pointsFor(1)]);
    expect(champ.history).toHaveLength(1);
    expect(champ.history[0]!.outcomes).toEqual(outcomes);
    expect(champ.round).toBe(1);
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
    recordRace(champ, fakeResults([1]), track, 3);
    recordRace(champ, fakeResults([2]), track, 3);
    expect(championshipOver(champ)).toBe(true);
    const table = standings(champ);
    expect(table).toHaveLength(FIELD_SIZE);
    for (let i = 1; i < table.length; i++) expect(table[i - 1]!.points).toBeGreaterThanOrEqual(table[i]!.points);
    expect(table[0]!.isPlayer).toBe(true);
    expect(table[0]!.player).toBe(0);
    expect(table[0]!.points).toBe(pointsFor(1) + pointsFor(2));
    expect(table[0]!.wins).toBe(1);
  });

  it('lists every human in the standings, each marked with their player number', () => {
    const champ = season({ players: 4, seed: 8, totalRaces: 2 });
    const track = buildTrack(champ);
    recordRace(champ, fakeResults([3, 1, 4, 2]), track, 3);
    recordRace(champ, fakeResults([2, 1, 5, 6]), track, 3);
    const table = standings(champ);
    expect(table.filter((r) => r.isPlayer).map((r) => r.player).sort()).toEqual([0, 1, 2, 3]);
    expect(table.filter((r) => !r.isPlayer).every((r) => r.player === -1)).toBe(true);
    const second = table.find((r) => r.player === 1)!;
    expect(second.wins).toBe(2);
    expect(second.points).toBe(pointsFor(1) * 2);
    expect(table[0]).toBe(second);
    expect(second.name).toBe('Second');
  });

  it('survives a JSON round trip (save and load)', () => {
    for (const players of [1, 3]) {
      const champ = season({ players, seed: 12 });
      champ.players[0]!.money = 4321;
      buyUpgrade(champ.players[0]!, 'armor');
      recordRace(champ, fakeResults(Array.from({ length: players }, (_, i) => 4 + i)), buildTrack(champ), 3);
      const copy = JSON.parse(JSON.stringify(champ)) as Championship;
      expect(copy).toEqual(champ);
      expect(standings(copy).map((r) => r.car)).toEqual(standings(champ).map((r) => r.car));
    }
  });
});

describe('saved championships', () => {
  const store = (value: unknown): void => {
    vi.stubGlobal('localStorage', {
      getItem: () => (value === undefined ? null : JSON.stringify(value)),
      setItem: () => undefined,
      removeItem: () => undefined,
    });
  };

  afterEach(() => vi.unstubAllGlobals());

  it('are accepted when real, and rejected when malformed before they can crash the title screen', () => {
    for (const players of [1, 2, 4]) {
      const champ = season({ players, seed: 6 });
      buyUpgrade(champ.players[0]!, 'armor');
      recordRace(champ, fakeResults(Array.from({ length: players }, (_, i) => 4 + i)), buildTrack(champ), 3);
      expect(isChampionship(JSON.parse(JSON.stringify(season({ players }))))).toBe(true);
      expect(isChampionship(JSON.parse(JSON.stringify(champ)))).toBe(true);
    }

    const champ = season({ players: 2, seed: 6 });
    recordRace(champ, fakeResults([4, 5]), buildTrack(champ), 3);
    const accepted = (damage: (c: any) => void): boolean => {
      const copy = JSON.parse(JSON.stringify(champ));
      damage(copy);
      return isChampionship(copy);
    };
    expect(accepted(() => undefined)).toBe(true);
    expect(accepted((c) => (c.players[1] = {}))).toBe(false);
    expect(accepted((c) => (c.players[0].modelId = 'toString'))).toBe(false);
    expect(accepted((c) => (c.players[0].upgrades.engine = 9))).toBe(false);
    expect(accepted((c) => delete c.players[1].earnings)).toBe(false);
    expect(accepted((c) => (c.players = []))).toBe(false);
    expect(accepted((c) => (c.players = [...c.players, ...c.players, ...c.players]))).toBe(false);
    expect(accepted((c) => (c.players = 'nobody'))).toBe(false);
    expect(accepted((c) => c.players.push(c.players[0]))).toBe(false);
    expect(accepted((c) => c.drivers.pop())).toBe(false);
    expect(accepted((c) => (c.drivers[3].skill = 'fast'))).toBe(false);
    expect(accepted((c) => (c.history[0].outcomes = null))).toBe(false);
    expect(accepted((c) => c.history[0].outcomes.pop())).toBe(false);
    expect(accepted((c) => (c.history[0].outcomes[1].total = 'lots'))).toBe(false);
    expect(accepted((c) => (c.round = c.totalRaces + 1))).toBe(false);
    expect(accepted((c) => (c.version = 99))).toBe(false);
    expect(isChampionship(null)).toBe(false);
    expect(isChampionship('save')).toBe(false);
  });

  it('from the single-player version load as a season of one', () => {
    const champ = fresh(31, 4);
    recordRace(champ, fakeResults([5], { cash: [200] }), buildTrack(champ), 3);
    const { players, history, ...rest } = champ;
    const { earnings, ...legacyPlayer } = players[0]!;
    const old = {
      ...rest,
      version: 1,
      player: legacyPlayer,
      totalEarnings: earnings,
      history: history.map(({ outcomes, ...others }) => ({ ...others, outcome: outcomes[0] })),
    };
    store(old);

    const loaded = loadChampionship();
    expect(loaded).not.toBeNull();
    expect(loaded!.version).toBe(2);
    expect(loaded!.players).toHaveLength(1);
    expect(loaded!.players[0]).toEqual(players[0]);
    expect(loaded!.players[0]!.earnings).toBeGreaterThan(0);
    expect(loaded!.history).toEqual(history);
    expect(loaded!.drivers).toEqual(champ.drivers);
    expect(standings(loaded!).map((r) => r.points)).toEqual(standings(champ).map((r) => r.points));
    expect('player' in loaded!).toBe(false);
    expect('totalEarnings' in loaded!).toBe(false);
  });

  it('are refused when an old save is damaged', () => {
    store({ version: 1, player: 'me' });
    expect(loadChampionship()).toBeNull();
    store({ version: 1 });
    expect(loadChampionship()).toBeNull();
    store(undefined);
    expect(loadChampionship()).toBeNull();
  });

  it('from before the flamethrower, oil slick and plasma cannon load, owning none of them', () => {
    const champ = fresh(33, 4);
    champ.players[0]!.weapons.laser = 3;
    const old = JSON.parse(JSON.stringify(champ));
    for (const player of old.players) for (const id of ['flame', 'oil', 'plasma']) delete player.weapons[id];
    store(old);
    const loaded = loadChampionship();
    expect(loaded).not.toBeNull();
    expect(loaded!.players[0]!.weapons).toEqual(champ.players[0]!.weapons);
    expect(loaded!.players[0]!.weapons.laser).toBe(3);
    expect(loaded!.players[0]!.weapons.plasma).toBe(0);

    old.players[0].weapons.gun = 99;
    store(old);
    expect(loadChampionship()).toBeNull();
  });

  it('from before the special wheels, the nitro and the shield load without them, and keep what was bought since', () => {
    const champ = season({ players: 2, seed: 36 });
    const old = JSON.parse(JSON.stringify(champ));
    for (const player of old.players) {
      delete player.wheels;
      delete player.nitro;
      delete player.weapons.shield;
    }
    store(old);
    const loaded = loadChampionship();
    expect(loaded).not.toBeNull();
    expect(loaded!.players.map((p) => [p.wheels, p.nitro, p.weapons.shield])).toEqual([[false, 0, 0], [false, 0, 0]]);

    old.players[0].wheels = true;
    old.players[0].nitro = 7;
    store(old);
    expect(loadChampionship()!.players[0]).toMatchObject({ wheels: true, nitro: 7 });
    // A boot that holds more than a car can carry, or wheels that are neither there nor not, is not a save of this game.
    for (const [field, wrong] of [['nitro', 11], ['nitro', 1.5], ['nitro', -1], ['wheels', 'yes']] as const) {
      const damaged = JSON.parse(JSON.stringify(old));
      damaged.players[0][field] = wrong;
      store(damaged);
      expect(loadChampionship(), `${field} ${wrong}`).toBeNull();
    }
  });

  it('from before the turbo jump load without jumps, and keep what was bought since', () => {
    const champ = season({ players: 2, seed: 37 });
    const old = JSON.parse(JSON.stringify(champ));
    for (const player of old.players) delete player.jumps;
    store(old);
    const loaded = loadChampionship();
    expect(loaded).not.toBeNull();
    expect(loaded!.players.map((p) => p.jumps)).toEqual([0, 0]);

    old.players[1].jumps = 3;
    store(old);
    expect(loadChampionship()!.players[1]!.jumps).toBe(3);
    for (const wrong of [6, 1.5, -1, 'many']) {
      const damaged = JSON.parse(JSON.stringify(old));
      damaged.players[1].jumps = wrong;
      store(damaged);
      expect(loadChampionship(), String(wrong)).toBeNull();
    }
  });

  it('from before the computer drivers had wallets load, with their results as they were', () => {
    const champ = season({ players: 2, seed: 38 });
    recordRace(champ, fakeResults([3, 8], { cash: [0, 0, 90] }), buildTrack(champ), 3);
    const old = JSON.parse(JSON.stringify(champ));
    for (const race of old.history) for (const result of race.positions) for (const field of ['earned', 'nitro', 'jumps']) delete result[field];
    store(old);
    const loaded = loadChampionship();
    expect(loaded).not.toBeNull();
    expect(loaded!.history[0]!.positions.every((p) => p.earned === undefined)).toBe(true);
    // The rivals can still be set up from it: what they won is worked out from where they finished.
    expect(opponentSetup(loaded!, loaded!.drivers[0]!, 1).nitro).toBeGreaterThanOrEqual(0);

    for (const [field, wrong] of [['earned', 'lots'], ['nitro', null], ['jumps', Infinity]] as const) {
      const damaged = JSON.parse(JSON.stringify(champ));
      damaged.history[0].positions[0][field] = wrong;
      expect(isChampionship(JSON.parse(JSON.stringify(damaged))), field).toBe(false);
    }
  });

  it('from before the drop key could carry bombs and oil load with mines on it, and keep what was mounted since', () => {
    const champ = season({ players: 2, seed: 35 });
    const old = JSON.parse(JSON.stringify(champ));
    for (const player of old.players) delete player.mine;
    store(old);
    const loaded = loadChampionship();
    expect(loaded).not.toBeNull();
    expect(loaded!.players.map((p) => p.mine)).toEqual(['mine', 'mine']);

    old.players[0].mine = 'bomb';
    store(old);
    expect(loadChampionship()!.players[0]!.mine).toBe('bomb');
    // Whatever it carries has to be something that can be dropped.
    for (const wrong of ['gun', 'missile', 'nothing']) {
      old.players[0].mine = wrong;
      store(old);
      expect(loadChampionship(), wrong).toBeNull();
    }
  });
});
