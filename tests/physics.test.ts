import { describe, expect, it } from 'vitest';
import { Car, buildSpec, type Surface } from '../src/game/car';
import { CAR_MODEL_ORDER, SIM_DT, type CarModelId } from '../src/game/data';

const ROAD: Surface = { roadGrip: 1, offroadGrip: 0.6, offroadDrag: 0.9 };

function makeCar(modelId: CarModelId): Car {
  const spec = buildSpec(modelId, { engine: 0, tires: 0, armor: 0 });
  const car = new Car(
    {
      index: 0, name: 'probe', color: '#fff', number: 1, modelId,
      upgrades: { engine: 0, tires: 0, armor: 0 }, front: 'gun', rear: 'gun', mine: 'mine',
      levels: { gun: 1, laser: 1, missile: 1, bomb: 1, mine: 1, flame: 1, oil: 1, plasma: 1, shield: 1 }, human: false,
      ai: { skill: 1, aggression: 0, laneBias: 0, speedMul: 1 },
    },
    spec,
  );
  car.loc.hw = 5000;
  car.loc.dist = 0;
  return car;
}

function accelerate(car: Car, target: number): number {
  car.input.throttle = 1;
  let t = 0;
  while (car.speed < target && t < 30) {
    car.integrate(SIM_DT, ROAD);
    t += SIM_DT;
  }
  return t;
}

describe('car physics probe', () => {
  it('accelerates, brakes and corners sensibly for every model', () => {
    const rows: string[] = [];
    for (const id of CAR_MODEL_ORDER) {
      const car = makeCar(id);
      const top = car.spec.topSpeed;
      const t90 = accelerate(car, top * 0.9);
      const tTop = accelerate(car, top * 0.985) + t90;

      // brake to a stop
      car.input.throttle = 0;
      car.input.brake = 1;
      const v0 = car.speed;
      let dist = 0;
      let tb = 0;
      while (car.speed > 5 && tb < 10) {
        const x0 = car.x;
        const y0 = car.y;
        car.integrate(SIM_DT, ROAD);
        dist += Math.hypot(car.x - x0, car.y - y0);
        tb += SIM_DT;
      }

      // full-lock turn at several speeds: steady-state radius and drift angle
      const turn = (speed: number): { r: number; slip: number; lat: number } => {
        const c = makeCar(id);
        c.vx = speed;
        c.input.throttle = speed > 0 ? Math.min(1, 0.55) : 0;
        c.input.steer = 1;
        let slip = 0;
        const start = { x: 0, y: 0 };
        const samples: { x: number; y: number }[] = [];
        for (let i = 0; i < 360; i++) {
          c.integrate(SIM_DT, ROAD);
          if (i > 180) {
            slip = Math.max(slip, Math.abs(c.slip));
            if (i % 12 === 0) samples.push({ x: c.x, y: c.y });
          }
        }
        // circle radius from three samples
        const a = samples[0] ?? start;
        const b = samples[Math.floor(samples.length / 2)] ?? start;
        const d = samples[samples.length - 1] ?? start;
        const ab = Math.hypot(b.x - a.x, b.y - a.y);
        const bd = Math.hypot(d.x - b.x, d.y - b.y);
        const ad = Math.hypot(d.x - a.x, d.y - a.y);
        const area = Math.abs((b.x - a.x) * (d.y - a.y) - (d.x - a.x) * (b.y - a.y)) / 2;
        const r = area > 1e-6 ? (ab * bd * ad) / (4 * area) : Infinity;
        return { r, slip, lat: (c.speed * c.speed) / r };
      };
      const slow = turn(150);
      const mid = turn(300);
      const fast = turn(top * 0.95);
      rows.push(
        `${id.padEnd(8)} top=${Math.round(top)} t90=${t90.toFixed(1)}s t98=${tTop.toFixed(1)}s | brake ${Math.round(v0)}->0 in ${Math.round(dist)}u/${tb.toFixed(1)}s | turn r@150=${Math.round(slow.r)} r@300=${Math.round(mid.r)} (slip ${mid.slip.toFixed(2)}) r@top=${Math.round(fast.r)} (slip ${fast.slip.toFixed(2)}, lat ${Math.round(fast.lat)})`,
      );

      expect(t90).toBeLessThan(7);
      expect(dist).toBeLessThan(450);
      expect(dist).toBeGreaterThan(80);
      expect(fast.slip).toBeLessThan(0.5);
      expect(slow.r).toBeGreaterThan(30);
    }
    expect(rows).toHaveLength(CAR_MODEL_ORDER.length);
  });
});
