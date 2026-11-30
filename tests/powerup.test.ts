import { describe, expect, it } from 'vitest';
import type { Car } from '../src/game/car';
import { buildTrack, createRace } from '../src/game/championship';
import { ALL_TERRAIN_TIME, SIM_DT, THEME_ORDER } from '../src/game/data';
import type { Race, RaceEvent } from '../src/game/race';
import { season } from './helpers/champ';

function newRace(seed: number, round = 0): Race {
  const champ = season({ seed });
  champ.round = round;
  return createRace(champ, buildTrack(champ));
}

/** Drives a car straight from a standstill for `seconds` on a made-up patch of road or rough ground. */
function drive(race: Race, car: Car, opts: { offroad: boolean; terrain?: number; seconds: number }): number {
  car.vx = 0;
  car.vy = 0;
  car.angle = 0;
  car.w = 0;
  car.state = 'racing';
  car.spin = 0;
  car.terrain = opts.terrain ?? 0;
  car.loc.hw = 100;
  car.loc.dist = opts.offroad ? 170 : 10;
  car.input.throttle = 1;
  car.input.brake = 0;
  car.input.steer = 0;
  for (let t = 0; t < opts.seconds; t += SIM_DT) car.integrate(SIM_DT, race.surface);
  return car.speed;
}

describe('all-terrain tires', () => {
  it('slow a car down on rough ground only until the tires are taken', () => {
    // Every kind of ground in the game: grass, sand, snow, rock...
    for (let round = 0; round < THEME_ORDER.length; round++) {
      const race = newRace(5, round);
      const car = race.cars[3]!;
      const road = drive(race, car, { offroad: false, seconds: 5 });
      const rough = drive(race, car, { offroad: true, seconds: 5 });
      const tires = drive(race, car, { offroad: true, terrain: ALL_TERRAIN_TIME, seconds: 5 });
      expect(rough, `${race.track.theme} rough ground`).toBeLessThan(road * 0.97);
      // The same speed as on the road, to the last digit.
      expect(tires, `${race.track.theme} with tires`).toBeCloseTo(road, 6);
    }
  });

  it('also grip the rough ground like the road, so the car can turn on it', () => {
    const race = newRace(5, 3);
    const car = race.cars[3]!;
    const sideways = (terrain: number): number => {
      drive(race, car, { offroad: true, terrain, seconds: 3 });
      // Thrown sideways at speed, how much of it is left a moment later? More grip scrubs it off faster.
      car.vx = 0;
      car.vy = 250;
      car.input.throttle = 0;
      for (let t = 0; t < 0.12; t += SIM_DT) car.integrate(SIM_DT, race.surface);
      return Math.abs(car.vy);
    };
    expect(sideways(ALL_TERRAIN_TIME)).toBeLessThan(sideways(0) - 20);
  });

  it('run out after the time they last, counting down only while the car drives', () => {
    const race = newRace(5);
    const car = race.cars[3]!;
    drive(race, car, { offroad: true, terrain: ALL_TERRAIN_TIME, seconds: 6 });
    expect(car.terrain).toBeCloseTo(ALL_TERRAIN_TIME - 6, 1);
    car.input.throttle = 0;
    for (let t = 0; t < ALL_TERRAIN_TIME - 6 + 0.1; t += SIM_DT) car.integrate(SIM_DT, race.surface);
    expect(car.terrain).toBe(0);
  });

  it('leave a car that is on the road exactly as it was', () => {
    const race = newRace(5);
    const car = race.cars[3]!;
    const plain = drive(race, car, { offroad: false, seconds: 4 });
    expect(drive(race, car, { offroad: false, terrain: ALL_TERRAIN_TIME, seconds: 4 })).toBeCloseTo(plain, 6);
  });
});

describe('special wheels', () => {
  function withWheels(seed: number, round: number, wheels: boolean): Race {
    const champ = season({ seed });
    champ.round = round;
    champ.players[0]!.wheels = wheels;
    return createRace(champ, buildTrack(champ));
  }

  it('keep a car at the speed of the road on every kind of rough ground, with no time limit', () => {
    for (let round = 0; round < THEME_ORDER.length; round++) {
      const fitted = withWheels(5, round, true);
      const bare = withWheels(5, round, false);
      const [on, off] = [fitted.cars[0]!, bare.cars[0]!];
      expect([on.wheels, off.wheels]).toEqual([true, false]);
      const road = drive(fitted, on, { offroad: false, seconds: 5 });
      // The same speed as on the road, to the last digit, however long the car stays on the rough.
      expect(drive(fitted, on, { offroad: true, seconds: 5 }), `${fitted.track.theme} rough ground`).toBeCloseTo(road, 6);
      const longRoad = drive(fitted, on, { offroad: false, seconds: 40 });
      expect(drive(fitted, on, { offroad: true, seconds: 40 }), `${fitted.track.theme} for a long time`).toBeCloseTo(longRoad, 6);
      expect(drive(bare, off, { offroad: true, seconds: 5 }), `${bare.track.theme} without them`).toBeLessThan(road * 0.97);
    }
  });

  it('are not lost when the car is wrecked', () => {
    const race = withWheels(14, 0, true);
    while (race.phase === 'countdown') race.step(SIM_DT);
    const car = race.cars[0]!;
    race.wreck(car, -1);
    for (let t = 0; t < 3; t += SIM_DT) race.step(SIM_DT);
    expect(car.state).toBe('racing');
    expect(drive(race, car, { offroad: true, seconds: 5 })).toBeCloseTo(drive(race, car, { offroad: false, seconds: 5 }), 6);
  });
});

