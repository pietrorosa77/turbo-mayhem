import type { AudioEngine, EngineFeed } from '../core/audio';
import { bindingLabel, type BindAction, type KeyBindings } from '../core/keymap';
import { clamp, lerp, wrapAngle } from '../core/math';
import type { Car } from '../game/car';
import { CAR_MODELS, KILL_BOUNTY, SIM_DT, THEMES } from '../game/data';
import type { Pickup, Projectile, Race, RaceEvent } from '../game/race';
import { TrackPoint } from '../game/track';
import { Effects } from './effects';
import { drawHud, formatTime, type Banner, type FeedItem, type HudKeys } from './hud';
import { drawCarSprite } from './sprites';
import { TrackView, type ViewRect } from './trackView';

const BASE_VIEW_HEIGHT = 720;
const MAX_STEPS_PER_FRAME = 8;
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

interface Camera {
  x: number;
  y: number;
  zoom: number;
  shake: number;
  ready: boolean;
}

export interface RaceViewOptions {
  audio: AudioEngine | null;
  hud: boolean;
  /** The player's keys, asked for again each frame so a change made while paused shows up straight away. */
  keys: () => KeyBindings;
}

export class RaceView {
  readonly race: Race;
  readonly trackView: TrackView;
  readonly fx = new Effects();
  paused = false;

  private readonly audio: AudioEngine | null;
  private readonly showHud: boolean;
  private readonly getKeys: () => KeyBindings;
  private hudKeys: { from: KeyBindings; labels: HudKeys } | null = null;
  private readonly cam: Camera = { x: 0, y: 0, zoom: 1, shake: 0, ready: false };
  private accumulator = 0;
  private alpha = 0;
  private time = 0;
  private feed: FeedItem[] = [];
  private banner: Banner | null = null;
  private hintTimer = 0;
  private wrongTimer = 0;
  private stuckTimer = 0;
  private resetCooldown = 0;
  private lastView: ViewRect = { x0: 0, y0: 0, x1: 1, y1: 1 };
  private readonly pt = new TrackPoint();
  private follow: Car | null = null;
  private followAge = 0;
  private readonly engineFeeds: EngineFeed[] = [];
  private readonly feedPool: EngineFeed[] = [];
  private readonly nearbyRivals: { car: Car; d2: number }[] = [];

  constructor(race: Race, opts: RaceViewOptions) {
    this.race = race;
    this.audio = opts.audio;
    this.showHud = opts.hud;
    this.getKeys = opts.keys;
    this.trackView = new TrackView(race.track);
    race.onEvent = (e) => this.onEvent(e);
    this.follow = race.humanCar ?? race.order[0] ?? race.cars[0]!;
    this.snapCamera();
  }

  dispose(): void {
    this.race.onEvent = null;
    this.audio?.silenceLoops();
    this.trackView.dispose();
  }

  get focus(): Car {
    return this.race.humanCar ?? this.follow ?? this.race.cars[0]!;
  }

  /** Without a human driver the camera tracks the leader, switching only now and then. */
  private updateFollow(dt: number): void {
    if (this.race.humanCar) return;
    this.followAge += dt;
    const cur = this.follow;
    if (!cur || cur.state === 'wrecked' || this.followAge > 9) {
      this.follow = this.race.order.find((c) => c.state === 'racing') ?? this.race.order[0] ?? null;
      this.followAge = 0;
    }
  }

  /** Respawn the human car on the road (the reset key). */
  requestReset(): void {
    const car = this.race.humanCar;
    if (!car || this.race.phase !== 'running' || car.state !== 'racing' || this.resetCooldown > 0) return;
    this.race.respawn(car, false);
    this.resetCooldown = 4;
    this.snapCamera();
  }

  /* ------------------------------------------------------------------ update */

  update(frameDt: number): void {
    if (this.paused) return;
    const dt = Math.min(frameDt, 0.1);
    this.time += dt;
    this.resetCooldown = Math.max(0, this.resetCooldown - dt);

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
    this.updateCamera(dt);
    this.fx.update(dt, this.race, this.lastView);
    this.updateMessages(dt);
    this.updateAudio(dt);
    this.updateDriverState(dt);
  }

