import { clamp, closestSegmentPoints, makeSegmentClosest, pointSegmentDist2, rayCircle, wrapAngle } from '../core/math';
import type { Car } from './car';
import type { SlotId, WeaponId } from './data';
import type { HitSource, Projectile, Race } from './race';
import { TrackLocation } from './track';

const BULLET_SPEED = 1300;
const BULLET_INHERIT = 0.35;
const MISSILE_START = 340;
const MISSILE_MAX = 980;
const MISSILE_ACCEL = 720;
const MISSILE_TURN = 3.1;
const MISSILE_LIFE = 2.6;
const MISSILE_BLAST = 78;
const BOMB_FUSE = 1.35;
const BOMB_ARM = 0.3;
const BOMB_BLAST = 125;
const MINE_ARM = 0.7;
const MINE_OWNER_SAFE = 1.8;
const MINE_BLAST = 72;
const MINE_LIFE = 50;
const SPIN_TIME = 0.85;
const PLASMA_SPEED = 1050;
const PLASMA_INHERIT = 0.5;
const PLASMA_BLAST = 72;
const PLASMA_SPLASH = 28;
const FLAME_SPEED = 640;
const FLAME_SPREAD = 0.15;
const OIL_RADIUS = 58;
const OIL_LIFE = 14;
const OIL_ARM = 0.25;
const OIL_OWNER_SAFE = 1.5;
/** After skidding in oil a car can't be spun by oil again for a while, so one slick never means a string of spins. */
const OIL_IMMUNITY = 3;

const scratch = makeSegmentClosest();
const wallLoc = new TrackLocation();

function projectile(race: Race, kind: Projectile['kind'], owner: Car, slot: SlotId, x: number, y: number, vx: number, vy: number, life: number, damage: number): Projectile {
  return {
    id: race.nextProjectileId++,
    kind,
    owner: owner.index,
    x,
    y,
    vx,
    vy,
    px: x,
    py: y,
    angle: Math.atan2(vy, vx),
    life,
    age: 0,
    damage,
    radius: 0,
    target: -1,
    hint: owner.seg,
    slot,
  };
}

/** Try to fire a slot. Returns true when something was actually fired. */
export function fireWeapon(race: Race, car: Car, slot: SlotId): boolean {
  if (car.state !== 'racing' || race.phase !== 'running') return false;
  if (car.cooldown[slot] > 0 || car.ammo[slot] <= 0) return false;

  const id = car.weaponId(slot);
  const st = car.stats(slot);
  car.ammo[slot] -= 1;
  car.cooldown[slot] = st.cooldown;
  car.firedAgo[slot] = 0;

  const dir = slot === 'front' ? car.angle : car.angle + Math.PI;
  const dx = Math.cos(dir);
  const dy = Math.sin(dir);
  const muzzle = car.spec.half + car.spec.radius + 3;
  let mx = car.x + dx * muzzle;
  let my = car.y + dy * muzzle;

  switch (id) {
    case 'gun': {
      const off = car.muzzleFlip * 5;
      car.muzzleFlip = -car.muzzleFlip;
      mx += -dy * off;
      my += dx * off;
      const ang = dir + race.rng.range(-0.028, 0.028);
      race.projectiles.push(
        projectile(
          race, 'bullet', car, slot, mx, my,
          Math.cos(ang) * BULLET_SPEED + car.vx * BULLET_INHERIT,
          Math.sin(ang) * BULLET_SPEED + car.vy * BULLET_INHERIT,
          st.range / BULLET_SPEED, st.damage,
        ),
      );
      break;
    }
    case 'laser':
      fireLaser(race, car, mx, my, dx, dy, st.range, st.damage);
      break;
    case 'missile': {
      const p = projectile(race, 'missile', car, slot, mx, my, dx * MISSILE_START + car.vx * 0.5, dy * MISSILE_START + car.vy * 0.5, MISSILE_LIFE, st.damage);
      p.radius = MISSILE_BLAST;
      p.angle = dir;
      p.target = pickMissileTarget(race, car, mx, my, dir);
      race.projectiles.push(p);
      break;
    }
    case 'bomb': {
      const p = projectile(race, 'bomb', car, slot, mx, my, car.vx * 0.5 + dx * 170, car.vy * 0.5 + dy * 170, BOMB_FUSE, st.damage);
      p.radius = BOMB_BLAST;
      race.projectiles.push(p);
      break;
    }
    case 'mine': {
      const bx = car.x + dx * (muzzle + 8);
      const by = car.y + dy * (muzzle + 8);
      const p = projectile(race, 'mine', car, slot, bx, by, car.vx * 0.2, car.vy * 0.2, MINE_LIFE, st.damage);
      p.radius = MINE_BLAST;
      race.projectiles.push(p);
      mx = bx;
      my = by;
      break;
    }
    case 'plasma': {
      const p = projectile(
        race, 'plasma', car, slot, mx, my,
        dx * PLASMA_SPEED + car.vx * PLASMA_INHERIT,
        dy * PLASMA_SPEED + car.vy * PLASMA_INHERIT,
        st.range / PLASMA_SPEED, st.damage,
      );
      p.radius = PLASMA_BLAST;
      race.projectiles.push(p);
      break;
    }
    case 'flame': {
      // Fired from a moving nozzle, so the fire keeps the car's speed: it reaches as far at a standstill as flat out.
      const ang = dir + race.rng.range(-FLAME_SPREAD, FLAME_SPREAD);
      const speed = FLAME_SPEED * race.rng.range(0.85, 1.1);
      race.projectiles.push(
        projectile(race, 'flame', car, slot, mx, my, Math.cos(ang) * speed + car.vx, Math.sin(ang) * speed + car.vy, st.range / FLAME_SPEED, st.damage),
      );
      break;
    }
    case 'oil': {
      const bx = car.x + dx * (muzzle + 12);
      const by = car.y + dy * (muzzle + 12);
      const p = projectile(race, 'oil', car, slot, bx, by, car.vx * 0.15, car.vy * 0.15, OIL_LIFE, 0);
      p.radius = OIL_RADIUS;
      race.projectiles.push(p);
      mx = bx;
      my = by;
      break;
    }
  }
  race.emit({ type: 'shot', weapon: id, slot, car: car.index, x: mx, y: my });
  return true;
}

