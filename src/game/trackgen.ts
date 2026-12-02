import { TAU, clamp, lerp, wrapAngle } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import { THEMES, TRACK_WIDTHS, isTrackWidth, type ThemeId, type TrackWidth } from './data';
import { Track, type SceneryItem } from './track';

interface Pt {
  x: number;
  y: number;
}

export const TRACK_SPACING = 20;
/**
 * How much bigger the circuits are than the generator's native size (1 = original): longer laps and a wider
 * road for the same cars, so there is more room to race, overtake and make mistakes.
 */
export const TRACK_SCALE = 1.2;
export const BASE_WIDTH = 210;
export const MIN_SHOULDER = 22;
export const MAX_SHOULDER = 120;
const INNER_MARGIN = 18;
const MIN_FILLET_RADIUS = 195;
const EXCLUDE_ARC = 450;
const MAX_ATTEMPTS = 160;

export interface TrackOptions {
  seed: number;
  theme: ThemeId;
  name?: string;
  targetLength?: number;
  /** Force a layout style instead of letting the seed pick one. */
  style?: TrackStyle;
  /**
   * How wide to make the road (`normal` when left out, which is the road as it always was, to the last digit). A wider road needs
   * gentler corners and more room between the parts of the circuit, so the generator asks for the corners from the start and
   * passes over a layout that cannot take the road for another one: the same seed is mostly the same layout with gentler corners
   * on a wide road, and often another layout on an extra wide one.
   */
  width?: TrackWidth;
  /** Filled in by generateTrack for diagnostics. */
  stats?: { attempts: number; fallback: boolean; style?: TrackStyle };
}

/* ----------------------------------------------------------------- geometry */

function polylineLength(p: Pt[]): number {
  let total = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

function resampleClosed(poly: Pt[], spacing: number): Pt[] {
  const m = poly.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % m]!;
    cum[i + 1] = cum[i]! + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const total = cum[m]!;
  const n = Math.max(24, Math.round(total / spacing));
  const step = total / n;
  const out: Pt[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = i * step;
    while (j < m - 1 && cum[j + 1]! < d) j++;
    const seg = cum[j + 1]! - cum[j]!;
    const u = seg > 0 ? (d - cum[j]!) / seg : 0;
    const a = poly[j]!;
    const b = poly[(j + 1) % m]!;
    out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  }
  return out;
}

function smoothClosed(pts: Pt[], iterations: number): Pt[] {
  let cur = pts;
  for (let it = 0; it < iterations; it++) {
    const n = cur.length;
    const next: Pt[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = cur[(i - 1 + n) % n]!;
      const b = cur[i]!;
      const c = cur[(i + 1) % n]!;
      next[i] = { x: (a.x + 2 * b.x + c.x) / 4, y: (a.y + 2 * b.y + c.y) / 4 };
    }
    cur = next;
  }
  return cur;
}

/** Centripetal Catmull-Rom through a closed control polygon (Barry-Goldman evaluation). */
function catmullRomClosed(ctrl: Pt[], sub: number): Pt[] {
  const m = ctrl.length;
  const out: Pt[] = [];
  const mix = (a: Pt, b: Pt, w: number): Pt => ({ x: a.x * (1 - w) + b.x * w, y: a.y * (1 - w) + b.y * w });
  for (let i = 0; i < m; i++) {
    const p0 = ctrl[(i - 1 + m) % m]!;
    const p1 = ctrl[i]!;
    const p2 = ctrl[(i + 1) % m]!;
    const p3 = ctrl[(i + 2) % m]!;
    const t0 = 0;
    const t1 = t0 + Math.sqrt(Math.max(Math.hypot(p1.x - p0.x, p1.y - p0.y), 1e-4));
    const t2 = t1 + Math.sqrt(Math.max(Math.hypot(p2.x - p1.x, p2.y - p1.y), 1e-4));
    const t3 = t2 + Math.sqrt(Math.max(Math.hypot(p3.x - p2.x, p3.y - p2.y), 1e-4));
    for (let j = 0; j < sub; j++) {
      const t = t1 + ((t2 - t1) * j) / sub;
      const a1 = mix(p0, p1, (t - t0) / (t1 - t0));
      const a2 = mix(p1, p2, (t - t1) / (t2 - t1));
      const a3 = mix(p2, p3, (t - t2) / (t3 - t2));
      const b1 = mix(a1, a2, (t - t0) / (t2 - t0));
      const b2 = mix(a2, a3, (t - t1) / (t3 - t1));
      out.push(mix(b1, b2, (t - t1) / (t2 - t1)));
    }
  }
  return out;
}

