import { THEMES, type Theme } from '../game/data';
import { Track, TrackPoint, type SceneryItem } from '../game/track';
import { paintTrails, type Trail } from './skidMarks';
import { getSceneryArt, makeNoiseTile, rgba } from './sprites';
import { TileCache, type TileRequest } from './tileCache';
import { BARRIER_WIDTH, TrackGeometry, overlaps, type CurbRun, type Run } from './trackGeometry';

export interface ViewRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const CELL = 320;
/** Sizes of the minimap outline kept as images: solo, split screen and the spare cell need one each. */
const MAX_MINIMAPS = 6;
const ROTATES = new Set(['building', 'flowers', 'ice']);
/** The centre line is dashed 34 long with a gap of 40. */
const CENTER_DASH = [34, 40];

export class TrackView {
  readonly track: Track;
  readonly theme: Theme;

  /** Whole centerline, used by the minimap. */
  readonly outline: Path2D;

  private readonly geometry: TrackGeometry;
  private patterns: { ground: CanvasPattern; shoulder: CanvasPattern; road: CanvasPattern } | null = null;
  private readonly cells = new Map<number, SceneryItem[]>();
  private readonly startPoint = new TrackPoint();
  private readonly tileCache: TileCache;
  private readonly minimaps = new Map<string, HTMLCanvasElement>();
  private readonly runBuffer: Run[] = [];
  private readonly curbBuffer: CurbRun[] = [];

  /** `atlases`: how many tile canvases the cache may use. Several viewports drawing at once need more of them. */
  constructor(track: Track, atlases = 2) {
    this.track = track;
    this.theme = THEMES[track.theme];
    this.tileCache = new TileCache((ctx, view, ppu) => this.draw(ctx, view, ppu), atlases);
    this.geometry = new TrackGeometry(track);
    const n = track.n;

    this.outline = new Path2D();
    for (let i = 0; i < n; i++) {
      if (i === 0) this.outline.moveTo(track.x[i]!, track.y[i]!);
      else this.outline.lineTo(track.x[i]!, track.y[i]!);
    }
    this.outline.closePath();

    for (const item of track.scenery) {
      const key = Math.floor(item.x / CELL) * 4096 + Math.floor(item.y / CELL);
      const bucket = this.cells.get(key);
      if (bucket) bucket.push(item);
      else this.cells.set(key, [item]);
    }
    track.pointAt(0, this.startPoint);
  }

  private ensurePatterns(ctx: CanvasRenderingContext2D): { ground: CanvasPattern; shoulder: CanvasPattern; road: CanvasPattern } {
    if (!this.patterns) {
      const t = this.theme;
      const seed = this.track.seed;
      const make = (base: string, specks: string[], salt: number, count: number): CanvasPattern =>
        ctx.createPattern(makeNoiseTile(base, specks, seed + salt, 256, count), 'repeat')!;
      this.patterns = {
        ground: make(t.ground, t.groundSpecks, 1, 1500),
        shoulder: make(t.shoulder, t.shoulderSpecks, 2, 1200),
        road: make(t.road, t.roadSpecks, 3, 1800),
      };
    }
    return this.patterns;
  }

  /**
   * Static layers taken from the tile cache, which is far cheaper than repainting the vector track each frame.
   * When several viewports draw in a frame, pass `newFrame = false` for all but the first.
   */
  drawCached(ctx: CanvasRenderingContext2D, view: ViewRect, scale: number, req: TileRequest, newFrame = true): void {
    if (!this.tileCache.draw(ctx, view, req, newFrame)) this.draw(ctx, view, scale);
  }

  /** Prints tyre marks into the cached ground, where they cost nothing more. Tiles that are not cached have none. */
  stampSkids(trails: readonly Trail[]): void {
    this.tileCache.stamp(trails, paintTrails);
  }

