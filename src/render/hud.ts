import { clamp } from '../core/math';
import type { ControlLabels } from '../core/controls';
import type { Car } from '../game/car';
import { ALL_TERRAIN_TIME, JUMP_TIME, MAX_JUMPS, MAX_NITRO, NITRO_TIME, SLOT_NAMES, SLOT_ORDER, WEAPONS, shieldDuration } from '../game/data';
import type { Race } from '../game/race';
import { SPECIAL_RIM_COLOR, drawEquipmentIcon, drawWeaponIcon } from './sprites';
import type { TrackView } from './trackView';

export interface FeedItem {
  text: string;
  color: string;
  ttl: number;
}

export interface Banner {
  text: string;
  sub?: string;
  color: string;
  age: number;
  ttl: number;
  /** Pop-in scale animation when true. */
  pop?: boolean;
}

export type HudKeys = ControlLabels;

/**
 * How the HUD is laid out for a phone (touch controls): its own size, because a phone is small for its pixels; the speedometer
 * where the controls leave room for it; and no keyboard hints, no standings, and no weapon panels, which the buttons are.
 */
export interface HudTouch {
  /** The size of the HUD, in canvas pixels per HUD unit. */
  k: number;
  /** Where the speedometer goes, in canvas pixels: its left edge and its bottom edge. */
  speedoX: number;
  speedoBottom: number;
}

/**
 * How much of the HUD fits: `solo` has everything, `split` is one of several views of a shared screen (a smaller
 * minimap, no standings), and `spare` is a split view whose minimap and standings are shown in a free cell instead.
 */
export type HudMode = 'solo' | 'split' | 'spare';

export interface HudState {
  race: Race;
  /** The car this view belongs to. */
  focus: Car;
  /**
   * The viewer's own car when it is out of the race for good (the view then follows `focus`, another car, and the HUD shows
   * how the viewer did instead of what the car is doing), otherwise null.
   */
  outCar: Car | null;
  /** Every human car, marked on the minimap. */
  humans: readonly Car[];
  trackView: TrackView;
  feed: FeedItem[];
  banner: Banner | null;
  mode: HudMode;
  /** Whose view this is, when the screen is shared: "P2" and the name, in the car's colour. */
  tag: string | null;
  showHints: boolean;
  skipHint: boolean;
  /** The player has finished and the others have not. */
  waiting: boolean;
  wrongWay: boolean;
  stuckHint: boolean;
  /** The driving aid is braking for the player right now. */
  autoBrake: boolean;
  /** What is printed for each key the player uses. */
  keys: HudKeys;
  /** Set when the player drives by touch: the HUD is then laid out for a phone (see `HudTouch`). */
  touch?: HudTouch;
  time: number;
}

const FONT = '"Segoe UI", "Trebuchet MS", Arial, sans-serif';
const ORDINAL = ['TH', 'ST', 'ND', 'RD'];

function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return 'TH';
  return ORDINAL[n % 10 > 3 ? 0 : n % 10]!;
}

