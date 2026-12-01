import { clamp, moveToward } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import { AIDriver } from './ai';
import { Car, buildSpec, maxTurnRate, type CarSetup, type Surface } from './car';
import { ALL_TERRAIN_TIME, DIFFICULTIES, KILL_BOUNTY, MAX_JUMPS, MAX_NITRO, SHIELD_TIME, SIM_DT, THEMES, type Difficulty, type SlotId, type WeaponId } from './data';
import { collideCars, collideWalls, makeContact } from './physics';
import { BOOST_TIME, PAD_COOLDOWN, isPatch, onPad, onPatch, placePads, placePatches, type Pad, type Patch, type PatchKind } from './pads';
import { cornerSpeedLimit } from './planning';
import { Track, TrackLocation, TrackPoint } from './track';
import { TUNING } from './tuning';
import { damageCar, fireWeapon, updateProjectiles } from './weapons';

export type RacePhase = 'countdown' | 'running' | 'over';
export type PickupKind = 'ammo' | 'cash' | 'repair' | 'tires' | 'mystery';
/** What a mystery crate can hold: a magnetic shield, a free turbo, armor, full magazines or cash. */
export type MysteryPrize = 'shield' | 'turbo' | 'repair' | 'ammo' | 'cash';
export type HitSource = WeaponId | 'ram' | 'wall';

export interface Projectile {
  id: number;
  kind: 'bullet' | 'missile' | 'mine' | 'bomb' | 'plasma' | 'flame' | 'oil';
  owner: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  px: number;
  py: number;
  angle: number;
  life: number;
  age: number;
  damage: number;
  radius: number;
  target: number;
  hint: number;
  slot: SlotId;
}

export interface Beam {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ttl: number;
  maxTtl: number;
  owner: number;
  hit: boolean;
}

export interface Pickup {
  kind: PickupKind;
  x: number;
  y: number;
  active: boolean;
  respawn: number;
  value: number;
}

export type RaceEvent =
  | { type: 'countdown'; n: number }
  | { type: 'go' }
  | { type: 'shot'; weapon: WeaponId; slot: SlotId; car: number; x: number; y: number }
  | { type: 'explosion'; x: number; y: number; radius: number; weapon?: WeaponId }
  | { type: 'hit'; x: number; y: number; car: number; source: HitSource; damage: number }
  | { type: 'spark'; x: number; y: number }
  | { type: 'impact'; x: number; y: number; car: number; strength: number; wall: boolean }
  | { type: 'wreck'; car: number; by: number; x: number; y: number; source?: HitSource }
  | { type: 'pickup'; car: number; kind: PickupKind; x: number; y: number; value: number }
  /** A car opens a mystery crate: `amount` is the seconds of a shield or a turbo, the share of the armor put back, or the cash (nothing for full magazines). */
  | { type: 'mystery'; car: number; prize: MysteryPrize; amount: number; x: number; y: number }
  | { type: 'lap'; car: number; lap: number; time: number; best: boolean }
  | { type: 'finish'; car: number; position: number }
  | { type: 'respawn'; car: number; x: number; y: number }
  | { type: 'spin'; car: number }
  /** A magnetic shield stopped a shot; (x, y) is the spot on the bubble. */
  | { type: 'shield'; car: number; x: number; y: number; source: HitSource }
  | { type: 'nitro'; car: number; x: number; y: number }
  /** A car drives over a boost strip and is pushed like a burning canister of nitro, at no cost. */
  | { type: 'boost'; car: number; x: number; y: number }
  /** A car drives up a ramp and takes off (it lands as after a turbo jump, and `land` says so). */
  | { type: 'ramp'; car: number; x: number; y: number }
  /** A car drives onto a patch of mud or ice (said once, not again for a moment however often it crosses the edge). */
  | { type: 'patch'; car: number; kind: PatchKind; x: number; y: number }
  /** A car takes off on a turbo jump, and (a moment later) lands; `speed` is how fast it comes down. */
  | { type: 'jump'; car: number; x: number; y: number }
  | { type: 'land'; car: number; x: number; y: number; speed: number }
  /** The race is over because this car is the last one that has not been wrecked (and nobody has crossed the line). */
  | { type: 'survivor'; car: number };

export interface HumanKeys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  front: boolean;
  rear: boolean;
  mine: boolean;
  nitro: boolean;
  jump: boolean;
  /** Analog steering from a game pad stick (-1 full left, 1 full right), or null to steer with the left and right keys. */
  stick: number | null;
}

export function emptyKeys(): HumanKeys {
  return { up: false, down: false, left: false, right: false, front: false, rear: false, mine: false, nitro: false, jump: false, stick: null };
}

