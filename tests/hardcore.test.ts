import { describe, expect, it } from 'vitest';
import { isChampionship } from '../src/core/storage';
import { buildSpec } from '../src/game/car';
import {
  buildTrack,
  buyCar,
  buyRepair,
  buyUpgrade,
  conditionOf,
  createChampionship,
  createRace,
  recordRace,
  repairOffer,
  type Championship,
} from '../src/game/championship';
import { MIN_CONDITION, REPAIR_PRICE_PER_HP, REPAIR_STEP, SIM_DT } from '../src/game/data';
import { createSingleRace } from '../src/game/modes';
import { RESPAWN_CONDITION, type Race } from '../src/game/race';
import { LOOKS, season } from './helpers/champ';

const hardcoreSeason = (seed = 5, players = 1): Championship => {
  const champ = season({ seed, players, totalRaces: 4 });
  champ.hardcore = true;
  return champ;
};

/** The race of the current round, with the first human's car at `share` of its full armor. */
function raceWith(champ: Championship, share: number): { race: Race; maxHp: number } {
  const race = createRace(champ, buildTrack(champ));
  const car = race.humans[0]!.car;
  car.hp = car.spec.maxHp * share;
  return { race, maxHp: car.spec.maxHp };
}

const record = (champ: Championship, race: Race, keepDamage?: boolean) => recordRace(champ, race.results(), race.track, race.laps, keepDamage);

describe('hardcore damage: a season of it', () => {
  it('is hardcore only when asked, and says nothing of it in a save otherwise', () => {
    const opts = { players: [LOOKS[0]!], difficulty: 'normal' as const, totalRaces: 4, seed: 3 };
    expect(createChampionship({ ...opts, hardcore: true }).hardcore).toBe(true);
    for (const plain of [createChampionship(opts), createChampionship({ ...opts, hardcore: false })]) {
      expect('hardcore' in plain).toBe(false);
      expect('condition' in plain.players[0]!).toBe(false);
      expect(JSON.stringify(plain)).not.toMatch(/hardcore|condition/);
    }
  });

  it('starts the car as the last race left it, and every other kind of race as good as new', () => {
    const champ = hardcoreSeason();
    champ.players[0]!.condition = 0.5;
    const hardcore = createRace(champ, buildTrack(champ)).humans[0]!.car;
    expect(hardcore.hp).toBeCloseTo(hardcore.spec.maxHp * 0.5, 6);
    // The switch of the option, an attract race and a single race all ignore it.
    const off = createRace(champ, buildTrack(champ), { damage: false }).humans[0]!.car;
    expect(off.hp).toBe(off.spec.maxHp);
    expect(createRace(champ, buildTrack(champ), { attract: true }).cars[0]!.hp).toBe(off.spec.maxHp);
    const single = createSingleRace({ players: [LOOKS[0]!], difficulty: 'normal', laps: 3, theme: 'meadow', budget: 0, cars: 4, wrecks: 'respawn', seed: 9 });
    single.champ.hardcore = true;
    single.champ.players[0]!.condition = 0.5;
    expect(createRace(single.champ, buildTrack(single.champ, 0, single.rules.theme), { rules: single.rules }).humans[0]!.car.hp).toBe(off.spec.maxHp);
    // A season that is not hardcore never reads the condition, whatever it says.
    const plain = season({ seed: 5, totalRaces: 4 });
    plain.players[0]!.condition = 0.5;
    expect(createRace(plain, buildTrack(plain)).humans[0]!.car.hp).toBe(off.spec.maxHp);
  });

  it('keeps what a race left of the armor for the next one, but never less than the mechanics can get going', () => {
    const champ = hardcoreSeason();
    const first = raceWith(champ, 0.4);
    const outcome = record(champ, first.race)[0]!;
    expect(champ.players[0]!.condition).toBeCloseTo(0.4, 6);
    expect(outcome.condition).toBeCloseTo(0.4, 6);

    const worn = raceWith(champ, 0.02);
    record(champ, worn.race);
    expect(champ.players[0]!.condition).toBe(MIN_CONDITION);
  });

  it('counts a car that is wrecked when the race ends as put back on the road', () => {
    const champ = hardcoreSeason();
    const { race } = raceWith(champ, 0.1);
    race.humans[0]!.car.state = 'wrecked';
    record(champ, race);
    expect(champ.players[0]!.condition).toBe(RESPAWN_CONDITION);
  });

  it('keeps nothing in a season that is not hardcore, or with the option switched off', () => {
    const plain = season({ seed: 5, totalRaces: 4 });
    const { race } = raceWith(plain, 0.3);
    expect(record(plain, race)[0]!.condition).toBeUndefined();
    expect('condition' in plain.players[0]!).toBe(false);

    const champ = hardcoreSeason();
    const switchedOff = raceWith(champ, 0.3);
    expect(record(champ, switchedOff.race, false)[0]!.condition).toBeUndefined();
    expect('condition' in champ.players[0]!).toBe(false);
  });

  it('carries the damage of a real race into the next one', () => {
    const champ = hardcoreSeason(8);
    const track = buildTrack(champ);
    const race = createRace(champ, track);
    for (const human of race.humans) human.car.autopilot = true;
    const hit = race.humans[0]!.car;
    let atTheLine = -1;
    while (race.phase !== 'over' && race.time < 400) {
      race.step(SIM_DT);
      if (atTheLine < 0 && hit.finished) atTheLine = hit.hp / hit.spec.maxHp;
    }
    expect(hit.finished).toBe(true);
    record(champ, race);
    // Whatever the race did to the car up to the flag (a clean race leaves it as new) is what the next one starts with.
    const condition = champ.players[0]!.condition!;
    expect(condition).toBeCloseTo(Math.max(MIN_CONDITION, atTheLine), 6);
    const next = createRace(champ, buildTrack(champ)).humans[0]!.car;
    expect(next.hp).toBeCloseTo(next.spec.maxHp * condition, 6);
  });

  it('bills a car for the damage up to the flag, not for what hits it on autopilot while the others finish', () => {
    const champ = hardcoreSeason(8);
    const race = createRace(champ, buildTrack(champ));
    const car = race.humans[0]!.car;
    car.autopilot = true;
    while (!car.finished && race.time < 400) race.step(SIM_DT);
    expect(car.finished).toBe(true);
    const left = () => race.results().find((r) => r.car === car.index)!.conditionLeft!;
    const atTheLine = left();
    expect(atTheLine).toBeCloseTo(car.hp / car.spec.maxHp, 6);
    car.hp = car.spec.maxHp * 0.05;
    expect(left()).toBe(atTheLine);
    car.state = 'wrecked';
    expect(left()).toBe(atTheLine);
  });
});

