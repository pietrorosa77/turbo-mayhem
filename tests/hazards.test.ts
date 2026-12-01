import { describe, expect, it } from 'vitest';
import type { Car } from '../src/game/car';
import { buildTrack, createRace, type RaceOptions } from '../src/game/championship';
import { SIM_DT, THEME_ORDER, type ThemeId } from '../src/game/data';
import { isPatch, onPatch, placePads, placePatches, type Pad, type PatchKind } from '../src/game/pads';
import { createPractice } from '../src/game/modes';
import type { Race, RaceEvent } from '../src/game/race';
import { TrackPoint, type Track } from '../src/game/track';
import { generateTrack } from '../src/game/trackgen';
import { LOOKS, season } from './helpers/champ';

const tracks = THEME_ORDER.flatMap((theme) => [3, 8, 21, 55].map((seed) => generateTrack({ seed: seed * 7919, theme })));

/** The patches of a track and a seed, as a race places them: after the pads. */
const patchesOf = (track: Track, seed: number): Pad[] => placePatches(track, seed, placePads(track, seed));

/** The most the road bends within `reach` of a spot on the track. */
function bend(track: Track, s: number, reach: number): number {
  const point = new TrackPoint();
  let worst = 0;
  for (let at = s - reach; at <= s + reach; at += 20) {
    track.pointAt(((at % track.length) + track.length) % track.length, point);
    worst = Math.max(worst, Math.abs(point.kappa));
  }
  return worst;
}

describe('where the patches of mud and ice go', () => {
  it('is the same every time for a track and a seed, and another place for another seed', () => {
    const track = tracks[0]!;
    expect(patchesOf(track, 5)).toEqual(patchesOf(track, 5));
    expect([6, 7, 8, 9].some((seed) => JSON.stringify(patchesOf(track, seed)) !== JSON.stringify(patchesOf(track, 5)))).toBe(true);
  });

  it('gives most tracks one or two, and never more', () => {
    let withPatch = 0;
    for (const track of tracks) {
      for (const seed of [11, 12]) {
        const patches = patchesOf(track, seed);
        expect(patches.length, track.name).toBeLessThanOrEqual(2);
        expect(patches.every(isPatch)).toBe(true);
        if (patches.length) withPatch++;
      }
    }
    expect(withPatch).toBeGreaterThanOrEqual(tracks.length * 2 * 0.7);
  });

  it('keeps every patch on a straight with road to spare after it, on one half of the road, clear of the start, the pads and each other', () => {
    const point = new TrackPoint();
    for (const track of tracks) {
      for (const seed of [1, 2, 3]) {
        const pads = placePads(track, seed);
        const patches = placePatches(track, seed, pads);
        patches.forEach((patch, i) => {
          const where = `${track.name} seed ${seed}: ${patch.kind} at ${Math.round(patch.s)}`;
          expect(bend(track, patch.s, patch.halfLength + 40), where).toBeLessThan(0.0008);
          expect(bend(track, patch.s + patch.halfLength + 235, 235), `${where}, the road after it`).toBeLessThan(0.0008);
          expect(patch.s - patch.halfLength, where).toBeGreaterThan(450);
          expect(patch.s + patch.halfLength, where).toBeLessThan(track.length - 1300);

          track.pointAt(patch.s, point);
          const lateral = (patch.x - point.x) * point.nx + (patch.y - point.y) * point.ny;
          expect(patch.halfWidth / point.hw, where).toBeGreaterThanOrEqual(0.4 - 1e-9);
          expect(patch.halfWidth / point.hw, where).toBeLessThanOrEqual(0.5 + 1e-9);
          // It reaches to the edge of the road at most, and leaves the other half to drive on.
          expect(Math.abs(lateral) + patch.halfWidth, where).toBeLessThanOrEqual(point.hw * 1.06);
          expect(Math.abs(lateral) - patch.halfWidth, where).toBeGreaterThan(-point.hw * 0.1);

          for (const other of [...pads, ...patches.slice(i + 1)]) {
            expect(track.arcDistance(patch.s, other.s), where).toBeGreaterThanOrEqual(patch.halfLength + other.halfLength + 250 - 1e-6);
          }
        });
        expect(patches.map((p) => p.s)).toEqual(patches.map((p) => p.s).sort((a, b) => a - b));
      }
    }
  });

  it('is mostly ice on an arctic track and mostly mud on the others', () => {
    const iceShare = (theme: ThemeId): number => {
      let ice = 0;
      let all = 0;
      for (const track of tracks.filter((t) => t.theme === theme)) {
        for (let seed = 1; seed <= 30; seed++) {
          for (const patch of patchesOf(track, seed)) {
            all++;
            if (patch.kind === 'ice') ice++;
          }
        }
      }
      return ice / all;
    };
    expect(iceShare('arctic')).toBeGreaterThan(0.55);
    for (const theme of THEME_ORDER.filter((t) => t !== 'arctic')) expect(iceShare(theme), theme).toBeLessThan(0.4);
  });
});