export function formatTime(t: number): string {
  if (!Number.isFinite(t) || t <= 0) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, alpha = 0.55): void {
  ctx.fillStyle = `rgba(8,10,18,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = '800', italic = true): void {
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

export function textWidth(ctx: CanvasRenderingContext2D, s: string, size: number): number {
  ctx.font = `900 ${size}px ${FONT}`;
  return ctx.measureText(s).width;
}

export function outlined(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center'): void {
  ctx.font = `italic 900 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.14;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

/**
 * Draws the HUD of one view into the rectangle at the origin of the current transform, W x H pixels big. The caller
 * has already moved the origin to the view and clipped to it, so several views can share the screen.
 */
export function drawHud(ctx: CanvasRenderingContext2D, W: number, H: number, s: HudState): void {
  const t = s.touch;
  const k = t ? t.k : hudScale(W, H);
  const { race, focus } = s;
  const out = s.outCar;
  ctx.save();

  drawPosition(ctx, k, s);
  if (s.tag) drawTag(ctx, k, s.tag, focus.color);
  if (s.mode === 'solo') {
    const pw = 206 * k;
    const ph = 150 * k;
    const x = W - pw - 16 * k;
    drawMinimap(ctx, x, 16 * k, pw, ph, k, s.race, s.trackView, focus, s.humans);
    // On a phone the standings stay out: the room is for the road.
    if (!race.practice && !t) drawLeaderboard(ctx, x, 16 * k + ph + 8 * k, pw, k, race, [out ?? focus], 5);
  } else if (s.mode === 'split') {
    const pw = 150 * k;
    const ph = 110 * k;
    drawMinimap(ctx, W - pw - 14 * k, 14 * k, pw, ph, k * 0.78, s.race, s.trackView, focus, s.humans);
  }
  const practice = race.practice !== null;
  // Out of the race there is no car of one's own to show the speed, the weapons or the cash of.
  if (!out) {
    if (t) {
      // The weapons and the specials are the buttons under the thumb, and are drawn with them.
      drawSpeedometer(ctx, H, k, focus, { x: t.speedoX, bottom: t.speedoBottom });
      drawBadges(ctx, H, k, s, { x: t.speedoX, bottom: t.speedoBottom });
    } else {
      drawSpeedometer(ctx, H, k, focus);
      drawBadges(ctx, H, k, s);
      const specials = specialsOf(focus, practice);
      if (specials.nitro) drawNitro(ctx, W, H, k, focus, s.time, s.keys.nitro, practice, 0);
      if (specials.jump) drawJump(ctx, W, H, k, focus, s.time, s.keys.jump, practice, specials.nitro ? 1 : 0);
      drawWeapons(ctx, W, H, k, focus, s.time, s.keys);
    }
    if (!race.practice) drawCash(ctx, W, k, focus, race);
  }
  drawFeed(ctx, W, k, s.feed);
  if (s.showHints && !out && !t) drawHints(ctx, W, H, k, s.keys, practice, focus);
  // The button for the results is drawn with the touch controls.
  if (s.skipHint) {
    if (!t) outlined(ctx, 'PRESS  ENTER  FOR  RESULTS', W / 2, H - 170 * k, 20 * k, '#ffe08a');
  } else if (s.waiting) outlined(ctx, 'FINISHED  -  WAITING  FOR  THE  OTHERS', W / 2, H - 170 * k, 17 * k, '#ffe08a');
  else if (out) outlined(ctx, `OUT  -  WATCHING  ${focus.name.toUpperCase()}`, W / 2, H - 170 * k, 17 * k, '#ff8f8f');
  if (s.banner) drawBanner(ctx, W, H, k, s.banner);
  if (s.wrongWay && race.phase === 'running' && focus.state === 'racing' && !out) {
    const blink = Math.floor(s.time * 3) % 2 === 0;
    if (blink) outlined(ctx, 'WRONG WAY', W / 2, H * 0.3, 46 * k, '#ff4d4d');
  }
  if (s.stuckHint && focus.state === 'racing' && !out) {
    outlined(ctx, t ? 'STUCK?  TAP  RESET' : `STUCK?  PRESS  ${s.keys.reset}  TO RESET`, W / 2, H * 0.36, 22 * k, '#ffe08a');
  }
  ctx.restore();
}

/** HUD size for a view of W x H pixels: the same layout, scaled to fit. */
export function hudScale(W: number, H: number): number {
  return clamp(Math.min(H / 900, W / 1280), 0.42, 1.6);
}

/**
 * The minimap and the standings, in a cell of the screen that no player is using (three players on a 2x2 grid).
 * Draws from the origin of the current transform, like the HUD of a view.
 */
export function drawSpare(ctx: CanvasRenderingContext2D, W: number, H: number, race: Race, trackView: TrackView, humans: readonly Car[]): void {
  const k = clamp(Math.min(H / 900, W / 1280), 0.42, 1.6);
  ctx.save();
  const gap = 12 * k;
  const pw = Math.min(W - gap * 2, 330 * k);
  const x = (W - pw) / 2;
  const rows = 8;
  const rowH = 19 * k;
  const boardH = (rows + humans.length) * rowH + 10 * k;
  const ph = Math.max(90 * k, Math.min(H - gap * 3 - boardH, pw * 0.72));
  drawMinimap(ctx, x, gap, pw, ph, k * 1.25, race, trackView, null, humans);
  if (!race.practice) drawLeaderboard(ctx, x, gap * 2 + ph, pw, k, race, humans, rows);
  ctx.restore();
}

function drawTag(ctx: CanvasRenderingContext2D, k: number, label: string, color: string): void {
  ctx.font = `italic 800 ${14 * k}px ${FONT}`;
  const w = ctx.measureText(label).width + 34 * k;
  const h = 24 * k;
  const x = 16 * k;
  const y = 16 * k + 104 * k + 8 * k;
  panel(ctx, x, y, w, h, h / 2, 0.6);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x + 13 * k, y + h / 2, 5.5 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5 * k;
  ctx.stroke();
  text(ctx, label, x + 25 * k, y + h * 0.7, 14 * k, '#ffffff', 'left', '800');
}

function drawPosition(ctx: CanvasRenderingContext2D, k: number, s: HudState): void {
  const { race, focus } = s;
  // Out of the race the place is the viewer's own (where they went out), while the car on screen is somebody else's.
  const mine = s.outCar ?? focus;
  const x = 16 * k;
  const y = 16 * k;
  panel(ctx, x, y, 244 * k, 104 * k, 12 * k);
  if (race.practice) {
    drawPracticeStats(ctx, x, y, k, s);
    return;
  }
  text(ctx, s.outCar ? 'OUT' : 'POS', x + 14 * k, y + 22 * k, 13 * k, s.outCar ? '#ff6b6b' : 'rgba(255,255,255,0.6)');
  text(ctx, String(mine.position), x + 14 * k, y + 80 * k, 62 * k, '#ffffff');
  const nw = ctx.measureText(String(mine.position)).width;
  text(ctx, ordinal(mine.position), x + 20 * k + nw, y + 50 * k, 20 * k, '#ffd23f');
  text(ctx, `/${race.cars.length}`, x + 20 * k + nw, y + 78 * k, 16 * k, 'rgba(255,255,255,0.65)');

  const cx = x + 186 * k;
  if (s.outCar) {
    const name = focus.name.length > 12 ? `${focus.name.slice(0, 11)}…` : focus.name;
    text(ctx, 'WATCHING', cx, y + 36 * k, 12 * k, 'rgba(255,255,255,0.6)', 'center');
    text(ctx, name, cx, y + 62 * k, 15 * k, focus.color, 'center');
    text(ctx, `${race.cars.filter((c) => !c.out).length} ALIVE`, cx, y + 86 * k, 12 * k, 'rgba(255,255,255,0.6)', 'center');
    return;
  }

  const lap = clamp(focus.lap + 1, 1, race.laps);
  text(ctx, `LAP ${lap}/${race.laps}`, cx, y + 36 * k, 18 * k, '#ffffff', 'center');
  const lapNow = race.phase === 'countdown' ? 0 : race.time - focus.lapStart;
  text(ctx, formatTime(focus.lap < 0 ? 0 : lapNow), cx, y + 62 * k, 17 * k, '#9fe3ff', 'center');
  // Where wrecks stay out, how many cars are left matters more than the best lap.
  const last = race.wrecksOut ? `${race.cars.filter((c) => !c.out).length} ALIVE` : `BEST ${formatTime(focus.bestLap)}`;
  text(ctx, last, cx, y + 86 * k, 12 * k, 'rgba(255,255,255,0.6)', 'center');
}

/** Practice has no positions or laps: it counts the cars the player has wrecked. */
function drawPracticeStats(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, s: HudState): void {
  const { race, focus } = s;
  text(ctx, 'WRECKED', x + 14 * k, y + 22 * k, 13 * k, 'rgba(255,255,255,0.6)');
  text(ctx, String(focus.kills), x + 14 * k, y + 80 * k, 62 * k, '#ffffff');
  const cx = x + 176 * k;
  text(ctx, 'PRACTICE', cx, y + 36 * k, 18 * k, '#ffd23f', 'center');
  text(ctx, formatTime(race.phase === 'countdown' ? 0 : race.time), cx, y + 62 * k, 17 * k, '#9fe3ff', 'center');
  // By touch the button for the weapons is right under this panel, and says it.
  text(ctx, s.touch ? 'WEAPONS BELOW' : 'ENTER: WEAPONS', cx, y + 86 * k, 11 * k, 'rgba(255,255,255,0.65)', 'center');
}

/**
 * The track outline with every car on it, in the panel at (x, y). `own` is the car this view belongs to (drawn
 * biggest); the other humans are ringed so each player can find themselves and the rest of the party.
 */
function drawMinimap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pw: number,
  ph: number,
  k: number,
  race: Race,
  trackView: TrackView,
  own: Car | null,
  humans: readonly Car[],
): void {
  panel(ctx, x, y, pw, ph, 12 * k);

  const b = race.track.bounds;
  const bw = b.maxX - b.minX;
  const bh = b.maxY - b.minY;
  const pad = 14 * k;
  const sc = Math.min((pw - pad * 2) / bw, (ph - pad * 2) / bh);
  const ox = x + pw / 2 - ((b.minX + b.maxX) / 2) * sc;
  const oy = y + ph / 2 - ((b.minY + b.maxY) / 2) * sc;

  // The outline never changes, so it is painted once as an image and only blitted here.
  const ix = Math.round(x);
  const iy = Math.round(y);
  const art = trackView.minimapArt(pw + 2, ph + 2, ox - ix, oy - iy, sc, k);
  if (art) ctx.drawImage(art, ix, iy);
  else {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(sc, sc);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 11 * k / sc;
    ctx.stroke(trackView.outline);
    ctx.strokeStyle = '#c9ced8';
    ctx.lineWidth = 6.5 * k / sc;
    ctx.stroke(trackView.outline);
    ctx.restore();
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(ox + race.track.x[0]! * sc - 5 * k, oy + race.track.y[0]! * sc - 1.5 * k, 10 * k, 3 * k);

  for (const car of race.cars) {
    if (car === own || humans.includes(car)) continue;
    const cx = ox + car.x * sc;
    const cy = oy + car.y * sc;
    ctx.fillStyle = car.state === 'wrecked' ? '#6b6b72' : car.color;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.1 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Players last, so they are never hidden behind the computer drivers.
  const players = own && !humans.includes(own) ? [...humans, own] : humans;
  for (const car of players) {
    const big = car === own || humans.length <= 1;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * sc, oy + car.y * sc, (big ? 5 : 4.2) * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = (big ? 2 : 1.5) * k;
    ctx.stroke();
  }
}

/** The first `count` places, then any of `focus` (the cars to highlight) that are further back. */
function drawLeaderboard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, k: number, race: Race, focus: readonly Car[], count: number): void {
  const rowH = 19 * k;
  const rows = race.order.slice(0, count);
  for (const car of focus) if (!rows.includes(car)) rows.push(car);
  panel(ctx, x, y, w, rows.length * rowH + 10 * k, 10 * k, 0.45);
  rows.forEach((car, i) => {
    const ry = y + 5 * k + i * rowH;
    const highlighted = focus.includes(car);
    if (highlighted) {
      ctx.fillStyle = 'rgba(255,210,63,0.22)';
      ctx.fillRect(x + 4 * k, ry, w - 8 * k, rowH);
    }
    text(ctx, String(car.position), x + 12 * k, ry + 14 * k, 13 * k, '#ffffff', 'left', '800', false);
    ctx.fillStyle = car.color;
    ctx.fillRect(x + 34 * k, ry + 4 * k, 9 * k, 11 * k);
    const name = car.name.length > 15 ? `${car.name.slice(0, 14)}…` : car.name;
    text(ctx, name, x + 50 * k, ry + 14 * k, 12.5 * k, highlighted ? '#ffd23f' : 'rgba(255,255,255,0.88)', 'left', '700', false);
    if (car.out) text(ctx, 'OUT', x + w - 10 * k, ry + 14 * k, 11 * k, '#ff6b6b', 'right', '800', false);
    else if (car.state === 'wrecked') text(ctx, '✖', x + w - 12 * k, ry + 14 * k, 12 * k, '#ff6b6b', 'right', '700', false);
    else if (car.finished) text(ctx, '🏁', x + w - 10 * k, ry + 14 * k, 12 * k, '#ffffff', 'right', '700', false);
  });
}

/** Little pills above the speedometer: the all-terrain tires with their time left, the special wheels at work, and the driving aid braking. */
function drawBadges(ctx: CanvasRenderingContext2D, H: number, k: number, s: HudState, at?: { x: number; bottom: number }): void {
  const x = at ? at.x : 16 * k;
  let bottom = (at ? at.bottom : H - 16 * k) - 96 * k - 8 * k;
  if (s.focus.terrain > 0) bottom -= drawTerrainBadge(ctx, x, bottom, k, s.focus.terrain, s.time);
  else if (s.focus.wheels && s.focus.offroad && s.focus.state === 'racing') bottom -= drawWheelsBadge(ctx, x, bottom, k);
  if (s.autoBrake) drawAutoBrake(ctx, bottom, k, x);
}

/** The colour of the all-terrain tires, on the road, on the HUD and around the car. */
export const TIRE_COLOR = SPECIAL_RIM_COLOR;
/** The colour of the magnetic shield and of its bubble. */
export const SHIELD_COLOR = '#59e0ff';
export const NITRO_COLOR = '#6fd2ff';
export const JUMP_COLOR = '#9bff6a';

/** The special wheels, shown while the car is off the road and they are doing their job. */
function drawWheelsBadge(ctx: CanvasRenderingContext2D, x: number, bottom: number, k: number): number {
  const w = 178 * k;
  const h = 30 * k;
  const y = bottom - h;
  panel(ctx, x, y, w, h, h / 2, 0.72);
  drawEquipmentIcon(ctx, 'wheels', x + 17 * k, y + h / 2, 20 * k, TIRE_COLOR);
  text(ctx, 'SPECIAL WHEELS', x + 34 * k, y + h * 0.65, 12 * k, '#ffffff', 'left', '800');
  return h + 6 * k;
}

function drawTerrainBadge(ctx: CanvasRenderingContext2D, x: number, bottom: number, k: number, left: number, time: number): number {
  const w = 178 * k;
  const h = 30 * k;
  const y = bottom - h;
  // The last few seconds blink, like a warning.
  if (left < 3 && Math.floor(time * 4) % 2 === 0) ctx.globalAlpha = 0.5;
  panel(ctx, x, y, w, h, h / 2, 0.72);
  const cx = x + 17 * k;
  const cy = y + h / 2;
  ctx.fillStyle = '#17171c';
  ctx.beginPath();
  ctx.arc(cx, cy, 9.5 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = TIRE_COLOR;
  ctx.lineWidth = 2 * k;
  ctx.stroke();
  ctx.fillStyle = '#d9dce3';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4 * k, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, 'ALL-TERRAIN', x + 34 * k, y + h * 0.62, 12 * k, '#ffffff', 'left', '800');
  text(ctx, `${Math.ceil(left)}s`, x + w - 14 * k, y + h * 0.62, 13 * k, TIRE_COLOR, 'right', '900');
  const bx = x + 34 * k;
  const bw = w - 34 * k - 14 * k;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(bx, y + h - 8 * k, bw, 3 * k);
  ctx.fillStyle = TIRE_COLOR;
  ctx.fillRect(bx, y + h - 8 * k, bw * clamp(left / ALL_TERRAIN_TIME, 0, 1), 3 * k);
  ctx.globalAlpha = 1;
  return h + 6 * k;
}

/** Small pill above the speedometer so the player knows the car is braking by itself. */
function drawAutoBrake(ctx: CanvasRenderingContext2D, bottom: number, k: number, x = 16 * k): void {
  const w = 150 * k;
  const h = 26 * k;
  const y = bottom - h;
  ctx.fillStyle = 'rgba(255,170,40,0.92)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  text(ctx, 'AUTO-BRAKE', x + w / 2, y + h * 0.7, 13 * k, '#2a1700', 'center', '900');
}

function drawSpeedometer(ctx: CanvasRenderingContext2D, H: number, k: number, car: Car, at?: { x: number; bottom: number }): void {
  const w = 236 * k;
  const h = 96 * k;
  const x = at ? at.x : 16 * k;
  const y = at ? at.bottom - h : H - h - 16 * k;
  panel(ctx, x, y, w, h, 12 * k);
  const kmh = Math.round(car.speed * 0.45);
  text(ctx, String(kmh), x + 14 * k, y + 50 * k, 50 * k, '#ffffff');
  const sw = ctx.measureText(String(kmh)).width;
  text(ctx, 'KM/H', x + 20 * k + sw, y + 50 * k, 14 * k, 'rgba(255,255,255,0.65)');

  const ratio = clamp(car.hp / car.spec.maxHp, 0, 1);
  const bx = x + 14 * k;
  const by = y + 68 * k;
  const bw = w - 28 * k;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 12 * k, 6 * k);
  ctx.fill();
  const hue = 120 * ratio;
  ctx.fillStyle = `hsl(${hue}, 85%, ${ratio < 0.3 ? 52 : 46}%)`;
  ctx.beginPath();
  ctx.roundRect(bx, by, Math.max(6 * k, bw * ratio), 12 * k, 6 * k);
  ctx.fill();
  text(ctx, 'ARMOR', bx, by - 4 * k, 11 * k, 'rgba(255,255,255,0.6)');
  text(ctx, `${Math.ceil(car.hp)}`, bx + bw, by - 4 * k, 12 * k, 'rgba(255,255,255,0.85)', 'right', '700', false);
}

