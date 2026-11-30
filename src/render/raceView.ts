import type { AudioEngine, EngineFeed } from '../core/audio';
import { clamp, lerp, wrapAngle } from '../core/math';
import type { Car } from '../game/car';
import { ALL_TERRAIN_TIME, JUMP_TIME, KILL_BOUNTY, NITRO_FADE, SIM_DT, THEMES } from '../game/data';
import type { HumanDriver, Pickup, Projectile, Race, RaceEvent } from '../game/race';
import { TrackPoint } from '../game/track';
import { drawMounts, type Mounts } from './carMounts';
import { Effects } from './effects';
import { TIRE_COLOR, drawHud, drawHudBanner, drawSpare, formatTime, type Banner, type FeedItem, type HudKeys, type HudMode, type HudState } from './hud';
import { HudLayer } from './hudLayer';
import { splitLayout, viewScale, type Rect } from './layout';
import { drawPad } from './padArt';
import { drawCarShadow, drawCarSprite, prepareCarSprites, SPRITE_SCALE, traceCarBody } from './sprites';
import { drawNitroFlame } from './nitroFlame';
import { drawShieldBubble } from './shieldBubble';
import { tilesPerView } from './tileCache';
import { TrackView, type ViewRect } from './trackView';

const MAX_STEPS_PER_FRAME = 8;
/** A frame that took longer than this (milliseconds) was a slow one. */
const SLOW_FRAME_MS = 24;
/** Tyre marks are printed into the ground this often (seconds): in batches, so a frame is not spent on every car's marks. */
const SKID_PRINT_EVERY = 0.05;
/** When the screen is shared, each view paints its HUD this often (seconds) and shows the picture in between. */
const HUD_REFRESH = 0.05;
/** Camera zoom when standing still and at top speed: zooming out as you speed up shows the corners sooner. */
const ZOOM_NEAR = 1.0;
const ZOOM_FAR = 0.6;
/** How far ahead of the car the camera looks, in seconds of travel. */
const CAMERA_LEAD = 0.4;
/** The track tiles are stored at the on-screen scale of a typical zoom, so they are rarely magnified. */
const TILE_ZOOM = 0.85;
/** Rival engines are heard within this distance (world units), at most this many at once. */
const ENGINE_RANGE = 900;
const RIVAL_ENGINES = 3;
const RIVAL_ENGINE_GAIN = 0.55;
/** Colour of the dividing lines between the views of a shared screen. */
const DIVIDER = '#05070d';
/** At the top of its arc a car in the air is this far above its shadow (world units) and this much bigger. */
const JUMP_LIFT = 34;
const JUMP_GROW = 0.4;

/** What is painted first: wrecks, then the cars on the ground, then those in the air. */
function drawLayer(car: Car): number {
  return car.state === 'wrecked' ? 0 : car.air > 0 ? 2 : 1;
}

interface Camera {
  x: number;
  y: number;
  zoom: number;
  shake: number;
  ready: boolean;
}

/** One player's picture of the race: a camera and the messages meant for that player. */
interface Viewport {
  /** The car it follows. Without any human playing, this is the leader and changes every few seconds. */
  car: Car;
  human: HumanDriver | null;
  cam: Camera;
  feed: FeedItem[];
  /** A message for this player alone (wrecked, finished); it takes the place of the countdown. */
  banner: Banner | null;
  wrongTimer: number;
  stuckTimer: number;
  resetCooldown: number;
  /** Seconds since a view without a driver last switched the car it follows. */
  followAge: number;
  /** The part of the world this view showed last frame: what the weather and the tile cache work from. */
  view: ViewRect;
}

export interface RaceViewOptions {
  audio: AudioEngine | null;
  hud: boolean;
  /** What each player's controls are called on screen, asked for again each frame so a change shows up straight away. */
  keys: (player: number) => HudKeys;
  /** Called with a player and the size of a camera shake that player's view just got, to make their game pad rumble. */
  rumble?: (player: number, amount: number) => void;
}

export class RaceView {
  readonly race: Race;
  readonly trackView: TrackView;
  readonly fx = new Effects();
  paused = false;

  private readonly audio: AudioEngine | null;
  private readonly rumble: ((player: number, amount: number) => void) | null;
  private readonly showHud: boolean;
  private readonly getKeys: (player: number) => HudKeys;
  /** One viewport per human, or a single one following the leader when only the computer drives. */
  private readonly views: Viewport[];
  /** The world rectangle of each viewport, in the same order (given to the weather effects). */
  private readonly worldViews: ViewRect[];
  private readonly atlases: number;
  /** One per view when the screen is shared (a single view paints its HUD afresh every frame). */
  private readonly hudLayers: HudLayer[];
  private accumulator = 0;
  private alpha = 0;
  private time = 0;
  /** How long the last frame took, as the game saw it. */
  private frameMs = 0;
  private skidClock = 0;
  /** The countdown banner, which everybody sees. */
  private banner: Banner | null = null;
  private hintTimer = 0;
  private readonly pt = new TrackPoint();
  private readonly drawOrder: Car[];
  private readonly engineFeeds: EngineFeed[] = [];
  private readonly feedPool: EngineFeed[] = [];
  private readonly nearbyRivals: { car: Car; d2: number }[] = [];
  private readonly mounts: Mounts = { modelId: 'cruiser', front: 'gun', rear: 'gun', drop: 'mine', frontReady: false, rearReady: false, hasDrop: false };

