import { clamp, wrapAngle } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import type { Car } from './car';
import type { Race } from './race';
import { Track, TrackLocation, TrackPoint } from './track';

const kappaCache = new WeakMap<Track, Float64Array>();

/** Computer cars mostly fight the human; shooting each other is rarer so the field stays intact. */
const HUMAN_TARGET_WEIGHT = 0.45;
const AI_TARGET_WEIGHT = 0.2;

/** Peak absolute curvature in a small window around each sample, so braking starts before the apex. */
function kappaAbs(track: Track): Float64Array {
  let arr = kappaCache.get(track);
  if (!arr) {
    const n = track.n;
    arr = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let d = -4; d <= 4; d++) m = Math.max(m, Math.abs(track.kappa[(i + d + n) % n]!));
      arr[i] = m;
    }
    kappaCache.set(track, arr);
  }
  return arr;
}

export class AIDriver {
  private readonly rng: Rng;
  private readonly look = new TrackPoint();
  private readonly mineLoc = new TrackLocation();
  private readonly startDelay: number;
  private tick = 0;
  private vTarget = 300;
  private speedCap = Infinity;
  private avoidTimer = 0;
  private avoidLateral = 0;
  private stuckTime = 0;
  private reverseTime = 0;
  private stuckCount = 0;
  private stuckClock = 0;
  private holdFront = 0;
  private holdRear = 0;
  private holdMine = 0;
  private mineTimer: number;
  private mineGap = 0;

  constructor(
    private readonly car: Car,
    private readonly race: Race,
  ) {
    this.rng = new Rng(hashInts(car.index, 0xa1d, car.number));
    this.startDelay = this.rng.range(0.05, 0.45);
    this.mineTimer = this.rng.range(14, 34);
    this.mineGap = this.rng.range(8, 16);
  }

  update(dt: number): void {
    const { car, race } = this;
    const inp = car.input;
    inp.front = false;
    inp.rear = false;
    inp.mine = false;
    if (race.phase !== 'running' || car.state !== 'racing' || race.time < this.startDelay) {
      inp.throttle = 0;
      inp.brake = 0;
      inp.steer = 0;
      return;
    }

    this.tick++;
    const c = Math.cos(car.angle);
    const s = Math.sin(car.angle);
    const vf = car.vx * c + car.vy * s;
    const speed = car.speed;

    if ((this.tick + car.index) % 4 === 0) this.perceive(vf, c, s);
    if ((this.tick + car.index * 3) % 8 === 0) this.decideWeapons(dt * 8, c, s);
    this.holdFront -= dt;
    this.holdRear -= dt;
    this.holdMine -= dt;
    inp.front = this.holdFront > 0;
    inp.rear = this.holdRear > 0;
    inp.mine = this.holdMine > 0;

    const loc = car.loc;
    const look = clamp(55 + speed * 0.3, 70, 280);
    const pt = this.look;
    race.track.pointAt(loc.s + look, pt);
    let lat = car.ai.laneBias * pt.hw * 0.5;
    lat += -Math.sign(pt.kappa) * Math.min(1, Math.abs(pt.kappa) * 260) * pt.hw * 0.45;
    if (this.avoidTimer > 0) {
      this.avoidTimer -= dt;
      lat = this.avoidLateral;
    }
    const limit = Math.max(10, pt.hw - 30);
    lat = clamp(lat, -limit, limit);
    const tx = pt.x + pt.nx * lat;
    const ty = pt.y + pt.ny * lat;
    const err = wrapAngle(Math.atan2(ty - car.y, tx - car.x) - car.angle);

    if (this.reverseTime > 0) {
      this.reverseTime -= dt;
      inp.throttle = 0;
      inp.brake = 1;
      inp.steer = clamp(-err * 2, -1, 1);
      return;
    }

    if (speed < 30 && race.time > 2.5) this.stuckTime += dt;
    else this.stuckTime = Math.max(0, this.stuckTime - dt * 2);
    this.stuckClock += dt;
    if (this.stuckClock > 14) {
      this.stuckClock = 0;
      this.stuckCount = 0;
    }
    if (this.stuckTime > 1.4) {
      this.stuckTime = 0;
      this.stuckCount++;
      if (this.stuckCount >= 3) {
        this.stuckCount = 0;
        race.respawn(car, false);
      } else {
        this.reverseTime = 0.9;
      }
      return;
    }

    const target = Math.min(this.vTarget, this.speedCap);
    const diff = target - vf;
    let throttle = 0;
    let brake = 0;
    if (diff > 3) throttle = clamp(diff / 35, 0.25, 1);
    else if (diff < -10) brake = clamp((-diff - 10) / 55 + 0.15, 0.15, 1);
    throttle *= 1 - 0.35 * Math.min(1, Math.abs(err));

    inp.throttle = throttle;
    inp.brake = brake;
    inp.steer = clamp(err * 2.6 - car.w * 0.22, -1, 1);
  }

