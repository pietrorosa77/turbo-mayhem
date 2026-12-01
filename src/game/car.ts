import { clamp } from '../core/math';
import {
  CAR_MODELS,
  ICE_GRIP,
  JUMP_BOOST,
  JUMP_MIN_SPEED,
  JUMP_TIME,
  MAX_JUMPS,
  MAX_NITRO,
  NITRO_ACCEL,
  NITRO_FADE,
  NITRO_SPEED,
  NITRO_TIME,
  UPGRADE_EFFECTS,
  WEAPON_ORDER,
  weaponStats,
  type CarModelId,
  type SlotId,
  type UpgradeLevels,
  type WeaponId,
  type WeaponStats,
} from './data';
import type { PatchKind } from './pads';
import { TrackLocation } from './track';
import { TUNING } from './tuning';

export interface CarSpec {
  modelId: CarModelId;
  length: number;
  width: number;
  radius: number;
  /** Half distance between the two capsule end centres. */
  half: number;
  mass: number;
  inertia: number;
  topSpeed: number;
  accel: number;
  brake: number;
  grip: number;
  steer: number;
  maxHp: number;
  damageReduction: number;
  offroadFactor: number;
}

/** Fastest a car can swing round (rad/s) once it is moving: its steering rating limited by TUNING.yawCap. */
export function maxTurnRate(spec: CarSpec): number {
  return spec.steer * TUNING.yawCap;
}

/** Fractional upgrade levels are allowed (used to scale computer opponents). */
export function buildSpec(modelId: CarModelId, up: UpgradeLevels): CarSpec {
  const m = CAR_MODELS[modelId];
  const fx = UPGRADE_EFFECTS;
  const radius = m.width / 2 + 1;
  return {
    modelId,
    length: m.length,
    width: m.width,
    radius,
    half: Math.max(0, (m.length - radius * 2) / 2),
    mass: m.mass,
    inertia: (m.mass * (m.length * m.length + m.width * m.width)) / 12,
    topSpeed: m.topSpeed * TUNING.speed * (1 + fx.engine.speed * up.engine),
    accel: m.accel * (1 + fx.engine.accel * up.engine),
    brake: m.brake * (1 + 0.03 * up.tires),
    grip: m.grip * TUNING.grip * (1 + fx.tires.grip * up.tires),
    steer: m.steer * (1 + fx.tires.steer * up.tires),
    maxHp: m.hp * (1 + fx.armor.hp * up.armor),
    damageReduction: Math.min(0.5, fx.armor.reduction * up.armor),
    offroadFactor: m.offroad * Math.max(0.3, 1 - fx.tires.offroad * up.tires),
  };
}

export interface CarInput {
  throttle: number;
  brake: number;
  steer: number;
  front: boolean;
  rear: boolean;
  mine: boolean;
  /** The nitro key is down. One press burns one canister, however long it is held. */
  nitro: boolean;
  /** The jump key is down. One press makes one jump, however long it is held. */
  jump: boolean;
}

export interface Surface {
  roadGrip: number;
  offroadGrip: number;
  offroadDrag: number;
}

export interface AIProfile {
  skill: number;
  aggression: number;
  laneBias: number;
  speedMul: number;
}

export type WeaponLevels = Record<WeaponId, number>;

/** A level for every weapon, so adding a weapon never means touching each place that lists them. */
export function mapWeaponLevels(level: (id: WeaponId) => number): WeaponLevels {
  const levels = {} as WeaponLevels;
  for (const id of WEAPON_ORDER) levels[id] = level(id);
  return levels;
}

export interface CarSetup {
  index: number;
  name: string;
  color: string;
  number: number;
  modelId: CarModelId;
  upgrades: UpgradeLevels;
  front: WeaponId;
  rear: WeaponId;
  /** What the drop key carries: mines, or bombs or oil slicks. */
  mine: WeaponId;
  levels: WeaponLevels;
  human: boolean;
  ai: AIProfile;
  /** Special wheels fitted: the ground never slows the car down. */
  wheels?: boolean;
  /** Canisters of nitro on board (at most MAX_NITRO). */
  nitro?: number;
  /** Turbo jumps on board (at most MAX_JUMPS). */
  jumps?: number;
  /** How much of its full armor the car starts with (1 for all of it): its condition. Only a hardcore championship starts a car damaged. */
  condition?: number;
}

