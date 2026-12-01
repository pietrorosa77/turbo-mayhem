import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveFeatures } from '../src/core/features';
import { DEFAULT_SETTINGS, loadSettings } from '../src/core/storage';
import {
  HOLD_BUTTONS,
  STEER_FULL,
  TouchInput,
  controlAt,
  steerValue,
  touchHudScale,
  touchLayout,
  touchWanted,
  touchZoom,
  type HoldButton,
  type Rect,
  type TapButton,
  type TouchLayout,
  type TouchWants,
} from '../src/core/touch';
import { buildTrack, createRace } from '../src/game/championship';
import { createPractice } from '../src/game/modes';
import type { Race } from '../src/game/race';
import { drawHud, specialsOf, type HudState } from '../src/render/hud';
import { drawTouchControls, type TouchView } from '../src/render/touchHud';
import { season } from './helpers/champ';

/** Phones on their side, upright, small ones, big ones and a tablet: width by height in CSS pixels. */
const SCREENS: readonly (readonly [number, number])[] = [
  [844, 390],
  [932, 430],
  [740, 360],
  [667, 375],
  [568, 320],
  [800, 360],
  [1024, 768],
  [390, 844],
  [360, 640],
  [430, 932],
  [320, 568],
  [768, 1024],
];

const EVERYTHING: TouchWants = { nitro: true, jump: true, practice: true, skip: true };
const NOTHING_EXTRA: TouchWants = { nitro: false, jump: false, practice: false, skip: false };

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (r: Rect, w: number, h: number): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
const centre = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];
const rectOf = (layout: TouchLayout, id: string): Rect => layout.buttons.find((b) => b.id === id)!.rect;

