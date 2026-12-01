import { describe, expect, it } from 'vitest';
import { resolveFeatures } from '../src/core/features';
import { ALL_TERRAIN_TIME, CAR_MODELS, CAR_MODEL_ORDER, ICE_GRIP, JUMP_TIME, SHIELD_TIME } from '../src/game/data';
import { GUIDE_ENTRIES, GUIDE_FEATURE, GUIDE_OF_PAD, GUIDE_OF_PICKUP, TRACK_GUIDE, guideEntry, trackGuide, type GuideId } from '../src/game/guide';
import { BOOST_TIME, type Pad } from '../src/game/pads';
import { CASH_CRATES, MYSTERY_CASH, MYSTERY_REPAIR_SHARE, MYSTERY_RESPAWN, MYSTERY_TURBO_TIME, PLASMA_WRECK_TIME, TIRES_RESPAWN, WRECK_TIME } from '../src/game/race';
import { BOMB_FUSE, MINE_ARM, MINE_LIFE, MINE_OWNER_SAFE, OIL_IMMUNITY, OIL_LIFE } from '../src/game/weapons';
import { drawPad } from '../src/render/padArt';
import { drawBombArt, drawMineArt, drawOilArt, drawPickupArt } from '../src/render/roadArt';

const text = (id: GuideId): string => guideEntry(id).text;

