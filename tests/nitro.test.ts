import { describe, expect, it } from 'vitest';
import type { Car } from '../src/game/car';
import { buildTrack, createRace } from '../src/game/championship';
import { MAX_NITRO, NITRO_FADE, NITRO_TIME, SIM_DT } from '../src/game/data';
import type { Race, RaceEvent } from '../src/game/race';
import { season } from './helpers/champ';

function nitroRace(stock: number, seed = 5): { race: Race; car: Car } {
  const champ = season({ seed });
  champ.players[0]!.nitro = stock;
  const race = createRace(champ, buildTrack(champ));
  return { race, car: race.cars[0]! };
}

/** Floors it from a standstill on a made-up stretch of road and records the speed at every step, lighting nitro at `burnAt`. */
function sprint(race: Race, car: Car, seconds: number, burnAt: number | null): number[] {
  car.vx = 0;
  car.vy = 0;
  car.angle = 0;
  car.w = 0;
  car.state = 'racing';
  car.spin = 0;
  car.terrain = 0;
  car.nitroTime = 0;
  car.loc.hw = 100;
  car.loc.dist = 10;
  car.input.throttle = 1;
  car.input.brake = 0;
  car.input.steer = 0;
  let lit = false;
  const speeds: number[] = [];
  for (let t = 0; t < seconds; t += SIM_DT) {
    if (burnAt !== null && !lit && t >= burnAt) lit = car.igniteNitro();
    car.integrate(SIM_DT, race.surface);
    speeds.push(car.speed);
  }
  return speeds;
}

const timeTo = (speeds: number[], speed: number): number => (speeds.findIndex((s) => s >= speed) + 1) * SIM_DT;