function fireLaser(race: Race, car: Car, mx: number, my: number, dx: number, dy: number, range: number, damage: number): void {
  let t = range;
  let victim: Car | null = null;
  for (const o of race.cars) {
    if (o === car || o.state !== 'racing') continue;
    const ox = o.x - mx;
    const oy = o.y - my;
    if (ox * ox + oy * oy > (range + 60) * (range + 60)) continue;
    const c = Math.cos(o.angle);
    const s = Math.sin(o.angle);
    for (const k of [-1, 0, 1]) {
      const hit = rayCircle(mx, my, dx, dy, t, o.x + c * o.spec.half * k, o.y + s * o.spec.half * k, o.spec.radius);
      if (hit >= 0 && hit < t) {
        t = hit;
        victim = o;
      }
    }
  }

  let hint = car.seg;
  for (let d = 0; d < t; d += 24) {
    race.track.locate(mx + dx * d, my + dy * d, hint, wallLoc);
    hint = wallLoc.seg;
    if (wallLoc.dist > wallLoc.barrier) {
      t = d;
      victim = null;
      break;
    }
  }

  const x1 = mx + dx * t;
  const y1 = my + dy * t;
  race.beams.push({ x0: mx, y0: my, x1, y1, ttl: 0.14, maxTtl: 0.14, owner: car.index, hit: victim !== null });
  if (victim) damageCar(race, victim, damage, car.index, 'laser', x1, y1);
  else race.emit({ type: 'spark', x: x1, y: y1 });
}

function pickMissileTarget(race: Race, car: Car, mx: number, my: number, dir: number): number {
  let best = -1;
  let bestScore = Infinity;
  for (const o of race.cars) {
    if (o === car || o.state !== 'racing') continue;
    const dx = o.x - mx;
    const dy = o.y - my;
    const dist = Math.hypot(dx, dy);
    if (dist < 50 || dist > 1100) continue;
    const off = Math.abs(wrapAngle(Math.atan2(dy, dx) - dir));
    if (off > 0.6) continue;
    const score = off * 600 + dist * 0.3;
    if (score < bestScore) {
      bestScore = score;
      best = o.index;
    }
  }
  return best;
}

export function updateProjectiles(race: Race, dt: number): void {
  const list = race.projectiles;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]!;
    p.px = p.x;
    p.py = p.y;
    p.age += dt;
    p.life -= dt;
    let dead = false;
    switch (p.kind) {
      case 'bullet':
        dead = updateBullet(race, p, dt);
        break;
      case 'missile':
        dead = updateMissile(race, p, dt);
        break;
      case 'bomb':
        dead = updateBomb(race, p, dt);
        break;
      case 'mine':
        dead = updateMine(race, p, dt);
        break;
      case 'plasma':
        dead = updatePlasma(race, p, dt);
        break;
      case 'flame':
        dead = updateFlame(race, p, dt);
        break;
      case 'oil':
        dead = updateOil(race, p, dt);
        break;
    }
    if (dead) {
      list[i] = list[list.length - 1]!;
      list.pop();
    }
  }
}