  private interpolated(car: Car): { x: number; y: number; a: number } {
    return {
      x: lerp(car.px, car.x, this.alpha),
      y: lerp(car.py, car.y, this.alpha),
      a: car.pa + wrapAngle(car.angle - car.pa) * this.alpha,
    };
  }

  private snapCamera(): void {
    const f = this.focus;
    this.cam.x = f.x;
    this.cam.y = f.y;
    this.cam.zoom = 1;
    this.cam.ready = true;
  }

  private updateCamera(dt: number): void {
    const f = this.focus;
    const p = this.interpolated(f);
    const lead = CAMERA_LEAD;
    const tx = p.x + f.vx * lead;
    const ty = p.y + f.vy * lead;
    const zoomTarget = lerp(ZOOM_NEAR, ZOOM_FAR, clamp(f.speed / 560, 0, 1));
    if (!this.cam.ready) this.snapCamera();
    const k = 1 - Math.exp(-6 * dt);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    this.cam.zoom += (zoomTarget - this.cam.zoom) * (1 - Math.exp(-2.2 * dt));
    this.cam.shake *= Math.exp(-9 * dt);
  }

  private updateMessages(dt: number): void {
    for (const item of this.feed) item.ttl -= dt;
    this.feed = this.feed.filter((f) => f.ttl > 0);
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
    const f = this.focus;
    const grid = race.phase === 'countdown';
    const feeds = this.engineFeeds;
    feeds.length = 0;

    // On the grid the human can rev the engine before the lights go out.
    if (f.state === 'racing' && (race.phase === 'running' || grid)) {
      const throttle = grid && f === race.humanCar ? (race.keys.up ? 1 : 0) : f.input.throttle;
      feeds.push(this.engineFeed(0, f, f.speed / f.spec.topSpeed, throttle, 1, 0, true));
    }

    // The closest rivals, kept in an insertion-sorted list of at most RIVAL_ENGINES.
    const near = this.nearbyRivals;
    near.length = 0;
    if (race.phase !== 'over' && feeds.length) {
      for (const car of race.cars) {
        if (car === f || car.state !== 'racing') continue;
        const dx = car.x - f.x;
        const dy = car.y - f.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > ENGINE_RANGE * ENGINE_RANGE) continue;
        let at = near.length;
        while (at > 0 && near[at - 1]!.d2 > d2) at--;
        if (at >= RIVAL_ENGINES) continue;
        near.splice(at, 0, { car, d2 });
        if (near.length > RIVAL_ENGINES) near.pop();
      }
      near.forEach(({ car, d2 }, i) => {
        const fall = Math.pow(1 - Math.sqrt(d2) / ENGINE_RANGE, 1.6) * RIVAL_ENGINE_GAIN;
        feeds.push(this.engineFeed(i + 1, car, car.speed / car.spec.topSpeed, car.input.throttle, fall, (car.x - f.x) / 700, false));
      });
    }

    a.setEngines(feeds, dt);
    const racing = race.phase === 'running' && f.state === 'racing';
    a.setSkid(racing ? f.skid * Math.min(1, f.speed / 200) : 0);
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

  private updateDriverState(dt: number): void {
    const f = this.focus;
    const race = this.race;
    if (race.phase !== 'running' || f.state !== 'racing' || f.finished) {
      this.wrongTimer = 0;
      this.stuckTimer = 0;
      return;
    }
    race.track.pointAt(f.loc.s, this.pt);
    const heading = Math.atan2(f.vy, f.vx);
    const wrong = f.speed > 100 && Math.abs(wrapAngle(heading - this.pt.angle)) > 2.2;
    this.wrongTimer = wrong ? this.wrongTimer + dt : Math.max(0, this.wrongTimer - dt * 2);
    this.stuckTimer = f.speed < 25 ? this.stuckTimer + dt : 0;
  }

  /* ------------------------------------------------------------------ events */