/**
 * The velocity of a car the moment it takes off: the turbo kick makes it leave a little faster than it was going, and a car
 * that is slow or standing is kicked forward along its nose, so a jump always gets somewhere.
 */
export function launchVelocity(vx: number, vy: number, angle: number, out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
  if (Math.hypot(vx, vy) * JUMP_BOOST >= JUMP_MIN_SPEED) {
    out.x = vx * JUMP_BOOST;
    out.y = vy * JUMP_BOOST;
  } else {
    out.x = Math.cos(angle) * JUMP_MIN_SPEED;
    out.y = Math.sin(angle) * JUMP_MIN_SPEED;
  }
  return out;
}

const YAW_RESPONSE = 14;
const SLIP_PEAK = 0.15;
const REVERSE_ACCEL = 330;
const REVERSE_MAX = 190;
const SPIN_RATE = 9;
const MAX_SPEED = 1500;

export type CarState = 'racing' | 'wrecked';

export class Car {
  readonly index: number;
  readonly name: string;
  readonly color: string;
  readonly number: number;
  readonly modelId: CarModelId;
  readonly human: boolean;
  readonly ai: AIProfile;
  spec: CarSpec;

  x = 0;
  y = 0;
  angle = 0;
  vx = 0;
  vy = 0;
  w = 0;
  px = 0;
  py = 0;
  pa = 0;

  input: CarInput = { throttle: 0, brake: 0, steer: 0, front: false, rear: false, mine: false, nitro: false, jump: false };

  front: WeaponId;
  rear: WeaponId;
  /** The weapon on the drop key (the `mine` slot). */
  mine: WeaponId;
  levels: WeaponLevels;
  ammo: Record<SlotId, number> = { front: 0, rear: 0, mine: 0 };
  cooldown: Record<SlotId, number> = { front: 0, rear: 0, mine: 0 };
  muzzleFlip = 1;
  /** Seconds since each slot last fired (for muzzle flashes). */
  firedAgo: Record<SlotId, number> = { front: 9, rear: 9, mine: 9 };

  hp: number;
  state: CarState = 'racing';
  wreckTimer = 0;
  invuln = 0;
  spin = 0;
  spinDir = 1;
  /** Seconds during which oil can't spin the car out again, so one slick never chains into endless spins. */
  slick = 0;
  flash = 0;
  /** Seconds left of the all-terrain tires power-up: while it lasts, rough ground grips and drags like the road. */
  terrain = 0;
  /** Special wheels from the garage: the same as the tires power-up, but for good. */
  readonly wheels: boolean;
  /** Canisters of nitro left. */
  nitro: number;
  /** How many canisters the car started the race with: the HUD only shows a nitro gauge to those who brought some. */
  readonly nitroStart: number;
  /** Seconds left of the canister that is burning now (0 when none is). */
  nitroTime = 0;
  /** Seconds left of the push of a boost strip (see `pads.ts`): as strong as a canister of nitro, and it costs none. */
  boost = 0;
  /** Whether the nitro key was down at the last step, so that holding it burns one canister and not all of them. */
  nitroKey = false;
  /** Seconds left of the magnetic shield: while it is up, no weapon hurts or moves the car. */
  shield = 0;
  /** Seconds since the shield last stopped something, for the glow. */
  shieldHitAgo = 9;
  /** Turbo jumps left. */
  jumps: number;
  /** How many the car started the race with: the HUD only shows a jump panel to those who brought some. */
  readonly jumpsStart: number;
  /** Seconds left in the air; 0 on the ground. In the air nothing touches the car and the car touches nothing. */
  air = 0;
  /** Set on the step a jump ends, so that the race can announce the landing. */
  landed = false;
  /** Whether the jump key was down at the last step, so that holding it makes one jump and not five. */
  jumpKey = false;
  /** Seconds before the car can set off another pad: crossing one counts once. */
  padCool = 0;
  /** The patch of mud or ice the car is on, which the race sets at every step (null on clean road). */
  patch: PatchKind | null = null;
  /** What the car did in the race, for the career statistics of whoever drives it: boost strips driven over, ramps taken, mystery crates opened. */
  boosts = 0;
  ramps = 0;
  crates = 0;
  lastHitBy = -1;

