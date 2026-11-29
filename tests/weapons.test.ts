import { describe, expect, it } from 'vitest';
import { buildTrack, createChampionship, createRace } from '../src/game/championship';
import { KILL_BOUNTY, SIM_DT } from '../src/game/data';
import type { Race, RaceEvent } from '../src/game/race';
import { TrackPoint } from '../src/game/track';
import { fireWeapon, updateProjectiles } from '../src/game/weapons';

function newRace(seed = 5, round = 0): Race {
  const champ = createChampionship({ name: 'Tester', modelId: 'cruiser', color: '#e63946', difficulty: 'normal', totalRaces: 6, seed });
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
