import { afterEach, describe, expect, it, vi } from 'vitest';
import { buyOrUpgradeWeapon, buyUpgrade, canMount, createChampionship, upgradeCost, type NewChampionshipOptions } from '../src/game/championship';
import { applyCheat, cheatFor } from '../src/game/cheats';
import {
  INFINITE_MONEY,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  START_MONEY,
  UPGRADE_ORDER,
  WEAPON_ORDER,
  isInfiniteMoney,
} from '../src/game/data';
import { isChampionship, loadChampionship, saveChampionship } from '../src/core/storage';
import { money } from '../src/ui/dom';

const options = (name: string): NewChampionshipOptions => ({ name, modelId: 'cruiser', color: '#fff', difficulty: 'normal', totalRaces: 4, seed: 42 });

describe('cheat driver names', () => {
  it('are recognised whatever the capital letters and spaces', () => {
    expect(cheatFor('pietro')).toBe('money');
    expect(cheatFor('Pietro')).toBe('money');
    expect(cheatFor('  PIETRO ')).toBe('money');
    expect(cheatFor('champion')).toBe('maxed');
    expect(cheatFor('Champion')).toBe('maxed');
    expect(cheatFor(' CHAMPION')).toBe('maxed');
  });

  it('are not triggered by other names, including names that look like object properties', () => {
    for (const name of ['', 'Racer', 'Pietro Rosa', 'pietr0', 'champions', 'the champion', 'constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(cheatFor(name), name).toBeNull();
    }
  });
});

describe('the pietro cheat', () => {
  it('gives unlimited money that survives any amount of shopping', () => {
    const champ = createChampionship(options('Pietro'));
    expect(isInfiniteMoney(champ.player.money)).toBe(true);
    for (let round = 0; round < 3; round++) {
      for (const id of UPGRADE_ORDER) while (upgradeCost(champ.player, id) !== null) expect(buyUpgrade(champ, id)).toBe(true);
      for (const id of WEAPON_ORDER) {
        for (let i = 0; i < MAX_WEAPON_LEVEL; i++) buyOrUpgradeWeapon(champ, id);
      }
    }
    expect(UPGRADE_ORDER.every((id) => champ.player.upgrades[id] === MAX_UPGRADE_LEVEL)).toBe(true);
    expect(WEAPON_ORDER.every((id) => champ.player.weapons[id] === MAX_WEAPON_LEVEL)).toBe(true);
    expect(isInfiniteMoney(champ.player.money)).toBe(true);
    expect(money(champ.player.money)).toBe('$∞');
  });

  it('does not change the car itself', () => {
    const champ = createChampionship(options('pietro'));
    expect(champ.player.upgrades).toEqual({ engine: 0, tires: 0, armor: 0 });
    expect(champ.player.weapons.laser).toBe(0);
  });

  it('is not given to anyone else', () => {
    const champ = createChampionship(options('Racer'));
    expect(champ.player.money).toBe(START_MONEY);
    expect(isInfiniteMoney(champ.player.money)).toBe(false);
    expect(money(1500)).toBe('$1,500');
    expect(money(INFINITE_MONEY - 3800)).toBe('$∞');
  });
});

describe('the champion cheat', () => {
  it('starts with every upgrade and every weapon at the top level, with missiles and bombs mounted', () => {
    const champ = createChampionship(options('champion'));
    for (const id of UPGRADE_ORDER) expect(champ.player.upgrades[id], id).toBe(MAX_UPGRADE_LEVEL);
    for (const id of WEAPON_ORDER) expect(champ.player.weapons[id], id).toBe(MAX_WEAPON_LEVEL);
    expect(champ.player.front).toBe('missile');
    expect(champ.player.rear).toBe('bomb');
    expect(canMount(champ.player, 'front', champ.player.front)).toBe(true);
    expect(canMount(champ.player, 'rear', champ.player.rear)).toBe(true);
    // Nothing is left to buy.
    for (const id of UPGRADE_ORDER) expect(buyUpgrade(champ, id)).toBe(false);
    // Money is not part of this cheat.
    expect(champ.player.money).toBe(START_MONEY);
  });

  it('makes a valid save', () => {
    expect(isChampionship(JSON.parse(JSON.stringify(createChampionship(options('Champion')))))).toBe(true);
    expect(isChampionship(JSON.parse(JSON.stringify(createChampionship(options('pietro')))))).toBe(true);
  });
});

describe('applying a cheat to an existing save', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tops up a car and its money but leaves the weapons the player mounted', () => {
    const champ = createChampionship(options('Racer'));
    champ.player.name = 'champion';
    champ.player.front = 'gun';
    champ.player.rear = 'gun';
    applyCheat(champ.player, false);
    expect(champ.player.upgrades.engine).toBe(MAX_UPGRADE_LEVEL);
    expect(champ.player.front).toBe('gun');
    expect(champ.player.rear).toBe('gun');

    const rich = createChampionship(options('Racer'));
    rich.player.name = 'Pietro';
    rich.player.money = 12;
    applyCheat(rich.player, false);
    expect(isInfiniteMoney(rich.player.money)).toBe(true);
  });

  it('is applied when a save is loaded', () => {
    const champ = createChampionship(options('Racer'));
    champ.player.name = 'pietro';
    let stored = JSON.stringify(champ);
    vi.stubGlobal('localStorage', {
      getItem: () => stored,
      setItem: (_: string, v: string) => {
        stored = v;
      },
      removeItem: () => undefined,
    });
    const loaded = loadChampionship();
    expect(loaded && isInfiniteMoney(loaded.player.money)).toBe(true);
    saveChampionship(loaded!);
    expect(JSON.parse(stored).player.money).toBeGreaterThanOrEqual(INFINITE_MONEY);
  });
});
