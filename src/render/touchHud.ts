import { clamp } from '../core/math';
import { HOLD_BUTTONS, type HoldButton, type Rect, type TouchInput, type TouchLayout } from '../core/touch';
import type { Car } from '../game/car';
import { MAX_JUMPS, MAX_NITRO, SLOT_NAMES, type SlotId } from '../game/data';
import { JUMP_COLOR, NITRO_COLOR, SHIELD_COLOR, outlined, panel, text, textWidth, type HudState } from './hud';
import { drawEquipmentIcon, drawWeaponIcon } from './sprites';

/** What the controls are drawn from: where they are (in CSS pixels), how big a CSS pixel is on the canvas, and which fingers are down. */
export interface TouchView {
  layout: TouchLayout;
  /** Canvas pixels per CSS pixel. */
  px: number;
  input: Pick<TouchInput, 'pressed' | 'fingerX'>;
}

const SLOT_OF: Partial<Record<HoldButton, SlotId>> = { front: 'front', rear: 'rear', mine: 'mine' };
const PRESSED_RING = 'rgba(255,225,120,0.95)';

/**
 * Draws the touch controls over a view's HUD: the steering strip, the buttons under the right thumb (which also show the ammunition,
 * the reload and the nitro and jumps left, as the panels of the desktop HUD do) and the small ones at the top. Every frame, after
 * the HUD, so that a finger is answered at once.
 */
export function drawTouchControls(ctx: CanvasRenderingContext2D, s: HudState, v: TouchView): void {
  const { layout, px, input } = v;
  const car = s.focus;
  const practice = s.race.practice !== null;
  ctx.save();
  // From here on everything is in CSS pixels, the ones the layout and the fingers speak.
  ctx.scale(px, px);
  const driving = !s.outCar;
  if (driving) drawStrip(ctx, layout, input.pressed('steer'), input.fingerX());
  for (const b of layout.buttons) {
    const pressed = input.pressed(b.id);
    switch (b.id) {
      case 'front':
      case 'rear':
      case 'mine':
        if (driving) drawWeaponButton(ctx, b.rect, car, SLOT_OF[b.id]!, pressed);
        break;
      case 'nitro':
        if (driving) drawNitroButton(ctx, b.rect, car, practice, pressed, s.time);
        break;
      case 'jump':
        if (driving) drawJumpButton(ctx, b.rect, car, practice, pressed, s.time);
        break;
      case 'brake':
        if (driving) drawBrakeButton(ctx, b.rect, pressed);
        break;
      case 'pause':
        drawPauseButton(ctx, b.rect, pressed);
        break;
      case 'reset':
        drawResetButton(ctx, b.rect, pressed);
        break;
      case 'weapons':
        drawLabelButton(ctx, b.rect, 'WEAPONS', pressed, false);
        break;
      case 'skip':
        drawLabelButton(ctx, b.rect, 'RESULTS  ▶', pressed, true);
        break;
    }
  }
  if (s.showHints && driving) drawHints(ctx, layout);
  ctx.restore();
}

function roundedPath(ctx: CanvasRenderingContext2D, r: Rect, radius: number): void {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, radius);
}

/** A button's body: the panel of the HUD, with a ring and a glow while a finger is on it. */
function body(ctx: CanvasRenderingContext2D, r: Rect, pressed: boolean, empty = false, ring = PRESSED_RING): void {
  const radius = Math.min(r.w, r.h) * 0.22;
  panel(ctx, r.x, r.y, r.w, r.h, radius, empty ? 0.7 : 0.55);
  if (pressed) {
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    roundedPath(ctx, r, radius);
    ctx.fill();
    ctx.strokeStyle = ring;
    ctx.lineWidth = 2.5;
    roundedPath(ctx, r, radius);
    ctx.stroke();
  }
}

