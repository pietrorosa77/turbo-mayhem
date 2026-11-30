import { clamp, wrapAngle } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import { maxTurnRate, type Car } from './car';
import type { WeaponId } from './data';
import { cornerSpeedLimit } from './planning';
import type { Race } from './race';
import { TrackLocation, TrackPoint } from './track';

/** Computer cars mostly fight the human; shooting each other is rarer so the field stays intact. */
const HUMAN_TARGET_WEIGHT = 0.45;
const AI_TARGET_WEIGHT = 0.2;
/** The plasma cannon kills in one hit, so the computer holds its fire much longer than with other weapons. */
const PLASMA_RESTRAINT = 0.35;

/** How far a computer driver takes a shot with a weapon in the front slot. */
const FRONT_RANGE: Partial<Record<WeaponId, number>> = { gun: 520, laser: 600, flame: 170, plasma: 780 };
/** The same for the rear slot; bombs and the oil slick are for whoever is right behind. */
const REAR_RANGE: Partial<Record<WeaponId, number>> = { gun: 480, laser: 560, flame: 170, plasma: 780, oil: 330 };

/** Half width of the corridor a target must be in to be worth a shot, `d` units away. */
function aimCone(id: WeaponId, d: number): number {
  switch (id) {
    case 'missile':
      return 40 + d * 0.32;
    case 'laser':
      return 13 + d * 0.02;
    case 'plasma':
      return 12 + d * 0.015;
    case 'flame':
      return 18 + d * 0.12;
    case 'bomb':
      return 34;
    case 'oil':
      return 55;
    default:
      return 15 + d * 0.045;
  }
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
  private oilGap = 0;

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
    // The computer cars have no nitro: it is something to buy.
    inp.nitro = false;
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
    // Targets in a practice session don't shoot back unless asked to.
    const peaceful = race.practice !== null && !race.practice.fightBack;
    if (!peaceful && (this.tick + car.index * 3) % 8 === 0) this.decideWeapons(dt * 8, c, s);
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
      // Mines and oil lie on the road waiting for a car to drive over them.
      const size = p.kind === 'mine' ? 26 : p.kind === 'oil' ? p.radius * 0.9 : 0;
      if (size === 0) continue;
      const dx = p.x - car.x;
      const dy = p.y - car.y;
      const fx = dx * c + dy * s;
      if (fx < 10 || fx > reach + 90) continue;
      const ry = -dx * s + dy * c;
      if (Math.abs(ry) > car.spec.radius + size) continue;
      const aware = ((p.id * 7 + car.index * 13) % 100) / 100 < 0.35 + 0.6 * car.ai.skill;
      if (!aware) continue;
      race.track.locate(p.x, p.y, car.seg, this.mineLoc);
      this.dodge(this.mineLoc.lateral, car.spec.radius + size + 14);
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
    const spec = car.spec;
    const corner = 0.72 + 0.2 * car.ai.skill;
    const gripEff = spec.grip * race.surface.roadGrip * corner;
    const decel = spec.brake * 0.72 * race.surface.roadGrip;
    // A corner also cannot be taken faster than the car can swing round, however good the grip.
    const yawLimit = maxTurnRate(spec) * (0.8 + 0.12 * car.ai.skill);
    let target = cornerSpeedLimit(race.track, car.loc.seg, car.loc.s, gripEff, decel, spec.topSpeed * car.ai.speedMul * race.aiSpeed, 48, yawLimit);

    const human = race.nearestHuman(car.progress);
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
    this.oilGap -= think;
    if (race.time < 3) return;

    const aggr = car.ai.aggression;
    const fw = car.front;
    const rw = car.rear;
    const fRange = FRONT_RANGE[fw] ?? 780;
    const rRange = REAR_RANGE[rw] ?? 230;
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
        if (w < aimCone(fw, fx)) front = Math.max(front, weight);
      } else if (fx < -30) {
        const behind = -fx;
        if (behind < rRange && w < aimCone(rw, behind)) rear = Math.max(rear, weight);
        if (behind > 60 && behind < 340 && w < 55) chaser = Math.max(chaser, o.human ? 0.5 : 0.12);
      }
    }

    const restraint = (id: WeaponId): number => (id === 'plasma' ? PLASMA_RESTRAINT : 1);
    if (front > 0 && car.ammo.front > 0 && rng.chance((0.03 + 0.13 * aggr) * front * restraint(fw))) {
      this.holdFront = fw === 'gun' ? rng.range(0.2, 0.55) : fw === 'flame' ? rng.range(0.3, 0.8) : 0.05;
    }
    if (rear > 0 && car.ammo.rear > 0 && rng.chance((0.03 + 0.11 * aggr) * rear * restraint(rw))) {
      if (rw === 'oil') {
        // One slick at a time: a second one right on top of the first would be wasted.
        if (this.oilGap <= 0) {
          this.holdRear = 0.05;
          this.oilGap = rng.range(5, 10);
        }
      } else {
        this.holdRear = rw === 'gun' ? rng.range(0.2, 0.5) : rw === 'flame' ? rng.range(0.3, 0.8) : 0.05;
      }
    }

    if (car.ammo.mine > 0 && this.mineGap <= 0) {
      // Mines go down just ahead of a human who is chasing.
      const humanNear = race.humans.some((h) => {
        const gap = h.car === car ? -1 : car.progress - h.car.progress;
        return gap > 0 && gap < 900;
      });
      const straight = Math.abs(car.loc.lateral) < car.loc.hw * 0.8;
      if ((chaser > 0 && rng.chance((0.03 + 0.06 * aggr) * chaser)) || (this.mineTimer <= 0 && straight && humanNear)) {
        this.holdMine = 0.02;
        this.mineGap = rng.range(8, 18);
        this.mineTimer = rng.range(20, 45) / (0.5 + aggr);
      }
    }
  }
}
