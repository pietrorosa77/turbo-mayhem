import { Rng, hashInts } from '../core/rng';
import { JUMP_BOOST, JUMP_TIME } from './data';
import { TrackPoint, type Track } from './track';

/**
 * Things painted on the road that a car drives over: a BOOST strip gives a short burst of speed (a burning canister of
 * nitro that costs nothing) and a RAMP throws the car into a jump (a turbo jump that costs nothing).
 */
export type PadKind = 'boost' | 'ramp';

export interface Pad {
  kind: PadKind;
  /** The middle of the pad. */
  x: number;
  y: number;
  /** The way the road runs here, which is the way the pad works: a car has to be driving along it. */
  angle: number;
  /** How far along the track it is. */
  s: number;
  /** Half of its extent along the road and across it. */
  halfLength: number;
  halfWidth: number;
}

/** Seconds a boost strip lights the nitro for (the last of it fades, like a canister's). */
export const BOOST_TIME = 1.5;
/** A car must be going at least this fast along the pad (units a second) to set it off: backing over one does nothing. */
export const MIN_PAD_SPEED = 120;
/** Seconds after setting a pad off before the car can set one off again, so that crossing one counts once. */
export const PAD_COOLDOWN = 1.2;

/** A stretch of road is straight when it bends less than this (curvature, a bend of radius 1/this). */
const STRAIGHT = 0.0007;
/** Straights shorter than this get nothing. */
const MIN_RUN = 700;
/** A ramp needs this much straight road after it: what a jump at the speed of a car on nitro covers, with room to spare. */
const RAMP_RUNWAY = 1250;
/** Near the line the grid and the start are crowded: nothing is put there (at the start of the lap, and at the end of it, where the grid is). */
const START_CLEAR = 500;
const GRID_CLEAR = 1400;
/** Pads are at least this far apart along the track. */
const SPACING = 900;
const MAX_BOOSTS = 3;
const MAX_RAMPS = 1;
const SCAN_STEP = 20;

/** The farthest a jump at `speed` takes a car along the road. */
export const jumpReach = (speed: number): number => speed * JUMP_BOOST * JUMP_TIME;

interface Run {
  start: number;
  end: number;
}

/** The straight stretches of the track that are long enough to matter and clear of the start and the grid. */
function straights(track: Track): Run[] {
  const point = new TrackPoint();
  const runs: Run[] = [];
  const from = START_CLEAR;
  const to = track.length - GRID_CLEAR;
  let start = -1;
  for (let s = from; s <= to; s += SCAN_STEP) {
    track.pointAt(s, point);
    const straight = Math.abs(point.kappa) < STRAIGHT;
    if (straight && start < 0) start = s;
    if (start >= 0 && (!straight || s + SCAN_STEP > to)) {
      if (s - start >= MIN_RUN) runs.push({ start, end: s });
      start = -1;
    }
  }
  return runs;
}

/**
 * Where the pads of a race go: on the straights, never in a bend, clear of the start. Boost strips go near the start of a
 * straight (a reward for a good exit) and a ramp only where the straight is long enough for the jump to come down on the
 * road. The same track and seed always give the same pads.
 */
export function placePads(track: Track, seed: number): Pad[] {
  const rng = new Rng(hashInts(seed, 0x9ad5));
  const candidates = rng.shuffle(straights(track));
  const pads: Pad[] = [];
  const point = new TrackPoint();
  let boosts = 0;
  let ramps = 0;
  for (const run of candidates) {
    const length = run.end - run.start;
    const ramp = length >= RAMP_RUNWAY + 190 && ramps < MAX_RAMPS;
    if (!ramp && boosts >= MAX_BOOSTS) continue;
    const s = run.start + 120 + rng.range(0, 60);
    if (pads.some((p) => track.arcDistance(p.s, s) < SPACING)) continue;
    track.pointAt(s, point);
    const halfWidth = ramp ? Math.min(46, point.hw * 0.32) : Math.min(62, point.hw * 0.42);
    // A ramp may be off to one side so that cars (and the computer drivers, whose lines differ a little) can choose to avoid it.
    const lateral = (ramp ? rng.pick([-0.4, 0, 0.4]) : rng.range(-0.12, 0.12)) * point.hw;
    pads.push({
      kind: ramp ? 'ramp' : 'boost',
      x: point.x + point.nx * lateral,
      y: point.y + point.ny * lateral,
      angle: point.angle,
      s,
      halfLength: ramp ? 52 : 56,
      halfWidth,
    });
    if (ramp) ramps++;
    else boosts++;
  }
  return pads.sort((a, b) => a.s - b.s);
}

/** Whether a car at (x, y) going (vx, vy) is on the pad and driving along it, fast enough to set it off. */
export function onPad(pad: Pad, x: number, y: number, vx: number, vy: number): boolean {
  const c = Math.cos(pad.angle);
  const s = Math.sin(pad.angle);
  const dx = x - pad.x;
  const dy = y - pad.y;
  if (Math.abs(dx * c + dy * s) > pad.halfLength || Math.abs(-dx * s + dy * c) > pad.halfWidth) return false;
  return vx * c + vy * s >= MIN_PAD_SPEED;
}
