import { describe, expect, it } from 'vitest';
import {
  COUNT_CAP,
  PODIUM_CARS,
  TALLY,
  TROPHIES,
  addRace,
  earnedTrophies,
  emptyStats,
  recordFromResults,
  sanitizeStats,
  trophyProgress,
  unlockTrophies,
  type CareerStats,
  type RaceRecord,
  type ResultLine,
} from '../src/game/career';
import type { Car } from '../src/game/car';
import { buildTrack, createRace } from '../src/game/championship';
import { SIM_DT } from '../src/game/data';
import type { Pad } from '../src/game/pads';
import type { Race } from '../src/game/race';
import { season } from './helpers/champ';

/** A race that went the player's way, from which each test spoils what it is about. */
const race = (over: Partial<RaceRecord> = {}): RaceRecord => ({
  position: 1,
  cars: 15,
  placed: true,
  survived: false,
  fastestLap: false,
  kills: 0,
  wrecks: 0,
  boosts: 0,
  ramps: 0,
  crates: 0,
  money: 0,
  ...over,
});

const ids = (trophies: { id: string }[]): string[] => trophies.map((t) => t.id);

describe('the trophies', () => {
  it('are each named once, ask for something, and count a deed that is counted', () => {
    expect(new Set(TROPHIES.map((t) => t.id)).size).toBe(TROPHIES.length);
    expect(new Set(TROPHIES.map((t) => t.name)).size).toBe(TROPHIES.length);
    const counted = TALLY.map((t) => t.key);
    for (const t of TROPHIES) {
      expect(counted, t.id).toContain(t.stat);
      expect(t.need, t.id).toBeGreaterThanOrEqual(1);
      expect(t.name.length, t.id).toBeGreaterThan(3);
      expect(t.text.length, t.id).toBeGreaterThan(10);
      expect(t.glyph.length, t.id).toBeGreaterThan(0);
    }
  });

  it('are earned by the deed and not before it: a career one short of what a trophy asks has not got it, and gets it at the number, once', () => {
    for (const trophy of TROPHIES) {
      const stats = emptyStats();
      stats[trophy.stat] = trophy.need - 1;
      expect(ids(unlockTrophies(stats)), `${trophy.id}, one short`).not.toContain(trophy.id);
      stats[trophy.stat] = trophy.need;
      expect(ids(unlockTrophies(stats)), trophy.id).toContain(trophy.id);
      expect(ids(unlockTrophies(stats)), `${trophy.id}, a second time`).toEqual([]);
    }
  });

  it('show how far along a career is, and stop at what it takes', () => {
    expect(earnedTrophies(emptyStats())).toEqual([]);
    for (const trophy of TROPHIES) {
      const fresh = emptyStats();
      fresh[trophy.stat] = trophy.need - 1;
      expect(trophyProgress(fresh, trophy)).toEqual({ have: trophy.need - 1, need: trophy.need });
      fresh[trophy.stat] = trophy.need * 3;
      expect(trophyProgress(fresh, trophy), 'progress stops at what it takes').toEqual({ have: trophy.need, need: trophy.need });
    }
  });
});