describe('being on a patch', () => {
  const rect: Pad = { kind: 'mud', x: 100, y: 200, angle: Math.PI / 2, s: 0, halfLength: 50, halfWidth: 40 };

  it('takes a car anywhere on it, going any way and at any speed, and nothing beside it', () => {
    expect(onPatch(rect, 100, 200)).toBe(true);
    // The patch runs along +y: its length is in that direction.
    expect(onPatch(rect, 135, 245)).toBe(true);
    expect(onPatch(rect, 145, 200)).toBe(false);
    expect(onPatch(rect, 100, 255)).toBe(false);
    expect(onPatch(rect, 100, 145)).toBe(false);
  });
});

/** Drives a car straight from a standstill for `seconds` on a made-up bit of road (or rough ground), on a patch if it is given one. */
function drive(race: Race, car: Car, opts: { patch?: PatchKind; offroad?: boolean; terrain?: number; seconds: number }): number {
  car.vx = 0;
  car.vy = 0;
  car.angle = 0;
  car.w = 0;
  car.state = 'racing';
  car.spin = 0;
  car.terrain = opts.terrain ?? 0;
  car.patch = opts.patch ?? null;
  car.loc.hw = 100;
  car.loc.dist = opts.offroad ? 170 : 10;
  car.input.throttle = 1;
  car.input.brake = 0;
  car.input.steer = 0;
  for (let t = 0; t < opts.seconds; t += SIM_DT) car.integrate(SIM_DT, race.surface);
  return car.speed;
}

function newRace(seed: number, opts: RaceOptions = {}, round = 0): { race: Race; car: Car; events: RaceEvent[] } {
  const champ = season({ seed });
  champ.round = round;
  const race = createRace(champ, buildTrack(champ), opts);
  const events: RaceEvent[] = [];
  race.onEvent = (e) => events.push(e);
  race.phase = 'running';
  return { race, car: race.cars[3]!, events };
}

describe('mud', () => {
  it('slows a car down and takes its grip away as rough ground does, to the last digit', () => {
    for (let round = 0; round < THEME_ORDER.length; round++) {
      const { race, car } = newRace(5, {}, round);
      const road = drive(race, car, { seconds: 5 });
      const mud = drive(race, car, { patch: 'mud', seconds: 5 });
      const rough = drive(race, car, { offroad: true, seconds: 5 });
      expect(mud, `${race.track.theme} mud`).toBeLessThan(road * 0.97);
      expect(mud, `${race.track.theme} mud is rough ground`).toBeCloseTo(rough, 6);
    }
  });

  it('is nothing to a car on all-terrain tires or special wheels', () => {
    const { race, car } = newRace(5);
    const road = drive(race, car, { seconds: 5 });
    expect(drive(race, car, { patch: 'mud', terrain: 12, seconds: 5 })).toBeCloseTo(road, 6);
    (car as { wheels: boolean }).wheels = true;
    expect(drive(race, car, { patch: 'mud', seconds: 5 })).toBeCloseTo(road, 6);
  });

  it('counts as off the road for the dust and the HUD, and ice does not', () => {
    const { race, car } = newRace(5);
    drive(race, car, { patch: 'mud', seconds: 0.1 });
    expect(car.offroad).toBe(true);
    drive(race, car, { patch: 'ice', seconds: 0.1 });
    expect(car.offroad).toBe(false);
    drive(race, car, { seconds: 0.1 });
    expect(car.offroad).toBe(false);
  });
});

