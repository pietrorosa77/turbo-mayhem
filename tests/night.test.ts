import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveFeatures } from '../src/core/features';
import { DEFAULT_SETTINGS, loadSettings } from '../src/core/storage';
import { buildTrack, createRace } from '../src/game/championship';
import { THEME_ORDER } from '../src/game/data';
import type { Projectile, Race } from '../src/game/race';
import { TrackLocation, TrackPoint } from '../src/game/track';
import { generateTrack } from '../src/game/trackgen';
import { MINE_ARM } from '../src/game/weapons';
import { Effects } from '../src/render/effects';
import { CONE, GLOW, LAMP_SETBACK, LAMP_SPACING, MAX_LIGHTS, NIGHT_DARKNESS, NightLayer, TINT, lampPositions, type NightFrame } from '../src/render/nightLayer';
import { pickupColor } from '../src/render/roadArt';
import { season } from './helpers/champ';

afterEach(() => vi.unstubAllGlobals());

/** A canvas that does nothing but remember what it was asked to do (every method answers with the canvas, so gradients chain). */
function recorder(): { ctx: CanvasRenderingContext2D; calls: Map<string, number> } {
  const calls = new Map<string, number>();
  const state: Record<string, unknown> = {};
  const ctx: unknown = new Proxy(state, {
    get(target, key) {
      if (typeof key === 'symbol') return undefined;
      if (key in target) return target[key];
      return () => {
        calls.set(key, (calls.get(key) ?? 0) + 1);
        return ctx;
      };
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  });
  return { ctx: ctx as CanvasRenderingContext2D, calls };
}

/** A layer that paints on fakes, with a record of every canvas it asked for and how often it was resized. */
interface FakeMap {
  readonly width: number;
  readonly height: number;
  /** How many times the layer wrote a size to the canvas after making it. */
  writes: number;
  calls: Map<string, number>;
}

function fakeLayer(): { layer: NightLayer; made: FakeMap[] } {
  const made: FakeMap[] = [];
  const layer = new NightLayer((w, h) => {
    const { ctx, calls } = recorder();
    let width = w;
    let height = h;
    const fake: FakeMap = {
      get width() {
        return width;
      },
      get height() {
        return height;
      },
      writes: 0,
      calls,
    };
    const canvas = {
      get width() {
        return width;
      },
      set width(v: number) {
        width = v;
        fake.writes++;
      },
      get height() {
        return height;
      },
      set height(v: number) {
        height = v;
        fake.writes++;
      },
    };
    made.push(fake);
    return [canvas as unknown as HTMLCanvasElement, ctx];
  });
  return { layer, made };
}

/** A canvas that keeps the state `save` and `restore` are about, started off in an odd one, so that a leak can be seen. */
function statefulCtx(): { ctx: CanvasRenderingContext2D; state: () => Record<string, unknown> } {
  const props: Record<string, unknown> = { globalAlpha: 0.5, globalCompositeOperation: 'multiply', imageSmoothingEnabled: false, fillStyle: '#123456' };
  const stack: Record<string, unknown>[] = [];
  const ctx: unknown = new Proxy(props, {
    get(target, key) {
      if (typeof key === 'symbol') return undefined;
      if (key === 'save') return () => void stack.push({ ...target });
      if (key === 'restore') return () => void Object.assign(target, stack.pop() ?? {});
      if (key in target) return target[key];
      return () => ctx;
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  });
  return { ctx: ctx as CanvasRenderingContext2D, state: () => ({ ...props }) };
}

const projectile = (kind: Projectile['kind'], x: number, y: number, age = 0): Projectile => ({
  id: 1,
  kind,
  owner: 0,
  x,
  y,
  vx: 0,
  vy: 0,
  px: x,
  py: y,
  angle: 0,
  life: 1,
  age,
  damage: 1,
  radius: 2,
  target: -1,
  hint: 0,
  slot: 'front',
});

function newRace(seed = 5): Race {
  const champ = season({ seed });
  return createRace(champ, buildTrack(champ), { mystery: true, hazards: true });
}

/** One view of one frame, with the camera on (x, y). */
function frameAt(race: Race, x: number, y: number, over: Partial<NightFrame> = {}): NightFrame {
  const scale = 0.8;
  const w = 1280;
  const h = 720;
  return {
    race,
    fx: new Effects(),
    view: { x0: x - w / 2 / scale, y0: y - h / 2 / scale, x1: x + w / 2 / scale, y1: y + h / 2 / scale },
    camX: x,
    camY: y,
    scale,
    w,
    h,
    shakeX: 0,
    shakeY: 0,
    alpha: 1,
    time: 0,
    ...over,
  };
}

const onGrid = (race: Race, over: Partial<NightFrame> = {}): NightFrame => {
  const car = race.humans[0]!.car;
  return frameAt(race, car.x, car.y, over);
};

const lightsOf = (layer: NightLayer, kind: number) => layer.lights.slice(0, layer.count).filter((l) => l.kind === kind);

describe('the lights of a night race', () => {
  it('give every car on the grid a headlight and a glow, and nothing for a view where there is no car or lamp or anything to light', () => {
    const race = newRace();
    const { layer } = fakeLayer();
    layer.collect(onGrid(race));
    expect(lightsOf(layer, CONE)).toHaveLength(race.cars.length);
    expect(lightsOf(layer, GLOW).length).toBeGreaterThanOrEqual(race.cars.length);
    layer.collect(frameAt(race, 1e7, 1e7));
    expect(layer.count).toBe(0);
  });

  it('reach further ahead for the people than for the computer, and further the faster the car goes', () => {
    const race = newRace();
    const { layer } = fakeLayer();
    const person = race.humans[0]!.car;
    const rival = race.cars.find((c) => !c.human)!;
    const reach = (): number[] => {
      layer.collect(onGrid(race));
      const cones = lightsOf(layer, CONE);
      return [cones[race.cars.indexOf(person)]!.len, cones[race.cars.indexOf(rival)]!.len];
    };
    person.speed = 300;
    rival.speed = 300;
    const [people, computer] = reach();
    expect(people).toBeGreaterThan(computer!);
    person.speed = 650;
    expect(reach()[0]).toBeGreaterThan(people!);
  });

  it('go out with a car that is wrecked, which burns with an orange glow instead', () => {
    const race = newRace();
    const { layer } = fakeLayer();
    layer.collect(onGrid(race));
    const before = lightsOf(layer, CONE).length;
    race.cars[2]!.state = 'wrecked';
    layer.collect(onGrid(race));
    expect(lightsOf(layer, CONE)).toHaveLength(before - 1);
    expect(lightsOf(layer, TINT).some((l) => l.color === '#ff8a2a')).toBe(true);
  });

  it('show a pickup in its own colour while it is there, and not once somebody has taken it', () => {
    const race = newRace();
    const crate = race.pickups.find((p) => p.kind === 'mystery')!;
    const { layer } = fakeLayer();
    const glows = (): number => {
      layer.collect(frameAt(race, crate.x, crate.y));
      return lightsOf(layer, TINT).filter((l) => l.color === pickupColor('mystery')).length;
    };
    expect(glows()).toBeGreaterThanOrEqual(1);
    const lit = glows();
    crate.active = false;
    expect(glows()).toBe(lit - 1);
  });

  it('never come to more than the view can hold, and a crowd of shots and flames never puts out a headlight', () => {
    const race = newRace();
    const car = race.humans[0]!.car;
    const { layer } = fakeLayer();
    for (let i = 0; i < 600; i++) race.projectiles.push(projectile(i % 2 ? 'missile' : 'bullet', car.x + (i % 50) * 9, car.y + (i % 30) * 9));
    const fx = new Effects();
    for (let i = 0; i < 40; i++) fx.handle({ type: 'explosion', x: car.x + i * 7, y: car.y, radius: 120 });
    expect(layer.collect(onGrid(race, { fx }))).toBe(MAX_LIGHTS);
    // The cars come first.
    expect(lightsOf(layer, CONE)).toHaveLength(race.cars.length);
  });

  it('light an armed mine with a red blink, a bomb that blinks from the start, a mine that is still arming without one, and an explosion with its fire', () => {
    const race = newRace();
    const car = race.humans[0]!.car;
    const { layer } = fakeLayer();
    const count = (over: Partial<NightFrame> = {}): number => layer.collect(onGrid(race, over));
    const quiet = count();
    // The blink is on when the clock of the view is at zero, and off a moment later.
    race.projectiles.push(projectile('mine', car.x, car.y, MINE_ARM + 1));
    expect(count()).toBe(quiet + 2);
    expect(count({ time: 0.3 })).toBe(quiet + 1);
    race.projectiles.length = 0;
    race.projectiles.push(projectile('mine', car.x, car.y, 0));
    expect(count()).toBe(quiet + 1);
    race.projectiles.length = 0;
    race.projectiles.push(projectile('bomb', car.x, car.y, 0));
    expect(count()).toBe(quiet + 2);
    expect(lightsOf(layer, TINT).some((l) => l.color === '#ff3b30')).toBe(true);
    race.projectiles.length = 0;
    const fx = new Effects();
    fx.handle({ type: 'explosion', x: car.x, y: car.y, radius: 120 });
    expect(count({ fx })).toBeGreaterThan(quiet + 3);
  });

  it('put a light where it is on the screen, which is where the world is drawn: the camera, the scale and the shake all count', () => {
    const race = newRace();
    const crate = race.pickups.find((p) => p.kind === 'mystery')!;
    const { layer } = fakeLayer();
    const lit = (camX: number, camY: number): boolean => {
      layer.collect(frameAt(race, camX, camY, { scale: 0.5, w: 1000, h: 600, shakeX: 7, shakeY: -5 }));
      const x = 1000 / 2 + 7 + (crate.x - camX) * 0.5;
      const y = 600 / 2 - 5 + (crate.y - camY) * 0.5;
      return lightsOf(layer, TINT).some((l) => l.color === pickupColor('mystery') && Math.abs(l.x - x) < 1e-6 && Math.abs(l.y - y) < 1e-6);
    };
    expect(lit(crate.x - 300, crate.y + 100)).toBe(true);
    expect(lit(crate.x + 120, crate.y - 40)).toBe(true);
  });
});

describe('the street lamps', () => {
  const tracks = THEME_ORDER.flatMap((theme) => [3, 8, 21].map((seed) => generateTrack({ seed: seed * 7919, theme })));

  it('stand all the way round the track, one side and then the other, outside the road', () => {
    const where = new TrackLocation();
    for (const track of tracks) {
      const lamps = lampPositions(track);
      expect(lamps.length / 2, track.name).toBeGreaterThanOrEqual(Math.floor(track.length / LAMP_SPACING) - 1);
      expect(lamps.length % 2).toBe(0);
      for (let i = 0; i < lamps.length; i += 2) {
        track.locate(lamps[i]!, lamps[i + 1]!, -1, where);
        // On the inside of a tight bend the nearest road is a little nearer than the one the lamp was set beside.
        expect(where.dist, `${track.name} lamp ${i / 2}`).toBeGreaterThan(where.hw * 0.9);
      }
    }
  });

  it('stand on one side of the road and then the other, the same way out from it', () => {
    const pt = new TrackPoint();
    for (const track of tracks) {
      const lamps = lampPositions(track);
      for (let i = 0; i < lamps.length / 2; i++) {
        track.pointAt(LAMP_SPACING / 2 + i * LAMP_SPACING, pt);
        const lateral = (lamps[2 * i]! - pt.x) * pt.nx + (lamps[2 * i + 1]! - pt.y) * pt.ny;
        expect(Math.sign(lateral), `${track.name} lamp ${i}`).toBe(i % 2 === 0 ? 1 : -1);
        expect(Math.abs(lateral), `${track.name} lamp ${i}`).toBeCloseTo(pt.hw + LAMP_SETBACK, 6);
      }
    }
  });

  it('are the same every time for a track', () => {
    expect(lampPositions(tracks[0]!)).toEqual(lampPositions(tracks[0]!));
  });
});

describe('painting the night', () => {
  it('makes the picture of the light a fraction of the size of the view, cuts the lights out of it, and puts the dark over the view once', () => {
    const race = newRace();
    const { layer, made } = fakeLayer();
    const { ctx, calls } = recorder();
    layer.draw(ctx, onGrid(race));
    // The light is painted at 0.4 of the view, and so is the picture of the coloured glows; the rest are the moulds of the lights.
    const maps = made.filter((m) => m.width === 512 && m.height === 288);
    expect(maps).toHaveLength(2);
    const [light, glows] = maps;
    expect(light!.calls.get('fillRect')).toBe(1);
    expect(light!.calls.get('drawImage') ?? 0).toBeGreaterThanOrEqual(race.cars.length * 2);
    expect(glows!.calls.get('drawImage') ?? 0).toBeGreaterThan(0);
    // On the view itself: the dark and the glows, each once, and nothing that moves the view or leaves its state changed.
    expect(calls.get('drawImage')).toBe(2);
    expect(calls.get('save')).toBe(calls.get('restore'));
    for (const move of ['setTransform', 'translate', 'rotate', 'scale', 'clip']) expect(calls.get(move) ?? 0, move).toBe(0);
  });

  it('goes without the coloured glows when frames are late, which is where the cost is', () => {
    const race = newRace();
    const { layer, made } = fakeLayer();
    const { ctx, calls } = recorder();
    layer.draw(ctx, onGrid(race, { lean: true }));
    expect(made.filter((m) => m.width === 512 && m.height === 288)).toHaveLength(1);
    expect(calls.get('drawImage')).toBe(1);
  });

  it('follows the size of the view, and a wide view is not given a picture wider than the limit', () => {
    const race = newRace();
    const { layer, made } = fakeLayer();
    const { ctx } = recorder();
    layer.draw(ctx, onGrid(race, { w: 640, h: 360 }));
    expect(made.some((m) => m.width === 256 && m.height === 144)).toBe(true);
    layer.draw(ctx, onGrid(race, { w: 3840, h: 2160 }));
    const widest = Math.max(...made.map((m) => m.width));
    expect(widest).toBeLessThanOrEqual(960);
    expect(made.some((m) => m.width === 960 && m.height === 540)).toBe(true);
  });

  it('leaves the canvas it paints on as it found it, in full and in a hurry: the blend, the transparency and the smoothing', () => {
    const race = newRace();
    for (const lean of [false, true]) {
      const { layer } = fakeLayer();
      const { ctx, state } = statefulCtx();
      const before = state();
      layer.draw(ctx, onGrid(race, { lean }));
      expect(state(), lean ? 'in a hurry' : 'in full').toEqual(before);
    }
  });

  it('does not make the picture of the light again for views that differ by a pixel, as the cells of a split screen can', () => {
    const race = newRace();
    const { layer, made } = fakeLayer();
    const { ctx } = recorder();
    const sizes = [
      [682, 384],
      [683, 385],
    ] as const;
    // Each size once: the canvases may grow to hold the bigger of them.
    for (const [w, h] of sizes) layer.draw(ctx, onGrid(race, { w, h }));
    const writes = (): number => made.reduce((n, m) => n + m.writes, 0);
    const settled = writes();
    for (let i = 0; i < 8; i++) {
      const [w, h] = sizes[i % 2]!;
      layer.draw(ctx, onGrid(race, { w, h }));
    }
    expect(writes()).toBe(settled);
  });

  it('keeps the dark dark enough to be night and light enough to drive in', () => {
    expect(NIGHT_DARKNESS).toBeGreaterThan(0.5);
    expect(NIGHT_DARKNESS).toBeLessThan(0.85);
  });
});

describe('the bright particles', () => {
  it('are the flashes and the fire of an explosion, near the view and not far from it', () => {
    const fx = new Effects();
    fx.handle({ type: 'explosion', x: 500, y: 500, radius: 110 });
    const seen: { x: number; y: number; radius: number; brightness: number; color: string }[] = [];
    fx.eachGlow({ x0: 0, y0: 0, x1: 1000, y1: 1000 }, (x, y, radius, brightness, color) => seen.push({ x, y, radius, brightness, color }));
    expect(seen.length).toBeGreaterThan(3);
    for (const g of seen) {
      expect(g.radius).toBeGreaterThan(0);
      expect(g.brightness).toBeGreaterThan(0);
      expect(g.brightness).toBeLessThanOrEqual(1);
      expect(g.color.length).toBeGreaterThan(3);
    }
    let far = 0;
    fx.eachGlow({ x0: 5000, y0: 5000, x1: 6000, y1: 6000 }, () => far++);
    expect(far).toBe(0);
  });
});

describe('the night in the settings and the address', () => {
  it('is off to begin with, kept when it is on, and off again for anything that is not a yes or a no', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
    expect(DEFAULT_SETTINGS.night).toBe(false);
    expect(loadSettings().night).toBe(false);
    for (const [stored, expected] of [[true, true], [false, false], ['yes', false], [1, false], [null, false]] as const) {
      data.set('turbo-mayhem-settings', JSON.stringify({ night: stored }));
      expect(loadSettings().night, String(stored)).toBe(expected);
    }
    // Settings saved before there was a night mode have none to read, and are as they were.
    data.set('turbo-mayhem-settings', JSON.stringify({ sound: false }));
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, sound: false });
  });

  it('has a kill switch, which ?safe throws as well', () => {
    expect(resolveFeatures('').night).toBe(true);
    expect(resolveFeatures('?night').night).toBe(true);
    expect(resolveFeatures('?off=night').night).toBe(false);
    expect(resolveFeatures('?safe').night).toBe(false);
  });
});