describe('where the touch controls go', () => {
  it('keeps every control on the screen, whatever the screen, with or without the nitro, the jump, the practice button and the results button', () => {
    for (const [w, h] of SCREENS) {
      for (const wants of [EVERYTHING, NOTHING_EXTRA]) {
        const layout = touchLayout(w, h, wants);
        expect(within(layout.steer, w, h), `strip ${w}x${h}`).toBe(true);
        for (const b of layout.buttons) expect(within(b.rect, w, h), `${b.id} ${w}x${h}`).toBe(true);
      }
    }
  });

  it('offers the buttons the car has and no others', () => {
    const ids = (wants: TouchWants): string[] => touchLayout(844, 390, wants).buttons.map((b) => b.id).sort();
    expect(ids(NOTHING_EXTRA)).toEqual(['brake', 'front', 'mine', 'pause', 'rear', 'reset']);
    expect(ids({ ...NOTHING_EXTRA, nitro: true })).toContain('nitro');
    expect(ids({ ...NOTHING_EXTRA, nitro: true })).not.toContain('jump');
    expect(ids({ ...NOTHING_EXTRA, jump: true })).toContain('jump');
    expect(ids({ ...NOTHING_EXTRA, practice: true })).toContain('weapons');
    expect(ids({ ...NOTHING_EXTRA, skip: true })).toContain('skip');
    expect(ids(EVERYTHING)).toEqual(['brake', 'front', 'jump', 'mine', 'nitro', 'pause', 'rear', 'reset', 'skip', 'weapons']);
  });

  it('never lets one control sit on another, the strip included', () => {
    for (const [w, h] of SCREENS) {
      const layout = touchLayout(w, h, EVERYTHING);
      const all = [{ id: 'steer', rect: layout.steer }, ...layout.buttons];
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          // The results button is above everything else, in the middle, for the few seconds after the player finishes.
          if (all[i]!.id === 'skip' || all[j]!.id === 'skip') continue;
          expect(overlaps(all[i]!.rect, all[j]!.rect), `${all[i]!.id} and ${all[j]!.id} on ${w}x${h}`).toBe(false);
        }
      }
    }
  });

  it('makes every button big enough for a thumb', () => {
    for (const [w, h] of SCREENS) {
      const layout = touchLayout(w, h, EVERYTHING);
      for (const b of layout.buttons) {
        expect(b.rect.w, `${b.id} ${w}x${h}`).toBeGreaterThanOrEqual(44);
        expect(b.rect.h, `${b.id} ${w}x${h}`).toBeGreaterThanOrEqual(44);
      }
      expect(layout.steer.h, `strip ${w}x${h}`).toBeGreaterThanOrEqual(70);
      expect(layout.steer.w, `strip ${w}x${h}`).toBeGreaterThanOrEqual(200);
    }
  });

  it('leaves room for the speedometer between the controls, or above the strip upright, and below the HUD at the top', () => {
    for (const [w, h] of SCREENS) {
      const layout = touchLayout(w, h, EVERYTHING);
      const speedo: Rect = { x: layout.speedo.x, y: layout.speedo.bottom - 96 * layout.k, w: 236 * layout.k, h: 96 * layout.k };
      expect(within(speedo, w, h), `speedometer ${w}x${h}`).toBe(true);
      expect(overlaps(speedo, layout.steer), `speedometer and strip ${w}x${h}`).toBe(false);
      for (const b of layout.buttons) if (b.id !== 'skip') expect(overlaps(speedo, b.rect), `speedometer and ${b.id} ${w}x${h}`).toBe(false);
    }
  });

  it('puts the pause, the reset and the weapons under the position panel, never on it, and short of the minimap', () => {
    for (const [w, h] of SCREENS) {
      const layout = touchLayout(w, h, EVERYTHING);
      const k = layout.k;
      const panel: Rect = { x: 16 * k, y: 16 * k, w: 244 * k, h: 104 * k };
      const minimap: Rect = { x: w - 222 * k, y: 16 * k, w: 206 * k, h: 150 * k };
      for (const id of ['pause', 'reset', 'weapons']) {
        expect(overlaps(rectOf(layout, id), panel), `${id} on ${w}x${h}`).toBe(false);
        expect(overlaps(rectOf(layout, id), minimap), `${id} and the minimap on ${w}x${h}`).toBe(false);
      }
    }
  });

  it('brings the camera closer on a short screen and leaves it where it is on a tall or a big one', () => {
    expect(touchZoom(390)).toBeGreaterThan(1.3);
    expect(touchZoom(320)).toBeLessThanOrEqual(1.4);
    expect(touchZoom(430)).toBeLessThan(touchZoom(360));
    for (const h of [640, 768, 844, 1024]) expect(touchZoom(h), `${h}`).toBe(1);
  });

  it('is the same for the same screen and wants, and scales the HUD with the screen within limits', () => {
    expect(touchLayout(844, 390, EVERYTHING)).toEqual(touchLayout(844, 390, EVERYTHING));
    expect(touchHudScale(844, 390)).toBeCloseTo(390 / 640, 5);
    expect(touchHudScale(100, 100)).toBe(0.55);
    expect(touchHudScale(4000, 3000)).toBe(1);
  });
});

describe('which control a finger is on', () => {
  it('finds each button at its centre, and the strip', () => {
    for (const [w, h] of SCREENS) {
      const layout = touchLayout(w, h, EVERYTHING);
      for (const b of layout.buttons) {
        const [x, y] = centre(b.rect);
        expect(controlAt(layout, x, y), `${b.id} on ${w}x${h}`).toBe(b.id);
      }
      const [sx, sy] = centre(layout.steer);
      expect(controlAt(layout, sx, sy), `strip on ${w}x${h}`).toBe('steer');
    }
  });

  it('finds the strip by feel: to the edge of the screen on its left, below it, and a little above it', () => {
    const layout = touchLayout(844, 390, NOTHING_EXTRA);
    const s = layout.steer;
    expect(controlAt(layout, 1, s.y + s.h / 2)).toBe('steer');
    expect(controlAt(layout, s.x + s.w / 2, layout.height - 1)).toBe('steer');
    expect(controlAt(layout, s.x + s.w / 2, s.y - 5)).toBe('steer');
    // But not far above it, nor in the middle of the screen.
    expect(controlAt(layout, s.x + s.w / 2, s.y - 60)).toBeNull();
    expect(controlAt(layout, 422, 200)).toBeNull();
  });

  it('gives a touch between two buttons to neither strip nor button when it is on the road', () => {
    const layout = touchLayout(844, 390, NOTHING_EXTRA);
    expect(controlAt(layout, 422, 100)).toBeNull();
    expect(controlAt(layout, 700, 100)).toBeNull();
  });

  it('lets a button win over the strip upright, where the buttons ride above it', () => {
    const layout = touchLayout(390, 844, EVERYTHING);
    for (const id of HOLD_BUTTONS) {
      const r = layout.buttons.find((b) => b.id === id);
      if (!r) continue;
      const [x, y] = centre(r.rect);
      expect(controlAt(layout, x, y), id).toBe(id);
    }
    // Just under the bottom row of buttons is the strip.
    const front = rectOf(layout, 'front');
    expect(controlAt(layout, front.x + front.w / 2, layout.steer.y + 2)).toBe('steer');
  });
});

