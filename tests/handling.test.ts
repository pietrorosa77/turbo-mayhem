import { describe, expect, it } from 'vitest';
import { buildTrack, playerSetup } from '../src/game/championship';
import { CAR_MODEL_ORDER, SIM_DT, type TrackWidth, type UpgradeLevels } from '../src/game/data';
import { Race } from '../src/game/race';
import { TrackPoint } from '../src/game/track';
import { CLUMSY, SKILLED, drive, mean, type Driver } from './helpers/bot';
import { season } from './helpers/champ';

/**
 * These tests drive a car with a bot that behaves like a keyboard player (delayed reactions, all-or-nothing
 * steering, imperfect judgement of corner speeds) to keep the game controllable on tracks that change every race.
 */
describe('handling', () => {
  it('lets a keyboard-like driver complete laps on the road with every car', () => {
    for (const model of CAR_MODEL_ORDER) {
      const runs = [0, 1, 2, 3].map((t) => drive(t, model, SKILLED, true));
      expect(runs.every((r) => r.finished), model).toBe(true);
      expect(mean(runs.map((r) => r.hardHits)), `${model} hard wall hits per lap`).toBeLessThan(0.7);
      expect(mean(runs.map((r) => r.offroad)), `${model} time off the road`).toBeLessThan(0.14);
    }
  });

  it('keeps a driver who struggles on the road more, the wider the road is', () => {
    const struggle = (width: TrackWidth) => {
      const runs = [0, 1, 2, 3].flatMap((t) => (['cruiser', 'phantom'] as const).map((model) => drive(t, model, CLUMSY, true, 1, undefined, width)));
      return { offroad: mean(runs.map((r) => r.offroad)), hits: mean(runs.map((r) => r.hardHits)), done: runs.every((r) => r.finished) };
    };
    const usual = struggle('normal');
    const wide = struggle('wide');
    const extra = struggle('extra');
    expect([usual.done, wide.done, extra.done]).toEqual([true, true, true]);
    expect(wide.offroad).toBeLessThan(usual.offroad * 0.8);
    expect(extra.offroad).toBeLessThan(wide.offroad * 0.8);
    expect(wide.hits).toBeLessThan(usual.hits);
    expect(extra.hits).toBeLessThan(wide.hits);
    // A road this wide is room enough for such a driver to spend most of the lap on the tarmac.
    expect(extra.offroad).toBeLessThan(0.2);
  });

  it('brakes for a driver who never touches the brake pedal, and only when the aid is on', () => {
    // A quick, engine-heavy car that never brakes reaches corners faster than it can take them.
    const floored: Driver = { ...SKILLED, floored: true };
    const fast: UpgradeLevels = { engine: 5, tires: 0, armor: 0 };
    const tracks = [0, 1, 2, 3, 4, 5];
    const without = tracks.map((t) => drive(t, 'phantom', floored, false, 1, fast));
    const withAid = tracks.map((t) => drive(t, 'phantom', floored, true, 1, fast));
    expect(without.every((r) => r.assisted === 0)).toBe(true);
    expect(withAid.reduce((s, r) => s + r.assisted, 0)).toBeGreaterThan(0);
    expect(withAid.every((r) => r.finished)).toBe(true);
    expect(mean(withAid.map((r) => r.offroad))).toBeLessThan(mean(without.map((r) => r.offroad)));
    expect(mean(withAid.map((r) => r.hardHits))).toBeLessThanOrEqual(mean(without.map((r) => r.hardHits)));
  });

  it('does not bring the car to a halt when it hits a barrier at a moderate angle', () => {
    const champ = season({ players: [{ name: 'Bot', modelId: 'cruiser', color: '#fff' }], totalRaces: 4, seed: 321 });
    const track = buildTrack(champ);
    const race = new Race({ track, laps: 2, setups: [playerSetup(champ)], grid: [0], seed: 1, difficulty: 'normal' });
    const human = race.humans[0]!;
    const car = human.car;
    while (race.phase === 'countdown') race.step(SIM_DT);

    // A straight stretch: no noticeable curvature over the next 15 samples.
    let start = 40;
    while (start < track.n - 20) {
      let straight = true;
      for (let k = 0; k < 15 && straight; k++) straight = Math.abs(track.kappa[start + k]!) < 1 / 6000;
      if (straight) break;
      start++;
    }
    const p = new TrackPoint();
    track.pointAt(track.s[start]!, p);
    // Start in the right-hand shoulder close to the barrier, heading 34 degrees into it at 450 u/s.
    const edge = p.hw + p.shR - 30;
    car.place(p.x - p.nx * edge, p.y - p.ny * edge, p.angle + 0.6);
    // A teleported car needs a fresh track lookup, as respawning does.
    track.locate(car.x, car.y, -1, car.loc);
    car.seg = car.loc.seg;
    car.vx = Math.cos(car.angle) * 450;
    car.vy = Math.sin(car.angle) * 450;
    Object.assign(human.keys, { up: true, down: false, left: false, right: false });

    let slowest = Infinity;
    for (let i = 0; i < 120; i++) {
      race.step(SIM_DT);
      slowest = Math.min(slowest, car.speed);
    }
    // The old, stickier walls dropped to about 100 u/s here and to a standstill at steeper angles.
    expect(slowest).toBeGreaterThan(180);
    expect(car.hp).toBeGreaterThan(car.spec.maxHp * 0.95);
  });
});
