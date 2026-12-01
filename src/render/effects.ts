import { TAU, clamp } from '../core/math';
import type { Car } from '../game/car';
import { NITRO_FADE, THEMES } from '../game/data';
import type { Race, RaceEvent } from '../game/race';
import { SkidTrails, type Trail } from './skidMarks';
import type { ViewRect } from './trackView';

type Kind = 'smoke' | 'fire' | 'spark' | 'dust' | 'debris' | 'ring' | 'flash' | 'flake' | 'ember';

interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  rot: number;
  vr: number;
  color: string;
  alpha: number;
  drag: number;
}

const MAX_PARTICLES = 1400;

const FIRE_STEPS = Array.from({ length: 16 }, (_, i) => {
  const t = i / 15;
  return `rgb(255,${Math.round(210 - 150 * t)},${Math.round(70 - 60 * t)})`;
});

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

export class Effects {
  private pool: Particle[] = [];
  private count = 0;
  private readonly additive: Particle[] = [];
  private readonly skids = new SkidTrails();

  clear(): void {
    this.count = 0;
    this.skids.clear();
  }

  /** The tyre marks made since the last call, to be printed into the ground. */
  takeSkids(): Trail[] {
    return this.skids.take();
  }

  private spawn(kind: Kind, x: number, y: number, vx: number, vy: number, life: number, size: number, grow: number, color: string, alpha = 1, drag = 0): Particle | null {
    if (this.count >= MAX_PARTICLES) return null;
    let p = this.pool[this.count];
    if (!p) {
      p = { kind, x, y, vx, vy, life, max: life, size, grow, rot: 0, vr: 0, color, alpha, drag };
      this.pool[this.count] = p;
    } else {
      p.kind = kind;
      p.x = x;
      p.y = y;
      p.vx = vx;
      p.vy = vy;
      p.life = life;
      p.max = life;
      p.size = size;
      p.grow = grow;
      p.rot = 0;
      p.vr = 0;
      p.color = color;
      p.alpha = alpha;
      p.drag = drag;
    }
    this.count++;
    return p;
  }

  /* ---------------------------------------------------------- event reactions */