function curvature(pts: Pt[]): Float64Array {
  const n = pts.length;
  const theta = new Float64Array(n);
  const ds = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    theta[i] = Math.atan2(b.y - a.y, b.x - a.x);
    ds[i] = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6;
  }
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i - 1 + n) % n;
    raw[i] = wrapAngle(theta[i]! - theta[p]!) / ((ds[p]! + ds[i]!) / 2);
  }
  const k = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let d = -2; d <= 2; d++) sum += raw[(i + d + n) % n]!;
    k[i] = sum / 5;
  }
  return k;
}

/* ------------------------------------------------------------ shape sources */

export type TrackStyle = 'grid' | 'blob' | 'wavy';

function inCell(inside: boolean[][], cx: number, cy: number): boolean {
  const row = inside[cy];
  return row !== undefined && row[cx] === true;
}

/** Adding the cell must not create a hole or pinch the boundary into a figure-eight. */
function canAddCell(inside: boolean[][], x: number, y: number, cols: number, rows: number): boolean {
  inside[y]![x] = true;
  let ok = true;
  for (let vy = y; vy <= y + 1 && ok; vy++) {
    for (let vx = x; vx <= x + 1; vx++) {
      const a = inCell(inside, vx - 1, vy - 1);
      const b = inCell(inside, vx, vy - 1);
      const c = inCell(inside, vx - 1, vy);
      const d = inCell(inside, vx, vy);
      if ((a && d && !b && !c) || (b && c && !a && !d)) {
        ok = false;
        break;
      }
    }
  }
  if (ok) {
    const W = cols + 2;
    const H = rows + 2;
    const seen = new Uint8Array(W * H);
    const stack = [0];
    seen[0] = 1;
    let reached = 1;
    let outsideTotal = W * H;
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) if (inside[cy]![cx]) outsideTotal--;
    while (stack.length) {
      const cur = stack.pop()!;
      const cx = (cur % W) - 1;
      const cy = Math.floor(cur / W) - 1;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < -1 || ny < -1 || nx > cols || ny > rows) continue;
        if (inCell(inside, nx, ny)) continue;
        const idx = (ny + 1) * W + (nx + 1);
        if (seen[idx]) continue;
        seen[idx] = 1;
        reached++;
        stack.push(idx);
      }
    }
    ok = reached === outsideTotal;
  }
  inside[y]![x] = false;
  return ok;
}

function boundaryLength(inside: boolean[][], xs: number[], ys: number[]): number {
  const rows = inside.length;
  const cols = inside[0]!.length;
  let total = 0;
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      if (!inside[cy]![cx]) continue;
      const w = xs[cx + 1]! - xs[cx]!;
      const h = ys[cy + 1]! - ys[cy]!;
      if (!inCell(inside, cx, cy - 1)) total += w;
      if (!inCell(inside, cx, cy + 1)) total += w;
      if (!inCell(inside, cx - 1, cy)) total += h;
      if (!inCell(inside, cx + 1, cy)) total += h;
    }
  }
  return total;
}

/** Walk the outline of a hole-free polyomino and return only its corner vertices (grid coordinates). */
function traceBoundary(inside: boolean[][]): [number, number][] | null {
  const rows = inside.length;
  const cols = inside[0]!.length;
  const next = new Map<number, number>();
  const key = (x: number, y: number): number => y * (cols + 2) + x;
  let startKey = -1;
  const addEdge = (x0: number, y0: number, x1: number, y1: number): void => {
    next.set(key(x0, y0), key(x1, y1));
    if (startKey < 0) startKey = key(x0, y0);
  };
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      if (!inside[cy]![cx]) continue;
      if (!inCell(inside, cx, cy - 1)) addEdge(cx, cy, cx + 1, cy);
      if (!inCell(inside, cx + 1, cy)) addEdge(cx + 1, cy, cx + 1, cy + 1);
      if (!inCell(inside, cx, cy + 1)) addEdge(cx + 1, cy + 1, cx, cy + 1);
      if (!inCell(inside, cx - 1, cy)) addEdge(cx, cy + 1, cx, cy);
    }
  }
  if (startKey < 0) return null;
  const verts: [number, number][] = [];
  let cur = startKey;
  for (let guard = 0; guard < 4000; guard++) {
    verts.push([cur % (cols + 2), Math.floor(cur / (cols + 2))]);
    const nxt = next.get(cur);
    if (nxt === undefined) return null;
    cur = nxt;
    if (cur === startKey) break;
  }
  if (cur !== startKey) return null;
  const corners: [number, number][] = [];
  const m = verts.length;
  for (let i = 0; i < m; i++) {
    const p = verts[(i - 1 + m) % m]!;
    const c = verts[i]!;
    const q = verts[(i + 1) % m]!;
    if (c[0] - p[0] !== q[0] - c[0] || c[1] - p[1] !== q[1] - c[1]) corners.push(c);
  }
  return corners.length >= 4 ? corners : null;
}

