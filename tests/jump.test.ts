import { describe, expect, it } from 'vitest';
import { launchVelocity, type Car } from '../src/game/car';
import { buildTrack, createRace } from '../src/game/championship';
import { JUMP_BOOST, JUMP_MIN_SPEED, JUMP_TIME, MAX_JUMPS, SIM_DT } from '../src/game/data';
import { createPractice } from '../src/game/modes';
import type { Race, RaceEvent } from '../src/game/race';
import { TrackLocation, TrackPoint } from '../src/game/track';
import { fireWeapon } from '../src/game/weapons';
import { season } from './helpers/champ';

interface Scene {
  race: Race;
  a: Car;
  b: Car;
  events: RaceEvent[];
}

/**
 * The start straight, cleared of the grid: the first player's car `a` 700 units before the line with a head start of
 * `speed`, and the second car `b` that far ahead of it (and going `bSpeed`). The rest of the field is half a lap away.
 */
function scene(opts: { jumps?: number; gap?: number; speed?: number; bSpeed?: number; back?: number } = {}): Scene {
  const { jumps = 3, gap = 120, speed = 480, bSpeed = 120, back = 700 } = opts;
  const champ = season({ seed: 5 });
  champ.players[0]!.jumps = jumps;
  const race = createRace(champ, buildTrack(champ));
  while (race.phase === 'countdown') race.step(SIM_DT);
  const track = race.track;
  const p = new TrackPoint();
  const put = (car: Car, s: number, v: number): void => {
    track.pointAt(s, p);
    car.place(p.x, p.y, p.angle);
    car.vx = Math.cos(p.angle) * v;
    car.vy = Math.sin(p.angle) * v;
    track.locate(car.x, car.y, -1, car.loc);
    car.seg = car.loc.seg;
    car.lastS = car.loc.s;
    car.invuln = 0;
  };
  const [a, b] = [race.cars[0]!, race.cars[1]!];
  put(a, track.length - back, speed);
  put(b, track.length - back + gap, bSpeed);
  race.cars.slice(2).forEach((car, i) => put(car, track.length / 2 + i * 90, 300));
  // The car in front is a parked obstacle: it does what it is told by nobody.
  b.input.throttle = 0;
  const events: RaceEvent[] = [];
  race.onEvent = (e) => events.push(e);
  return { race, a, b, events };
}

/** Steps the race with the first player holding the gas, and the jump key down from the start when asked to be. */
function drive(race: Race, seconds: number, jump = false): void {
  const keys = race.humans[0]!.keys;
  keys.up = true;
  keys.jump = jump;
  for (let t = 0; t < seconds; t += SIM_DT) race.step(SIM_DT);
}

