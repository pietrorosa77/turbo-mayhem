import { describe, expect, it } from 'vitest';
import type { Car } from '../src/game/car';
import { buildTrack, createRace, type RaceOptions } from '../src/game/championship';
import { SHIELD_TIME, SIM_DT, THEME_ORDER } from '../src/game/data';
import {
  MYSTERY_CASH,
  MYSTERY_PRIZES,
  MYSTERY_REPAIR_SHARE,
  MYSTERY_RESPAWN,
  MYSTERY_TURBO_TIME,
  type MysteryPrize,
  type Pickup,
  type Race,
  type RaceEvent,
} from '../src/game/race';
import { TrackLocation } from '../src/game/track';
import { season } from './helpers/champ';

type MysteryEvent = Extract<RaceEvent, { type: 'mystery' }>;

describe('where the mystery crates go', () => {
  it('are only on a race that asks for them', () => {
    const champ = season({ seed: 3 });
    const track = buildTrack(champ);
    expect(createRace(champ, track).pickups.some((p) => p.kind === 'mystery')).toBe(false);
    expect(createRace(champ, track, { mystery: false }).pickups.some((p) => p.kind === 'mystery')).toBe(false);
    expect(createRace(champ, track, { mystery: true }).pickups.some((p) => p.kind === 'mystery')).toBe(true);
  });

  it('lie two to four to a track, on the road, off the other pickups and the pads, and the others stay where they were', () => {
    const where = new TrackLocation();
    for (let round = 0; round < THEME_ORDER.length; round++) {
      for (const seed of [1, 2, 3]) {
        const champ = season({ seed });
        champ.round = round;
        const track = buildTrack(champ);
        const plain = createRace(champ, track);
        const race = createRace(champ, track, { mystery: true, hazards: true });
        const crates = race.pickups.filter((p) => p.kind === 'mystery');
        const label = `${track.name} seed ${seed}`;
        expect(crates.length, label).toBeGreaterThanOrEqual(2);
        expect(crates.length, label).toBeLessThanOrEqual(4);
        expect(race.pickups.filter((p) => p.kind !== 'mystery'), label).toEqual(plain.pickups);
        expect(createRace(champ, track, { mystery: true, hazards: true }).pickups, label).toEqual(race.pickups);
        for (const crate of crates) {
          expect(crate.value).toBe(0);
          for (const other of race.pickups) {
            if (other !== crate) expect(Math.hypot(other.x - crate.x, other.y - crate.y), label).toBeGreaterThanOrEqual(100);
          }
          for (const pad of race.pads) expect(Math.hypot(pad.x - crate.x, pad.y - crate.y), label).toBeGreaterThanOrEqual(pad.halfLength + 70);
          track.locate(crate.x, crate.y, -1, where);
          expect(where.dist, label).toBeLessThan(where.hw);
          expect(where.s, label).toBeGreaterThan(800);
          expect(where.s, label).toBeLessThan(track.length - 1400);
        }
      }
    }
  });
});

function newRace(seed = 5, opts: RaceOptions = { mystery: true }): { race: Race; car: Car; crate: Pickup; events: RaceEvent[] } {
  const champ = season({ seed });
  const race = createRace(champ, buildTrack(champ), opts);
  const events: RaceEvent[] = [];
  race.onEvent = (e) => events.push(e);
  race.phase = 'running';
  return { race, car: race.humans[0]!.car, crate: race.pickups.find((p) => p.kind === 'mystery')!, events };
}

/** Makes the next crate that is opened hold `prize`, by what the dice of the race say. */
function force(race: Race, prize: MysteryPrize): void {
  let before = 0;
  for (const option of MYSTERY_PRIZES) {
    if (option.prize === prize) break;
    before += option.weight;
  }
  const weight = MYSTERY_PRIZES.find((o) => o.prize === prize)!.weight;
  (race as unknown as { mysteryRng: { range: (min: number, max: number) => number } }).mysteryRng.range = () => before + weight / 2;
}

/** Puts the car, battered and empty-handed, on the crate (which is closed again if it was open), and runs a step. */
function open(race: Race, car: Car, crate: Pickup, events: RaceEvent[]): MysteryEvent | undefined {
  crate.active = true;
  crate.respawn = 0;
  car.place(crate.x, crate.y, 0);
  car.vx = 0;
  car.vy = 0;
  car.state = 'racing';
  car.air = 0;
  car.hp = car.spec.maxHp * 0.2;
  car.shield = 0;
  car.boost = 0;
  car.cash = 0;
  car.ammo = { front: 0, rear: 0, mine: 0 };
  car.nitro = 3;
  car.jumps = 2;
  race.track.locate(car.x, car.y, -1, car.loc);
  car.seg = car.loc.seg;
  events.length = 0;
  race.step(SIM_DT);
  return events.find((e): e is MysteryEvent => e.type === 'mystery');
}

/** Which of the five things a crate can hold the car has been given: it should be exactly one. */
function given(car: Car): MysteryPrize[] {
  const all: Record<MysteryPrize, boolean> = {
    shield: car.shield > 0,
    turbo: car.boost > 0,
    repair: car.hp > car.spec.maxHp * 0.2 + 1e-9,
    ammo: car.ammo.front > 0 || car.ammo.rear > 0 || car.ammo.mine > 0,
    cash: car.cash > 0,
  };
  return (Object.keys(all) as MysteryPrize[]).filter((prize) => all[prize]);
}

