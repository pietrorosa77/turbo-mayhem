import { describe, expect, it } from 'vitest';
import {
  ENGINE_PROFILES,
  Gearbox,
  LAYER_POINTS,
  fireAt,
  layerWeights,
  renderEngineLoop,
} from '../src/core/engineSound';
import { CAR_MODELS, type CarModelId } from '../src/game/data';

const SR = 48000;
const models = Object.keys(CAR_MODELS) as CarModelId[];

describe('engine profiles', () => {
  it('describes every car and keeps the revs ordered', () => {
    for (const id of models) {
      const p = ENGINE_PROFILES[id];
      expect(p, id).toBeDefined();
      expect(p.redRpm).toBeGreaterThan(p.idleRpm);
      expect(p.gears).toBeGreaterThanOrEqual(4);
      expect(p.level).toBeGreaterThan(0);
      for (const [freq, decay] of p.body) {
        expect(freq).toBeGreaterThan(20);
        expect(freq).toBeLessThan(4000);
        expect(decay).toBeGreaterThan(0);
      }
      let last = 0;
      for (let r = 0; r <= 1; r += 0.1) {
        const f = fireAt(p, r);
        expect(f).toBeGreaterThan(last);
        last = f;
      }
    }
  });

  it('gives the big engines a deeper note than the small revvy ones', () => {
    expect(fireAt(ENGINE_PROFILES.monster, 0)).toBeLessThan(fireAt(ENGINE_PROFILES.phantom, 0));
    expect(fireAt(ENGINE_PROFILES.phantom, 1)).toBeGreaterThan(fireAt(ENGINE_PROFILES.cruiser, 1));
  });
});

describe('engine loops', () => {
  it('are deterministic, finite, centred and moderately loud', () => {
    for (const id of models) {
      const p = ENGINE_PROFILES[id];
      LAYER_POINTS.forEach((point, layer) => {
        const target = fireAt(p, point);
        const a = renderEngineLoop(p, target, SR, layer);
        const b = renderEngineLoop(p, target, SR, layer);
        expect(a.data.length).toBe(b.data.length);
        expect(a.data.every((v, i) => v === b.data[i])).toBe(true);
        expect(Math.abs(a.fire - target) / target).toBeLessThan(0.02);

        let peak = 0;
        let sum = 0;
        let mean = 0;
        let bad = 0;
        for (const v of a.data) {
          if (!Number.isFinite(v)) bad++;
          peak = Math.max(peak, Math.abs(v));
          sum += v * v;
          mean += v;
        }
        const rms = Math.sqrt(sum / a.data.length);
        expect(bad).toBe(0);
        expect(peak, `${id} L${layer}`).toBeLessThan(1);
        expect(rms).toBeGreaterThan(0.05);
        expect(rms).toBeLessThan(0.3);
        expect(Math.abs(mean / a.data.length)).toBeLessThan(0.01);
      });
    }
  });

  it('close without a jump, so looping does not click', () => {
    for (const id of models) {
      const p = ENGINE_PROFILES[id];
      LAYER_POINTS.forEach((point, layer) => {
        const { data } = renderEngineLoop(p, fireAt(p, point), SR, layer);
        let maxStep = 0;
        for (let i = 1; i < data.length; i++) maxStep = Math.max(maxStep, Math.abs(data[i]! - data[i - 1]!));
        const seam = Math.abs(data[0]! - data[data.length - 1]!);
        expect(seam, `${id} L${layer}`).toBeLessThanOrEqual(maxStep * 1.5);
      });
    }
  });

  it('differ between cars and between engine speeds', () => {
    const a = renderEngineLoop(ENGINE_PROFILES.cruiser, 100, SR, 1).data;
    const b = renderEngineLoop(ENGINE_PROFILES.bruiser, 100, SR, 1).data;
    const c = renderEngineLoop(ENGINE_PROFILES.cruiser, 200, SR, 1).data;
    expect(a.length === b.length && a.every((v, i) => v === b[i])).toBe(false);
    expect(a.length === c.length && a.every((v, i) => v === c[i])).toBe(false);
  });

  it('cross-fade with constant power and exact weights at the loop pitches', () => {
    const fires = [40, 110, 200];
    const w = [0, 0, 0];
    for (let f = 20; f <= 260; f += 3) {
      layerWeights(f, fires, w);
      expect(w[0]! ** 2 + w[1]! ** 2 + w[2]! ** 2).toBeCloseTo(1, 6);
    }
    expect(layerWeights(40, fires, w)).toEqual([1, 0, 0]);
    expect(layerWeights(10, fires, w)).toEqual([1, 0, 0]);
    expect(layerWeights(999, fires, w)).toEqual([0, 0, 1]);
    layerWeights(110, fires, w);
    expect(w[1]).toBeCloseTo(1, 6);
  });
});