  loc = new TrackLocation();
  seg = 0;
  lap = -1;
  maxLap = -1;
  lastS = 0;
  progress = 0;
  lapStart = 0;
  lapTimes: number[] = [];
  bestLap = Infinity;
  finished = false;
  finishTime = 0;
  /** Armor share (0-1) at the moment the car crossed the line: what hits it on autopilot afterwards is not billed to the player. */
  finishCondition?: number;
  /** How often the car had been wrecked when it crossed the line: a wreck on the autopilot after that does not spoil a clean win. */
  finishWrecks?: number;
  finishPos = 0;
  position = 0;
  /** Set once the human's car crosses the line so the computer takes over. */
  autopilot = false;
  /** Whether the car is out of the race for good: a wreck that is never put back on the road (see `Race.wrecksOut`). */
  out = false;
  /** The order the cars went out in, 1 for the first: of two cars that are out, the one that lasted longer ranks higher. */
  outOrder = 0;
  /** The race time at which the car went out. */
  outAt = 0;

  kills = 0;
  wrecks = 0;
  cash = 0;
  damageDealt = 0;

  speed = 0;
  slip = 0;
  skid = 0;
  offroad = false;
  steerVis = 0;

  constructor(setup: CarSetup, spec: CarSpec) {
    this.index = setup.index;
    this.name = setup.name;
    this.color = setup.color;
    this.number = setup.number;
    this.modelId = setup.modelId;
    this.human = setup.human;
    this.ai = setup.ai;
    this.spec = spec;
    this.front = setup.front;
    this.rear = setup.rear;
    this.mine = setup.mine;
    this.levels = { ...setup.levels };
    this.wheels = setup.wheels ?? false;
    this.nitro = clamp(Math.floor(setup.nitro ?? 0), 0, MAX_NITRO);
    this.nitroStart = this.nitro;
    this.jumps = clamp(Math.floor(setup.jumps ?? 0), 0, MAX_JUMPS);
    this.jumpsStart = this.jumps;
    this.hp = spec.maxHp * clamp(setup.condition ?? 1, 0.05, 1);
    this.refillAmmo();
  }

  get radius(): number {
    return this.spec.radius;
  }

  /** Seconds left of whatever is pushing the car at full power: a burning canister of nitro, or a boost strip. */
  get pushTime(): number {
    return Math.max(this.nitroTime, this.boost);
  }

  weaponId(slot: SlotId): WeaponId {
    return this[slot];
  }

  stats(slot: SlotId): WeaponStats {
    const id = this.weaponId(slot);
    return weaponStats(id, this.levels[id]);
  }

  refillAmmo(fraction = 1): void {
    for (const slot of ['front', 'rear', 'mine'] as const) {
      const max = this.stats(slot).maxAmmo;
      this.ammo[slot] = fraction >= 1 ? max : Math.min(max, this.ammo[slot] + Math.ceil(max * fraction));
    }
  }

  /** Swaps the weapons in the middle of a race (practice mode) and loads them. */
  setLoadout(front: WeaponId, rear: WeaponId, mine: WeaponId, levels: WeaponLevels): void {
    this.front = front;
    this.rear = rear;
    this.mine = mine;
    this.levels = { ...levels };
    this.cooldown.front = 0;
    this.cooldown.rear = 0;
    this.cooldown.mine = 0;
    this.refillAmmo();
  }

  /**
   * Lights a canister of nitro. Fails when there is none left, or when one is still burning (its last moments, which
   * fade out anyway, do not count: a second press then starts the next canister right away).
   */
  igniteNitro(): boolean {
    if (this.state !== 'racing' || this.nitro <= 0 || this.nitroTime > NITRO_FADE) return false;
    this.nitro--;
    this.nitroTime = NITRO_TIME;
    return true;
  }

  /**
   * Takes off. The car leaves with a turbo kick (see `launchVelocity`) and flies on the way it was going for JUMP_TIME seconds,
   * unable to steer or push, and out of reach of the cars, the walls and what lies on the road. Fails when there is no charge
   * left, in the air already, or when the car is spinning or wrecked.
   */
  igniteJump(): boolean {
    if (this.jumps <= 0 || !this.launch()) return false;
    this.jumps--;
    return true;
  }

