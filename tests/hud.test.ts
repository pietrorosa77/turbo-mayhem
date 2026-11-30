import { describe, expect, it } from 'vitest';
import { buildTrack, createRace } from '../src/game/championship';
import { FIELD_SIZE, JUMP_TIME } from '../src/game/data';
import { createPractice, createSingleRace } from '../src/game/modes';
import type { Race } from '../src/game/race';
import { drawHud, hudScale, type HudState } from '../src/render/hud';
import { drawEquipmentIcon } from '../src/render/sprites';
import type { TrackView } from '../src/render/trackView';
import { season } from './helpers/champ';

/** A canvas context that draws nothing and remembers the text and the rounded rectangles (the panels) it was asked for. */
function fakeCtx(): { ctx: CanvasRenderingContext2D; texts: string[]; panels: number[][]; calls: Record<string, number> } {
  const texts: string[] = [];
  const panels: number[][] = [];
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
          if (prop === 'roundRect') panels.push(args as number[]);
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
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, panels, calls };
}

const KEYS = { accel: '↑', brake: '↓', steer: '← →', front: 'Z', rear: 'X', mine: 'C', nitro: 'SPACE', jump: 'B', reset: 'R' };

function stateOf(race: Race, hints = false): HudState {
  const car = race.humans[0]!.car;
  return {
    race,
    focus: car,
    outCar: null,
    humans: [car],
    trackView: null as never,
    feed: [],
    banner: null,
    mode: 'spare',
    tag: null,
    showHints: hints,
    skipHint: false,
    waiting: false,
    wrongWay: false,
    stuckHint: false,
    autoBrake: false,
    keys: KEYS,
    time: 1,
  };
}

function raceWith(boot: { nitro?: number; jumps?: number }): Race {
  const champ = season({ seed: 5 });
  champ.players[0]!.nitro = boot.nitro ?? 0;
  champ.players[0]!.jumps = boot.jumps ?? 0;
  return createRace(champ, buildTrack(champ));
}

const hud = (race: Race, hints = false): ReturnType<typeof fakeCtx> => {
  const out = fakeCtx();
  drawHud(out.ctx, 1280, 720, stateOf(race, hints));
  return out;
};

describe('the position panel', () => {
  it('counts the cars that really are on the grid', () => {
    expect(hud(raceWith({})).texts).toContain(`/${FIELD_SIZE}`);
    const { champ, rules } = createSingleRace({ players: [{ name: 'T', modelId: 'rally', color: '#1d6fe5' }], difficulty: 'normal', laps: 0, theme: 'meadow', budget: 0, cars: 4, seed: 2 });
    const small = createRace(champ, buildTrack(champ, 0, rules.theme), { rules });
    const texts = hud(small).texts;
    expect(texts).toContain('/4');
    expect(texts).not.toContain(`/${FIELD_SIZE}`);
  });
});

describe('the HUD of a race where wrecks stay out', () => {
  const outRace = (wrecks: 'respawn' | 'out') => {
    const { champ, rules } = createSingleRace({ players: [{ name: 'T', modelId: 'rally', color: '#1d6fe5' }], difficulty: 'normal', laps: 0, theme: 'meadow', budget: 0, cars: 5, wrecks, seed: 2 });
    return createRace(champ, buildTrack(champ, 0, rules.theme), { rules });
  };

  it('counts the cars that are left instead of the best lap, and only where wrecks stay out', () => {
    const race = outRace('out');
    expect(hud(race).texts).toContain('5 ALIVE');
    race.wreck(race.cars[3]!, -1);
    race.wreck(race.cars[4]!, -1);
    const texts = hud(race).texts;
    expect(texts).toContain('3 ALIVE');
    expect(texts.some((t) => t.startsWith('BEST'))).toBe(false);
    const usual = hud(outRace('respawn')).texts;
    expect(usual.some((t) => t.startsWith('BEST'))).toBe(true);
    expect(usual.some((t) => t.endsWith('ALIVE'))).toBe(false);
  });

  it('marks the cars that are out on the standings', () => {
    const race = outRace('out');
    // The standings are drawn beside the minimap, in the view of a single player.
    const solo = (): string[] => {
      const out = fakeCtx();
      const trackView = { minimapArt: () => null, outline: {} } as unknown as TrackView;
      drawHud(out.ctx, 1280, 720, { ...stateOf(race), mode: 'solo', trackView });
      return out.texts;
    };
    expect(solo()).not.toContain('OUT');
    race.wreck(race.cars[2]!, -1);
    expect(solo()).toContain('OUT');
  });

  it('shows a player who is out where they finished and who they are watching, without their own gauges', () => {
    const race = outRace('out');
    const mine = race.humans[0]!.car;
    const watched = race.cars[1]!;
    race.wreck(mine, 1);
    const driving = hud(race, true).texts;
    expect(driving).toContain('KM/H');
    const out = fakeCtx();
    drawHud(out.ctx, 1280, 720, { ...stateOf(race, true), focus: watched, outCar: mine });
    expect(out.texts).toContain('OUT');
    expect(out.texts).not.toContain('POS');
    expect(out.texts).toContain('WATCHING');
    expect(out.texts).toContain(watched.name);
    // Where the player ended is the big number, not where the car on screen is.
    expect(out.texts).toContain(String(mine.position));
    // No speedometer, weapons or hints of a car they no longer have.
    expect(out.texts).not.toContain('KM/H');
    expect(out.texts.some((t) => /FRONT|REAR|DROP/.test(t))).toBe(false);
    expect(out.texts.some((t) => t.includes('OUT  -  WATCHING'))).toBe(true);
  });
});

