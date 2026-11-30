import { describe, expect, it } from 'vitest';
import { buildTrack, createRace } from '../src/game/championship';
import { KILL_BOUNTY, SHIELD_REACH, SIM_DT, shieldDuration, type SlotId, type WeaponId } from '../src/game/data';
import type { Projectile, Race, RaceEvent } from '../src/game/race';
import { TrackPoint } from '../src/game/track';
import { damageCar, fireWeapon, updateProjectiles } from '../src/game/weapons';
import { season } from './helpers/champ';

function newRace(seed = 5, round = 0): Race {
  const champ = season({ seed });
  champ.round = round;
  return createRace(champ, buildTrack(champ));
}

/** Put two cars on the start straight, the second one `gap` units ahead of the first, both facing along the road. */
function faceOff(race: Race, gap: number): void {
  const track = race.track;
  const p = new TrackPoint();
  const [a, b] = [race.cars[0]!, race.cars[1]!];
  track.pointAt(track.length - 380, p);
  a.place(p.x, p.y, p.angle);
  track.pointAt(track.length - 380 + gap, p);
  b.place(p.x, p.y, p.angle);
  for (const car of [a, b]) {
    track.locate(car.x, car.y, -1, car.loc);
    car.seg = car.loc.seg;
    car.invuln = 0;
  }
  race.phase = 'running';
}

function advance(race: Race, seconds: number): void {
  for (let t = 0; t < seconds; t += SIM_DT) updateProjectiles(race, SIM_DT);
}

describe('weapons', () => {
  it('machine gun bullets damage the car in front', () => {
    const race = newRace();
    faceOff(race, 220);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    const before = b.hp;
    a.front = 'gun';
    for (let i = 0; i < 10; i++) {
      a.cooldown.front = 0;
      expect(fireWeapon(race, a, 'front')).toBe(true);
      advance(race, 0.06);
    }
    advance(race, 0.5);
    expect(b.hp).toBeLessThan(before);
    expect(a.ammo.front).toBe(a.stats('front').maxAmmo - 10);
  });

  it('rear weapons shoot backwards', () => {
    const race = newRace();
    faceOff(race, 220);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    const before = a.hp;
    b.rear = 'gun';
    for (let i = 0; i < 10; i++) {
      b.cooldown.rear = 0;
      fireWeapon(race, b, 'rear');
      advance(race, 0.06);
    }
    advance(race, 0.5);
    expect(a.hp).toBeLessThan(before);
  });

  it('a laser hits instantly and leaves a beam', () => {
    const race = newRace();
    faceOff(race, 300);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    a.front = 'laser';
    a.levels.laser = 1;
    a.ammo.front = a.stats('front').maxAmmo;
    const before = b.hp;
    expect(fireWeapon(race, a, 'front')).toBe(true);
    expect(b.hp).toBeCloseTo(before - a.stats('front').damage * (1 - b.spec.damageReduction), 5);
    expect(race.beams).toHaveLength(1);
    expect(race.beams[0]!.hit).toBe(true);
  });

  it('a mine dropped on the road blows up the next car that drives over it and spins it', () => {
    const race = newRace();
    faceOff(race, 400);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    expect(fireWeapon(race, a, 'mine')).toBe(true);
    const mine = race.projectiles.find((p) => p.kind === 'mine')!;
    expect(mine).toBeDefined();
    b.place(mine.x, mine.y, b.angle);
    b.invuln = 0;
    const before = b.hp;
    advance(race, 1.2);
    expect(race.projectiles.some((p) => p.kind === 'mine')).toBe(false);
    expect(b.hp).toBeLessThan(before);
  });

  it('missiles home in on a target and explode', () => {
    const race = newRace();
    faceOff(race, 350);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    a.front = 'missile';
    a.levels.missile = 1;
    a.ammo.front = a.stats('front').maxAmmo;
    const before = b.hp;
    expect(fireWeapon(race, a, 'front')).toBe(true);
    expect(race.projectiles.some((p) => p.kind === 'missile' && p.target === b.index)).toBe(true);
    advance(race, 1.5);
    expect(b.hp).toBeLessThan(before);
    expect(race.projectiles.some((p) => p.kind === 'missile')).toBe(false);
  });

  it('respects cooldown and ammunition', () => {
    const race = newRace();
    faceOff(race, 300);
    const a = race.cars[0]!;
    expect(fireWeapon(race, a, 'front')).toBe(true);
    expect(fireWeapon(race, a, 'front')).toBe(false);
    a.cooldown.front = 0;
    a.ammo.front = 0;
    expect(fireWeapon(race, a, 'front')).toBe(false);
  });

  it('wrecking a car pays a bounty and the car respawns invulnerable on the road', () => {
    const race = newRace();
    faceOff(race, 220);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    b.hp = 0.5;
    a.cooldown.front = 0;
    fireWeapon(race, a, 'front');
    advance(race, 0.6);
    expect(b.state).toBe('wrecked');
    expect(a.kills).toBe(1);
    expect(a.cash).toBe(KILL_BOUNTY);
    expect(events.some((e) => e.type === 'wreck' && e.car === b.index && e.by === a.index)).toBe(true);

    for (let i = 0; i < 3 / SIM_DT && b.state === 'wrecked'; i++) race.step(SIM_DT);
    expect(b.state).toBe('racing');
    expect(b.invuln).toBeGreaterThan(0);
    expect(b.hp).toBeGreaterThan(0);
    expect(b.loc.dist).toBeLessThan(b.loc.hw);
  });
});