describe('the tire power-up on the road', () => {
  it('lies along every track, among the other pickups', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const race = newRace(seed, seed % THEME_ORDER.length);
      const kinds = new Set(race.pickups.map((p) => p.kind));
      expect([...kinds].sort(), `seed ${seed}`).toEqual(['ammo', 'cash', 'repair', 'tires']);
      const tires = race.pickups.filter((p) => p.kind === 'tires');
      expect(tires.length).toBeGreaterThanOrEqual(1);
      expect(tires.every((p) => p.value === ALL_TERRAIN_TIME && p.active)).toBe(true);
      // Not everywhere: they stay special.
      expect(tires.length).toBeLessThan(race.pickups.length / 3);
    }
  });

  it('gives a car the tires for the time they last, and starts the time over for a second pair', () => {
    const race = newRace(14);
    while (race.phase === 'countdown') race.step(SIM_DT);
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    const car = race.cars[5]!;
    const [first, second] = race.pickups.filter((p) => p.kind === 'tires') as [(typeof race.pickups)[number], (typeof race.pickups)[number]];
    car.terrain = 0;

    car.place(first.x, first.y, 0);
    car.vx = 0;
    car.vy = 0;
    race.step(SIM_DT);
    expect(first.active).toBe(false);
    expect(car.terrain).toBeCloseTo(ALL_TERRAIN_TIME, 1);
    expect(events).toContainEqual({ type: 'pickup', car: 5, kind: 'tires', x: first.x, y: first.y, value: ALL_TERRAIN_TIME });

    // A few seconds later a second pair brings it back to the full time, not to more than that.
    car.terrain = 3;
    car.place(second.x, second.y, 0);
    car.vx = 0;
    car.vy = 0;
    race.step(SIM_DT);
    expect(car.terrain).toBeCloseTo(ALL_TERRAIN_TIME, 1);
  });

  it('stays gone for a while after it has been taken, longer than the other pickups', () => {
    const race = newRace(14);
    while (race.phase === 'countdown') race.step(SIM_DT);
    const car = race.cars[5]!;
    const tire = race.pickups.find((p) => p.kind === 'tires')!;
    const ammo = race.pickups.find((p) => p.kind === 'ammo')!;
    for (const p of [tire, ammo]) {
      car.place(p.x, p.y, 0);
      car.vx = 0;
      car.vy = 0;
      race.step(SIM_DT);
      expect(p.active).toBe(false);
    }
    // Watch when each one is back on the road (a car can only take it again in a later step).
    const start = race.time;
    const back = new Map<string, number>();
    while (race.time - start < 40 && back.size < 2) {
      race.step(SIM_DT);
      for (const [name, p] of [['tire', tire], ['ammo', ammo]] as const) if (p.active && !back.has(name)) back.set(name, race.time - start);
    }
    expect(back.get('ammo')).toBeGreaterThan(13.5);
    expect(back.get('ammo')).toBeLessThan(14.5);
    expect(back.get('tire')).toBeGreaterThan(23.5);
    expect(back.get('tire')).toBeLessThan(24.5);
  });

  it('is lost with the car when it is wrecked', () => {
    const race = newRace(14);
    while (race.phase === 'countdown') race.step(SIM_DT);
    const car = race.cars[5]!;
    car.terrain = 8;
    race.wreck(car, -1);
    expect(car.terrain).toBe(0);
    for (let t = 0; t < 3; t += SIM_DT) race.step(SIM_DT);
    expect(car.state).toBe('racing');
    expect(car.terrain).toBe(0);
  });

  it('is picked up by the computer drivers as well as the people', () => {
    const race = newRace(14);
    while (race.phase === 'countdown') race.step(SIM_DT);
    const picked: number[] = [];
    race.onEvent = (e) => {
      if (e.type === 'pickup' && e.kind === 'tires') picked.push(e.car);
    };
    for (const human of race.humans) human.car.autopilot = true;
    while (race.phase !== 'over' && race.time < 120) race.step(SIM_DT);
    expect(picked.length).toBeGreaterThan(0);
  });
});
