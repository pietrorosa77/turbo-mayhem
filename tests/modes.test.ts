import { describe, expect, it } from 'vitest';
import { buildTrack, createRace, lapsFor, opponentSetup, raceLaps } from '../src/game/championship';
import { FIELD_SIZE, INFINITE_MONEY, MAX_JUMPS, MAX_NITRO, MAX_UPGRADE_LEVEL, MAX_WEAPON_LEVEL, SIM_DT, THEME_ORDER, UPGRADE_ORDER, WEAPON_ORDER, WHEELS_PRICE, isInfiniteMoney, type ThemeId } from '../src/game/data';
import {
  BUDGET_CHOICES,
  MIN_CARS,
  TARGET_CHOICES,
  carsAfterPlayersChange,
  clampCars,
  createPractice,
  createSingleRace,
  isDeathRace,
  minCars,
  stepCars,
  type RaceRules,
} from '../src/game/modes';
import type { Race, RaceEvent } from '../src/game/race';
import { fireWeapon } from '../src/game/weapons';
import { LOOKS, season } from './helpers/champ';

function singleRace(overrides: Partial<Parameters<typeof createSingleRace>[0]> = {}) {
  const session = createSingleRace({ players: LOOKS.slice(0, 1), difficulty: 'normal', laps: 0, theme: 'random', budget: 5000, seed: 9, ...overrides });
  const track = buildTrack(session.champ, 0, session.rules.theme);
  return { ...session, track, race: createRace(session.champ, track, { rules: session.rules }) };
}

function practice(players = 1, targets = 6, fightBack = false) {
  const session = createPractice({ players: LOOKS.slice(0, players), theme: 'meadow', targets, fightBack, seed: 7 });
  const track = buildTrack(session.champ, 0, session.rules.theme);
  return { ...session, track, race: createRace(session.champ, track, { rules: session.rules }) };
}

/** Runs the countdown so the lights are out. */
function go(race: Race): void {
  while (race.phase === 'countdown') race.step();
}