/** The key (or button) of a control as a white chip in the corner of a panel; a long name (SPACE, L-SHIFT...) gets a smaller print and a wider chip. Returns the chip's width. */
function keyChip(ctx: CanvasRenderingContext2D, k: number, key: string, x: number, y: number): number {
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  const keySize = key.length <= 1 ? 16 : key.length <= 3 ? 13 : 10;
  const chipW = key.length <= 1 ? 22 * k : Math.max(22 * k, textWidth(ctx, key, keySize * k) + 10 * k);
  ctx.beginPath();
  ctx.roundRect(x + 8 * k, y + 8 * k, chipW, 22 * k, 6 * k);
  ctx.fill();
  text(ctx, key, x + 8 * k + chipW / 2, y + (19 + keySize * 0.36) * k, keySize * k, '#15151a', 'center', '900', false);
  return chipW;
}

function drawWeapons(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, car: Car, time: number, keys: HudKeys): void {
  const bw = 118 * k;
  const bh = 88 * k;
  const gap = 8 * k;
  const slots = SLOT_ORDER.map((slot) => ({ slot, key: keys[slot], label: SLOT_NAMES[slot] }));
  const total = slots.length * bw + (slots.length - 1) * gap;
  let x = W - total - 16 * k;
  const y = H - bh - 16 * k;
  for (const { slot, key, label } of slots) {
    const id = car.weaponId(slot);
    const st = car.stats(slot);
    const ammo = car.ammo[slot];
    // A shield that is up shows how long it has left instead of running dry.
    const shielded = id === 'shield' && car.shield > 0;
    const empty = ammo <= 0 && !shielded;
    const firing = car.firedAgo[slot] < 0.12;
    panel(ctx, x, y, bw, bh, 12 * k, empty ? 0.7 : 0.55);
    if (firing) {
      ctx.strokeStyle = 'rgba(255,225,120,0.9)';
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, 12 * k);
      ctx.stroke();
    }
    keyChip(ctx, k, key, x, y);
    text(ctx, label, x + bw - 10 * k, y + 22 * k, 11 * k, 'rgba(255,255,255,0.55)', 'right');

    drawWeaponIcon(ctx, id, x + 30 * k, y + 52 * k, 34 * k, empty ? '#7a7f8c' : shielded ? SHIELD_COLOR : '#ffffff');
    const count = String(Math.max(0, ammo));
    text(ctx, count, x + bw - 10 * k, y + 56 * k, 28 * k, empty ? '#ff6b6b' : '#ffffff', 'right');
    // A shield that is up shows its time left where the name of the weapon goes.
    if (shielded) text(ctx, `ACTIVE ${car.shield.toFixed(1)}s`, x + 10 * k, y + bh - 8 * k, 11 * k, SHIELD_COLOR, 'left', '900', false);
    else text(ctx, WEAPONS[id].name.toUpperCase(), x + 10 * k, y + bh - 8 * k, 10.5 * k, 'rgba(255,255,255,0.7)', 'left', '700', false);

    const frac = shielded ? clamp(car.shield / shieldDuration(car.levels.shield), 0, 1) : clamp(ammo / st.maxAmmo, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(x + 10 * k, y + bh - 24 * k, bw - 20 * k, 4 * k);
    ctx.fillStyle = shielded ? SHIELD_COLOR : empty ? '#ff6b6b' : frac < 0.25 ? '#ffb347' : '#7ad7ff';
    ctx.fillRect(x + 10 * k, y + bh - 24 * k, (bw - 20 * k) * frac, 4 * k);

    // The reload shows as a shade running down the panel, but not over a shield that is still up.
    const cd = car.cooldown[slot];
    if (cd > 0 && st.cooldown > 0.2 && !shielded) {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh * clamp(cd / st.cooldown, 0, 1), 12 * k);
      ctx.fill();
    }
    if (empty && Math.floor(time * 3) % 2 === 0) text(ctx, 'EMPTY', x + bw / 2, y + 74 * k, 11 * k, '#ff6b6b', 'center');
    if (shielded) {
      ctx.strokeStyle = SHIELD_COLOR;
      ctx.lineWidth = 2.5 * k;
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, 12 * k);
      ctx.stroke();
    }
    x += bw + gap;
  }
}