function arm(race: Race, id: WeaponId, slot: SlotId): void {
  const a = race.cars[0]!;
  a[slot] = id;
  a.levels[id] = 1;
  a.ammo[slot] = a.stats(slot).maxAmmo;
  a.cooldown[slot] = 0;
}

describe('plasma cannon', () => {
  it('destroys a car in one hit, however much armor it has', () => {
    const race = newRace();
    faceOff(race, 400);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    arm(race, 'plasma', 'front');
    b.spec = { ...b.spec, damageReduction: 0.6, maxHp: 400 };
    b.hp = 400;
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    expect(fireWeapon(race, a, 'front')).toBe(true);
    advance(race, 1);
    expect(b.state).toBe('wrecked');
    expect(a.kills).toBe(1);
    const wreck = events.find((e) => e.type === 'wreck');
    expect(wreck).toMatchObject({ car: b.index, by: a.index, source: 'plasma' });
    expect(race.projectiles.some((p) => p.kind === 'plasma')).toBe(false);
  });

  it('keeps its victim out longer than an ordinary wreck, and has few shots with a long reload', () => {
    const race = newRace();
    faceOff(race, 300);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    arm(race, 'plasma', 'front');
    const shots = a.ammo.front;
    expect(shots).toBeLessThanOrEqual(3);
    fireWeapon(race, a, 'front');
    expect(a.cooldown.front).toBeGreaterThan(1.5);
    expect(fireWeapon(race, a, 'front')).toBe(false);
    advance(race, 1);
    expect(b.state).toBe('wrecked');
    const ordinary = newRace();
    faceOff(ordinary, 300);
    ordinary.wreck(ordinary.cars[1]!, 0);
    expect(b.wreckTimer).toBeGreaterThan(ordinary.cars[1]!.wreckTimer);
  });

  it('flies through the car that fired it and through cars that are protected after a respawn', () => {
    const race = newRace();
    faceOff(race, 300);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    arm(race, 'plasma', 'front');
    b.invuln = 5;
    const before = b.hp;
    fireWeapon(race, a, 'front');
    advance(race, 1.2);
    expect(b.state).toBe('racing');
    expect(b.hp).toBe(before);
    expect(a.state).toBe('racing');
    expect(race.projectiles.some((p) => p.kind === 'plasma')).toBe(false);
  });

  it('works from the rear too', () => {
    const race = newRace();
    faceOff(race, 300);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    b.rear = 'plasma';
    b.levels.plasma = 1;
    b.ammo.rear = b.stats('rear').maxAmmo;
    b.cooldown.rear = 0;
    expect(fireWeapon(race, b, 'rear')).toBe(true);
    advance(race, 1);
    expect(a.state).toBe('wrecked');
  });
});

