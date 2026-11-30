import { describe, expect, it } from 'vitest';
import type { Car } from '../src/game/car';
import { buildTrack, createRace } from '../src/game/championship';
import { JUMP_TIME, SIM_DT, THEME_ORDER } from '../src/game/data';
import { BOOST_TIME, MIN_PAD_SPEED, jumpReach, onPad, placePads, type Pad } from '../src/game/pads';
import type { Race, RaceEvent } from '../src/game/race';
import { TrackLocation, TrackPoint } from '../src/game/track';
import { generateTrack } from '../src/game/trackgen';
import { season } from './helpers/champ';

const tracks = THEME_ORDER.flatMap((theme) => [3, 8, 21, 55].map((seed) => generateTrack({ seed: seed * 7919, theme })));

/** The most the road bends within `reach` of a spot on the track. */
function bend(track: ReturnType<typeof generateTrack>, s: number, reach: number): number {
  const point = new TrackPoint();
  let worst = 0;
  for (let at = s - reach; at <= s + reach; at += 20) {
    track.pointAt(((at % track.length) + track.length) % track.length, point);
    worst = Math.max(worst, Math.abs(point.kappa));
  }
  return worst;
}

describe('where the pads go', () => {
  it('is the same every time for a track and a seed, and another place for another seed', () => {
    const track = tracks[0]!;
    expect(placePads(track, 5)).toEqual(placePads(track, 5));
    const moved = [6, 7, 8, 9].some((seed) => JSON.stringify(placePads(track, seed)) !== JSON.stringify(placePads(track, 5)));
    expect(moved).toBe(true);
  });

  it('gives most tracks a few boost strips and, where there is room, a ramp, but never a crowd', () => {
    let withRamp = 0;
    let withBoost = 0;
    for (const track of tracks) {
      const pads = placePads(track, 11);
      expect(pads.length).toBeLessThanOrEqual(4);
      expect(pads.filter((p) => p.kind === 'ramp').length).toBeLessThanOrEqual(1);
      expect(pads.filter((p) => p.kind === 'boost').length).toBeLessThanOrEqual(3);
      if (pads.some((p) => p.kind === 'ramp')) withRamp++;
      if (pads.some((p) => p.kind === 'boost')) withBoost++;
    }
    expect(withBoost).toBeGreaterThanOrEqual(tracks.length * 0.6);
    expect(withRamp).toBeGreaterThanOrEqual(tracks.length * 0.25);
  });

  it('keeps every pad on a straight, on the road, away from the start and from the others', () => {
    for (const track of tracks) {
      for (const seed of [1, 2, 3]) {
        const pads = placePads(track, seed);
        pads.forEach((pad, i) => {
          const where = `${track.name} seed ${seed} pad ${i} (${pad.kind} at ${Math.round(pad.s)})`;
          expect(bend(track, pad.s, 70), where).toBeLessThan(0.0008);
          expect(pad.s, where).toBeGreaterThan(450);
          expect(pad.s, where).toBeLessThan(track.length - 1300);
          const loc = track.locate(pad.x, pad.y, -1, { seg: 0, t: 0, s: 0, lateral: 0, dist: 0, hw: 0, barrier: 0, cx: 0, cy: 0 });
          expect(loc.dist + pad.halfWidth, where).toBeLessThan(loc.hw - 10);
          expect(Math.abs(loc.s - pad.s), where).toBeLessThan(30);
          pads.slice(i + 1).forEach((other) => expect(track.arcDistance(pad.s, other.s), where).toBeGreaterThanOrEqual(900));
        });
        expect(pads.map((p) => p.s)).toEqual(pads.map((p) => p.s).sort((a, b) => a - b));
      }
    }
  });

  it('puts a ramp only where a fast jump comes down on straight road', () => {
    const fastest = 640 * 1.5;
    let ramps = 0;
    for (const track of tracks) {
      for (const pad of placePads(track, 4)) {
        if (pad.kind !== 'ramp') continue;
        ramps++;
        const landing = pad.s + jumpReach(fastest);
        expect(bend(track, (pad.s + landing) / 2, (landing - pad.s) / 2 + 100), `${track.name} ramp at ${Math.round(pad.s)}`).toBeLessThan(0.0008);
      }
    }
    expect(ramps).toBeGreaterThan(5);
  });
});