describe('how far a thumb has turned the wheels', () => {
  const strip: Rect = { x: 14, y: 280, w: 294, h: 90 };
  const mid = strip.x + strip.w / 2;

  it('is nothing in the middle, and as much as there is at the ends', () => {
    expect(steerValue(strip, mid)).toBe(0);
    expect(steerValue(strip, mid + 2)).toBe(0);
    const full = (strip.w / 2) * STEER_FULL;
    expect(steerValue(strip, mid + full)).toBeCloseTo(1, 5);
    expect(steerValue(strip, mid - full)).toBeCloseTo(-1, 5);
  });

  it('never goes past the ends, off the strip either way', () => {
    expect(steerValue(strip, 0)).toBe(-1);
    expect(steerValue(strip, 2000)).toBe(1);
  });

  it('is the same to the left as to the right, and grows with the thumb', () => {
    let last = 0;
    for (let d = 0; d <= 100; d += 5) {
      const right = steerValue(strip, mid + d);
      expect(steerValue(strip, mid - d)).toBeCloseTo(-right, 10);
      expect(right).toBeGreaterThanOrEqual(last);
      last = right;
    }
  });
});

describe('the fingers on the screen', () => {
  function setup(wants: TouchWants = EVERYTHING, size: readonly [number, number] = [844, 390]) {
    let layout: TouchLayout | null = touchLayout(size[0], size[1], wants);
    const taps: TapButton[] = [];
    const input = new TouchInput({ layout: () => layout, tap: (id) => taps.push(id) });
    return {
      input,
      taps,
      get layout(): TouchLayout {
        return layout!;
      },
      lose: () => (layout = null),
      at: (id: string): [number, number] => centre(rectOf(layout!, id)),
    };
  }

  it('holds a button for as long as a finger is on it', () => {
    const t = setup();
    expect(t.input.down(1, ...t.at('front'))).toBe(true);
    expect(t.input.held('front')).toBe(true);
    expect(t.input.held('rear')).toBe(false);
    t.input.up(1);
    expect(t.input.held('front')).toBe(false);
  });

  it('holds several at once, with a finger on each, and lets go of each by itself', () => {
    const t = setup();
    t.input.down(1, ...t.at('front'));
    t.input.down(2, ...t.at('brake'));
    t.input.down(3, ...t.at('nitro'));
    for (const id of ['front', 'brake', 'nitro'] as HoldButton[]) expect(t.input.held(id), id).toBe(true);
    t.input.up(2);
    expect(t.input.held('brake')).toBe(false);
    expect(t.input.held('front')).toBe(true);
    expect(t.input.held('nitro')).toBe(true);
  });

  it('steers with a finger on the strip, as far as it is along it, and stops when it lifts', () => {
    const t = setup();
    expect(t.input.steer()).toBeNull();
    const s = t.layout.steer;
    t.input.down(1, s.x + s.w / 2, s.y + s.h / 2);
    expect(t.input.steer()).toBe(0);
    t.input.move(1, s.x + s.w, s.y + s.h / 2);
    expect(t.input.steer()).toBe(1);
    t.input.move(1, s.x, s.y + s.h / 2);
    expect(t.input.steer()).toBe(-1);
    expect(t.input.fingerX()).toBe(s.x);
    expect(t.input.pressed('steer')).toBe(true);
    t.input.up(1);
    expect(t.input.steer()).toBeNull();
    expect(t.input.fingerX()).toBeNull();
    expect(t.input.pressed('steer')).toBe(false);
  });

  it('keeps steering with the first finger when a second comes down on the strip, and does not let the second take over', () => {
    const t = setup();
    const s = t.layout.steer;
    t.input.down(1, s.x + 20, s.y + 40);
    expect(t.input.down(2, s.x + s.w - 20, s.y + 40)).toBe(true);
    const before = t.input.steer();
    t.input.move(2, s.x + s.w, s.y + 40);
    expect(t.input.steer()).toBe(before);
    // The second finger lifting does not stop the first.
    t.input.up(2);
    expect(t.input.steer()).toBe(before);
  });

  it('steers and fires and brakes at the same time, with three fingers', () => {
    const t = setup();
    const s = t.layout.steer;
    t.input.down(1, s.x + s.w - 10, s.y + 30);
    t.input.down(2, ...t.at('front'));
    t.input.down(3, ...t.at('brake'));
    expect(t.input.steer()).toBeGreaterThan(0.5);
    expect(t.input.held('front')).toBe(true);
    expect(t.input.held('brake')).toBe(true);
    expect(t.input.accelerating()).toBe(false);
    t.input.up(3);
    expect(t.input.accelerating()).toBe(true);
  });

  it('is accelerating by itself until the brake is held', () => {
    const t = setup();
    expect(t.input.accelerating()).toBe(true);
  });

  it('taps once, when the finger comes down, and not again for moving or lifting it', () => {
    const t = setup();
    t.input.down(1, ...t.at('pause'));
    expect(t.taps).toEqual(['pause']);
    expect(t.input.pressed('pause')).toBe(true);
    t.input.move(1, ...t.at('pause'));
    t.input.move(1, ...t.at('reset'));
    t.input.up(1);
    expect(t.taps).toEqual(['pause']);
    expect(t.input.pressed('pause')).toBe(false);
    t.input.down(2, ...t.at('skip'));
    t.input.down(3, ...t.at('weapons'));
    expect(t.taps).toEqual(['pause', 'skip', 'weapons']);
  });

  it('follows a thumb that rolls from one button to the next, and lets go when it slides off them all', () => {
    const t = setup();
    t.input.down(1, ...t.at('front'));
    t.input.move(1, ...t.at('rear'));
    expect(t.input.held('rear')).toBe(true);
    expect(t.input.held('front')).toBe(false);
    t.input.move(1, 422, 100);
    expect(t.input.held('rear')).toBe(false);
    t.input.move(1, ...t.at('front'));
    expect(t.input.held('front')).toBe(true);
  });

  it('does not take a touch that is on none of the controls, so that it can be for something else', () => {
    const t = setup();
    expect(t.input.down(1, 422, 100)).toBe(false);
    expect(t.input.held('front')).toBe(false);
    expect(t.input.steer()).toBeNull();
  });

  it('takes nothing while there are no controls to touch, and lets everything go when they go', () => {
    const t = setup();
    t.input.down(1, ...t.at('front'));
    const s = t.layout.steer;
    t.input.down(2, s.x + 30, s.y + 40);
    t.lose();
    expect(t.input.down(3, 100, 300)).toBe(false);
    t.input.cancel();
    expect(t.input.held('front')).toBe(false);
    expect(t.input.pressed('steer')).toBe(false);
    expect(t.input.fingerX()).toBeNull();
  });

  it('forgets a finger that is lifted twice, or that it never saw', () => {
    const t = setup();
    t.input.up(9);
    t.input.move(9, 10, 10);
    t.input.down(1, ...t.at('front'));
    t.input.up(1);
    t.input.up(1);
    expect(t.input.held('front')).toBe(false);
  });
});

