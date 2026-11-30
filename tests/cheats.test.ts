import { afterEach, describe, expect, it, vi } from 'vitest';
import { buyOrUpgradeWeapon, buyUpgrade, canMount, createChampionship, upgradeCost, type PlayerOptions } from '../src/game/championship';
import { applyCheat, cheatFor } from '../src/game/cheats';
import {
  INFINITE_MONEY,
  MAX_JUMPS,
  MAX_NITRO,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  START_MONEY,
  UPGRADE_ORDER,
  WEAPON_ORDER,
  isInfiniteMoney,
} from '../src/game/data';
import { isChampionship, loadChampionship, saveChampionship } from '../src/core/storage';
import { money } from '../src/ui/dom';
import { LOOKS } from './helpers/champ';

const options = (...names: string[]) => ({
  players: names.map((name, i): PlayerOptions => ({ ...LOOKS[i]!, name })),
  difficulty: 'normal' as const,
  totalRaces: 4,
  seed: 42,
});

const driver = (name: string) => createChampionship(options(name)).players[0]!;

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
    const player = driver('Pietro');
    expect(isInfiniteMoney(player.money)).toBe(true);
    for (let round = 0; round < 3; round++) {
      for (const id of UPGRADE_ORDER) while (upgradeCost(player, id) !== null) expect(buyUpgrade(player, id)).toBe(true);
      for (const id of WEAPON_ORDER) {
        for (let i = 0; i < MAX_WEAPON_LEVEL; i++) buyOrUpgradeWeapon(player, id);
      }
    }
    expect(UPGRADE_ORDER.every((id) => player.upgrades[id] === MAX_UPGRADE_LEVEL)).toBe(true);
    expect(WEAPON_ORDER.every((id) => player.weapons[id] === MAX_WEAPON_LEVEL)).toBe(true);
    expect(isInfiniteMoney(player.money)).toBe(true);
    expect(money(player.money)).toBe('$∞');
  });

  it('does not change the car itself', () => {
    const player = driver('pietro');
    expect(player.upgrades).toEqual({ engine: 0, tires: 0, armor: 0 });
    expect(player.weapons.laser).toBe(0);
    expect([player.wheels, player.nitro, player.jumps]).toEqual([false, 0, 0]);
  });

  it('is not given to anyone else', () => {
    const player = driver('Racer');
    expect(player.money).toBe(START_MONEY);
    expect(isInfiniteMoney(player.money)).toBe(false);
    expect(money(1500)).toBe('$1,500');
    expect(money(INFINITE_MONEY - 3800)).toBe('$∞');
  });
});

describe('the champion cheat', () => {
  it('starts with every upgrade and every weapon at the top level, with missiles and bombs mounted', () => {
    const player = driver('champion');
    for (const id of UPGRADE_ORDER) expect(player.upgrades[id], id).toBe(MAX_UPGRADE_LEVEL);
    for (const id of WEAPON_ORDER) expect(player.weapons[id], id).toBe(MAX_WEAPON_LEVEL);
    expect(player.weapons.shield).toBe(MAX_WEAPON_LEVEL);
    expect(player.front).toBe('missile');
    expect(player.rear).toBe('bomb');
    expect(canMount(player, 'front', player.front)).toBe(true);
    expect(canMount(player, 'rear', player.rear)).toBe(true);
    // Nothing is left to buy.
    for (const id of UPGRADE_ORDER) expect(buyUpgrade(player, id)).toBe(false);
    // The special wheels are on and the boot is full of nitro and turbo jumps.
    expect(player.wheels).toBe(true);
    expect(player.nitro).toBe(MAX_NITRO);
    expect(player.jumps).toBe(MAX_JUMPS);
    // Money is not part of this cheat.
    expect(player.money).toBe(START_MONEY);
  });

  it('makes a valid save', () => {
    expect(isChampionship(JSON.parse(JSON.stringify(createChampionship(options('Champion')))))).toBe(true);
    expect(isChampionship(JSON.parse(JSON.stringify(createChampionship(options('pietro')))))).toBe(true);
  });
});

describe('cheats with several players', () => {
  it('belong to the player whose name triggers them, and nobody else', () => {
    const champ = createChampionship(options('Racer', 'pietro', 'Champion', 'Alex'));
    const [plain, rich, maxed, other] = champ.players as [(typeof champ.players)[number], (typeof champ.players)[number], (typeof champ.players)[number], (typeof champ.players)[number]];
    expect(isInfiniteMoney(rich.money)).toBe(true);
    expect(rich.upgrades.engine).toBe(0);
    expect(maxed.upgrades.engine).toBe(MAX_UPGRADE_LEVEL);
    expect(maxed.money).toBe(START_MONEY);
    for (const normal of [plain, other]) {
      expect(normal.money).toBe(START_MONEY);
      expect(normal.upgrades.engine).toBe(0);
      expect(normal.weapons.laser).toBe(0);
    }
  });
});

describe('applying a cheat to an existing save', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tops up a car and its money but leaves the weapons the player mounted', () => {
    const player = driver('Racer');
    player.name = 'champion';
    player.front = 'gun';
    player.rear = 'gun';
    applyCheat(player, false);
    expect(player.upgrades.engine).toBe(MAX_UPGRADE_LEVEL);
    expect(player.front).toBe('gun');
    expect(player.rear).toBe('gun');

    const rich = driver('Racer');
    rich.name = 'Pietro';
    rich.money = 12;
    applyCheat(rich, false);
    expect(isInfiniteMoney(rich.money)).toBe(true);
  });

  it('is applied to every player when a save is loaded', () => {
    const champ = createChampionship(options('Racer', 'Other'));
    champ.players[0]!.name = 'pietro';
    champ.players[1]!.name = 'champion';
    let stored = JSON.stringify(champ);
    vi.stubGlobal('localStorage', {
      getItem: () => stored,
      setItem: (_: string, v: string) => {
        stored = v;
      },
      removeItem: () => undefined,
    });
    const loaded = loadChampionship();
    expect(loaded && isInfiniteMoney(loaded.players[0]!.money)).toBe(true);
    expect(loaded?.players[1]?.upgrades.engine).toBe(MAX_UPGRADE_LEVEL);
    saveChampionship(loaded!);
    expect(JSON.parse(stored).players[0].money).toBeGreaterThanOrEqual(INFINITE_MONEY);
  });
});