  private spatial(x: number, y: number): { volume: number; pan: number } {
    const f = this.focus;
    const dx = x - f.x;
    const dy = y - f.y;
    const d = Math.hypot(dx, dy);
    return { volume: Math.pow(clamp(1 - d / 1200, 0, 1), 1.4), pan: clamp(dx / 800, -1, 1) };
  }

  private shake(amount: number): void {
    this.cam.shake = Math.min(14, this.cam.shake + amount);
  }

  private say(text: string, color = '#ffffff', ttl = 3.6): void {
    this.feed.push({ text, color, ttl });
    if (this.feed.length > 6) this.feed.shift();
  }

  private onEvent(e: RaceEvent): void {
    this.fx.handle(e);
    const a = this.audio;
    const human = this.race.humanCar;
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
        const own = human && e.car === human.index;
        const vol = own ? 1 : s.volume * 0.8;
        if (e.weapon === 'gun') a.play('gun', { volume: vol * 0.8, pan: s.pan });
        else if (e.weapon === 'laser') a.play('laser', { volume: vol, pan: s.pan });
        else if (e.weapon === 'missile') a.play('missile', { volume: vol, pan: s.pan });
        else if (e.weapon === 'bomb') a.play('bomb', { volume: vol, pan: s.pan });
        else a.play('mine', { volume: vol, pan: s.pan });
        break;
      }
      case 'explosion': {
        const s = this.spatial(e.x, e.y);
        a?.play(e.radius > 100 ? 'bigExplosion' : 'explosion', { volume: s.volume, pan: s.pan });
        this.shake(clamp((e.radius / 110) * s.volume * 9, 0, 9));
        break;
      }
      case 'hit': {
        const s = this.spatial(e.x, e.y);
        if (human && e.car === human.index) {
          a?.play('hit', { volume: 0.9, pan: s.pan });
          this.shake(2.5);
        } else {
          a?.play('hit', { volume: s.volume * 0.5, pan: s.pan });
        }
        break;
      }
      case 'impact': {
        const s = this.spatial(e.x, e.y);
        const strength = clamp(e.strength / 400, 0.2, 1);
        a?.play(e.wall ? 'wall' : 'bump', { volume: s.volume * strength, pan: s.pan });
        if (human && e.car === human.index) this.shake(clamp(e.strength / 70, 0, 8));
        break;
      }
      case 'wreck': {
        const car = this.race.cars[e.car]!;
        const killer = e.by >= 0 ? this.race.cars[e.by] : undefined;
        const s = this.spatial(e.x, e.y);
        a?.play('wreck', { volume: s.volume, pan: s.pan });
        if (human && car === human) {
          this.banner = { text: 'WRECKED!', sub: killer ? `by ${killer.name}` : undefined, color: '#ff5d5d', age: 0, ttl: 1.7, pop: true };
          this.shake(9);
        } else if (human && killer === human) {
          this.say(`You wrecked ${car.name}  +$${KILL_BOUNTY}`, '#ffd23f');
        } else if (killer) {
          this.say(`${killer.name} wrecked ${car.name}`, 'rgba(255,255,255,0.8)', 2.6);
        } else {
          this.say(`${car.name} crashed out`, 'rgba(255,255,255,0.7)', 2.4);
        }
        break;
      }
      case 'pickup': {
        if (!human || e.car !== human.index) break;
        if (e.kind === 'cash') {
          a?.play('cash');
          this.say(`+$${e.value}`, '#ffd23f', 2);
        } else if (e.kind === 'ammo') {
          a?.play('ammo');
          this.say('AMMO', '#7ad7ff', 2);
        } else {
          a?.play('repair');
          this.say('REPAIRED', '#7dff9a', 2);
        }
        break;
      }
      case 'lap': {
        if (!human || e.car !== human.index) break;
        a?.play('lap');
        const left = this.race.laps - e.lap;
        this.say(`${left > 0 ? `LAP ${e.lap + 1}` : 'FINAL'}  ${formatTime(e.time)}${e.best ? '  BEST!' : ''}`, e.best ? '#9fe3ff' : '#ffffff', 3.2);
        break;
      }
      case 'finish': {
        if (!human || e.car !== human.index) break;
        a?.play('finish');
        this.banner = { text: 'FINISH!', sub: `You took position ${e.position} at the line`, color: '#ffd23f', age: 0, ttl: 3.2, pop: true };
        break;
      }
      case 'spin': {
        const car = this.race.cars[e.car]!;
        const s = this.spatial(car.x, car.y);
        a?.play('spin', { volume: s.volume * 0.7, pan: s.pan });
        break;
      }
      default:
        break;
    }
  }

  /* -------------------------------------------------------------------- draw */

  render(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const race = this.race;
    const theme = THEMES[race.track.theme];
    const cam = this.cam;
    const base = H / BASE_VIEW_HEIGHT;
    const scale = base * cam.zoom;
    const halfW = W / 2 / scale;
    const halfH = H / 2 / scale;
    const view: ViewRect = { x0: cam.x - halfW, y0: cam.y - halfH, x1: cam.x + halfW, y1: cam.y + halfH };
    this.lastView = view;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = theme.ground;
    ctx.fillRect(0, 0, W, H);

    const sx = (Math.random() - 0.5) * 2 * cam.shake * (H / 900);
    const sy = (Math.random() - 0.5) * 2 * cam.shake * (H / 900);
    ctx.save();
    ctx.translate(W / 2 + sx, H / 2 + sy);
    ctx.scale(scale, scale);
    ctx.translate(-cam.x, -cam.y);

    const f = this.focus;
    this.trackView.drawCached(ctx, view, scale, {
      ppu: base * TILE_ZOOM,
      spanW: W / (base * ZOOM_FAR),
      spanH: H / (base * ZOOM_FAR),
      lookX: f.vx * 1.2,
      lookY: f.vy * 1.2,
      budgetMs: race.phase === 'countdown' ? 10 : 2.5,
    });
    this.fx.drawSkids(ctx, view);
    this.drawPickups(ctx, view);
    this.drawGroundWeapons(ctx, view);
    this.drawCars(ctx, view);
    this.drawProjectiles(ctx, view);
    this.drawBeams(ctx);
    this.fx.drawParticles(ctx, view);
    this.trackView.drawTop(ctx, view);
    ctx.restore();

    if (this.showHud) {
      const f = this.focus;
      drawHud(ctx, W, H, {
        race,
        focus: f,
        trackView: this.trackView,
        feed: this.feed,
        banner: this.banner,
        showHints: this.hintTimer > 0 || race.phase === 'countdown',
        skipHint: !!race.humanCar?.finished && race.phase === 'running',
        wrongWay: this.wrongTimer > 0.8,
        stuckHint: this.stuckTimer > 3,
        autoBrake: race.assisting > 0 && f === race.humanCar,
        keys: this.keyLabels(),
        time: this.time,
      });
    }
  }

  /** What to print on the HUD for each key. Rebuilt only when the player has changed their keys. */
  private keyLabels(): HudKeys {
    const bindings = this.getKeys();
    if (this.hudKeys?.from !== bindings) {
      const label = (action: BindAction): string => bindingLabel(bindings, action);
      this.hudKeys = {
        from: bindings,
        labels: {
          accel: label('accel'),
          brake: label('brake'),
          left: label('steerL'),
          right: label('steerR'),
          front: label('front'),
          rear: label('rear'),
          mine: label('mine'),
          reset: label('reset'),
        },
      };
    }
    return this.hudKeys.labels;
  }

  private visible(view: ViewRect, x: number, y: number, m: number): boolean {
    return x > view.x0 - m && x < view.x1 + m && y > view.y0 - m && y < view.y1 + m;
  }

  private drawPickups(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    for (const p of this.race.pickups) {
      if (!p.active || !this.visible(view, p.x, p.y, 40)) continue;
      this.drawPickup(ctx, p);
    }
  }

  private drawPickup(ctx: CanvasRenderingContext2D, p: Pickup): void {
    const color = p.kind === 'cash' ? '#ffd23f' : p.kind === 'ammo' ? '#4cc3ff' : '#4cff8a';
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

  private drawGroundWeapons(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    for (const p of this.race.projectiles) {
      if (p.kind !== 'mine' && p.kind !== 'bomb') continue;
      if (!this.visible(view, p.x, p.y, 30)) continue;
      if (p.kind === 'mine') this.drawMine(ctx, p);
      else this.drawBomb(ctx, p);
    }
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
    const human = this.race.humanCar;
    const cars = [...this.race.cars].sort(
      (a, b) => (a.state === 'wrecked' ? 0 : 1) - (b.state === 'wrecked' ? 0 : 1) || (a === human ? 1 : 0) - (b === human ? 1 : 0),
    );
    for (const car of cars) {
      const p = this.interpolated(car);
      if (!this.visible(view, p.x, p.y, 80)) continue;
      this.drawCar(ctx, car, p.x, p.y, p.a);
    }
    if (human) {
      const p = this.interpolated(human);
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
        ctx.restore();
      }
    }
  }

  private drawCar(ctx: CanvasRenderingContext2D, car: Car, x: number, y: number, a: number): void {
    const L = car.spec.length;
    const W = car.spec.width;
    ctx.save();
    ctx.translate(x + 3.5, y + 4.5);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.roundRect(-L / 2, -W / 2, L, W, 6);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    if (car.invuln > 0 && Math.floor(this.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
    drawCarSprite(ctx, car.modelId, car.color, car.number, car.steerVis);
    this.drawMounts(ctx, car);
    if (car.state === 'wrecked') {
      ctx.fillStyle = 'rgba(8,8,8,0.62)';
      ctx.beginPath();
      ctx.roundRect(-L / 2, -W / 2, L, W, 6);
      ctx.fill();
    } else if (car.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${clamp(car.flash * 5, 0, 0.7)})`;
      ctx.beginPath();
      ctx.roundRect(-L / 2, -W / 2, L, W, 6);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawMounts(ctx: CanvasRenderingContext2D, car: Car): void {
    const m = CAR_MODELS[car.modelId];
    const L = m.length;
    const W = m.width;
    ctx.fillStyle = '#17171c';
    const ready = (slot: 'front' | 'rear'): boolean => car.cooldown[slot] <= 0 && car.ammo[slot] > 0;

    const front = car.front;
    if (front === 'gun') {
      ctx.fillRect(L / 2 - 4, -W * 0.2 - 1.1, 7, 2.2);
      ctx.fillRect(L / 2 - 4, W * 0.2 - 1.1, 7, 2.2);
    } else if (front === 'laser') {
      ctx.beginPath();
      ctx.arc(L / 2 - 2, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ready('front') ? '#6fe6ff' : '#2b4650';
      ctx.beginPath();
      ctx.arc(L / 2 - 1.2, 0, 1.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#2a2a32';
        ctx.fillRect(L * 0.08, side * W * 0.27 - 2.2, 10, 4.4);
        ctx.fillStyle = ready('front') ? '#ff4d3a' : '#5a2a25';
        ctx.fillRect(L * 0.08 + 10, side * W * 0.27 - 1.6, 1.8, 3.2);
      }
    }

    ctx.fillStyle = '#17171c';
    const rear = car.rear;
    if (rear === 'gun') {
      ctx.fillRect(-L / 2 - 3, -W * 0.2 - 1.1, 7, 2.2);
      ctx.fillRect(-L / 2 - 3, W * 0.2 - 1.1, 7, 2.2);
    } else if (rear === 'laser') {
      ctx.beginPath();
      ctx.arc(-L / 2 + 1.5, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ready('rear') ? '#ff6a6a' : '#4a2a2a';
      ctx.beginPath();
      ctx.arc(-L / 2 + 0.6, 0, 1.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(-L / 2 + 2, 0, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b6b78';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (car.ammo.mine > 0) {
      ctx.fillStyle = '#ffb347';
      for (const side of [-1, 1]) ctx.fillRect(-L / 2 + 5, side * W * 0.34 - 1.4, 2.8, 2.8);
    }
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
      }
    }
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
