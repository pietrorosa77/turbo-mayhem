import { clamp } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import { JUMP_BOOST, JUMP_TIME } from './data';
import { TrackPoint, type Track } from './track';

/**
 * Things painted on the road that a car drives over: a BOOST strip gives a short burst of speed (a burning canister of
 * nitro that costs nothing) and a RAMP throws the car into a jump (a turbo jump that costs nothing). A race with hazards
 * also has patches of MUD and ICE: they go off at nothing, they work on a car for as long as it is on them.
 */
export type PadKind = 'boost' | 'ramp' | 'mud' | 'ice';

/** The patches: mud drags a car down as rough ground does, ice takes its grip away. */
export type PatchKind = 'mud' | 'ice';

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

/** A pad that is a patch of mud or ice. */
export type Patch = Pad & { kind: PatchKind };

/** Whether a pad is a patch of mud or ice, which works on whoever is on it, and not a pad that goes off. */
export const isPatch = (pad: Pad): pad is Patch => pad.kind === 'mud' || pad.kind === 'ice';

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
/** A patch has this much straight road after its middle (a car that slid needs room to straighten out) and this much before it. */
const PATCH_RUNWAY = 620;
const PATCH_LEAD = 170;
/** Clear road between a patch and the pad or patch next to it. */
const PATCH_GAP = 250;
const MAX_PATCHES = 2;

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

/**
 * Where the patches of mud and ice go: one or two on the straights of a track, on one half of the road so that there is always
 * a clean way past, with straight road after them to get the car back in hand and clear of the pads. Ice is the thing of an
 * arctic track and mud of the others (each turns up on the other's now and then). Its own draws leave the pads where they are,
 * and the same track and seed always give the same patches.
 */
export function placePatches(track: Track, seed: number, pads: readonly Pad[]): Pad[] {
  const rng = new Rng(hashInts(seed, 0x7a7c));
  const wanted = clamp(Math.round(track.length / 5500), 1, MAX_PATCHES);
  const iceShare = track.theme === 'arctic' ? 0.75 : 0.2;
  const point = new TrackPoint();
  const patches: Pad[] = [];
  for (const run of rng.shuffle(straights(track))) {
    if (patches.length >= wanted) break;
    const from = run.start + PATCH_LEAD;
    const to = run.end - PATCH_RUNWAY;
    if (to < from) continue;
    const ice = rng.chance(iceShare);
    const halfLength = ice ? rng.range(110, 150) : rng.range(80, 105);
    const s = rng.range(from, to);
    if ([...pads, ...patches].some((p) => track.arcDistance(p.s, s) < p.halfLength + halfLength + PATCH_GAP)) continue;
    track.pointAt(s, point);
    const halfWidth = point.hw * rng.range(0.4, 0.5);
    const lateral = rng.sign() * point.hw * rng.range(0.42, 0.55);
    patches.push({
      kind: ice ? 'ice' : 'mud',
      x: point.x + point.nx * lateral,
      y: point.y + point.ny * lateral,
      angle: point.angle,
      s,
      halfLength,
      halfWidth,
    });
  }
  return patches.sort((a, b) => a.s - b.s);
}

/** Whether (x, y) lies on the pad. */
function lies(pad: Pad, x: number, y: number): boolean {
  const c = Math.cos(pad.angle);
  const s = Math.sin(pad.angle);
  const dx = x - pad.x;
  const dy = y - pad.y;
  return Math.abs(dx * c + dy * s) <= pad.halfLength && Math.abs(-dx * s + dy * c) <= pad.halfWidth;
}

/** Whether a car at (x, y) going (vx, vy) is on the pad and driving along it, fast enough to set it off. */
export function onPad(pad: Pad, x: number, y: number, vx: number, vy: number): boolean {
  if (!lies(pad, x, y)) return false;
  return vx * Math.cos(pad.angle) + vy * Math.sin(pad.angle) >= MIN_PAD_SPEED;
}

/** Whether a car at (x, y) is on a patch: from any direction at any speed. */
export function onPatch(pad: Pad, x: number, y: number): boolean {
  return lies(pad, x, y);
}