function gridLoop(rng: Rng, target: number, minR: number): Pt[] | null {
  const cols = rng.int(5, 8);
  const rows = rng.int(4, 6);
  const xs: number[] = [0];
  const ys: number[] = [0];
  for (let i = 0; i < cols; i++) xs.push(xs[i]! + rng.range(520, 780));
  for (let j = 0; j < rows; j++) ys.push(ys[j]! + rng.range(520, 780));
  const inside: boolean[][] = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false));
  inside[rng.int(0, rows - 1)]![rng.int(0, cols - 1)] = true;
  let count = 1;
  const minCells = 6;
  for (let guard = 0; guard < 120; guard++) {
    if (count >= minCells && boundaryLength(inside, xs, ys) >= target * 1.18) break;
    const cands: [number, number][] = [];
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (inside[cy]![cx]) continue;
        const touching = inCell(inside, cx - 1, cy) || inCell(inside, cx + 1, cy) || inCell(inside, cx, cy - 1) || inCell(inside, cx, cy + 1);
        if (touching && canAddCell(inside, cx, cy, cols, rows)) cands.push([cx, cy]);
      }
    }
    if (!cands.length) break;
    const [cx, cy] = rng.pick(cands);
    inside[cy]![cx] = true;
    count++;
  }
  const corners = traceBoundary(inside);
  if (!corners) return null;
  const jitter = 38;
  const rot = rng.range(0, TAU);
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  const verts = corners.map(([gx, gy]) => {
    const x = xs[gx]! + rng.range(-jitter, jitter);
    const y = ys[gy]! + rng.range(-jitter, jitter);
    return { x: x * cr - y * sr, y: x * sr + y * cr };
  });
  return filletPolygon(rng, verts, minR);
}

/**
 * The tightest corner a layout may have, at the generator's native size: `MIN_FILLET_RADIUS` for the usual road, and gentler as the
 * road gets wider. A corner has to be wider than half the road with the shoulder and the margins to spare (the check on the radius
 * in `buildTrack`), so asking for such corners from the start saves passing over nearly every layout of a wide road.
 */
function minFilletRadius(factor: number): number {
  // The widest the road gets: the biggest draw of its width (0.94 to 1.1 of the base) with the biggest swing of it along the lap (1 + 0.1 + 0.045).
  const widest = 0.5 * BASE_WIDTH * TRACK_SCALE * 1.1 * 1.145 * factor;
  return Math.max(MIN_FILLET_RADIUS, (widest + MIN_SHOULDER + INNER_MARGIN + 6 + 5) / TRACK_SCALE);
}

function filletPolygon(rng: Rng, v: Pt[], minR: number): Pt[] | null {
  const m = v.length;
  const dirs: Pt[] = [];
  const lens: number[] = [];
  for (let k = 0; k < m; k++) {
    const a = v[k]!;
    const b = v[(k + 1) % m]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy);
    if (l < 220) return null;
    dirs.push({ x: dx / l, y: dy / l });
    lens.push(l);
  }
  const out: Pt[] = [];
  for (let k = 0; k < m; k++) {
    const pk = (k - 1 + m) % m;
    const din = dirs[pk]!;
    const dout = dirs[k]!;
    const thIn = Math.atan2(din.y, din.x);
    const turn = wrapAngle(Math.atan2(dout.y, dout.x) - thIn);
    const absTurn = Math.abs(turn);
    if (absTurn < 0.12) {
      out.push(v[k]!);
      continue;
    }
    const tanHalf = Math.tan(absTurn / 2);
    const maxR = (0.48 * Math.min(lens[pk]!, lens[k]!)) / tanHalf;
    const R = Math.min(minR + 365 * Math.pow(rng.next(), 1.4), maxR);
    if (R < minR) return null;
    const d = R * tanHalf;
    const sgn = turn > 0 ? 1 : -1;
    const t1x = v[k]!.x - din.x * d;
    const t1y = v[k]!.y - din.y * d;
    const cx = t1x + Math.cos(thIn + (sgn * Math.PI) / 2) * R;
    const cy = t1y + Math.sin(thIn + (sgn * Math.PI) / 2) * R;
    const steps = Math.max(4, Math.ceil((R * absTurn) / 14));
    for (let j = 0; j <= steps; j++) {
      const ang = thIn - (sgn * Math.PI) / 2 + turn * (j / steps);
      out.push({ x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) });
    }
  }
  return out;
}