/** One person at the controls of a car. */
export interface HumanDriver {
  readonly car: Car;
  /** Which player this is: 0 for the first, in the order of the cars. */
  readonly player: number;
  /** What the player is pressing right now. Whoever owns the input device writes it every frame. */
  readonly keys: HumanKeys;
  /** Where the steering wheel is, from -1 (full left) to 1: it eases towards what the keys ask for. */
  steer: number;
  /** Seconds left that the driving aid is visibly braking for this player (drives the HUD indicator). */
  assisting: number;
}

/** A practice session: an endless race against computer cars that stand in as targets. */
export interface PracticeSettings {
  /** Whether the computer cars shoot back. */
  fightBack: boolean;
}

export interface RaceConfig {
  track: Track;
  laps: number;
  setups: CarSetup[];
  /** Car indices from pole position to the back of the grid. */
  grid: number[];
  seed: number;
  difficulty: Difficulty;
  /** Driving aid for the human: brake automatically before a corner that would be taken too fast. */
  assist?: boolean;
  /** Turns the race into a practice session: it never ends, the humans never run out of ammunition. */
  practice?: PracticeSettings;
  /** A wrecked car is out of the race for good instead of coming back after a few seconds. */
  wrecksOut?: boolean;
  /** Boost strips and ramps on the straights of the track (see `pads.ts`). */
  pads?: boolean;
  /** Mystery crates on the road (see `makeMystery`). Never in practice. */
  mystery?: boolean;
  /** Patches of mud and ice on the straights (see `pads.ts`). Never in practice. */
  hazards?: boolean;
}

export interface RaceResultEntry {
  car: number;
  name: string;
  color: string;
  position: number;
  finished: boolean;
  /** Wrecked in a race where wrecks stay out: the car did not last. */
  out: boolean;
  /** The race ended because this was the last car that was not out, before anybody reached the line. */
  survived: boolean;
  time: number;
  bestLap: number;
  fastestLap: boolean;
  kills: number;
  cash: number;
  lapsDone: number;
  /** Canisters of nitro the car still has, which carry over to the next race of a championship. */
  nitroLeft: number;
  /** The same for the turbo jumps. */
  jumpsLeft: number;
  /** How much of its full armor the car has left, its condition, as it crossed the line (a car that is wrecked counts as put back on the road). */
  conditionLeft?: number;
  /** For the career statistics: how often the car was wrecked (up to the flag, if it finished), and the boost strips, ramps and mystery crates it took. */
  wrecks?: number;
  boosts?: number;
  ramps?: number;
  crates?: number;
}

export const COUNTDOWN_TIME = 4;
const FINISH_GRACE = 9;
const MAX_RACE_TIME = 900;
/** A wrecked car that is put back on the road has this share of its full armor. */
export const RESPAWN_CONDITION = 0.65;
const conditionNow = (car: Car): number => (car.state === 'wrecked' ? RESPAWN_CONDITION : clamp(car.hp / car.spec.maxHp, 0, 1));
/** Seconds a wrecked car lies burning before it is put back on the road (or, where wrecks stay out, for ever). A plasma hit keeps it out for longer: see below. */
export const WRECK_TIME = 2.0;
/** A plasma hit is a clean kill: the victim stays out for longer than after any other kind of wreck. */
export const PLASMA_WRECK_TIME = 3.6;
/** In practice the computer cars drive slower, so a player can catch them and test weapons on them. */
const PRACTICE_PACE = 0.8;
/** A car that comes down this far beyond the barrier (units) is put back on the road instead of pushed back. */
const FAR_LANDING = 250;
/** Seconds before a pickup somebody took is back on the road. The tires stay away longer: they are worth more. */
export const PICKUP_RESPAWN = 14;
export const TIRES_RESPAWN = 24;
/** What the crates on the road give: one of these amounts of cash, this share of every magazine, this share of the armor. */
export const CASH_CRATES: readonly number[] = [100, 150, 250];
export const AMMO_CRATE_SHARE = 0.5;
export const REPAIR_CRATE_SHARE = 0.35;
/**
 * The mystery crates: one lies every few thousand units, off the usual crates and the pads, and comes back after a while. What
 * is in it is drawn when a car opens it, by these weights (a share of the draws, they need not add up to anything). Every prize
 * is used on the spot and none touches what a car carries from race to race (nitro, jumps), so a season is not thrown off.
 */
