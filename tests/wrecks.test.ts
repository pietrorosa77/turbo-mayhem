import { describe, expect, it } from 'vitest';
import { buildTrack, createRace } from '../src/game/championship';
import { SIM_DT } from '../src/game/data';
import { createPractice, createSingleRace, type WreckRule } from '../src/game/modes';
import type { Race, RaceEvent } from '../src/game/race';
import { LOOKS, season } from './helpers/champ';

/** A single race (one person by default) with the lights already out. */
function raceOf(opts: { players?: number; cars?: number; wrecks?: WreckRule; laps?: number; attract?: boolean } = {}) {
  const session = createSingleRace({
    players: LOOKS.slice(0, opts.players ?? 1),
    difficulty: 'normal',
    laps: opts.laps ?? 2,
    theme: 'meadow',
    budget: 0,
    cars: opts.cars,
    wrecks: opts.wrecks,
    seed: 7,
  });
  const track = buildTrack(session.champ, 0, session.rules.theme);
  const race = createRace(session.champ, track, { rules: session.rules, attract: opts.attract });
  while (race.phase === 'countdown') race.step(SIM_DT);
  return { ...session, race };
}

function advance(race: Race, seconds: number): void {
  for (let i = 0; i < seconds / SIM_DT; i++) race.step(SIM_DT);
}

/** The cars by id in the order the race ranks them. */
const ranking = (race: Race): number[] => race.results().map((r) => r.car);

describe('the rule that wrecks stay out', () => {
  it('is part of a single race, defaults to the usual one, and never applies to practice or a season', () => {
    expect(createSingleRace({ players: LOOKS.slice(0, 1), difficulty: 'normal', laps: 0, theme: 'random', budget: 0 }).rules.wrecks).toBe('respawn');
    expect(raceOf({ wrecks: 'out' }).rules.wrecks).toBe('out');
    expect(raceOf({ wrecks: 'out' }).race.wrecksOut).toBe(true);
    expect(raceOf({ wrecks: 'respawn' }).race.wrecksOut).toBe(false);
    expect(raceOf().race.wrecksOut).toBe(false);

    const champ = season({ seed: 3 });
    expect(createRace(champ, buildTrack(champ)).wrecksOut).toBe(false);
    const practice = createPractice({ players: LOOKS.slice(0, 1), theme: 'meadow', targets: 4, fightBack: false, seed: 3 });
    expect(practice.rules.wrecks).toBe('respawn');
    // Even a practice session told to keep wrecks out never does: it has no end for anybody to be out of.
    const forced = createRace(practice.champ, buildTrack(practice.champ, 0, 'meadow'), { rules: { ...practice.rules, wrecks: 'out' } });
    expect(forced.wrecksOut).toBe(false);
  });

  it('brings a wreck back after a moment when it is not asked to keep it out', () => {
    const { race } = raceOf({ cars: 4 });
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    const car = race.cars[2]!;
    race.wreck(car, -1);
    expect(car.state).toBe('wrecked');
    expect(car.out).toBe(false);
    advance(race, 3);
    expect(car.state).toBe('racing');
    expect(events.filter((e) => e.type === 'respawn')).toHaveLength(1);
  });

  it('keeps a wreck out for good, still burning where it stopped, in the order cars went out', () => {
    const { race } = raceOf({ cars: 5, wrecks: 'out' });
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    const [a, b] = [race.cars[3]!, race.cars[1]!];
    race.wreck(a, -1);
    advance(race, 1);
    race.wreck(b, -1);
    advance(race, 20);
    expect([a.out, b.out]).toEqual([true, true]);
    expect([a.state, b.state]).toEqual(['wrecked', 'wrecked']);
    expect([a.outOrder, b.outOrder]).toEqual([1, 2]);
    expect(b.outAt).toBeGreaterThan(a.outAt);
    expect(events.filter((e) => e.type === 'respawn')).toHaveLength(0);
    expect(race.phase).toBe('running');
  });

  it('does not put a car out that has already crossed the line, and a wreck that slides over it finishes nothing', () => {
    const { race } = raceOf({ cars: 4, wrecks: 'out' });
    const done = race.cars[2]!;
    done.finished = true;
    done.finishPos = ++race.finishedCount;
    race.wreck(done, -1);
    expect(done.out).toBe(false);
    advance(race, 3);
    expect(done.state).toBe('racing');

    const slider = race.cars[1]!;
    race.wreck(slider, -1);
    slider.lap = race.laps;
    (race as unknown as { onLineCrossed(c: typeof slider): void }).onLineCrossed(slider);
    expect(slider.finished).toBe(false);
  });
});

