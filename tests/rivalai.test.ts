import { describe, expect, it } from 'vitest';
import type { Car } from '../src/game/car';
import { buildTrack, createRace } from '../src/game/championship';
import { SIM_DT } from '../src/game/data';
import { createPractice } from '../src/game/modes';
import type { Race, RaceEvent } from '../src/game/race';
import { TrackLocation, TrackPoint } from '../src/game/track';
import { fireWeapon } from '../src/game/weapons';
import { season } from './helpers/champ';

/** A race of normal difficulty, from the start of its second round, with the computer drivers' boots filled as asked. Pads are left off: these tests count nitro and jumps. */
function loadedRace(seed: number, boot: { nitro?: number; jumps?: number; shield?: boolean }): { race: Race; events: RaceEvent[] } {
  const champ = season({ seed, difficulty: 'normal', totalRaces: 4 });
  champ.round = 1;
  const race = createRace(champ, buildTrack(champ, 1), { pads: false });
  for (const human of race.humans) human.car.autopilot = true;
  for (const car of race.cars) {
    if (car.human) continue;
    car.nitro = boot.nitro ?? 0;
    car.jumps = boot.jumps ?? 0;
    if (boot.shield) car.setLoadout(car.front, car.rear, 'shield', car.levels);
  }
  const events: RaceEvent[] = [];
  race.onEvent = (e) => events.push(e);
  return { race, events };
}

function run(race: Race, seconds: number): void {
  while (race.phase !== 'over' && race.time < seconds) race.step(SIM_DT);
}

describe('computer drivers with nitro', () => {
  it('light a canister now and then on a long open road, and never at a corner', () => {
    const { race, events } = loadedRace(1, { nitro: 6 });
    const track = race.track;
    const lit: { car: number; seg: number }[] = [];
    race.onEvent = (e) => {
      events.push(e);
      if (e.type === 'nitro') lit.push({ car: e.car, seg: race.cars[e.car]!.loc.seg });
    };
    run(race, 100);
    expect(lit.length).toBeGreaterThan(8);
    expect(lit.every((l) => !race.cars[l.car]!.human)).toBe(true);
    // At the moment of lighting, no sharp corner is anywhere near.
    for (const { seg } of lit) {
      for (let k = 0; k < 20; k++) expect(Math.abs(track.kappa[(seg + k) % track.n]!)).toBeLessThan(1 / 300);
    }
    // Nobody burns more than it had.
    expect(race.cars.every((c) => c.nitro >= 0)).toBe(true);
    expect(race.results().every((r) => r.nitroLeft >= 0 && r.nitroLeft <= 6)).toBe(true);
  });

  it('go faster for it, and the field does not come to grief', () => {
    const plain = loadedRace(2, { nitro: 0 });
    const boosted = loadedRace(2, { nitro: 10 });
    run(plain.race, 400);
    run(boosted.race, 400);
    const winner = (race: Race): number => race.results().find((r) => r.position === 1)!.time;
    expect(winner(boosted.race)).toBeLessThan(winner(plain.race));
    expect(boosted.race.results().every((r) => r.finished)).toBe(true);
    const wrecks = (events: RaceEvent[]): number => events.filter((e) => e.type === 'wreck').length;
    expect(wrecks(boosted.events)).toBeLessThanOrEqual(wrecks(plain.events) + 8);
  });

  it('leave a person’s car on autopilot alone, with whatever it has in the boot', () => {
    const champ = season({ seed: 3 });
    champ.players[0]!.nitro = 5;
    champ.players[0]!.jumps = 4;
    const race = createRace(champ, buildTrack(champ));
    for (const human of race.humans) human.car.autopilot = true;
    run(race, 80);
    const car = race.humans[0]!.car;
    expect([car.nitro, car.jumps]).toEqual([5, 4]);
  });

  it('leave what is in the boot alone once they have crossed the line, while the others carry on', () => {
    const { race } = loadedRace(2, { nitro: 6, jumps: 3 });
    const atFinish = new Map<number, [number, number]>();
    while (race.phase !== 'over' && race.time < 400) {
      race.step(SIM_DT);
      for (const car of race.cars) {
        if (!car.human && car.finished && !atFinish.has(car.index)) atFinish.set(car.index, [car.nitro, car.jumps]);
      }
    }
    expect(atFinish.size).toBeGreaterThan(5);
    for (const [index, left] of atFinish) {
      const car = race.cars[index]!;
      expect([car.nitro, car.jumps], car.name).toEqual(left);
    }
  });

  it('do nothing with it in practice, where the targets carry none', () => {
    const { champ, rules } = createPractice({ players: [{ name: 'T', modelId: 'rally', color: '#1d6fe5' }], theme: 'meadow', targets: 6, fightBack: true, seed: 5 });
    const race = createRace(champ, buildTrack(champ, 0, rules.theme), { rules });
    for (const car of race.cars) {
      if (car.human) continue;
      car.nitro = 10;
      car.jumps = 5;
    }
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    run(race, 60);
    expect(events.some((e) => e.type === 'nitro' || e.type === 'jump')).toBe(false);
  });
});