export const MYSTERY_RESPAWN = 20;
export const MYSTERY_PRIZES: readonly { prize: MysteryPrize; weight: number }[] = [
  { prize: 'turbo', weight: 26 },
  { prize: 'shield', weight: 22 },
  { prize: 'repair', weight: 18 },
  { prize: 'ammo', weight: 18 },
  { prize: 'cash', weight: 16 },
];
/** Seconds of the free turbo (it pushes like a boost strip, only longer), and the share of the armor the repair puts back; a shield lasts as long as the usual one. */
export const MYSTERY_TURBO_TIME = 3;
export const MYSTERY_REPAIR_SHARE = 0.6;
export const MYSTERY_CASH: readonly number[] = [300, 500, 800];
/** Mystery crates keep this far from the start and from the grid, and from every other crate, pad and patch. */
const MYSTERY_START_CLEAR = 900;
const MYSTERY_GRID_CLEAR = 1500;
const MYSTERY_CROWD = 100;

export class Race {
  readonly track: Track;
  readonly laps: number;
  readonly cars: Car[] = [];
  readonly surface: Surface;
  readonly difficulty: Difficulty;
  readonly aiSpeed: number;
  readonly catchUp: number;
  readonly rng: Rng;
  /** Whether the humans' driving aid is on. It can be switched during a race. */
  assist: boolean;
  /** Set for a practice session. */
  readonly practice: PracticeSettings | null;
  /** Whether a wrecked car is out for good (a single race can be played that way). */
  readonly wrecksOut: boolean;

  projectiles: Projectile[] = [];
  beams: Beam[] = [];
  pickups: Pickup[] = [];
  /** The boost strips and ramps on the road, from the start of the lap to its end. */
  readonly pads: Pad[] = [];
  order: Car[] = [];
  phase: RacePhase = 'countdown';
  countdown = COUNTDOWN_TIME;
  time = 0;
  /** The people playing, in player order. Empty for a race between computer drivers only. */
  readonly humans: HumanDriver[] = [];
  onEvent: ((e: RaceEvent) => void) | null = null;
  finishedCount = 0;
  nextProjectileId = 1;
  /** The car that won by being the last one that was not out, when that is how the race ended. */
  survivor: Car | null = null;

  private readonly humanAt: (HumanDriver | undefined)[] = [];
  private drivers: AIDriver[] = [];
  private finishGrace = 0;
  private skipRequested = false;
  /** The patches of mud and ice among the pads, and when (race time) each car was last told it drove onto one. */
  private patches: Patch[] = [];
  private readonly patchSaid: number[] = [];
  private readonly mysteryRng: Rng;
  private outCount = 0;
  private readonly contact = makeContact();
  private readonly tmpLoc = new TrackLocation();
  private readonly tmpPt = new TrackPoint();

  constructor(cfg: RaceConfig) {
    this.track = cfg.track;
    this.laps = cfg.laps;
    this.difficulty = cfg.difficulty;
    const diff = DIFFICULTIES[cfg.difficulty];
    this.practice = cfg.practice ?? null;
    this.wrecksOut = !!cfg.wrecksOut && !this.practice;
    this.aiSpeed = diff.aiSpeed * (this.practice ? PRACTICE_PACE : 1);
    this.catchUp = diff.catchUp;
    this.rng = new Rng(hashInts(cfg.seed, 0xace));
    this.mysteryRng = new Rng(hashInts(cfg.seed, 0x3f8));
    this.assist = cfg.assist ?? false;
    const theme = THEMES[cfg.track.theme];
    this.surface = { roadGrip: theme.roadGrip, offroadGrip: theme.offroadGrip, offroadDrag: theme.offroadDrag };

    const setups = [...cfg.setups].sort((a, b) => a.index - b.index);
    for (const setup of setups) {
      const car = new Car(setup, buildSpec(setup.modelId, setup.upgrades));
      this.cars.push(car);
      if (setup.human) {
        const human: HumanDriver = { car, player: this.humans.length, keys: emptyKeys(), steer: 0, assisting: 0 };
        this.humans.push(human);
        this.humanAt[car.index] = human;
      }
    }

    cfg.grid.forEach((carIndex, slotIndex) => {
      const car = this.cars[carIndex]!;
      const slot = cfg.track.gridSlot(slotIndex);
      car.place(slot.x, slot.y, slot.angle);
      cfg.track.locate(car.x, car.y, -1, car.loc);
      car.seg = car.loc.seg;
      car.lastS = car.loc.s;
      car.progress = -cfg.track.length + car.loc.s;
    });

    for (const car of this.cars) this.drivers[car.index] = new AIDriver(car, this);
    this.makePickups(cfg.seed);
    if (cfg.pads) this.pads.push(...placePads(this.track, cfg.seed));
    // The newest things come last and have dice of their own, so that a race without them is the race it always was.
    if (cfg.hazards && !this.practice) {
      this.pads.push(...placePatches(this.track, cfg.seed, this.pads));
      this.pads.sort((a, b) => a.s - b.s);
      this.patches = this.pads.filter(isPatch);
    }
    if (cfg.mystery && !this.practice) this.makeMystery(cfg.seed);
    this.sortOrder();
  }