/**
 * The gauges of the special equipment, in a row to the left of the weapons. Only those who brought nitro or turbo jumps
 * get a gauge, and it stays for the whole race so the HUD does not shift when the last one goes.
 */
export function specialsOf(car: Car, practice: boolean): { nitro: boolean; jump: boolean } {
  return { nitro: car.nitroStart > 0 || practice, jump: car.jumpsStart > 0 || practice };
}

/** Where the gauge in place `slot` of that row starts: the first one is next to the weapons. */
function specialX(W: number, k: number, slot: number): number {
  const weapons = SLOT_ORDER.length * 118 * k + (SLOT_ORDER.length - 1) * 8 * k;
  return W - weapons - 16 * k - (slot + 1) * (8 * k + 96 * k);
}

/** The nitro gauge: how many canisters are left, and how much of the one that is burning. */
function drawNitro(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, car: Car, time: number, key: string, practice: boolean, slot: number): void {
  const bw = 96 * k;
  const bh = 88 * k;
  const x = specialX(W, k, slot);
  const y = H - bh - 16 * k;
  const burning = car.nitroTime > 0;
  const stock = practice ? MAX_NITRO : car.nitro;
  const empty = stock <= 0 && !burning;
  panel(ctx, x, y, bw, bh, 12 * k, empty ? 0.7 : 0.55);
  if (burning) {
    ctx.strokeStyle = 'rgba(255,190,90,0.95)';
    ctx.lineWidth = 2 * k;
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 12 * k);
    ctx.stroke();
  }
  keyChip(ctx, k, key, x, y);

  drawEquipmentIcon(ctx, 'nitro', x + 28 * k, y + 52 * k, 34 * k, empty ? '#7a7f8c' : burning ? '#ffc866' : NITRO_COLOR);
  text(ctx, practice ? '∞' : String(stock), x + bw - 10 * k, y + 56 * k, 28 * k, empty ? '#ff6b6b' : '#ffffff', 'right');
  text(ctx, burning ? 'BOOSTING' : 'NITRO', x + 10 * k, y + bh - 8 * k, 10.5 * k, burning ? '#ffc866' : 'rgba(255,255,255,0.7)', 'left', '700', false);

  const frac = burning ? clamp(car.nitroTime / NITRO_TIME, 0, 1) : clamp(stock / MAX_NITRO, 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(x + 10 * k, y + bh - 24 * k, bw - 20 * k, 4 * k);
  ctx.fillStyle = burning ? '#ffc866' : empty ? '#ff6b6b' : NITRO_COLOR;
  ctx.fillRect(x + 10 * k, y + bh - 24 * k, (bw - 20 * k) * frac, 4 * k);
  if (empty && Math.floor(time * 3) % 2 === 0) text(ctx, 'EMPTY', x + bw / 2, y + 74 * k, 11 * k, '#ff6b6b', 'center');
}

