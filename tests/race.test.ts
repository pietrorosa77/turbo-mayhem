import { describe, expect, it } from 'vitest';
import type { Car } from '../src/game/car';
import { buildTrack, createChampionship, createRace, lapsFor } from '../src/game/championship';
import { FIELD_SIZE, SIM_DT } from '../src/game/data';
import type { Race } from '../src/game/race';
import { TrackPoint } from '../src/game/track';

function newRace(seed: number, round = 0): Race {
  const champ = createChampionship({ name: 'Tester', modelId: 'cruiser', color: '#e63946', difficulty: 'normal', totalRaces: 6, seed });
  champ.round = round;
  return createRace(champ, buildTrack(champ));
}

function advance(race: Race, seconds: number): void {
  for (let i = 0; i < seconds / SIM_DT; i++) race.step(SIM_DT);
}

function runToEnd(race: Race, maxSeconds = 400): void {
  race.humanCar!.autopilot = true;
  while (race.phase !== 'over' && race.time < maxSeconds) race.step(SIM_DT);
}

describe('race simulation', () => {
  it('runs a complete 15-car race to the finish with consistent standings', () => {
    const race = newRace(11);
    expect(race.cars).toHaveLength(FIELD_SIZE);
    runToEnd(race);

    expect(race.phase).toBe('over');
    expect(race.cars.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.vx) && Number.isFinite(c.hp))).toBe(true);
    expect(race.cars.filter((c) => c.finished).length).toBeGreaterThanOrEqual(8);

    const results = race.results();
    expect(results).toHaveLength(FIELD_SIZE);
    expect(results.map((r) => r.position)).toEqual(Array.from({ length: FIELD_SIZE }, (_, i) => i + 1));
    expect(new Set(results.map((r) => r.car)).size).toBe(FIELD_SIZE);

    const finishers = results.filter((r) => r.finished);
    for (let i = 1; i < finishers.length; i++) expect(finishers[i]!.time).toBeGreaterThanOrEqual(finishers[i - 1]!.time);
    expect(results.filter((r) => r.fastestLap)).toHaveLength(1);
    for (const c of race.cars.filter((c) => c.finished)) expect(c.lapTimes).toHaveLength(race.laps);
  });

  it('holds the cars still until the lights go out', () => {
    const race = newRace(3);
    const start = race.cars.map((c) => ({ x: c.x, y: c.y }));
    for (let i = 0; i < 3 / SIM_DT; i++) race.step(SIM_DT);
    expect(race.phase).toBe('countdown');
    race.cars.forEach((c, i) => {
      expect(c.x).toBe(start[i]!.x);
      expect(c.y).toBe(start[i]!.y);
    });
    for (let i = 0; i < 2 / SIM_DT; i++) race.step(SIM_DT);
    expect(race.phase).toBe('running');
  });

  it('picks a lap count that keeps race length similar on short and long tracks', () => {
    const lengths = [8000, 10000, 12500, 15000];
    const laps = lengths.map((length) => lapsFor({ length } as never));
    expect(laps[0]).toBeGreaterThanOrEqual(laps[3]!);
    for (const n of laps) {
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(5);
    }
  });

  it('keeps progress continuous when a car is respawned back across the start line', () => {
    const race = newRace(8);
    race.phase = 'running';
    const car = race.cars[4]!;
    const track = race.track;
    const p = new TrackPoint();
    track.pointAt(30, p);
    car.place(p.x, p.y, p.angle);
    track.locate(car.x, car.y, -1, car.loc);
    car.seg = car.loc.seg;
    car.lap = 0;
    car.maxLap = 0;
    car.lastS = car.loc.s;
    car.progress = car.loc.s;

    const before = car.progress;
    race.respawn(car, false);
    expect(car.lap).toBe(-1);
    expect(Math.abs(car.progress - before)).toBeLessThan(150);
    expect(car.progress).toBeLessThan(before);
  });

  it('counts a lap exactly once even if a car wobbles across the line', () => {
    const race = newRace(8);
    for (let i = 0; i < 4.2 / SIM_DT; i++) race.step(SIM_DT);
    const car = race.cars[2]!;
    const track = race.track;
    const p = new TrackPoint();
    const cross = (s: number): void => {
      track.pointAt(s, p);
      car.place(p.x, p.y, p.angle);
      car.vx = 0;
      car.vy = 0;
      race.step(SIM_DT);
    };
    cross(track.length - 20);
    cross(20);
    const lapAfterFirst = car.lap;
    cross(track.length - 20);
    cross(20);
    expect(car.lap).toBe(lapAfterFirst);
    expect(car.maxLap).toBe(lapAfterFirst);
  });

  it('is deterministic for a fixed seed', () => {
    const a = newRace(21);
    const b = newRace(21);
    for (let i = 0; i < 20 / SIM_DT; i++) {
      a.step(SIM_DT);
      b.step(SIM_DT);
    }
    a.cars.forEach((c, i) => {
      expect(c.x).toBeCloseTo(b.cars[i]!.x, 6);
      expect(c.hp).toBeCloseTo(b.cars[i]!.hp, 6);
    });
  });

  it('lets cars collect ammunition and cash crates', () => {
    const race = newRace(14);
    for (let i = 0; i < 4.2 / SIM_DT; i++) race.step(SIM_DT);
    const car = race.cars[5]!;
    const ammo = race.pickups.find((p) => p.kind === 'ammo')!;
    car.ammo.front = 1;
    car.place(ammo.x, ammo.y, 0);
    car.vx = 0;
    car.vy = 0;
    race.step(SIM_DT);
    expect(ammo.active).toBe(false);
    expect(car.ammo.front).toBeGreaterThan(1);

    const cash = race.pickups.find((p) => p.kind === 'cash')!;
    car.place(cash.x, cash.y, 0);
    race.step(SIM_DT);
    expect(car.cash).toBeGreaterThanOrEqual(cash.value);
  });

  it('lets a freshly respawned car phase through traffic instead of ramming it', () => {
    const damageFromRam = (ghostInvuln: number): number => {
      const race = newRace(5);
      advance(race, 15);
      const ghost = race.cars[3]!;
      const runner = race.cars[4]!;
      const p = new TrackPoint();
      race.track.pointAt(500, p);
      ghost.place(p.x, p.y, p.angle);
      ghost.invuln = ghostInvuln;
      race.track.pointAt(470, p);
      runner.place(p.x, p.y, p.angle);
      runner.vx = Math.cos(p.angle) * 450;
      runner.vy = Math.sin(p.angle) * 450;
      const before = runner.hp;
      advance(race, 0.1);
      return before - runner.hp;
    };
    expect(damageFromRam(0)).toBeGreaterThan(0);
    expect(damageFromRam(2.5)).toBe(0);
  });

  it('stops recording laps once a car has finished', () => {
    const race = newRace(8);
    advance(race, 15);
    const car = race.cars[2]!;
    const track = race.track;
    const p = new TrackPoint();
    const at = (s: number): void => {
      track.pointAt(s, p);
      car.place(p.x, p.y, p.angle);
      car.seg = -1;
      race.step(SIM_DT);
    };
    at(track.length - 20);
    car.lap = race.laps - 1;
    car.maxLap = race.laps - 1;
    at(20);
    expect(car.finished).toBe(true);
    const recorded = car.lapTimes.length;

    at(track.length / 2);
    at(track.length - 20);
    at(20);
    expect(car.lap).toBe(race.laps + 1);
    expect(car.lapTimes).toHaveLength(recorded);
  });

  it('keeps the on-track order for cars that cross the finish line in the same tick', () => {
    const race = newRace(8);
    advance(race, 15);
    const track = race.track;
    const p = new TrackPoint();
    // Side by side on the road so the cars never touch while being lined up. Teleporting needs a fresh locate hint.
    const put = (car: Car, s: number, lateral: number): void => {
      track.pointAt(s, p);
      car.place(p.x + p.nx * lateral, p.y + p.ny * lateral, p.angle);
      car.seg = -1;
    };
    // The leading car has the higher index, so index order would give it the wrong position.
    const ahead = race.cars[9]!;
    const behind = race.cars[5]!;
    const lineUp = (): void => {
      put(ahead, track.length - 10, -35);
      put(behind, track.length - 40, 35);
      race.step(SIM_DT);
    };
    lineUp();
    for (const car of [ahead, behind]) {
      car.lap = race.laps - 1;
      car.maxLap = race.laps - 1;
    }
    lineUp();
    put(ahead, 10, -35);
    put(behind, 5, 35);
    race.step(SIM_DT);
    expect(ahead.finishPos).toBe(1);
    expect(behind.finishPos).toBe(2);
  });
});
