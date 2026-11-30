import { describe, expect, it } from 'vitest';
import { assignPad, padName, PadInput, readPad, type PadLike } from '../src/core/gamepad';
import type { Action } from '../src/core/input';

/** Button numbers of the standard layout. */
const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, up: 12, down: 13, left: 14, right: 15 };

interface Make {
  index?: number;
  held?: number[];
  /** Analog values for buttons, such as the triggers. */
  values?: Record<number, number>;
  axes?: number[];
  mapping?: string;
  connected?: boolean;
}

function pad({ index = 0, held = [], values = {}, axes = [0, 0, 0, 0], mapping = 'standard', connected = true }: Make = {}): PadLike {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i), value: values[i] ?? (held.includes(i) ? 1 : 0) }));
  return { index, id: 'Test Pad (STANDARD GAMEPAD Vendor: 045e Product: 028e)', connected, mapping, axes, buttons };
}

/** A set of pads the test can change between frames. */
function rig(assigned: (number | null)[] = [null, null, null, null]) {
  let pads: (PadLike | null)[] = [];
  const input = new PadInput({ pads: () => assigned, read: () => pads });
  const presses: [Action, number][] = [];
  input.onPress((action, player) => presses.push([action, player]));
  return {
    input,
    presses,
    assigned,
    show: (...next: (PadLike | null)[]) => {
      pads = next;
    },
  };
}

describe('reading a pad', () => {
  it('uses the triggers as the pedals and the face buttons for the weapons', () => {
    const state = readPad(pad({ held: [B.x, B.b, B.back, B.start], values: { [B.rt]: 0.9 } }))!;
    expect([...state.held].sort()).toEqual(['accel', 'back', 'front', 'mine', 'pause', 'reset'].sort());
    const other = readPad(pad({ held: [B.y, B.a], values: { [B.lt]: 0.6 } }))!;
    expect([...other.held].sort()).toEqual(['brake', 'confirm', 'rear'].sort());
  });

  it('lights the nitro with the right bumper', () => {
    expect([...readPad(pad({ held: [B.rb] }))!.held]).toEqual(['nitro']);
    expect(readPad(pad({ held: [B.x] }))!.held.has('nitro')).toBe(false);
  });

  it('makes the turbo jump with the left bumper', () => {
    expect([...readPad(pad({ held: [B.lb] }))!.held]).toEqual(['jump']);
    expect([...readPad(pad({ held: [B.lb, B.rb] }))!.held].sort()).toEqual(['jump', 'nitro']);
    expect(readPad(pad({ held: [B.rb] }))!.held.has('jump')).toBe(false);
  });

  it('ignores a trigger that is only resting, and takes a light squeeze as a press', () => {
    expect(readPad(pad({ values: { [B.rt]: 0.1 } }))!.held.has('accel')).toBe(false);
    expect(readPad(pad({ values: { [B.rt]: 0.4 } }))!.held.has('accel')).toBe(true);
  });

  it('steers with the left stick, ignoring a stick that drifts a little, and with the d-pad', () => {
    expect(readPad(pad({ axes: [0.1, 0, 0, 0] }))!.steer).toBe(0);
    expect(readPad(pad({ axes: [-0.08, 0.1, 0, 0] }))!.steer).toBe(0);
    const half = readPad(pad({ axes: [0.58, 0, 0, 0] }))!.steer;
    expect(half).toBeGreaterThan(0.4);
    expect(half).toBeLessThan(0.6);
    expect(readPad(pad({ axes: [1, 0, 0, 0] }))!.steer).toBe(1);
    expect(readPad(pad({ axes: [-1, 0, 0, 0] }))!.steer).toBe(-1);
    expect(readPad(pad({ held: [B.left] }))!.steer).toBe(-1);
    expect(readPad(pad({ held: [B.right], axes: [-0.5, 0, 0, 0] }))!.steer).toBe(1);
  });

  it('moves around menus with the stick or the d-pad', () => {
    expect(readPad(pad({ axes: [0, -0.9, 0, 0] }))!.held.has('up')).toBe(true);
    expect(readPad(pad({ axes: [0, 0.9, 0, 0] }))!.held.has('down')).toBe(true);
    expect(readPad(pad({ axes: [0, 0.3, 0, 0] }))!.held.has('down')).toBe(false);
    expect(readPad(pad({ held: [B.up] }))!.held.has('up')).toBe(true);
    expect(readPad(pad({ held: [B.right] }))!.held.has('right')).toBe(true);
  });

  it('leaves out pads that are gone or do not have the standard layout', () => {
    expect(readPad(pad({ connected: false }))).toBeNull();
    expect(readPad(pad({ mapping: '' }))).toBeNull();
  });
});

