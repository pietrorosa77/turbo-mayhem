import { buildTrack, playerSetup } from '../../src/game/championship';
import { SIM_DT, type CarModelId } from '../../src/game/data';
import { Race } from '../../src/game/race';
import { TrackPoint } from '../../src/game/track';
import { season } from './champ';

export interface Presses {
  /** Seconds the key is held, all starting 0.2 s into the run. */
  left: number;
  right: number;
  down: number;
  /** Lift off the throttle for the whole run instead of holding it. */
  coast?: boolean;
}

export interface Reaction {
  /** Heading change in degrees at the end of the run (0.8 s after the last key came up). */
  turn: number;
  peakYaw: number;
  peakSlip: number;
  /** False when the car hit a wall before the run ended, so the numbers are cut short. */
  clean: boolean;
}

/**
 * Puts a car on the longest straight of a track at `speed`, presses the keys like a person would (throttle held)
 * and measures how far the car turns. This is the sensitivity of the steering in one number.
 */
export function pressKeys(model: CarModelId, speed: number, presses: Presses, seed = 321): Reaction {
  const champ = season({ players: [{ name: 'Bot', modelId: model, color: '#fff' }], totalRaces: 4, seed });
  const track = buildTrack(champ);
  const race = new Race({ track, laps: 5, setups: [playerSetup(champ)], grid: [0], seed: 1, difficulty: 'normal', assist: false });
  const human = race.humans[0]!;
  const car = human.car;
  while (race.phase === 'countdown') race.step(SIM_DT);
  let best = 40;
  let bestLen = 0;
  for (let i = 40; i < track.n - 120; i++) {
    let k = 0;
    while (i + k < track.n - 1 && Math.abs(track.kappa[i + k]!) < 1 / 9000) k++;
    if (k > bestLen) {
      bestLen = k;
      best = i;
    }
    i += Math.max(0, k - 1);
  }
  const p = new TrackPoint();
  track.pointAt(track.s[best + 2]!, p);
  car.place(p.x, p.y, p.angle);
  track.locate(car.x, car.y, -1, car.loc);
  car.seg = car.loc.seg;
  car.vx = Math.cos(car.angle) * speed;
  car.vy = Math.sin(car.angle) * speed;
  const a0 = car.angle;
  let walls = 0;
  race.onEvent = (e) => {
    if (e.type === 'impact' && e.wall) walls++;
  };
  const startAt = 0.2;
  const observeUntil = startAt + Math.max(presses.left, presses.right, presses.down) + 0.8;
  let peakYaw = 0;
  let peakSlip = 0;
  let turn = 0;
  let t = 0;
  for (; t < observeUntil; t += SIM_DT) {
    const on = (dur: number): boolean => t >= startAt && t < startAt + dur;
    Object.assign(human.keys, { up: !presses.coast && !on(presses.down), down: on(presses.down), left: on(presses.left), right: on(presses.right) });
    race.step(SIM_DT);
    if (walls > 0 || car.state !== 'racing') break;
    peakYaw = Math.max(peakYaw, Math.abs(car.w));
    peakSlip = Math.max(peakSlip, Math.abs(car.slip));
    turn = ((car.angle - a0) * 180) / Math.PI;
  }
  return { turn, peakYaw, peakSlip, clean: walls === 0 && t >= observeUntil - 0.05 };
}