describe('opening a mystery crate', () => {
  it('gives one prize, used on the spot, and closes the crate for a while', () => {
    const { race, car, crate, events } = newRace();
    const seen = new Set<MysteryPrize>();
    for (let i = 0; i < 40; i++) {
      const event = open(race, car, crate, events);
      expect(event, `opening ${i}`).toBeDefined();
      seen.add(event!.prize);
      expect(given(car), `opening ${i}`).toEqual([event!.prize]);
      expect(crate.active).toBe(false);
      expect(crate.respawn).toBe(MYSTERY_RESPAWN);
      expect(events.filter((e) => e.type === 'pickup')).toHaveLength(0);
      expect([event!.x, event!.y]).toEqual([crate.x, crate.y]);
      // Nothing that a car brings from race to race is touched.
      expect([car.nitro, car.jumps]).toEqual([3, 2]);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it('is a shield of the usual length, a free turbo, armor, full magazines or cash, as asked', () => {
    const { race, car, crate, events } = newRace();
    const effects: Record<MysteryPrize, () => void> = {
      shield: () => {
        expect(car.shield).toBe(SHIELD_TIME);
      },
      turbo: () => {
        expect(car.boost).toBe(MYSTERY_TURBO_TIME);
        expect(car.pushTime).toBeGreaterThan(0);
      },
      repair: () => {
        expect(car.hp).toBeCloseTo(car.spec.maxHp * (0.2 + MYSTERY_REPAIR_SHARE), 6);
      },
      ammo: () => {
        for (const slot of ['front', 'rear', 'mine'] as const) expect(car.ammo[slot], slot).toBe(car.stats(slot).maxAmmo);
      },
      cash: () => {
        expect(MYSTERY_CASH).toContain(car.cash);
      },
    };
    for (const { prize } of MYSTERY_PRIZES) {
      force(race, prize);
      const event = open(race, car, crate, events);
      expect(event?.prize, prize).toBe(prize);
      expect(given(car), prize).toEqual([prize]);
      effects[prize]();
      if (prize === 'shield') expect(event!.amount).toBe(SHIELD_TIME);
      if (prize === 'turbo') expect(event!.amount).toBe(MYSTERY_TURBO_TIME);
      if (prize === 'repair') expect(event!.amount).toBe(MYSTERY_REPAIR_SHARE);
      if (prize === 'cash') expect(event!.amount).toBe(car.cash);
    }
  });

  it('never gives a car more than it can hold, or less than it has', () => {
    const { race, car, crate, events } = newRace();
    force(race, 'repair');
    open(race, car, crate, events);
    car.hp = car.spec.maxHp * 0.9;
    crate.active = true;
    race.step(SIM_DT);
    expect(car.hp).toBe(car.spec.maxHp);

    force(race, 'shield');
    open(race, car, crate, events);
    car.shield = 7;
    crate.active = true;
    race.step(SIM_DT);
    expect(car.shield).toBeGreaterThan(6.9);

    force(race, 'turbo');
    open(race, car, crate, events);
    car.boost = 5;
    crate.active = true;
    race.step(SIM_DT);
    expect(car.boost).toBeGreaterThan(4.9);
  });

  it('comes in the proportions the weights give, over a great many crates', () => {
    const { race, car, crate, events } = newRace(8);
    const tally = new Map<MysteryPrize, number>();
    const draws = 600;
    for (let i = 0; i < draws; i++) {
      const event = open(race, car, crate, events)!;
      tally.set(event.prize, (tally.get(event.prize) ?? 0) + 1);
    }
    const total = MYSTERY_PRIZES.reduce((sum, o) => sum + o.weight, 0);
    for (const { prize, weight } of MYSTERY_PRIZES) {
      const expected = (weight / total) * draws;
      expect(tally.get(prize) ?? 0, prize).toBeGreaterThan(expected * 0.6);
      expect(tally.get(prize) ?? 0, prize).toBeLessThan(expected * 1.4);
    }
  });

  it('is not opened by a car in the air or wrecked, only by one on the road', () => {
    const { race, car, crate, events } = newRace();
    for (const spoil of [(c: Car) => (c.air = 0.5), (c: Car) => ((c.state = 'wrecked'), (c.wreckTimer = 2))]) {
      crate.active = true;
      car.place(crate.x, crate.y, 0);
      car.state = 'racing';
      car.air = 0;
      spoil(car);
      events.length = 0;
      race.step(SIM_DT);
      expect(crate.active).toBe(true);
      expect(events.filter((e) => e.type === 'mystery')).toHaveLength(0);
    }
  });

  it('comes back after twenty seconds, and not before', () => {
    const { race, car, crate, events } = newRace();
    open(race, car, crate, events);
    // The car stays where it is, wrecked, so that nothing opens the crate again.
    car.state = 'wrecked';
    car.wreckTimer = 1e6;
    let back = -1;
    for (let t = 0; t < MYSTERY_RESPAWN + 1 && back < 0; t += SIM_DT) {
      race.step(SIM_DT);
      if (crate.active) back = t;
    }
    expect(back).toBeGreaterThan(MYSTERY_RESPAWN - 0.1);
    expect(back).toBeLessThan(MYSTERY_RESPAWN + 0.1);
  });
});