describe('what a race adds to a career', () => {
  it('counts a win in a full field, with everything that went with it', () => {
    const stats = emptyStats();
    addRace(stats, race({ fastestLap: true, kills: 3, boosts: 2, ramps: 1, crates: 4, money: 2500 }));
    expect(stats).toMatchObject({ races: 1, wins: 1, podiums: 1, fastestLaps: 1, kills: 3, wrecks: 0, cleanWins: 1, lastStanding: 0, boosts: 2, ramps: 1, crates: 4, money: 2500, championships: 0 });
  });

  it('gives a podium only for a place in the first three, in a field of four cars or more, that was earned', () => {
    const podiums = (r: Partial<RaceRecord>): number => {
      const stats = emptyStats();
      addRace(stats, race(r));
      return stats.podiums;
    };
    expect(podiums({ position: 3 })).toBe(1);
    expect(podiums({ position: 4 })).toBe(0);
    expect(podiums({ position: 1, cars: PODIUM_CARS })).toBe(1);
    expect(podiums({ position: 2, cars: PODIUM_CARS - 1 })).toBe(0);
    expect(podiums({ position: 2, placed: false })).toBe(0);
  });

  it('gives no win to a car that did not finish, but counts the race and what was done in it', () => {
    const stats = emptyStats();
    addRace(stats, race({ placed: false, position: 1, kills: 2, wrecks: 1 }));
    expect(stats).toMatchObject({ races: 1, wins: 0, podiums: 0, kills: 2, wrecks: 1, cleanWins: 0 });
  });

  it('keeps a win that was not clean apart from one that was, and counts the last car on the road', () => {
    const stats = emptyStats();
    addRace(stats, race({ wrecks: 2 }));
    expect([stats.wins, stats.cleanWins]).toEqual([1, 0]);
    addRace(stats, race({ survived: true }));
    expect([stats.wins, stats.cleanWins, stats.lastStanding]).toEqual([2, 1, 1]);
    // Surviving without winning is not a win.
    addRace(stats, race({ survived: true, position: 2 }));
    expect(stats.lastStanding).toBe(1);
  });

  it('takes a championship only when it was won, and a hardcore one only when it was played so', () => {
    const titles = (season: RaceRecord['season']): [number, number] => {
      const stats = emptyStats();
      addRace(stats, race({ season }));
      return [stats.championships, stats.hardcoreTitles];
    };
    expect(titles(undefined)).toEqual([0, 0]);
    expect(titles({ won: false, hardcore: true })).toEqual([0, 0]);
    expect(titles({ won: true, hardcore: false })).toEqual([1, 0]);
    expect(titles({ won: true, hardcore: true })).toEqual([1, 1]);
  });

  it('ignores a number that is not a number or is less than none, and never passes the cap', () => {
    const stats = emptyStats();
    addRace(stats, race({ kills: Number.NaN, wrecks: -4, money: Number.POSITIVE_INFINITY, ramps: 2.9 }));
    expect([stats.kills, stats.wrecks, stats.money, stats.ramps]).toEqual([0, 0, 0, 2]);
    stats.money = COUNT_CAP - 5;
    addRace(stats, race({ money: 1e9 }));
    expect(stats.money).toBe(COUNT_CAP);
  });
});

describe('earning a trophy', () => {
  it('happens in the race that does the deed, once, and the trophy stays', () => {
    const stats = emptyStats();
    expect(ids(addRace(stats, race({ position: 9 })))).toEqual(['first-flag']);
    expect(ids(addRace(stats, race({ position: 1 })))).toEqual(['winner', 'untouchable']);
    expect(ids(addRace(stats, race({ position: 1 })))).toEqual([]);
    expect(ids(earnedTrophies(stats))).toEqual(['first-flag', 'winner', 'untouchable']);
  });

  it('can be several at once, and a deed that is counted in many races builds up to its trophy', () => {
    const stats = emptyStats();
    let earned: string[] = [];
    for (let i = 0; i < 25; i++) earned = earned.concat(ids(addRace(stats, race({ position: 5, kills: 1 }))));
    expect(earned).toEqual(['first-flag', 'demolition']);
    expect(stats.kills).toBe(25);
    expect(ids(addRace(stats, race({ season: { won: true, hardcore: true }, position: 1, money: 100000, ramps: 10, crates: 15, fastestLap: false })))).toEqual(
      ['winner', 'champion', 'hardcore-hero', 'untouchable', 'daredevil', 'gambler', 'tycoon'],
    );
  });
});

describe('a career read from disk', () => {
  it('is whatever the game can use: an empty career for anything that is not one', () => {
    for (const junk of [null, undefined, 'career', 7, [], [1, 2], true]) expect(sanitizeStats(junk), String(junk)).toEqual(emptyStats());
  });

  it('keeps whole numbers from none to the cap, and puts none where a number is not one', () => {
    const stats = sanitizeStats({ races: 12.9, wins: -3, podiums: 'many', kills: Number.NaN, wrecks: null, money: 1e99, ramps: Number.POSITIVE_INFINITY, crates: 7 });
    expect(stats).toMatchObject({ races: 12, wins: 0, podiums: 0, kills: 0, wrecks: 0, money: COUNT_CAP, ramps: 0, crates: 7 });
  });

  it('keeps the trophies the game knows once each, and drops the rest', () => {
    expect(sanitizeStats({ unlocked: ['winner', 'winner', 'no-such-trophy', 5, null, 'champion'] }).unlocked).toEqual(['winner', 'champion']);
    expect(sanitizeStats({ unlocked: 'winner' }).unlocked).toEqual([]);
  });

  it('is the same career after a round trip through what is written', () => {
    const stats = emptyStats();
    addRace(stats, race({ kills: 3, ramps: 1, money: 1200 }));
    const again: CareerStats = sanitizeStats(JSON.parse(JSON.stringify(stats)));
    expect(again).toEqual(stats);
  });
});