  handle(e: RaceEvent): void {
    switch (e.type) {
      case 'shot': {
        if (e.weapon === 'gun') {
          this.spawn('flash', e.x, e.y, 0, 0, 0.05, 8, -80, '#ffe9a0', 0.95);
        } else if (e.weapon === 'missile') {
          this.spawn('flash', e.x, e.y, 0, 0, 0.1, 12, -80, '#ffd07a', 0.9);
          for (let i = 0; i < 4; i++) this.spawn('smoke', e.x, e.y, rnd(-30, 30), rnd(-30, 30), rnd(0.4, 0.8), 6, 18, '#cfcfd4', 0.6);
        } else if (e.weapon === 'laser') {
          this.spawn('flash', e.x, e.y, 0, 0, 0.1, 11, -70, '#aef0ff', 0.9);
        } else if (e.weapon === 'flame') {
          this.spawn('flash', e.x, e.y, 0, 0, 0.08, 8, -60, '#ffb347', 0.8);
        } else if (e.weapon === 'plasma') {
          this.spawn('flash', e.x, e.y, 0, 0, 0.2, 24, -90, '#e4f8ff', 0.95);
          this.spawn('ring', e.x, e.y, 0, 0, 0.32, 8, 100, '#a56bff', 0.9);
        } else if (e.weapon === 'oil') {
          for (let i = 0; i < 5; i++) this.spawn('dust', e.x, e.y, rnd(-40, 40), rnd(-40, 40), rnd(0.3, 0.6), 4, 14, '#2b2540', 0.6);
        } else if (e.weapon === 'shield') {
          this.spawn('ring', e.x, e.y, 0, 0, 0.5, 10, 90, '#59e0ff', 0.9);
          this.spawn('flash', e.x, e.y, 0, 0, 0.2, 18, -70, '#bff3ff', 0.7);
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * TAU;
            this.spawn('spark', e.x, e.y, Math.cos(a) * 170, Math.sin(a) * 170, 0.3, 2, 0, '#8fe8ff', 1, 3);
          }
        } else {
          for (let i = 0; i < 4; i++) this.spawn('dust', e.x, e.y, rnd(-40, 40), rnd(-40, 40), rnd(0.3, 0.6), 4, 14, '#bdb6a8', 0.5);
        }
        break;
      }
      case 'explosion':
        if (e.weapon === 'plasma') this.plasmaBurst(e.x, e.y, e.radius);
        else this.explosion(e.x, e.y, e.radius);
        break;
      case 'hit': {
        if (e.source === 'flame') {
          // Fire hits many times a second: a flicker of flame on the car, not a shower of sparks.
          if (Math.random() < 0.5) this.spawn('fire', e.x, e.y, rnd(-40, 40), rnd(-40, 40), rnd(0.2, 0.4), 6, 20, '#ff9b2e', 0.9, 2);
          break;
        }
        const plasma = e.source === 'plasma';
        const n = plasma ? 14 : e.source === 'gun' ? 3 : 6;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          const s = rnd(80, 260);
          this.spawn('spark', e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.12, 0.3), 2, 0, plasma ? (i % 2 ? '#8fe8ff' : '#c79bff') : '#ffd36a', 1, 2);
        }
        break;
      }
      case 'spark':
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * TAU;
          const s = rnd(60, 200);
          this.spawn('spark', e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.1, 0.25), 2, 0, '#ffe08a', 1, 2);
        }
        break;
      case 'impact': {
        const n = Math.min(14, Math.round(e.strength / 40));
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          const s = rnd(80, 320);
          this.spawn('spark', e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.15, 0.4), 2, 0, '#ffc857', 1, 2.5);
        }
        if (e.strength > 160) for (let i = 0; i < 3; i++) this.spawn('dust', e.x, e.y, rnd(-50, 50), rnd(-50, 50), rnd(0.4, 0.8), 6, 22, '#c8c0b0', 0.55);
        break;
      }
      case 'wreck': {
        // A plasma kill already has its own explosion.
        if (e.source !== 'plasma') this.explosion(e.x, e.y, 110);
        for (let i = 0; i < 8; i++) {
          const p = this.spawn('debris', e.x, e.y, rnd(-260, 260), rnd(-260, 260), rnd(0.7, 1.5), rnd(2, 4), 0, '#1d1d22', 1, 1.6);
          if (p) {
            p.rot = rnd(0, TAU);
            p.vr = rnd(-12, 12);
          }
        }
        break;
      }
      case 'pickup': {
        const color = e.kind === 'cash' ? '#ffd23f' : e.kind === 'ammo' ? '#7ad7ff' : e.kind === 'tires' ? '#c9a0ff' : '#7dff9a';
        this.spawn('ring', e.x, e.y, 0, 0, 0.45, 8, 80, color, 0.9);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          this.spawn('spark', e.x, e.y, Math.cos(a) * 140, Math.sin(a) * 140, 0.35, 2, 0, color, 1, 3);
        }
        break;
      }
      case 'mystery': {
        // A flash where the crate was, a pink ring and a fountain of sparks.
        this.spawn('flash', e.x, e.y, 0, 0, 0.18, 24, -100, '#ffd9f4', 0.9);
        this.spawn('ring', e.x, e.y, 0, 0, 0.5, 8, 110, '#ff6bdc', 0.9);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          this.spawn('spark', e.x, e.y, Math.cos(a) * 170, Math.sin(a) * 170, 0.4, 2, 0, i % 2 ? '#ff6bdc' : '#ffe6f8', 1, 3);
        }
        break;
      }
      case 'patch':
        if (e.kind === 'ice') {
          // A glitter of frost where the tires touch the ice.
          this.spawn('ring', e.x, e.y, 0, 0, 0.35, 6, 70, '#d8f3ff', 0.7);
          for (let i = 0; i < 7; i++) this.spawn('spark', e.x, e.y, rnd(-130, 130), rnd(-130, 130), rnd(0.2, 0.45), 2, 0, i % 2 ? '#e6fbff' : '#9fdcff', 1, 2);
        } else {
          // A splash of mud thrown up.
          for (let i = 0; i < 9; i++) this.spawn('dust', e.x, e.y, rnd(-110, 110), rnd(-110, 110), rnd(0.4, 0.8), 5, 14, '#6b4a2b', 0.75);
        }
        break;
      case 'respawn':
        this.spawn('ring', e.x, e.y, 0, 0, 0.6, 14, 120, '#ffffff', 0.8);
        break;
      case 'shield': {
        // Bullets and flames land many times a second: a couple of sparks each, the bubble does the rest.
        const n = e.source === 'flame' || e.source === 'gun' ? 2 : 7;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          const s = rnd(80, 240);
          this.spawn('spark', e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.1, 0.25), 2, 0, i % 2 ? '#8fe8ff' : '#e6fbff', 1, 2);
        }
        this.spawn('flash', e.x, e.y, 0, 0, 0.1, 7, -40, '#aef0ff', 0.9);
        break;
      }
      case 'nitro':
        this.spawn('flash', e.x, e.y, 0, 0, 0.2, 28, -100, '#d6f1ff', 0.9);
        this.spawn('ring', e.x, e.y, 0, 0, 0.45, 10, 130, '#6fd2ff', 0.85);
        break;
      case 'boost':
        // A boost strip: a flare of orange sparks thrown back off the road, a smaller ring than a canister's.
        this.spawn('flash', e.x, e.y, 0, 0, 0.16, 22, -90, '#fff0c2', 0.85);
        this.spawn('ring', e.x, e.y, 0, 0, 0.35, 8, 110, '#ffb347', 0.8);
        for (let i = 0; i < 6; i++) this.spawn('spark', e.x, e.y, rnd(-160, 160), rnd(-160, 160), rnd(0.15, 0.35), 2, 0, i % 2 ? '#ffd23f' : '#ff9a1a', 1, 2);
        break;
      case 'jump':
      case 'ramp':
        // The springs let go: a green ring on the ground and a puff of dust under the car.
        this.spawn('ring', e.x, e.y, 0, 0, 0.4, 10, 150, '#9bff6a', 0.9);
        this.spawn('flash', e.x, e.y, 0, 0, 0.14, 22, -90, '#eaffd6', 0.85);
        for (let i = 0; i < 6; i++) this.spawn('dust', e.x, e.y, rnd(-70, 70), rnd(-70, 70), rnd(0.4, 0.8), 5, 20, '#c8c0b0', 0.5);
        break;
      case 'land': {
        // A hard landing kicks up more than a soft one.
        const hard = clamp(e.speed / 500, 0.3, 1);
        this.spawn('ring', e.x, e.y, 0, 0, 0.35, 8, 120 * hard, '#e6e0d2', 0.7);
        for (let i = 0; i < 4 + Math.round(6 * hard); i++) this.spawn('dust', e.x, e.y, rnd(-110, 110) * hard, rnd(-110, 110) * hard, rnd(0.45, 0.9), 6, 22, '#c8c0b0', 0.55);
        break;
      }
      default:
        break;
    }
  }

  /** A plasma hit: a cold violet and cyan burst instead of orange fire. */
  private plasmaBurst(x: number, y: number, radius: number): void {
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * TAU;
      const s = rnd(30, radius * 2.6);
      this.spawn('flash', x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.25, 0.55), rnd(6, radius * 0.26), -rnd(8, 24), i % 2 ? '#7fe3ff' : '#b07bff', 0.9, 2.6);
    }
    this.spawn('flash', x, y, 0, 0, 0.16, radius * 0.55, -radius * 3.4, '#f2fcff', 0.9);
    this.spawn('ring', x, y, 0, 0, 0.45, 10, radius * 5, '#7fe3ff', 0.85);
    this.spawn('ring', x, y, 0, 0, 0.6, 6, radius * 3.2, '#b07bff', 0.8);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      const s = rnd(140, 460);
      this.spawn('spark', x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.25, 0.6), 2, 0, i % 2 ? '#aef0ff' : '#d3b3ff', 1, 2);
    }
  }

  private explosion(x: number, y: number, radius: number): void {
    const fire = Math.round(6 + radius / 5);
    for (let i = 0; i < fire; i++) {
      const a = Math.random() * TAU;
      const s = rnd(20, radius * 2.2);
      this.spawn('fire', x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.3, 0.7), rnd(8, radius * 0.32), rnd(20, 70), '#ffb347', 0.95, 2.4);
    }
    this.spawn('flash', x, y, 0, 0, 0.14, radius * 0.7, -radius * 2, '#fff2c8', 0.95);
    this.spawn('ring', x, y, 0, 0, 0.35, 10, radius * 4.5, '#ffd9a0', 0.8);
    const smoke = Math.round(4 + radius / 12);
    for (let i = 0; i < smoke; i++) {
      const a = Math.random() * TAU;
      const s = rnd(10, radius * 0.9);
      const g = Math.round(rnd(40, 90));
      this.spawn('smoke', x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.9, 1.9), rnd(10, 18), rnd(12, 32), `rgb(${g},${g},${g})`, 0.7, 1.5);
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const s = rnd(120, 420);
      this.spawn('spark', x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.25, 0.6), 2, 0, '#ffd36a', 1, 2);
    }
  }

  /* -------------------------------------------------------------------- update */

  /** `views` are the world rectangles the players are looking at: weather is only made where somebody can see it. */
  update(dt: number, race: Race, views: readonly ViewRect[]): void {
    const theme = THEMES[race.track.theme];

    for (const car of race.cars) this.emitFromCar(car, dt, theme.shoulder, race.time, views);

    for (const p of race.projectiles) {
      if (p.kind === 'missile') {
        if (Math.random() < dt * 90) this.spawn('smoke', p.x, p.y, rnd(-15, 15), rnd(-15, 15), rnd(0.35, 0.7), 4, 14, '#d6d6da', 0.55);
        if (Math.random() < dt * 60) this.spawn('fire', p.x, p.y, rnd(-20, 20), rnd(-20, 20), 0.18, 5, -14, '#ffb347', 0.9);
      } else if (p.kind === 'bomb' && Math.random() < dt * 25) {
        this.spawn('spark', p.x, p.y, rnd(-50, 50), rnd(-50, 50), 0.2, 2, 0, '#ffd36a', 1, 2);
      } else if (p.kind === 'flame') {
        // The fire itself is made of particles: one per frame along the way joins the single shots into a stream.
        this.spawn('fire', p.x + rnd(-3, 3), p.y + rnd(-3, 3), rnd(-25, 25), rnd(-25, 25), rnd(0.14, 0.26), 4 + p.age * 26, 34, '#ffb347', 0.85, 2);
      } else if (p.kind === 'plasma' && Math.random() < dt * 120) {
        this.spawn('flash', p.x, p.y, rnd(-30, 30), rnd(-30, 30), rnd(0.15, 0.3), rnd(3, 6), -10, Math.random() < 0.5 ? '#9fe9ff' : '#c79bff', 0.8, 2);
      }
    }

    for (const view of views) this.emitAmbient(dt, theme.ambient, view);

    for (let i = this.count - 1; i >= 0; i--) {
      const p = this.pool[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        const last = this.pool[this.count - 1]!;
        this.pool[this.count - 1] = p;
        this.pool[i] = last;
        this.count--;
        continue;
      }
      const damp = p.drag > 0 ? Math.exp(-p.drag * dt) : 1;
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size = Math.max(0, p.size + p.grow * dt);
      p.rot += p.vr * dt;
      if (p.kind === 'ember') p.vy -= 30 * dt;
    }
  }

  private emitFromCar(car: Car, dt: number, dustColor: string, now: number, views: readonly ViewRect[]): void {
    const c = Math.cos(car.angle);
    const s = Math.sin(car.angle);
    const half = car.spec.length / 2;
    const rx = car.x - c * half * 0.62;
    const ry = car.y - s * half * 0.62;
    const lateral = car.spec.width * 0.42;

    const wheel = car.index * 2;
    if (car.skid > 0.2 && car.state === 'racing') {
      [-1, 1].forEach((side, k) => {
        const wx = rx - s * lateral * side;
        const wy = ry + c * lateral * side;
        this.skids.add(wheel + k, wx, wy, 0.18 + 0.3 * car.skid);
        if (Math.random() < dt * 38 * car.skid) {
          this.spawn('smoke', wx, wy, rnd(-12, 12) - car.vx * 0.05, rnd(-12, 12) - car.vy * 0.05, rnd(0.45, 0.9), 5, 16, '#e4e4e8', 0.4 * car.skid + 0.1);
        }
      });
    } else {
      this.skids.end(wheel);
      this.skids.end(wheel + 1);
    }

    if (car.offroad && car.speed > 130 && car.state === 'racing' && Math.random() < dt * 40) {
      this.spawn('dust', rx, ry, rnd(-25, 25), rnd(-25, 25), rnd(0.5, 1), 5, 18, dustColor, 0.45);
    }

    if (car.pushTime > 0 && car.state === 'racing') this.nitroJet(car, dt, c, s, half);

    const hpRatio = car.hp / car.spec.maxHp;
    if (car.state === 'racing' && hpRatio < 0.38) {
      const rate = (0.38 - hpRatio) * 100;
      if (Math.random() < dt * rate) {
        const g = Math.round(rnd(30, 70));
        this.spawn('smoke', car.x + c * half * 0.3, car.y + s * half * 0.3, rnd(-14, 14), rnd(-14, 14), rnd(0.6, 1.2), 5, 14, `rgb(${g},${g},${g})`, 0.65);
      }
      if (hpRatio < 0.17 && Math.random() < dt * 14) {
        this.spawn('fire', car.x + c * half * 0.3, car.y + s * half * 0.3, rnd(-10, 10), rnd(-10, 10), 0.3, 6, -10, '#ff9a3c', 0.9);
      }
    }
    if (car.state === 'wrecked' && (!car.out || views.some((v) => car.x > v.x0 - 400 && car.x < v.x1 + 400 && car.y > v.y0 - 400 && car.y < v.y1 + 400))) {
      // A car that is out of the race burns on for the rest of it, but only where somebody can see it, and gently once the blast is over.
      const rate = car.out && now - car.outAt > 2.5 ? 0.15 : 1;
      if (Math.random() < dt * 70 * rate) this.spawn('fire', car.x + rnd(-14, 14), car.y + rnd(-10, 10), rnd(-20, 20), rnd(-30, 0), rnd(0.25, 0.5), rnd(5, 10), -8, '#ff8a2a', 0.95);
      if (Math.random() < dt * 50 * rate) {
        const g = Math.round(rnd(20, 50));
        this.spawn('smoke', car.x + rnd(-10, 10), car.y + rnd(-8, 8), rnd(-20, 20), rnd(-40, -10), rnd(0.9, 1.6), 8, 20, `rgb(${g},${g},${g})`, 0.75);
      }
    }
  }

  /**
   * A burning canister: the flame itself is a picture drawn with the car (see `drawNitroFlame`), so all that is made here is
   * a thin trail of blue-white sparks thrown out behind it. The more particles, the more drawing calls a frame.
   */
  private nitroJet(car: Car, dt: number, c: number, s: number, half: number): void {
    const burn = Math.min(1, car.pushTime / NITRO_FADE);
    const ex = car.x - c * (half + 1);
    const ey = car.y - s * (half + 1);
    const lateral = car.spec.width * 0.18;
    let n = dt * 26 * burn;
    while (n > 0) {
      if (n < 1 && Math.random() >= n) break;
      n--;
      const side = Math.random() < 0.5 ? -1 : 1;
      const jx = ex - s * lateral * side * Math.random();
      const jy = ey + c * lateral * side * Math.random();
      const back = rnd(220, 380);
      const vx = -c * back + car.vx * 0.5 + rnd(-40, 40);
      const vy = -s * back + car.vy * 0.5 + rnd(-40, 40);
      this.spawn('flash', jx, jy, vx, vy, rnd(0.18, 0.3), rnd(2.5, 4.5), -rnd(4, 8), Math.random() < 0.6 ? '#9fe6ff' : '#ffd6a0', 0.9, 2);
    }
  }

  private emitAmbient(dt: number, kind: 'none' | 'snow' | 'dust' | 'embers', view: ViewRect): void {
    if (kind === 'none') return;
    const w = view.x1 - view.x0;
    const h = view.y1 - view.y0;
    const rate = (w * h) / 5200;
    if (Math.random() >= Math.min(1, dt * rate)) return;
    const x = view.x0 + Math.random() * w;
    if (kind === 'snow') {
      this.spawn('flake', x, view.y0 - 10, rnd(-25, 25), rnd(50, 110), rnd(5, 9), rnd(1.6, 3), 0, '#ffffff', 0.85);
    } else if (kind === 'dust') {
      this.spawn('dust', view.x0 - 20, view.y0 + Math.random() * h, rnd(90, 190), rnd(-15, 15), rnd(4, 7), rnd(10, 22), 4, '#d9c08a', 0.13);
    } else {
      this.spawn('ember', x, view.y1 + 10, rnd(-20, 20), rnd(-70, -30), rnd(3, 6), rnd(1.5, 2.6), 0, '#ff8a3c', 0.9);
    }
  }

  /* --------------------------------------------------------------------- draw */

  /**
   * The bright particles (the flashes of shots, flames and the fire of explosions), for night mode to light the dark with:
   * for each, where it is, how far it shines, how brightly (0 to 1) and in what colour. Only those near the view.
   */
  eachGlow(view: ViewRect, fn: (x: number, y: number, radius: number, brightness: number, color: string) => void): void {
    const m = 200;
    for (let i = 0; i < this.count; i++) {
      const p = this.pool[i]!;
      if (p.kind !== 'flash' && p.kind !== 'fire') continue;
      if (p.x < view.x0 - m || p.x > view.x1 + m || p.y < view.y0 - m || p.y > view.y1 + m) continue;
      const t = 1 - p.life / p.max;
      const brightness = p.alpha * (1 - t);
      if (brightness <= 0.02) continue;
      if (p.kind === 'flash') fn(p.x, p.y, 30 + Math.max(0, p.size) * 2.6, brightness, p.color);
      else fn(p.x, p.y, 26 + p.size * 2.4, brightness * 0.8, FIRE_STEPS[Math.min(15, Math.floor(t * 16))]!);
    }
  }

  drawParticles(ctx: CanvasRenderingContext2D, view: ViewRect): void {
    const m = 80;
    const additive = this.additive;
    additive.length = 0;
    for (let i = 0; i < this.count; i++) {
      const p = this.pool[i]!;
      if (p.x < view.x0 - m || p.x > view.x1 + m || p.y < view.y0 - m || p.y > view.y1 + m) continue;
      switch (p.kind) {
        case 'smoke':
        case 'dust': {
          const t = 1 - p.life / p.max;
          ctx.globalAlpha = p.alpha * (1 - t) * Math.min(1, t * 6 + 0.35);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        }
        case 'flake': {
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.size, p.size);
          break;
        }
        case 'debris': {
          ctx.globalAlpha = Math.min(1, p.life * 2);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2);
          ctx.restore();
          break;
        }
        default:
          additive.push(p);
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const p of additive) {
      const t = 1 - p.life / p.max;
      switch (p.kind) {
        case 'fire': {
          ctx.globalAlpha = p.alpha * (1 - t);
          ctx.fillStyle = FIRE_STEPS[Math.min(15, Math.floor(t * 16))]!;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        }
        case 'flash': {
          ctx.globalAlpha = p.alpha * (1 - t);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.1, p.size), 0, TAU);
          ctx.fill();
          break;
        }
        case 'ring': {
          ctx.globalAlpha = p.alpha * (1 - t);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1 + 4 * (1 - t);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.stroke();
          break;
        }
        case 'spark': {
          ctx.globalAlpha = Math.min(1, p.life * 5);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
          ctx.stroke();
          break;
        }
        case 'ember': {
          ctx.globalAlpha = p.alpha * Math.min(1, p.life);
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.size, p.size);
          break;
        }
        default:
          break;
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}
