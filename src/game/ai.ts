import { clamp, wrapAngle } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import { launchVelocity, maxTurnRate, type Car } from './car';
import { JUMP_TIME, NITRO_FADE, NITRO_SPEED, NITRO_TIME, SLOT_ORDER, type SlotId, type WeaponId } from './data';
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

/** The special equipment stays in the boot until the field has spread out a little (seconds into the race). */
const SPECIALS_START = 6;
/** Nitro is lit only where the road is open for this many track samples (20 units each) ahead, even at the speed nitro gives. */
const NITRO_LOOK = 72;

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
  /** Its own stream of luck for the special equipment, so what a driver does with its guns does not depend on what it has in the boot. */
  private readonly luck: Rng;
  private readonly landing = new TrackLocation();
  private readonly landingPoint = new TrackPoint();
  private readonly launch = { x: 0, y: 0 };
  private readonly look = new TrackPoint();
  private readonly mineLoc = new TrackLocation();
  private readonly startDelay: number;
  private tick = 0;
  private vTarget = 300;
  private speedCap = Infinity;
  /** The slower car right in front, when there is one, and how far ahead it is: something a turbo jump could hop over. */
  private blocker: Car | null = null;
  private blockGap = Infinity;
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
  /** Seconds before the next canister of nitro, or the next turbo jump, may go. */
  private nitroGap = 0;
  private jumpGap = 0;

  constructor(
    private readonly car: Car,
    private readonly race: Race,
  ) {
    this.rng = new Rng(hashInts(car.index, 0xa1d, car.number));
    this.luck = new Rng(hashInts(car.index, 0x5bec, car.number));
    this.startDelay = this.rng.range(0.05, 0.45);
    this.mineTimer = this.rng.range(14, 34);
    this.mineGap = this.rng.range(8, 16);
    this.nitroGap = this.luck.range(0, 6);
    this.jumpGap = this.luck.range(2, 10);
  }

  update(dt: number): void {
    const { car, race } = this;
    const inp = car.input;
    inp.front = false;
    inp.rear = false;
    inp.mine = false;
    // Nitro and the turbo jump are pressed for a single step when the driver decides to use one (see `useSpecials`).
    inp.nitro = false;
    inp.jump = false;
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
    if ((this.tick + car.index * 5) % 8 === 0) this.useSpecials(dt * 8, vf);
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
      // A car in the air flies over whatever is below it, so it is no obstacle.
      if (o === car || o.air > 0) continue;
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
    this.blocker = blocker;
    this.blockGap = blockFx;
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

  /** What the speed plan can count on: the sideways grip corners may ask for, the braking, and how fast the car can swing round. */
  private limits(): { gripEff: number; decel: number; yawLimit: number } {
    const { car, race } = this;
    const spec = car.spec;
    const corner = 0.72 + 0.2 * car.ai.skill;
    return {
      gripEff: spec.grip * race.surface.roadGrip * corner,
      decel: spec.brake * 0.72 * race.surface.roadGrip,
      // A corner also cannot be taken faster than the car can swing round, however good the grip.
      yawLimit: maxTurnRate(spec) * (0.8 + 0.12 * car.ai.skill),
    };
  }

  /** Fastest speed that still lets the car brake in time for every corner ahead. */
  private planSpeed(): number {
    const { car, race } = this;
    const spec = car.spec;
    const { gripEff, decel, yawLimit } = this.limits();
    // A burning canister of nitro lets the car go faster, and the road is read from further ahead to be able to brake for it.
    const burn = car.nitroTime > 0 ? Math.min(1, car.nitroTime / NITRO_FADE) : 0;
    const top = spec.topSpeed * car.ai.speedMul * race.aiSpeed * (1 + (NITRO_SPEED - 1) * burn);
    let target = cornerSpeedLimit(race.track, car.loc.seg, car.loc.s, gripEff, decel, top, burn > 0 ? 84 : 48, yawLimit);

    const human = race.nearestHuman(car.progress);
    if (human && !car.human && race.catchUp > 0) {
      const gap = human.progress - car.progress;
      target *= 1 + clamp(gap / 2400, -1, 1) * race.catchUp;
    }
    return target;
  }

  /**
   * The special equipment the computer drivers bought with their prize money. Nitro is lit on a long open stretch (more
   * readily by a driver with cars to catch), the shield goes up when a weapon is about to hit, and a turbo jump hops over
   * a slower car in the way. A person's car on autopilot never touches its own equipment, and the targets of a practice
   * session have none.
   */
  private useSpecials(think: number, vf: number): void {
    const { car, race } = this;
    this.nitroGap -= think;
    this.jumpGap -= think;
    // Cars carry on round the track after the flag until the people have finished: what is left in the boot stays there.
    if (car.human || car.finished || race.practice !== null || car.air > 0 || car.spin > 0 || race.time < SPECIALS_START) return;
    this.raiseShield();
    if (car.nitro > 0) this.lightNitro(vf);
    if (car.jumps > 0) this.leap(vf);
  }

  private press(slot: SlotId): void {
    if (slot === 'front') this.holdFront = 0.03;
    else if (slot === 'rear') this.holdRear = 0.03;
    else this.holdMine = 0.03;
  }

  /** The magnetic shield, when there is one in a weapon slot, ready to be raised. */
  private shieldSlot(): SlotId | null {
    const { car } = this;
    for (const slot of SLOT_ORDER) {
      if (car.weaponId(slot) === 'shield' && car.ammo[slot] > 0 && car.cooldown[slot] <= 0) return slot;
    }
    return null;
  }

  private raiseShield(): void {
    const { car, luck } = this;
    const slot = this.shieldSlot();
    if (slot === null || car.shield > 0 || !this.threatened()) return;
    // The best drivers are quick to react, the others may be a moment late.
    if (luck.chance(0.5 + 0.45 * car.ai.skill)) this.press(slot);
  }

  /**
   * Whether enough is about to hit the car to be worth a shield: one missile or plasma bolt that comes close, a bomb
   * about to go off beside it, or a few bullets or a lick of flame. Beams from a laser come and go in a flash: no time to react.
   */
  private threatened(): boolean {
    const { car, race } = this;
    const reach = car.spec.radius + 26;
    let danger = 0;
    for (const p of race.projectiles) {
      if (p.owner === car.index || p.kind === 'mine' || p.kind === 'oil') continue;
      const rx = p.x - car.x;
      const ry = p.y - car.y;
      const vx = p.vx - car.vx;
      const vy = p.vy - car.vy;
      const v2 = vx * vx + vy * vy;
      if (v2 < 1) continue;
      // When it comes closest to the car, and how close that is.
      const t = -(rx * vx + ry * vy) / v2;
      if (t < 0 || t > 0.5) continue;
      const mx = rx + vx * t;
      const my = ry + vy * t;
      // Missiles steer towards their target, so those that are after this car are the likeliest to find it.
      const slack = p.kind === 'missile' ? (p.target === car.index ? 2.4 : 1) : p.kind === 'bomb' ? 3.2 : 1;
      if (mx * mx + my * my > reach * reach * slack * slack) continue;
      danger += p.kind === 'missile' || p.kind === 'plasma' || p.kind === 'bomb' ? 3 : 1;
      if (danger >= 3) return true;
    }
    return false;
  }

  /** Lights a canister when the road ahead is open for long enough for it to count. */
  private lightNitro(vf: number): void {
    const { car, race, luck } = this;
    const spec = car.spec;
    if (car.nitroTime > 0 || this.nitroGap > 0 || this.speedCap < Infinity || car.slick > 0 || vf < spec.topSpeed * 0.7) return;
    // Every corner within reach must still be one the car can brake for from the speed nitro would give it.
    const { gripEff, decel, yawLimit } = this.limits();
    const nitroTop = spec.topSpeed * car.ai.speedMul * race.aiSpeed * NITRO_SPEED;
    const room = cornerSpeedLimit(race.track, car.loc.seg, car.loc.s, gripEff, decel, Infinity, NITRO_LOOK, yawLimit);
    if (room < nitroTop * 0.92) return;
    // The leader has the least to gain; everybody else has cars to catch, the more so on the last lap or with a person close by.
    let want = car.position <= 1 ? 0.35 : 0.75;
    if (car.lap >= race.laps - 1) want += 0.25;
    if (race.humans.some((h) => h.car !== car && Math.abs(h.car.progress - car.progress) < 500)) want += 0.2;
    want *= 0.6 + 0.4 * car.ai.skill;
    if (!luck.chance(0.045 * want)) return;
    car.input.nitro = true;
    this.nitroGap = luck.range(NITRO_TIME + 5, NITRO_TIME + 14);
  }

  /**
   * Takes off to hop a slower car that is in the way, when the flight would end on the road, facing the way the road
   * goes and clear of the other cars. (Cutting a bend short is left to the people: on these tracks it saves a driver
   * so little that it is not worth a charge.)
   */
  private leap(vf: number): void {
    const { car, race, luck } = this;
    const blocker = this.blocker;
    if (this.jumpGap > 0 || blocker === null || this.blockGap > 140 || vf < 120 || vf - blocker.speed < 40 || car.slick > 0 || !luck.chance(0.6)) return;
    const track = race.track;
    const v = launchVelocity(car.vx, car.vy, car.angle, this.launch);
    const chord = Math.hypot(v.x, v.y) * JUMP_TIME;
    const ex = car.x + v.x * JUMP_TIME;
    const ey = car.y + v.y * JUMP_TIME;
    // Where the car would come down: the nearest bit of road to that spot, wherever on the track it is.
    const land = track.locate(ex, ey, -1, this.landing);
    if (land.dist > land.hw - 16) return;
    let ahead = land.s - car.loc.s;
    if (ahead < -track.length / 2) ahead += track.length;
    else if (ahead > track.length / 2) ahead -= track.length;
    // It has to come down further along the road, and facing the way the road goes, not across it or back.
    if (ahead < chord * 0.6) return;
    const road = track.pointAt(land.s, this.landingPoint);
    if (Math.abs(wrapAngle(Math.atan2(v.y, v.x) - road.angle)) > 0.45) return;
    for (const o of race.cars) {
      if (o === car || o.state !== 'racing') continue;
      const dx = o.x + o.vx * JUMP_TIME - ex;
      const dy = o.y + o.vy * JUMP_TIME - ey;
      if (dx * dx + dy * dy < 70 * 70) return;
    }
    car.input.jump = true;
    this.jumpGap = luck.range(10, 24);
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
    // A shield in a weapon slot is held back for when something is about to hit (see `raiseShield`), not fired at targets.
    if (fw !== 'shield' && front > 0 && car.ammo.front > 0 && rng.chance((0.03 + 0.13 * aggr) * front * restraint(fw))) {
      this.holdFront = fw === 'gun' ? rng.range(0.2, 0.55) : fw === 'flame' ? rng.range(0.3, 0.8) : 0.05;
    }
    if (rw !== 'shield' && rear > 0 && car.ammo.rear > 0 && rng.chance((0.03 + 0.11 * aggr) * rear * restraint(rw))) {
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

    if (car.mine !== 'shield' && car.ammo.mine > 0 && this.mineGap <= 0) {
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