describe('single race', () => {
  it('is a season of one race, with the cash the players asked for', () => {
    for (const budget of BUDGET_CHOICES) {
      const { champ, rules } = singleRace({ budget, players: LOOKS.slice(0, 2) });
      expect(champ.totalRaces).toBe(1);
      expect(champ.round).toBe(0);
      expect(rules.mode).toBe('race');
      expect(rules.practice).toBeNull();
      for (const player of champ.players) expect(player.money).toBe(budget);
    }
  });

  it('keeps the secret driver names working', () => {
    const rich = createSingleRace({ players: [{ ...LOOKS[0]!, name: 'pietro' }], difficulty: 'normal', laps: 0, theme: 'random', budget: 0 });
    expect(isInfiniteMoney(rich.champ.players[0]!.money)).toBe(true);
    const maxed = createSingleRace({ players: [{ ...LOOKS[0]!, name: 'champion' }], difficulty: 'normal', laps: 0, theme: 'random', budget: 0 });
    expect(WEAPON_ORDER.every((id) => maxed.champ.players[0]!.weapons[id] === MAX_WEAPON_LEVEL)).toBe(true);
    expect([maxed.champ.players[0]!.wheels, maxed.champ.players[0]!.nitro, maxed.champ.players[0]!.jumps]).toEqual([true, MAX_NITRO, MAX_JUMPS]);
  });

  it('lets the players afford the special wheels with one of the cash choices, and starts nobody with them', () => {
    expect(Math.max(...BUDGET_CHOICES.filter((budget) => budget < INFINITE_MONEY))).toBeGreaterThanOrEqual(WHEELS_PRICE);
    const { champ } = singleRace({ budget: 0, players: LOOKS.slice(0, 2) });
    expect(champ.players.map((p) => [p.wheels, p.nitro, p.jumps])).toEqual([[false, 0, 0], [false, 0, 0]]);
  });

  it('runs the number of laps that was chosen, or what the track suggests', () => {
    const chosen = singleRace({ laps: 2 });
    expect(chosen.race.laps).toBe(2);
    const auto = singleRace({ laps: 0 });
    expect(auto.race.laps).toBe(lapsFor(auto.track));
    expect(raceLaps(auto.track, null)).toBe(lapsFor(auto.track));
  });

  it('is run on the kind of track that was chosen, or any of them for a random one', () => {
    for (const theme of THEME_ORDER) {
      const { track, rules } = singleRace({ theme });
      expect(rules.theme).toBe(theme);
      expect(track.theme).toBe(theme);
    }
    const seen = new Set<ThemeId>();
    for (let seed = 1; seed <= 40; seed++) seen.add(singleRace({ theme: 'random', seed }).rules.theme);
    expect(seen.size).toBeGreaterThanOrEqual(4);
    expect(singleRace({ theme: 'random', seed: 3 }).rules.theme).toBe(singleRace({ theme: 'random', seed: 3 }).rules.theme);
  });

  it('is a full field, and the computer is stronger on a harder setting', () => {
    const strength = (difficulty: 'easy' | 'normal' | 'hard'): number => {
      const { race } = singleRace({ difficulty });
      expect(race.cars).toHaveLength(FIELD_SIZE);
      const rivals = race.cars.filter((c) => !c.human);
      return rivals.reduce((sum, c) => sum + c.spec.topSpeed, 0) / rivals.length;
    };
    expect(strength('easy')).toBeLessThan(strength('hard'));
  });

  it('never gives the computer the plasma cannon', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const { race } = singleRace({ difficulty });
      expect(race.cars.some((c) => c.front === 'plasma' || c.rear === 'plasma')).toBe(false);
    }
  });

  it('has the cars that were asked for, the people in the first places and computer drivers in the rest', () => {
    for (const [players, cars] of [[1, 2], [1, 7], [2, 9], [3, FIELD_SIZE], [4, 4]] as const) {
      const { race, rules } = singleRace({ players: LOOKS.slice(0, players), cars });
      expect(rules.cars).toBe(cars);
      expect(race.cars.map((c) => c.index)).toEqual(Array.from({ length: cars }, (_, i) => i));
      expect(race.humans).toHaveLength(players);
      expect(race.cars.map((c) => c.human)).toEqual(Array.from({ length: cars }, (_, i) => i < players));
      expect(race.order).toHaveLength(cars);
      expect(race.results().map((r) => r.position)).toEqual(Array.from({ length: cars }, (_, i) => i + 1));
    }
  });

  it('keeps every car on a grid place of its own, however few cars race', () => {
    for (const cars of [2, 3, 6, FIELD_SIZE]) {
      const { race } = singleRace({ cars });
      expect(new Set(race.cars.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`)).size).toBe(cars);
    }
  });

  it('has a smaller field of the same computer drivers, whatever the number of cars', () => {
    const small = singleRace({ cars: 5, seed: 21 });
    const big = singleRace({ seed: 21 });
    const names = (race: Race): string[] => race.cars.filter((c) => !c.human).map((c) => c.name);
    expect(names(small.race)).toHaveLength(4);
    expect(names(big.race).slice(0, 4)).toEqual(names(small.race));
  });

  it('puts the number of cars in the range the people allow, and the whole grid when it is not asked', () => {
    expect(singleRace().rules.cars).toBe(FIELD_SIZE);
    expect(singleRace({ cars: 1 }).rules.cars).toBe(MIN_CARS);
    expect(singleRace({ cars: 999 }).rules.cars).toBe(FIELD_SIZE);
    expect(singleRace({ cars: Number.NaN }).rules.cars).toBe(FIELD_SIZE);
    expect(singleRace({ players: LOOKS.slice(0, 4), cars: 2 }).race.cars).toHaveLength(4);
  });

  it('brings the same track and the same computer drivers back for the same seed and scenery, and another for another seed', () => {
    const first = singleRace({ seed: 424242, theme: 'arctic' });
    const again = singleRace({ seed: 424242, theme: 'arctic' });
    const other = singleRace({ seed: 424243, theme: 'arctic' });
    expect(first.rules.theme).toBe('arctic');
    expect(again.track.length).toBe(first.track.length);
    expect(Array.from(again.track.x.slice(0, 20))).toEqual(Array.from(first.track.x.slice(0, 20)));
    expect(again.champ.drivers.map((d) => d.name)).toEqual(first.champ.drivers.map((d) => d.name));
    expect(other.track.length).not.toBe(first.track.length);
    // What a code stands for is what a race of that seed is: the very seed of its championship.
    expect(first.champ.seed).toBe(424242);
  });

  it('keeps the width of the road it was asked for (a track code brings one), and says nothing when it was not asked', () => {
    expect(singleRace().rules.width).toBeUndefined();
    for (const width of ['normal', 'wide', 'extra'] as const) expect(singleRace({ width }).rules.width).toBe(width);
    expect(practice().rules.width).toBeUndefined();
  });
});

describe('the number of cars in a race', () => {
  it('goes from two (or as many as there are people) to the whole grid', () => {
    expect([1, 2, 3, 4].map(minCars)).toEqual([2, 2, 3, 4]);
    expect(clampCars(0, 1)).toBe(2);
    expect(clampCars(2.4, 1)).toBe(2);
    expect(clampCars(2, 4)).toBe(4);
    expect(clampCars(99, 1)).toBe(FIELD_SIZE);
    expect(clampCars(Number.NaN, 2)).toBe(FIELD_SIZE);
  });

  it('can be stepped through from the fewest to the most, and round again', () => {
    for (const players of [1, 4]) {
      const first = minCars(players);
      const seen: number[] = [];
      let cars = first;
      do {
        seen.push(cars);
        cars = stepCars(cars, 1, players);
      } while (cars !== first && seen.length <= FIELD_SIZE);
      expect(seen).toEqual(Array.from({ length: FIELD_SIZE - first + 1 }, (_, i) => first + i));
      expect(stepCars(first, -1, players)).toBe(FIELD_SIZE);
      expect(stepCars(FIELD_SIZE, 1, players)).toBe(first);
    }
    // A number that fell below what the people need starts from the fewest they can have.
    expect(stepCars(2, 1, 4)).toBe(5);
  });

  it('lets a field of only people grow and shrink with them, and leaves any other field alone', () => {
    expect(carsAfterPlayersChange(2, 2, 3)).toBe(3);
    expect(carsAfterPlayersChange(3, 3, 4)).toBe(4);
    expect(carsAfterPlayersChange(4, 4, 2)).toBe(2);
    expect(carsAfterPlayersChange(FIELD_SIZE, 1, 2)).toBe(FIELD_SIZE);
    expect(carsAfterPlayersChange(6, 2, 4)).toBe(6);
    expect(carsAfterPlayersChange(5, 4, 2)).toBe(5);
    // Nobody races alone: one person left in a field of people has an opponent.
    expect(carsAfterPlayersChange(4, 4, 1)).toBe(2);
    expect(carsAfterPlayersChange(5, 4, 4)).toBe(5);
    expect(carsAfterPlayersChange(4, 4, 4)).toBe(4);
  });

  it('is a death race with two or more people and no computer cars, and only for a single race', () => {
    expect(isDeathRace({ mode: 'race', cars: 2 }, 2)).toBe(true);
    expect(isDeathRace({ mode: 'race', cars: 4 }, 4)).toBe(true);
    expect(isDeathRace({ mode: 'race', cars: 4 }, 3)).toBe(false);
    expect(isDeathRace({ mode: 'race', cars: FIELD_SIZE }, 4)).toBe(false);
    expect(isDeathRace({ mode: 'race', cars: 2 }, 1)).toBe(false);
    expect(isDeathRace({ mode: 'practice', cars: 4 }, 4)).toBe(false);
    expect(isDeathRace(null, 4)).toBe(false);
  });
});

describe('a death race', () => {
  const deathRace = (players: number) => singleRace({ players: LOOKS.slice(0, players), cars: players, laps: 2, seed: 5 });

  it('has nothing but people in it', () => {
    for (const players of [2, 3, 4]) {
      const { race, rules } = deathRace(players);
      expect(isDeathRace(rules, players)).toBe(true);
      expect(race.cars).toHaveLength(players);
      expect(race.cars.every((c) => c.human)).toBe(true);
      expect(race.cars.map((c) => c.name)).toEqual(LOOKS.slice(0, players).map((p) => p.name));
    }
  });

  it('is over as soon as the last player is home, and has a place for each of them', () => {
    const { race } = deathRace(4);
    for (const human of race.humans) human.car.autopilot = true;
    while (race.phase !== 'over' && race.time < 400) race.step(SIM_DT);
    expect(race.phase).toBe('over');
    expect(race.humans.every((h) => h.car.finished)).toBe(true);
    const results = race.results();
    expect(results.map((r) => r.position)).toEqual([1, 2, 3, 4]);
    expect(results.map((r) => r.car).sort()).toEqual([0, 1, 2, 3]);
    expect(new Set(race.humans.map((h) => h.car.finishPos)).size).toBe(4);
  });

  it('waits for a player who is still on the road', () => {
    const { race } = deathRace(2);
    const [first, second] = race.humans as [(typeof race.humans)[number], (typeof race.humans)[number]];
    first.car.autopilot = true;
    while (race.phase !== 'over' && race.time < 400 && !first.car.finished) race.step(SIM_DT);
    expect(first.car.finished).toBe(true);
    for (let i = 0; i < 20 / SIM_DT; i++) race.step(SIM_DT);
    expect(race.phase).toBe('running');
    second.car.autopilot = true;
    while (race.phase !== 'over' && race.time < 800) race.step(SIM_DT);
    expect(race.phase).toBe('over');
    expect(second.car.finished).toBe(true);
  });
});

describe('the plasma cannon among the computer drivers', () => {
  const owners = (difficulty: 'easy' | 'normal' | 'hard', round: number): number => {
    let n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const champ = season({ seed, difficulty, totalRaces: 10 });
      for (const d of champ.drivers) {
        const setup = opponentSetup(champ, d, round);
        if (setup.front === 'plasma' || setup.rear === 'plasma') n++;
      }
    }
    return n;
  };

  it('is only theirs on the hardest setting, late in a season', () => {
    expect(owners('easy', 9)).toBe(0);
    expect(owners('normal', 9)).toBe(0);
    expect(owners('hard', 3)).toBe(0);
    expect(owners('hard', 9)).toBeGreaterThan(0);
  });
});

describe('practice', () => {
  it('gives every player a fully upgraded car with every weapon, the special wheels, nitro and turbo jumps', () => {
    const { champ, rules } = practice(2);
    expect(rules.mode).toBe('practice');
    for (const player of champ.players) {
      expect(WEAPON_ORDER.every((id) => player.weapons[id] === MAX_WEAPON_LEVEL)).toBe(true);
      expect(UPGRADE_ORDER.every((id) => player.upgrades[id] === MAX_UPGRADE_LEVEL)).toBe(true);
      expect([player.wheels, player.nitro, player.jumps]).toEqual([true, MAX_NITRO, MAX_JUMPS]);
    }
  });

  it('never runs out of nitro', () => {
    const { race } = practice();
    go(race);
    const car = race.humans[0]!.car;
    for (let i = 0; i < 15; i++) {
      car.igniteNitro();
      car.nitroTime = 0;
      race.step();
    }
    expect(car.nitro).toBe(MAX_NITRO);
  });

  it('has the players and as many computer cars as were asked for, and the players start at the back', () => {
    for (const targets of TARGET_CHOICES) {
      const { race, rules } = practice(2, targets);
      expect(race.cars).toHaveLength(2 + Math.min(targets, FIELD_SIZE - 2));
      expect(rules.cars).toBe(race.cars.length);
      expect(race.order.slice(-2).every((c) => c.human)).toBe(true);
    }
  });

  it('never has more cars than the grid has places', () => {
    const { rules, race } = practice(4, 14);
    expect(rules.practice!.targets).toBe(FIELD_SIZE - 4);
    expect(race.cars).toHaveLength(FIELD_SIZE);
  });

  it('never ends, however far the cars have got', () => {
    const { race } = practice();
    go(race);
    for (const car of race.cars) car.finished = true;
    for (let i = 0; i < 600; i++) race.step();
    expect(race.phase).toBe('running');

    const normal = createRace(season({ seed: 2 }), buildTrack(season({ seed: 2 })));
    go(normal);
    for (const car of normal.cars) car.finished = true;
    normal.step();
    expect(normal.phase).toBe('over');
  });

  it('never runs out of ammunition, for the players or for the computer cars', () => {
    const { race } = practice();
    go(race);
    const car = race.humans[0]!.car;
    car.ammo.front = 1;
    car.cooldown.front = 0;
    expect(fireWeapon(race, car, 'front')).toBe(true);
    expect(car.ammo.front).toBe(0);
    race.step();
    expect(car.ammo.front).toBe(car.stats('front').maxAmmo);

    const rival = race.cars.find((c) => !c.human)!;
    rival.ammo.front = 0;
    rival.ammo.rear = 0;
    race.step();
    expect(rival.ammo.front).toBe(rival.stats('front').maxAmmo);
    expect(rival.ammo.rear).toBe(rival.stats('rear').maxAmmo);

    const normal = createRace(season({ seed: 2 }), buildTrack(season({ seed: 2 })));
    go(normal);
    const other = normal.humans[0]!.car;
    other.ammo.front = 0;
    normal.step();
    expect(other.ammo.front).toBe(0);
  });

  it('has computer cars that only shoot back when asked to', () => {
    const shots = (fightBack: boolean): number => {
      const { race } = practice(1, 10, fightBack);
      let fired = 0;
      race.onEvent = (e: RaceEvent) => {
        if (e.type === 'shot' && !race.cars[e.car]!.human) fired++;
      };
      for (let t = 0; t < 90; t += 1 / 120) race.step();
      return fired;
    };
    expect(shots(false)).toBe(0);
    expect(shots(true)).toBeGreaterThan(0);
  });

  it('lets a player swap weapons in the middle of the session', () => {
    const { race } = practice();
    const car = race.humans[0]!.car;
    car.cooldown.front = 3;
    car.cooldown.mine = 3;
    car.setLoadout('plasma', 'oil', 'bomb', { ...car.levels, plasma: 2 });
    expect([car.front, car.rear, car.mine, car.levels.plasma]).toEqual(['plasma', 'oil', 'bomb', 2]);
    expect(car.ammo.front).toBe(car.stats('front').maxAmmo);
    expect(car.ammo.mine).toBe(car.stats('mine').maxAmmo);
    expect(car.cooldown.front).toBe(0);
    expect(car.cooldown.mine).toBe(0);
  });
});

describe('race rules', () => {
  it('make a championship race the usual one', () => {
    const rules: RaceRules | null = null;
    const champ = season({ seed: 4 });
    const track = buildTrack(champ);
    expect(raceLaps(track, rules)).toBe(lapsFor(track));
    expect(createRace(champ, track, { rules }).cars).toHaveLength(FIELD_SIZE);
  });
});
