import { describe, expect, it } from 'vitest';
import { clamp, wrapAngle } from '../src/core/math';
import { Rng } from '../src/core/rng';
import { buildTrack, createChampionship, playerSetup } from '../src/game/championship';
import { CAR_MODEL_ORDER, SIM_DT, type CarModelId, type UpgradeLevels } from '../src/game/data';
import { Race } from '../src/game/race';
import { TrackPoint } from '../src/game/track';

/**
 * These tests drive a car with a bot that behaves like a keyboard player (delayed reactions, all-or-nothing
 * steering, imperfect judgement of corner speeds) to keep the game controllable on tracks that change every race.
 */
interface Driver {
  reaction: number;
  look: number;
  view: number;
  noise: number;
  brakeFrac: number;
  cornerFrac: number;
  /** Never touches the brake (the driving aid has to do it). */
  floored?: boolean;
}

const SKILLED: Driver = { reaction: 0.14, look: 0.42, view: 620, noise: 0.14, brakeFrac: 0.62, cornerFrac: 0.86 };

interface Result {
  finished: boolean;
  lapTime: number;
  hardHits: number;
  offroad: number;
  /** Simulation steps during which the driving aid was braking. */
  assisted: number;
}

function drive(trackIdx: number, modelId: CarModelId, p: Driver, assist: boolean, laps = 2, upgrades?: UpgradeLevels): Result {
  const champ = createChampionship({ name: 'Bot', modelId, color: '#fff', difficulty: 'normal', totalRaces: 8, seed: 5000 + trackIdx });
  champ.round = trackIdx % 8;
  if (upgrades) champ.player.upgrades = { ...upgrades };
  const track = buildTrack(champ);
  const race = new Race({ track, laps, setups: [playerSetup(champ)], grid: [0], seed: 11, difficulty: 'normal', assist });
  const car = race.humanCar!;
  const rng = new Rng(777 + trackIdx);
  const pt = new TrackPoint();
  const kab = new Float64Array(track.n);
  for (let i = 0; i < track.n; i++) kab[i] = Math.abs(track.kappa[i]!);
  // each stretch of track gets its own misjudgement factor, fixed for the whole race like a driver's habit
  const habit = Array.from({ length: Math.ceil(track.n / 10) }, () => Math.exp((rng.next() - 0.5) * 2 * p.noise));

  let hardHits = 0;
  let offroadSteps = 0;
  let assisted = 0;
  let steps = 0;
  let stuckTime = 0;
  race.onEvent = (e) => {
    if (e.type === 'impact' && e.wall && e.car === 0 && e.strength > 150) hardHits++;
  };

  const pending: { t: number; up: boolean; down: boolean; left: boolean; right: boolean }[] = [];
  let nextThink = 0;
  let held = 0;
  const decide = (): void => {
    const loc = car.loc;
    const vf = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
    track.pointAt(loc.s + clamp(Math.abs(vf) * p.look, 70, 380), pt);
    const err = wrapAngle(Math.atan2(pt.y - car.y, pt.x - car.x) - car.angle) - car.w * 0.14;
    const thr = held !== 0 ? 0.035 : 0.075;
    held = err > thr ? 1 : err < -thr ? -1 : 0;

    let target = car.spec.topSpeed;
    const decel = car.spec.brake * p.brakeFrac;
    for (let k = 0; k < 60; k++) {
      const idx = (loc.seg + k) % track.n;
      let ds = track.s[idx]! - loc.s;
      if (ds < -track.length / 2) ds += track.length;
      if (ds < 0) ds = 0;
      if (ds > p.view) break;
      const kk = kab[idx]!;
      if (kk < 1 / 4000) continue;
      const vSafe = Math.max(130, Math.sqrt((car.spec.grip * p.cornerFrac * habit[Math.floor(idx / 10)]!) / kk));
      target = Math.min(target, Math.sqrt(vSafe * vSafe + 2 * decel * ds));
    }
    const down = !p.floored && vf > target + 14;
    pending.push({ t: race.time + p.reaction, up: p.floored ? true : !down && vf < target - 6, down, left: held < 0, right: held > 0 });
  };

  while (race.phase !== 'over' && race.time < 260) {
    if (race.phase === 'running') {
      while (pending.length && pending[0]!.t <= race.time) {
        const k = pending.shift()!;
        Object.assign(race.keys, { up: k.up, down: k.down, left: k.left, right: k.right });
      }
      if (race.time >= nextThink) {
        decide();
        nextThink = race.time + 1 / 30;
      }
    }
    race.step(SIM_DT);
    if (race.phase !== 'running') continue;
    steps++;
    if (car.offroad) offroadSteps++;
    if (race.assisting > 0) assisted++;
    if (car.speed < 25 && !car.finished) {
      stuckTime += SIM_DT;
      if (stuckTime > 2.5) {
        stuckTime = 0;
        race.respawn(car, false);
      }
    } else stuckTime = 0;
  }
  const lapTime = car.lapTimes.length ? car.lapTimes.reduce((s, t) => s + t, 0) / car.lapTimes.length : NaN;
  return { finished: car.finished, lapTime, hardHits: hardHits / laps, offroad: offroadSteps / Math.max(1, steps), assisted };
}