describe('the record of a race', () => {
  const line = (car: number, over: Partial<ResultLine> = {}): ResultLine => ({ car, position: car + 1, finished: true, survived: false, fastestLap: false, kills: 0, ...over });

  it('is what happened to player 1, the car with number 0, among as many cars as raced', () => {
    const results = [line(3, { position: 1, kills: 9, ramps: 8 }), line(0, { position: 2, kills: 2, wrecks: 1, boosts: 3, ramps: 4, crates: 5, fastestLap: true }), line(1), line(2)];
    expect(recordFromResults(results, 700)).toEqual({
      position: 2,
      cars: 4,
      placed: true,
      survived: false,
      fastestLap: true,
      kills: 2,
      wrecks: 1,
      boosts: 3,
      ramps: 4,
      crates: 5,
      money: 700,
    });
  });

  it('places a car that finished or won by being the last on the road, and no other', () => {
    const placed = (over: Partial<ResultLine>): boolean => recordFromResults([line(0, over)], 0)!.placed;
    expect(placed({ finished: true })).toBe(true);
    expect(placed({ finished: false, survived: true })).toBe(true);
    expect(placed({ finished: false, survived: false })).toBe(false);
  });

  it('counts what a line does not say as none, and passes on how the season ended', () => {
    const plain = recordFromResults([line(0)], 0)!;
    expect([plain.wrecks, plain.boosts, plain.ramps, plain.crates]).toEqual([0, 0, 0, 0]);
    expect('season' in plain).toBe(false);
    expect(recordFromResults([line(0)], 0, { won: true, hardcore: false })!.season).toEqual({ won: true, hardcore: false });
  });

  it('is nothing when there is no player 1 in the results', () => {
    expect(recordFromResults([], 0)).toBeNull();
    expect(recordFromResults([line(1), line(2)], 0)).toBeNull();
  });
});

describe('what a race tells the career', () => {
  const newRace = (seed: number, opts: { mystery?: boolean } = {}): { race: Race; car: Car } => {
    const champ = season({ seed });
    const race = createRace(champ, buildTrack(champ), opts);
    race.phase = 'running';
    return { race, car: race.humans[0]!.car };
  };

  /** Sets the car on the road before a pad, going along it at speed with the pedal down, and drives on for a moment. */
  const driveOver = (race: Race, car: Car, pad: Pad, speed: number): void => {
    car.place(pad.x - Math.cos(pad.angle) * (pad.halfLength + 30), pad.y - Math.sin(pad.angle) * (pad.halfLength + 30), pad.angle);
    car.vx = Math.cos(pad.angle) * speed;
    car.vy = Math.sin(pad.angle) * speed;
    car.air = 0;
    car.padCool = 0;
    race.track.locate(car.x, car.y, -1, car.loc);
    car.seg = car.loc.seg;
    race.humans[0]!.keys.up = true;
    for (let t = 0; t < 0.5; t += SIM_DT) race.step(SIM_DT);
  };

  /** What the career is told of the race so far, as the app tells it. */
  const told = (race: Race): RaceRecord => recordFromResults(race.results(), 0)!;

  it('counts the mystery crates a car opens', () => {
    const { race, car } = newRace(5, { mystery: true });
    expect(told(race).crates).toBe(0);
    const crate = race.pickups.find((p) => p.kind === 'mystery')!;
    car.place(crate.x, crate.y, 0);
    race.track.locate(car.x, car.y, -1, car.loc);
    car.seg = car.loc.seg;
    race.step(SIM_DT);
    expect(car.crates).toBe(1);
    expect(told(race)).toMatchObject({ crates: 1, boosts: 0, ramps: 0 });
  });

  it('counts a boost strip driven over, once', () => {
    const { race, car } = newRace(5);
    driveOver(race, car, race.pads.find((p) => p.kind === 'boost')!, 400);
    expect(told(race)).toMatchObject({ boosts: 1, ramps: 0, crates: 0 });
  });

  it('counts a ramp taken, once', () => {
    const { race, car } = newRace(4);
    driveOver(race, car, race.pads.find((p) => p.kind === 'ramp')!, 500);
    expect(told(race)).toMatchObject({ ramps: 1, boosts: 0, crates: 0 });
  });

  it('counts the times a car was wrecked up to the flag, and not the wrecks after it', () => {
    const champ = season({ seed: 8 });
    const race = createRace(champ, buildTrack(champ));
    const car = race.humans[0]!.car;
    car.autopilot = true;
    car.wrecks = 2;
    while (!car.finished && race.time < 400) race.step(SIM_DT);
    expect(car.finished).toBe(true);
    expect(car.finishWrecks).toBe(car.wrecks);
    car.wrecks += 3;
    expect(race.results().find((r) => r.car === car.index)!.wrecks).toBe(car.finishWrecks);
  });
});