describe('the turbo jump on the HUD', () => {
  it('has a gauge for those who brought turbo jumps, with how many are left, and a hint for the key', () => {
    const race = raceWith({ jumps: 3 });
    const { texts } = hud(race, true);
    expect(texts).toContain('TURBO JUMP');
    expect(texts).toContain('3');
    expect(texts).toContain('B');
    expect(texts).toContain('B JUMP');
    race.humans[0]!.car.jumps = 0;
    const empty = hud(race);
    // The gauge stays, so the HUD does not shift when the last charge goes.
    expect(empty.texts).toContain('TURBO JUMP');
    expect(empty.texts).toContain('0');
  });

  it('is left out for those who have none, and for the nitro alone when there is none of that', () => {
    const none = hud(raceWith({}), true);
    expect(none.texts.some((t) => /JUMP|NITRO/.test(t))).toBe(false);
    const nitroOnly = hud(raceWith({ nitro: 2 }), true);
    expect(nitroOnly.texts).toContain('NITRO');
    expect(nitroOnly.texts.some((t) => /JUMP/.test(t))).toBe(false);
  });

  it('sits next to the nitro gauge without covering it, or takes its place when there is no nitro', () => {
    const both = hud(raceWith({ nitro: 2, jumps: 2 }));
    const alone = hud(raceWith({ jumps: 2 }));
    const bare = hud(raceWith({}));
    // The panels the specials add are the 96-wide ones, to the left of the three weapon panels.
    const k = hudScale(1280, 720);
    const wide = (out: ReturnType<typeof fakeCtx>): number[][] => out.panels.filter((p) => Math.abs(p[2]! - 96 * k) < 0.01 && Math.abs(p[3]! - 88 * k) < 0.01);
    expect(wide(bare)).toHaveLength(0);
    const pair = wide(both).sort((a, b) => a[0]! - b[0]!);
    expect(pair).toHaveLength(2);
    expect(pair[0]![0]! + pair[0]![2]!).toBeLessThan(pair[1]![0]!);
    const single = wide(alone);
    expect(single).toHaveLength(1);
    // With no nitro the jump gauge stands where the nitro gauge would have.
    expect(single[0]![0]).toBeCloseTo(pair[1]![0]!, 5);
  });

  it('says so while the car is in the air, and counts the jumps in practice as unlimited', () => {
    const race = raceWith({ jumps: 2 });
    const car = race.humans[0]!.car;
    car.air = JUMP_TIME / 2;
    expect(hud(race).texts).toContain('AIRBORNE');
    car.air = 0;
    expect(hud(race).texts).not.toContain('AIRBORNE');

    const { champ, rules } = createPractice({ players: [{ name: 'T', modelId: 'rally', color: '#1d6fe5' }], theme: 'meadow', targets: 3, fightBack: false, seed: 2 });
    const practice = createRace(champ, buildTrack(champ, 0, rules.theme), { rules });
    const texts = hud(practice).texts;
    expect(texts.filter((t) => t === '∞')).toHaveLength(2);
    expect(texts).toContain('TURBO JUMP');
  });

  it('has an icon of its own', () => {
    const { ctx, calls } = fakeCtx();
    drawEquipmentIcon(ctx, 'jump', 20, 20, 24);
    expect(calls.ellipse).toBe(1);
    expect(calls.stroke).toBeGreaterThan(0);
    const bolt = fakeCtx();
    drawEquipmentIcon(bolt.ctx, 'nitro', 20, 20, 24);
    expect(bolt.calls.ellipse).toBeUndefined();
  });
});