  constructor(race: Race, opts: RaceViewOptions) {
    this.race = race;
    this.audio = opts.audio;
    this.rumble = opts.rumble ?? null;
    this.showHud = opts.hud;
    this.getKeys = opts.keys;
    const makeView = (car: Car, human: HumanDriver | null): Viewport => ({
      car,
      human,
      cam: { x: 0, y: 0, zoom: 1, shake: 0, ready: false },
      feed: [],
      banner: null,
      wrongTimer: 0,
      stuckTimer: 0,
      resetCooldown: 0,
      followAge: 0,
      view: { x0: 0, y0: 0, x1: 1, y1: 1 },
    });
    this.views = race.humans.length ? race.humans.map((h) => makeView(h.car, h)) : [makeView(race.order[0] ?? race.cars[0]!, null)];
    this.worldViews = this.views.map((vp) => vp.view);
    this.hudLayers = this.views.length > 1 ? this.views.map((_, i) => new HudLayer(i, this.views.length, HUD_REFRESH)) : [];
    this.drawOrder = [...race.cars];
    // Three or four views at once need more tile storage than one.
    this.atlases = this.views.length >= 3 ? 3 : 2;
    this.trackView = new TrackView(race.track, this.atlases);
    prepareCarSprites(race.cars);
    race.onEvent = (e) => this.onEvent(e);
    for (const vp of this.views) this.snapCamera(vp);
  }

  dispose(): void {
    this.race.onEvent = null;
    this.audio?.silenceLoops();
    this.trackView.dispose();
    for (const layer of this.hudLayers) layer.dispose();
  }

  /**
   * A view with nobody at the controls (a race of computer drivers, or a player who is out of the race) follows the leader,
   * switching only now and then; a view with a person driving follows their car. A car that has finished is not worth
   * watching while others are still racing.
   */
  private updateFollow(dt: number): void {
    const order = this.race.order;
    for (const vp of this.views) {
      if (vp.human && !vp.human.car.out) {
        vp.car = vp.human.car;
        continue;
      }
      vp.followAge += dt;
      if (vp.car.state === 'wrecked' || vp.car.out || vp.followAge > 9) {
        vp.car =
          order.find((c) => c.state === 'racing' && !c.out && !c.finished) ??
          order.find((c) => c.state === 'racing' && !c.out) ??
          order.find((c) => !c.out) ??
          order[0] ??
          vp.car;
        vp.followAge = 0;
      }
    }
  }

  /** The view of the human driving `car`, if there is one. */
  private viewFor(carIndex: number): Viewport | undefined {
    return this.views.find((vp) => vp.human?.car.index === carIndex);
  }

  /** Respawn a player's car on the road (the reset key). */
  requestReset(player: number): void {
    const vp = this.views[player];
    const car = vp?.human?.car;
    if (!vp || !car || this.race.phase !== 'running' || car.state !== 'racing' || vp.resetCooldown > 0) return;
    this.race.respawn(car, false);
    vp.resetCooldown = 4;
    this.snapCamera(vp);
  }

  /* ------------------------------------------------------------------ update */

  update(frameDt: number): void {
    if (this.paused) return;
    const dt = Math.min(frameDt, 0.1);
    this.frameMs = frameDt * 1000;
    this.time += dt;
    for (const layer of this.hudLayers) layer.tick(dt);
    for (const vp of this.views) vp.resetCooldown = Math.max(0, vp.resetCooldown - dt);

    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= SIM_DT && steps < MAX_STEPS_PER_FRAME) {
      this.race.step(SIM_DT);
      this.accumulator -= SIM_DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;
    this.alpha = this.accumulator / SIM_DT;

    this.updateFollow(dt);
    for (const vp of this.views) this.updateCamera(vp, dt);
    this.fx.update(dt, this.race, this.worldViews);
    this.skidClock += dt;
    if (this.skidClock >= SKID_PRINT_EVERY) {
      this.skidClock = 0;
      this.trackView.stampSkids(this.fx.takeSkids());
    }
    this.updateMessages(dt);
    this.updateAudio(dt);
    for (const vp of this.views) this.updateDriverState(vp, dt);
  }

  private interpolated(car: Car): { x: number; y: number; a: number } {
    return {
      x: lerp(car.px, car.x, this.alpha),
      y: lerp(car.py, car.y, this.alpha),
      a: car.pa + wrapAngle(car.angle - car.pa) * this.alpha,
    };
  }

  private snapCamera(vp: Viewport): void {
    const f = vp.car;
    vp.cam.x = f.x;
    vp.cam.y = f.y;
    vp.cam.zoom = 1;
    vp.cam.ready = true;
  }

  private updateCamera(vp: Viewport, dt: number): void {
    const f = vp.car;
    const cam = vp.cam;
    const p = this.interpolated(f);
    // In a small or narrow view the camera may not look further ahead than it can show.
    const halfW = (vp.view.x1 - vp.view.x0) / 2;
    const halfH = (vp.view.y1 - vp.view.y0) / 2;
    const limitX = halfW > 50 ? halfW * 0.4 : Infinity;
    const limitY = halfH > 50 ? halfH * 0.4 : Infinity;
    const tx = p.x + clamp(f.vx * CAMERA_LEAD, -limitX, limitX);
    const ty = p.y + clamp(f.vy * CAMERA_LEAD, -limitY, limitY);
    const zoomTarget = lerp(ZOOM_NEAR, ZOOM_FAR, clamp(f.speed / 560, 0, 1));
    if (!cam.ready) this.snapCamera(vp);
    const k = 1 - Math.exp(-6 * dt);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    cam.zoom += (zoomTarget - cam.zoom) * (1 - Math.exp(-2.2 * dt));
    cam.shake *= Math.exp(-9 * dt);
    // Whatever pushes the car at full power (a canister, a boost strip) makes the whole picture rumble (and the pad of the player whose car it is).
    if (f.pushTime > 0 && f.state === 'racing') {
      const burn = 1.3 * Math.min(1, f.pushTime / NITRO_FADE);
      cam.shake = Math.max(cam.shake, burn);
      if (vp.human?.car === f) this.rumble?.(vp.human.player, burn);
    }
  }