/** The shade of a reload running down a button, as on the desktop panels. */
function reload(ctx: CanvasRenderingContext2D, r: Rect, fraction: number): void {
  if (fraction <= 0) return;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  roundedPath(ctx, { x: r.x, y: r.y, w: r.w, h: r.h * clamp(fraction, 0, 1) }, Math.min(r.w, r.h) * 0.22);
  ctx.fill();
}

function drawWeaponButton(ctx: CanvasRenderingContext2D, r: Rect, car: Car, slot: SlotId, pressed: boolean): void {
  const id = car.weaponId(slot);
  const st = car.stats(slot);
  const ammo = car.ammo[slot];
  // A shield that is up shows how long it has left, instead of running dry.
  const shielded = id === 'shield' && car.shield > 0;
  const empty = ammo <= 0 && !shielded;
  const firing = car.firedAgo[slot] < 0.12;
  body(ctx, r, pressed || firing, empty, shielded ? SHIELD_COLOR : PRESSED_RING);
  const cx = r.x + r.w / 2;
  const u = r.w;
  text(ctx, SLOT_NAMES[slot], cx, r.y + u * 0.2, u * 0.15, 'rgba(255,255,255,0.6)', 'center', '800');
  drawWeaponIcon(ctx, id, cx, r.y + u * 0.5, u * 0.4, empty ? '#7a7f8c' : shielded ? SHIELD_COLOR : '#ffffff');
  text(ctx, shielded ? `${car.shield.toFixed(1)}s` : String(Math.max(0, ammo)), cx, r.y + u * 0.9, u * 0.22, empty ? '#ff6b6b' : shielded ? SHIELD_COLOR : '#ffffff', 'center', '900', false);
  if (!shielded && st.cooldown > 0.2) reload(ctx, r, car.cooldown[slot] / st.cooldown);
  if (shielded) {
    ctx.strokeStyle = SHIELD_COLOR;
    ctx.lineWidth = 2.5;
    roundedPath(ctx, r, Math.min(r.w, r.h) * 0.22);
    ctx.stroke();
  }
}

function drawNitroButton(ctx: CanvasRenderingContext2D, r: Rect, car: Car, practice: boolean, pressed: boolean, time: number): void {
  const burning = car.nitroTime > 0;
  const stock = practice ? MAX_NITRO : car.nitro;
  const empty = stock <= 0 && !burning;
  body(ctx, r, pressed || burning, empty, 'rgba(255,190,90,0.95)');
  const cx = r.x + r.w / 2;
  const u = r.w;
  text(ctx, burning ? 'BOOST' : 'NITRO', cx, r.y + u * 0.2, u * 0.15, burning ? '#ffc866' : 'rgba(255,255,255,0.6)', 'center', '800');
  drawEquipmentIcon(ctx, 'nitro', cx, r.y + u * 0.5, u * 0.4, empty ? '#7a7f8c' : burning ? '#ffc866' : NITRO_COLOR);
  text(ctx, practice ? '∞' : String(stock), cx, r.y + u * 0.9, u * 0.22, empty ? '#ff6b6b' : '#ffffff', 'center', '900', false);
  if (empty && Math.floor(time * 3) % 2 === 0) text(ctx, 'EMPTY', cx, r.y + u * 0.5, u * 0.15, '#ff6b6b', 'center', '900');
}

function drawJumpButton(ctx: CanvasRenderingContext2D, r: Rect, car: Car, practice: boolean, pressed: boolean, time: number): void {
  const flying = car.air > 0;
  const stock = practice ? MAX_JUMPS : car.jumps;
  const empty = stock <= 0 && !flying;
  body(ctx, r, pressed || flying, empty, 'rgba(190,255,150,0.95)');
  const cx = r.x + r.w / 2;
  const u = r.w;
  text(ctx, flying ? 'AIR' : 'JUMP', cx, r.y + u * 0.2, u * 0.15, flying ? '#e8ffd0' : 'rgba(255,255,255,0.6)', 'center', '800');
  drawEquipmentIcon(ctx, 'jump', cx, r.y + u * 0.5, u * 0.4, empty ? '#7a7f8c' : flying ? '#e8ffd0' : JUMP_COLOR);
  text(ctx, practice ? '∞' : String(stock), cx, r.y + u * 0.9, u * 0.22, empty ? '#ff6b6b' : '#ffffff', 'center', '900', false);
  if (empty && Math.floor(time * 3) % 2 === 0) text(ctx, 'EMPTY', cx, r.y + u * 0.5, u * 0.15, '#ff6b6b', 'center', '900');
}