describe('hardcore damage: repairs', () => {
  const hitPoints = (champ: Championship): number => buildSpec(champ.players[0]!.modelId, champ.players[0]!.upgrades).maxHp;
  const wholeStep = (champ: Championship): number => Math.round((REPAIR_STEP * hitPoints(champ) * REPAIR_PRICE_PER_HP) / 10) * 10;

  it('sell a quarter of the armor at a time, for what the hit points cost to the nearest $10', () => {
    const champ = hardcoreSeason();
    const player = champ.players[0]!;
    expect(conditionOf(player)).toBe(1);
    expect(repairOffer(player)).toEqual({ kind: 'sound', cost: 0 });
    player.condition = 0.5;
    const cost = wholeStep(champ);
    expect(repairOffer(player)).toEqual({ kind: 'repair', to: 0.75, cost });
    expect(cost % 10).toBe(0);
    // More armor to put back means more to pay.
    player.money = 1e6;
    for (let i = 0; i < 3; i++) buyUpgrade(player, 'armor');
    const dearer = repairOffer(player);
    expect(dearer.kind === 'repair' && dearer.cost).toBeGreaterThan(cost);
  });

  it('are refused without the money, taken in steps, and never go beyond as good as new', () => {
    const champ = hardcoreSeason();
    const player = champ.players[0]!;
    player.condition = 0.3;
    const offer = repairOffer(player);
    if (offer.kind !== 'repair') throw new Error('the car is damaged');
    player.money = offer.cost - 1;
    expect(buyRepair(player)).toBe(false);
    expect([player.money, player.condition]).toEqual([offer.cost - 1, 0.3]);
    player.money = offer.cost;
    expect(buyRepair(player)).toBe(true);
    expect([player.money, player.condition]).toEqual([0, 0.55]);

    player.money = 1e6;
    while (repairOffer(player).kind === 'repair') expect(buyRepair(player)).toBe(true);
    expect(player.condition).toBe(1);
    expect(buyRepair(player)).toBe(false);
    // The last step is a part of one: it costs what is left to put back, not a whole step.
    player.condition = 0.9;
    const last = repairOffer(player);
    expect(last.kind === 'repair' && last.to).toBe(1);
    expect(last.cost).toBeLessThan(wholeStep(champ));
  });

  it('are not needed with a new car: the dealership gives one that is as good as new, and leaves a season without damage alone', () => {
    const champ = hardcoreSeason();
    const player = champ.players[0]!;
    player.money = 1e6;
    player.condition = 0.3;
    expect(buyCar(player, 'phantom')).toBe(true);
    expect(player.condition).toBe(1);
    const plain = season({ seed: 5, totalRaces: 4 }).players[0]!;
    plain.money = 1e6;
    expect(buyCar(plain, 'phantom')).toBe(true);
    expect('condition' in plain).toBe(false);
  });
});

describe('hardcore damage: saves', () => {
  const copyOf = (champ: Championship): any => JSON.parse(JSON.stringify(champ));

  it('keep the option and the condition, and are read by anything that knows nothing of them', () => {
    const champ = hardcoreSeason();
    champ.players[0]!.condition = 0.62;
    const { race } = raceWith(champ, 0.62);
    record(champ, race);
    const saved = copyOf(champ);
    expect(isChampionship(saved)).toBe(true);
    expect(saved.hardcore).toBe(true);
    expect(saved.players[0].condition).toBeCloseTo(0.62, 6);
    // Take the new fields away and what is left is a save from before them: it is still a save.
    delete saved.hardcore;
    delete saved.players[0].condition;
    for (const outcome of saved.history[0].outcomes) delete outcome.condition;
    expect(isChampionship(saved)).toBe(true);
  });

  it('refuse a condition that is not a share, and an option that is not a yes or a no', () => {
    const champ = hardcoreSeason();
    const accepted = (damage: (c: any) => void): boolean => {
      const copy = copyOf(champ);
      damage(copy);
      return isChampionship(copy);
    };
    expect(accepted((c) => (c.players[0].condition = 0))).toBe(true);
    expect(accepted((c) => (c.players[0].condition = 1))).toBe(true);
    expect(accepted((c) => (c.players[0].condition = 1.5))).toBe(false);
    expect(accepted((c) => (c.players[0].condition = -0.1))).toBe(false);
    expect(accepted((c) => (c.players[0].condition = 'half'))).toBe(false);
    expect(accepted((c) => (c.hardcore = 'yes'))).toBe(false);
  });
});