describe('the track guide', () => {
  it('has a place for every pickup and every pad, and for what the cars leave behind', () => {
    const ids = new Set(GUIDE_ENTRIES.map((e) => e.id));
    for (const id of [...Object.values(GUIDE_OF_PICKUP), ...Object.values(GUIDE_OF_PAD), 'mine', 'oil', 'bomb', 'wreck'] as GuideId[]) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  it('names every thing once, with a name and a text', () => {
    expect(new Set(GUIDE_ENTRIES.map((e) => e.id)).size).toBe(GUIDE_ENTRIES.length);
    expect(new Set(GUIDE_ENTRIES.map((e) => e.name)).size).toBe(GUIDE_ENTRIES.length);
    for (const group of TRACK_GUIDE) {
      expect(group.entries.length, group.title).toBeGreaterThan(0);
      expect(group.intro.length, group.title).toBeGreaterThan(10);
    }
    for (const entry of GUIDE_ENTRIES) {
      expect(entry.name.length, entry.id).toBeGreaterThan(2);
      expect(entry.text.length, entry.id).toBeGreaterThan(40);
      expect(entry.text, entry.id).not.toMatch(/undefined|NaN|\[object|\$\{/);
    }
  });

  it('says what the rules say: the numbers in the texts are the game’s own', () => {
    for (const amount of CASH_CRATES) expect(text('cash')).toContain(`$${amount}`);
    expect(text('tires')).toContain(`${ALL_TERRAIN_TIME} seconds`);
    expect(text('tires')).toContain(`${TIRES_RESPAWN} seconds`);
    expect(text('boost')).toContain(`${BOOST_TIME} seconds`);
    expect(text('ramp')).toContain(`${JUMP_TIME} seconds`);
    for (const seconds of [MINE_ARM, MINE_OWNER_SAFE, MINE_LIFE]) expect(text('mine')).toContain(`${seconds} seconds`);
    for (const seconds of [OIL_LIFE, OIL_IMMUNITY]) expect(text('oil')).toContain(`${seconds} seconds`);
    expect(text('bomb')).toContain(`${BOMB_FUSE} seconds`);
    expect(text('wreck')).toContain(`${WRECK_TIME} seconds`);
    expect(text('wreck')).toContain(`${PLASMA_WRECK_TIME} after a plasma hit`);
    expect(text('mystery')).toContain(`${MYSTERY_TURBO_TIME} seconds`);
    expect(text('mystery')).toContain(`${SHIELD_TIME} seconds`);
    expect(text('mystery')).toContain(`${MYSTERY_RESPAWN} seconds`);
    expect(text('mystery')).toContain(`${Math.round(MYSTERY_REPAIR_SHARE * 100)}%`);
    for (const amount of MYSTERY_CASH) expect(text('mystery')).toContain(`$${amount}`);
    expect(text('ice')).toContain(`${Math.round(ICE_GRIP * 100)}%`);
  });

  it('names the cars that hardly mind mud, the same as for rough ground', () => {
    for (const id of CAR_MODEL_ORDER) {
      expect(text('mud').includes(CAR_MODELS[id].name), id).toBe(CAR_MODELS[id].offroad <= 0.6);
    }
  });

  it('leaves out what a switched-off feature takes off the road, and a group that is left empty', () => {
    const ids = (search: string): GuideId[] => trackGuide(resolveFeatures(search)).flatMap((g) => g.entries.map((e) => e.id));
    expect(trackGuide(resolveFeatures(''))).toEqual(TRACK_GUIDE);
    expect(ids('?off=mystery')).not.toContain('mystery');
    expect(ids('?off=mystery')).toContain('mud');
    expect(ids('?off=hazards')).not.toContain('mud');
    expect(ids('?off=hazards')).not.toContain('ice');
    expect(ids('?off=hazards')).toContain('mystery');
    expect(trackGuide(resolveFeatures('?off=hazards')).map((g) => g.title)).not.toContain('PATCHES ON THE ROAD');
    expect(ids('?safe')).toEqual(GUIDE_ENTRIES.map((e) => e.id).filter((id) => !(id in GUIDE_FEATURE)));
  });

  it('names the cars that cope with rough ground, and only them', () => {
    const copes = CAR_MODEL_ORDER.filter((id) => CAR_MODELS[id].offroad <= 0.6).map((id) => CAR_MODELS[id].name);
    expect(copes.length).toBeGreaterThan(0);
    for (const name of copes) expect(text('rough')).toContain(name);
    for (const id of CAR_MODEL_ORDER) {
      if (CAR_MODELS[id].offroad > 0.6) expect(text('rough'), id).not.toContain(CAR_MODELS[id].name);
    }
  });
});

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

const PAINTS = ['fill', 'stroke', 'fillRect', 'fillText', 'strokeRect'];

describe('the painters of what lies on the road', () => {
  const pad = (kind: Pad['kind']): Pad => ({ kind, x: 40, y: -20, angle: 0.4, s: 0, halfLength: 54, halfWidth: 50 });
  const painters: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
    'cash crate': (ctx) => drawPickupArt(ctx, 'cash', 1.2, 1),
    'ammo crate': (ctx) => drawPickupArt(ctx, 'ammo', 1.2, -1),
    repair: (ctx) => drawPickupArt(ctx, 'repair', 1.2, 0),
    tires: (ctx) => drawPickupArt(ctx, 'tires', 1.2, 2),
    'mystery crate': (ctx) => drawPickupArt(ctx, 'mystery', 1.2, 1),
    'a mine that is arming': (ctx) => drawMineArt(ctx, { x: 5, y: 6, age: MINE_ARM / 2 }, 3),
    'a mine that is armed': (ctx) => drawMineArt(ctx, { x: 5, y: 6, age: MINE_ARM * 3 }, 3),
    bomb: (ctx) => drawBombArt(ctx, { x: -3, y: 9, age: 0.8 }),
    oil: (ctx) => drawOilArt(ctx, { x: 10, y: 10, age: 0.1, life: 2, radius: 58, id: 4 }),
    'boost strip': (ctx) => drawPad(ctx, pad('boost'), 2),
    ramp: (ctx) => drawPad(ctx, pad('ramp'), 2),
    'a patch of mud': (ctx) => drawPad(ctx, pad('mud'), 2),
    'a patch of ice': (ctx) => drawPad(ctx, pad('ice'), 2),
  };

  for (const [name, paint] of Object.entries(painters)) {
    it(`paint ${name} and leave the canvas as they found it`, () => {
      const { ctx, calls } = recorder();
      paint(ctx);
      expect(PAINTS.some((call) => (calls.get(call) ?? 0) > 0), 'it draws something').toBe(true);
      expect(calls.get('save') ?? 0, 'every save is restored').toBe(calls.get('restore') ?? 0);
    });
  }
});