function drawBrakeButton(ctx: CanvasRenderingContext2D, r: Rect, pressed: boolean): void {
  body(ctx, r, pressed, false, '#ff8f6b');
  const cx = r.x + r.w / 2;
  const u = r.w;
  // A pedal: a chevron pointing down, over the word.
  ctx.strokeStyle = pressed ? '#ffb199' : 'rgba(255,255,255,0.85)';
  ctx.lineWidth = u * 0.07;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - u * 0.17, r.y + u * 0.26);
  ctx.lineTo(cx, r.y + u * 0.42);
  ctx.lineTo(cx + u * 0.17, r.y + u * 0.26);
  ctx.stroke();
  text(ctx, 'BRAKE', cx, r.y + u * 0.68, u * 0.2, '#ffffff', 'center', '900');
  text(ctx, 'REVERSE', cx, r.y + u * 0.86, u * 0.12, 'rgba(255,255,255,0.6)', 'center', '700');
}

function drawPauseButton(ctx: CanvasRenderingContext2D, r: Rect, pressed: boolean): void {
  body(ctx, r, pressed);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const bar = r.w * 0.11;
  const tall = r.h * 0.34;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - bar * 1.7, cy - tall / 2, bar, tall);
  ctx.fillRect(cx + bar * 0.7, cy - tall / 2, bar, tall);
}

function drawResetButton(ctx: CanvasRenderingContext2D, r: Rect, pressed: boolean): void {
  body(ctx, r, pressed);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h * 0.44;
  const rad = r.w * 0.2;
  const end = Math.PI * 1.5;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = r.w * 0.06;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, rad, -Math.PI * 0.15, end);
  ctx.stroke();
  // The arrowhead at the end of the arc, which runs clockwise.
  const tx = cx + rad * Math.cos(end);
  const ty = cy + rad * Math.sin(end);
  const head = r.w * 0.13;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(tx - head * 0.2, ty - head * 0.9);
  ctx.lineTo(tx + head, ty);
  ctx.lineTo(tx - head * 0.2, ty + head * 0.9);
  ctx.closePath();
  ctx.fill();
  text(ctx, 'RESET', cx, r.y + r.h * 0.9, r.w * 0.17, 'rgba(255,255,255,0.7)', 'center', '800');
}

function drawLabelButton(ctx: CanvasRenderingContext2D, r: Rect, label: string, pressed: boolean, primary: boolean): void {
  if (primary) {
    const radius = r.h * 0.3;
    const g = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
    g.addColorStop(0, pressed ? '#ffd23f' : '#ff7a1a');
    g.addColorStop(1, '#ffb21a');
    ctx.fillStyle = g;
    roundedPath(ctx, r, radius);
    ctx.fill();
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2;
    roundedPath(ctx, r, radius);
    ctx.stroke();
    text(ctx, label, r.x + r.w / 2, r.y + r.h * 0.64, r.h * 0.38, '#1a1204', 'center', '900');
    return;
  }
  body(ctx, r, pressed);
  text(ctx, label, r.x + r.w / 2, r.y + r.h * 0.64, r.h * 0.3, '#ffffff', 'center', '900');
}