  /**
   * Takes off, as a turbo jump does but without using up a charge. A ramp (`along` is the way it runs) throws the car up
   * along its own length, whichever way the car came at it, so that the flight keeps to the road. Fails when the car is
   * in the air already, spinning or wrecked.
   */
  launch(along?: number): boolean {
    if (this.state !== 'racing' || this.air > 0 || this.spin > 0) return false;
    this.air = JUMP_TIME;
    let heading = this.angle;
    if (along !== undefined) {
      const reach = Math.max(0, this.vx * Math.cos(along) + this.vy * Math.sin(along));
      this.vx = Math.cos(along) * reach;
      this.vy = Math.sin(along) * reach;
      heading = along;
    }
    const v = launchVelocity(this.vx, this.vy, heading);
    this.vx = v.x;
    this.vy = v.y;
    return true;
  }

  place(x: number, y: number, angle: number): void {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.px = x;
    this.py = y;
    this.pa = angle;
    this.vx = 0;
    this.vy = 0;
    this.w = 0;
  }

  /** Front (sign = 1) or rear (sign = -1) capsule end centre. */
  endX(sign: number): number {
    return this.x + Math.cos(this.angle) * this.spec.half * sign;
  }

  endY(sign: number): number {
    return this.y + Math.sin(this.angle) * this.spec.half * sign;
  }

  /** Advance the car's own dynamics by dt. Collisions are resolved separately. */
  integrate(dt: number, surf: Surface): void {
    this.px = this.x;
    this.py = this.y;
    this.pa = this.angle;

    const spec = this.spec;
    const onRoad = this.loc.dist <= this.loc.hw + 3;
    // Mud is rough ground laid on the road, so it counts as off-road for the dust and the HUD, and the tires that cope with the grass cope with it.
    const mud = this.patch === 'mud';
    this.offroad = (!onRoad || mud) && this.air <= 0;
    // All-terrain tires and special wheels make every surface behave like the road. `offroad` stays true to the map, for the effects.
    const firm = (onRoad && !mud) || this.terrain > 0 || this.wheels;
    // Ice takes the grip away from everybody, whatever they drive on.
    const surfGrip = (firm ? surf.roadGrip : surf.offroadGrip) * (this.patch === 'ice' ? ICE_GRIP : 1);
    const extraDrag = firm ? 0 : surf.offroadDrag * spec.offroadFactor;

    this.cooldown.front = Math.max(0, this.cooldown.front - dt);
    this.cooldown.rear = Math.max(0, this.cooldown.rear - dt);
    this.cooldown.mine = Math.max(0, this.cooldown.mine - dt);
    this.firedAgo.front += dt;
    this.firedAgo.rear += dt;
    this.firedAgo.mine += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.nitroTime = Math.max(0, this.nitroTime - dt);
    this.boost = Math.max(0, this.boost - dt);
    this.terrain = Math.max(0, this.terrain - dt);
    this.shield = Math.max(0, this.shield - dt);
    this.shieldHitAgo += dt;
    this.slick = Math.max(0, this.slick - dt);
    if (this.spin > 0) this.spin = Math.max(0, this.spin - dt);

    const wrecked = this.state === 'wrecked';
    if (this.air > 0 && !wrecked) {
      // Up in the air nothing grips: the car coasts on, steady, with whatever speed and spin it took off with.
      this.air = Math.max(0, this.air - dt);
      this.w *= Math.exp(-4 * dt);
      this.angle += this.w * dt;
      this.steerVis += (0 - this.steerVis) * Math.min(1, 6 * dt);
      this.slip = 0;
      this.skid = 0;
      this.speed = Math.min(Math.hypot(this.vx, this.vy), MAX_SPEED);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.air === 0) this.landed = true;
      return;
    }
    let throttle = this.input.throttle;
    let brake = this.input.brake;
    let steer = this.input.steer;
    if (wrecked || this.spin > 0) {
      throttle = 0;
      brake = 0;
      steer = 0;
    }
    if (brake > 0) throttle = 0;
    // Nitro pushes at full power whatever the pedal says. Braking still wins, so the driver (or the driving aid) can
    // bring the car down for a corner. The last moments of a burn fade out instead of cutting off.
    const push = this.pushTime;
    const burn = push > 0 && !wrecked && this.spin <= 0 ? Math.min(1, push / NITRO_FADE) : 0;
    if (burn > 0 && brake <= 0) throttle = 1;