describe('nitro', () => {
  it('pushes a car far harder and a lot faster than the engine does alone', () => {
    const { race, car } = nitroRace(3);
    const plain = sprint(race, car, 8, null);
    const boosted = sprint(race, car, 8, 0);
    const top = car.spec.topSpeed;
    expect(Math.max(...plain)).toBeLessThanOrEqual(top * 1.02);
    expect(Math.max(...boosted)).toBeGreaterThan(top * 1.3);
    // From a standing start it gets up to speed in a fraction of the time.
    expect(timeTo(boosted, top * 0.6)).toBeLessThan(timeTo(plain, top * 0.6) * 0.65);
  });

  it('burns for a few seconds and then lets the car settle back to its own top speed', () => {
    const { race, car } = nitroRace(3);
    const speeds = sprint(race, car, 12, 4);
    const top = car.spec.topSpeed;
    // Before it is lit the car is at its top speed; while it burns it goes beyond; long after, it is back.
    expect(speeds[Math.round(3.9 / SIM_DT)]).toBeLessThanOrEqual(top * 1.02);
    expect(Math.max(...speeds.slice(Math.round(4.5 / SIM_DT), Math.round((4 + NITRO_TIME) / SIM_DT)))).toBeGreaterThan(top * 1.3);
    expect(car.nitroTime).toBe(0);
    expect(speeds[speeds.length - 1]).toBeLessThanOrEqual(top * 1.02);
  });

  it('is used up one canister at a time', () => {
    const { car } = nitroRace(3);
    expect(car.nitro).toBe(3);
    expect(car.igniteNitro()).toBe(true);
    expect(car.nitro).toBe(2);
    expect(car.nitroTime).toBe(NITRO_TIME);
    // Not another while one is burning...
    expect(car.igniteNitro()).toBe(false);
    expect(car.nitro).toBe(2);
    // ...but the next one can follow right behind it, when the first is dying away.
    car.nitroTime = NITRO_FADE * 0.5;
    expect(car.igniteNitro()).toBe(true);
    expect(car.nitro).toBe(1);
    expect(car.nitroTime).toBe(NITRO_TIME);
  });

  it('can not be lit without a canister, or by a car that is out of the race', () => {
    const { car } = nitroRace(0);
    expect(car.igniteNitro()).toBe(false);
    expect(car.nitroTime).toBe(0);
    const loaded = nitroRace(2).car;
    loaded.state = 'wrecked';
    expect(loaded.igniteNitro()).toBe(false);
    expect(loaded.nitro).toBe(2);
  });

  it('never holds more than ten canisters, whatever it was given', () => {
    expect(nitroRace(MAX_NITRO).car.nitro).toBe(MAX_NITRO);
    expect(nitroRace(99).car.nitro).toBe(MAX_NITRO);
    expect(nitroRace(-4).car.nitro).toBe(0);
    expect(nitroRace(2.8).car.nitro).toBe(2);
  });

  it('is lit by the key, one canister for each press, even if the key stays down', () => {
    const { race, car } = nitroRace(4);
    while (race.phase === 'countdown') race.step(SIM_DT);
    // The car drives itself straight on at full power: the barrier must not wreck it before the test is done.
    car.hp = 1e6;
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    const keys = race.humans[0]!.keys;
    keys.nitro = true;
    for (let t = 0; t < NITRO_TIME + 2; t += SIM_DT) race.step(SIM_DT);
    expect(car.nitro).toBe(3);
    expect(events.filter((e) => e.type === 'nitro')).toHaveLength(1);
    expect(events).toContainEqual(expect.objectContaining({ type: 'nitro', car: car.index }));
    // Let go, press again: the next canister.
    keys.nitro = false;
    race.step(SIM_DT);
    keys.nitro = true;
    race.step(SIM_DT);
    expect(car.nitro).toBe(2);
    expect(car.nitroTime).toBeGreaterThan(NITRO_TIME - 0.1);
    expect(events.filter((e) => e.type === 'nitro')).toHaveLength(2);
  });

  it('does nothing when there is none left, and does not light by itself when one is bought later', () => {
    const { race, car } = nitroRace(0);
    while (race.phase === 'countdown') race.step(SIM_DT);
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    race.humans[0]!.keys.nitro = true;
    for (let i = 0; i < 30; i++) race.step(SIM_DT);
    expect(events.some((e) => e.type === 'nitro')).toBe(false);
    expect(car.nitroTime).toBe(0);
  });

  it('is waited for until the lights go out', () => {
    const { race, car } = nitroRace(2);
    race.humans[0]!.keys.nitro = true;
    for (let i = 0; i < 20; i++) race.step(SIM_DT);
    expect(race.phase).toBe('countdown');
    expect(car.nitro).toBe(2);
  });

  it('stops with the car when it is wrecked, but the canisters that were not used are still there', () => {
    const { race, car } = nitroRace(3);
    while (race.phase === 'countdown') race.step(SIM_DT);
    car.igniteNitro();
    race.wreck(car, -1);
    expect(car.nitroTime).toBe(0);
    expect(car.nitro).toBe(2);
    expect(car.input.nitro).toBe(false);
  });

  it('is cut short by the brakes, so a corner can still be taken', () => {
    const { race, car } = nitroRace(2);
    // Lit a second into the run: a second of its burn is left when the run ends.
    sprint(race, car, 3, 1);
    expect(car.nitroTime).toBeGreaterThan(0.9);
    car.input.throttle = 0;
    car.input.brake = 1;
    const before = car.speed;
    for (let t = 0; t < 0.5; t += SIM_DT) car.integrate(SIM_DT, race.surface);
    expect(car.nitroTime).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(before * 0.75);
  });

  it('is not used by a person’s car on autopilot, nor by computer drivers who have none', () => {
    const { race } = nitroRace(5);
    while (race.phase === 'countdown') race.step(SIM_DT);
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    for (const human of race.humans) human.car.autopilot = true;
    for (let t = 0; t < 40; t += SIM_DT) race.step(SIM_DT);
    expect(events.some((e) => e.type === 'nitro')).toBe(false);
    for (const car of race.cars) expect([car.nitro, car.nitroTime], car.name).toEqual([car.index === 0 ? 5 : 0, 0]);
  });

  it('is counted in the results, so what is left carries over to the next race', () => {
    const { race, car } = nitroRace(4);
    while (race.phase === 'countdown') race.step(SIM_DT);
    car.igniteNitro();
    const result = race.results().find((r) => r.car === car.index)!;
    expect(result.nitroLeft).toBe(3);
    expect(race.results().filter((r) => r.car !== car.index).every((r) => r.nitroLeft === 0)).toBe(true);
  });
});