function filletShape(rng: Rng, target: number, minR: number): Pt[] | null {
  const m = rng.int(6, 11);
  const aspect = rng.range(0.55, 0.95);
  const phase = rng.range(0, TAU);
  const verts: Pt[] = [];
  for (let k = 0; k < m; k++) {
    const ang = phase + ((k + rng.range(-0.3, 0.3)) / m) * TAU;
    const r = rng.range(0.45, 1.0);
    verts.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r * aspect });
  }
  const f = (target * 1.12) / polylineLength(verts);
  for (const p of verts) {
    p.x *= f;
    p.y *= f;
  }
  return filletPolygon(rng, verts, minR);
}

function polarShape(rng: Rng, target: number): Pt[] {
  const count = rng.int(2, 4);
  const harmonics: { k: number; amp: number; phase: number }[] = [];
  for (let i = 0; i < count; i++) {
    const k = 2 + i + (rng.chance(0.3) ? 1 : 0);
    harmonics.push({ k, amp: rng.range(0.1, 0.3) / Math.pow(k - 1, 0.7), phase: rng.range(0, TAU) });
  }
  const notches: { theta: number; sigma: number; depth: number }[] = [];
  const notchCount = rng.int(0, 2);
  for (let i = 0; i < notchCount; i++) {
    notches.push({ theta: rng.range(0, TAU), sigma: rng.range(0.16, 0.3), depth: rng.range(0.2, 0.4) });
  }
  const aspect = rng.range(0.55, 0.95);
  const M = 40;
  const ctrl: Pt[] = [];
  for (let i = 0; i < M; i++) {
    const th = (i / M) * TAU;
    let r = 1;
    for (const h of harmonics) r += h.amp * Math.cos(h.k * th + h.phase);
    for (const nt of notches) {
      const d = wrapAngle(th - nt.theta);
      r -= nt.depth * Math.exp(-(d * d) / (nt.sigma * nt.sigma));
    }
    r = Math.max(r, 0.4);
    ctrl.push({ x: Math.cos(th) * r, y: Math.sin(th) * r * aspect });
  }
  const spline = catmullRomClosed(ctrl, 6);
  const f = target / polylineLength(spline);
  return spline.map((p) => ({ x: p.x * f, y: p.y * f }));
}

/* ------------------------------------------------------------- track build */

function pickStart(kappa: Float64Array, rng: Rng): number {
  const n = kappa.length;
  const back = Math.round(900 / TRACK_SPACING);
  const fwd = 6;
  let best = Infinity;
  let bestI = 0;
  for (let i = 0; i < n; i++) {
    let cost = 0;
    for (let d = -back; d <= fwd; d++) cost += Math.abs(kappa[(((i + d) % n) + n) % n]!);
    cost += rng.next() * 1e-6;
    if (cost < best) {
      best = cost;
      bestI = i;
    }
  }
  return bestI;
}