describe('whether a screen is played by touch', () => {
  it('is never with the kill switch, always with ?touch, and otherwise as the setting says, a finger being the main pointer meaning auto', () => {
    for (const setting of ['auto', 'on', 'off'] as const) for (const coarse of [true, false]) for (const address of [true, false]) expect(touchWanted(false, setting, coarse, address), 'kill switch').toBe(false);
    for (const setting of ['auto', 'on', 'off'] as const) for (const coarse of [true, false]) expect(touchWanted(true, setting, coarse, true), '?touch').toBe(true);
    expect(touchWanted(true, 'auto', true, false)).toBe(true);
    expect(touchWanted(true, 'auto', false, false)).toBe(false);
    expect(touchWanted(true, 'on', false, false)).toBe(true);
    expect(touchWanted(true, 'off', true, false)).toBe(false);
  });
});

describe('the touch setting and its kill switch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is auto to begin with, kept when it is on, off or auto, and auto again for anything else', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
    expect(DEFAULT_SETTINGS.touch).toBe('auto');
    expect(loadSettings().touch).toBe('auto');
    for (const [stored, expected] of [['on', 'on'], ['off', 'off'], ['auto', 'auto'], ['yes', 'auto'], [true, 'auto'], [1, 'auto'], [null, 'auto']] as const) {
      data.set('turbo-mayhem-settings', JSON.stringify({ touch: stored }));
      expect(loadSettings().touch, String(stored)).toBe(expected);
    }
    // Settings saved before there was touch have none to read, and are as they were.
    data.set('turbo-mayhem-settings', JSON.stringify({ sound: false }));
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, sound: false });
  });

  it('has a kill switch, which ?safe throws as well', () => {
    expect(resolveFeatures('').touch).toBe(true);
    expect(resolveFeatures('?touch').touch).toBe(true);
    expect(resolveFeatures('?off=touch').touch).toBe(false);
    expect(resolveFeatures('?safe').touch).toBe(false);
  });
});

