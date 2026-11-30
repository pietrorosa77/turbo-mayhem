import { describe, expect, it } from 'vitest';
import { Haptics, pulseForShake, type HapticsSource, type RumblePad } from '../src/core/haptics';

interface Played {
  type: string;
  params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number };
}

/** Four pads (numbered 0 to 3) that each remember what they were asked to do, and a clock the test moves by hand. */
function setup(opts: { pads?: (number | null)[]; enabled?: boolean; reject?: boolean; throws?: boolean; noActuator?: boolean } = {}) {
  const logs: Played[][] = [[], [], [], []];
  const pads: RumblePad[] = logs.map((log) =>
    opts.noActuator
      ? {}
      : {
          vibrationActuator: {
            playEffect: (type, params) => {
              if (opts.throws) throw new Error('unplugged');
              log.push({ type, params });
              return opts.reject ? Promise.reject(new Error('busy')) : Promise.resolve('complete');
            },
          },
        },
  );
  const clock = { now: 0 };
  const source: HapticsSource = {
    // Player 0 has pad 0, player 1 plays on the keyboard, player 2 has pad 3.
    pads: () => opts.pads ?? [0, null, 3, null],
    read: () => pads,
    enabled: () => opts.enabled ?? true,
    now: () => clock.now,
  };
  return { haptics: new Haptics(source), logs, clock };
}

describe('how a shake feels in the hands', () => {
  it('is nothing for the tiny shakes a flame makes, and grows with the blow up to a limit', () => {
    expect(pulseForShake(0)).toBeNull();
    expect(pulseForShake(0.5)).toBeNull();
    expect(pulseForShake(Number.NaN)).toBeNull();
    const knock = pulseForShake(2.5)!;
    const wreck = pulseForShake(9)!;
    expect(knock.strong).toBeLessThan(wreck.strong);
    expect(knock.weak).toBeLessThan(wreck.weak);
    expect(knock.ms).toBeLessThan(wreck.ms);
    // Past the biggest blast nothing gets stronger, and nothing goes over what a pad accepts.
    const huge = pulseForShake(14)!;
    expect(huge).toEqual(wreck);
    for (const p of [knock, wreck, huge]) {
      expect(p.strong).toBeLessThanOrEqual(1);
      expect(p.weak).toBeLessThanOrEqual(1);
      expect(p.ms).toBeGreaterThan(0);
    }
  });
});

describe('game pad rumble', () => {
  it('rumbles the pad of the player who was hit, and nobody else', () => {
    const { haptics, logs } = setup();
    haptics.shake(2, 5);
    expect(logs.map((log) => log.length)).toEqual([0, 0, 0, 1]);
    const played = logs[3]![0]!;
    expect(played.type).toBe('dual-rumble');
    expect(played.params.startDelay).toBe(0);
    expect(played.params.duration).toBeGreaterThan(0);
    expect(played.params.strongMagnitude).toBeGreaterThan(0);
  });

  it('does nothing for a player on the keyboard, when it is switched off, or for a shake too small to feel', () => {
    const keyboard = setup();
    keyboard.haptics.shake(1, 9);
    keyboard.haptics.shake(3, 9);
    expect(keyboard.logs.flat()).toHaveLength(0);
    const off = setup({ enabled: false });
    off.haptics.shake(0, 9);
    expect(off.logs.flat()).toHaveLength(0);
    const tiny = setup();
    tiny.haptics.shake(0, 0.5);
    expect(tiny.logs.flat()).toHaveLength(0);
  });

  it('copes with a pad that cannot vibrate, or that fails or has gone', () => {
    const none = setup({ noActuator: true });
    expect(() => none.haptics.shake(0, 9)).not.toThrow();
    const gone = setup({ throws: true });
    expect(() => gone.haptics.shake(0, 9)).not.toThrow();
    const rejects = setup({ reject: true });
    expect(() => rejects.haptics.shake(0, 9)).not.toThrow();
    expect(rejects.logs[0]).toHaveLength(1);
  });

  it('lets a light knock wait for a heavy blow to finish, but a heavier blow cuts a light one short', () => {
    const { haptics, logs, clock } = setup();
    haptics.shake(0, 9);
    const heavyMs = logs[0]![0]!.params.duration;
    clock.now = heavyMs / 2;
    haptics.shake(0, 2);
    expect(logs[0]).toHaveLength(1);
    // Once the heavy effect is over the next one plays.
    clock.now = heavyMs + 1;
    haptics.shake(0, 2);
    expect(logs[0]).toHaveLength(2);
    const knockMs = logs[0]![1]!.params.duration;
    clock.now += knockMs / 2;
    haptics.shake(0, 9);
    expect(logs[0]).toHaveLength(3);
  });

  it('keeps each pad on its own clock', () => {
    const { haptics, logs } = setup();
    haptics.shake(0, 9);
    haptics.shake(2, 9);
    expect(logs.map((log) => log.length)).toEqual([1, 0, 0, 1]);
  });
});