function buildTrack(shape: Pt[], rng: Rng, opts: TrackOptions, strict: boolean): Track | null {
  let pts = resampleClosed(shape, TRACK_SPACING);
  pts = resampleClosed(smoothClosed(pts, 3), TRACK_SPACING);
  const length0 = polylineLength(pts);
  if (strict && (length0 < 6500 * TRACK_SCALE || length0 > 17000 * TRACK_SCALE)) return null;

  if (rng.chance(0.5)) pts = pts.map((p) => ({ x: -p.x, y: p.y }));

  const start = pickStart(curvature(pts), rng);
  pts = pts.slice(start).concat(pts.slice(0, start));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const ox = (minX + maxX) / 2;
  const oy = (minY + maxY) / 2;

  const n = pts.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const s = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    x[i] = pts[i]!.x - ox;
    y[i] = pts[i]!.y - oy;
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s[i + 1] = s[i]! + Math.hypot(x[j]! - x[i]!, y[j]! - y[i]!);
  }
  const L = s[n]!;
  const kappa = curvature(pts);

  // The width is drawn from the seed as before and only then made wider, so that every other draw from the seed (how the width swings, the shoulders, the scenery) stays what it was.
  const width: TrackWidth = isTrackWidth(opts.width) ? opts.width : 'normal';
  const widen = Math.max(1, TRACK_WIDTHS[width].factor);
  const w0 = BASE_WIDTH * TRACK_SCALE * rng.range(0.94, 1.1) * TRACK_WIDTHS[width].factor;
  const k1 = rng.int(2, 3);
  const k2 = rng.int(5, 7);
  const ph1 = rng.range(0, TAU);
  const ph2 = rng.range(0, TAU);
  const a1 = rng.range(0.05, 0.1);
  const a2 = rng.range(0.02, 0.045);
  const gridCenter = L - 330;
  const hw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const si = s[i]!;
    const variation = 1 + a1 * Math.sin((TAU * k1 * si) / L + ph1) + a2 * Math.sin((TAU * k2 * si) / L + ph2);
    const raw = Math.abs(si - gridCenter);
    const d = Math.min(raw, L - raw);
    const blend = clamp(1 - (d - 450) / 300, 0, 1);
    hw[i] = 0.5 * w0 * lerp(variation, 1.08, blend);
  }

  for (let i = 0; i < n; i++) {
    const minRadius = Math.max(MIN_FILLET_RADIUS - 5, hw[i]! + MIN_SHOULDER + INNER_MARGIN + 6);
    if (Math.abs(kappa[i]!) > 1 / minRadius) {
      if (strict) return null;
    }
  }

  // A wider road needs a longer stretch of road to be taken for the same corner (and not for another part of the road that comes close),
  // and a longer reach for the parts that matter to the shoulders.
  const exclude = EXCLUDE_ARC * widen;
  const reach2 = 640000 * widen * widen;
  const gapHalf = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let da = s[j]! - s[i]!;
      if (da > L / 2) da = L - da;
      if (da < exclude) continue;
      const dx = x[j]! - x[i]!;
      const dy = y[j]! - y[i]!;
      const d2 = dx * dx + dy * dy;
      if (d2 > reach2) continue;
      const half = (Math.sqrt(d2) - hw[i]! - hw[j]!) / 2;
      if (half < gapHalf[i]!) gapHalf[i] = half;
      if (half < gapHalf[j]!) gapHalf[j] = half;
    }
  }
  if (strict) {
    for (let i = 0; i < n; i++) if (gapHalf[i]! < MIN_SHOULDER) return null;
  }

  const rawL = new Float64Array(n);
  const rawR = new Float64Array(n);
  const maxShoulder = MAX_SHOULDER * rng.range(0.8, 1.0);
  for (let i = 0; i < n; i++) {
    const base = Math.max(MIN_SHOULDER, Math.min(maxShoulder, gapHalf[i]!));
    let l = base;
    let r = base;
    const k = kappa[i]!;
    if (Math.abs(k) > 1e-6) {
      const lim = Math.max(MIN_SHOULDER, 1 / Math.abs(k) - hw[i]! - INNER_MARGIN);
      if (k > 0) r = Math.min(r, lim);
      else l = Math.min(l, lim);
    }
    const di = Math.min(Math.abs(s[i]! - gridCenter), L - Math.abs(s[i]! - gridCenter));
    if (di < 600) {
      l = Math.max(l, Math.min(45, gapHalf[i]!));
      r = Math.max(r, Math.min(45, gapHalf[i]!));
    }
    rawL[i] = l;
    rawR[i] = r;
  }
  const shL = filterShoulder(rawL);
  const shR = filterShoulder(rawR);

  const name = opts.name ?? THEMES[opts.theme].names[rng.int(0, THEMES[opts.theme].names.length - 1)]!;
  const track = new Track(opts.seed, opts.theme, name, { x, y, hw, shL, shR, kappa }, width);
  track.scenery = scatterScenery(track, rng, opts.theme);
  return track;
}

/** Running minimum then running average, so the result never exceeds the raw limit at any sample. */
function filterShoulder(raw: Float64Array): Float64Array {
  const n = raw.length;
  const minned = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = Infinity;
    for (let d = -6; d <= 6; d++) m = Math.min(m, raw[(i + d + n) % n]!);
    minned[i] = m;
  }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let d = -4; d <= 4; d++) sum += minned[(i + d + n) % n]!;
    out[i] = sum / 9;
  }
  return out;
}