describe('ice', () => {
  /** How much of a sideways slide is left a moment later: the more grip, the sooner it is scrubbed off. */
  const slide = (race: Race, car: Car, opts: { patch?: PatchKind; terrain?: number }): number => {
    drive(race, car, { ...opts, seconds: 3 });
    car.vx = 0;
    car.vy = 250;
    car.input.throttle = 0;
    for (let t = 0; t < 0.12; t += SIM_DT) car.integrate(SIM_DT, race.surface);
    return Math.abs(car.vy);
  };

  /** How far the car has turned half a second after it is at full lock at speed. */
  const turn = (race: Race, car: Car, patch?: PatchKind): number => {
    drive(race, car, { patch, seconds: 0.01 });
    car.vx = 500;
    car.vy = 0;
    car.angle = 0;
    car.w = 0;
    car.input.throttle = 0;
    car.input.steer = 1;
    for (let t = 0; t < 0.5; t += SIM_DT) car.integrate(SIM_DT, race.surface);
    return Math.abs(car.angle);
  };

  it('lets a sliding car go on sliding, and takes the same grip from every car, tires or no tires', () => {
    for (let round = 0; round < THEME_ORDER.length; round++) {
      const { race, car } = newRace(5, {}, round);
      const road = slide(race, car, {});
      const ice = slide(race, car, { patch: 'ice' });
      expect(ice, `${race.track.theme}`).toBeGreaterThan(road + 20);
      expect(slide(race, car, { patch: 'ice', terrain: 12 }), `${race.track.theme} on all-terrain tires`).toBeCloseTo(ice, 6);
    }
  });

  it('hardly lets a car turn', () => {
    const { race, car } = newRace(5);
    const road = turn(race, car);
    const ice = turn(race, car, 'ice');
    expect(road).toBeGreaterThan(0.2);
    expect(ice).toBeLessThan(road * 0.7);
  });

  it('takes longer to stop than the road does', () => {
    const { race, car } = newRace(5);
    // A moment of braking: held for longer the car has stopped and backs away.
    const left = (patch?: PatchKind): number => {
      drive(race, car, { patch, seconds: 0.01 });
      car.vx = 500;
      car.vy = 0;
      car.input.throttle = 0;
      car.input.brake = 1;
      for (let t = 0; t < 0.3; t += SIM_DT) car.integrate(SIM_DT, race.surface);
      return car.vx;
    };
    expect(left('ice')).toBeGreaterThan(left() + 20);
  });
});

const count = (events: RaceEvent[], type: RaceEvent['type']): number => events.filter((e) => e.type === type).length;

/** Sets the car on the road at (x, y), pointing along `angle` and going at `speed`. */
function setDown(race: Race, car: Car, x: number, y: number, angle: number, speed: number): void {
  car.place(x, y, angle);
  car.vx = Math.cos(angle) * speed;
  car.vy = Math.sin(angle) * speed;
  race.track.locate(car.x, car.y, -1, car.loc);
  car.seg = car.loc.seg;
  car.invuln = 0;
}

describe('patches in a race', () => {
  const asked: RaceOptions = { hazards: true };

  it('are only on a race that asks for them, never in practice, and leave the pads and the pickups as they were', () => {
    let withPatches = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const champ = season({ seed });
      const track = buildTrack(champ);
      const plain = createRace(champ, track);
      const hazardous = createRace(champ, track, asked);
      expect(plain.pads.some(isPatch), `seed ${seed}`).toBe(false);
      expect(createRace(champ, track, { hazards: false }).pads).toEqual(plain.pads);
      expect(hazardous.pads.filter((p) => !isPatch(p))).toEqual(plain.pads);
      expect(hazardous.pickups).toEqual(plain.pickups);
      expect(hazardous.pads.map((p) => p.s)).toEqual(hazardous.pads.map((p) => p.s).sort((a, b) => a - b));
      if (hazardous.pads.some(isPatch)) withPatches++;
      expect(createRace(champ, track, { ...asked, attract: true }).pads.some(isPatch), 'the race behind the menus').toBe(false);
    }
    expect(withPatches).toBeGreaterThanOrEqual(4);
  });

  it('are on no practice session, whatever it asks for', () => {
    const session = createPractice({ players: [LOOKS[0]!], theme: 'arctic', targets: 3, fightBack: false, seed: 4 });
    const race = createRace(session.champ, buildTrack(session.champ, 0, session.rules.theme), { rules: session.rules, hazards: true, mystery: true });
    expect(race.pads.some(isPatch)).toBe(false);
    expect(race.pickups.some((p) => p.kind === 'mystery')).toBe(false);
  });

  it('put a car on them while it is on them, say so once however long it stays, and let it go when it leaves', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { race, car, events } = newRace(seed, asked);
      const patch = race.pads.find(isPatch);
      if (!patch) continue;
      setDown(race, car, patch.x, patch.y, patch.angle, 0);
      race.step(SIM_DT);
      expect(car.patch, `seed ${seed}`).toBe(patch.kind);
      for (let i = 0; i < 60; i++) race.step(SIM_DT);
      expect(car.patch).toBe(patch.kind);
      expect(events.filter((e) => e.type === 'patch' && e.car === car.index)).toEqual([{ type: 'patch', car: car.index, kind: patch.kind, x: expect.any(Number), y: expect.any(Number) }]);

      const c = Math.cos(patch.angle);
      const s = Math.sin(patch.angle);
      setDown(race, car, patch.x - c * (patch.halfLength + 120), patch.y - s * (patch.halfLength + 120), patch.angle, 0);
      race.step(SIM_DT);
      expect(car.patch, `seed ${seed}, off the patch`).toBeNull();
      return;
    }
    throw new Error('no seed gave a patch');
  });

  it('do not touch a car that is in the air, wrecked or out, and are not a pad that goes off', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { race, car, events } = newRace(seed, asked);
      const patch = race.pads.find(isPatch);
      if (!patch) continue;
      const cases: Record<string, (c: Car) => void> = {
        'in the air': (c) => {
          c.air = 0.5;
        },
        wrecked: (c) => {
          c.state = 'wrecked';
          c.wreckTimer = 2;
        },
      };
      for (const [name, spoil] of Object.entries(cases)) {
        setDown(race, car, patch.x, patch.y, patch.angle, 300);
        car.air = 0;
        car.state = 'racing';
        spoil(car);
        race.step(SIM_DT);
        expect(car.patch, name).toBeNull();
      }
      // Driven over at speed, a patch neither lights the nitro nor throws the car up a ramp.
      setDown(race, car, patch.x, patch.y, patch.angle, 400);
      car.air = 0;
      car.state = 'racing';
      race.humans.forEach((h) => (h.keys.up = true));
      for (let t = 0; t < 0.3; t += SIM_DT) race.step(SIM_DT);
      expect(count(events, 'boost') + count(events, 'ramp')).toBe(0);
      expect(car.boost).toBe(0);
      return;
    }
    throw new Error('no seed gave a patch');
  });
});

