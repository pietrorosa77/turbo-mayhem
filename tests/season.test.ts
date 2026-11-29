import { describe, expect, it } from 'vitest';
import {
  buildTrack,
  buyUpgrade,
  championshipOver,
  createChampionship,
  createRace,
  recordRace,
  standings,
  upgradeCost,
  type Championship,
} from '../src/game/championship';
import { FIELD_SIZE, SIM_DT, UPGRADE_ORDER, pointsFor } from '../src/game/data';

/** Spend like a sensible player: keep engine, tires and armor roughly in step. */
function shop(champ: Championship): void {
  for (;;) {
    const next = UPGRADE_ORDER.map((id) => ({ id, level: champ.player.upgrades[id], cost: upgradeCost(champ.player, id) }))
      .filter((o) => o.cost !== null && o.cost <= champ.player.money)
      .sort((a, b) => a.level - b.level)[0];
    if (!next) return;
    buyUpgrade(champ, next.id);
  }
}

describe('a short season', () => {
  it('plays through every race, keeping money, points and standings consistent', () => {
    const champ = createChampionship({ name: 'Tester', modelId: 'cruiser', color: '#e63946', difficulty: 'normal', totalRaces: 3, seed: 44 });
    const positions: number[] = [];
    let earned = 0;

    while (!championshipOver(champ)) {
      shop(champ);
      const moneyBefore = champ.player.money;
      const track = buildTrack(champ);
      const race = createRace(champ, track);
      race.humanCar!.autopilot = true;
      while (race.phase !== 'over' && race.time < 400) race.step(SIM_DT);
      const outcome = recordRace(champ, race.results(), track, race.laps);
      positions.push(outcome.position);
      earned += outcome.total;
      expect(champ.player.money).toBe(moneyBefore + outcome.total);
      expect(outcome.position).toBeGreaterThanOrEqual(1);
      expect(outcome.position).toBeLessThanOrEqual(FIELD_SIZE);
    }

    expect(champ.round).toBe(3);
    expect(champ.history).toHaveLength(3);
    expect(champ.totalEarnings).toBe(earned);
    expect(champ.player.money).toBeGreaterThanOrEqual(0);
    expect(champ.points.reduce((a, b) => a + b, 0)).toBe(3 * Array.from({ length: FIELD_SIZE }, (_, i) => pointsFor(i + 1)).reduce((a, b) => a + b, 0));
    expect(champ.points[0]).toBe(positions.reduce((sum, p) => sum + pointsFor(p), 0));

    const table = standings(champ);
    expect(table.filter((r) => r.isPlayer)).toHaveLength(1);
    expect(new Set(champ.history.map((h) => h.trackName)).size).toBeGreaterThan(1);
    expect(champ.player.upgrades.engine + champ.player.upgrades.tires + champ.player.upgrades.armor).toBeGreaterThan(0);
  });
});