/** The strip to steer with: a pill with a chevron at each end, and a knob that follows the thumb. */
function drawStrip(ctx: CanvasRenderingContext2D, layout: TouchLayout, pressed: boolean, fingerX: number | null): void {
  const r = layout.steer;
  panel(ctx, r.x, r.y, r.w, r.h, r.h / 2, pressed ? 0.62 : 0.45);
  const cy = r.y + r.h / 2;
  const reach = r.h * 0.34;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = r.h * 0.06;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const chevron = (x: number, dir: number): void => {
    ctx.beginPath();
    ctx.moveTo(x - dir * reach * 0.3, cy - reach * 0.5);
    ctx.lineTo(x + dir * reach * 0.3, cy);
    ctx.lineTo(x - dir * reach * 0.3, cy + reach * 0.5);
    ctx.stroke();
  };
  chevron(r.x + r.h * 0.5, -1);
  chevron(r.x + r.w - r.h * 0.5, 1);
  // The middle, where the wheels point straight.
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.moveTo(r.x + r.w / 2, r.y + r.h * 0.16);
  ctx.lineTo(r.x + r.w / 2, r.y + r.h * 0.3);
  ctx.moveTo(r.x + r.w / 2, r.y + r.h * 0.7);
  ctx.lineTo(r.x + r.w / 2, r.y + r.h * 0.84);
  ctx.stroke();
  // The knob goes where the thumb is, and as far as the ends of the strip.
  const rad = r.h * 0.36;
  const kx = fingerX === null ? r.x + r.w / 2 : clamp(fingerX, r.x + rad, r.x + r.w - rad);
  ctx.beginPath();
  ctx.arc(kx, cy, rad, 0, Math.PI * 2);
  ctx.fillStyle = pressed ? 'rgba(255,178,26,0.9)' : 'rgba(255,255,255,0.2)';
  ctx.fill();
  ctx.strokeStyle = pressed ? '#ffd23f' : 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

const isHold = (id: string): boolean => (HOLD_BUTTONS as readonly string[]).includes(id);

const HINT_LINES = ['SLIDE  ALONG  THE  BAR  TO  STEER', 'THE  CAR  GOES  BY  ITSELF', 'HOLD  BRAKE  TO  SLOW  DOWN'];

/** A few words for the first seconds of a race, where the controls are: above the speedometer, between the two thumbs. */
function drawHints(ctx: CanvasRenderingContext2D, layout: TouchLayout): void {
  const { steer, unit, width, height, k, speedo } = layout;
  const portrait = height > width * 1.05;
  const holds = layout.buttons.filter((b) => isHold(b.id));
  const left = Math.min(...holds.map((b) => b.rect.x));
  const top = Math.min(...holds.map((b) => b.rect.y));
  // Sideways the room is between the strip and the buttons, above the speedometer and the badges that stand on it. Upright it is above
  // the buttons in the middle, unless the speedometer has been put over them for lack of room, and then it is above that.
  const cx = portrait ? width / 2 : (steer.x + steer.w + left) / 2;
  const room = portrait ? width - unit * 0.6 : left - (steer.x + steer.w) - unit * 0.3;
  const besideButtons = portrait && speedo.bottom > top;
  const low = (besideButtons ? top : speedo.bottom - 162 * k) - unit * 0.3;
  // On a small screen the words are made smaller to fit, rather than run under the buttons.
  let size = unit * 0.22;
  const widest = Math.max(...HINT_LINES.map((line) => textWidth(ctx, line, size)));
  if (widest > room) size = Math.max(unit * 0.12, (size * room) / widest);
  HINT_LINES.forEach((line, i) => outlined(ctx, line, cx, low - (HINT_LINES.length - 1 - i) * size * 1.25, size, '#ffe08a'));
  // Upright, the game is a narrow slice of the track, and sideways it is a good deal better. The words go under the top buttons.
  if (portrait) {
    const tip = Math.min(unit * 0.2, (width * 0.9) / 30);
    const pause = layout.buttons.find((b) => b.id === 'pause');
    const y = Math.max(height * 0.2, pause ? pause.rect.y + pause.rect.h + tip * 1.6 : 0);
    outlined(ctx, 'TURN  YOUR  PHONE  SIDEWAYS  FOR  A  BETTER  VIEW', width / 2, y, tip, '#ffffff');
  }
}