describe('gearbox', () => {
  const DT = 1 / 60;

  function accelerate(gears: number, seconds: number) {
    const gb = new Gearbox(gears);
    const samples: { t: number; gear: number; rpm: number; load: number; shifted: number }[] = [];
    for (let i = 0; i <= seconds / DT; i++) {
      const t = i * DT;
      gb.update(Math.min(1, t / seconds), 1, DT);
      samples.push({ t, gear: gb.gear, rpm: gb.rpm, load: gb.load, shifted: gb.shifted });
    }
    return samples;
  }

  it('climbs through every gear once on a full-throttle run and the revs stay in range', () => {
    for (const gears of [4, 5, 6]) {
      const run = accelerate(gears, 14);
      expect(run.filter((s) => s.shifted === 1)).toHaveLength(gears - 1);
      expect(run.filter((s) => s.shifted === -1)).toHaveLength(0);
      expect(run[run.length - 1]!.gear).toBe(gears);
      for (const s of run) {
        expect(s.rpm).toBeGreaterThanOrEqual(0);
        expect(s.rpm).toBeLessThanOrEqual(1.05);
      }
    }
  });

  it('drops the revs and cuts the load at every upshift', () => {
    const run = accelerate(5, 14);
    run.forEach((s, i) => {
      if (s.shifted !== 1) return;
      const before = run[i - 1]!.rpm;
      const after = run.slice(i, i + 20).map((x) => x.rpm);
      expect(Math.min(...after)).toBeLessThan(before - 0.1);
      expect(Math.min(...run.slice(i, i + 12).map((x) => x.load))).toBeLessThan(0.2);
      expect(run[Math.min(run.length - 1, i + 40)]!.load).toBeGreaterThan(0.9);
    });
  });

  it('revs with the pedal at a standstill and settles back to idle', () => {
    const gb = new Gearbox(5);
    for (let i = 0; i < 90; i++) gb.update(0, 1, DT);
    expect(gb.rpm).toBeGreaterThan(0.45);
    expect(gb.rpm).toBeLessThan(0.65);
    for (let i = 0; i < 120; i++) gb.update(0, 0, DT);
    expect(gb.rpm).toBeLessThan(0.05);
    expect(gb.gear).toBe(1);
  });

  it('does not flap between gears when the speed hovers around a shift point', () => {
    const gb = new Gearbox(5);
    for (let i = 0; i < 400; i++) gb.update(0.3, 1, DT);
    const base = gb.gear;
    let changes = 0;
    for (let i = 0; i < 600; i++) {
      gb.update(0.3 + 0.03 * Math.sin(i / 8), 1, DT);
      if (gb.shifted !== 0) changes++;
    }
    expect(changes).toBeLessThanOrEqual(2);
    expect(Math.abs(gb.gear - base)).toBeLessThanOrEqual(1);
  });

  it('shifts back down when the car slows', () => {
    const gb = new Gearbox(5);
    for (let i = 0; i < 600; i++) gb.update(1, 1, DT);
    expect(gb.gear).toBe(5);
    for (let i = 0; i <= 600; i++) gb.update(1 - i / 600 * 0.95, 0, DT);
    expect(gb.gear).toBeLessThanOrEqual(2);
  });

  it('can start in the right gear for a car that is already moving, without replaying the climb', () => {
    for (const gears of [4, 5, 6]) {
      for (let speed = 0; speed <= 1.05; speed += 0.05) {
        const gb = new Gearbox(gears);
        gb.sync(speed, 1);
        expect(gb.shifted).toBe(0);
        expect(gb.load).toBe(1);
        expect(gb.rpm).toBeGreaterThanOrEqual(0);
        expect(gb.rpm).toBeLessThanOrEqual(1.04);
        const { gear, rpm } = gb;
        // Carrying on at the same speed changes nothing: no shift and no jump in the revs.
        for (let i = 0; i < 30; i++) gb.update(speed, 1, DT);
        expect(gb.gear, `${gears} gears at ${speed.toFixed(2)}`).toBe(gear);
        expect(Math.abs(gb.rpm - rpm)).toBeLessThan(0.03);
      }
    }
    const still = new Gearbox(5);
    still.sync(0, 0);
    expect([still.gear, still.rpm, still.load]).toEqual([1, 0, 0]);
    const fast = new Gearbox(5);
    fast.sync(1, 1);
    expect(fast.gear).toBe(5);
  });
});
