import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearChampionship, loadChampionship, saveChampionship } from '../src/core/storage';
import { season } from './helpers/champ';

const MAIN = 'turbo-mayhem-save';
const BACKUP = 'turbo-mayhem-save.prev';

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

const money = (): number | undefined => loadChampionship()?.players[0]?.money;

describe('the save and its backup', () => {
  it('keeps the save before the latest as a backup', () => {
    const data = stubStorage();
    saveChampionship(withMoney(100));
    expect(data.has(BACKUP)).toBe(false);
    saveChampionship(withMoney(200));
    saveChampionship(withMoney(300));
    expect(money()).toBe(300);
    expect((JSON.parse(data.get(BACKUP)!) as { players: { money: number }[] }).players[0]!.money).toBe(200);
  });

  it('falls back on the backup when the latest save is found damaged, and the next save repairs it', () => {
    const data = stubStorage();
    saveChampionship(withMoney(100));
    saveChampionship(withMoney(200));
    for (const damage of ['{not json', '[1,2]', JSON.stringify({ version: 2, players: 'nobody' }), JSON.stringify({ ...withMoney(1), round: -4 })]) {
      data.set(MAIN, damage);
      expect(money(), damage).toBe(100);
    }
    saveChampionship(withMoney(400));
    expect(money()).toBe(400);
  });

  it('does not let a damaged save push a good backup out', () => {
    const data = stubStorage();
    saveChampionship(withMoney(100));
    saveChampionship(withMoney(200));
    data.set(MAIN, '{broken');
    saveChampionship(withMoney(300));
    expect(money()).toBe(300);
    expect((JSON.parse(data.get(BACKUP)!) as { players: { money: number }[] }).players[0]!.money).toBe(100);
  });

  it('does not bring back a save that is gone, backup or not', () => {
    const data = stubStorage();
    saveChampionship(withMoney(100));
    saveChampionship(withMoney(200));
    data.delete(MAIN);
    expect(loadChampionship()).toBeNull();
    saveChampionship(withMoney(100));
    saveChampionship(withMoney(200));
    clearChampionship();
    expect([data.has(MAIN), data.has(BACKUP)]).toEqual([false, false]);
    expect(loadChampionship()).toBeNull();
  });

  it('is null when both are damaged, and never throws when the browser will not store', () => {
    stubStorage({ [MAIN]: '{broken', [BACKUP]: 'also broken' });
    expect(loadChampionship()).toBeNull();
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
    expect(() => saveChampionship(withMoney(5))).not.toThrow();
    expect(loadChampionship()).toBeNull();
    expect(() => clearChampionship()).not.toThrow();
  });
});