  private updateMessages(dt: number): void {
    for (const vp of this.views) {
      for (const item of vp.feed) item.ttl -= dt;
      vp.feed = vp.feed.filter((f) => f.ttl > 0);
      if (vp.banner) {
        vp.banner.age += dt;
        if (vp.banner.age > vp.banner.ttl) vp.banner = null;
      }
    }
    if (this.banner) {
      this.banner.age += dt;
      if (this.banner.age > this.banner.ttl) this.banner = null;
    }
    this.hintTimer = Math.max(0, this.hintTimer - dt);
  }

  private updateAudio(dt: number): void {
    const a = this.audio;
    if (!a) return;
    const race = this.race;
    const grid = race.phase === 'countdown';
    const feeds = this.engineFeeds;
    feeds.length = 0;

    // Everybody's engine is heard, a little quieter the more of them there are; on the grid the humans can rev
    // theirs before the lights go out. With two or more players each one is panned to their side of the screen.
    const n = this.views.length;
    const gain = n <= 1 ? 1 : n === 2 ? 0.8 : 0.65;
    let slot = 0;
    this.views.forEach((vp, i) => {
      const f = vp.car;
      if (f.state !== 'racing' || !(race.phase === 'running' || grid)) return;
      const throttle = grid && vp.human ? (vp.human.keys.up ? 1 : 0) : f.input.throttle;
      const pan = n <= 1 ? 0 : i % 2 === 0 ? -0.45 : 0.45;
      feeds.push(this.engineFeed(slot++, f, f.speed / f.spec.topSpeed, throttle, gain, pan, true));
    });

    // The closest rivals to any of the players, kept in an insertion-sorted list of a few.
    const near = this.nearbyRivals;
    near.length = 0;
    const maxRivals = n <= 1 ? RIVAL_ENGINES : 2;
    if (race.phase !== 'over' && feeds.length) {
      for (const car of race.cars) {
        if (car.state !== 'racing' || this.views.some((vp) => vp.car === car)) continue;
        let d2 = Infinity;
        for (const vp of this.views) {
          const dx = car.x - vp.car.x;
          const dy = car.y - vp.car.y;
          d2 = Math.min(d2, dx * dx + dy * dy);
        }
        if (d2 > ENGINE_RANGE * ENGINE_RANGE) continue;
        let at = near.length;
        while (at > 0 && near[at - 1]!.d2 > d2) at--;
        if (at >= maxRivals) continue;
        near.splice(at, 0, { car, d2 });
        if (near.length > maxRivals) near.pop();
      }
      near.forEach(({ car, d2 }) => {
        const fall = Math.pow(1 - Math.sqrt(d2) / ENGINE_RANGE, 1.6) * RIVAL_ENGINE_GAIN;
        const pan = (car.x - this.nearestListener(car.x, car.y).x) / 700;
        feeds.push(this.engineFeed(slot++, car, car.speed / car.spec.topSpeed, car.input.throttle, fall, pan, false));
      });
    }

    a.setEngines(feeds, dt);
    let skid = 0;
    if (race.phase === 'running') {
      for (const vp of this.views) if (vp.car.state === 'racing') skid = Math.max(skid, vp.car.skid * Math.min(1, vp.car.speed / 200));
    }
    a.setSkid(skid);
  }

  /** The car of the viewport closest to a point: the ears that hear what happens there. */
  private nearestListener(x: number, y: number): Car {
    let best = this.views[0]!.car;
    let bestD = Infinity;
    for (const vp of this.views) {
      const d = (vp.car.x - x) ** 2 + (vp.car.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = vp.car;
      }
    }
    return best;
  }

  /** Reuses a few feed objects so the audio update does not allocate every frame. */
  private engineFeed(slot: number, car: Car, speed: number, throttle: number, volume: number, pan: number, own: boolean): EngineFeed {
    const feed = (this.feedPool[slot] ??= { id: slot, model: car.spec.modelId, speed: 0, throttle: 0, volume: 0, pan: 0, own });
    feed.id = car.index;
    feed.model = car.spec.modelId;
    feed.speed = speed;
    feed.throttle = throttle;
    feed.volume = volume;
    feed.pan = clamp(pan, -1, 1);
    feed.own = own;
    return feed;
  }

  private updateDriverState(vp: Viewport, dt: number): void {
    const f = vp.car;
    const race = this.race;
    if (race.phase !== 'running' || f.state !== 'racing' || f.finished) {
      vp.wrongTimer = 0;
      vp.stuckTimer = 0;
      return;
    }
    race.track.pointAt(f.loc.s, this.pt);
    const heading = Math.atan2(f.vy, f.vx);
    const wrong = f.speed > 100 && Math.abs(wrapAngle(heading - this.pt.angle)) > 2.2;
    vp.wrongTimer = wrong ? vp.wrongTimer + dt : Math.max(0, vp.wrongTimer - dt * 2);
    vp.stuckTimer = f.speed < 25 ? vp.stuckTimer + dt : 0;
  }

  /* ------------------------------------------------------------------ events */

  /** How loud something at (x, y) is for the view of `car`: 1 right next to it, 0 far away. */
  private loudness(car: Car, x: number, y: number): number {
    return Math.pow(clamp(1 - Math.hypot(x - car.x, y - car.y) / 1200, 0, 1), 1.4);
  }

  /** What the players hear of something at (x, y): as loud as for the nearest of them, from the side it is on. */
  private spatial(x: number, y: number): { volume: number; pan: number } {
    const f = this.nearestListener(x, y);
    return { volume: this.loudness(f, x, y), pan: clamp((x - f.x) / 800, -1, 1) };
  }