  /** Slower decisions: speed plan, obstacle avoidance. */
  private perceive(vf: number, c: number, s: number): void {
    const { car, race } = this;
    this.vTarget = this.planSpeed();

    const reach = 55 + Math.max(0, vf) * 0.32;
    let blocker: Car | null = null;
    let blockFx = Infinity;
    for (const o of race.cars) {
      if (o === car) continue;
      const dx = o.x - car.x;
      const dy = o.y - car.y;
      const fx = dx * c + dy * s;
      if (fx < 0 || fx > reach) continue;
      const ry = -dx * s + dy * c;
      if (Math.abs(ry) > car.spec.radius + o.spec.radius + 14) continue;
      if (fx < blockFx) {
        blockFx = fx;
        blocker = o;
      }
    }

    this.speedCap = Infinity;
    if (blocker) {
      this.dodge(blocker.loc.lateral, car.spec.radius + blocker.spec.radius + 30);
      if (blockFx < 70) {
        const bv = blocker.vx * c + blocker.vy * s;
        this.speedCap = Math.max(60, bv + 20);
      }
      return;
    }

    for (const p of race.projectiles) {
      if (p.kind !== 'mine') continue;
      const dx = p.x - car.x;
      const dy = p.y - car.y;
      const fx = dx * c + dy * s;
      if (fx < 10 || fx > reach + 90) continue;
      const ry = -dx * s + dy * c;
      if (Math.abs(ry) > car.spec.radius + 26) continue;
      const aware = ((p.id * 7 + car.index * 13) % 100) / 100 < 0.35 + 0.6 * car.ai.skill;
      if (!aware) continue;
      race.track.locate(p.x, p.y, car.seg, this.mineLoc);
      this.dodge(this.mineLoc.lateral, car.spec.radius + 40);
      return;
    }
  }

  private dodge(obstacleLateral: number, clearance: number): void {
    const loc = this.car.loc;
    const lim = Math.max(10, loc.hw - 28);
    let dir = obstacleLateral > loc.lateral ? -1 : 1;
    let target = obstacleLateral + dir * clearance;
    if (Math.abs(target) > lim) {
      dir = -dir;
      target = obstacleLateral + dir * clearance;
    }
    this.avoidLateral = clamp(target, -lim, lim);
    this.avoidTimer = 0.55;
  }

  /** Fastest speed that still lets the car brake in time for every corner ahead. */
  private planSpeed(): number {
    const { car, race } = this;
    const track = race.track;
    const kab = kappaAbs(track);
    const spec = car.spec;
    const n = track.n;
    const corner = 0.72 + 0.2 * car.ai.skill;
    const gripEff = spec.grip * race.surface.roadGrip * corner;
    const decel = spec.brake * 0.72 * race.surface.roadGrip;
    let target = spec.topSpeed * car.ai.speedMul * race.aiSpeed;
    const s0 = car.loc.s;
    const L = track.length;
    const start = car.loc.seg;
    for (let k = 0; k < 48; k++) {
      const idx = (start + k) % n;
      const kk = kab[idx]!;
      if (kk < 1 / 4000) continue;
      let ds = track.s[idx]! - s0;
      if (ds < -L / 2) ds += L;
      if (ds < 0) ds = 0;
      const vSafe = Math.max(150, Math.sqrt(gripEff / kk));
      const allowed = Math.sqrt(vSafe * vSafe + 2 * decel * ds);
      if (allowed < target) target = allowed;
    }

    const human = race.humanCar;
    if (human && !car.human && race.catchUp > 0) {
      const gap = human.progress - car.progress;
      target *= 1 + clamp(gap / 2400, -1, 1) * race.catchUp;
    }
    return target;
  }

  private decideWeapons(think: number, c: number, s: number): void {
    const { car, race, rng } = this;
    this.mineTimer -= think;
    this.mineGap -= think;
    if (race.time < 3) return;

    const aggr = car.ai.aggression;
    const fw = car.front;
    const rw = car.rear;
    const fRange = fw === 'gun' ? 520 : fw === 'laser' ? 600 : 780;
    const rRange = rw === 'gun' ? 480 : rw === 'laser' ? 560 : 230;
    let front = 0;
    let rear = 0;
    let chaser = 0;
    for (const o of race.cars) {
      if (o === car || o.state !== 'racing' || o.invuln > 0) continue;
      const weight = o.human ? HUMAN_TARGET_WEIGHT : AI_TARGET_WEIGHT;
      const dx = o.x - car.x;
      const dy = o.y - car.y;
      const fx = dx * c + dy * s;
      const w = Math.abs(-dx * s + dy * c);
      if (fx > 30 && fx < fRange) {
        const cone = fw === 'missile' ? 40 + fx * 0.32 : fw === 'laser' ? 13 + fx * 0.02 : 15 + fx * 0.045;
        if (w < cone) front = Math.max(front, weight);
      } else if (fx < -30) {
        const behind = -fx;
        if (behind < rRange) {
          const cone = rw === 'bomb' ? 34 : rw === 'laser' ? 13 + behind * 0.02 : 15 + behind * 0.045;
          if (w < cone) rear = Math.max(rear, weight);
        }
        if (behind > 60 && behind < 340 && w < 55) chaser = Math.max(chaser, o.human ? 0.5 : 0.12);
      }
    }

    if (front > 0 && car.ammo.front > 0 && rng.chance((0.03 + 0.13 * aggr) * front)) {
      this.holdFront = fw === 'gun' ? rng.range(0.2, 0.55) : 0.05;
    }
    if (rear > 0 && car.ammo.rear > 0 && rng.chance((0.03 + 0.11 * aggr) * rear)) {
      this.holdRear = rw === 'gun' ? rng.range(0.2, 0.5) : 0.05;
    }

    if (car.ammo.mine > 0 && this.mineGap <= 0) {
      const human = race.humanCar;
      const gap = human && human !== car ? car.progress - human.progress : Infinity;
      const humanNear = gap > 0 && gap < 900;
      const straight = Math.abs(car.loc.lateral) < car.loc.hw * 0.8;
      if ((chaser > 0 && rng.chance((0.03 + 0.06 * aggr) * chaser)) || (this.mineTimer <= 0 && straight && humanNear)) {
        this.holdMine = 0.02;
        this.mineGap = rng.range(8, 18);
        this.mineTimer = rng.range(20, 45) / (0.5 + aggr);
      }
    }
  }
}