/** A canvas context that draws nothing and remembers the text it was asked for, and how many times it was saved and restored. */
function fakeCtx(): { ctx: CanvasRenderingContext2D; texts: string[]; calls: Record<string, number> } {
  const texts: string[] = [];
  const calls: Record<string, number> = {};
  const props = new Map<string | symbol, unknown>();
  const ctx = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (props.has(prop)) return props.get(prop);
        return (...args: unknown[]) => {
          calls[String(prop)] = (calls[String(prop)] ?? 0) + 1;
          if (prop === 'fillText') texts.push(String(args[0]));
          if (prop === 'measureText') return { width: String(args[0]).length * 7 };
          if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return { addColorStop: () => undefined };
          return undefined;
        };
      },
      set: (_target, prop, value) => {
        props.set(prop, value);
        return true;
      },
    },
  );
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, calls };
}

const KEYS = { accel: '↑', brake: '↓', steer: '← →', front: 'Z', rear: 'X', mine: 'C', nitro: 'SPACE', jump: 'B', reset: 'R' };

function raceWith(boot: { nitro?: number; jumps?: number } = {}): Race {
  const champ = season({ seed: 5 });
  champ.players[0]!.nitro = boot.nitro ?? 0;
  champ.players[0]!.jumps = boot.jumps ?? 0;
  return createRace(champ, buildTrack(champ));
}

function practiceRace(): Race {
  const { champ, rules } = createPractice({ players: [{ name: 'T', modelId: 'rally', color: '#1d6fe5' }], theme: 'meadow', targets: 3, fightBack: false, seed: 2 });
  return createRace(champ, buildTrack(champ, 0, rules.theme), { rules });
}

function stateOf(race: Race, over: Partial<HudState> = {}): HudState {
  const car = race.humans[0]!.car;
  // The HUD of a view of a shared screen has no minimap or standings, which is what it takes to draw one with nothing behind it.
  return { race, focus: car, outCar: null, humans: [car], trackView: null as never, feed: [], banner: null, mode: 'spare', tag: null, showHints: false, skipHint: false, waiting: false, wrongWay: false, stuckHint: false, autoBrake: false, keys: KEYS, time: 1, ...over };
}

/** The controls a race on a screen of that size has, with nobody's finger on them. */
function viewFor(race: Race, size: readonly [number, number] = [844, 390], skip = false): TouchView {
  const practice = race.practice !== null;
  const layout = touchLayout(size[0], size[1], { ...specialsOf(race.humans[0]!.car, practice), practice, skip });
  return { layout, px: 2, input: new TouchInput({ layout: () => layout, tap: () => undefined }) };
}