  private shake(vp: Viewport, amount: number): void {
    vp.cam.shake = Math.min(14, vp.cam.shake + amount);
    if (vp.human) this.rumble?.(vp.human.player, amount);
  }

  private say(vp: Viewport, text: string, color = '#ffffff', ttl = 3.6): void {
    vp.feed.push({ text, color, ttl });
    if (vp.feed.length > 6) vp.feed.shift();
  }

  private onEvent(e: RaceEvent): void {
    this.fx.handle(e);
    const a = this.audio;
    const cars = this.race.cars;
    switch (e.type) {
      case 'countdown':
        a?.play('beep');
        this.banner = { text: String(e.n), color: '#ffd23f', age: 0, ttl: 0.95, pop: true };
        break;
      case 'go':
        a?.play('go');
        this.banner = { text: 'GO!', color: '#7dff9a', age: 0, ttl: 1.1, pop: true };
        this.hintTimer = 9;
        break;
      case 'shot': {
        if (!a) break;
        const s = this.spatial(e.x, e.y);
        const own = this.race.humanOf(cars[e.car]!) !== undefined;
        const vol = own ? 1 : s.volume * 0.8;
        switch (e.weapon) {
          case 'gun':
            a.play('gun', { volume: vol * 0.8, pan: s.pan });
            break;
          case 'laser':
          case 'missile':
          case 'bomb':
          case 'plasma':
          case 'oil':
            a.play(e.weapon, { volume: vol, pan: s.pan });
            break;
          case 'flame':
            a.play('flame', { volume: vol * 0.8, pan: s.pan });
            break;
          case 'shield':
            a.play('shield', { volume: vol, pan: s.pan });
            break;
          default:
            a.play('mine', { volume: vol, pan: s.pan });
        }
        break;
      }
      case 'explosion': {
        const s = this.spatial(e.x, e.y);
        // A plasma bolt that hits the barrier only fizzles.
        if (e.weapon === 'plasma' && e.radius < 40) a?.play('hit', { volume: s.volume * 0.6, pan: s.pan });
        else a?.play(e.radius > 100 ? 'bigExplosion' : 'explosion', { volume: s.volume, pan: s.pan });
        // Every view shakes by how close the blast was to it.
        for (const vp of this.views) this.shake(vp, clamp((e.radius / 110) * this.loudness(vp.car, e.x, e.y) * 9, 0, 9));
        break;
      }
      case 'hit': {
        const s = this.spatial(e.x, e.y);
        const vp = this.viewFor(e.car);
        // Fire hits many times a second: it only rattles the screen, the sound comes from the flamethrower itself.
        if (e.source === 'flame') {
          if (vp) this.shake(vp, 0.5);
          break;
        }
        if (vp) {
          a?.play('hit', { volume: 0.9, pan: s.pan });
          this.shake(vp, 2.5);
        } else {
          a?.play('hit', { volume: s.volume * 0.5, pan: s.pan });
        }
        break;
      }
      case 'impact': {
        const s = this.spatial(e.x, e.y);
        const strength = clamp(e.strength / 400, 0.2, 1);
        a?.play(e.wall ? 'wall' : 'bump', { volume: s.volume * strength, pan: s.pan });
        const vp = this.viewFor(e.car);
        if (vp) this.shake(vp, clamp(e.strength / 70, 0, 8));
        break;
      }
      case 'wreck': {
        const car = cars[e.car]!;
        const killer = e.by >= 0 ? cars[e.by] : undefined;
        const s = this.spatial(e.x, e.y);
        const plasma = e.source === 'plasma';
        const verb = plasma ? 'vaporized' : 'wrecked';
        // There is no money in practice.
        const bounty = this.race.practice ? '' : `  +$${KILL_BOUNTY}`;
        // Where wrecks stay out, the car just wrecked is out of the race for good.
        const out = car.out;
        const tail = out ? '  ·  OUT' : '';
        a?.play(plasma ? 'vaporize' : 'wreck', { volume: s.volume, pan: s.pan });
        for (const vp of this.views) {
          const mine = vp.human?.car;
          if (mine && car === mine) {
            vp.banner = out
              ? { text: 'YOU ARE OUT!', sub: killer ? `${verb} by ${killer.name}` : undefined, color: '#ff5d5d', age: 0, ttl: 3.2, pop: true }
              : { text: plasma ? 'VAPORIZED!' : 'WRECKED!', sub: killer ? `by ${killer.name}` : undefined, color: '#ff5d5d', age: 0, ttl: 1.7, pop: true };
            this.shake(vp, 9);
          } else if (mine && killer === mine) {
            this.say(vp, `You ${verb} ${car.name}${bounty}${tail}`, '#ffd23f');
          } else if (killer) {
            this.say(vp, `${killer.name} ${verb} ${car.name}${tail}`, 'rgba(255,255,255,0.8)', 2.6);
          } else {
            this.say(vp, `${car.name} crashed out`, 'rgba(255,255,255,0.7)', 2.4);
          }
        }
        break;
      }
      case 'survivor': {
        const car = cars[e.car]!;
        a?.play('finish');
        for (const vp of this.views) {
          if (vp.human?.car === car) vp.banner = { text: 'LAST CAR STANDING!', sub: 'You win the race', color: '#ffd23f', age: 0, ttl: 3.2, pop: true };
          else this.say(vp, `${car.name} is the last car standing`, '#ffd23f', 3.2);
        }
        break;
      }
      case 'pickup': {
        const vp = this.viewFor(e.car);
        if (!vp) break;
        if (e.kind === 'cash') {
          a?.play('cash');
          this.say(vp, `+$${e.value}`, '#ffd23f', 2);
        } else if (e.kind === 'ammo') {
          a?.play('ammo');
          this.say(vp, 'AMMO', '#7ad7ff', 2);
        } else if (e.kind === 'tires') {
          a?.play('repair');
          this.say(vp, `ALL-TERRAIN TIRES  ${e.value}s`, TIRE_COLOR, 2.6);
        } else {
          a?.play('repair');
          this.say(vp, 'REPAIRED', '#7dff9a', 2);
        }
        break;
      }
      case 'lap': {
        const vp = this.viewFor(e.car);
        if (!vp) break;
        a?.play('lap');
        const left = this.race.laps - e.lap;
        this.say(vp, `${left > 0 ? `LAP ${e.lap + 1}` : 'FINAL'}  ${formatTime(e.time)}${e.best ? '  BEST!' : ''}`, e.best ? '#9fe3ff' : '#ffffff', 3.2);
        break;
      }
      case 'finish': {
        const vp = this.viewFor(e.car);
        if (!vp) break;
        a?.play('finish');
        vp.banner = { text: 'FINISH!', sub: `You took position ${e.position} at the line`, color: '#ffd23f', age: 0, ttl: 3.2, pop: true };
        break;
      }
      case 'spin': {
        const car = cars[e.car]!;
        const s = this.spatial(car.x, car.y);
        a?.play('spin', { volume: s.volume * 0.7, pan: s.pan });
        break;
      }
      case 'shield': {
        const s = this.spatial(e.x, e.y);
        const vp = this.viewFor(e.car);
        a?.play('deflect', { volume: vp ? 0.7 : s.volume * 0.5, pan: s.pan });
        // Bullets and flames hit many times a second: only the heavier blows rattle the screen.
        if (vp && e.source !== 'gun' && e.source !== 'flame') this.shake(vp, 2);
        break;
      }
      case 'nitro': {
        const s = this.spatial(e.x, e.y);
        const vp = this.viewFor(e.car);
        a?.play('nitro', { volume: vp ? 1 : s.volume * 0.8, pan: s.pan });
        if (vp) this.shake(vp, 4);
        break;
      }
      case 'jump':
      case 'ramp': {
        const s = this.spatial(e.x, e.y);
        const vp = this.viewFor(e.car);
        a?.play('jump', { volume: vp ? 1 : s.volume * 0.8, pan: s.pan });
        if (vp) this.shake(vp, 3);
        break;
      }
      case 'boost': {
        const s = this.spatial(e.x, e.y);
        const vp = this.viewFor(e.car);
        a?.play('nitro', { volume: vp ? 0.8 : s.volume * 0.6, pan: s.pan });
        if (vp) this.shake(vp, 2.5);
        break;
      }
      case 'land': {
        const s = this.spatial(e.x, e.y);
        const vp = this.viewFor(e.car);
        // The faster the car comes down, the harder it thumps.
        const hard = clamp(e.speed / 500, 0.3, 1);
        a?.play('land', { volume: (vp ? 1 : s.volume * 0.7) * hard, pan: s.pan });
        if (vp) this.shake(vp, 2 + 4 * hard);
        break;
      }
      default:
        break;
    }
  }