    let c = Math.cos(this.angle);
    let s = Math.sin(this.angle);
    let vf = this.vx * c + this.vy * s;
    const vAbs = Math.abs(vf);

    let wDes = 0;
    if (this.spin > 0) {
      wDes = this.spinDir * SPIN_RATE * Math.min(1, this.spin / 0.35);
    } else if (!wrecked) {
      // Braking uses up some of the tyres' grip and so leaves less for turning (here a little; the sideways force below loses 30%).
      const braking = brake > 0 && vf > 15 ? brake : 0;
      const gripLimit = spec.grip * surfGrip * 0.92 * (1 - TUNING.brakeYaw * braking);
      const wMax = Math.min(
        maxTurnRate(spec),
        Math.max((vAbs * spec.steer) / TUNING.turnRadius, TUNING.minTurnRate),
        gripLimit / Math.max(vAbs, 90),
      );
      wDes = steer * wMax * clamp(vAbs / 45, 0, 1) * (vf < 0 ? -1 : 1);
    }
    const response = YAW_RESPONSE * (0.55 + 0.45 * surfGrip);
    this.w += (wDes - this.w) * Math.min(1, response * dt);
    if (wrecked) this.w *= Math.exp(-2.5 * dt);
    this.angle += this.w * dt;
    this.steerVis += (steer - this.steerVis) * Math.min(1, 12 * dt);

    c = Math.cos(this.angle);
    s = Math.sin(this.angle);
    vf = this.vx * c + this.vy * s;
    let vr = -this.vx * s + this.vy * c;

    const hpRatio = clamp(this.hp / (spec.maxHp * 0.3), 0, 1);
    const powerFactor = 0.85 + 0.15 * hpRatio;
    const vmax = spec.topSpeed * (1 + (NITRO_SPEED - 1) * burn) * (0.94 + 0.06 * hpRatio);

    let a = 0;
    if (throttle > 0) {
      a =
        vf < -5
          ? spec.brake * 0.8 * throttle
          : spec.accel * (1 + (NITRO_ACCEL - 1) * burn) * throttle * powerFactor * clamp(1 - vf / vmax, -0.6, 1);
    }
    let brakeEffect = 0;
    if (brake > 0) {
      if (vf > 15) {
        vf = Math.max(0, vf - spec.brake * brake * (0.55 + 0.45 * surfGrip) * dt);
        brakeEffect = brake;
      } else if (vf > -REVERSE_MAX) {
        a -= REVERSE_ACCEL * brake;
      }
    }
    if (throttle <= 0 && brake <= 0 && !wrecked) {
      const decel = Math.min(Math.abs(vf), (60 + 0.25 * Math.abs(vf)) * dt);
      vf -= Math.sign(vf) * decel;
    }
    a -= extraDrag * vf;
    vf += a * dt;
    if (this.spin > 0) vf *= Math.exp(-1.2 * dt);
    if (wrecked) vf *= Math.exp(-1.6 * dt);

    const aMax = spec.grip * surfGrip * (this.spin > 0 ? 0.4 : 1) * (1 - 0.3 * brakeEffect);
    const vlong = Math.max(Math.abs(vf), 60);
    const beta = Math.atan2(vr, vlong);
    const overSlip = clamp((Math.abs(beta) - 1.2 * SLIP_PEAK) / SLIP_PEAK, 0, 1);
    vr += -aMax * (1 - 0.06 * overSlip) * Math.tanh(beta / SLIP_PEAK) * dt;
    if (Math.abs(vf) < 30) vr *= Math.exp(-6 * dt);

    this.slip = beta;
    this.skid = Math.abs(vf) > 110 ? clamp((Math.abs(beta) - 0.1) / 0.18, 0, 1) : 0;
    if (brakeEffect > 0.85 && Math.abs(vf) > 220) this.skid = Math.max(this.skid, 0.6);

    this.vx = vf * c - vr * s;
    this.vy = vf * s + vr * c;
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > MAX_SPEED) {
      this.vx *= MAX_SPEED / sp;
      this.vy *= MAX_SPEED / sp;
    }
    this.speed = Math.min(sp, MAX_SPEED);

    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }
}