const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

describe('handling', () => {
  it('lets a keyboard-like driver complete laps on the road with every car', () => {
    for (const model of CAR_MODEL_ORDER) {
      const runs = [0, 1, 2, 3].map((t) => drive(t, model, SKILLED, true));
      expect(runs.every((r) => r.finished), model).toBe(true);
      expect(mean(runs.map((r) => r.hardHits)), `${model} hard wall hits per lap`).toBeLessThan(0.7);
      expect(mean(runs.map((r) => r.offroad)), `${model} time off the road`).toBeLessThan(0.14);
    }
  });

  it('brakes for a driver who never touches the brake pedal, and only when the aid is on', () => {
    // A quick, engine-heavy car that never brakes reaches corners faster than it can take them.
    const floored: Driver = { ...SKILLED, floored: true };
    const fast: UpgradeLevels = { engine: 5, tires: 0, armor: 0 };
    const tracks = [0, 1, 2, 3, 4, 5];
    const without = tracks.map((t) => drive(t, 'phantom', floored, false, 1, fast));
    const withAid = tracks.map((t) => drive(t, 'phantom', floored, true, 1, fast));
    expect(without.every((r) => r.assisted === 0)).toBe(true);
    expect(withAid.reduce((s, r) => s + r.assisted, 0)).toBeGreaterThan(0);
    expect(withAid.every((r) => r.finished)).toBe(true);
    expect(mean(withAid.map((r) => r.offroad))).toBeLessThan(mean(without.map((r) => r.offroad)));
    expect(mean(withAid.map((r) => r.hardHits))).toBeLessThanOrEqual(mean(without.map((r) => r.hardHits)));
  });

  it('does not bring the car to a halt when it hits a barrier at a moderate angle', () => {
    const champ = createChampionship({ name: 'Bot', modelId: 'cruiser', color: '#fff', difficulty: 'normal', totalRaces: 4, seed: 321 });
    const track = buildTrack(champ);
    const race = new Race({ track, laps: 2, setups: [playerSetup(champ)], grid: [0], seed: 1, difficulty: 'normal' });
    const car = race.humanCar!;
    while (race.phase === 'countdown') race.step(SIM_DT);

    // A straight stretch: no noticeable curvature over the next 15 samples.
    let start = 40;
    while (start < track.n - 20) {
      let straight = true;
      for (let k = 0; k < 15 && straight; k++) straight = Math.abs(track.kappa[start + k]!) < 1 / 6000;
      if (straight) break;
      start++;
    }
    const p = new TrackPoint();
    track.pointAt(track.s[start]!, p);
    // Start in the right-hand shoulder close to the barrier, heading 34 degrees into it at 450 u/s.
    const edge = p.hw + p.shR - 30;
    car.place(p.x - p.nx * edge, p.y - p.ny * edge, p.angle + 0.6);
    // A teleported car needs a fresh track lookup, as respawning does.
    track.locate(car.x, car.y, -1, car.loc);
    car.seg = car.loc.seg;
    car.vx = Math.cos(car.angle) * 450;
    car.vy = Math.sin(car.angle) * 450;
    Object.assign(race.keys, { up: true, down: false, left: false, right: false });

    let slowest = Infinity;
    for (let i = 0; i < 120; i++) {
      race.step(SIM_DT);
      slowest = Math.min(slowest, car.speed);
    }
    // The old, stickier walls dropped to about 100 u/s here and to a standstill at steeper angles.
    expect(slowest).toBeGreaterThan(180);
    expect(car.hp).toBeGreaterThan(car.spec.maxHp * 0.95);
  });
});