describe('flamethrower', () => {
  function burn(gap: number): number {
    const race = newRace();
    faceOff(race, gap);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    arm(race, 'flame', 'front');
    const before = b.hp;
    for (let i = 0; i < 30; i++) {
      a.cooldown.front = 0;
      fireWeapon(race, a, 'front');
      advance(race, 0.055);
    }
    advance(race, 0.5);
    return before - b.hp;
  }

  it('burns what is close', () => {
    expect(burn(110)).toBeGreaterThan(5);
  });

  it('does not reach far', () => {
    expect(burn(420)).toBe(0);
  });

  it('is a stream of many shots from a big magazine', () => {
    const race = newRace();
    faceOff(race, 200);
    arm(race, 'flame', 'front');
    expect(race.cars[0]!.stats('front').maxAmmo).toBeGreaterThan(60);
    expect(race.cars[0]!.stats('front').cooldown).toBeLessThan(0.1);
  });
});

describe('oil slick', () => {
  function dropOilOn(race: Race): Projectile {
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    arm(race, 'oil', 'rear');
    expect(fireWeapon(race, a, 'rear')).toBe(true);
    const oil = race.projectiles.find((p) => p.kind === 'oil')!;
    expect(oil).toBeDefined();
    b.place(oil.x, oil.y, b.angle);
    return oil;
  }

  it('is left on the road behind the car and spins out a car that drives through it, without damage', () => {
    const race = newRace();
    faceOff(race, 400);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    const oil = dropOilOn(race);
    expect((oil.x - a.x) * Math.cos(a.angle) + (oil.y - a.y) * Math.sin(a.angle)).toBeLessThan(0);
    const before = b.hp;
    advance(race, 0.6);
    expect(b.spin).toBeGreaterThan(0);
    expect(b.slick).toBeGreaterThan(0);
    expect(b.hp).toBe(before);
    expect(race.projectiles.some((p) => p.kind === 'oil')).toBe(true);
  });

  it('spins a car out once, not again and again while it slides through the same patch', () => {
    const race = newRace();
    faceOff(race, 400);
    const b = race.cars[1]!;
    const oil = dropOilOn(race);
    advance(race, 0.6);
    const spins: RaceEvent[] = [];
    race.onEvent = (e) => {
      if (e.type === 'spin') spins.push(e);
    };
    b.spin = 0;
    b.place(oil.x, oil.y, b.angle);
    advance(race, 0.5);
    expect(spins).toHaveLength(0);
    expect(b.spin).toBe(0);
  });

  it('does not catch its owner right away, then does', () => {
    const race = newRace();
    faceOff(race, 400);
    const a = race.cars[0]!;
    arm(race, 'oil', 'rear');
    fireWeapon(race, a, 'rear');
    const oil = race.projectiles.find((p) => p.kind === 'oil')!;
    a.place(oil.x, oil.y, a.angle);
    advance(race, 1);
    expect(a.spin).toBe(0);
    advance(race, 1);
    expect(a.spin).toBeGreaterThan(0);
  });

  it('only exists for a while', () => {
    const race = newRace();
    faceOff(race, 400);
    arm(race, 'oil', 'rear');
    fireWeapon(race, race.cars[0]!, 'rear');
    advance(race, 20);
    expect(race.projectiles.some((p) => p.kind === 'oil')).toBe(false);
  });
});