  emit(e: RaceEvent): void {
    if (this.onEvent) this.onEvent(e);
  }

  /** The person driving `car`, or undefined for a computer driver. */
  humanOf(car: Car): HumanDriver | undefined {
    return this.humanAt[car.index];
  }

  /** The human whose position on the track is closest to `progress` (the computer drivers adapt to them), or null. */
  nearestHuman(progress: number): Car | null {
    let best: Car | null = null;
    let bestGap = Infinity;
    for (const { car } of this.humans) {
      const gap = Math.abs(car.progress - progress);
      if (gap < bestGap) {
        bestGap = gap;
        best = car;
      }
    }
    return best;
  }

  /** Jump to the results once every human has finished. */
  skip(): void {
    this.skipRequested = true;
  }

  /** Whether every human has finished or is out for good: there is nothing left for them to do in the race. */
  get humansDone(): boolean {
    return this.humans.length > 0 && this.humans.every((h) => h.car.finished || h.car.out);
  }

  step(dt: number = SIM_DT): void {
    if (this.phase === 'countdown') {
      this.stepCountdown(dt);
      return;
    }
    if (this.phase === 'over') return;

    this.time += dt;
    this.readInputs(dt);
    // Practice is for trying weapons: nobody runs dry, the computer cars included, so a fight stays lively however long it lasts.
    if (this.practice) {
      for (const car of this.cars) {
        car.refillAmmo();
        if (car.human) {
          car.nitro = MAX_NITRO;
          car.jumps = MAX_JUMPS;
        }
      }
    }
    for (const car of this.cars) {
      if (this.patches.length) this.updatePatch(car);
      car.integrate(dt, this.surface);
      if (car.landed) this.land(car);
    }
    this.collide(dt);
    this.updateTracking();
    this.handleWeapons();
    updateProjectiles(this, dt);
    this.updateBeams(dt);
    this.updatePickups(dt);
    this.updatePads(dt);
    this.updateWrecks(dt);
    this.sortOrder();
    this.checkEnd(dt);
  }

  private stepCountdown(dt: number): void {
    const prev = this.countdown;
    this.countdown -= dt;
    for (const n of [3, 2, 1]) {
      if (prev > n && this.countdown <= n) this.emit({ type: 'countdown', n });
    }
    for (const car of this.cars) {
      car.px = car.x;
      car.py = car.y;
      car.pa = car.angle;
    }
    if (this.countdown <= 0) {
      this.countdown = 0;
      this.phase = 'running';
      this.emit({ type: 'go' });
    }
  }

  private readInputs(dt: number): void {
    for (const car of this.cars) {
      const human = this.humanAt[car.index];
      if (human && !car.autopilot) this.readHuman(human, dt);
      else this.drivers[car.index]!.update(dt);
    }
  }

  private readHuman(human: HumanDriver, dt: number): void {
    const { car, keys: k } = human;
    const target = k.stick ?? (k.right ? 1 : 0) - (k.left ? 1 : 0);
    const turningFurther = target !== 0 && (human.steer === 0 || Math.sign(target) === Math.sign(human.steer));
    const rate = target === 0 ? TUNING.steerReturn : turningFurther ? TUNING.steerRise : TUNING.steerReverse;
    human.steer = moveToward(human.steer, target, rate * dt);
    // A curve rather than a straight line: a quick tap nudges the car, only a held key reaches full lock.
    car.input.steer = Math.sign(human.steer) * Math.pow(Math.abs(human.steer), TUNING.steerExpo);
    car.input.throttle = k.up ? 1 : 0;
    car.input.brake = k.down ? 1 : 0;
    car.input.front = k.front;
    car.input.rear = k.rear;
    car.input.mine = k.mine;
    car.input.nitro = k.nitro;
    car.input.jump = k.jump;
    human.assisting = Math.max(0, human.assisting - SIM_DT);
    if (this.assist && !k.down && car.state === 'racing' && car.air <= 0) this.autoBrake(human);
  }

