import { describe, expect, it } from 'vitest';
import {
  buildTrack,
  createRace,
  opponentSetup,
  recordRace,
  type Championship,
} from '../src/game/championship';
import {
  DIFFICULTIES,
  FIELD_SIZE,
  MAX_JUMPS,
  MAX_NITRO,
  UPGRADES,
  UPGRADE_ORDER,
  WEAPONS,
  WEAPON_ORDER,
  WHEELS_PRICE,
  prizeFor,
  type Difficulty,
} from '../src/game/data';
import { createSingleRace } from '../src/game/modes';
import type { RaceResultEntry } from '../src/game/race';
import { buildOf, rivalGarage } from '../src/game/rivals';
import { LOOKS, season } from './helpers/champ';

const DIFFICULTY_LIST: Difficulty[] = ['easy', 'normal', 'hard'];
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);

/** Results where the cars finish in the order given (first to last) and every car keeps what `left` says is in its boot. */
function results(order: number[], left: (car: number) => { nitro: number; jumps: number } = () => ({ nitro: 0, jumps: 0 })): RaceResultEntry[] {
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
    fastestLap: false,
    kills: 0,
    cash: 0,
    lapsDone: 3,
    nitroLeft: left(car).nitro,
    jumpsLeft: left(car).jumps,
  }));
}

/** Plays a race on paper: the cars finish in `order` and each keeps what `left` says. */
function play(champ: Championship, order: number[], left?: (car: number) => { nitro: number; jumps: number }): void {
  recordRace(champ, results(order, left), buildTrack(champ), 3);
}

/** Every car of the field in car order, with `first` at the front and `last` at the back. */
function orderWith(first: number, last: number): number[] {
  const rest = Array.from({ length: FIELD_SIZE }, (_, i) => i).filter((car) => car !== first && car !== last);
  return [first, ...rest, last];
}

/** What a car's equipment cost to buy, not counting what is used up: upgrades, weapons and the wheels. */
function spentOnKeeping(g: ReturnType<typeof rivalGarage>): number {
  const upgrades = sum(UPGRADE_ORDER.map((id) => sum(UPGRADES[id].costs.slice(0, g.upgrades[id]))));
  const weapons = sum(
    WEAPON_ORDER.map((id) => {
      const level = g.weapons[id];
      return level <= 0 ? 0 : WEAPONS[id].buyPrice + sum(WEAPONS[id].upgradePrices.slice(0, level - 1));
    }),
  );
  return upgrades + weapons + (g.wheels ? WHEELS_PRICE : 0);
}

