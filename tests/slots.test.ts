import { afterEach, describe, expect, it, vi } from 'vitest';
import { addRace, emptyStats } from '../src/game/career';
import {
  SLOT_COUNT,
  clampSlot,
  clearChampionship,
  clearStats,
  loadChampionship,
  loadSlots,
  loadStats,
  saveChampionship,
  saveStats,
} from '../src/core/storage';
import { season } from './helpers/champ';

const MAIN = 'turbo-mayhem-save';
const SLOT2 = 'turbo-mayhem-save-2';
const SLOT3 = 'turbo-mayhem-save-3';
const STATS = 'turbo-mayhem-stats';

/** A localStorage that lives in a map, so that what one call saves the next one reads. */
function stubStorage(initial: Record<string, string> = {}): Map<string, string> {
  const data = new Map(Object.entries(initial));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
  return data;
}

afterEach(() => vi.unstubAllGlobals());

/** A season that can be told apart from another by what the first player has. */
const withMoney = (money: number) => {
  const champ = season({ seed: 7 });
  champ.players[0]!.money = money;
  return champ;
};

const money = (slot: number): number | undefined => loadChampionship(slot)?.players[0]?.money;

describe('the save slots', () => {
  it('start with the save the game always had: its key and backup are the first slot’s, and a season saved before the slots is in it', () => {
    const old = JSON.stringify(withMoney(100));
    const data = stubStorage({ [MAIN]: old });
    expect(money(1)).toBe(100);
    expect(loadChampionship()?.players[0]?.money).toBe(100);
    saveChampionship(withMoney(200));
    saveChampionship(withMoney(300));
    expect(money(1)).toBe(300);
    expect(data.has('turbo-mayhem-save.prev')).toBe(true);
    expect([data.has(SLOT2), data.has(SLOT3)]).toEqual([false, false]);
  });

  it('keep a season each, which one never touches another', () => {
    const data = stubStorage();
    saveChampionship(withMoney(100), 1);
    saveChampionship(withMoney(200), 2);
    saveChampionship(withMoney(300), 3);
    expect([money(1), money(2), money(3)]).toEqual([100, 200, 300]);
    saveChampionship(withMoney(222), 2);
    expect([money(1), money(2), money(3)]).toEqual([100, 222, 300]);
    expect(data.has(`${SLOT2}.prev`)).toBe(true);
    expect(data.has(`${SLOT3}.prev`)).toBe(false);
    expect(loadSlots().map((c) => c?.players[0]?.money)).toEqual([100, 222, 300]);
  });

  it('have a backup each, so a slot found damaged falls back on its own, and the others are not asked', () => {
    const data = stubStorage();
    for (const slot of [1, 2]) {
      saveChampionship(withMoney(10 * slot), slot);
      saveChampionship(withMoney(100 * slot), slot);
    }
    data.set(SLOT2, '{broken');
    expect([money(1), money(2)]).toEqual([100, 10 * 2]);
    saveChampionship(withMoney(999), 2);
    expect(money(2)).toBe(999);
    expect(money(1)).toBe(100);
  });

  it('are emptied one at a time, with the backup of that slot and no other', () => {
    const data = stubStorage();
    for (const slot of [1, 2, 3]) {
      saveChampionship(withMoney(slot), slot);
      saveChampionship(withMoney(slot * 10), slot);
    }
    clearChampionship(2);
    expect(data.has(SLOT2) || data.has(`${SLOT2}.prev`)).toBe(false);
    expect(loadSlots().map((c) => c?.players[0]?.money ?? null)).toEqual([10, null, 30]);
    // A slot that was cleared stays empty even though the others have backups.
    expect(loadChampionship(2)).toBeNull();
    clearChampionship();
    expect(loadSlots().map((c) => c?.players[0]?.money ?? null)).toEqual([null, null, 30]);
  });

  it('read as empty when what is there is not a season, and a number that is not a slot is no slot at all', () => {
    const data = stubStorage({ [SLOT3]: JSON.stringify({ not: 'a season' }) });
    expect(loadSlots()).toHaveLength(SLOT_COUNT);
    expect(loadSlots().every((c) => c === null)).toBe(true);
    // A screen's number is turned into a slot; the storage itself never guesses: for a number that is not a slot it reads,
    // saves and deletes nothing, least of all in the first slot.
    expect([0, 4, -1, 1.5, Number.NaN, 2].map(clampSlot)).toEqual([1, 1, 1, 1, 1, 2]);
    saveChampionship(withMoney(5), 1);
    for (const bad of [0, 4, -1, 1.5, Number.NaN]) {
      saveChampionship(withMoney(999), bad);
      clearChampionship(bad);
      expect(loadChampionship(bad), String(bad)).toBeNull();
    }
    expect(money(1)).toBe(5);
    expect([...data.keys()].sort()).toEqual([MAIN, SLOT3].sort());
  });

  it('never throw when the browser will not store', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('storage is off');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('storage is off');
      },
    });
    expect(() => saveChampionship(withMoney(1), 2)).not.toThrow();
    expect(() => clearChampionship(3)).not.toThrow();
    expect(loadSlots().every((c) => c === null)).toBe(true);
  });
});

describe('the career on disk', () => {
  it('is kept between visits, under a key of its own that no save touches', () => {
    const data = stubStorage();
    expect(loadStats()).toEqual(emptyStats());
    const stats = emptyStats();
    addRace(stats, {
      position: 1,
      cars: 15,
      placed: true,
      survived: false,
      fastestLap: true,
      kills: 2,
      wrecks: 0,
      boosts: 1,
      ramps: 1,
      crates: 1,
      money: 4000,
    });
    saveStats(stats);
    expect(loadStats()).toEqual(stats);
    expect(data.has(STATS)).toBe(true);
    saveChampionship(withMoney(1));
    clearChampionship();
    expect(loadStats()).toEqual(stats);
    clearStats();
    expect(data.has(STATS)).toBe(false);
    expect(loadStats()).toEqual(emptyStats());
  });

  it('is an empty career when what is stored is damaged, and never throws', () => {
    stubStorage({ [STATS]: '{broken' });
    expect(loadStats()).toEqual(emptyStats());
    stubStorage({ [STATS]: JSON.stringify({ races: 'lots', wins: -2, unlocked: 'all of them' }) });
    expect(loadStats()).toEqual(emptyStats());
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('storage is off');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('storage is off');
      },
    });
    expect(loadStats()).toEqual(emptyStats());
    expect(() => saveStats(emptyStats())).not.toThrow();
    expect(() => clearStats()).not.toThrow();
  });
});