function hitsCar(car: Car, x0: number, y0: number, x1: number, y1: number, pad: number): boolean {
  const dx = car.x - x1;
  const dy = car.y - y1;
  if (dx * dx + dy * dy > 110 * 110) return false;
  const c = Math.cos(car.angle);
  const s = Math.sin(car.angle);
  const h = car.spec.half;
  closestSegmentPoints(x0, y0, x1, y1, car.x + c * h, car.y + s * h, car.x - c * h, car.y - s * h, scratch);
  const r = car.spec.radius + pad;
  return scratch.d2 <= r * r;
}

function outsideBarrier(race: Race, p: Projectile): boolean {
  race.track.locate(p.x, p.y, p.hint, wallLoc);
  p.hint = wallLoc.seg;
  return wallLoc.dist > wallLoc.barrier;
}

function updateBullet(race: Race, p: Projectile, dt: number): boolean {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  for (const car of race.cars) {
    if (car.index === p.owner || car.state !== 'racing') continue;
    if (!hitsCar(car, p.px, p.py, p.x, p.y, 1.5)) continue;
    damageCar(race, car, p.damage, p.owner, 'gun', scratch.c1x, scratch.c1y);
    car.vx += p.vx * 0.0012;
    car.vy += p.vy * 0.0012;
    return true;
  }
  if (outsideBarrier(race, p)) {
    race.emit({ type: 'spark', x: p.x, y: p.y });
    return true;
  }
  return p.life <= 0;
}

function updateMissile(race: Race, p: Projectile, dt: number): boolean {
  if (p.target >= 0) {
    const t = race.cars[p.target]!;
    if (t.state === 'racing') {
      const desired = Math.atan2(t.y - p.y, t.x - p.x);
      const diff = wrapAngle(desired - p.angle);
      const turn = MISSILE_TURN * Math.min(1, 0.4 + p.age * 1.2);
      p.angle += clamp(diff, -turn * dt, turn * dt);
    }
  }
  const speed = Math.min(MISSILE_MAX, Math.hypot(p.vx, p.vy) + MISSILE_ACCEL * dt);
  p.vx = Math.cos(p.angle) * speed;
  p.vy = Math.sin(p.angle) * speed;
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  let detonate = p.life <= 0;
  if (!detonate) {
    for (const car of race.cars) {
      if (car.state !== 'racing') continue;
      if (car.index === p.owner && p.age < 0.35) continue;
      if (hitsCar(car, p.px, p.py, p.x, p.y, 6)) {
        detonate = true;
        break;
      }
    }
  }
  if (!detonate && outsideBarrier(race, p)) detonate = true;
  if (detonate) explode(race, p.x, p.y, p.radius, p.damage, p.owner, 'missile', false, 260, true);
  return detonate;
}

function updateBomb(race: Race, p: Projectile, dt: number): boolean {
  const k = Math.exp(-2.2 * dt);
  p.vx *= k;
  p.vy *= k;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  let detonate = p.life <= 0;
  if (!detonate && p.age > BOMB_ARM) {
    for (const car of race.cars) {
      if (car.state !== 'racing') continue;
      const c = Math.cos(car.angle);
      const s = Math.sin(car.angle);
      const h = car.spec.half;
      const r = car.spec.radius + 14;
      if (pointSegmentDist2(p.x, p.y, car.x + c * h, car.y + s * h, car.x - c * h, car.y - s * h) < r * r) {
        detonate = true;
        break;
      }
    }
  }
  if (detonate) explode(race, p.x, p.y, p.radius, p.damage, p.owner, 'bomb', true, 420, false);
  return detonate;
}

function updateMine(race: Race, p: Projectile, dt: number): boolean {
  const k = Math.exp(-4 * dt);
  p.vx *= k;
  p.vy *= k;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (p.age >= MINE_ARM) {
    for (const car of race.cars) {
      if (car.state !== 'racing') continue;
      if (car.index === p.owner && p.age < MINE_OWNER_SAFE) continue;
      const c = Math.cos(car.angle);
      const s = Math.sin(car.angle);
      const h = car.spec.half;
      const r = car.spec.radius + 10;
      if (pointSegmentDist2(p.x, p.y, car.x + c * h, car.y + s * h, car.x - c * h, car.y - s * h) < r * r) {
        explode(race, p.x, p.y, p.radius, p.damage, p.owner, 'mine', true, 380, false);
        return true;
      }
    }
  }
  return p.life <= 0;
}