describe('the pads of the players', () => {
  it('gives a pad to a player, taking it from whoever had it', () => {
    expect(assignPad([null, null, null, null], 1, 2)).toEqual([null, 2, null, null]);
    expect(assignPad([0, 1, null, null], 1, 0)).toEqual([null, 0, null, null]);
    expect(assignPad([0, 1, null, null], 0, null)).toEqual([null, 1, null, null]);
  });

  it('does not touch the list it was given', () => {
    const before = [0, null, null, null];
    assignPad(before, 1, 0);
    expect(before).toEqual([0, null, null, null]);
  });

  it('shortens what the browser calls a pad', () => {
    expect(padName('Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)')).toBe('Xbox 360 Controller');
    expect(padName('045e-028e-Xbox 360 Controller')).toBe('Xbox 360 Controller');
    expect(padName('')).toBe('Game pad');
    expect(padName('A'.repeat(80))).toHaveLength(34);
  });
});

describe('pad presses', () => {
  it('reports a button once, when it goes down, with the player the pad belongs to', () => {
    const r = rig([null, 0, null, null]);
    r.show(pad({ index: 0 }));
    r.input.poll(0);
    r.show(pad({ index: 0, held: [B.x] }));
    r.input.poll(16);
    r.input.poll(32);
    r.show(pad({ index: 0 }));
    r.input.poll(48);
    expect(r.presses).toEqual([['front', 1]]);
  });

  it('says -1 for a pad nobody has picked, so it can still work the menus', () => {
    const r = rig();
    r.show(pad({ index: 2 }));
    r.input.poll(0);
    r.show(pad({ index: 2, held: [B.a] }));
    r.input.poll(16);
    expect(r.presses).toEqual([['confirm', -1]]);
  });

  it('does not take what a pad shows when it first appears for a press', () => {
    const r = rig();
    r.show(pad({ held: [B.a, B.x] }));
    r.input.poll(0);
    r.input.poll(16);
    expect(r.presses).toEqual([]);
  });

  it('repeats a menu direction that is held, after a pause, but not a button', () => {
    const r = rig();
    r.show(pad());
    r.input.poll(0);
    r.show(pad({ held: [B.down, B.a] }));
    for (let t = 16; t <= 1000; t += 16) r.input.poll(t);
    const downs = r.presses.filter(([a]) => a === 'down').length;
    expect(downs).toBeGreaterThan(4);
    expect(downs).toBeLessThan(10);
    expect(r.presses.filter(([a]) => a === 'confirm')).toHaveLength(1);
  });

  it('waits before the first repeat, so a tap moves one step only', () => {
    const r = rig();
    r.show(pad());
    r.input.poll(0);
    r.show(pad({ held: [B.down] }));
    for (let t = 16; t <= 300; t += 16) r.input.poll(t);
    expect(r.presses.filter(([a]) => a === 'down')).toHaveLength(1);
  });

  it('hands the next button to whoever is waiting for a pad, and the game does not see it', () => {
    const r = rig();
    r.show(pad({ index: 0 }), pad({ index: 1 }));
    r.input.poll(0);
    const picked: number[] = [];
    r.input.capture((index) => picked.push(index));
    r.show(pad({ index: 0 }), pad({ index: 1, held: [B.a] }));
    r.input.poll(16);
    r.show(pad({ index: 0, held: [B.x] }), pad({ index: 1, held: [B.a] }));
    r.input.poll(32);
    expect(picked).toEqual([1]);
    expect(r.presses).toEqual([['front', -1]]);
  });

  it('stops waiting when asked to', () => {
    const r = rig();
    r.show(pad());
    r.input.poll(0);
    const picked: number[] = [];
    const stop = r.input.capture((index) => picked.push(index));
    stop();
    r.show(pad({ held: [B.a] }));
    r.input.poll(16);
    expect(picked).toEqual([]);
    expect(r.presses).toEqual([['confirm', -1]]);
  });
});

describe('what a pad is doing', () => {
  it('is the state of the pad a player was given', () => {
    const r = rig([null, 1, null, null]);
    r.show(pad({ index: 0 }), pad({ index: 1, held: [B.start], axes: [1, 0, 0, 0] }));
    r.input.poll(0);
    expect(r.input.stateOf(1)!.steer).toBe(1);
    expect(r.input.stateOf(0)).toBeNull();
    expect(r.input.connected().map((s) => s.index)).toEqual([0, 1]);
  });

  it('goes away with the pad', () => {
    const r = rig([0, null, null, null]);
    r.show(pad({ index: 0 }));
    r.input.poll(0);
    expect(r.input.stateOf(0)).not.toBeNull();
    r.show(null, null);
    r.input.poll(16);
    expect(r.input.stateOf(0)).toBeNull();
    expect(r.input.connected()).toEqual([]);
  });

  it('treats a pad that comes back as new, so a held button is not a press', () => {
    const r = rig();
    r.show(pad());
    r.input.poll(0);
    r.show(null);
    r.input.poll(16);
    r.show(pad({ held: [B.a] }));
    r.input.poll(32);
    expect(r.presses).toEqual([]);
  });
});