describe('turbo jump', () => {
  it('takes the car off the ground for a moment, a little faster than it was going, and puts it down again', () => {
    const { race, a, events } = scene({ gap: 900 });
    const before = Math.hypot(a.vx, a.vy);
    const x0 = a.x;
    const y0 = a.y;
    expect(a.igniteJump()).toBe(true);
    expect(a.air).toBe(JUMP_TIME);
    expect(a.jumps).toBe(2);
    expect(Math.hypot(a.vx, a.vy)).toBeCloseTo(before * JUMP_BOOST, 5);
    const launch = Math.hypot(a.vx, a.vy);
    let landed = 0;
    for (let t = 0; t < JUMP_TIME + 0.05; t += SIM_DT) {
      a.integrate(SIM_DT, race.surface);
      if (a.landed) {
        a.landed = false;
        landed++;
      }
    }
    expect(landed).toBe(1);
    expect(a.air).toBe(0);
    // It flew on the way it was going: no steering, no brakes and no drag up there.
    expect(Math.hypot(a.x - x0, a.y - y0)).toBeGreaterThan(launch * JUMP_TIME * 0.97);
    expect(events.filter((e) => e.type === 'land')).toHaveLength(0);
  });

  it('kicks a slow car forward along its nose, so a jump always gets somewhere', () => {
    const slow = launchVelocity(5, 0, Math.PI / 2);
    expect(slow.x).toBeCloseTo(0, 5);
    expect(slow.y).toBeCloseTo(JUMP_MIN_SPEED, 5);
    const fast = launchVelocity(400, -100, 0);
    expect([fast.x, fast.y]).toEqual([400 * JUMP_BOOST, -100 * JUMP_BOOST]);
  });

  it('cannot be made without a charge, while already in the air, when spinning or wrecked', () => {
    const { race, a } = scene({ jumps: 1, gap: 900 });
    expect(a.igniteJump()).toBe(true);
    expect(a.igniteJump()).toBe(false);
    a.air = 0;
    expect(a.igniteJump()).toBe(false);
    expect(a.jumps).toBe(0);
    a.jumps = 2;
    a.spin = 0.5;
    expect(a.igniteJump()).toBe(false);
    a.spin = 0;
    a.state = 'wrecked';
    expect(a.igniteJump()).toBe(false);
    a.state = 'racing';
    race.humans[0]!.car.jumps = 9;
    expect(a.igniteJump()).toBe(true);
  });

  it('never carries more than five charges, whatever it was given', () => {
    const { a } = scene({ jumps: 99 });
    expect(a.jumps).toBe(MAX_JUMPS);
    expect(a.jumpsStart).toBe(MAX_JUMPS);
  });

  it('is made by the key, one jump for each press, even if the key stays down', () => {
    const { race, a, events } = scene({ jumps: 3, gap: 900 });
    drive(race, 2.5, true);
    expect(events.filter((e) => e.type === 'jump')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'land')).toHaveLength(1);
    expect(a.jumps).toBe(2);
    // Let go and press again: the next charge goes.
    drive(race, 0.1, false);
    drive(race, 0.1, true);
    expect(a.jumps).toBe(1);
    expect(events.filter((e) => e.type === 'jump')).toHaveLength(2);
  });

  it('flies over the cars below, which would have been hit without it', () => {
    const grounded = scene({ jumps: 0 });
    drive(grounded.race, 1.2);
    expect(grounded.events.some((e) => e.type === 'impact' && !e.wall)).toBe(true);

    const flying = scene({ jumps: 1 });
    drive(flying.race, 1.5, true);
    expect(flying.events.some((e) => e.type === 'jump')).toBe(true);
    expect(flying.events.some((e) => e.type === 'impact' && !e.wall)).toBe(false);
    // It is well past the car it jumped, and that one is where it was.
    expect(flying.a.progress).toBeGreaterThan(flying.b.progress + 100);
    expect(flying.b.hp).toBe(flying.b.spec.maxHp);
  });

  it('flies over mines and oil without setting them off, and the next car still meets them', () => {
    const setup = (jumps: number): Scene => {
      const s = scene({ jumps, gap: 900, speed: 470, bSpeed: 0 });
      // A mine, already armed, lies on the road 300 units ahead.
      expect(fireWeapon(s.race, s.b, 'mine')).toBe(true);
      const mine = s.race.projectiles.find((p) => p.kind === 'mine')!;
      const at = new TrackPoint();
      s.race.track.pointAt(s.race.track.length - 700 + 300, at);
      [mine.x, mine.y, mine.px, mine.py] = [at.x, at.y, at.x, at.y];
      mine.age = 1;
      return s;
    };
    const grounded = setup(0);
    const hp = grounded.a.hp;
    drive(grounded.race, 1.2);
    expect(grounded.a.hp).toBeLessThan(hp);

    const flying = setup(1);
    const kept = flying.a.hp;
    drive(flying.race, 0.85, true);
    // Well past the place, and still in the air a moment before it comes down.
    expect(flying.a.loc.s).toBeGreaterThan(flying.race.track.length - 700 + 350);
    expect(flying.a.hp).toBe(kept);
    expect(flying.race.projectiles.some((p) => p.kind === 'mine')).toBe(true);
  });

  it('sails over the barrier, and meets it again when it comes down', () => {
    const { race, a, events } = scene({ jumps: 1, gap: 900, speed: 420 });
    const track = race.track;
    const p = new TrackPoint();
    track.pointAt(track.length - 700, p);
    // Close to the barrier on the left, heading straight at it.
    const reach = p.hw + p.shL - 30;
    const heading = p.angle + Math.PI / 2;
    a.place(p.x + p.nx * reach, p.y + p.ny * reach, heading);
    a.vx = Math.cos(heading) * 420;
    a.vy = Math.sin(heading) * 420;
    track.locate(a.x, a.y, -1, a.loc);
    a.seg = a.loc.seg;
    drive(race, 1.4, true);
    const land = events.findIndex((e) => e.type === 'land');
    expect(land).toBeGreaterThan(-1);
    expect(events.slice(0, land).some((e) => e.type === 'impact' && e.wall)).toBe(false);
    // Coming down outside the barrier, it is put back.
    expect(a.loc.dist).toBeLessThan(a.loc.barrier + 5);
  });

  it('keeps the lap count right when the flight crosses the line', () => {
    const { race, a } = scene({ jumps: 1, gap: 900, speed: 500, back: 150 });
    const lap = a.lap;
    drive(race, 1.6, true);
    expect(a.jumps).toBe(0);
    expect(a.lap).toBe(lap + 1);
    expect(a.loc.s).toBeLessThan(900);
  });

  it('keeps the car on its own stretch of the track, however far a very fast jump takes it off a bend', () => {
    // Look for a take-off where the flight at nitro speed ends far from the road, with another stretch of track nearer to
    // the spot where it ends than any part of the one it took off from.
    const spots: { seed: number; round: number; s: number }[] = [];
    const speed = 950;
    const reach = speed * JUMP_BOOST * JUMP_TIME;
    for (const [seed, round] of [[1, 0], [3, 0], [4, 1], [2, 1], [5, 0]] as const) {
      const champ = season({ seed });
      const track = buildTrack(champ, round);
      const p = new TrackPoint();
      const near = new TrackLocation();
      const far = new TrackLocation();
      for (let s = 0; s < track.length; s += 40) {
        track.pointAt(s, p);
        const hint = track.pointAt(s + reach * 0.5, new TrackPoint()).seg;
        const ex = p.x + Math.cos(p.angle) * reach;
        const ey = p.y + Math.sin(p.angle) * reach;
        track.locate(ex, ey, hint, near, true);
        track.locate(ex, ey, -1, far);
        let apart = far.s - near.s;
        if (apart > track.length / 2) apart -= track.length;
        else if (apart < -track.length / 2) apart += track.length;
        if (near.dist > 700 && far.dist < near.dist - 100 && Math.abs(apart) > 1000) spots.push({ seed, round, s });
      }
    }
    expect(spots.length).toBeGreaterThan(0);

    for (const { seed, round, s } of spots.slice(0, 4)) {
      const champ = season({ seed });
      champ.players[0]!.jumps = 1;
      champ.round = round;
      const race = createRace(champ, buildTrack(champ, round));
      while (race.phase === 'countdown') race.step(SIM_DT);
      const track = race.track;
      const p = new TrackPoint();
      race.cars.slice(1).forEach((car, i) => {
        track.pointAt(s + track.length / 2 + i * 90, p);
        car.place(p.x, p.y, p.angle);
        track.locate(car.x, car.y, -1, car.loc);
        car.seg = car.loc.seg;
        car.lastS = car.loc.s;
      });
      const a = race.cars[0]!;
      track.pointAt(s, p);
      a.place(p.x, p.y, p.angle);
      a.vx = Math.cos(p.angle) * speed;
      a.vy = Math.sin(p.angle) * speed;
      track.locate(a.x, a.y, -1, a.loc);
      a.seg = a.loc.seg;
      a.lastS = a.loc.s;
      a.invuln = 0;
      const lap = a.lap;
      const keys = race.humans[0]!.keys;
      keys.up = true;
      keys.jump = true;
      for (let t = 0; t < 2.4; t += SIM_DT) {
        race.step(SIM_DT);
        let along = a.loc.s - s;
        if (along > track.length / 2) along -= track.length;
        else if (along < -track.length / 2) along += track.length;
        // Never somewhere else on the circuit, in the air or after it: what it gained is what the road ahead of it allows.
        expect(along, `${seed}/${round} at ${s} after ${t.toFixed(2)}s`).toBeGreaterThan(-300);
        expect(along, `${seed}/${round} at ${s} after ${t.toFixed(2)}s`).toBeLessThan(1250);
      }
      expect(a.lap).toBe(lap);
      expect(a.air).toBe(0);
      // Down again, it is on the road side of the barrier.
      expect(a.loc.dist).toBeLessThan(a.loc.barrier + 5);
    }
  });

  it('is over with a wreck, and is never entered on a wreck', () => {
    const { race, a } = scene({ jumps: 2, gap: 900 });
    a.igniteJump();
    race.wreck(a, -1);
    expect(a.air).toBe(0);
    expect(a.igniteJump()).toBe(false);
    race.respawn(a, true);
    expect(a.air).toBe(0);
    expect(a.igniteJump()).toBe(true);
  });

  it('is counted in the results, so what is left carries over to the next race', () => {
    const { race, a } = scene({ jumps: 4, gap: 900 });
    a.igniteJump();
    const result = race.results().find((r) => r.car === a.index)!;
    expect(result.jumpsLeft).toBe(3);
    expect(race.results().filter((r) => r.car !== a.index).every((r) => r.jumpsLeft === 0)).toBe(true);
  });

  it('never runs out in practice', () => {
    const { champ, rules } = createPractice({ players: [{ name: 'T', modelId: 'rally', color: '#1d6fe5' }], theme: 'meadow', targets: 3, fightBack: false, seed: 2 });
    const race = createRace(champ, buildTrack(champ, 0, rules.theme), { rules });
    while (race.phase === 'countdown') race.step(SIM_DT);
    const car = race.humans[0]!.car;
    expect(car.jumps).toBe(MAX_JUMPS);
    for (let i = 0; i < 8; i++) {
      car.igniteJump();
      car.air = 0;
      race.step(SIM_DT);
    }
    expect(car.jumps).toBe(MAX_JUMPS);
  });
});