function updatePlasma(race: Race, p: Projectile, dt: number): boolean {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  for (const car of race.cars) {
    // The bolt flies through its owner and through cars that are still flashing after a respawn.
    if (car.index === p.owner || car.state !== 'racing' || car.invuln > 0) continue;
    if (!hitsCar(car, p.px, p.py, p.x, p.y, 8)) continue;
    // Enough damage to finish the car whatever its armor.
    damageCar(race, car, car.hp / (1 - car.spec.damageReduction) + 1, p.owner, 'plasma', scratch.c1x, scratch.c1y);
    explode(race, p.x, p.y, p.radius, PLASMA_SPLASH, p.owner, 'plasma', false, 300, true);
    return true;
  }
  if (outsideBarrier(race, p)) {
    race.emit({ type: 'explosion', x: p.x, y: p.y, radius: 26, weapon: 'plasma' });
    return true;
  }
  return p.life <= 0;
}

function updateFlame(race: Race, p: Projectile, dt: number): boolean {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  // The fire widens as it travels.
  const pad = 4 + p.age * 36;
  for (const car of race.cars) {
    if (car.index === p.owner || car.state !== 'racing' || car.invuln > 0) continue;
    if (!hitsCar(car, p.px, p.py, p.x, p.y, pad)) continue;
    damageCar(race, car, p.damage, p.owner, 'flame', scratch.c1x, scratch.c1y);
    return true;
  }
  return p.life <= 0 || outsideBarrier(race, p);
}

function updateOil(race: Race, p: Projectile, dt: number): boolean {
  const k = Math.exp(-4 * dt);
  p.vx *= k;
  p.vy *= k;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (p.age >= OIL_ARM) {
    for (const car of race.cars) {
      if (car.state !== 'racing' || car.invuln > 0 || car.slick > 0) continue;
      if (car.index === p.owner && p.age < OIL_OWNER_SAFE) continue;
      const c = Math.cos(car.angle);
      const s = Math.sin(car.angle);
      const h = car.spec.half;
      const r = p.radius * 0.9 + car.spec.radius * 0.5;
      if (pointSegmentDist2(p.x, p.y, car.x + c * h, car.y + s * h, car.x - c * h, car.y - s * h) < r * r) {
        car.slick = OIL_IMMUNITY;
        startSpin(race, car);
      }
    }
  }
  return p.life <= 0;
}

export function explode(
  race: Race, x: number, y: number, radius: number, damage: number, owner: number,
  weapon: WeaponId, spin: boolean, push: number, ownerImmune: boolean,
): void {
  race.emit({ type: 'explosion', x, y, radius, weapon });
  for (const car of race.cars) {
    const c = Math.cos(car.angle);
    const s = Math.sin(car.angle);
    const h = car.spec.half;
    const d = Math.sqrt(pointSegmentDist2(x, y, car.x + c * h, car.y + s * h, car.x - c * h, car.y - s * h)) - car.spec.radius;
    if (d > radius) continue;
    if (ownerImmune && car.index === owner) continue;
    const falloff = clamp(1 - Math.max(0, d) / radius, 0.25, 1);
    const wasRacing = car.state === 'racing';
    damageCar(race, car, damage * falloff, owner, weapon, x, y);
    let nx = car.x - x;
    let ny = car.y - y;
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const impulse = (push * falloff) / car.spec.mass;
    car.vx += nx * impulse;
    car.vy += ny * impulse;
    if (spin && wasRacing && falloff > 0.45 && car.state === 'racing' && car.invuln <= 0) startSpin(race, car);
  }
}

function startSpin(race: Race, car: Car): void {
  car.spin = SPIN_TIME;
  car.spinDir = race.rng.sign();
  car.w = car.spinDir * 6;
  race.emit({ type: 'spin', car: car.index });
}

export function damageCar(race: Race, car: Car, amount: number, owner: number, source: HitSource, x: number, y: number): void {
  if (car.state !== 'racing' || car.invuln > 0 || amount <= 0) return;
  const dmg = amount * (1 - car.spec.damageReduction);
  car.hp -= dmg;
  car.flash = 0.12;
  car.lastHitBy = owner;
  const src = owner >= 0 ? race.cars[owner] : undefined;
  if (src && src !== car) src.damageDealt += dmg;
  race.emit({ type: 'hit', x, y, car: car.index, source, damage: dmg });
  if (car.hp <= 0) race.wreck(car, owner, source);
}
