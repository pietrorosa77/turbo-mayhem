import { clamp } from '../core/math';
import type { Car } from '../game/car';
import { FIELD_SIZE, WEAPONS } from '../game/data';
import type { Race } from '../game/race';
import { drawWeaponIcon } from './sprites';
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

export interface HudKeys {
  accel: string;
  brake: string;
  left: string;
  right: string;
  front: string;
  rear: string;
  mine: string;
  reset: string;
}

export interface HudState {
  race: Race;
  focus: Car;
  trackView: TrackView;
  feed: FeedItem[];
  banner: Banner | null;
  showHints: boolean;
  skipHint: boolean;
  wrongWay: boolean;
  stuckHint: boolean;
  /** The driving aid is braking for the player right now. */
  autoBrake: boolean;
  /** What is printed for each key the player uses. */
  keys: HudKeys;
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

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, alpha = 0.55): void {
  ctx.fillStyle = `rgba(8,10,18,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = '800', italic = true): void {
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function textWidth(ctx: CanvasRenderingContext2D, s: string, size: number): number {
  ctx.font = `900 ${size}px ${FONT}`;
  return ctx.measureText(s).width;
}

function outlined(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center'): void {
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

export function drawHud(ctx: CanvasRenderingContext2D, W: number, H: number, s: HudState): void {
  const k = clamp(Math.min(H / 900, W / 1280), 0.42, 1.6);
  const { race, focus } = s;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  drawPosition(ctx, k, s);
  drawMinimap(ctx, W, k, s);
  drawSpeedometer(ctx, H, k, focus);
  if (s.autoBrake) drawAutoBrake(ctx, H, k);
  drawWeapons(ctx, W, H, k, focus, s.time, s.keys);
  drawCash(ctx, W, k, focus, race);
  drawFeed(ctx, W, k, s.feed);
  if (s.showHints) drawHints(ctx, W, H, k, s.keys);
  if (s.skipHint) outlined(ctx, 'PRESS  ENTER  FOR  RESULTS', W / 2, H - 170 * k, 20 * k, '#ffe08a');
  if (s.banner) drawBanner(ctx, W, H, k, s.banner);
  if (s.wrongWay && race.phase === 'running' && focus.state === 'racing') {
    const blink = Math.floor(s.time * 3) % 2 === 0;
    if (blink) outlined(ctx, 'WRONG WAY', W / 2, H * 0.3, 46 * k, '#ff4d4d');
  }
  if (s.stuckHint && focus.state === 'racing') {
    outlined(ctx, `STUCK?  PRESS  ${s.keys.reset}  TO RESET`, W / 2, H * 0.36, 22 * k, '#ffe08a');
  }
  ctx.restore();
}

function drawPosition(ctx: CanvasRenderingContext2D, k: number, s: HudState): void {
  const { race, focus } = s;
  const x = 16 * k;
  const y = 16 * k;
  panel(ctx, x, y, 244 * k, 104 * k, 12 * k);
  text(ctx, 'POS', x + 14 * k, y + 22 * k, 13 * k, 'rgba(255,255,255,0.6)');
  text(ctx, String(focus.position), x + 14 * k, y + 80 * k, 62 * k, '#ffffff');
  const nw = ctx.measureText(String(focus.position)).width;
  text(ctx, ordinal(focus.position), x + 20 * k + nw, y + 50 * k, 20 * k, '#ffd23f');
  text(ctx, `/${FIELD_SIZE}`, x + 20 * k + nw, y + 78 * k, 16 * k, 'rgba(255,255,255,0.65)');

  const cx = x + 186 * k;
  const lap = clamp(focus.lap + 1, 1, race.laps);
  text(ctx, `LAP ${lap}/${race.laps}`, cx, y + 36 * k, 18 * k, '#ffffff', 'center');
  const lapNow = race.phase === 'countdown' ? 0 : race.time - focus.lapStart;
  text(ctx, formatTime(focus.lap < 0 ? 0 : lapNow), cx, y + 62 * k, 17 * k, '#9fe3ff', 'center');
  text(ctx, `BEST ${formatTime(focus.bestLap)}`, cx, y + 86 * k, 12 * k, 'rgba(255,255,255,0.6)', 'center');
}

function drawMinimap(ctx: CanvasRenderingContext2D, W: number, k: number, s: HudState): void {
  const { race, focus, trackView } = s;
  const pw = 206 * k;
  const ph = 150 * k;
  const x = W - pw - 16 * k;
  const y = 16 * k;
  panel(ctx, x, y, pw, ph, 12 * k);

  const b = race.track.bounds;
  const bw = b.maxX - b.minX;
  const bh = b.maxY - b.minY;
  const pad = 14 * k;
  const sc = Math.min((pw - pad * 2) / bw, (ph - pad * 2) / bh);
  const ox = x + pw / 2 - ((b.minX + b.maxX) / 2) * sc;
  const oy = y + ph / 2 - ((b.minY + b.maxY) / 2) * sc;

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

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(ox + race.track.x[0]! * sc - 5 * k, oy + race.track.y[0]! * sc - 1.5 * k, 10 * k, 3 * k);

  for (const car of race.cars) {
    if (car === focus) continue;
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
  const fx = ox + focus.x * sc;
  const fy = oy + focus.y * sc;
  ctx.fillStyle = focus.color;
  ctx.beginPath();
  ctx.arc(fx, fy, 5 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2 * k;
  ctx.stroke();

  drawLeaderboard(ctx, x, y + ph + 8 * k, pw, k, s);
}

function drawLeaderboard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, k: number, s: HudState): void {
  const { race, focus } = s;
  const rowH = 19 * k;
  const rows = race.order.slice(0, 5);
  if (!rows.includes(focus)) rows.push(focus);
  panel(ctx, x, y, w, rows.length * rowH + 10 * k, 10 * k, 0.45);
  rows.forEach((car, i) => {
    const ry = y + 5 * k + i * rowH;
    if (car === focus) {
      ctx.fillStyle = 'rgba(255,210,63,0.22)';
      ctx.fillRect(x + 4 * k, ry, w - 8 * k, rowH);
    }
    text(ctx, String(car.position), x + 12 * k, ry + 14 * k, 13 * k, '#ffffff', 'left', '800', false);
    ctx.fillStyle = car.color;
    ctx.fillRect(x + 34 * k, ry + 4 * k, 9 * k, 11 * k);
    const name = car.name.length > 15 ? `${car.name.slice(0, 14)}…` : car.name;
    text(ctx, name, x + 50 * k, ry + 14 * k, 12.5 * k, car === focus ? '#ffd23f' : 'rgba(255,255,255,0.88)', 'left', '700', false);
    if (car.state === 'wrecked') text(ctx, '✖', x + w - 12 * k, ry + 14 * k, 12 * k, '#ff6b6b', 'right', '700', false);
    else if (car.finished) text(ctx, '🏁', x + w - 10 * k, ry + 14 * k, 12 * k, '#ffffff', 'right', '700', false);
  });
}

/** Small pill above the speedometer so the player knows the car is braking by itself. */
function drawAutoBrake(ctx: CanvasRenderingContext2D, H: number, k: number): void {
  const w = 150 * k;
  const h = 26 * k;
  const x = 16 * k;
  const y = H - 96 * k - 16 * k - h - 8 * k;
  ctx.fillStyle = 'rgba(255,170,40,0.92)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  text(ctx, 'AUTO-BRAKE', x + w / 2, y + h * 0.7, 13 * k, '#2a1700', 'center', '900');
}

function drawSpeedometer(ctx: CanvasRenderingContext2D, H: number, k: number, car: Car): void {
  const w = 236 * k;
  const h = 96 * k;
  const x = 16 * k;
  const y = H - h - 16 * k;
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

function drawWeapons(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, car: Car, time: number, keys: HudKeys): void {
  const bw = 118 * k;
  const bh = 88 * k;
  const gap = 8 * k;
  const slots = [
    { slot: 'front' as const, key: keys.front, label: 'FRONT' },
    { slot: 'rear' as const, key: keys.rear, label: 'REAR' },
    { slot: 'mine' as const, key: keys.mine, label: 'MINES' },
  ];
  const total = slots.length * bw + (slots.length - 1) * gap;
  let x = W - total - 16 * k;
  const y = H - bh - 16 * k;
  for (const { slot, key, label } of slots) {
    const id = car.weaponId(slot);
    const st = car.stats(slot);
    const ammo = car.ammo[slot];
    const empty = ammo <= 0;
    const firing = car.firedAgo[slot] < 0.12;
    panel(ctx, x, y, bw, bh, 12 * k, empty ? 0.7 : 0.55);
    if (firing) {
      ctx.strokeStyle = 'rgba(255,225,120,0.9)';
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, 12 * k);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    // A key with a longer name (SPACE, L-SHIFT...) gets a smaller print and a wider chip.
    const keySize = key.length <= 1 ? 16 : key.length <= 3 ? 13 : 10;
    const chipW = key.length <= 1 ? 22 * k : Math.max(22 * k, textWidth(ctx, key, keySize * k) + 10 * k);
    ctx.beginPath();
    ctx.roundRect(x + 8 * k, y + 8 * k, chipW, 22 * k, 6 * k);
    ctx.fill();
    text(ctx, key, x + 8 * k + chipW / 2, y + (19 + keySize * 0.36) * k, keySize * k, '#15151a', 'center', '900', false);
    text(ctx, label, x + bw - 10 * k, y + 22 * k, 11 * k, 'rgba(255,255,255,0.55)', 'right');

    drawWeaponIcon(ctx, id, x + 30 * k, y + 52 * k, 34 * k, empty ? '#7a7f8c' : '#ffffff');
    const count = String(Math.max(0, ammo));
    text(ctx, count, x + bw - 10 * k, y + 56 * k, 28 * k, empty ? '#ff6b6b' : '#ffffff', 'right');
    text(ctx, WEAPONS[id].name.toUpperCase(), x + 10 * k, y + bh - 8 * k, 10.5 * k, 'rgba(255,255,255,0.7)', 'left', '700', false);

    const frac = clamp(ammo / st.maxAmmo, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(x + 10 * k, y + bh - 24 * k, bw - 20 * k, 4 * k);
    ctx.fillStyle = empty ? '#ff6b6b' : frac < 0.25 ? '#ffb347' : '#7ad7ff';
    ctx.fillRect(x + 10 * k, y + bh - 24 * k, (bw - 20 * k) * frac, 4 * k);

    const cd = car.cooldown[slot];
    if (cd > 0 && st.cooldown > 0.2) {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh * clamp(cd / st.cooldown, 0, 1), 12 * k);
      ctx.fill();
    }
    if (empty && Math.floor(time * 3) % 2 === 0) text(ctx, 'EMPTY', x + bw / 2, y + 74 * k, 11 * k, '#ff6b6b', 'center');
    x += bw + gap;
  }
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

function drawHints(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, keys: HudKeys): void {
  const items = [
    `${keys.accel} GAS`,
    `${keys.brake} BRAKE / REVERSE`,
    `${keys.left} ${keys.right} STEER`,
    `${keys.front} FRONT GUN`,
    `${keys.rear} REAR GUN`,
    `${keys.mine} DROP MINE`,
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