  /** Brakes for a player when the car is clearly too fast for the corner ahead, like a driving aid in a racing game. */
  private autoBrake(human: HumanDriver): void {
    const car = human.car;
    const spec = car.spec;
    const grip = spec.grip * this.surface.roadGrip;
    const limit = cornerSpeedLimit(
      this.track,
      car.loc.seg,
      car.loc.s,
      grip * 0.92,
      spec.brake * TUNING.assistBrake * this.surface.roadGrip,
      Infinity,
      56,
      maxTurnRate(spec) * TUNING.assistYaw,
    );
    const vf = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
    const over = vf - limit * (1 + TUNING.assistMargin);
    if (over <= 0) return;
    car.input.throttle = 0;
    car.input.brake = clamp(over / 45 + 0.25, 0.25, 1);
    human.assisting = 0.25;
  }

  private collide(dt: number): void {
    const cars = this.cars;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i]!;
        const b = cars[j]!;
        // A freshly respawned (flashing, invulnerable) car phases through traffic instead of ramming it, and a car
        // in the air flies over whatever is below.
        if (a.invuln > 0 || b.invuln > 0 || a.air > 0 || b.air > 0) continue;
        const speed = collideCars(a, b, this.contact);
        if (speed <= 0) continue;
        if (speed > 70) {
          this.emit({ type: 'impact', x: this.contact.x, y: this.contact.y, car: a.index, strength: speed, wall: false });
        }
        const base = Math.max(0, speed - 110) * 0.045;
        if (base > 0) {
          // A car that is out for good cannot take credit for what runs into its wreck.
          damageCar(this, a, base * clamp(b.spec.mass / a.spec.mass, 0.5, 2), b.out ? -1 : b.index, 'ram', this.contact.x, this.contact.y);
          damageCar(this, b, base * clamp(a.spec.mass / b.spec.mass, 0.5, 2), a.out ? -1 : a.index, 'ram', this.contact.x, this.contact.y);
        }
      }
    }

    const scrape = Math.exp(-TUNING.wallScrape * dt);
    for (const car of cars) {
      // The barriers are for cars on the ground: one in the air sails over them, and meets them again when it comes down.
      if (car.air > 0) continue;
      const speed = collideWalls(car, this.track, this.tmpLoc, this.contact);
      if (this.contact.touched) {
        car.vx *= scrape;
        car.vy *= scrape;
      }
      if (speed > 90) {
        this.emit({ type: 'impact', x: this.contact.x, y: this.contact.y, car: car.index, strength: speed, wall: true });
      }
      const dmg = Math.max(0, speed - TUNING.wallDamageSpeed) * TUNING.wallDamageRate;
      if (dmg > 0) damageCar(this, car, dmg, -1, 'wall', this.contact.x, this.contact.y);
    }
  }

  private updateTracking(): void {
    const L = this.track.length;
    // Race order, so cars crossing the line within the same tick keep their on-track order.
    for (const car of this.order) {
      // A car in the air stays where it was on the track however far off a bend it flies: it only looks around its own stretch.
      this.track.locate(car.x, car.y, car.seg, car.loc, car.air > 0);
      car.seg = car.loc.seg;
      const s = car.loc.s;
      const ds = s - car.lastS;
      if (ds < -L / 2) {
        car.lap++;
        this.onLineCrossed(car);
      } else if (ds > L / 2) {
        car.lap--;
      }
      car.lastS = s;
      car.progress = car.lap * L + s;
    }
  }

  private onLineCrossed(car: Car): void {
    // A wreck that slides over the line after it went out has not finished anything.
    if (car.out) return;
    if (car.lap <= car.maxLap) return;
    car.maxLap = car.lap;
    // Cars keep circulating after the flag; those extra laps must not affect times or the fastest-lap bonus.
    if (car.finished) return;
    if (car.lap >= 1) {
      const lapTime = this.time - car.lapStart;
      const best = lapTime < car.bestLap;
      if (best) car.bestLap = lapTime;
      car.lapTimes.push(lapTime);
      this.emit({ type: 'lap', car: car.index, lap: car.lap, time: lapTime, best });
    }
    car.lapStart = this.time;
    if (car.lap >= this.laps && !car.finished) {
      car.finished = true;
      car.finishTime = this.time;
      car.finishPos = ++this.finishedCount;
      car.finishCondition = conditionNow(car);
      car.finishWrecks = car.wrecks;
      this.emit({ type: 'finish', car: car.index, position: car.finishPos });
      if (car.human) car.autopilot = true;
    }
  }

  private handleWeapons(): void {
    for (const car of this.cars) {
      const nitro = car.input.nitro;
      const jump = car.input.jump;
      if (car.state !== 'racing') {
        car.nitroKey = nitro;
        car.jumpKey = jump;
        continue;
      }
      if (car.input.front) fireWeapon(this, car, 'front');
      if (car.input.rear) fireWeapon(this, car, 'rear');
      if (car.input.mine) fireWeapon(this, car, 'mine');
      // One canister per press: holding the key down doesn't burn through the lot. The same goes for the jumps.
      if (nitro && !car.nitroKey && car.igniteNitro()) this.emit({ type: 'nitro', car: car.index, x: car.x, y: car.y });
      if (jump && !car.jumpKey && car.igniteJump()) this.emit({ type: 'jump', car: car.index, x: car.x, y: car.y });
      car.nitroKey = nitro;
      car.jumpKey = jump;
    }
  }

  /** A car's jump is over: it is back on the road (or the grass), and the race, and the screen, hear about it. */
  private land(car: Car): void {
    car.landed = false;
    if (car.state !== 'racing') return;
    this.emit({ type: 'land', car: car.index, x: car.x, y: car.y, speed: car.speed });
    // A flight that ends far beyond the barrier (a long one off a bend) puts the car back on the road, as a reset would, rather
    // than push it through the barrier for hundreds of units or take it for a car on another stretch of the track.
    const loc = this.track.locate(car.x, car.y, car.seg, this.tmpLoc, true);
    if (loc.dist > loc.barrier + FAR_LANDING) this.respawn(car, false);
  }

  private updateBeams(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]!;
      b.ttl -= dt;
      if (b.ttl <= 0) this.beams.splice(i, 1);
    }
  }

  private makePickups(seed: number): void {
    const track = this.track;
    const rng = new Rng(hashInts(seed, 0x91c));
    const kinds: PickupKind[] = this.practice ? ['repair', 'tires', 'repair'] : ['ammo', 'cash', 'repair', 'cash', 'tires', 'ammo', 'cash'];
    let s = 750 + rng.range(0, 300);
    let k = rng.int(0, kinds.length - 1);
    while (s < track.length - 900) {
      const kind = kinds[k % kinds.length]!;
      k++;
      const count = rng.int(1, 3);
      const value = kind === 'cash' ? rng.pick(CASH_CRATES) : kind === 'tires' ? ALL_TERRAIN_TIME : 0;
      for (let i = 0; i < count; i++) {
        track.pointAt(s, this.tmpPt);
        const lateral = (i - (count - 1) / 2) * 56;
        this.pickups.push({
          kind,
          x: this.tmpPt.x + this.tmpPt.nx * lateral,
          y: this.tmpPt.y + this.tmpPt.ny * lateral,
          active: true,
          respawn: 0,
          value,
        });
      }
      s += 1250 * rng.range(0.85, 1.25);
    }
  }

  /**
   * The mystery crates: a few along the lap, each in a place that is free (a few tries, then the crate is not put at all). Their
   * dice are their own, so the crates that were always there stay where they were.
   */
  private makeMystery(seed: number): void {
    const track = this.track;
    const rng = new Rng(hashInts(seed, 0x3f7));
    const count = clamp(Math.round(track.length / 4200), 2, 4);
    const from = MYSTERY_START_CLEAR;
    const gap = (track.length - MYSTERY_GRID_CLEAR - from) / count;
    for (let i = 0; i < count; i++) {
      for (let attempt = 0; attempt < 6; attempt++) {
        track.pointAt(from + gap * (i + rng.range(0.2, 0.8)), this.tmpPt);
        const lateral = rng.range(-0.55, 0.55) * this.tmpPt.hw;
        const x = this.tmpPt.x + this.tmpPt.nx * lateral;
        const y = this.tmpPt.y + this.tmpPt.ny * lateral;
        if (this.pickups.some((p) => Math.hypot(p.x - x, p.y - y) < MYSTERY_CROWD)) continue;
        if (this.pads.some((p) => Math.hypot(p.x - x, p.y - y) < p.halfLength + 70)) continue;
        this.pickups.push({ kind: 'mystery', x, y, active: true, respawn: 0, value: 0 });
        break;
      }
    }
  }

  /** A car opens a mystery crate: what is in it is drawn now, by the race's own dice, and takes effect on the spot. */
  private openMystery(car: Car, crate: Pickup): void {
    car.crates++;
    let roll = this.mysteryRng.range(0, MYSTERY_PRIZES.reduce((sum, option) => sum + option.weight, 0));
    let prize = MYSTERY_PRIZES[MYSTERY_PRIZES.length - 1]!.prize;
    for (const option of MYSTERY_PRIZES) {
      if (roll < option.weight) {
        prize = option.prize;
        break;
      }
      roll -= option.weight;
    }
    let amount = 0;
    if (prize === 'shield') {
      amount = SHIELD_TIME;
      if (car.shield <= 0) car.shieldHitAgo = 9;
      car.shield = Math.max(car.shield, amount);
    } else if (prize === 'turbo') {
      amount = MYSTERY_TURBO_TIME;
      car.boost = Math.max(car.boost, amount);
    } else if (prize === 'repair') {
      amount = MYSTERY_REPAIR_SHARE;
      car.hp = Math.min(car.spec.maxHp, car.hp + car.spec.maxHp * amount);
    } else if (prize === 'ammo') {
      car.refillAmmo();
    } else {
      amount = this.mysteryRng.pick(MYSTERY_CASH);
      car.cash += amount;
    }
    this.emit({ type: 'mystery', car: car.index, prize, amount, x: crate.x, y: crate.y });
  }

  /** The patch of mud or ice a car is on right now (none for a car in the air or out of the race), and the moment it drives onto one is announced. */
  private updatePatch(car: Car): void {
    const was = car.patch;
    let now: PatchKind | null = null;
    if (car.state === 'racing' && car.air <= 0) {
      for (const patch of this.patches) {
        if (onPatch(patch, car.x, car.y)) {
          now = patch.kind;
          break;
        }
      }
    }
    car.patch = now;
    if (now && !was && this.time - (this.patchSaid[car.index] ?? -9) > 1.5) {
      this.patchSaid[car.index] = this.time;
      this.emit({ type: 'patch', car: car.index, kind: now, x: car.x, y: car.y });
    }
  }

  private updatePickups(dt: number): void {
    for (const p of this.pickups) {
      if (!p.active) {
        p.respawn -= dt;
        if (p.respawn <= 0) p.active = true;
        continue;
      }
      for (const car of this.cars) {
        if (car.state !== 'racing' || car.air > 0) continue;
        const dx = car.x - p.x;
        const dy = car.y - p.y;
        if (dx * dx + dy * dy > 36 * 36) continue;
        p.active = false;
        p.respawn = p.kind === 'tires' ? TIRES_RESPAWN : p.kind === 'mystery' ? MYSTERY_RESPAWN : PICKUP_RESPAWN;
        if (p.kind === 'mystery') {
          this.openMystery(car, p);
          break;
        }
        if (p.kind === 'ammo') car.refillAmmo(AMMO_CRATE_SHARE);
        else if (p.kind === 'repair') car.hp = Math.min(car.spec.maxHp, car.hp + car.spec.maxHp * REPAIR_CRATE_SHARE);
        // A second pair of tires starts the time over; it does not add to what is left.
        else if (p.kind === 'tires') car.terrain = ALL_TERRAIN_TIME;
        else car.cash += p.value;
        this.emit({ type: 'pickup', car: car.index, kind: p.kind, x: p.x, y: p.y, value: p.value });
        break;
      }
    }
  }

  /**
   * A car driving along a pad sets it off: a boost strip lights the nitro for a moment (it costs no canister), a ramp
   * throws the car into a jump along the road (it costs no charge). Cars in the air, spinning or wrecked, and cars that
   * are done, pass over.
   */
  private updatePads(dt: number): void {
    if (!this.pads.length) return;
    for (const car of this.cars) {
      car.padCool = Math.max(0, car.padCool - dt);
      if (car.padCool > 0 || car.state !== 'racing' || car.air > 0 || car.spin > 0 || car.finished) continue;
      for (const pad of this.pads) {
        if (isPatch(pad) || !onPad(pad, car.x, car.y, car.vx, car.vy)) continue;
        car.padCool = PAD_COOLDOWN;
        if (pad.kind === 'boost') {
          car.boost = Math.max(car.boost, BOOST_TIME);
          car.boosts++;
          this.emit({ type: 'boost', car: car.index, x: car.x, y: car.y });
        } else if (car.launch(pad.angle)) {
          car.ramps++;
          this.emit({ type: 'ramp', car: car.index, x: car.x, y: car.y });
        }
        break;
      }
    }
  }

  private updateWrecks(dt: number): void {
    for (const car of this.cars) {
      // A car that is out stays where it is, burning, for the rest of the race.
      if (car.state !== 'wrecked' || car.out) continue;
      car.wreckTimer -= dt;
      if (car.wreckTimer <= 0) this.respawn(car, true);
    }
  }

  wreck(car: Car, by: number, source?: HitSource): void {
    car.state = 'wrecked';
    car.wreckTimer = source === 'plasma' ? PLASMA_WRECK_TIME : WRECK_TIME;
    car.hp = 0;
    car.wrecks++;
    // The tires go up in the explosion with everything else, and so do the shield, a burning canister and a jump in progress.
    car.terrain = 0;
    car.shield = 0;
    car.nitroTime = 0;
    car.boost = 0;
    car.air = 0;
    car.landed = false;
    car.input.front = false;
    car.input.rear = false;
    car.input.mine = false;
    car.input.nitro = false;
    car.input.jump = false;
    // Where wrecks stay out, a car is out for good; one that has crossed the line is done racing anyway and comes back as usual.
    if (this.wrecksOut && !car.finished && !car.out) {
      car.out = true;
      car.outOrder = ++this.outCount;
      car.outAt = this.time;
    }
    const killer = by >= 0 && by !== car.index ? this.cars[by] : undefined;
    if (killer) {
      killer.kills++;
      killer.cash += KILL_BOUNTY;
    }
    this.emit({ type: 'wreck', car: car.index, by: killer ? killer.index : -1, x: car.x, y: car.y, source });
  }

  /** Put a car back on the road slightly behind where it was. */
  respawn(car: Car, repair: boolean): void {
    const track = this.track;
    const back = 70;
    const sNew = car.loc.s - back;
    if (sNew < 0) car.lap--;
    track.pointAt(sNew, this.tmpPt);
    car.place(this.tmpPt.x, this.tmpPt.y, this.tmpPt.angle);
    car.state = 'racing';
    car.spin = 0;
    car.air = 0;
    car.invuln = 2.5;
    car.lastHitBy = -1;
    if (repair) car.hp = car.spec.maxHp * RESPAWN_CONDITION;
    track.locate(car.x, car.y, -1, car.loc);
    car.seg = car.loc.seg;
    car.lastS = car.loc.s;
    car.progress = car.lap * track.length + car.loc.s;
    this.emit({ type: 'respawn', car: car.index, x: car.x, y: car.y });
  }

  /**
   * Finished cars first, in the order they crossed the line. Then the cars still racing, by how far they have got. Last
   * (in a race where wrecks stay out) the cars that are out: the one that lasted longest ahead, and of two that went out
   * in the same moment (a head-on at the end of a duel) the one that had got further.
   */
  private sortOrder(): void {
    const order = this.order.length ? this.order : (this.order = [...this.cars]);
    order.sort((a, b) => {
      if (a.finished && b.finished) return a.finishPos - b.finishPos;
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.out && b.out) return b.outAt - a.outAt || b.progress - a.progress || b.outOrder - a.outOrder;
      if (a.out) return 1;
      if (b.out) return -1;
      return b.progress - a.progress;
    });
    for (let i = 0; i < order.length; i++) order[i]!.position = i + 1;
  }

  /**
   * Ends once every human has finished (or is out) and the rest of the field has had a moment to follow (or the players skip).
   * Where wrecks stay out it also ends when only one car is left that is not out and nobody has reached the line: it wins.
   */
  private checkEnd(dt: number): void {
    if (this.practice) return;
    const allDone = this.cars.every((c) => c.finished || c.out);
    if (this.wrecksOut && !allDone && this.finishedCount === 0) {
      const standing = this.cars.filter((c) => !c.out);
      if (standing.length === 1 && this.cars.length > 1) {
        this.survivor = standing[0]!;
        this.phase = 'over';
        this.emit({ type: 'survivor', car: this.survivor.index });
        return;
      }
    }
    if (this.humans.length) {
      if (this.humansDone) {
        this.finishGrace += dt;
        if (allDone || this.finishGrace > FINISH_GRACE || this.skipRequested) this.phase = 'over';
      }
    } else if (allDone) {
      this.phase = 'over';
    }
    if (this.time > MAX_RACE_TIME) this.phase = 'over';
  }

  results(): RaceResultEntry[] {
    this.sortOrder();
    let fastest = -1;
    let fastestTime = Infinity;
    for (const c of this.cars) {
      if (c.bestLap < fastestTime) {
        fastestTime = c.bestLap;
        fastest = c.index;
      }
    }
    return this.order.map((c, i) => ({
      car: c.index,
      name: c.name,
      color: c.color,
      position: i + 1,
      finished: c.finished,
      out: c.out,
      survived: c === this.survivor,
      time: c.finished ? c.finishTime : 0,
      bestLap: c.bestLap,
      fastestLap: c.index === fastest,
      kills: c.kills,
      cash: c.cash,
      lapsDone: Math.max(0, Math.min(this.laps, c.lap)),
      nitroLeft: c.nitro,
      jumpsLeft: c.jumps,
      conditionLeft: c.finishCondition ?? conditionNow(c),
      wrecks: c.finishWrecks ?? c.wrecks,
      boosts: c.boosts,
      ramps: c.ramps,
      crates: c.crates,
    }));
  }
}