  /* -------------------------------------------------------------------- draw */

  render(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const race = this.race;
    const n = this.views.length;
    const layout = splitLayout(n, W, H);
    if (n > 1) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = DIVIDER;
      ctx.fillRect(0, 0, W, H);
    }
    // Cars are drawn in the same order in every view: wrecks underneath, cars in the air above the rest, the players' cars on top of their layer.
    this.drawOrder.sort((a, b) => drawLayer(a) - drawLayer(b) || (a.human ? 1 : 0) - (b.human ? 1 : 0));
    const humans = race.humans.map((h) => h.car);
    const mode: HudMode = n <= 1 ? 'solo' : layout.spare ? 'spare' : 'split';
    // All the views ask the tile cache for the same layout, so none of them makes it rebuild what another one needs.
    const first = layout.views[0]!;
    const tileBase = viewScale(first.w, first.h, n);
    const tiles = {
      ppu: tileBase * TILE_ZOOM,
      spanW: first.w / (tileBase * ZOOM_FAR),
      spanH: first.h / (tileBase * ZOOM_FAR),
      maxTiles: tilesPerView(n, this.atlases),
    };

    layout.views.forEach((rect, i) => {
      const vp = this.views[i]!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, rect.x, rect.y);
      if (n > 1) {
        ctx.beginPath();
        ctx.rect(0, 0, rect.w, rect.h);
        ctx.clip();
      }
      this.renderWorld(ctx, vp, rect, viewScale(rect.w, rect.h, n), tiles, i === 0);
      if (this.showHud) this.renderHud(ctx, vp, rect, mode, humans, i);
      ctx.restore();
    });

    const spare = layout.spare;
    if (spare && this.showHud) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, spare.x, spare.y);
      ctx.beginPath();
      ctx.rect(0, 0, spare.w, spare.h);
      ctx.clip();
      drawSpare(ctx, spare.w, spare.h, race, this.trackView, humans);
      ctx.restore();
    }
  }

  /** How many tiles to build ahead of the camera in a frame, on average (see `TileRequest.rate`). */
  private tileRate(): number {
    const late = this.frameMs > SLOW_FRAME_MS;
    if (this.race.phase === 'countdown') return late ? 1 : 3;
    return late ? 0.25 : 1;
  }

  /** The world as one player sees it, drawn into the rectangle at the origin of the current transform. */
  private renderWorld(
    ctx: CanvasRenderingContext2D,
    vp: Viewport,
    rect: Rect,
    base: number,
    tiles: { ppu: number; spanW: number; spanH: number; maxTiles: number },
    firstView: boolean,
  ): void {
    const race = this.race;
    const theme = THEMES[race.track.theme];
    const cam = vp.cam;
    const { w, h } = rect;
    const scale = base * cam.zoom;
    const halfW = w / 2 / scale;
    const halfH = h / 2 / scale;
    const view = vp.view;
    view.x0 = cam.x - halfW;
    view.y0 = cam.y - halfH;
    view.x1 = cam.x + halfW;
    view.y1 = cam.y + halfH;

    ctx.fillStyle = theme.ground;
    ctx.fillRect(0, 0, w, h);

    const sx = (Math.random() - 0.5) * 2 * cam.shake * (h / 900);
    const sy = (Math.random() - 0.5) * 2 * cam.shake * (h / 900);
    ctx.save();
    ctx.translate(w / 2 + sx, h / 2 + sy);
    ctx.scale(scale, scale);
    ctx.translate(-cam.x, -cam.y);

    const f = vp.car;
    this.trackView.drawCached(
      ctx,
      view,
      scale,
      {
        ...tiles,
        lookX: f.vx * 1.2,
        lookY: f.vy * 1.2,
        // The views share the time the cache may spend building tiles ahead.
        budgetMs: (race.phase === 'countdown' ? 10 : 2.5) / this.views.length,
        // Tiles take the graphics card far longer than they take to record, so they are built a few at a time: a lot on the
        // grid, where nothing moves, one a frame while racing, and fewer still when frames are already running late.
        rate: this.tileRate(),
      },
      firstView,
    );
    this.drawPads(ctx, view);
    this.drawPickups(ctx, view);
    this.drawGroundWeapons(ctx, view);
    this.drawCars(ctx, view);
    this.drawProjectiles(ctx, view);
    this.drawBeams(ctx);
    this.fx.drawParticles(ctx, view);
    this.trackView.drawTop(ctx, view);
    ctx.restore();
  }

  private renderHud(ctx: CanvasRenderingContext2D, vp: Viewport, rect: Rect, mode: HudMode, humans: Car[], index: number): void {
    const layer = this.hudLayers[index];
    // When the screen is shared the HUD is painted a few times a second and shown in between. A banner animates, so it
    // is left out of that picture and drawn on top every frame.
    if (layer && layer.draw(ctx, rect.w, rect.h, (g) => drawHud(g, rect.w, rect.h, { ...this.hudState(vp, mode, humans), banner: null }))) {
      const banner = vp.banner ?? this.banner;
      if (banner) drawHudBanner(ctx, rect.w, rect.h, banner);
      return;
    }
    drawHud(ctx, rect.w, rect.h, this.hudState(vp, mode, humans));
  }

  private hudState(vp: Viewport, mode: HudMode, humans: Car[]): HudState {
    const race = this.race;
    const f = vp.car;
    const human = vp.human;
    const done = race.humansDone;
    return {
      race,
      focus: f,
      outCar: human?.car.out ? human.car : null,
      humans,
      trackView: this.trackView,
      feed: vp.feed,
      banner: vp.banner ?? this.banner,
      mode,
      tag: mode === 'solo' || !human ? null : `P${human.player + 1}  ${f.name.toUpperCase()}`,
      showHints: this.hintTimer > 0 || race.phase === 'countdown',
      skipHint: done && race.phase === 'running',
      // Whether the player is done is about their own car, which is not the one on screen when they are out.
      waiting: mode !== 'solo' && (human?.car ?? f).finished && !done && race.phase === 'running',
      wrongWay: vp.wrongTimer > 0.8,
      stuckHint: vp.stuckTimer > 3,
      autoBrake: !!human && human.assisting > 0,
      keys: this.getKeys(human ? human.player : 0),
      time: this.time,
    };
  }

  private visible(view: ViewRect, x: number, y: number, m: number): boolean {
    return x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;
  }

  /** The boost strips and ramps on the road, under everything else that is painted there. */
  private drawPads(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    for (const pad of this.race.pads) {
      if (this.visible(view, pad.x, pad.y, 90)) drawPad(ctx, pad, this.time);
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    for (const p of this.race.pickups) {
      if (!p.active || !this.visible(view, p.x, p.y, 40)) continue;
      this.drawPickup(ctx, p);
    }
  }

  private drawPickup(ctx: CanvasRenderingContext2D, p: Pickup): void {
    const color = p.kind === 'cash' ? '#ffd23f' : p.kind === 'ammo' ? '#4cc3ff' : p.kind === 'tires' ? TIRE_COLOR : '#4cff8a';
    const bob = Math.sin(this.time * 4 + p.x * 0.01) * 2;
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
    g.addColorStop(0, `${color}88`);
    g.addColorStop(1, `${color}00`);
    ctx.fillStyle = g;
    ctx.fillRect(-30, -30, 60, 60);
    ctx.globalCompositeOperation = 'source-over';

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(3, 5 - bob, 13, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 2;
    if (p.kind === 'ammo') {
      ctx.beginPath();
      ctx.roundRect(-12, -12, 24, 24, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0b2b3d';
      for (const x of [-6, 0, 6]) ctx.fillRect(x - 1.6, -7, 3.2, 14);
    } else if (p.kind === 'tires') {
      this.drawTire(ctx);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = p.kind === 'cash' ? '#5a3d00' : '#0d4a22';
      ctx.font = `900 20px "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.kind === 'cash' ? '$' : '+', 0, 1);
    }
    ctx.restore();
  }

  /** The tire power-up, seen from above and turning slowly: black rubber with a tread, a steel rim and four bolts. */
  private drawTire(ctx: CanvasRenderingContext2D): void {
    const TAU = Math.PI * 2;
    ctx.rotate(this.time * 1.6);
    ctx.fillStyle = '#16161b';
    ctx.beginPath();
    ctx.arc(0, 0, 15.5, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // A dashed ring is the row of tread blocks.
    ctx.strokeStyle = '#4a4a55';
    ctx.lineWidth = 4;
    ctx.setLineDash([3.4, 3.4]);
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = TIRE_COLOR;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 9.2, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#c3c8d4';
    ctx.beginPath();
    ctx.arc(0, 0, 6.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#16161b';
    ctx.beginPath();
    ctx.arc(0, 0, 2.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#5b606d';
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 4.4, Math.sin(a) * 4.4, 0.95, 0, TAU);
      ctx.fill();
    }
  }

  private drawGroundWeapons(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    for (const p of this.race.projectiles) {
      if (p.kind !== 'mine' && p.kind !== 'bomb' && p.kind !== 'oil') continue;
      if (!this.visible(view, p.x, p.y, p.kind === 'oil' ? p.radius + 10 : 30)) continue;
      if (p.kind === 'mine') this.drawMine(ctx, p);
      else if (p.kind === 'bomb') this.drawBomb(ctx, p);
      else this.drawOil(ctx, p);
    }
  }

  /** A dark, glossy puddle that spreads when it lands and thins out before it dries up. */
  private drawOil(ctx: CanvasRenderingContext2D, p: Projectile): void {
    const spread = Math.min(1, p.age / 0.35);
    const r = p.radius * (0.3 + 0.7 * spread);
    const seed = p.id * 2.399;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = 0.92 * Math.min(1, p.life / 3);
    ctx.fillStyle = '#0c0a12';
    for (let i = 0; i < 6; i++) {
      const a = seed + i * 1.047;
      const k = 0.42 + 0.14 * Math.sin(seed * 3 + i * 2.3);
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, r * (0.62 + 0.12 * Math.sin(seed + i * 1.7)), r * k, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha *= 0.5;
    ctx.fillStyle = '#5b5fc9';
    ctx.beginPath();
    ctx.ellipse(-r * 0.22, -r * 0.2, r * 0.32, r * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3fbf9a';
    ctx.beginPath();
    ctx.ellipse(r * 0.24, r * 0.2, r * 0.2, r * 0.09, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawMine(ctx: CanvasRenderingContext2D, p: Projectile): void {
    const armed = p.age >= 0.7;
    const blink = Math.floor(this.time * (armed ? 4 : 10)) % 2 === 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2.5, 3.5, 10, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#26262d';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.25) * 7, Math.sin(a - 0.25) * 7);
      ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
      ctx.lineTo(Math.cos(a + 0.25) * 7, Math.sin(a + 0.25) * 7);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#3a3a44';
    ctx.fill();
    ctx.strokeStyle = '#0d0d10';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = armed ? (blink ? '#ff3b30' : '#661510') : '#ffb347';
    ctx.beginPath();
    ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();
    if (armed) {
      ctx.strokeStyle = `rgba(255,70,50,${blink ? 0.35 : 0.12})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBomb(ctx: CanvasRenderingContext2D, p: Projectile): void {
    const blink = Math.floor(p.age * (6 + p.age * 8)) % 2 === 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2.5, 3.5, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(-2, -2, 1, 0, 0, 9);
    g.addColorStop(0, '#5b5b66');
    g.addColorStop(1, '#121216');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = blink ? '#ff3b30' : '#661510';
    ctx.beginPath();
    ctx.arc(0, -1, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawCars(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    for (const car of this.drawOrder) {
      const p = this.interpolated(car);
      if (!this.visible(view, p.x, p.y, 80)) continue;
      this.drawCar(ctx, car, p.x, p.y, p.a);
    }
    // A bobbing arrow over each human car at the start, with the player's number when several people play.
    const many = this.race.humans.length > 1;
    for (const { car: human, player } of this.race.humans) {
      const p = this.interpolated(human);
      if (!this.visible(view, p.x, p.y, 80)) continue;
      const showMarker = this.race.phase === 'countdown' || this.race.time < 5 || human.invuln > 0.3;
      if (showMarker && human.state === 'racing') {
        const bob = Math.sin(this.time * 6) * 3;
        ctx.save();
        ctx.translate(p.x, p.y - 44 + bob);
        ctx.fillStyle = '#ffd23f';
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-9, -8);
        ctx.lineTo(9, -8);
        ctx.lineTo(0, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (many) {
          ctx.font = '900 15px "Segoe UI", Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 3.5;
          ctx.strokeText(`P${player + 1}`, 0, -13);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(`P${player + 1}`, 0, -13);
        }
        ctx.restore();
      }
    }
  }

  private drawCar(ctx: CanvasRenderingContext2D, car: Car, x: number, y: number, a: number): void {
    const flying = car.air > 0 && car.state === 'racing';
    // 0 on the ground, 1 at the top of the arc.
    const arc = flying ? Math.sin(Math.PI * (1 - car.air / JUMP_TIME)) : 0;
    if (car.terrain > 0 && car.state === 'racing' && !flying) this.drawTerrainRing(ctx, car, x, y);
    ctx.save();
    ctx.translate(x + 3.5, y + 4.5);
    ctx.rotate(a);
    if (flying) {
      // The shadow stays on the ground, smaller and fainter the higher the car climbs.
      const shrink = 1 - 0.2 * arc;
      ctx.scale(shrink, shrink);
      ctx.globalAlpha = 1 - 0.5 * arc;
    }
    drawCarShadow(ctx, car.modelId);
    ctx.restore();

    ctx.save();
    ctx.translate(x, y - JUMP_LIFT * arc);
    ctx.rotate(a);
    // Nearer the camera is bigger.
    if (flying) ctx.scale(1 + JUMP_GROW * arc, 1 + JUMP_GROW * arc);
    if (car.pushTime > 0 && car.state === 'racing') drawNitroFlame(ctx, car.spec.length, Math.min(1, car.pushTime / NITRO_FADE));
    else if (flying) drawNitroFlame(ctx, car.spec.length, 0.55);
    if (car.invuln > 0 && Math.floor(this.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
    drawCarSprite(ctx, car.modelId, car.color, car.number, car.steerVis, SPRITE_SCALE, car.wheels);
    drawMounts(ctx, this.mountsOf(car));
    if (car.state === 'wrecked') {
      ctx.fillStyle = 'rgba(8,8,8,0.62)';
      traceCarBody(ctx, car.modelId);
      ctx.fill();
    } else if (car.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${clamp(car.flash * 5, 0, 0.7)})`;
      traceCarBody(ctx, car.modelId);
      ctx.fill();
    }
    if (car.shield > 0 && car.state === 'racing') {
      // The bubble blinks over its last second, and lights up whenever it stops something.
      const fading = car.shield < 1 && Math.floor(this.time * 10) % 2 === 0;
      const shimmer = 0.82 + 0.18 * Math.sin(this.time * 9 + car.index);
      drawShieldBubble(ctx, car.spec, fading ? 0.35 : shimmer, clamp(1 - car.shieldHitAgo / 0.22, 0, 1));
    }
    ctx.restore();
  }

  /** While the all-terrain tires last, a turning ring of tread marks around the car (blinking as time runs out). */
  private drawTerrainRing(ctx: CanvasRenderingContext2D, car: Car, x: number, y: number): void {
    if (car.terrain < ALL_TERRAIN_TIME && car.terrain < 3 && Math.floor(this.time * 5) % 2 === 0) return;
    const r = car.spec.length * 0.66;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.time * 2.2);
    ctx.strokeStyle = TIRE_COLOR;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3;
    ctx.lineCap = 'butt';
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** What decides how the weapons on a car look (see `drawMounts`). One record is reused: no car allocates anything per frame. */
  private mountsOf(car: Car): Mounts {
    const m = this.mounts;
    m.modelId = car.modelId;
    m.front = car.front;
    m.rear = car.rear;
    m.drop = car.mine;
    m.frontReady = car.cooldown.front <= 0 && car.ammo.front > 0;
    m.rearReady = car.cooldown.rear <= 0 && car.ammo.rear > 0;
    m.hasDrop = car.ammo.mine > 0;
    return m;
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    for (const p of this.race.projectiles) {
      if (!this.visible(view, p.x, p.y, 40)) continue;
      if (p.kind === 'bullet') {
        const x = lerp(p.px, p.x, this.alpha);
        const y = lerp(p.py, p.y, this.alpha);
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,200,90,0.55)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(x - p.vx * 0.024, y - p.vy * 0.024);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.strokeStyle = '#fff6c9';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (p.kind === 'missile') {
        ctx.save();
        ctx.translate(lerp(p.px, p.x, this.alpha), lerp(p.py, p.y, this.alpha));
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(255,170,60,0.9)';
        const flame = 7 + Math.random() * 5;
        ctx.beginPath();
        ctx.moveTo(-6, -2.2);
        ctx.lineTo(-6 - flame, 0);
        ctx.lineTo(-6, 2.2);
        ctx.fill();
        ctx.fillStyle = '#d9dce3';
        ctx.fillRect(-7, -2.6, 13, 5.2);
        ctx.fillStyle = '#ff4d3a';
        ctx.beginPath();
        ctx.moveTo(6, -2.6);
        ctx.lineTo(11, 0);
        ctx.lineTo(6, 2.6);
        ctx.fill();
        ctx.fillStyle = '#8a8f9c';
        ctx.fillRect(-7, -5, 4, 2.4);
        ctx.fillRect(-7, 2.6, 4, 2.4);
        ctx.restore();
      } else if (p.kind === 'plasma') {
        this.drawPlasma(ctx, p);
      } else if (p.kind === 'flame') {
        this.drawFlame(ctx, p);
      }
    }
  }

  /** One puff of fire: it starts small and white-hot at the nozzle and ends big, red and thin, so a stream of them is a flame. */
  private drawFlame(ctx: CanvasRenderingContext2D, p: Projectile): void {
    const x = lerp(p.px, p.x, this.alpha);
    const y = lerp(p.py, p.y, this.alpha);
    const t = clamp(p.age / 0.27, 0, 1);
    const r = 9 + t * 24;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,${Math.round(245 - 80 * t)},${Math.round(170 - 150 * t)},${0.95 - 0.35 * t})`);
    g.addColorStop(0.45, `rgba(255,${Math.round(150 - 80 * t)},30,${0.7 * (1 - t)})`);
    g.addColorStop(1, 'rgba(200,40,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** A bright violet-white bolt with a long glowing tail. */
  private drawPlasma(ctx: CanvasRenderingContext2D, p: Projectile): void {
    const x = lerp(p.px, p.x, this.alpha);
    const y = lerp(p.py, p.y, this.alpha);
    const speed = Math.hypot(p.vx, p.vy) || 1;
    const tx = x - (p.vx / speed) * 90;
    const ty = y - (p.vy / speed) * 90;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(150,80,255,0.4)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(110,225,255,0.85)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 22);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.35, 'rgba(120,230,255,0.75)');
    glow.addColorStop(1, 'rgba(150,80,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBeams(ctx: CanvasRenderingContext2D): void {
    if (!this.race.beams.length) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const b of this.race.beams) {
      const a = clamp(b.ttl / b.maxTtl, 0, 1);
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#37d4ff';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      ctx.lineTo(b.x1, b.y1);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.stroke();
      if (b.hit) {
        ctx.fillStyle = '#baf3ff';
        ctx.beginPath();
        ctx.arc(b.x1, b.y1, 9 * a + 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
