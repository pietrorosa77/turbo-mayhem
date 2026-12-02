import { clamp, wrapAngle } from '../../src/core/math';
import { Rng } from '../../src/core/rng';
import { buildTrack, playerSetup } from '../../src/game/championship';
import { SIM_DT, type CarModelId, type TrackWidth, type UpgradeLevels } from '../../src/game/data';
import { Race } from '../../src/game/race';
import { TrackPoint } from '../../src/game/track';
import { season } from './champ';

/**
 * A bot that drives like a keyboard player: delayed reactions, all-or-nothing steering and imperfect judgement
 * of corner speeds. It presses the same keys a person would, so it goes through the game's steering input.
 */
export interface Driver {
  reaction: number;
  look: number;
  view: number;
  noise: number;
  brakeFrac: number;
  cornerFrac: number;
  /** Never touches the brake (the driving aid has to do it). */
  floored?: boolean;
}

export const SKILLED: Driver = { reaction: 0.14, look: 0.42, view: 620, noise: 0.14, brakeFrac: 0.62, cornerFrac: 0.86 };

/** Somebody who struggles: slower to react, looking less far ahead, and misjudging corners more. */
export const CLUMSY: Driver = { reaction: 0.26, look: 0.34, view: 520, noise: 0.25, brakeFrac: 0.55, cornerFrac: 0.95 };

export interface Result {
  finished: boolean;
  lapTime: number;
  hardHits: number;
  offroad: number;
  /** Simulation steps during which the driving aid was braking. */
  assisted: number;
}

export function drive(trackIdx: number, modelId: CarModelId, p: Driver, assist: boolean, laps = 2, upgrades?: UpgradeLevels, width: TrackWidth = 'normal'): Result {
  const champ = season({ players: [{ name: 'Bot', modelId, color: '#fff' }], totalRaces: 8, seed: 5000 + trackIdx });
  champ.round = trackIdx % 8;
  if (upgrades) champ.players[0]!.upgrades = { ...upgrades };
  const track = buildTrack(champ, champ.round, undefined, width);
  const race = new Race({ track, laps, setups: [playerSetup(champ)], grid: [0], seed: 11, difficulty: 'normal', assist });
  const human = race.humans[0]!;
  const car = human.car;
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
        Object.assign(human.keys, { up: k.up, down: k.down, left: k.left, right: k.right });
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
    if (human.assisting > 0) assisted++;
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

export const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