describe('the computer drivers’ garages', () => {
  it('start the season with nothing special: nitro, turbo jumps, the shield and the wheels have to be earned', () => {
    for (const difficulty of DIFFICULTY_LIST) {
      for (let seed = 1; seed <= 6; seed++) {
        const champ = season({ seed, difficulty, totalRaces: 8 });
        for (const driver of champ.drivers) {
          const g = rivalGarage(champ, driver, 0);
          expect([g.nitro, g.jumps, g.weapons.shield, g.weapons.plasma, g.wheels], `${difficulty} ${seed} ${driver.name}`).toEqual([0, 0, 0, 0, false]);
        }
      }
    }
  });

  it('get nitro as the season goes on, then turbo jumps and a shield, and the wheels only to the richest', () => {
    const count = (round: number, pick: (g: ReturnType<typeof rivalGarage>) => boolean): number => {
      let n = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const champ = season({ seed, difficulty: 'normal', totalRaces: 10 });
        for (const driver of champ.drivers) if (pick(rivalGarage(champ, driver, round))) n++;
      }
      return n;
    };
    const all = 8 * 14;
    // Some have nitro after one race, nearly all by the fifth.
    expect(count(1, (g) => g.nitro > 0)).toBeGreaterThan(all * 0.15);
    expect(count(1, (g) => g.nitro > 0)).toBeLessThan(all * 0.8);
    expect(count(5, (g) => g.nitro > 0)).toBeGreaterThan(all * 0.7);
    // The jumps and the shield come later, and not to everyone.
    expect(count(1, (g) => g.jumps > 0 || g.weapons.shield > 0)).toBe(0);
    expect(count(8, (g) => g.jumps > 0)).toBeGreaterThan(all * 0.2);
    expect(count(8, (g) => g.weapons.shield > 0)).toBeGreaterThan(all * 0.2);
    expect(count(8, (g) => g.jumps > 0)).toBeLessThan(all * 0.9);
    // The wheels cost a fortune: nobody has them early.
    expect(count(2, (g) => g.wheels)).toBe(0);
  });

  it('spend what they earn and no more, at the same prices as the players', () => {
    for (const difficulty of DIFFICULTY_LIST) {
      for (let seed = 1; seed <= 4; seed++) {
        const champ = season({ seed, difficulty, totalRaces: 10 });
        for (const driver of champ.drivers) {
          for (const round of [0, 3, 6, 9]) {
            const g = rivalGarage(champ, driver, round);
            const label = `${difficulty} ${seed} ${driver.name} round ${round}`;
            expect(g.money, label).toBeGreaterThanOrEqual(0);
            expect(spentOnKeeping(g), label).toBeLessThanOrEqual(DIFFICULTIES[difficulty].aiStart + g.earnings + 1e-6);
            expect(g.nitro).toBeLessThanOrEqual(MAX_NITRO);
            expect(g.jumps).toBeLessThanOrEqual(MAX_JUMPS);
          }
        }
      }
    }
  });

  it('earn their money where they really finish: the winner of every race is richer, and stronger, than the last of every race', () => {
    const champ = season({ seed: 3, difficulty: 'normal', totalRaces: 8 });
    const [winner, loser] = [champ.drivers[0]!, champ.drivers[1]!];
    const rounds = 5;
    for (let round = 0; round < rounds; round++) play(champ, orderWith(winner.slot, loser.slot));
    const [rich, poor] = [rivalGarage(champ, winner, rounds), rivalGarage(champ, loser, rounds)];
    const budget = DIFFICULTIES.normal.aiBudget;
    expect(rich.earnings).toBeCloseTo(sum(Array.from({ length: rounds }, (_, q) => prizeFor(1, q))) * budget, 5);
    expect(poor.earnings).toBeCloseTo(sum(Array.from({ length: rounds }, (_, q) => prizeFor(FIELD_SIZE, q))) * budget, 5);
    expect(rich.earnings).toBeGreaterThan(poor.earnings * 5);
    const power = (g: ReturnType<typeof rivalGarage>): number => sum(UPGRADE_ORDER.map((id) => g.upgrades[id])) + g.nitro + g.jumps + g.weapons.shield * 2;
    expect(power(rich)).toBeGreaterThan(power(poor) + 3);
    expect(rich.upgrades.engine).toBeGreaterThan(poor.upgrades.engine);
  });

  it('count only their own results, not what the others did', () => {
    const [a, b] = [season({ seed: 8 }), season({ seed: 8 })];
    const driver = a.drivers[4]!;
    // The same finish for this driver, a different one for everybody else.
    const rest = Array.from({ length: FIELD_SIZE }, (_, i) => i).filter((car) => car !== driver.slot);
    for (let round = 0; round < 3; round++) {
      play(a, [...rest.slice(0, 6), driver.slot, ...rest.slice(6)]);
      play(b, [...rest.slice(0, 6).reverse(), driver.slot, ...rest.slice(6).reverse()]);
    }
    expect(rivalGarage(a, driver, 3)).toEqual(rivalGarage(b, driver, 3));
    expect(rivalGarage(a, a.drivers[7]!, 3)).not.toEqual(rivalGarage(b, b.drivers[7]!, 3));
  });

  it('keep the nitro and turbo jumps they did not burn, and replace what they did', () => {
    const find = (difficulty: Difficulty): { champ: Championship; slot: number; stock: number } => {
      for (let seed = 1; seed <= 20; seed++) {
        const champ = season({ seed, difficulty, totalRaces: 8 });
        play(champ, Array.from({ length: FIELD_SIZE }, (_, i) => i));
        for (const d of champ.drivers) {
          const stock = rivalGarage(champ, d, 1).nitro;
          if (stock >= 1) return { champ, slot: d.slot, stock };
        }
      }
      throw new Error('nobody bought nitro');
    };
    const { champ, slot, stock } = find('hard');
    // The second race: the driver earned nothing, so the garage at the third is what the boot held when it ended.
    const kept = JSON.parse(JSON.stringify(champ)) as Championship;
    const burned = JSON.parse(JSON.stringify(champ)) as Championship;
    for (const [c, left] of [[kept, stock], [burned, 0]] as const) {
      play(c, Array.from({ length: FIELD_SIZE }, (_, i) => i), (car) => ({ nitro: car === slot ? left : 0, jumps: 0 }));
      c.history[1]!.positions.find((p) => p.car === slot)!.earned = 0;
    }
    const driver = champ.drivers.find((d) => d.slot === slot)!;
    expect(rivalGarage(kept, driver, 2).nitro).toBe(stock);
    expect(rivalGarage(burned, driver, 2).nitro).toBe(0);
  });

  it('work for seasons saved before the rivals had wallets, from where they finished', () => {
    const modern = season({ seed: 12, difficulty: 'hard', totalRaces: 8 });
    const old = season({ seed: 12, difficulty: 'hard', totalRaces: 8 });
    for (let round = 0; round < 4; round++) {
      play(modern, Array.from({ length: FIELD_SIZE }, (_, i) => (i + round * 3) % FIELD_SIZE));
      play(old, Array.from({ length: FIELD_SIZE }, (_, i) => (i + round * 3) % FIELD_SIZE));
    }
    for (const race of old.history) for (const result of race.positions) for (const field of ['earned', 'nitro', 'jumps'] as const) delete result[field];
    for (const driver of modern.drivers) {
      expect(rivalGarage(old, driver, 4), driver.name).toEqual(rivalGarage(modern, driver, 4));
    }
  });

  it('are the same every time and leave the season alone', () => {
    const champ = season({ seed: 14, difficulty: 'hard', totalRaces: 8 });
    play(champ, Array.from({ length: FIELD_SIZE }, (_, i) => i));
    const before = JSON.stringify(champ);
    for (const driver of champ.drivers) expect(rivalGarage(champ, driver, 3)).toEqual(rivalGarage(champ, driver, 3));
    expect(JSON.stringify(champ)).toBe(before);
  });

  it('give the plasma cannon they bought a place on the car, whatever their style, and never on both slots', () => {
    const tally: Record<string, { owned: number; mounted: number }> = {
      racer: { owned: 0, mounted: 0 },
      brawler: { owned: 0, mounted: 0 },
      defender: { owned: 0, mounted: 0 },
    };
    for (let seed = 1; seed <= 30; seed++) {
      const champ = season({ seed, difficulty: 'hard', totalRaces: 10 });
      for (const driver of champ.drivers) {
        for (const round of [6, 7, 8, 9]) {
          const setup = opponentSetup(champ, driver, round);
          expect(setup.front === 'plasma' && setup.rear === 'plasma').toBe(false);
          if (rivalGarage(champ, driver, round).weapons.plasma === 0) continue;
          const row = tally[buildOf(champ, driver)]!;
          row.owned++;
          if (setup.front === 'plasma' || setup.rear === 'plasma') row.mounted++;
        }
      }
    }
    for (const [build, { owned, mounted }] of Object.entries(tally)) {
      expect(owned, build).toBeGreaterThan(5);
      expect(mounted / owned, build).toBeGreaterThan(0.5);
    }
  });

  it('give every kind of driver its own way of spending', () => {
    const builds = new Set<string>();
    for (let seed = 1; seed <= 4; seed++) {
      const champ = season({ seed });
      for (const d of champ.drivers) builds.add(buildOf(champ, d));
    }
    expect([...builds].sort()).toEqual(['brawler', 'defender', 'racer']);
  });
});