describe('the touch controls as they are drawn', () => {
  const draw = (race: Race, over: Partial<HudState> = {}, view: TouchView = viewFor(race)) => {
    const out = fakeCtx();
    drawTouchControls(out.ctx, stateOf(race, over), view);
    return out;
  };

  it('names every button of a car that brought nitro and jumps, and counts what it has in the magazines and in stock', () => {
    const race = raceWith({ nitro: 3, jumps: 2 });
    const { texts } = draw(race);
    for (const name of ['FRONT', 'REAR', 'DROP', 'BRAKE', 'NITRO', 'JUMP', 'RESET']) expect(texts, name).toContain(name);
    expect(texts).toContain(String(race.humans[0]!.car.ammo.front));
    expect(texts).toContain('3');
    expect(texts).toContain('2');
  });

  it('has no nitro or jump for a car that brought none, and in practice has both without end, and a button for the weapons', () => {
    const plain = draw(raceWith()).texts;
    expect(plain).not.toContain('NITRO');
    expect(plain).not.toContain('JUMP');
    expect(plain).not.toContain('WEAPONS');
    const practice = draw(practiceRace()).texts;
    expect(practice.filter((t) => t === '∞')).toHaveLength(2);
    expect(practice).toContain('WEAPONS');
  });

  it('has the button for the results, and nothing to drive with, once the player is out of the race', () => {
    const race = raceWith({ nitro: 1 });
    const view = viewFor(race, [844, 390], true);
    const { texts } = draw(race, { outCar: race.humans[0]!.car }, view);
    expect(texts).toContain('RESULTS  ▶');
    expect(texts).toContain('RESET');
    for (const name of ['FRONT', 'REAR', 'DROP', 'BRAKE', 'NITRO']) expect(texts, name).not.toContain(name);
  });

  it('says what to do in the first seconds only, and what to do with the phone when it is upright', () => {
    const race = raceWith();
    expect(draw(race).texts.some((t) => t.includes('ITSELF'))).toBe(false);
    const hinted = draw(race, { showHints: true }).texts;
    expect(hinted).toContain('THE  CAR  GOES  BY  ITSELF');
    expect(hinted).toContain('HOLD  BRAKE  TO  SLOW  DOWN');
    expect(hinted.some((t) => t.includes('SIDEWAYS'))).toBe(false);
    expect(draw(race, { showHints: true }, viewFor(race, [390, 844])).texts.some((t) => t.includes('SIDEWAYS'))).toBe(true);
  });

  it('draws on every screen, and leaves the canvas as it found it', () => {
    for (const [w, h] of SCREENS) {
      for (const race of [raceWith({ nitro: 2, jumps: 1 }), practiceRace()]) {
        const out = draw(race, { showHints: true }, viewFor(race, [w, h], true));
        expect(out.texts.length, `${w}x${h}`).toBeGreaterThan(0);
        expect(out.calls.save, `${w}x${h}`).toBe(out.calls.restore);
      }
    }
  });
});

describe('the HUD of a phone', () => {
  it('leaves out the weapon panels and the hints for keys, which the buttons replace, and keeps the speedometer', () => {
    const race = raceWith({ nitro: 2 });
    const words = { showHints: true, skipHint: true, stuckHint: true };
    const desktop = fakeCtx();
    drawHud(desktop.ctx, 1280, 720, stateOf(race, words));
    const layout = touchLayout(844, 390, { nitro: true, jump: false, practice: false, skip: true });
    const phone = fakeCtx();
    drawHud(phone.ctx, 1688, 780, stateOf(race, { ...words, touch: { k: layout.k * 2, speedoX: layout.speedo.x * 2, speedoBottom: layout.speedo.bottom * 2 } }));
    expect(desktop.texts).toContain('Z');
    expect(desktop.texts).toContain('PRESS  ENTER  FOR  RESULTS');
    expect(phone.texts).not.toContain('Z');
    expect(phone.texts).not.toContain('PRESS  ENTER  FOR  RESULTS');
    expect(phone.texts.some((t) => t.includes('SPACE'))).toBe(false);
    expect(phone.texts).toContain('KM/H');
    expect(desktop.texts.some((t) => t.includes('PRESS  R'))).toBe(true);
    expect(phone.texts).toContain('STUCK?  TAP  RESET');
  });
});