describe('setting a pad off', () => {
  const pad: Pad = { kind: 'boost', x: 100, y: 200, angle: Math.PI / 2, s: 0, halfLength: 50, halfWidth: 40 };

  it('takes a car on the pad that is driving along it', () => {
    // The pad points along +y: the speed that counts is the one in that direction.
    expect(onPad(pad, 100, 200, 0, 300)).toBe(true);
    expect(onPad(pad, 120, 240, 5, 300)).toBe(true);
  });

  it('is not set off by a car beside it, short of it or past it', () => {
    expect(onPad(pad, 145, 200, 0, 300)).toBe(false);
    expect(onPad(pad, 100, 255, 0, 300)).toBe(false);
    expect(onPad(pad, 100, 145, 0, 300)).toBe(false);
  });

  it('is not set off by a car that is backing over it, crossing it or crawling', () => {
    expect(onPad(pad, 100, 200, 0, -300)).toBe(false);
    expect(onPad(pad, 100, 200, 300, 0)).toBe(false);
    expect(onPad(pad, 100, 200, 0, MIN_PAD_SPEED - 1)).toBe(false);
    expect(onPad(pad, 100, 200, 0, MIN_PAD_SPEED)).toBe(true);
  });

  it('lights the nitro for a little over a second', () => {
    expect(BOOST_TIME).toBeGreaterThan(1);
    expect(BOOST_TIME).toBeLessThan(3);
  });
});

function newRace(seed: number, pads = true): { race: Race; car: Car; events: RaceEvent[] } {
  const champ = season({ seed });
  const race = createRace(champ, buildTrack(champ), { pads });
  const events: RaceEvent[] = [];
  race.onEvent = (e) => events.push(e);
  race.phase = 'running';
  return { race, car: race.cars[0]!, events };
}

/** Sets the car on the road `back` units short of a pad, going along it at `speed`, with the pedal down. */
function driveAt(race: Race, car: Car, pad: Pad, back: number, speed: number): void {
  const c = Math.cos(pad.angle);
  const s = Math.sin(pad.angle);
  car.place(pad.x - c * back, pad.y - s * back, pad.angle);
  car.vx = c * speed;
  car.vy = s * speed;
  race.track.locate(car.x, car.y, -1, car.loc);
  car.seg = car.loc.seg;
  car.invuln = 0;
  race.humans[0]!.keys.up = true;
}

const count = (events: RaceEvent[], type: RaceEvent['type']): number => events.filter((e) => e.type === type).length;

