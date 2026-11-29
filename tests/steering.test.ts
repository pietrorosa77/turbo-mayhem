import { afterEach, describe, expect, it } from 'vitest';
import { buildTrack } from '../src/game/championship';
import { CAR_MODEL_ORDER } from '../src/game/data';
import { cornerSpeedLimit } from '../src/game/planning';
import { TUNING } from '../src/game/tuning';
import { season } from './helpers/champ';
import { pressKeys } from './helpers/steer';

const SAVED = { ...TUNING };
afterEach(() => Object.assign(TUNING, SAVED));

describe('keyboard steering', () => {
  it('turns the car a little for a tap and a moderate amount for a hold, at any speed', () => {
    for (const model of ['cruiser', 'dart', 'monster'] as const) {
      for (const speed of [100, 200, 300, 400]) {
        const tap = pressKeys(model, speed, { left: 0.15, right: 0, down: 0 });
        expect(Math.abs(tap.turn), `${model} ${speed} tap`).toBeLessThan(9);
        const quick = pressKeys(model, speed, { left: 0.4, right: 0, down: 0 });
        expect(Math.abs(quick.turn), `${model} ${speed} 0.4 s hold`).toBeLessThan(50);
        const long = pressKeys(model, speed, { left: 0.8, right: 0, down: 0 });
        expect(Math.abs(long.turn), `${model} ${speed} 0.8 s hold`).toBeLessThan(110);
        expect(long.peakSlip, `${model} ${speed} slip`).toBeLessThan(0.5);
      }
    }
  });

  it('does not let a car spin on the spot at low speed', () => {
    for (const model of CAR_MODEL_ORDER) {
      // Rolling at about 45 u/s with the pedal up and the key held: the old physics swung the car round at over 3 rad/s.
      const r = pressKeys(model, 45, { left: 1.2, right: 0, down: 0, coast: true });
      expect(r.peakYaw, model).toBeLessThan(0.9);
    }
  });

  it('keeps a braking car pointing the way it is going when the player also steers', () => {
    for (const speed of [300, 400, 480]) {
      const r = pressKeys('cruiser', speed, { left: 1, right: 0, down: 1 });
      expect(r.peakSlip, `${speed}`).toBeLessThan(0.25);
      expect(Math.abs(r.turn), `${speed}`).toBeLessThan(70);
    }
  });

  it('was far more twitchy with the old settings (so these limits mean something)', () => {
    Object.assign(TUNING, { steerRise: 5.5, steerReturn: 10, steerReverse: 12, steerExpo: 1, yawCap: 1, turnRadius: 1e-9, minTurnRate: 0, brakeYaw: 0 });
    const tap = pressKeys('cruiser', 200, { left: 0.15, right: 0, down: 0 });
    const quick = pressKeys('cruiser', 200, { left: 0.4, right: 0, down: 0 });
    expect(Math.abs(tap.turn)).toBeGreaterThan(12);
    expect(Math.abs(quick.turn)).toBeGreaterThan(55);
  });
});

describe('corner planning', () => {
  it('slows for corners a car cannot swing round fast enough, however good its grip', () => {
    const champ = season({ players: [{ name: 'Bot', modelId: 'cruiser', color: '#fff' }], totalRaces: 4, seed: 321 });
    const track = buildTrack(champ);
    const grip = 1e6; // grip that never limits
    const free = cornerSpeedLimit(track, 0, 0, grip, 600, 900, 200);
    const limited = cornerSpeedLimit(track, 0, 0, grip, 600, 900, 200, 1.2);
    expect(limited).toBeLessThanOrEqual(free);
    // Over a whole lap there are corners tight enough for the turn rate to matter.
    let slower = 0;
    for (let seg = 0; seg < track.n; seg += 7) {
      const s = track.s[seg]!;
      if (cornerSpeedLimit(track, seg, s, grip, 600, 900, 60, 1.2) < cornerSpeedLimit(track, seg, s, grip, 600, 900, 60) - 1) slower++;
    }
    expect(slower).toBeGreaterThan(0);
  });
});