describe('a race without them', () => {
  const state = (race: Race) => race.cars.map((c) => [c.x, c.y, c.vx, c.vy, c.hp, c.cash, c.shield, c.boost, c.patch]);
  const run = (race: Race, seconds: number): void => {
    for (const human of race.humans) human.car.autopilot = true;
    while (race.time < seconds) race.step(SIM_DT);
  };

  it('is the same race whether the options are off or not mentioned', () => {
    const champ = season({ seed: 7 });
    const track = buildTrack(champ);
    const races = [createRace(champ, track), createRace(champ, track, { hazards: false, mystery: false })];
    for (const race of races) run(race, 25);
    expect(state(races[0]!)).toEqual(state(races[1]!));
    expect(races[0]!.cars.every((c) => c.patch === null)).toBe(true);
  });

  it('is not changed by the machinery of the options when nothing on the road is in any car’s way', () => {
    for (const seed of [7, 8]) {
      const champ = season({ seed });
      const track = buildTrack(champ);
      const plain = createRace(champ, track);
      const dressed = createRace(champ, track, { hazards: true, mystery: true });
      // Every patch and crate is moved out of reach: all that is left of the options is the code that looks for them.
      for (const pad of dressed.pads) if (isPatch(pad)) pad.x = pad.y = 1e7;
      dressed.pickups = dressed.pickups.filter((p) => p.kind !== 'mystery');
      expect(dressed.rng.next(), `seed ${seed}: the dice of the race are not touched`).toBe(plain.rng.next());
      for (const race of [plain, dressed]) run(race, 25);
      expect(state(dressed), `seed ${seed}`).toEqual(state(plain));
    }
  });
});

describe('computer drivers and the newest things on the road', () => {
  it('drive through them in a whole race with every option on, and the field comes to no harm', () => {
    let patches = 0;
    let crates = 0;
    for (const [seed, round] of [[2, 2], [3, 0]] as const) {
      const champ = season({ seed, difficulty: 'normal' });
      champ.round = round;
      const track = buildTrack(champ);
      const race = createRace(champ, track, { hazards: true, mystery: true });
      for (const human of race.humans) human.car.autopilot = true;
      race.onEvent = (e) => {
        if (e.type === 'patch') patches++;
        if (e.type === 'mystery') crates++;
      };
      while (race.phase !== 'over' && race.time < 500) race.step(SIM_DT);
      expect(race.cars.every((c) => Number.isFinite(c.x) && Number.isFinite(c.speed) && Number.isFinite(c.hp)), `${track.theme}: nothing blows up`).toBe(true);
      expect(race.phase, `${track.theme}: the race ends`).toBe('over');
      expect(race.cars.filter((c) => c.finished).length, `${track.theme}: most of the field finishes`).toBeGreaterThanOrEqual(10);
      expect(race.cars.reduce((sum, c) => sum + c.wrecks, 0), `${track.theme}: wrecks`).toBeLessThan(60);
    }
    expect(patches).toBeGreaterThan(0);
    expect(crates).toBeGreaterThan(0);
  });
});