/** The turbo jump gauge: how many jumps are left, and how long the car has left in the air. */
function drawJump(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, car: Car, time: number, key: string, practice: boolean, slot: number): void {
  const bw = 96 * k;
  const bh = 88 * k;
  const x = specialX(W, k, slot);
  const y = H - bh - 16 * k;
  const flying = car.air > 0;
  const stock = practice ? MAX_JUMPS : car.jumps;
  const empty = stock <= 0 && !flying;
  panel(ctx, x, y, bw, bh, 12 * k, empty ? 0.7 : 0.55);
  if (flying) {
    ctx.strokeStyle = 'rgba(190,255,150,0.95)';
    ctx.lineWidth = 2 * k;
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 12 * k);
    ctx.stroke();
  }
  keyChip(ctx, k, key, x, y);

  drawEquipmentIcon(ctx, 'jump', x + 28 * k, y + 52 * k, 34 * k, empty ? '#7a7f8c' : flying ? '#e8ffd0' : JUMP_COLOR);
  text(ctx, practice ? '∞' : String(stock), x + bw - 10 * k, y + 56 * k, 28 * k, empty ? '#ff6b6b' : '#ffffff', 'right');
  text(ctx, flying ? 'AIRBORNE' : 'TURBO JUMP', x + 10 * k, y + bh - 8 * k, 10.5 * k, flying ? '#e8ffd0' : 'rgba(255,255,255,0.7)', 'left', '700', false);

  const frac = flying ? clamp(car.air / JUMP_TIME, 0, 1) : clamp(stock / MAX_JUMPS, 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(x + 10 * k, y + bh - 24 * k, bw - 20 * k, 4 * k);
  ctx.fillStyle = flying ? '#e8ffd0' : empty ? '#ff6b6b' : JUMP_COLOR;
  ctx.fillRect(x + 10 * k, y + bh - 24 * k, (bw - 20 * k) * frac, 4 * k);
  if (empty && Math.floor(time * 3) % 2 === 0) text(ctx, 'EMPTY', x + bw / 2, y + 74 * k, 11 * k, '#ff6b6b', 'center');
}