describe('the computer drivers’ cars', () => {
  it('carry what was bought, the weapons they own, and the shield in place of the mines', () => {
    for (const difficulty of DIFFICULTY_LIST) {
      for (let seed = 1; seed <= 4; seed++) {
        const champ = season({ seed, difficulty, totalRaces: 10 });
        for (const driver of champ.drivers) {
          const round = 8;
          const garage = rivalGarage(champ, driver, round);
          const setup = opponentSetup(champ, driver, round);
          const label = `${difficulty} ${seed} ${driver.name}`;
          expect([setup.nitro, setup.jumps, setup.wheels], label).toEqual([garage.nitro, garage.jumps, garage.wheels]);
          expect(setup.upgrades, label).toEqual(garage.upgrades);
          expect(garage.weapons[setup.front], label).toBeGreaterThan(0);
          expect(garage.weapons[setup.rear], label).toBeGreaterThan(0);
          expect(WEAPONS[setup.front].mounts, label).toContain('front');
          expect(WEAPONS[setup.rear].mounts, label).toContain('rear');
          expect(setup.mine, label).toBe(garage.weapons.shield > 0 ? 'shield' : 'mine');
          expect(setup.human).toBe(false);
        }
      }
    }
  });

  it('go to the grid with it: a race starts with what the garage says', () => {
    const champ = season({ seed: 5, difficulty: 'hard', totalRaces: 8 });
    for (let round = 0; round < 4; round++) play(champ, Array.from({ length: FIELD_SIZE }, (_, i) => (i + round * 5) % FIELD_SIZE));
    const race = createRace(champ, buildTrack(champ));
    let equipped = 0;
    for (const driver of champ.drivers) {
      const car = race.cars[driver.slot]!;
      const setup = opponentSetup(champ, driver);
      expect([car.nitro, car.jumps, car.wheels, car.mine]).toEqual([setup.nitro, setup.jumps, setup.wheels ?? false, setup.mine]);
      if (car.nitro > 0) equipped++;
    }
    expect(equipped).toBeGreaterThan(5);
  });

  it('carry no special equipment in practice, however far into a season they stand for', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const champ = season({ seed, difficulty: 'hard', totalRaces: 10 });
      for (const driver of champ.drivers) {
        const target = opponentSetup(champ, driver, 9, true);
        expect([target.nitro, target.jumps, target.wheels ?? false, target.mine]).toEqual([0, 0, false, 'mine']);
        expect(target.front).not.toBe('shield');
        expect(target.rear).not.toBe('shield');
      }
    }
  });

  it('are stronger in a single race on a harder setting, with nitro for some of them', () => {
    const rivals = (difficulty: Difficulty) => createSingleRace({ players: LOOKS.slice(0, 1), difficulty, laps: 2, theme: 'meadow', budget: 0, seed: 4 });
    const field = (difficulty: Difficulty) => {
      const { champ, rules } = rivals(difficulty);
      return champ.drivers.map((d) => opponentSetup(champ, d, rules.strength));
    };
    const hard = field('hard');
    const easy = field('easy');
    expect(sum(hard.map((s) => s.nitro ?? 0))).toBeGreaterThan(sum(easy.map((s) => s.nitro ?? 0)));
    expect(sum(hard.map((s) => s.upgrades.engine))).toBeGreaterThan(sum(easy.map((s) => s.upgrades.engine)));
    expect(hard.some((s) => (s.nitro ?? 0) > 0)).toBe(true);
  });
});