  /**
   * The outline of the track as the minimap shows it, as an image of the given size to draw instead of stroking
   * thousands of points again in every view on every frame. `dx`, `dy` and `scale` place the track in the image;
   * `pen` scales the width of the line. Null when there is nowhere to paint it (the HUD then strokes the outline itself).
   */
  minimapArt(width: number, height: number, dx: number, dy: number, scale: number, pen: number): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const key = [width, height, dx, dy, scale, pen].map((v) => v.toFixed(3)).join(',');
    let art = this.minimaps.get(key);
    if (!art) {
      art = document.createElement('canvas');
      art.width = Math.max(1, Math.ceil(width));
      art.height = Math.max(1, Math.ceil(height));
      const g = art.getContext('2d');
      if (!g) return null;
      g.translate(dx, dy);
      g.scale(scale, scale);
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,0,0,0.7)';
      g.lineWidth = (11 * pen) / scale;
      g.stroke(this.outline);
      g.strokeStyle = '#c9ced8';
      g.lineWidth = (6.5 * pen) / scale;
      g.stroke(this.outline);
      this.minimaps.set(key, art);
      // Only a handful of sizes are ever in use (solo, split screen, the spare cell); older ones are let go.
      if (this.minimaps.size > MAX_MINIMAPS) {
        const oldest = this.minimaps.keys().next().value as string;
        const gone = this.minimaps.get(oldest)!;
        gone.width = 0;
        gone.height = 0;
        this.minimaps.delete(oldest);
      }
    }
    return art;
  }

  dispose(): void {
    this.tileCache.dispose();
    for (const art of this.minimaps.values()) {
      art.width = 0;
      art.height = 0;
    }
    this.minimaps.clear();
  }

  /**
   * Paints the static layers directly (ground, road, kerbs, barriers, flat scenery) of the part of the world in `view`.
   * Used to build tiles. Only the runs of the track that reach the view are painted: the cost follows what is on the
   * tile, not the length of the track.
   */
  draw(ctx: CanvasRenderingContext2D, view: ViewRect, scale: number): void {
    const t = this.theme;
    const g = this.geometry;
    const pat = this.ensurePatterns(ctx);
    const px = 1 / scale;

    ctx.fillStyle = pat.ground;
    ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    this.drawGroundScenery(ctx, view, 'flat');

    const runs = g.runsIn(view, this.runBuffer);
    if (runs.length) {
      const track = this.track;
      const hw = (i: number): number => track.hw[i % track.n]!;
      const edge = (i: number): number => hw(i) - 5;
      ctx.fillStyle = pat.shoulder;
      ctx.fill(this.ribbon(runs, (i) => hw(i) + track.shL[i % track.n]!, (i) => hw(i) + track.shR[i % track.n]!), 'evenodd');
      ctx.fillStyle = pat.road;
      ctx.fill(this.ribbon(runs, hw, hw), 'evenodd');

      const edgeL = this.joined(runs.map((r) => this.line(r, edge, 1)));
      const edgeR = this.joined(runs.map((r) => this.line(r, edge, -1)));
      ctx.lineJoin = 'round';
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 12;
      ctx.stroke(edgeL);
      ctx.stroke(edgeR);

      this.drawCurbs(ctx, view);

      ctx.strokeStyle = rgba(t.edgeLine.startsWith('#') ? t.edgeLine : '#ffffff', 0.85);
      ctx.lineWidth = Math.max(4, 2.2 * px);
      ctx.stroke(edgeL);
      ctx.stroke(edgeR);

      ctx.strokeStyle = rgba(t.centerLine, 0.75);
      ctx.lineWidth = 4;
      ctx.setLineDash(CENTER_DASH);
      // Each run counts its dashes from where it would be in the whole loop, so they line up from tile to tile.
      const period = CENTER_DASH[0]! + CENTER_DASH[1]!;
      for (const r of runs) {
        ctx.lineDashOffset = g.centerLength[r.a]! % period;
        ctx.stroke(this.line(r, () => 0, 1));
      }
      ctx.lineDashOffset = 0;
      ctx.setLineDash([]);
    }

    if (overlaps(g.start, view)) this.drawStart(ctx);
    if (runs.length) this.drawBarrier(ctx, runs);
  }

  /** The kerbs along the inside of the bends that reach `view`: red and white stripes. */
  private drawCurbs(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    const g = this.geometry;
    const curbs = g.curbsIn(view, this.curbBuffer);
    if (!curbs.length) return;
    const path = new Path2D();
    for (const c of curbs) {
      c.stations.forEach((i, k) => {
        const d = g.curbDistance(i) * c.side;
        if (k === 0) path.moveTo(g.pointX(i, d), g.pointY(i, d));
        else path.lineTo(g.pointX(i, d), g.pointY(i, d));
      });
    }
    const t = this.theme;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    ctx.lineWidth = 11;
    ctx.strokeStyle = t.curbA;
    ctx.stroke(path);
    // The stripes start again at the start of every curb, as they always have.
    ctx.setLineDash([15, 15]);
    ctx.strokeStyle = t.curbB;
    ctx.stroke(path);
    ctx.setLineDash([]);
  }

  /**
   * A band along each run, between the lines `left` (on the left of the centreline) and `right` units away from it.
   * The distances are asked for by sample of the track.
   */
  private ribbon(runs: readonly Run[], left: (i: number) => number, right: (i: number) => number): Path2D {
    const g = this.geometry;
    const p = new Path2D();
    for (const { a, b } of runs) {
      for (let v = a; v <= b; v++) {
        const i = g.stations[v]!;
        const d = left(i);
        if (v === a) p.moveTo(g.pointX(i, d), g.pointY(i, d));
        else p.lineTo(g.pointX(i, d), g.pointY(i, d));
      }
      for (let v = b; v >= a; v--) {
        const i = g.stations[v]!;
        const d = -right(i);
        p.lineTo(g.pointX(i, d), g.pointY(i, d));
      }
      p.closePath();
    }
    return p;
  }

  /** The line along one run at distance `dist(i)` to the left (`sign` 1) or right (-1) of the centreline. */
  private line(run: Run, dist: (i: number) => number, sign: 1 | -1): Path2D {
    const g = this.geometry;
    const p = new Path2D();
    for (let v = run.a; v <= run.b; v++) {
      const i = g.stations[v]!;
      const d = dist(i) * sign;
      if (v === run.a) p.moveTo(g.pointX(i, d), g.pointY(i, d));
      else p.lineTo(g.pointX(i, d), g.pointY(i, d));
    }
    return p;
  }

  /** Several paths as one, so a translucent stroke of them never darkens where they overlap. */
  private joined(paths: Path2D[]): Path2D {
    const all = new Path2D();
    for (const p of paths) all.addPath(p);
    return all;
  }

  /** Tall scenery is drawn after the cars so tree tops can overlap the road edge. */
  drawTop(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    this.drawGroundScenery(ctx, view, 'tall');
  }

  private drawStart(ctx: CanvasRenderingContext2D): void {
    const p = this.startPoint;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const rows = Math.max(8, Math.round((p.hw * 2) / 12));
    const cell = (p.hw * 2) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f4f4f4' : '#15151a';
        ctx.fillRect(-cell + c * cell, -p.hw + r * cell, cell, cell + 0.5);
      }
    }
    ctx.restore();

    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    for (let k = 0; k < 15; k++) {
      const g = this.track.gridSlot(k);
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.beginPath();
      ctx.moveTo(-26, -16);
      ctx.lineTo(-26, 16);
      ctx.moveTo(-26, -16);
      ctx.lineTo(-18, -16);
      ctx.moveTo(-26, 16);
      ctx.lineTo(-18, 16);
      ctx.moveTo(26, -16);
      ctx.lineTo(26, -8);
      ctx.moveTo(26, 16);
      ctx.lineTo(26, 8);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBarrier(ctx: CanvasRenderingContext2D, runs: readonly Run[]): void {
    const t = this.theme;
    const g = this.geometry;
    const left = runs.map((r) => this.line(r, (i) => g.barrierDistance(i, 1), 1));
    const right = runs.map((r) => this.line(r, (i) => g.barrierDistance(i, -1), -1));
    const allLeft = this.joined(left);
    const allRight = this.joined(right);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';

    ctx.save();
    ctx.translate(4, 5);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = BARRIER_WIDTH;
    ctx.stroke(allLeft);
    ctx.stroke(allRight);
    ctx.restore();

    const both = (width: number, color: string, dash: number[] = []): void => {
      ctx.setLineDash(dash);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      if (!dash.length) {
        ctx.stroke(allLeft);
        ctx.stroke(allRight);
        return;
      }
      // Every run counts its dashes from where it would be in the whole barrier, so they line up from tile to tile.
      const period = dash.reduce((sum, d) => sum + d, 0);
      runs.forEach((r, k) => {
        ctx.lineDashOffset = g.barrierLeft[r.a]! % period;
        ctx.stroke(left[k]!);
        ctx.lineDashOffset = g.barrierRight[r.a]! % period;
        ctx.stroke(right[k]!);
      });
      ctx.lineDashOffset = 0;
    };

    switch (t.barrier) {
      case 'tires':
        both(BARRIER_WIDTH, '#17171b');
        both(10, '#383840', [9, 5]);
        both(3, t.barrierColors[1], [14, 22]);
        break;
      case 'concrete':
        both(BARRIER_WIDTH, t.barrierColors[0]);
        both(BARRIER_WIDTH, t.barrierColors[1], [26, 26]);
        both(3, 'rgba(255,255,255,0.45)');
        break;
      case 'fence':
        both(5, t.barrierColors[0]);
        both(13, '#46301a', [4, 30]);
        both(2, t.barrierColors[1]);
        break;
      case 'snow':
        both(BARRIER_WIDTH + 6, t.barrierColors[1]);
        both(BARRIER_WIDTH + 2, t.barrierColors[0]);
        break;
      case 'rock':
        both(BARRIER_WIDTH + 2, t.barrierColors[0]);
        both(3, rgba(t.barrierColors[1], 0.75), [18, 9]);
        break;
    }
    ctx.setLineDash([]);
  }

  private drawGroundScenery(ctx: CanvasRenderingContext2D, view: ViewRect, pass: 'flat' | 'tall'): void {
    const margin = 120;
    const cx0 = Math.floor((view.x0 - margin) / CELL);
    const cx1 = Math.floor((view.x1 + margin) / CELL);
    const cy0 = Math.floor((view.y0 - margin) / CELL);
    const cy1 = Math.floor((view.y1 + margin) / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const bucket = this.cells.get(cx * 4096 + cy);
        if (!bucket) continue;
        for (const it of bucket) {
          const tall = it.kind === 'tree' || it.kind === 'pine' || it.kind === 'building';
          if (tall !== (pass === 'tall')) continue;
          const art = getSceneryArt(it.kind, this.theme.id, it.variant);
          const w = art.w * it.scale;
          const h = art.h * it.scale;
          if (art.footprint) {
            ctx.save();
            ctx.translate(it.x + 12 * it.scale, it.y + 14 * it.scale);
            ctx.rotate(it.rot);
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.fillRect((-art.footprint.w * it.scale) / 2, (-art.footprint.h * it.scale) / 2, art.footprint.w * it.scale, art.footprint.h * it.scale);
            ctx.restore();
          }
          ctx.save();
          ctx.translate(it.x, it.y);
          if (ROTATES.has(it.kind)) ctx.rotate(it.rot);
          ctx.drawImage(art.canvas, -w / 2, -h / 2, w, h);
          ctx.restore();
        }
      }
    }
  }
}