describe('pads in a race', () => {
  it('are on every race by default, the same ones for a round, and on none of a race that asks for none', () => {
    const champ = season({ seed: 4 });
    const track = buildTrack(champ);
    const race = createRace(champ, track);
    expect(race.pads.length).toBeGreaterThan(0);
    expect(race.pads).toEqual(createRace(champ, track).pads);
    expect(createRace(champ, track, { pads: false }).pads).toEqual([]);
  });

  it('give a car that drives over a boost strip a burst of nitro that costs no canister, once per crossing', () => {
    const { race, car, events } = newRace(5);
    const strip = race.pads.find((p) => p.kind === 'boost')!;
    car.nitro = 3;
    driveAt(race, car, strip, strip.halfLength + 20, 300);
    for (let t = 0; t < 1.2; t += SIM_DT) race.step(SIM_DT);
    expect(count(events, 'boost')).toBe(1);
    expect(count(events, 'nitro')).toBe(0);
    expect([car.nitro, car.nitroTime, car.jumps]).toEqual([3, 0, 0]);
    expect(car.boost).toBeGreaterThan(0);
    expect(car.boost).toBeLessThan(BOOST_TIME);
  });

  it('make the car quicker than one that missed the strip', () => {
    const on = newRace(5);
    const off = newRace(5, false);
    const strip = on.race.pads.find((p) => p.kind === 'boost')!;
    for (const { race, car } of [on, off]) driveAt(race, car, strip, strip.halfLength + 20, 300);
    for (let t = 0; t < 1.5; t += SIM_DT) {
      on.race.step(SIM_DT);
      off.race.step(SIM_DT);
    }
    expect(on.car.speed).toBeGreaterThan(off.car.speed + 60);
  });

  it('let a car light a canister while a strip is burning: the two do not use each other up', () => {
    const { race, car } = newRace(5);
    const strip = race.pads.find((p) => p.kind === 'boost')!;
    car.nitro = 2;
    driveAt(race, car, strip, 10, 300);
    race.step(SIM_DT);
    expect(car.boost).toBeGreaterThan(0);
    expect(car.igniteNitro()).toBe(true);
    expect(car.nitro).toBe(1);
  });

  it('do nothing for a car that is backing over them, crawling, in the air, spinning, wrecked or done', () => {
    const cases: Record<string, (car: Car) => void> = {
      backing: (car) => {
        car.vx *= -1;
        car.vy *= -1;
      },
      crawling: (car) => {
        car.vx *= (MIN_PAD_SPEED - 40) / 300;
        car.vy *= (MIN_PAD_SPEED - 40) / 300;
      },
      'in the air': (car) => {
        car.air = 0.5;
      },
      spinning: (car) => {
        car.spin = 0.4;
      },
      wrecked: (car) => {
        car.state = 'wrecked';
        car.wreckTimer = 2;
      },
      done: (car) => {
        car.finished = true;
      },
    };
    for (const kind of ['boost', 'ramp'] as const) {
      for (const [name, spoil] of Object.entries(cases)) {
        const { race, car, events } = newRace(5);
        const pad = race.pads.find((p) => p.kind === kind) ?? race.pads[0]!;
        pad.kind = kind;
        driveAt(race, car, pad, 8, 300);
        spoil(car);
        race.step(SIM_DT);
        expect(count(events, 'boost') + count(events, 'ramp'), `${kind} pad, car ${name}`).toBe(0);
        expect(car.boost, `${kind} pad, car ${name}`).toBe(0);
      }
    }
  });

  it('throw a car that drives onto a ramp into the air without costing it a jump, and it lands on the road', () => {
    const where = new TrackLocation();
    let tried = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const { race, car, events } = newRace(seed);
      const ramp = race.pads.find((p) => p.kind === 'ramp');
      if (!ramp) continue;
      tried++;
      car.jumps = 2;
      driveAt(race, car, ramp, ramp.halfLength + 30, 500);
      // A car on nitro is the fastest that comes down a straight.
      car.nitroTime = 3;
      for (let t = 0; t < 0.5 && count(events, 'ramp') === 0; t += SIM_DT) race.step(SIM_DT);
      expect(count(events, 'ramp'), `seed ${seed}`).toBe(1);
      expect(car.air).toBeCloseTo(JUMP_TIME, 6);
      for (let t = 0; t < JUMP_TIME + 0.2 && count(events, 'land') === 0; t += SIM_DT) race.step(SIM_DT);
      const land = events.find((e) => e.type === 'land');
      expect(land, `seed ${seed}`).toBeDefined();
      expect([count(events, 'jump'), car.jumps], `seed ${seed}`).toEqual([0, 2]);
      if (land?.type === 'land') {
        race.track.locate(land.x, land.y, -1, where);
        expect(where.dist, `seed ${seed}: landed at ${Math.round(land.x)},${Math.round(land.y)}`).toBeLessThan(where.hw);
      }
    }
    expect(tried).toBeGreaterThanOrEqual(5);
  });

  it('send a car that comes at a ramp slantwise off along the road, so that it still lands on it', () => {
    const where = new TrackLocation();
    const { race, car, events } = newRace(4);
    const ramp = race.pads.find((p) => p.kind === 'ramp')!;
    driveAt(race, car, ramp, ramp.halfLength - 5, 500);
    // The car is pointing, and going, 25 degrees across the road.
    const slant = ramp.angle + 0.44;
    car.angle = slant;
    car.vx = Math.cos(slant) * 500;
    car.vy = Math.sin(slant) * 500;
    for (let t = 0; t < 0.5 && count(events, 'ramp') === 0; t += SIM_DT) race.step(SIM_DT);
    expect(count(events, 'ramp')).toBe(1);
    expect(Math.atan2(car.vy, car.vx)).toBeCloseTo(ramp.angle, 6);
    expect(Math.hypot(car.vx, car.vy)).toBeGreaterThan(450);
    for (let t = 0; t < JUMP_TIME + 0.2 && count(events, 'land') === 0; t += SIM_DT) race.step(SIM_DT);
    const land = events.find((e) => e.type === 'land');
    expect(land).toBeDefined();
    if (land?.type === 'land') {
      race.track.locate(land.x, land.y, -1, where);
      expect(where.dist).toBeLessThan(where.hw);
    }
  });
});

describe('computer drivers and pads', () => {
  it('drive over them in a race, get the boosts, and come down on the road from every ramp', () => {
    const where = new TrackLocation();
    let boosts = 0;
    let ramps = 0;
    for (const seed of [1, 2, 3, 4]) {
      const champ = season({ seed, difficulty: 'normal' });
      const race = createRace(champ, buildTrack(champ));
      for (const human of race.humans) human.car.autopilot = true;
      const jumpedByRamp = new Set<number>();
      race.onEvent = (e) => {
        if (e.type === 'boost') boosts++;
        if (e.type === 'ramp') {
          ramps++;
          jumpedByRamp.add(e.car);
        }
        if (e.type === 'land' && jumpedByRamp.delete(e.car)) {
          race.track.locate(e.x, e.y, -1, where);
          expect(where.dist, `seed ${seed}: landed at ${Math.round(e.x)},${Math.round(e.y)}`).toBeLessThan(where.hw);
        }
      };
      while (race.phase !== 'over' && race.time < 150) race.step(SIM_DT);
      expect(race.cars.every((c) => Number.isFinite(c.x) && Number.isFinite(c.speed))).toBe(true);
    }
    expect(boosts).toBeGreaterThan(10);
    expect(ramps).toBeGreaterThan(0);
  });
});
