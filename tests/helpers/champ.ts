import { createChampionship, type Championship, type PlayerOptions } from '../../src/game/championship';
import type { Difficulty } from '../../src/game/data';

/** Four different drivers, so a championship can have one to four players. */
export const LOOKS: PlayerOptions[] = [
  { name: 'Tester', modelId: 'cruiser', color: '#e63946' },
  { name: 'Second', modelId: 'dart', color: '#1d6fe5' },
  { name: 'Third', modelId: 'bruiser', color: '#f4c20d' },
  { name: 'Fourth', modelId: 'rally', color: '#2bb673' },
];

export interface SeasonOptions {
  /** How many of the four drivers play, or exactly who plays. */
  players?: number | PlayerOptions[];
  seed?: number;
  totalRaces?: number;
  difficulty?: Difficulty;
}

export function season(opts: SeasonOptions = {}): Championship {
  const players = typeof opts.players === 'object' ? opts.players : LOOKS.slice(0, opts.players ?? 1);
  return createChampionship({ players, difficulty: opts.difficulty ?? 'normal', totalRaces: opts.totalRaces ?? 6, seed: opts.seed ?? 1 });
}