function drawCash(ctx: CanvasRenderingContext2D, W: number, k: number, car: Car, race: Race): void {
  const w = 190 * k;
  const h = 56 * k;
  const x = W / 2 - w / 2;
  const y = 14 * k;
  panel(ctx, x, y, w, h, 12 * k, 0.5);
  text(ctx, `$ ${car.cash}`, x + w / 2, y + 30 * k, 26 * k, '#ffd23f', 'center');
  text(ctx, formatTime(race.phase === 'countdown' ? 0 : race.time), x + w / 2, y + 48 * k, 13 * k, 'rgba(255,255,255,0.7)', 'center', '700');
}

function drawFeed(ctx: CanvasRenderingContext2D, W: number, k: number, feed: FeedItem[]): void {
  let y = 90 * k;
  for (const item of feed.slice(-4)) {
    const a = clamp(item.ttl / 0.6, 0, 1);
    ctx.globalAlpha = a;
    outlined(ctx, item.text, W / 2, y, 17 * k, item.color);
    y += 24 * k;
  }
  ctx.globalAlpha = 1;
}

function drawHints(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, keys: HudKeys, practice: boolean, car: Car): void {
  const items = [
    `${keys.accel} GAS`,
    `${keys.brake} BRAKE / REVERSE`,
    `${keys.steer} STEER`,
    `${keys.front} FRONT GUN`,
    `${keys.rear} REAR GUN`,
    `${keys.mine} DROP ${WEAPONS[car.mine].name.toUpperCase()}`,
    ...(car.nitroStart > 0 || practice ? [`${keys.nitro} NITRO`] : []),
    ...(car.jumpsStart > 0 || practice ? [`${keys.jump} JUMP`] : []),
    ...(practice ? ['ENTER CHANGE WEAPONS'] : []),
  ];
  ctx.font = `700 ${13 * k}px ${FONT}`;
  const pad = 14 * k;
  const gap = 18 * k;
  const widths = items.map((t) => ctx.measureText(t).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1) + pad * 2;
  const x = W / 2 - total / 2;
  const y = H - 150 * k;
  panel(ctx, x, y, total, 34 * k, 10 * k, 0.6);
  let cx = x + pad;
  items.forEach((t, i) => {
    text(ctx, t, cx, y + 22 * k, 13 * k, '#ffffff', 'left', '700', false);
    cx += widths[i]! + gap;
  });
}

function drawBanner(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, b: Banner): void {
  const fadeIn = clamp(b.age / 0.12, 0, 1);
  const fadeOut = clamp((b.ttl - b.age) / 0.35, 0, 1);
  const pop = b.pop ? 1 + 0.45 * Math.max(0, 1 - b.age / 0.28) : 1;
  ctx.save();
  ctx.globalAlpha = Math.min(fadeIn, fadeOut);
  ctx.translate(W / 2, H * 0.42);
  ctx.scale(pop, pop);
  outlined(ctx, b.text, 0, 0, (b.text.length <= 3 ? 150 : 64) * k, b.color);
  if (b.sub) outlined(ctx, b.sub, 0, 62 * k, 24 * k, '#ffffff');
  ctx.restore();
}

/** The banner on its own, to draw over a HUD that was painted without one: it animates, so it is drawn every frame. */
export function drawHudBanner(ctx: CanvasRenderingContext2D, W: number, H: number, b: Banner): void {
  drawBanner(ctx, W, H, hudScale(W, H), b);
}