describe('the drop key', () => {
  /** How far ahead of the middle of the first car a projectile is: negative behind it. */
  const ahead = (race: Race, p: Projectile): number => {
    const a = race.cars[0]!;
    return (p.x - a.x) * Math.cos(a.angle) + (p.y - a.y) * Math.sin(a.angle);
  };

  it('carries mines on every car until something else is mounted on it', () => {
    const race = newRace();
    for (const car of race.cars) expect([car.mine, car.weaponId('mine')]).toEqual(['mine', 'mine']);
  });

  it('drops an oil slick behind the car, with ammunition and a reload of its own', () => {
    const race = newRace();
    faceOff(race, 400);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    arm(race, 'oil', 'rear');
    arm(race, 'oil', 'mine');
    expect(fireWeapon(race, a, 'mine')).toBe(true);
    const oil = race.projectiles.find((p) => p.kind === 'oil')!;
    expect(oil.slot).toBe('mine');
    expect(ahead(race, oil)).toBeLessThan(0);
    expect(a.ammo.mine).toBe(a.stats('mine').maxAmmo - 1);
    expect(a.cooldown.mine).toBeGreaterThan(0);
    expect(fireWeapon(race, a, 'mine')).toBe(false);
    // The rear slot has its own magazine and is not held up by it.
    expect(a.ammo.rear).toBe(a.stats('rear').maxAmmo);
    expect(a.cooldown.rear).toBe(0);

    b.place(oil.x, oil.y, b.angle);
    advance(race, 0.6);
    expect(b.spin).toBeGreaterThan(0);
  });

  it('lobs a bomb out of the back that goes off among the cars there', () => {
    const race = newRace();
    faceOff(race, 400);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    arm(race, 'bomb', 'mine');
    expect(fireWeapon(race, a, 'mine')).toBe(true);
    const bomb = race.projectiles.find((p) => p.kind === 'bomb')!;
    expect(bomb.slot).toBe('mine');
    expect(ahead(race, bomb)).toBeLessThan(0);
    expect(race.projectiles.some((p) => p.kind === 'mine')).toBe(false);
    expect(a.ammo.mine).toBe(a.stats('mine').maxAmmo - 1);

    b.place(bomb.x, bomb.y, b.angle);
    const before = b.hp;
    advance(race, 2);
    expect(b.hp).toBeLessThan(before);
    expect(race.projectiles.some((p) => p.kind === 'bomb')).toBe(false);
  });

  it('is what the key fires, whatever is mounted on it', () => {
    const race = newRace();
    faceOff(race, 400);
    arm(race, 'bomb', 'mine');
    race.humans[0]!.keys.mine = true;
    race.step(SIM_DT);
    expect(race.projectiles.filter((p) => p.kind === 'bomb')).toHaveLength(1);
    expect(race.projectiles.some((p) => p.kind === 'mine')).toBe(false);
  });
});

