import { THEMES, type Theme } from '../game/data';
import { Track, TrackPoint, type SceneryItem } from '../game/track';
import { getSceneryArt, makeNoiseTile, rgba } from './sprites';
import { TileCache, type TileRequest } from './tileCache';

export interface ViewRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const CELL = 320;
const BARRIER_WIDTH = 14;
const ROTATES = new Set(['building', 'flowers', 'ice']);

export class TrackView {
  readonly track: Track;
  readonly theme: Theme;

  private readonly beltPath: Path2D;
  private readonly roadPath: Path2D;
  private readonly edgeL: Path2D;
  private readonly edgeR: Path2D;
  private readonly center: Path2D;
  private readonly curbs: Path2D;
  private readonly barrierL: Path2D;
  private readonly barrierR: Path2D;
  /** Whole centerline, used by the minimap. */
  readonly outline: Path2D;

  private patterns: { ground: CanvasPattern; shoulder: CanvasPattern; road: CanvasPattern } | null = null;
  private readonly cells = new Map<number, SceneryItem[]>();
  private readonly startPoint = new TrackPoint();
  private readonly tileCache: TileCache;

  /** `atlases`: how many tile canvases the cache may use. Several viewports drawing at once need more of them. */
  constructor(track: Track, atlases = 2) {
    this.track = track;
    this.theme = THEMES[track.theme];
    this.tileCache = new TileCache((ctx, view, ppu) => this.draw(ctx, view, ppu), atlases);
    const n = track.n;

    const side = (sign: 1 | -1, dist: (i: number) => number, close = true): Path2D => {
      const p = new Path2D();
      for (let i = 0; i < n; i++) {
        const d = dist(i) * sign;
        const x = track.x[i]! + track.nx[i]! * d;
        const y = track.y[i]! + track.ny[i]! * d;
        if (i === 0) p.moveTo(x, y);
        else p.lineTo(x, y);
      }
      if (close) p.closePath();
      return p;
    };
    const ring = (left: (i: number) => number, right: (i: number) => number): Path2D => {
      const p = new Path2D();
      p.addPath(side(1, left));
      p.addPath(side(-1, right));
      return p;
    };

    this.beltPath = ring((i) => track.hw[i]! + track.shL[i]!, (i) => track.hw[i]! + track.shR[i]!);
    this.roadPath = ring((i) => track.hw[i]!, (i) => track.hw[i]!);
    this.edgeL = side(1, (i) => track.hw[i]! - 5);
    this.edgeR = side(-1, (i) => track.hw[i]! - 5);
    this.barrierL = side(1, (i) => track.hw[i]! + track.shL[i]! + BARRIER_WIDTH / 2);
    this.barrierR = side(-1, (i) => track.hw[i]! + track.shR[i]! + BARRIER_WIDTH / 2);

    this.center = new Path2D();
    this.outline = new Path2D();
    for (let i = 0; i < n; i++) {
      if (i === 0) {
        this.center.moveTo(track.x[i]!, track.y[i]!);
        this.outline.moveTo(track.x[i]!, track.y[i]!);
      } else {
        this.center.lineTo(track.x[i]!, track.y[i]!);
        this.outline.lineTo(track.x[i]!, track.y[i]!);
      }
    }
    this.center.closePath();
    this.outline.closePath();

    this.curbs = new Path2D();
    const threshold = 1 / 650;
    for (const sign of [1, -1] as const) {
      let open = false;
      for (let k = 0; k <= n; k++) {
        const i = k % n;
        // positive curvature turns right, so the inside edge is on the right (sign -1)
        const inside = sign === -1 ? track.kappa[i]! > threshold : track.kappa[i]! < -threshold;
        if (inside && k < n) {
          const d = (track.hw[i]! - 6) * sign;
          const x = track.x[i]! + track.nx[i]! * d;
          const y = track.y[i]! + track.ny[i]! * d;
          if (!open) {
            this.curbs.moveTo(x, y);
            open = true;
          } else {
            this.curbs.lineTo(x, y);
          }
        } else {
          open = false;
        }
      }
    }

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

  dispose(): void {
    this.tileCache.dispose();
  }

  /** Paints the static layers directly (ground, road, kerbs, barriers, flat scenery). Used to build tiles. */
  draw(ctx: CanvasRenderingContext2D, view: ViewRect, scale: number): void {
    const t = this.theme;
    const pat = this.ensurePatterns(ctx);
    const px = 1 / scale;

    ctx.fillStyle = pat.ground;
    ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    this.drawGroundScenery(ctx, view, 'flat');

    ctx.fillStyle = pat.shoulder;
    ctx.fill(this.beltPath, 'evenodd');
    ctx.fillStyle = pat.road;
    ctx.fill(this.roadPath, 'evenodd');

    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 12;
    ctx.stroke(this.edgeL);
    ctx.stroke(this.edgeR);

    ctx.lineWidth = 11;
    ctx.strokeStyle = t.curbA;
    ctx.stroke(this.curbs);
    ctx.setLineDash([15, 15]);
    ctx.strokeStyle = t.curbB;
    ctx.stroke(this.curbs);
    ctx.setLineDash([]);

    ctx.strokeStyle = rgba(t.edgeLine.startsWith('#') ? t.edgeLine : '#ffffff', 0.85);
    ctx.lineWidth = Math.max(4, 2.2 * px);
    ctx.stroke(this.edgeL);
    ctx.stroke(this.edgeR);

    ctx.strokeStyle = rgba(t.centerLine, 0.75);
    ctx.lineWidth = 4;
    ctx.setLineDash([34, 40]);
    ctx.stroke(this.center);
    ctx.setLineDash([]);

    this.drawStart(ctx);
    this.drawBarrier(ctx);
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

  private drawBarrier(ctx: CanvasRenderingContext2D): void {
    const t = this.theme;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';

    ctx.save();
    ctx.translate(4, 5);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = BARRIER_WIDTH;
    ctx.stroke(this.barrierL);
    ctx.stroke(this.barrierR);
    ctx.restore();

    const both = (width: number, color: string, dash: number[] = []): void => {
      ctx.setLineDash(dash);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke(this.barrierL);
      ctx.stroke(this.barrierR);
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