describe('who finishes where when wrecks stay out', () => {
  it('ranks the cars that finished, then those still racing, then those that are out with the last one out first', () => {
    const { race } = raceOf({ cars: 6, wrecks: 'out' });
    race.cars.forEach((c, i) => (c.progress = 5000 - i * 100));
    race.wreck(race.cars[4]!, -1);
    race.wreck(race.cars[2]!, -1);
    expect(ranking(race)).toEqual([0, 1, 3, 5, 2, 4]);
    // A car that crossed the line beats everybody, however far the others got.
    const flag = race.cars[5]!;
    flag.finished = true;
    flag.finishPos = ++race.finishedCount;
    expect(ranking(race)).toEqual([5, 0, 1, 3, 2, 4]);
    const results = race.results();
    expect(results.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(results.filter((r) => r.out).map((r) => r.car)).toEqual([2, 4]);
    expect(results.filter((r) => r.survived)).toHaveLength(0);
  });

  it('keeps the usual order when nobody is out', () => {
    const { race } = raceOf({ cars: 5, wrecks: 'out' });
    race.cars.forEach((c, i) => (c.progress = 100 + i * 10));
    expect(ranking(race)).toEqual([4, 3, 2, 1, 0]);
  });

  it('puts the car that had got further ahead of one that went out in the very same moment, whichever index they have', () => {
    const { race } = raceOf({ cars: 4, wrecks: 'out' });
    race.cars.forEach((c, i) => (c.progress = 100 + i * 10));
    race.cars[0]!.progress = 900;
    // Both go out in the same step (a head-on): the second one called gets the later `outOrder`, but the first had got further.
    race.wreck(race.cars[0]!, race.cars[1]!.index);
    race.wreck(race.cars[1]!, race.cars[0]!.index);
    expect(race.cars[0]!.outAt).toBe(race.cars[1]!.outAt);
    expect(race.cars[1]!.outOrder).toBeGreaterThan(race.cars[0]!.outOrder);
    expect(ranking(race)).toEqual([3, 2, 0, 1]);
  });

  it('ends a duel in which both cars go out at once with no winner, the one that had got further ahead', () => {
    const { race } = raceOf({ players: 2, cars: 2, wrecks: 'out' });
    race.wreck(race.cars[0]!, 1);
    race.wreck(race.cars[1]!, 0);
    race.step(SIM_DT);
    expect(race.phase).toBe('over');
    expect(race.survivor).toBeNull();
    const ahead = race.cars[0]!.progress >= race.cars[1]!.progress ? 0 : 1;
    expect(ranking(race)).toEqual([ahead, 1 - ahead]);
    expect(race.results().every((r) => r.out && !r.survived)).toBe(true);
  });
});

describe('what runs into a wreck that is out', () => {
  /** Puts `car` `gap` units behind `ahead` along the way `ahead` points, going at it at `speed`. */
  function driveInto(car: Race['cars'][number], ahead: Race['cars'][number], speed: number): void {
    const gap = (car.radius + ahead.radius) * 0.6;
    car.place(ahead.x - Math.cos(ahead.angle) * gap, ahead.y - Math.sin(ahead.angle) * gap, ahead.angle);
    car.vx = Math.cos(ahead.angle) * speed;
    car.vy = Math.sin(ahead.angle) * speed;
    car.invuln = 0;
  }

  it('earns nothing for the wreck: no kill and no bounty when a car dies on it', () => {
    const { race } = raceOf({ cars: 3, wrecks: 'out' });
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    const wreck = race.cars[1]!;
    const victim = race.cars[2]!;
    race.wreck(wreck, -1);
    wreck.vx = 0;
    wreck.vy = 0;
    // The wreck lies in the road and a car with almost no armor left drives into it at speed.
    driveInto(victim, wreck, 450);
    victim.hp = 2;
    events.length = 0;
    race.step(SIM_DT);
    expect(victim.state).toBe('wrecked');
    expect(wreck.kills).toBe(0);
    expect(wreck.cash).toBe(0);
    expect(events.find((e) => e.type === 'wreck' && e.car === victim.index)).toMatchObject({ by: -1 });
  });

  it('still credits a car that is racing when it is the one that does the damage', () => {
    const { race } = raceOf({ cars: 3, wrecks: 'out' });
    const rammer = race.cars[1]!;
    const victim = race.cars[2]!;
    victim.vx = 0;
    victim.vy = 0;
    driveInto(rammer, victim, 450);
    victim.hp = 2;
    victim.invuln = 0;
    race.step(SIM_DT);
    expect(victim.state).toBe('wrecked');
    expect(rammer.kills).toBe(1);
  });
});

describe('the end of a race where wrecks stay out', () => {
  it('is won by the last car that is not out, at once, without it having to finish', () => {
    const { race } = raceOf({ cars: 3, wrecks: 'out' });
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    race.wreck(race.cars[1]!, race.cars[0]!.index);
    advance(race, 0.5);
    expect(race.phase).toBe('running');
    race.wreck(race.cars[2]!, race.cars[0]!.index);
    race.step(SIM_DT);
    expect(race.phase).toBe('over');
    expect(race.survivor).toBe(race.cars[0]);
    expect(events.filter((e) => e.type === 'survivor')).toEqual([{ type: 'survivor', car: 0 }]);
    const results = race.results();
    expect(results.map((r) => r.car)).toEqual([0, 2, 1]);
    expect(results[0]).toMatchObject({ car: 0, survived: true, finished: false, out: false, kills: 2 });
    expect(results.slice(1).every((r) => r.out && !r.survived)).toBe(true);
    // Once it is over nothing changes any more.
    advance(race, 2);
    expect(events.filter((e) => e.type === 'survivor')).toHaveLength(1);
  });

  it('is a duel to the death between two people: the first wreck ends it, and the other one wins', () => {
    const { race } = raceOf({ players: 2, cars: 2, wrecks: 'out' });
    race.wreck(race.humans[0]!.car, race.humans[1]!.car.index);
    race.step(SIM_DT);
    expect(race.phase).toBe('over');
    expect(ranking(race)).toEqual([1, 0]);
    expect(race.results()[0]).toMatchObject({ survived: true });
  });

  it('is not over while two cars are still on the road', () => {
    const { race } = raceOf({ cars: 4, wrecks: 'out' });
    race.wreck(race.cars[1]!, -1);
    race.wreck(race.cars[2]!, -1);
    advance(race, 5);
    expect(race.phase).toBe('running');
    expect(race.survivor).toBeNull();
  });

  it('does not make a winner of the last car when somebody has already crossed the line', () => {
    const { race } = raceOf({ cars: 3, wrecks: 'out' });
    const winner = race.cars[0]!;
    winner.finished = true;
    winner.finishPos = ++race.finishedCount;
    race.wreck(race.cars[1]!, -1);
    advance(race, 0.2);
    race.wreck(race.cars[2]!, -1);
    race.step(SIM_DT);
    // The human (car 0) is done, and so is everybody else: it ends the usual way, with nobody a survivor.
    expect(race.phase).toBe('over');
    expect(race.survivor).toBeNull();
    expect(ranking(race)).toEqual([0, 2, 1]);
  });

  it('gives the others a few seconds, then ends, when every person is out but the computer cars race on', () => {
    const { race } = raceOf({ players: 2, cars: 6, wrecks: 'out' });
    expect(race.humansDone).toBe(false);
    race.wreck(race.humans[0]!.car, -1);
    expect(race.humansDone).toBe(false);
    race.wreck(race.humans[1]!.car, -1);
    expect(race.humansDone).toBe(true);
    advance(race, 8);
    expect(race.phase).toBe('running');
    advance(race, 2.5);
    expect(race.phase).toBe('over');
    expect(race.survivor).toBeNull();
    // The people rank behind every computer car that was still on the road.
    expect(ranking(race).slice(-2).sort()).toEqual([0, 1]);
  });

  it('lets people who are out skip the wait, and goes on while another person is still racing', () => {
    const { race } = raceOf({ players: 2, cars: 6, wrecks: 'out' });
    race.wreck(race.humans[0]!.car, -1);
    advance(race, 15);
    expect(race.phase).toBe('running');
    race.wreck(race.humans[1]!.car, -1);
    race.skip();
    race.step(SIM_DT);
    expect(race.phase).toBe('over');
  });

  it('runs a whole race of computer drivers to the end past the wrecks they leave on the road', () => {
    const { race } = raceOf({ cars: 8, wrecks: 'out', laps: 2, attract: true });
    expect(race.humans).toHaveLength(0);
    let wrecked = 0;
    for (let second = 0; second < 600 && race.phase !== 'over'; second++) {
      // Every few seconds the car in front goes out, wherever it is on the track.
      if (second >= 6 && second % 3 === 0 && wrecked < 4) {
        const leader = race.order.find((c) => !c.out && !c.finished);
        if (leader) {
          race.wreck(leader, -1);
          wrecked++;
        }
      }
      advance(race, 1);
    }
    expect(race.phase).toBe('over');
    const results = race.results();
    expect(results.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(results.filter((r) => r.out).length).toBeGreaterThanOrEqual(wrecked);
    // Everybody who was not put out got round.
    expect(results.every((r) => r.out || r.finished || r.survived)).toBe(true);
    expect(race.cars.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.hp))).toBe(true);
  }, 120_000);
});