describe('magnetic shield', () => {
  /** One weapon aimed at the second car from a spot where it hits; true when that car comes to harm. */
  function harmedBy(weapon: WeaponId, shielded: boolean): boolean {
    const race = newRace();
    const gaps: Partial<Record<WeaponId, number>> = { flame: 110, laser: 300, plasma: 400, missile: 350 };
    faceOff(race, gaps[weapon] ?? 220);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    if (shielded) b.shield = 5;
    const before = b.hp;
    switch (weapon) {
      case 'gun':
        arm(race, 'gun', 'front');
        for (let i = 0; i < 10; i++) {
          a.cooldown.front = 0;
          fireWeapon(race, a, 'front');
          advance(race, 0.06);
        }
        advance(race, 0.5);
        break;
      case 'laser':
      case 'missile':
      case 'plasma':
        arm(race, weapon, 'front');
        fireWeapon(race, a, 'front');
        advance(race, 1.5);
        break;
      case 'flame':
        arm(race, 'flame', 'front');
        for (let i = 0; i < 30; i++) {
          a.cooldown.front = 0;
          fireWeapon(race, a, 'front');
          advance(race, 0.055);
        }
        advance(race, 0.5);
        break;
      case 'bomb':
      case 'mine':
      case 'oil': {
        // Dropped behind the first car, where the second one is then put.
        arm(race, weapon, 'mine');
        fireWeapon(race, a, 'mine');
        const dropped = race.projectiles.find((p) => p.kind === weapon)!;
        b.place(dropped.x, dropped.y, b.angle);
        advance(race, 2);
        break;
      }
    }
    return b.hp < before || b.state !== 'racing' || b.spin > 0;
  }

  it('goes up for four seconds at the first level and five at the last, and uses a charge', () => {
    const race = newRace();
    faceOff(race, 300);
    const a = race.cars[0]!;
    arm(race, 'shield', 'front');
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    const charges = a.ammo.front;
    expect(fireWeapon(race, a, 'front')).toBe(true);
    expect(a.shield).toBe(4);
    expect(shieldDuration(5)).toBe(5);
    expect(a.ammo.front).toBe(charges - 1);
    expect(a.cooldown.front).toBeGreaterThan(5);
    expect(events).toContainEqual(expect.objectContaining({ type: 'shot', weapon: 'shield', car: a.index }));
    // It is not a projectile: it is the car that is protected.
    expect(race.projectiles).toHaveLength(0);
  });

  it('fits every slot, the drop key included', () => {
    const race = newRace();
    faceOff(race, 300);
    const a = race.cars[0]!;
    for (const slot of ['front', 'rear', 'mine'] as const) {
      a.shield = 0;
      arm(race, 'shield', slot);
      expect(fireWeapon(race, a, slot), slot).toBe(true);
      expect(a.shield, slot).toBeGreaterThan(0);
    }
  });

  it('costs nothing to press again while it is still up', () => {
    const race = newRace();
    faceOff(race, 300);
    const a = race.cars[0]!;
    arm(race, 'shield', 'front');
    expect(fireWeapon(race, a, 'front')).toBe(true);
    a.cooldown.front = 0;
    const charges = a.ammo.front;
    expect(fireWeapon(race, a, 'front')).toBe(false);
    expect(a.ammo.front).toBe(charges);
    expect(a.shield).toBe(4);
  });

  it('runs out after its time', () => {
    const race = newRace();
    faceOff(race, 300);
    const a = race.cars[0]!;
    arm(race, 'shield', 'front');
    fireWeapon(race, a, 'front');
    for (let t = 0; t < 3.9; t += SIM_DT) a.integrate(SIM_DT, race.surface);
    expect(a.shield).toBeGreaterThan(0);
    for (let t = 0; t < 0.3; t += SIM_DT) a.integrate(SIM_DT, race.surface);
    expect(a.shield).toBe(0);
  });

  it('stops every weapon there is, which all do harm without it', () => {
    const weapons: WeaponId[] = ['gun', 'laser', 'missile', 'bomb', 'mine', 'flame', 'plasma', 'oil'];
    for (const weapon of weapons) {
      expect(harmedBy(weapon, false), `${weapon} against a bare car`).toBe(true);
      expect(harmedBy(weapon, true), `${weapon} against the shield`).toBe(false);
    }
  });

  it('bounces bullets off the bubble, back the way they came, without harming the car', () => {
    const race = newRace();
    faceOff(race, 300);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    b.shield = 5;
    arm(race, 'gun', 'front');
    const events: RaceEvent[] = [];
    race.onEvent = (e) => events.push(e);
    fireWeapon(race, a, 'front');
    const bullet = race.projectiles.find((p) => p.kind === 'bullet')!;
    const along = (): number => bullet.vx * Math.cos(a.angle) + bullet.vy * Math.sin(a.angle);
    expect(along()).toBeGreaterThan(0);
    for (let t = 0; t < 1 && !events.some((e) => e.type === 'shield'); t += SIM_DT) advance(race, SIM_DT);
    expect(events).toContainEqual(expect.objectContaining({ type: 'shield', car: b.index, source: 'gun' }));
    expect(race.projectiles).toContain(bullet);
    expect(along()).toBeLessThan(0);
    // It is on the outside of the bubble, and it is still the first car's bullet.
    expect(Math.hypot(bullet.x - b.x, bullet.y - b.y)).toBeGreaterThanOrEqual(b.spec.radius + SHIELD_REACH);
    expect(bullet.owner).toBe(a.index);
    expect(b.hp).toBe(b.spec.maxHp);
  });

  it('does not soften bumps: ramming and the walls still hurt', () => {
    const race = newRace();
    faceOff(race, 300);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    b.shield = 5;
    const start = b.hp;
    damageCar(race, b, 10, a.index, 'ram', b.x, b.y);
    expect(b.hp).toBeLessThan(start);
    const rammed = b.hp;
    damageCar(race, b, 10, -1, 'wall', b.x, b.y);
    expect(b.hp).toBeLessThan(rammed);
    const bumped = b.hp;
    damageCar(race, b, 10, a.index, 'gun', b.x, b.y);
    expect(b.hp).toBe(bumped);
  });

  it('is lost with the car when it is wrecked', () => {
    const race = newRace();
    faceOff(race, 300);
    const [a, b] = [race.cars[0]!, race.cars[1]!];
    b.shield = 5;
    race.wreck(b, a.index);
    expect(b.shield).toBe(0);
  });
});