function scatterScenery(track: Track, rng: Rng, theme: ThemeId): SceneryItem[] {
  const kinds = THEMES[theme].scenery;
  const items: SceneryItem[] = [];
  const occupied = new Map<number, SceneryItem[]>();
  const CELL = 90;
  const key = (cx: number, cy: number): number => (cx + 4096) * 8192 + (cy + 4096);

  const tryAdd = (x: number, y: number, kind: SceneryItem['kind'], rot: number): void => {
    const scale = kind === 'building' ? rng.range(0.9, 1.5) : kind === 'tree' || kind === 'pine' ? rng.range(0.8, 1.5) : rng.range(0.7, 1.3);
    const radius = (kind === 'building' ? 78 : kind === 'tree' || kind === 'pine' ? 34 : 24) * scale;
    if (track.clearance(x, y) < radius + 22) return;
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const bucket = occupied.get(key(gx, gy));
        if (!bucket) continue;
        for (const o of bucket) {
          const or = (o.kind === 'building' ? 78 : o.kind === 'tree' || o.kind === 'pine' ? 34 : 24) * o.scale;
          if (Math.hypot(o.x - x, o.y - y) < (or + radius) * 0.8) return;
        }
      }
    }
    const item: SceneryItem = { x, y, kind, rot, scale, variant: rng.int(0, 3) };
    items.push(item);
    const k = key(cx, cy);
    const bucket = occupied.get(k);
    if (bucket) bucket.push(item);
    else occupied.set(k, [item]);
  };

  for (let i = 0; i < track.n; i += 2) {
    for (const side of [1, -1]) {
      if (!rng.chance(0.7)) continue;
      const reach = track.hw[i]! + (side > 0 ? track.shL[i]! : track.shR[i]!);
      const off = reach + 50 + Math.pow(rng.next(), 1.5) * 600;
      const along = rng.range(-14, 14);
      const x = track.x[i]! + track.nx[i]! * side * off + track.sdx[i]! * along;
      const y = track.y[i]! + track.ny[i]! * side * off + track.sdy[i]! * along;
      const kind = rng.pick(kinds);
      const rot = kind === 'building' ? Math.atan2(track.sdy[i]!, track.sdx[i]!) + rng.range(-0.05, 0.05) : rng.range(0, TAU);
      tryAdd(x, y, kind, rot);
    }
  }
  return items;
}

/* --------------------------------------------------------------------- API */

function fallbackTrack(opts: TrackOptions): Track {
  const rng = new Rng(hashInts(opts.seed, 0xfa11));
  const M = 360;
  const pts: Pt[] = [];
  for (let i = 0; i < M; i++) {
    const th = (i / M) * TAU;
    pts.push({ x: Math.cos(th) * 1800 * TRACK_SCALE, y: Math.sin(th) * 1050 * TRACK_SCALE });
  }
  const track = buildTrack(pts, rng, opts, false);
  if (!track) throw new Error('Fallback track failed to build');
  return track;
}

function chooseStyle(rng: Rng, theme: ThemeId): TrackStyle {
  const r = rng.next();
  if (theme === 'city') return r < 0.8 ? 'grid' : 'blob';
  if (r < 0.55) return 'grid';
  if (r < 0.85) return 'wavy';
  return 'blob';
}

function makeShape(style: TrackStyle, rng: Rng, target: number, minR: number): Pt[] | null {
  switch (style) {
    case 'grid':
      return gridLoop(rng, target, minR);
    case 'blob':
      return filletShape(rng, target, minR);
    case 'wavy':
      return polarShape(rng, target);
  }
}

export function generateTrack(opts: TrackOptions): Track {
  const minR = minFilletRadius(TRACK_WIDTHS[isTrackWidth(opts.width) ? opts.width : 'normal'].factor);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const rng = new Rng(hashInts(opts.seed, attempt, 0x7a11));
    const target = opts.targetLength ?? rng.range(9000, 13500);
    const style = opts.style ?? chooseStyle(rng, opts.theme);
    const shape = makeShape(style, rng, target, minR);
    if (!shape) continue;
    // The layouts are designed at their native size; every circuit is then scaled up as a whole.
    const track = buildTrack(
      shape.map((p) => ({ x: p.x * TRACK_SCALE, y: p.y * TRACK_SCALE })),
      rng,
      opts,
      true,
    );
    if (track) {
      if (opts.stats) Object.assign(opts.stats, { attempts: attempt + 1, fallback: false, style });
      return track;
    }
  }
  if (opts.stats) Object.assign(opts.stats, { attempts: MAX_ATTEMPTS, fallback: true });
  return fallbackTrack(opts);
}
