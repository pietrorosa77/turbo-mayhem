import { describe, expect, it } from 'vitest';
import {
  buildTrack,
  buyUpgrade,
  championshipOver,
  createRace,
  recordRace,
  standings,
  upgradeCost,
  type Championship,
  type PlayerProfile,
} from '../src/game/championship';
import { FIELD_SIZE, SIM_DT, UPGRADE_ORDER, pointsFor } from '../src/game/data';
import { season } from './helpers/champ';

/** Spend like a sensible player: keep engine, tires and armor roughly in step. */
function shop(player: PlayerProfile): void {
  for (;;) {
    const next = UPGRADE_ORDER.map((id) => ({ id, level: player.upgrades[id], cost: upgradeCost(player, id) }))
      .filter((o) => o.cost !== null && o.cost <= player.money)
      .sort((a, b) => a.level - b.level)[0];
    if (!next) return;
    buyUpgrade(player, next.id);
  }
}

/** Runs a whole season with the people in it driven by the computer, checking the books after every race. */
function playSeason(champ: Championship): { positions: number[][] } {
  const positions: number[][] = champ.players.map(() => []);
  while (!championshipOver(champ)) {
    for (const player of champ.players) shop(player);
    const moneyBefore = champ.players.map((p) => p.money);
    const track = buildTrack(champ);
    const race = createRace(champ, track);
    for (const human of race.humans) human.car.autopilot = true;
    while (race.phase !== 'over' && race.time < 400) race.step(SIM_DT);
    const outcomes = recordRace(champ, race.results(), track, race.laps);
    expect(outcomes).toHaveLength(champ.players.length);
    outcomes.forEach((outcome, i) => {
      positions[i]!.push(outcome.position);
      expect(champ.players[i]!.money).toBe(moneyBefore[i]! + outcome.total);
      expect(outcome.position).toBeGreaterThanOrEqual(1);
      expect(outcome.position).toBeLessThanOrEqual(FIELD_SIZE);
    });
    expect(new Set(outcomes.map((o) => o.position)).size).toBe(outcomes.length);
  }
  return { positions };
}

const allPoints = Array.from({ length: FIELD_SIZE }, (_, i) => pointsFor(i + 1)).reduce((a, b) => a + b, 0);

describe('a short season', () => {
  it('plays through every race, keeping money, points and standings consistent', () => {
    const champ = season({ seed: 44, totalRaces: 3 });
    const { positions } = playSeason(champ);
    const player = champ.players[0]!;

    expect(champ.round).toBe(3);
    expect(champ.history).toHaveLength(3);
    expect(player.earnings).toBe(champ.history.reduce((sum, h) => sum + h.outcomes[0]!.total, 0));
    expect(player.money).toBeGreaterThanOrEqual(0);
    expect(champ.points.reduce((a, b) => a + b, 0)).toBe(3 * allPoints);
    expect(champ.points[0]).toBe(positions[0]!.reduce((sum, p) => sum + pointsFor(p), 0));

    const table = standings(champ);
    expect(table.filter((r) => r.isPlayer)).toHaveLength(1);
    expect(new Set(champ.history.map((h) => h.trackName)).size).toBeGreaterThan(1);
    expect(player.upgrades.engine + player.upgrades.tires + player.upgrades.armor).toBeGreaterThan(0);
  });

  it('works the same with three people sharing the screen', () => {
    const champ = season({ players: 3, seed: 45, totalRaces: 2 });
    const { positions } = playSeason(champ);

    expect(champ.round).toBe(2);
    expect(champ.history.every((h) => h.outcomes.length === 3)).toBe(true);
    expect(champ.points.reduce((a, b) => a + b, 0)).toBe(2 * allPoints);
    champ.players.forEach((player, i) => {
      expect(champ.points[i]).toBe(positions[i]!.reduce((sum, p) => sum + pointsFor(p), 0));
      expect(player.earnings).toBe(champ.history.reduce((sum, h) => sum + h.outcomes[i]!.total, 0));
    });

    const table = standings(champ);
    expect(table.filter((r) => r.isPlayer)).toHaveLength(3);
    expect(new Set(table.map((r) => r.car)).size).toBe(FIELD_SIZE);
    // Each player spent their own money on their own car.
    expect(champ.players.every((p) => p.upgrades.engine + p.upgrades.tires + p.upgrades.armor > 0)).toBe(true);
  });
});