describe('computer drivers with turbo jumps', () => {
  it('take off now and then, and always come down on the road', () => {
    let jumps = 0;
    let landings = 0;
    const where = new TrackLocation();
    for (const seed of [1, 3]) {
      const { race, events } = loadedRace(seed, { jumps: 5 });
      run(race, 130);
      for (const e of events) {
        if (e.type === 'jump') {
          jumps++;
          expect(race.cars[e.car]!.human).toBe(false);
        }
        if (e.type === 'land') {
          landings++;
          race.track.locate(e.x, e.y, -1, where);
          expect(where.dist, `landing at ${Math.round(e.x)},${Math.round(e.y)}`).toBeLessThan(where.hw);
        }
      }
      expect(race.cars.every((c) => c.air === 0)).toBe(true);
    }
    expect(jumps).toBeGreaterThan(5);
    expect(landings).toBe(jumps);
  });

  it('hop over a car that is in their way instead of crawling behind it', () => {
    let hopped = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { race, events } = loadedRace(seed, {});
      // Let the first seconds of the race pass, so that nobody is waiting for the start to be over.
      run(race, 11);
      const track = race.track;
      const p = new TrackPoint();
      const runner = race.cars.find((c) => !c.human)!;
      const wrecks = race.cars.filter((c) => !c.human && c !== runner).slice(0, 3);
      const put = (car: Car, s: number, lateral: number, v: number): void => {
        track.pointAt(s, p);
        car.place(p.x + p.nx * lateral, p.y + p.ny * lateral, p.angle);
        car.vx = Math.cos(p.angle) * v;
        car.vy = Math.sin(p.angle) * v;
        track.locate(car.x, car.y, -1, car.loc);
        car.seg = car.loc.seg;
        car.lastS = car.loc.s;
        car.invuln = 0;
      };
      race.cars.forEach((car, i) => put(car, track.length / 2 + i * 120, 0, 300));
      // Broken-down cars right across the road ahead of a driver with plenty of speed and turbo jumps.
      put(runner, track.length - 900, 0, 460);
      wrecks.forEach((car, i) => {
        put(car, track.length - 900 + 330, (i - 1) * 55, 0);
        car.state = 'wrecked';
        car.wreckTimer = 99;
      });
      runner.jumps = 5;
      const before = events.length;
      for (let t = 0; t < 3.2; t += SIM_DT) race.step(SIM_DT);
      hopped += events.slice(before).filter((e) => e.type === 'jump' && e.car === runner.index).length;
    }
    expect(hopped).toBeGreaterThanOrEqual(1);
  });
});

describe('computer drivers with a magnetic shield', () => {
  it('raise it when a missile comes for them, and not before', () => {
    let raised = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const { race } = loadedRace(seed, {});
      while (race.phase === 'countdown') race.step(SIM_DT);
      const track = race.track;
      const p = new TrackPoint();
      const [shooter, target] = [race.humans[0]!.car, race.cars.find((c) => !c.human)!];
      race.cars.forEach((car, i) => {
        track.pointAt(track.length / 2 + i * 120, p);
        car.place(p.x, p.y, p.angle);
        track.locate(car.x, car.y, -1, car.loc);
        car.seg = car.loc.seg;
        car.lastS = car.loc.s;
      });
      // The shooter is 380 units behind, going the same way.
      track.pointAt(track.length - 1000, p);
      target.place(p.x, p.y, p.angle);
      target.vx = Math.cos(p.angle) * 400;
      target.vy = Math.sin(p.angle) * 400;
      track.pointAt(track.length - 1000 - 380, p);
      shooter.place(p.x, p.y, p.angle);
      shooter.vx = Math.cos(p.angle) * 400;
      shooter.vy = Math.sin(p.angle) * 400;
      for (const car of [shooter, target]) {
        track.locate(car.x, car.y, -1, car.loc);
        car.seg = car.loc.seg;
        car.lastS = car.loc.s;
        car.invuln = 0;
      }
      target.setLoadout('gun', 'gun', 'shield', target.levels);
      shooter.setLoadout('missile', 'gun', 'mine', shooter.levels);
      shooter.autopilot = false;
      race.time = 10;
      for (let t = 0; t < 0.6; t += SIM_DT) race.step(SIM_DT);
      // Nothing is coming yet: the shield stays down.
      expect(target.shield).toBe(0);
      expect(fireWeapon(race, shooter, 'front')).toBe(true);
      const hp = target.hp;
      let up = false;
      for (let t = 0; t < 1.6; t += SIM_DT) {
        race.step(SIM_DT);
        if (target.shield > 0) up = true;
      }
      if (up) {
        raised++;
        expect(target.hp).toBe(hp);
      }
    }
    expect(raised).toBeGreaterThanOrEqual(3);
  });
});
